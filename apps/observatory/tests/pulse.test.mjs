import {test} from 'node:test'
import {randomBytes,createHmac} from 'node:crypto'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {local} from './helpers.mjs'
import {pulseInput,pulseSignature} from '../src/pulse.mjs'
import {deriveCheckpointKey,privateTarget,publishPulse,signedPulse} from '../adapter/pulse.mjs'
import {stateOf} from '../src/contract.mjs'
import {examples} from '../src/examples.mjs'
import {hashText} from '../src/handler.mjs'
const origin='https://instrument.example.invalid',projectId='synthetic'
const tick=(n=0)=>new Date(Date.now()+n*1000).toISOString()
const demo=(opts={})=>({task:'design',title:'隔离测试 · 排版',id:'dispatch',phase:'requested',role:'coordinator',at:tick(-150),stage:'dispatch',...opts})
async function sandbox(worker){
 const f=await local(worker),token=randomBytes(32).toString('hex')
 f.env.CHECKPOINT_KEY=await deriveCheckpointKey(token,origin)
 const send=async(raw,opts={},extra={},env=f.env)=>{
  const m=await signedPulse(raw,token,origin,opts)
  return f.request(m.path,{method:'POST',headers:{...m.headers,...extra},body:m.body},env,false)
 }
 const json=async()=>await(await f.read()).json()
 const site={id:projectId,current_live_url:origin+'/',current_user_role:'owner',status:'active',access_mode:'custom',siwc_bypass_bearer_token:token,access_policy:{project_id:projectId,access_mode:'custom',allowed_users:[{role:'owner',account_user_id:'a'}],allowed_account_user_ids:['a'],allowed_editors:[],allowed_groups:[],allowed_workspace_group_ids:[],allowed_tenant_group_ids:[],external_visitor_count:0}}
 const fetcher=async(url,opt)=>{
  assert.equal(new URL(url).origin,origin)
  assert.equal(opt.redirect,'manual');assert.equal(opt.credentials,'omit')
  assert.equal(opt.headers['oai-sites-authorization'],'Bearer '+token)
  delete opt.headers['oai-sites-authorization']
  return f.request(new URL(url).pathname,opt,f.env,false)
 }
 return {...f,token,send,json,site,fetcher,target:{origin,projectId}}
}

test('publish → start → two more verified changes → old terminal task/event bytes unchanged',async()=>{
 const f=await sandbox()
 const r={...examples(),stream:'counter-feed'}
 r.tasks=r.tasks.slice(-1);r.events=r.events.filter(e=>e.taskId===r.tasks[0].id)
 assert.equal((await f.post(r)).status,200)
 const old=await f.json()
 for(const [i,row] of [demo(),demo({id:'begin',role:'implementer',phase:'running',stage:'started',at:tick(-140)}),
  demo({id:'test',role:'implementer',phase:'review',stage:'testing',at:tick(-100)}),
  demo({id:'sign',role:'reviewer',phase:'accepted',stage:'review',at:tick(-64)})].entries()){
   const {write,read}=await publishPulse(row,f.site,f.target,{fetcher:f.fetcher})
   assert.equal(write.duplicate,false);assert.equal(write.revision,2+i);assert.equal(read.revision,write.revision)
   assert.deepEqual(Object.keys(read).sort(),['digest','eventId','observedAt','revision','taskId'])
   const rec=await f.json()
   assert.equal(rec.tasks[0].phase,row.phase);assert.equal(rec.tasks[0].updatedAt,row.at)
   assert.deepEqual(rec.tasks.slice(1),old.tasks);assert.deepEqual(rec.events.filter(e=>e.taskId===old.tasks[0].id),old.events)
   assert.equal(rec.events.length,old.events.length+i+1)
 }
 const rec=await f.json()
 assert.equal(rec.tasks[0].actor.name,'执行代理')
 assert.equal((await f.send(demo({id:'later',phase:'running',stage:'started',at:tick()}))).status,409)
 assert.equal((await f.post({...rec,revision:6,tasks:[{...rec.tasks[0],title:'换名'},...rec.tasks.slice(1)]})).status,409)
})
test('checkpoint MAC pinned to exact host, path, time, body. No browser, unsigned, wrong key or rotated token',async()=>{
 const f=await sandbox(),raw=demo(),k=f.env.CHECKPOINT_KEY
 assert.equal(k,createHmac('sha256',f.token).update('kedu/checkpoint/v1\n'+origin).digest('hex'))
 const m=await signedPulse(raw,f.token,origin)
 for(const extra of [{origin},{'sec-fetch-site':'same-origin'},{'oai-authenticated-user-id':f.visitor},{'oai-authenticated-user-email':''},{'x-note-signature':'a'.repeat(64)}])
  assert.equal((await f.send(raw,{},extra)).status,403)
 for(const env of [{OWNER_SHA256:''},{CHECKPOINT_KEY:''},{CHECKPOINT_KEY:'f'.repeat(64)}])assert.equal((await f.send(raw,{},{},{...f.env,...env})).status,403)
 assert.equal((await f.send(raw,{},{},{...f.env,SITE_HOST:'other.invalid'})).status,503)
 assert.equal((await f.request('/api/v1/receipt',{method:'POST',body:m.body,headers:m.headers})).status,403)
 assert.equal((await f.request('/api/v1/checkpoint',{method:'POST',body:' '+m.body,headers:m.headers})).status,403)
 assert.equal((await f.request('/api/v1/checkpoint',{method:'GET'})).status,405)
 assert.equal((await f.send(raw,{at:Math.floor(Date.now()/1000)-91})).status,403)
 assert.equal((await f.send(raw,{receipt:true})).status,404)
 assert.equal((await f.read()).status,204)
})
test('producer and signed Worker reject raw prompts, unbounded text, URLs, unknown fields and invalid enums',async()=>{
 const f=await sandbox(),path='/api/v1/checkpoint',at=String(Math.floor(Date.now()/1000))
 for(const issue of [{task:'reading',id:'123'},{title:'https://invalid.example/'},{prompt:'不要保留'},{title:'abc secret'},{actor:'私人'},{phase:'accepted'},{stage:'running'},{role:'assistant'},{id:'a123456789101'},{at:'2000'},{reason:'unknown'}]){
  const raw=demo(issue);assert.throws(()=>pulseInput(raw))
  const body=JSON.stringify(raw)
  const headers={'content-type':'application/json','x-observed-seconds':at,'x-note-signature':await pulseSignature(f.env.CHECKPOINT_KEY,path,at,body)}
  assert.equal((await f.request(path,{method:'POST',body,headers})).status,400)
 }
 assert.equal((await f.read()).status,204)
})
test('same event id + byte-identical payload idempotent; mismatched or later edits fail; CAS parallel',async()=>{
 const f=await sandbox(),one=demo(),two=demo({task:'other',title:'第二任务'})
 const result=await Promise.all([f.send(one),f.send(two),f.send(one)])
 assert.deepEqual(result.map(r=>r.status),[200,200,200])
 assert.equal((await f.json()).revision,2)
 assert.equal((await (await f.send(one)).json()).duplicate,true)
 assert.equal((await f.send({...one,role:'implementer'})).status,409)
 assert.equal((await f.send({...one,title:'改写'},{receipt:true})).status,409)
 assert.equal((await f.send({...one,id:'new',at:tick(-200)})).status,409)
 assert.equal((await f.send({...one,id:'new',at:tick(70)})).status,409)
 assert.equal((await f.send({...one,id:'new',at:tick(-8*86400)})).status,409)
 assert.equal((await f.json()).revision,2)
})
test('a failed launch cannot silently become running; explicit next attempt; independent stale clock',async()=>{
 const f=await sandbox(),one=demo({at:tick(-2700)})
 assert.equal((await f.send(one)).status,200)
 const other=demo({task:'other',title:'别的任务'})
 assert.equal((await f.send(other)).status,200)
 assert.equal(stateOf((await f.json()).tasks[1],Date.now()).stale,true)
 const bad=demo({id:'failure',phase:'failed',stage:'started',reason:'startup',at:tick(-100)})
 assert.equal((await f.send(bad)).status,200)
 const start=demo({id:'begin',phase:'running',stage:'started',role:'implementer',at:tick(-50)})
 assert.equal((await f.send(start)).status,409)
 assert.equal((await f.send({...start,attempt:2,stage:'retry'})).status,200)
 assert.deepEqual((await f.json()).events.filter(e=>e.taskId==='dot-design').map(e=>e.kind),['retry','error','request'])
 assert.equal((await f.send(bad,{receipt:true})).status,200)
})
test('sender requires metadata of sole matching private owner; origin and token never forwarded on redirects',async()=>{
 const f=await sandbox(),p=f.site.access_policy
 for(const issue of [{current_user_role:'editor'},{access_mode:'public'},{current_live_url:'https://elsewhere.invalid/'},{status:'deleting'},
  {access_policy:{...p,allowed_users:[]}},{access_policy:{...p,allowed_account_user_ids:['b']}},{access_policy:{...p,allowed_editors:[{}]}},
  {access_policy:{...p,allowed_groups:[{}]}},{access_policy:{...p,external_visitor_count:1}}]){
  assert.throws(()=>privateTarget({...f.site,...issue},f.target))
 }
 let calls=0
 await assert.rejects(()=>publishPulse(demo(),f.site,f.target,{fetcher:async()=>{calls++;return new Response(null,{status:302})}}),/CHECKPOINT_302/)
 assert.equal(calls,1)
})
test('lost acknowledgement after commit is retried idempotently, verified separately, no duplicated event',async()=>{
 const f=await sandbox();let calls=0
 const result=await publishPulse(demo(),f.site,f.target,{fetcher:async(...args)=>{
  const r=await f.fetcher(...args);if(++calls===1)throw Error('dropped');return r
 }})
 assert.equal(calls,3);assert.equal(result.write.duplicate,true);assert.equal(result.read.revision,1);assert.equal((await f.json()).events.length,1)
})
test('unchanged read returns no body only AFTER owner auth; stale ETag obtains new content',async()=>{
 const f=await sandbox();await f.send(demo())
 const answer=await f.read(),etag=answer.headers.get('etag')
 assert.equal(etag,'"kedu-'+await hashText(await answer.text())+'"')
 const h={'if-none-match':etag}
 const again=await f.read(h)
 assert.equal(again.status,304);assert.equal((await again.text()).length,0)
 assert.equal((await f.read({...h,'oai-authenticated-user-id':'other'})).status,403)
 assert.equal((await f.request('/api/v1/snapshot',{headers:h})).status,401)
 await f.send(demo({id:'now',phase:'running',stage:'started',at:tick()}))
 assert.equal((await f.read(h)).status,200)
})
test('dist Worker and HTML stay distinct: genuine hosted entry, receipt and client secrecy',async()=>{
 const worker=(await import('../dist/server/index.js')).default,f=await sandbox(worker)
 const entry=await f.request('/',{headers:{'oai-authenticated-user-id':f.visitor}},f.env,false)
 assert.equal(entry.status,200)
 const html=await entry.text()
 assert.doesNotMatch(html,/CHECKPOINT_KEY|INGEST_KEY|x-note-signature|api\/v1\/checkpoint|pulseSignature/)
 assert.ok(!html.includes(f.env.CHECKPOINT_KEY)&&!html.includes(f.token))
 assert.doesNotMatch(readFileSync('dist/index.html','utf8'),/CHECKPOINT_KEY|INGEST_KEY|x-note-signature|api\/v1\/checkpoint|pulseSignature/)
 assert.equal((await publishPulse(demo(),f.site,f.target,{fetcher:f.fetcher})).read.revision,1)
})
import {scopedCurl} from '../adapter/curl.mjs'
import {fromTopic} from '../adapter/activity.mjs'
test('curl: stdin only, pinned exact origin, no redirects/ambient file, no credentials in argv or result',async()=>{
 const f=await sandbox(),raw=demo(),m=await signedPulse(raw,f.token,origin)
 let call=0
 const fetcher=scopedCurl(origin,(bin,args,opt)=>{
  call++;assert.equal(bin,'/usr/bin/curl');assert.equal(args[0],'-q');assert.equal(opt.shell,false)
  assert.ok(args.includes('--no-location')&&args.includes('--proto'));assert.equal(args.includes('-k'),false)
  assert.ok(!args.join(' ').includes(f.token)&&!args.join(' ').includes(raw.title))
  assert.ok(opt.input.includes('Bearer '+f.token)&&opt.input.includes(raw.title))
  assert.equal(opt.input.split('\n').length,7)
  return '{"test":1}\n200\napplication/json'
 })
 const q={...m,method:'POST',redirect:'manual',credentials:'omit'}
 assert.deepEqual(await(await fetcher(origin+m.path,q)).json(),{test:1})
 for(const url of ['http://instrument.example.invalid/api/v1/checkpoint',origin+'.elsewhere/api/v1/checkpoint',origin+m.path+'?z',origin+'/api/v1/ingest']){
  await assert.rejects(()=>fetcher(url,q))
 }
 await assert.rejects(()=>fetcher(origin+m.path,{...q,headers:{...q.headers,'oai-sites-authorization':'Bearer '+f.token+'\nother'}}))
 assert.equal(call,1)
})
test('Activity adapter never sends raw fields; complete maps to review; unchanged poll cannot fabricate evidence or extra revisions',async()=>{
 const f=await sandbox(),fields={activity_id:'private_identifier',status:'in_progress',last_meaningful_update_time:tick(-108)}
 const raw=fromTopic(fields,'模型资料整理')
 assert.ok(!JSON.stringify(raw).includes('private_identifier'));assert.equal(raw.role,'collector')
 assert.equal((await f.send(raw)).status,200)
 assert.equal((await(await f.send(fromTopic(fields,'模型资料整理'))).json()).duplicate,true)
 assert.equal((await f.json()).revision,1)
 const conflict=fromTopic({...fields,status:'needs_attention'},'模型资料整理')
 assert.equal((await f.send(conflict)).status,409)
 const review=fromTopic({...fields,status:'complete',last_meaningful_update_time:tick(-12)},'模型资料整理')
 assert.equal((await f.send(review)).status,200)
 const t=(await f.json()).tasks[0];assert.equal(t.phase,'review');assert.equal(t.progress,null);assert.equal(t.acceptance,null)
 assert.equal(t.source,'monitor');assert.match(t.note,/尚未收到/)
 assert.equal(fromTopic({...fields,last_meaningful_update_time:null},'模型资料整理'),null)
 for(const k of ['description','attachments','source_message_ids','last_activity_at'])assert.throws(()=>fromTopic({...fields,[k]:'private'},'模型资料整理'))
})
test('Activity UTC microseconds: equivalent padding is a duplicate, distinct same-millisecond receipt is reported, time is never shifted',async()=>{
 const f=await sandbox(),base=tick(-100).split('.')[0]
 const make=digits=>fromTopic({activity_id:'private_identifier',status:'in_progress',last_meaningful_update_time:base+'.'+digits+'Z'},'公开别名')
 const one=make('123100'),different=make('123200')
 assert.deepEqual(one,make('1231'))
 assert.notEqual(one.id,different.id)
 assert.equal(one.at,different.at)
 assert.equal((await f.send(one)).status,200)
 assert.equal((await f.send(different)).status,409)
 assert.equal((await f.send(make('124000'))).status,200)
 const saved=await (await f.read()).json()
 assert.equal(saved.revision,2)
 assert.deepEqual(saved.events.map(e=>e.at),[base+'.124Z',one.at])
})

import {planTopics,publishTopics} from '../adapter/batch.mjs'
const project=(suffix,n=0,opts={})=>({approvedTitle:'已核对任务'+suffix,fields:{activity_id:'private_identifier_'+suffix,status:'in_progress',last_meaningful_update_time:tick(-124+n),...opts}})
test('single receive pass is preflighted, duplicate source rows collapse and no source credentials or title reach receipt output',async()=>{
 const f=await sandbox(),one=project('甲'),two=project('乙')
 let probes=0,options={fetcher:async(...args)=>{probes++;return f.fetcher(...args)}}
 const received=await publishTopics([one,two,one,project('丙',0,{last_meaningful_update_time:null})],f.site,f.target,options)
 assert.equal(received.failure,null)
 assert.equal(received.verified.length,2);assert.equal(probes,4)
 assert.deepEqual(received.skips,[{index:2,skipped:'DUPLICATE_SOURCE'},{index:3,skipped:'NO_EVIDENCE'}])
 const printed=JSON.stringify(received)
 for(const value of ['private_identifier','已核对任务',f.token,f.env.OWNER_SHA256])assert.equal(printed.includes(value),false)
 const again=await publishTopics([one,two],f.site,f.target,options)
 assert.equal(again.verified.every(row=>row.write.duplicate),true)
 assert.equal((await f.json()).revision,2)
 assert.throws(()=>planTopics([one,{...one,approvedTitle:'不一致'}]),/TOPIC_CONFLICT/)
 assert.throws(()=>planTopics(Array(31).fill(one)),/BATCH_LIMIT/)
 for(const row of [{...two,description:'reject'},project('丙',0,{attachments:[]}),{...one,approvedTitle:'https://private.invalid'}]){
  await assert.rejects(()=>publishTopics([one,row],f.site,f.target,options))
 }
 assert.equal(probes,8)
})
test('batch preserves a verified prefix, exposes current uncertainty, suppresses later requests, full replay resumes idempotently',async()=>{
 const f=await sandbox(),body=[project('甲'),project('乙'),project('丙')]
 let calls=0
 const partial=await publishTopics(body,f.site,f.target,{fetcher:(...args)=>++calls===4?new Response(null,{status:403}):f.fetcher(...args)})
 assert.equal(calls,4);assert.equal(partial.verified.length,1)
 assert.deepEqual(partial.failure,{index:1,code:'READBACK_403'})
 assert.deepEqual(partial.remaining,[1,2])
 assert.equal((await f.json()).revision,2)
 const done=await publishTopics(body,f.site,f.target,{fetcher:f.fetcher})
 assert.equal(done.failure,null)
 assert.deepEqual(done.verified.map(row=>row.write.duplicate),[true,true,false])
 const saved=await f.json();assert.equal(saved.revision,3);assert.equal(saved.events.length,3)
})
test('100-task full window is fail-closed: no truncation, no stale clock refresh and receipt lookup still works',async()=>{
 const f=await sandbox(),raw=demo()
 assert.equal((await f.send(raw)).status,200)
 const state=await f.json()
 const noActivity=examples().tasks.find(t=>t.id==='demo')
 for(let i=1;i<100;i++)state.tasks.push({...noActivity,id:'filler-'+i})
 state.revision=2
 assert.equal((await f.post(state)).status,200)
 const before=await f.json()
 const refused=await f.send(demo({task:'overflow'}))
 assert.ok([409,413].includes(refused.status))
 assert.deepEqual(await f.json(),before)
 assert.equal((await f.send(raw,{receipt:true})).status,200)
})
