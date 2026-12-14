// Run locally after building both checkouts: node tests/collab-bench.mjs <old-checkout>
// This benchmark uses only synthetic in-memory SQLite and never contacts a deployed site.
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {gzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
import {local} from './helpers.mjs'

const fixture=async(path,n,relay)=>{
 const worker=(await import(pathToFileURL(resolve(path,'dist/server/index.js')))).default
 const f=await local(worker,{collab:true,relay})
 const insert=f.db.prepare("INSERT INTO task_messages (id,task_id,client_key,direction,kind,body,status,created_at,updated_at) VALUES (?,'dot-demo',?,'owner_to_agent','ask',?,'queued',?,?)")
 f.db.exec('BEGIN')
 for(let i=0;i<n;i++){
  const at=new Date(1800000000000+i*1000).toISOString()
  insert.run('msg-demo-'+i,'key-demo-'+i,'当前进度与待核对事项 '+i,at,at)
 }
 f.db.exec('COMMIT')
 const {DB}=f.env
 let calls=0,statements=0,sql
 f.env.DB={
  prepare(query){
   statements++
   if(query.includes('ORDER BY')&&query.includes('FROM task_messages'))sql=query
   const s=DB.prepare(query)
   for(const op of ['all','first','run']){
    const fn=s[op];s[op]=(...args)=>{calls++;return fn(...args)}
   }
   return s
  },
  batch(list){calls++;return DB.batch(list)}
 }
 const read=async()=>{
  calls=statements=0
  const res=await f.request('/api/v1/interactions',{headers:{'oai-authenticated-user-id':f.visitor}},f.env,false)
  assert.equal(res.status,200)
  return res.text()
 }
 const text=await read()
 const state=JSON.parse(text)
 assert.equal(state.messages.length,Math.min(n,500))
 const plan=f.db.prepare('EXPLAIN QUERY PLAN '+sql).all().map(row=>row.detail).join('; ')
 const metrics={statements,calls,bytes:Buffer.byteLength(text),gz:gzipSync(text,{level:9}).length,first:state.messages[0]?.id,last:state.messages.at(-1)?.id,plan}
 return {get:read,metrics,close:()=>f.db.close()}
}

assert(process.argv[2],'Pass the baseline checkout after building both versions')
for(const count of [0,50,500,12000]){
 const pair=[await fixture(process.argv[2],count,false),await fixture('.',count,true)]
 try{
  const times=[[],[]]
  for(let i=0;i<48;i++)for(const j of i%2?[1,0]:[0,1]){
   const start=performance.now()
   await pair[j].get()
   if(i>=8)times[j].push(performance.now()-start)
  }
  const [base,candidate]=pair.map((f,j)=>({...f.metrics,medianMs:+times[j].sort((a,b)=>a-b)[20].toFixed(3)}))
  console.log(JSON.stringify({count,base,candidate}))
 }finally{for(const f of pair)f.close()}
}
