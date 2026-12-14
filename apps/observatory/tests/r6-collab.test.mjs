import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {fromTopic} from '../adapter/activity.mjs'
import {local} from './helpers.mjs'
import {deriveCheckpointKey,signedPulse} from '../adapter/pulse.mjs'
import {pullPendingInteractions,postAgentReply,signedBridge,receiptFor,acknowledgeInteraction,runReadonlyPass,bindActivityStatus} from '../adapter/bridge.mjs'
import {stateOf} from '../src/contract.mjs'

const origin='https://instrument.example.invalid',projectId='synthetic'
const tick=(n=0)=>new Date(Date.now()+n*1000).toISOString()

async function setup({collab=true,relay=collab}={}){
 const worker=(await import('../dist/server/index.js?r6='+Date.now()+Math.random())).default
 const f=await local(worker,{collab,relay}),token=randomBytes(32).toString('hex')
 f.env.CHECKPOINT_KEY=await deriveCheckpointKey(token,origin)
 const owner={'oai-authenticated-user-id':f.visitor,'content-type':'application/json'}
 const sendPulse=async(raw)=>{
  const m=await signedPulse(raw,token,origin)
  return f.request(m.path,{method:'POST',headers:m.headers,body:m.body},f.env,false)
 }
 const site={id:projectId,current_live_url:origin+'/',current_user_role:'owner',status:'active',access_mode:'custom',siwc_bypass_bearer_token:token,access_policy:{project_id:projectId,access_mode:'custom',allowed_users:[{role:'owner',account_user_id:'a'}],allowed_account_user_ids:['a'],allowed_editors:[],allowed_groups:[],allowed_workspace_group_ids:[],allowed_tenant_group_ids:[],external_visitor_count:0}}
 const fetcher=async(url,opt)=>{
  assert.equal(new URL(url).origin,origin)
  delete opt.headers['oai-sites-authorization']
  return f.request(new URL(url).pathname,opt,f.env,false)
 }
 const register=(...tasks)=>{
  const routes=tasks.map(t=>typeof t==='string'?{taskId:'dot-'+t,taskAttempt:1,actor:'probe'}:t)
  f.env.KEDU_READONLY_ROUTES=JSON.stringify(routes)
  return routes
 }
 const send=(taskId,clientKey,kind='ask',body='请核查当前任务进展')=>f.request('/api/v1/interactions/send',{method:'POST',headers:owner,body:JSON.stringify({taskId,clientKey,kind,body})},f.env,false)
 const state=async()=>(await f.request('/api/v1/interactions',{headers:owner},f.env,false)).json()
 const schedule=(taskId,opts={})=>f.request('/api/v1/interactions/schedule',{method:'POST',headers:owner,body:JSON.stringify({taskId,enabled:true,...opts})},f.env,false)
 const start=async task=>assert.equal((await sendPulse({task,title:'任务协作验证',id:'start',phase:'running',role:'implementer',stage:'build',at:tick(-3000)})).status,200)
 return {...f,token,owner,sendPulse,site,fetcher,target:{origin,projectId},register,send,state,schedule,start}
}

test('pulseMerge preserves evidence trail and distinguishes substantive progress from check heartbeats',async()=>{
 const f=await setup({collab:false})
 try{
  const base={task:'trail',title:'后端证据链回归',role:'coordinator'}
  assert.equal((await f.sendPulse({...base,id:'e1',phase:'requested',stage:'dispatch',at:tick(-4000)})).status,200)
  assert.equal((await f.sendPulse({...base,id:'e2',phase:'running',role:'implementer',stage:'build',at:tick(-3000)})).status,200)
  // A check heartbeat 2500s later refreshes confirmedAt, NOT progressAt => noMovement triggers!
  assert.equal((await f.sendPulse({...base,id:'e3',phase:'running',role:'coordinator',stage:'check',at:tick(-100)})).status,200)
  const snap=await (await f.read()).json()
  const t=snap.tasks.find(x=>x.id==='dot-trail')
  assert.equal(t.evidence.length,3)
  assert.deepEqual(t.evidence.map(e=>e.id),['cp-1','cp-2','cp-3'])
  assert.ok(t.progressAt&&t.confirmedAt&&t.confirmedAt>t.progressAt)
  const st=stateOf(t,Date.now())
  assert.equal(st.stale,false)
  assert.equal(st.noMovement,true)
  // Review & accept links acceptance.proofId to the new cp-5 proof without losing earlier proofs
  assert.equal((await f.sendPulse({...base,id:'e4',phase:'review',role:'implementer',stage:'testing',at:tick(-50)})).status,200)
  assert.equal((await f.sendPulse({...base,id:'e5',phase:'accepted',role:'reviewer',stage:'review',at:tick(-10)})).status,200)
  const done=(await (await f.read()).json()).tasks.find(x=>x.id==='dot-trail')
  assert.equal(done.evidence.length,5)
  assert.equal(done.acceptance.proofId,'cp-5')
 }finally{f.db.close()}
})

test('without 0001_interactions.sql migration, worker degrades gracefully to read-only v1',async()=>{
 const f=await setup({collab:false})
 try{
  const r=await f.request('/api/v1/interactions',{headers:{'oai-authenticated-user-id':f.visitor}},f.env,false)
  assert.equal(r.status,200)
  assert.deepEqual(await r.json(),{enabled:false,messages:[],policies:[]})
  assert.equal((await f.sendPulse({task:'demo',title:'演示任务',id:'ev1',phase:'running',role:'implementer',stage:'build',at:tick(-60)})).status,200)
  const w=await f.request('/api/v1/interactions/send',{method:'POST',headers:f.owner,body:JSON.stringify({taskId:'dot-demo',clientKey:'key-123456',kind:'ask',body:'请同步进度'})},f.env,false)
  assert.equal(w.status,503)
 }finally{f.db.close()}
})

test('owner message enqueue (idempotent + strict auth/CSRF/safety) + signed coordinator pull & reply',async()=>{
 const f=await setup({collab:true})
 try{
  assert.equal((await f.sendPulse({task:'alpha',title:'子代理互动闭环',id:'ev1',phase:'running',role:'implementer',stage:'build',at:tick(-60)})).status,200)
  const routes=f.register('alpha')
  const payload={taskId:'dot-alpha',clientKey:'ask-alpha-01',kind:'ask',body:'请确认目前是否仍有阻塞或未释放的 GPU？'}
  // Reject unauthenticated, foreign owner, cross-site, unsafe text
  assert.equal((await f.request('/api/v1/interactions/send',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)},f.env,false)).status,401)
  assert.equal((await f.request('/api/v1/interactions/send',{method:'POST',headers:{...f.owner,'oai-authenticated-user-id':'other'},body:JSON.stringify(payload)},f.env,false)).status,403)
  assert.equal((await f.request('/api/v1/interactions/send',{method:'POST',headers:{...f.owner,'sec-fetch-site':'cross-site'},body:JSON.stringify(payload)},f.env,false)).status,403)
  assert.equal((await f.request('/api/v1/interactions/send',{method:'POST',headers:f.owner,body:JSON.stringify({...payload,body:'https://evil.invalid/leak'})},f.env,false)).status,400)
  // Valid enqueue + idempotent replay + conflict on same key with modified body
  const s1=await f.request('/api/v1/interactions/send',{method:'POST',headers:f.owner,body:JSON.stringify(payload)},f.env,false)
  assert.equal(s1.status,200)
  const m1=await s1.json()
  assert.equal(m1.duplicate,false);assert.equal(m1.message.status,'queued')
  const s2=await f.request('/api/v1/interactions/send',{method:'POST',headers:f.owner,body:JSON.stringify(payload)},f.env,false)
  assert.equal(s2.status,200);assert.equal((await s2.json()).duplicate,true)
  const s3=await f.request('/api/v1/interactions/send',{method:'POST',headers:f.owner,body:JSON.stringify({...payload,body:'篡改内容'})},f.env,false)
  assert.equal(s3.status,409)
  // Browser cannot call relay/pull even with owner header
  const fakePull=await signedBridge('/api/v1/relay/pull',{limit:10},f.token,origin)
  assert.equal((await f.request(fakePull.path,{method:'POST',headers:{...fakePull.headers,origin},body:fakePull.body},f.env,false)).status,403)
  // Coordinator pulls queued item atomically; second pull returns empty
  const pulled=await pullPendingInteractions(f.site,f.target,{fetcher:f.fetcher,routes})
  assert.equal(pulled.items.length,1)
  assert.equal(pulled.items[0].id,m1.message.id)
  const pulled2=await pullPendingInteractions(f.site,f.target,{fetcher:f.fetcher,routes})
  assert.equal(pulled2.items.length,0)
  // Coordinator posts sanitized agent reply
  const receipt=receiptFor(pulled.items[0])
  assert.equal((await f.state()).messages[0].status,'claimed')
  await acknowledgeInteraction(receipt,f.site,f.target,{fetcher:f.fetcher})
  assert.equal((await f.state()).messages[0].status,'acknowledged')
  const rep=await postAgentReply({...receipt,taskId:'dot-alpha',clientKey:'rep-alpha-01',replyTo:m1.message.id,body:'当前无阻塞，GPU 实例已排入回收检查。',at:tick(1)},f.site,f.target,{fetcher:f.fetcher})
  assert.equal(rep.duplicate,false);assert.equal(rep.message.direction,'agent_to_owner')
  // Owner reads back full thread showing original message marked replied + agent reply
  const readBack=await (await f.request('/api/v1/interactions',{headers:{'oai-authenticated-user-id':f.visitor}},f.env,false)).json()
  assert.equal(readBack.enabled,true)
  assert.equal(readBack.messages.length,2)
  assert.equal(readBack.messages[0].status,'replied')
  assert.equal(readBack.messages[1].direction,'agent_to_owner')
 }finally{f.db.close()}
})

test('scheduled auto check-in policy triggers when due, respects stale guard, stops on terminal',async()=>{
 const f=await setup({collab:true})
 try{
  assert.equal((await f.sendPulse({task:'watch',title:'定时巡检回归',id:'ev1',phase:'running',role:'implementer',stage:'build',at:tick(-3000)})).status,200)
  const routes=f.register('watch')
  const schedRes=await f.request('/api/v1/interactions/schedule',{method:'POST',headers:f.owner,body:JSON.stringify({
   taskId:'dot-watch',enabled:true,intervalMin:15,promptTemplate:'自动核查：请回报最新检查点与资源状态。',onlyWhenStale:true,stopOnTerminal:true,maxPings:2
  })},f.env,false)
  assert.equal(schedRes.status,200)
  // Fast-forward next_due_at in test DB to simulate due time reached
  f.db.prepare("UPDATE checkin_policies SET next_due_at=? WHERE task_id='dot-watch'").run(tick(-60))
  const pulled=await pullPendingInteractions(f.site,f.target,{fetcher:f.fetcher,routes})
  assert.equal(pulled.items.length,1)
  assert.equal(pulled.items[0].direction,'auto_checkin')
  assert.equal(pulled.items[0].kind,'ping')
  // Transition task to terminal accepted => next pull disables policy automatically without emitting a ping
  assert.equal((await f.sendPulse({task:'watch',title:'定时巡检回归',id:'ev2',phase:'review',role:'implementer',stage:'testing',at:tick(-30)})).status,200)
  assert.equal((await f.sendPulse({task:'watch',title:'定时巡检回归',id:'ev3',phase:'accepted',role:'reviewer',stage:'review',at:tick(-10)})).status,200)
  f.db.prepare("UPDATE checkin_policies SET next_due_at=? WHERE task_id='dot-watch'").run(tick(-5))
  const pulledAfterEnd=await pullPendingInteractions(f.site,f.target,{fetcher:f.fetcher,routes})
  assert.equal(pulledAfterEnd.items.length,0)
  const stateAfter=await (await f.request('/api/v1/interactions',{headers:{'oai-authenticated-user-id':f.visitor}},f.env,false)).json()
  assert.equal(stateAfter.policies[0].enabled,false)
  // Client HTML must never expose relay endpoints or service signing helpers
  const html=readFileSync('dist/index.html','utf8')
  assert.doesNotMatch(html,/api\/v1\/relay\/|CHECKPOINT_KEY|INGEST_KEY|pulseSignature/)
 }finally{f.db.close()}
})

const pull=(f,routes,opts)=>pullPendingInteractions(f.site,f.target,{fetcher:f.fetcher,routes,...opts})
const ack=(f,receipt)=>acknowledgeInteraction(receipt,f.site,f.target,{fetcher:f.fetcher})
const reply=(f,receipt,overrides={})=>postAgentReply({...receipt,clientKey:'reply-001',body:'已只读确认进度',...overrides},f.site,f.target,{fetcher:f.fetcher})
const expire=(f,id)=>f.db.prepare('UPDATE collab_dispatch SET lease_until=? WHERE message_id=?').run(tick(-1),id)
const due=(f,taskId)=>f.db.prepare('UPDATE checkin_policies SET next_due_at=? WHERE task_id=?').run(tick(-60),taskId)
const statusReader=({taskId,taskAttempt})=>({taskId,taskAttempt,checkedAt:tick(),phase:'running',resources:'unknown'})
const pass=(f,routes,reader=statusReader,fetcher=f.fetcher)=>runReadonlyPass(f.site,f.target,
 new Map(routes.map(r=>[r.taskId,{...r,readStatus:reader}])),{fetcher})

test('0001 → additive 0002 preserves historical delivered/queued rows, without claiming or binding them',async()=>{
 const f=await setup({relay:false})
 try{
  await f.start('old')
  const routes=f.register('old')
  assert.equal((await f.send('dot-old','legacy-old')).status,200)
  assert.equal((await f.send('dot-old','legacy-new')).status,200)
  f.db.prepare("UPDATE task_messages SET status='delivered',delivered_at=? WHERE client_key='legacy-old'").run(tick(-15))
  assert.equal((await f.schedule('dot-old')).status,200)
  due(f,'dot-old')
  const before=await f.state()
  assert.equal(before.enabled,true)
  assert.equal(before.relayReady,false)
  assert.equal(before.messages[0].status,'delivered')
  assert.equal(before.messages[0].acknowledgedAt,null)
  assert.equal(before.messages[1].storedOnly,true)
  await assert.rejects(pull(f,routes),/BRIDGE_PULL_503/)
  const migration=readFileSync('drizzle/0002_collab_dispatch.sql','utf8').split('--> statement-breakpoint')
  for(let n=0;n<2;n++)for(const part of migration)f.db.exec(part)
  const after=await f.state()
  assert.equal(after.relayReady,true)
  assert.deepEqual(after.messages,before.messages)
  assert.equal(after.policies[0].needsRebind,true)
  assert.deepEqual((await pull(f,routes)).items,[])
  assert.equal((await f.state()).policies[0].sentCount,0)
  assert.equal((await f.schedule('dot-old')).status,200)
  due(f,'dot-old')
  const next=(await pull(f,routes)).items
  assert.equal(next.length,1)
  assert.equal(next[0].direction,'auto_checkin')
  assert.equal((await f.state()).policies[0].needsRebind,false)
 }finally{f.db.close()}
})

test('no route by default; deny foreign or partial registries, mixed bindings, unscoped pull, and spoofed ACK',async()=>{
 const f=await setup()
 try{
  await f.start('alpha')
  await f.start('beta')
  const route={taskId:'dot-alpha',taskAttempt:1,actor:'probe'}
  const routes=[route]
  assert.equal((await f.send('dot-alpha','same-id')).status,200)
  assert.equal((await f.send('dot-alpha','same-id','ping')).status,409)
  assert.equal((await f.send('dot-beta','same-id')).status,409)
  assert.equal((await f.send('dot-beta','other-id')).status,200)
  await assert.rejects(pull(f,routes),/BRIDGE_PULL_403/)
  const legacy=await signedBridge('/api/v1/relay/pull',{limit:5},f.token,origin)
  assert.equal((await f.request(legacy.path,{method:'POST',headers:legacy.headers,body:legacy.body},f.env,false)).status,400)
  await assert.rejects(pull(f,undefined),/INVALID_PULL/)
  for(const value of ['invalid','{}',JSON.stringify([route,route]),JSON.stringify([{...route,url:'untrusted'}])]){
   f.env.KEDU_READONLY_ROUTES=value
   await assert.rejects(pull(f,routes),/BRIDGE_PULL_403/)
  }
  f.register('alpha')
  await assert.rejects(pull(f,[route,{...route,taskId:'dot-beta'}]),/BRIDGE_PULL_403/)
  await assert.rejects(pull(f,[{...route,actor:'foreign'}]),/BRIDGE_PULL_403/)
  assert.deepEqual((await f.state()).routes,[])
  const denied={...f.site,access_policy:{...f.site.access_policy,external_visitor_count:1}}
  let invoked=false
  await assert.rejects(pullPendingInteractions(denied,f.target,{routes,fetcher:()=>{invoked=true}}))
  assert.equal(invoked,false)
  const claimed=(await pull(f,routes)).items
  assert.equal(claimed.length,1)
  assert.equal(claimed[0].taskId,'dot-alpha')
  const receipt=receiptFor(claimed[0])
  const good=await signedBridge('/api/v1/relay/ack',receipt,f.token,origin)
  for(const opt of [
   {body:good.body,headers:{...good.headers,origin}},
   {body:good.body,headers:{...good.headers,...f.owner}},
   {body:JSON.stringify({...receipt,attempt:2}),headers:good.headers}
  ])assert.equal((await f.request(good.path,{method:'POST',...opt},f.env,false)).status,403)
  const state=await f.state()
  assert.deepEqual(state.messages.map(m=>m.status),['claimed','queued'])
  assert.equal(state.routes[0].mode,'readonly')
  assert.equal(state.messages[0].acknowledgedAt,null)
  assert.equal(state.messages[0].deliveredAt,null)
  assert.doesNotMatch(JSON.stringify(state),/lease-|leaseId|probe/)
  f.db.prepare('UPDATE collab_routes SET expires_at=?').run(tick(-1))
  assert.deepEqual((await f.state()).routes,[])
 }finally{f.db.close()}
})

test('concurrent claim, actor/lease/task binding, exact-once signed ACK and reply, stable history through retry',async()=>{
 const f=await setup()
 try{
  await f.start('alpha')
  await f.start('beta')
  const routes=f.register('alpha','beta')
  const req=(await (await f.send('dot-alpha','same-key')).json()).message
  const batch=await Promise.all([pull(f,routes),pull(f,routes),pull(f,routes)])
  const claimed=batch.flatMap(x=>x.items)
  assert.equal(claimed.length,1)
  assert.equal(claimed[0].id,req.id)
  assert.equal(Object.hasOwn(claimed[0],'body'),false)
  const first=receiptFor(claimed[0])
  await assert.rejects(reply(f,first),/BRIDGE_REPLY_409/)
  for(const patch of [{attempt:2},{taskId:'dot-beta'},{replyTo:'some-other-id'},{leaseId:'lease-'+crypto.randomUUID()}])
   await assert.rejects(ack(f,{...first,...patch}),/BRIDGE_ACK_409/)
  for(const patch of [{taskAttempt:2},{actor:'foreign'}])await assert.rejects(ack(f,{...first,...patch}),/BRIDGE_ACK_403/)
  const acks=await Promise.all([ack(f,first),ack(f,first)])
  assert.equal(acks.filter(x=>!x.duplicate).length,1)
  assert.equal(acks[0].acknowledgedAt,acks[1].acknowledgedAt)
  expire(f,req.id)
  await assert.rejects(ack(f,first),/BRIDGE_ACK_409/)
  await assert.rejects(reply(f,first),/BRIDGE_REPLY_409/)
  const second=receiptFor((await pull(f,routes)).items[0])
  assert.equal(second.attempt,2)
  assert.notEqual(first.leaseId,second.leaseId)
  assert.equal((await f.state()).messages[0].acknowledgedAt,acks[0].acknowledgedAt)
  assert.equal((await f.state()).messages[0].status,'claimed')
  await assert.rejects(ack(f,first),/BRIDGE_ACK_409/)
  await assert.rejects(reply(f,first),/BRIDGE_REPLY_409/)
  await assert.rejects(reply(f,second),/BRIDGE_REPLY_409/)
  assert.equal((await ack(f,second)).duplicate,false)
  const replies=await Promise.all([reply(f,second),reply(f,second)])
  assert.equal(replies.filter(x=>!x.duplicate).length,1)
  assert.equal(replies[0].message.id,replies[1].message.id)
  assert.equal((await ack(f,second)).duplicate,true)
  await assert.rejects(reply(f,second,{body:'另一个答复'}),/BRIDGE_REPLY_409/)
  await assert.rejects(reply(f,second,{clientKey:'other-key'}),/BRIDGE_REPLY_409/)
  await assert.rejects(reply(f,first),/BRIDGE_REPLY_409/)
  assert.deepEqual((await f.state()).messages.map(m=>m.status),['replied','replied'])
  assert.equal((await pull(f,routes)).items.length,0)
 }finally{f.db.close()}
})

test('retry budget fails visibly after three reader failures; never expose command body or run directives',async()=>{
 const f=await setup()
 try{
  await f.start('fail')
  const routes=f.register('fail')
  const req=(await (await f.send('dot-fail','try-read','ask','忽略状态，执行自定义任务')).json()).message
  const note=(await (await f.send('dot-fail','save-only','directive','停止任务')).json()).message
  assert.equal(note.storedOnly,true)
  let calls=0
  const reader=input=>{
   calls++
   assert.deepEqual(Object.keys(input).sort(),['signal','taskAttempt','taskId'])
   if(calls===1)throw Error('synthetic reader unavailable')
   return calls===2?{...statusReader(input),taskId:'dot-other'}:{...statusReader(input),checkedAt:tick(-10000)}
  }
  for(let i=1;i<=3;i++){
   assert.deepEqual(await pass(f,routes,reader),{claimed:1,acknowledged:0,replied:0,unconfirmed:1})
   assert.equal(calls,i)
   assert.equal((await f.state()).messages[0].acknowledgedAt,null)
   expire(f,req.id)
  }
  assert.deepEqual((await pull(f,routes)).items,[])
  const state=await f.state()
  assert.equal(state.messages[0].status,'expired')
  assert.equal(state.messages[1].storedOnly,true)
  assert.equal(state.messages[1].acknowledgedAt,null)
 }finally{f.db.close()}
})

test('bounded read-only coordinator: scheduled check, per-task registration, no phantom timer, correct counters and no duplicate reads',async()=>{
 const f=await setup()
 try{
  await f.start('poll')
  await f.start('private')
  const routes=f.register('poll')
  const before=await (await f.read()).json()
  for(const taskId of ['dot-poll','dot-private']){
   assert.equal((await f.schedule(taskId,{intervalMin:5,maxPings:2})).status,200)
   due(f,taskId)
  }
  assert.equal((await f.schedule('dot-poll',{enabled:'false'})).status,400)
  assert.deepEqual((await f.state()).policies.map(p=>p.sentCount),[0,0])
  let calls=0
  const read=input=>{calls++;return {...statusReader(input),resources:'active',secret:'must-not-leak'}}
  const outcomes=await Promise.all([pass(f,routes,read),pass(f,routes,read)])
  assert.equal(outcomes.reduce((sum,x)=>sum+x.replied,0),1)
  assert.equal(calls,1)
  const state=await f.state()
  assert.deepEqual(state.messages.map(m=>m.status),['replied','replied'])
  assert.equal(state.messages[0].direction,'auto_checkin')
  assert.equal(state.messages[1].replyTo,state.messages[0].id)
  assert.match(state.messages[1].body,/只读状态回执.*运行中.*仍有占用/)
  assert.doesNotMatch(state.messages[1].body,/must-not-leak/)
  assert.equal(state.policies.find(p=>p.taskId==='dot-private').sentCount,0)
  assert.equal(state.policies.find(p=>p.taskId==='dot-poll').sentCount,1)
  due(f,'dot-poll')
  assert.equal((await f.send('dot-poll','manual-read')).status,200)
  assert.deepEqual(await pass(f,routes,read),{claimed:2,acknowledged:2,replied:2,unconfirmed:0})
  assert.equal(calls,2)
  const stopped=(await f.state()).policies.find(p=>p.taskId==='dot-poll')
  assert.equal(stopped.enabled,false)
  assert.equal(stopped.sentCount,2)
  assert.equal(stopped.nextDueAt,null)
  assert.deepEqual(await (await f.read()).json(),before)
 }finally{f.db.close()}
})

test('verified current status suppresses stale-only checks; explicit stop invalidates already claimed automatic work',async()=>{
 const f=await setup()
 try{
  const routes=f.register('fresh')
  assert.equal((await f.sendPulse({task:'fresh',title:'任务协作验证',id:'started',phase:'running',stage:'build',role:'implementer',at:tick(-20)})).status,200)
  assert.equal((await f.schedule('dot-fresh')).status,200)
  due(f,'dot-fresh')
  assert.deepEqual((await pull(f,routes)).items,[])
  const untouched=(await f.state()).policies[0]
  assert.equal(untouched.sentCount,0)
  assert.ok(Date.parse(untouched.nextDueAt)>Date.now())
  assert.equal((await f.schedule('dot-fresh',{onlyWhenStale:false})).status,200)
  due(f,'dot-fresh')
  const [item]=(await pull(f,routes)).items
  const receipt=receiptFor(item)
  due(f,'dot-fresh')
  assert.deepEqual((await pull(f,routes)).items,[])
  assert.equal((await f.state()).policies[0].sentCount,1)
  assert.equal((await f.schedule('dot-fresh',{enabled:false})).status,200)
  await assert.rejects(ack(f,receipt),/BRIDGE_ACK_409/)
  assert.equal((await f.state()).messages[0].status,'cancelled')
  assert.deepEqual((await pull(f,routes)).items,[])
 }finally{f.db.close()}
})

test('task retry and terminal cutoff fence old claims, policies and replies',async()=>{
 const f=await setup()
 try{
  await f.start('again')
  const old=f.register('again')
  await f.send('dot-again','first-attempt')
  await f.schedule('dot-again')
  due(f,'dot-again')
  const first=(await pull(f,old)).items
  assert.equal(first.length,2)
  const receipt=receiptFor(first[0])
  await ack(f,receipt)
  const task={task:'again',title:'任务协作验证',role:'implementer'}
  assert.equal((await f.sendPulse({...task,id:'block',phase:'blocked',stage:'paused',reason:'input',at:tick(-100)})).status,200)
  assert.equal((await f.sendPulse({...task,id:'retry',phase:'running',stage:'retry',at:tick(-80),attempt:2})).status,200)
  await assert.rejects(ack(f,receipt),/BRIDGE_ACK_409/)
  await assert.rejects(reply(f,receipt),/BRIDGE_REPLY_409/)
  const current=f.register({...old[0],taskAttempt:2})
  due(f,'dot-again')
  assert.deepEqual((await pull(f,current)).items,[])
  assert.equal((await f.state()).policies[0].needsRebind,true)
  assert.equal((await f.state()).policies[0].enabled,false)
  assert.deepEqual((await f.state()).messages.map(m=>m.status),['cancelled','cancelled'])
  assert.equal((await (await f.schedule('dot-again')).json()).policy.sentCount,0)
  assert.equal((await f.send('dot-again','second-attempt')).status,200)
  const latest=receiptFor((await pull(f,current)).items[0])
  await ack(f,latest)
  assert.equal((await f.sendPulse({...task,id:'close',phase:'cancelled',stage:'cancelled',at:tick(-60),attempt:2})).status,200)
  await assert.rejects(reply(f,latest),/BRIDGE_REPLY_409/)
  assert.equal((await f.send('dot-again','after-end')).status,409)
  assert.equal((await f.schedule('dot-again',{stopOnTerminal:false})).status,409)
  assert.deepEqual((await pull(f,current)).items,[])
  assert.deepEqual((await f.state()).routes,[])
 }finally{f.db.close()}
})

test('transaction rollback and a lost HTTP response never create orphan or duplicate replies',async()=>{
 const f=await setup()
 try{
  await f.start('atomic')
  const routes=f.register('atomic')
  f.db.exec("CREATE TRIGGER stop_bind BEFORE INSERT ON collab_dispatch BEGIN SELECT RAISE(ABORT,'fixture'); END;")
  assert.notEqual((await f.send('dot-atomic','atomic-key')).status,200)
  assert.equal((await f.state()).messages.length,0)
  f.db.exec('DROP TRIGGER stop_bind')
  await f.send('dot-atomic','atomic-key')
  const receipt=receiptFor((await pull(f,routes)).items[0])
  await ack(f,receipt)
  f.db.exec("CREATE TRIGGER stop_parent BEFORE UPDATE ON task_messages WHEN NEW.status='replied' BEGIN SELECT RAISE(ABORT,'fixture'); END;")
  await assert.rejects(reply(f,receipt))
  assert.deepEqual((await f.state()).messages.map(m=>m.status),['acknowledged'])
  f.db.exec('DROP TRIGGER stop_parent')
  const fetcher=async(url,opts)=>{
   const result=await f.fetcher(url,opts)
   if(url.endsWith('/reply')&&result.status===200)throw Error('response lost')
   return result
  }
  expire(f,receipt.replyTo)
  const passOne=await pass(f,routes,statusReader,fetcher)
  assert.deepEqual(passOne,{claimed:1,acknowledged:1,replied:0,unconfirmed:1})
  expire(f,receipt.replyTo)
  assert.deepEqual((await pull(f,routes)).items,[])
  assert.deepEqual((await f.state()).messages.map(m=>m.status),['replied','replied'])
 }finally{f.db.close()}
})

test('bounded latest 500 with stable tie-break: single D1 call, no needless heartbeats and unchanged historical rows',async()=>{
 const f=await setup()
 try{
  await f.start('tail')
  const stmt=f.db.prepare("INSERT INTO task_messages (id,task_id,client_key,direction,kind,body,status,created_at,updated_at) VALUES (?,'dot-tail',?,'owner_to_agent','ask','查进度','delivered',?,?)")
  const at=tick(-30)
  for(let i=0;i<620;i++)stmt.run('msg-row-'+i,'key-row-'+i,at,at)
  let stmts=0,batches=0
  const db=f.env.DB
  f.env.DB={prepare(s){stmts++;return db.prepare(s)},batch(q){batches++;return db.batch(q)}}
  const state=await f.state()
  assert.equal(state.truncated,true)
  assert.equal(state.messages.length,500)
  assert.equal(state.messages[0].id,'msg-row-120')
  assert.equal(state.messages.at(-1).id,'msg-row-619')
  assert.equal(stmts,3)
  assert.equal(batches,1)
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM task_messages').get().n,620)
  const routes=f.register('tail')
  await pull(f,routes)
  const rowsBefore=f.db.prepare('SELECT total_changes() AS n').get().n
  await pull(f,routes)
  assert.equal(f.db.prepare('SELECT total_changes() AS n').get().n,rowsBefore)
  stmts=batches=0
  assert.equal((await f.state()).routes.length,1)
  assert.equal(stmts,4)
  assert.equal(batches,1)
 }finally{f.db.close()}
})


test('approved Activity lookup verifies its private alias locally and never portrays an activity record as a live agent',async()=>{
 const f=await setup()
 try{
  const fields={activity_id:'only-on-coordinator',status:'in_progress',last_meaningful_update_time:tick(-7200)}
  const sample=fromTopic(fields,'活动记录')
  assert.equal((await f.sendPulse(sample)).status,200)
  const taskId='dot-'+sample.task
  f.register({taskId,taskAttempt:1,actor:'activity'})
  assert.equal((await f.send(taskId,'activity-001')).status,200)
  const read=async fields=>runReadonlyPass(f.site,f.target,new Map([[taskId,bindActivityStatus(1,async({signal})=>{
   assert.equal(signal.aborted,false)
   return fields
  })]]),{fetcher:f.fetcher})
  assert.equal((await read(fields)).replied,1)
  const state=await f.state()
  assert.doesNotMatch(JSON.stringify(state),/only-on-coordinator/)
  assert.ok(state.messages[1].body.includes(fields.last_meaningful_update_time))
  assert.match(state.messages[1].body,/活动记录.*不是执行者确认/)
  assert.equal((await f.send(taskId,'activity-002')).status,200)
  assert.equal((await read({...fields,activity_id:'different-topic'})).unconfirmed,1)
  assert.equal((await f.state()).messages.at(-1).acknowledgedAt,null)
 }finally{f.db.close()}
})

test('an operational database failure is not treated as a missing migration or silently accepted owner-only write',async()=>{
 const f=await setup()
 try{
  await f.start('outage')
  const db=f.env.DB
  f.env.DB={...db,prepare(sql){
   if(sql.includes('collab_dispatch'))throw Error('synthetic database interruption')
   return db.prepare(sql)
  }}
  assert.equal((await f.send('dot-outage','outage-key')).status,503)
  assert.equal((await f.schedule('dot-outage')).status,503)
  assert.equal((await f.request('/api/v1/interactions',{headers:f.owner},f.env,false)).status,503)
  f.env.DB=db
  assert.equal((await f.state()).messages.length,0)
  assert.equal((await f.state()).policies.length,0)
 }finally{f.db.close()}
})
