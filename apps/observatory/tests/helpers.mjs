import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {randomBytes} from 'node:crypto'
import {hashText,makeWorker} from '../src/handler.mjs'
import {signedBody} from '../adapter/sign.mjs'
export async function local(worker=makeWorker('<!doctype html><title>local</title>'),{collab=false,relay=collab}={}){
 const db=new DatabaseSync(':memory:')
 db.exec(readFileSync('drizzle/0000_snapshot.sql','utf8'))
 if(collab)db.exec(readFileSync('drizzle/0001_interactions.sql','utf8'))
 if(relay)db.exec(readFileSync('drizzle/0002_collab_dispatch.sql','utf8'))
 const DB={batch:async stmts=>{
  db.exec('BEGIN')
  try{const out=stmts.map(s=>s._syncRun());db.exec('COMMIT');return out}
  catch(e){db.exec('ROLLBACK');throw e}
 },prepare(query){
  let args=[]
  const stmt=db.prepare(query)
  return {
   bind(...values){args=values;return this},
   first:async()=>stmt.get(...args),
   all:async()=>({results:stmt.all(...args)}),
   _syncRun:()=>query.trimStart().startsWith('SELECT ')?{results:stmt.all(...args)}:({meta:{changes:stmt.run(...args).changes}}),
   run:async()=>({meta:{changes:stmt.run(...args).changes}})
  }
 }}
 const visitor='synthetic-owner',env={DB,SITE_HOST:'instrument.example.invalid',OWNER_SHA256:await hashText(visitor),INGEST_KEY:randomBytes(32).toString('hex')}
 const request=(path,options={},runtime=env,edge=true)=>{
  const req=new Request('https://instrument.example.invalid'+path,options)
  if(edge)Object.defineProperty(req,'cf',{value:{colo:'fixture'}})
  return worker.fetch(req,runtime)
 }
 const read=(h={},runtime=env)=>request('/api/v1/snapshot',{headers:{'oai-authenticated-user-id':visitor,...h}},runtime)
 const post=async(record,at)=>request('/api/v1/ingest',{method:'POST',...await signedBody(record,env.INGEST_KEY,at)})
 return {visitor,env,request,read,post,db}
}
