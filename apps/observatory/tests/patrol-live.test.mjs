import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import worker from '../dist/server/index.js'
import {local} from './helpers.mjs'
import {patrolTick,patrolRead,patrolSave} from '../src/patrol-server.mjs'
import {pulseSignature} from '../src/pulse.mjs'
const setup=async()=>{
 const f=await local(worker,{collab:true})
 f.db.exec(readFileSync('drizzle/0018_patrol.sql','utf8'))
 Object.assign(f.env,{KEDU_REPORTS:'enabled',KEDU_ROOM_FANOUT:'enabled',KEDU_PATROL:'v1',KEDU_TICK_KEY:'b'.repeat(64),CHECKPOINT_KEY:'a'.repeat(64)})
 const headers={'content-type':'application/json','oai-authenticated-user-id':f.visitor}
 const call=async(name,args)=>{
  const res=await f.request('/mcp',{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})})
  const out=(await res.json()).result
  if(out.isError)throw Error(out.content[0].text)
  return JSON.parse(out.content[0].text)
 }
 const post=(task,kind,period=60)=>call('kedu_task_update',{task,title:'任务 '+task,event:kind,kind,note:'接入测试',next:'回读',period})
 const read=async task=>(await call('kedu_task_status',{task})).clock
 const edit=async(x,period)=>f.request('/api/v1/interactions/native',{headers:{...headers,origin:'https://'+f.env.SITE_HOST,'sec-fetch-site':'same-origin'},method:'POST',
  body:JSON.stringify({id:x.id,stream:'counter-feed',attempt:x.attempt,generation:x.generation,edit:x.edit,period})})
 return {...f,post,read,edit,call,DB:f.env.DB}
}
test('real bundle • source, receipt, separate clocks, pause, resume, result and idle',async()=>{
 const {post,read,edit,DB,call}=await setup()
 await post('a','source')
 const b0=await post('b','progress',120)
 assert.equal((await post('b','progress',120)).duplicate,true)
 await assert.rejects(post('b','progress',60))
 assert.deepEqual((await call('kedu_task_list',{})).items.map(x=>x.task),['b','a'])
 const a=await read('a'),b=await read('b')
 assert.equal(a.progressAt,null);assert.equal(a.proof,'none');assert.equal(b.progressAt,Math.floor(Date.parse(b0.at)/1000))
 assert.equal((await patrolTick(DB,a.due)).checked,1)
 assert.equal((await read('a')).progressAt,null);assert.equal((await read('b')).checkedAt,null)
 assert.equal((await edit(a,0)).status,200)
 assert.equal((await edit(a,60)).status,409)
 assert.equal((await patrolTick(DB,b.due)).checked,1)
 assert.equal((await read('b')).progressAt,b.progressAt)
 assert.equal((await read('a')).checks,1)
 await post('a','progress')
 assert.equal((await read('a')).state,'paused')
 assert.equal((await edit(await read('a'),73)).status,200)
 assert.equal((await read('a')).period,73)
 await post('a','blocked')
 assert.equal((await read('a')).due,null)
 await call('kedu_task_period',{task:'b',attempt:1,edit:b.edit,period:93})
 assert.equal((await read('b')).period,93)
 await post('b','result')
 assert.deepEqual(await patrolTick(DB,b.due+999),{checked:0,next:null})
})
test('clock accepts only dedicated signed service and checks without advancing snapshot',async()=>{
 const {request,env,post,DB,db}=await setup()
 await post('c','progress')
 const path='/api/v1/patrol',body='{}',at=String(Math.floor(Date.now()/1000))
 const tick=async key=>request(path,{method:'POST',body,headers:{'content-type':'application/json','x-observed-seconds':at,'x-note-signature':await pulseSignature(key,path,at,body)}})
 assert.equal((await tick(env.CHECKPOINT_KEY)).status,403)
 db.exec('UPDATE task_patrol SET due='+at)
 assert.equal((await (await tick(env.KEDU_TICK_KEY)).json()).checked,1)
 assert.equal((await (await tick(env.KEDU_TICK_KEY)).json()).checked,0)
 const s=await patrolRead(DB)
 assert.equal(s.revision,1);assert.equal(s.records[0].checks,1)
 const stmt=DB.prepare('UPDATE snapshot SET revision=revision WHERE 0')
 await patrolSave(DB,stmt,{stream:'counter-feed',tasks:[{id:'other',phase:'running',attempt:1,updatedAt:new Date().toISOString()}]},'other')
 assert.equal(db.prepare('SELECT count(*) n FROM task_patrol').get().n,1)
})

test('new tasks default to one minute and a confirmed interval remains unchanged',async()=>{
 const {call,read,db}=await setup()
 try{
  await call('kedu_task_update',{task:'default-one',title:'核查默认测试',event:'first',kind:'source',note:'已受理',next:'测试'})
  const one=await read('default-one');assert.equal(one.period,60)
  await call('kedu_task_period',{task:'default-one',attempt:1,edit:one.edit,period:180})
  await call('kedu_task_update',{task:'default-one',title:'核查默认测试',event:'confirm',kind:'progress',note:'有进展',next:'测试'})
  assert.equal((await read('default-one')).period,180)
 }finally{db.close()}
})
