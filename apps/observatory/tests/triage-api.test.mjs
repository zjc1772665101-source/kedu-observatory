import test from 'node:test'
import {strict as assert} from 'node:assert'
import {readFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {local} from './helpers.mjs'
import {hashText,makeWorker} from '../src/handler.mjs'
import built from '../dist/server/index.js'

const path='/api/v1/task-triage'
const migration=readFileSync('drizzle/0003_task_triage.sql','utf8')
const stamp=()=>new Date(Date.now()+3600000).toISOString()
const taskId='work',stream='study'
const base={taskId,state:'handled',until:null,expectedRevision:0}
function record(attempt=1){
 const updatedAt='2026-01-01T12:00:00Z'
 const task={id:taskId,title:'正文朗读',group:'复习',phase:'running',actor:{name:'执行者'},updatedAt,source:'agent',attempt,
  resources:[{id:'compute',name:'计算资源',state:'active',rate:2,unit:'CU',at:updatedAt,source:'service'}]}
 return {schema:1,stream,revision:attempt,observedAt:updatedAt,events:[],tasks:[task,{...task,id:'proof',phase:'blocked'}]}
}
async function setup({worker=built,install=true,seed=true}={}){
 const f=await local(worker,{collab:true})
 if(install)f.db.exec(migration)
 if(seed)assert.equal((await f.post(record())).status,200)
 const origin='https://'+f.env.SITE_HOST
 const headers={'oai-authenticated-user-id':f.visitor,'sec-fetch-site':'same-origin'}
 const post={...headers,origin,'content-type':'application/json','x-kedu-task-attempt':'1','x-kedu-task-stream':stream}
 const get=(h={},env)=>f.request(path,{headers:{...headers,...h}},env)
 const set=(o={},h={},env)=>f.request(path,{method:'POST',headers:{...post,...h},body:JSON.stringify({...base,...o})},env)
 const current=async()=>{const res=await get();assert.equal(res.status,200);return res.json()}
 return {...f,headers,origin,postHeaders:post,get,set,current}
}
function core(f){
 const tables=['snapshot','task_messages','checkin_policies','collab_dispatch','collab_policy_bindings','collab_routes']
 return tables.map(t=>f.db.prepare('SELECT * FROM '+t).all())
}
async function ok(response){
 const r=await response;assert.equal(r.status,200)
 assert.equal(r.headers.get('access-control-allow-origin'),null)
 assert.match(r.headers.get('cache-control'),/no-store/)
 return r.json()
}
test('built Worker: personal handling and undo never alter any business row or snapshot ETag',async()=>{
 const f=await setup(),before=core(f),etag=(await f.read()).headers.get('etag')
 assert.deepEqual(await f.current(),{stream,items:[]})
 const first=await ok(f.set()),item={taskId,taskAttempt:1,state:'handled',until:null,revision:1}
 assert.deepEqual(first,{item});assert.deepEqual(await ok(f.get()),{stream,items:[item]})
 assert.equal((await f.set()).status,409)
 const until=stamp()
 assert.deepEqual(await ok(f.set({state:'snoozed',until,expectedRevision:1})),{item:{...item,state:'snoozed',until,revision:2}})
 assert.deepEqual(await ok(f.set({state:'none',expectedRevision:2})),{item:{...item,state:'none',revision:3}})
 assert.deepEqual((await f.current()).items,[{...item,state:'none',revision:3}])
 assert.equal((await f.set({expectedRevision:1})).status,409)
 assert.equal((await f.set()).status,409)
 assert.deepEqual(core(f),before);assert.equal((await f.read()).headers.get('etag'),etag)
})
test('only trusted Sites visitor owner is permitted, never bearer or service headers; GET/POST do not enable CORS',async()=>{
 const f=await setup()
 for(const method of ['GET','POST']){
  const doReq=(h,env)=>f.request(path,{method,headers:h,...(method==='POST'?{body:JSON.stringify(base)}:{})},env)
  const valid=method==='POST'?f.postHeaders:f.headers
  const visitor={'oai-authenticated-user-id':f.visitor}
  for(const noUser of [{},{'x-user-id':f.visitor},{cookie:'visitor='+f.visitor},{'oai-sites-authorization':'Bearer fake'},{authorization:'Bearer fake'}]){
   assert.equal((await doReq(noUser)).status,401)
  }
  for(const extra of [
   {'oai-authenticated-user-id':'foreign'}, {'oai-authenticated-user-id':f.visitor+', fake'},
   {'oai-sites-authorization':'Bearer fake'}, {authorization:'Bearer fake'},
   {'x-note-signature':'1'.repeat(64)}, {'x-observed-seconds':'1700000000'},
   {'sec-fetch-site':'cross-site'}, {'sec-fetch-site':'same-site'}, {'sec-fetch-site':'none'},
   {origin:f.origin+'.evil.invalid'}, {origin:'null'}, {origin:f.origin+', '+f.origin}
  ]){
   const response=await doReq({...valid,...extra})
   assert.equal(response.status,403,JSON.stringify(extra))
   assert.equal(response.headers.has('access-control-allow-origin'),false)
  }
  assert.equal((await doReq(valid,{...f.env,OWNER_SHA256:''})).status,503)
  assert.equal((await doReq(valid,{...f.env,SITE_HOST:'invalid.example'})).status,503)
  const neither={...valid};delete neither.origin;delete neither['sec-fetch-site']
  assert.equal((await doReq(neither)).status,403)
  if(method==='POST'){
   const noOrigin={...valid};delete noOrigin.origin
   assert.equal((await doReq(noOrigin)).status,403)
  }else{
   assert.equal((await doReq({...visitor,'x-kedu-triage':'1'})).status,200)
   assert.equal((await doReq({...visitor,origin:f.origin})).status,200)
  }
 }
 for(const method of ['PUT','OPTIONS','DELETE','HEAD','PATCH']){
  const r=await f.request(path,{method,headers:f.postHeaders})
  assert.equal(r.status,405);assert.equal(r.headers.get('access-control-allow-origin'),null)
 }
 assert.equal((await f.request(path+'?taskId=work',{headers:f.headers})).status,404)
 assert.deepEqual((await f.current()).items,[])
})
test('reject unknown task, malformed body and ambiguous lineage; no hidden or unknown fields',async()=>{
 const f=await setup()
 assert.equal((await f.set({taskId:'not-in-snapshot'})).status,404)
 for(const o of [{taskId:''},{taskId:['work']},{taskId:' work'},{taskId:'../path'},{state:'accepted'},{state:['handled']},{until:stamp()},
  {state:'none',until:stamp()},{state:'snoozed'},{state:'snoozed',until:'2023-11-21T15:00:00Z'},
  {state:'snoozed',until:'2100-02-30T00:00:00Z'},{state:'snoozed',until:new Date(Date.now()+368*86400000).toISOString()},
  {expectedRevision:-1},{expectedRevision:0.1},{expectedRevision:Number.MAX_SAFE_INTEGER},{expectedRevision:'0'},
  {expectedRevision:null},{extra:123},{taskAttempt:5},{owner:f.visitor}
 ])assert.equal((await f.set(o)).status,400,JSON.stringify(o))
 for(const h of [{'x-kedu-task-attempt':'0'},{'x-kedu-task-attempt':'01'},{'x-kedu-task-attempt':'1, 2'},{'x-kedu-task-stream':''},{'content-type':'text/plain'},{'content-type':'application/json, text/plain'}]){
  assert.equal((await f.set({},h)).status,400)
 }
 for(const name of ['x-kedu-task-attempt','x-kedu-task-stream']){
  const headers={...f.postHeaders};delete headers[name]
  assert.equal((await f.request(path,{method:'POST',headers,body:JSON.stringify(base)})).status,400)
 }
 for(const body of ['{}','null','[]','{','{"taskId":"other",'+JSON.stringify(base).slice(1),new Uint8Array([0xff])]){
  assert.equal((await f.request(path,{method:'POST',headers:f.postHeaders,body})).status,400)
 }
 assert.equal((await f.set({taskId:'x'.repeat(5000)})).status,413)
 assert.equal((await f.set({},{'x-kedu-task-stream':'other'})).status,409)
 assert.deepEqual((await f.current()).items,[])
})
test('separate owners and attempts, even when the same ID later restarts',async()=>{
 const f=await setup()
 await ok(f.set())
 const other='new-owner',env={...f.env,OWNER_SHA256:await hashText(other)},h={'oai-authenticated-user-id':other}
 assert.deepEqual((await ok(f.get(h,env))).items,[])
 await ok(f.set({state:'snoozed',until:stamp()},h,env))
 assert.equal((await f.current()).items[0].state,'handled')
 assert.equal((await f.post(record(2))).status,200)
 assert.deepEqual((await f.current()).items,[])
 assert.equal((await f.set()).status,409)
 assert.equal((await f.set({expectedRevision:1})).status,409)
 assert.equal((await f.set({expectedRevision:1},{'x-kedu-task-attempt':'2'})).status,409)
 const second=await ok(f.set({},{'x-kedu-task-attempt':'2'}))
 assert.equal(second.item.revision,1);assert.equal(second.item.taskAttempt,2)
 assert.deepEqual((await f.current()).items,[second.item])
})
test('simultaneous first and subsequent writes have exactly one winner; wrong baseline cannot create missing rows',async()=>{
 const f=await setup()
 assert.equal((await f.set({expectedRevision:8})).status,409)
 for(let i=0;i<6;i++){
  const writes=await Promise.all([f.set({state:'snoozed',until:stamp(),expectedRevision:i}),f.set({state:'handled',expectedRevision:i})])
  assert.deepEqual(writes.map(x=>x.status).sort(),[200,409])
  const winner=(await writes.find(x=>x.ok).json()).item
  assert.equal(winner.revision,i+1)
  assert.deepEqual((await f.current()).items,[winner])
 }
})
test('live task switched between read and CAS cannot receive stale insert or update',async()=>{
 for(const expectedRevision of [0,1]){
  const f=await setup()
  if(expectedRevision)await ok(f.set())
  const original=f.env.DB.prepare
  let jumped=false
  f.env.DB.prepare=sql=>{
   if(!jumped&&/^\s*(?:INSERT|UPDATE)/i.test(sql)){
    jumped=true
    const prior=record(2)
    f.db.prepare('UPDATE snapshot SET record=?,revision=2 WHERE slot=1').run(JSON.stringify(prior))
   }
   return original(sql)
  }
  assert.equal((await f.set({expectedRevision})).status,409)
  assert.equal(jumped,true)
  assert.deepEqual((await f.current()).items,[])
 }
})
test('expiration is projected with the current revision; GET neither updates nor deletes tombstones',async t=>{
 const f=await setup(),now=Date.now(),until=new Date(now+10000).toISOString()
 t.mock.timers.enable({apis:['Date'],now})
 await ok(f.set({state:'snoozed',until}))
 const all=()=>f.db.prepare('SELECT * FROM task_triage').all()
 const rows=all();assert.equal((await f.current()).items[0].state,'snoozed')
 t.mock.timers.tick(10000)
 assert.deepEqual((await f.current()).items,[{taskId,taskAttempt:1,state:'none',until:null,revision:1}])
 assert.deepEqual(all(),rows)
 assert.equal((await f.set()).status,409)
 assert.equal((await ok(f.set({expectedRevision:1}))).item.revision,2)
})
test('older schema, empty snapshot and unavailable DB never interfere with baseline reads',async()=>{
 const f=await setup({install:false})
 assert.equal((await f.get()).status,503);assert.equal((await f.set()).status,503)
 assert.equal((await f.read()).status,200)
 assert.equal((await f.request('/api/v1/interactions',{headers:f.headers})).status,200)
 f.db.exec(migration);f.db.exec(migration)
 assert.equal((await f.get()).status,200)
 const blank=await setup({seed:false})
 assert.deepEqual(await blank.current(),{stream:null,items:[]});assert.equal((await blank.set()).status,404)
 for(const invalid of ['{',JSON.stringify({...record(),stream:'sample'}),JSON.stringify({...record(),revision:2})]){
  f.db.prepare('UPDATE snapshot SET record=?').run(invalid)
  assert.equal((await f.get()).status,503);assert.equal((await f.set()).status,503)
 }
})
test('SQLite file survives process-equivalent reopen and distinct JS Worker; migration is additive',async t=>{
 const f=await setup()
 await ok(f.set())
 const root=mkdtempSync(join(tmpdir(),'kedu-triage-synthetic-'))
 t.after(()=>rmSync(root,{force:true,recursive:true}))
 const file=join(root,'marks.sqlite')
 f.db.prepare('VACUUM INTO ?').run(file)
 f.db.close()
 const db=new DatabaseSync(file);t.after(()=>db.close())
 db.exec(migration)
 const DB={prepare(sql){const stmt=db.prepare(sql);let args=[];return {
  bind(...a){args=a;return this},first:async()=>stmt.get(...args),all:async()=>({results:stmt.all(...args)}),
  run:async()=>({meta:{changes:stmt.run(...args).changes}})
 }}}
 const again=await local(makeWorker('another worker'))
 const env={...f.env,DB}
 const result=await ok(again.request(path,{headers:f.headers},env))
 assert.deepEqual(result.items,[{taskId,taskAttempt:1,state:'handled',until:null,revision:1}])
 assert.equal((await again.request(path,{method:'POST',headers:f.postHeaders,body:JSON.stringify(base)},env)).status,409)
})
