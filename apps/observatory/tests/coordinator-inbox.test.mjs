import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {local} from './helpers.mjs'
import {patrolTick} from '../src/patrol-server.mjs'
import worker from '../dist/server/index.js'
const lease=()=> 'lease-'+randomUUID()
test('exact v18 private inbox: authority, 1/2 minute tasks, immediate record check, coordinator question/reply, expiry and no fake progress',async()=>{
 const f=await local(worker,{collab:true,relay:true})
 f.db.exec(readFileSync('drizzle/0018_patrol.sql','utf8'))
 Object.assign(f.env,{KEDU_REPORTS:'enabled',KEDU_ROOM_FANOUT:'enabled',KEDU_PATROL:'v1',KEDU_TICK_KEY:'b'.repeat(64),CHECKPOINT_KEY:'a'.repeat(64)})
 const owner={'oai-authenticated-user-id':f.visitor,'content-type':'application/json'}
 let n=0
 const rpc=(method,params={},headers=owner)=>f.request('/mcp',{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',id:++n,method,params})},f.env,false)
 const call=async(name,args={},headers=owner)=>{const r=await (await rpc('tools/call',{name,arguments:args},headers)).json();return r.result&&!r.result.isError?JSON.parse(r.result.content[0].text):null}
 const names=async()=>((await (await rpc('tools/list')).json()).result.tools.map(x=>x.name))
 const send=async(taskId,kind,body,clientKey='message-key-'+(++n))=>{
   const r=await f.request('/api/v1/interactions/send',{method:'POST',headers:owner,body:JSON.stringify({taskId,clientKey,kind,body})},f.env,false)
   assert.equal(r.status,200);return r.json()
 }
 const get=async()=>await (await f.request('/api/v1/snapshot',{headers:owner},f.env,false)).json()
 const status=async(task)=>(await call('kedu_task_status',{task})).clock
 const add=(task,kind,period)=>call('kedu_task_update',{task,title:'刻度任务 '+task,event:kind,kind,note:'接线回执',next:'只读核验',period})
 const fixed='滑动即时核实：请立即回报当前最新进展、卡点与计费资源状态。'
 try{
   assert.ok(await add('inbox-a','source',60));assert.ok(await add('inbox-b','progress',120))
   const oldNames=await names()
   assert.deepEqual(oldNames.sort(),['kedu_task_list','kedu_task_period','kedu_task_status','kedu_task_update'])
   const snap=await get();assert.equal(snap.stream,'counter-feed')
   const aa0=await status('inbox-a'),bb0=await status('inbox-b')
   assert.deepEqual([aa0.period,bb0.period,aa0.checkedAt,aa0.progressAt],[60,120,null,null])
   const a=(await send('dot-inbox-a','ask','请对比前后两个样例')).message
   const c=(await send('dot-inbox-b','directive','这是我的备忘')).message
   const muted=await send('dot-inbox-b','ping',fixed)
   assert.ok(!muted.checkedNow)
   f.env.KEDU_COORDINATOR_INBOX='owner-v1'
   assert.equal((await rpc('tools/list',{}, {'content-type':'application/json'})).status,401)
   assert.equal((await rpc('tools/list',{}, {...owner,'oai-authenticated-user-id':'someone-else'})).status,403)
   assert.equal((await rpc('tools/list',{}, {...owner,'origin':'https://other.example.invalid'})).status,403)
   assert.deepEqual((await names()).filter(n=>!n.startsWith('kedu_inbox_')).sort(),oldNames)
   assert.equal((await names()).filter(n=>n.startsWith('kedu_inbox_')).length,4)
   assert.equal(await call('kedu_inbox_pending',{}, {...owner,'oai-sites-authorization':'Bearer invalid'}),null)
   const immediate=await send('dot-inbox-a','ping',fixed,'same-slider-event')
   assert.equal(immediate.checkedNow.agentReply,false)
   assert.equal(immediate.message.status,'queued')
   const b=immediate.message
   const current=await status('inbox-a')
   assert.equal(current.checkedAt,Math.floor(Date.parse(immediate.checkedNow.checkedAt)/1000))
   assert.deepEqual([current.due,current.checks,current.progressAt,current.edit],[aa0.due,1,null,aa0.edit])
   assert.deepEqual(await status('inbox-b'),bb0)
   assert.equal((await send('dot-inbox-a','ping',fixed,'same-slider-event')).checkedNow.checkedAt,immediate.checkedNow.checkedAt)
   assert.equal((await status('inbox-a')).checks,1)
   const q=await call('kedu_inbox_pending')
   assert.deepEqual(new Set(q?.items.map(m=>m.id)),new Set([a.id,b.id,muted.message.id]))
   assert.ok(!JSON.stringify(q).includes('样例'))
   const aa={id:a.id,taskId:'dot-inbox-a',taskAttempt:1,leaseId:lease()}
   const bb={id:b.id,taskId:'dot-inbox-a',taskAttempt:1,leaseId:lease()}
   assert.equal(await call('kedu_inbox_take',{...aa,taskAttempt:2}),null)
   assert.equal(await call('kedu_inbox_take',{...aa,id:c.id,taskId:'dot-inbox-b'}),null)
   assert.equal(await call('kedu_inbox_check',{...bb,claimAttempt:1}),null)
   const first=await call('kedu_inbox_take',aa)
   assert.equal(first.ownerQuestion,'请对比前后两个样例')
   assert.equal(await call('kedu_inbox_take',{...aa,leaseId:lease()}),null)
   assert.equal((await call('kedu_inbox_take',aa)).claimAttempt,1)
   assert.ok(!Object.hasOwn(await call('kedu_inbox_take',bb),'ownerQuestion'))
   f.db.prepare('UPDATE collab_dispatch SET lease_until=? WHERE message_id=?').run('2001-01-01T00:00:00.000Z',bb.id)
   assert.equal((await call('kedu_inbox_take',bb)).claimAttempt,2)
   assert.equal(await call('kedu_inbox_check',{...bb,claimAttempt:1}),null)
   assert.equal(await call('kedu_inbox_check',{...aa,claimAttempt:1}),null)
   const ans={...aa,claimAttempt:1,note:'前后样例已核对，请看验收环节。'}
   const reply=await call('kedu_inbox_reply',ans);assert.equal(reply.observedSource,'coordinator')
   assert.equal((await call('kedu_inbox_reply',ans)).replyId,reply.replyId)
   assert.equal(await call('kedu_inbox_reply',{...ans,note:'不能以不同内容复写'}),null)
   const check=await call('kedu_inbox_check',{...bb,claimAttempt:2});assert.equal(check.observedSource,'saved_record')
   assert.equal((await call('kedu_inbox_check',{...bb,claimAttempt:2})).checkedAt,check.checkedAt)
   const saved=(await (await f.request('/api/v1/interactions',{headers:owner},f.env,false)).json()).messages
   assert.deepEqual(saved.filter(m=>m.replyTo===b.id).map(m=>m.kind).sort(),['reply','system'])
   assert.ok(saved.find(m=>m.id===c.id).storedOnly)
   assert.deepEqual(await get(),snap)
   assert.deepEqual((await call('kedu_inbox_pending')).items.map(x=>x.id),[muted.message.id])
   // Existing independently timed checks continue after an in-band user check.
   assert.equal((await patrolTick(f.env.DB,aa0.due)).checked,1)
   assert.equal((await status('inbox-a')).checks,2)
   assert.equal((await status('inbox-b')).checkedAt,null)
   assert.equal((await patrolTick(f.env.DB,bb0.due)).checked,2)
   assert.equal((await status('inbox-b')).progressAt,bb0.progressAt)
 }finally{f.db.close()}
})
