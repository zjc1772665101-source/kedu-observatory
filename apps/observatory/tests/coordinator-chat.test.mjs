import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import worker from '../dist/server/index.js'
import {local} from './helpers.mjs'

test('private front door and task chat preserve original messages, metadata, and independent replies',async()=>{
 const f=await local(worker,{collab:true,relay:true});let id=0
 for(const m of ['0018_patrol','0019_coordinator_chat'])f.db.exec(readFileSync('drizzle/'+m+'.sql','utf8'))
 Object.assign(f.env,{KEDU_REPORTS:'enabled',KEDU_PATROL:'v1',KEDU_COORDINATOR_INBOX:'owner-v1',KEDU_ROOM_FANOUT:'enabled'})
 const owner={'oai-authenticated-user-id':f.visitor,'content-type':'application/json'}, origin='https://'+f.env.SITE_HOST
 const web=(op,args,headers={...owner,origin})=>f.request('/api/v1/luo-chat',{method:'POST',body:JSON.stringify({op,args}),headers},f.env,false)
 const call=async(name,args={})=>{
  const r=await f.request('/mcp',{method:'POST',body:JSON.stringify({jsonrpc:'2.0',id:++id,method:'tools/call',params:{name,arguments:args}}),headers:owner},f.env,false)
  const j=await r.json();return j.result&&!j.result.isError?JSON.parse(j.result.content[0].text):null
 }
 const task='dot-line-one'
 try{
  const get=()=>f.request('/',{headers:owner},f.env,false)
  assert.match(await (await get()).text(),/<html data-luo-chat="off"/)
  assert.equal((await web('read',{thread:'luo',attempt:0})).status,404)
  f.env.KEDU_CHAT='owner-v1'
  assert.match(await (await get()).text(),/<html data-luo-chat="on"/)
  assert.equal((await web('read',{thread:'luo',attempt:0},{origin,'content-type':'application/json'})).status,401)
  assert.equal((await web('read',{thread:'luo',attempt:0},{...owner,origin:'https://other.invalid'})).status,403)
  assert.equal((await web('read',{thread:'luo',attempt:0},{...owner,origin,'oai-sites-authorization':'Bearer wrong'})).status,403)
  assert.equal((await web('read',{thread:'luo',attempt:0},{...owner})).status,403)
  const a={thread:'luo',attempt:0,body:'  第一行\n第二行  ',key:randomUUID()}
  const saved=await (await web('send',a)).json()
  const repeated=await (await web('send',a)).json()
  assert.equal(repeated.item.id,saved.item.id);assert.equal(repeated.duplicate,true)
  assert.equal(saved.item.body,a.body)
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM snapshot').get().n,0)
  assert.ok(await call('kedu_task_update',{task:'line-one',kind:'source',title:'实际任务标题',event:'start',note:'等待核查',next:''}))
  const b={thread:task,attempt:1,body:'<保留文字>\n 不重写这个提问。',key:randomUUID()}
  const bResult=await web('send',b)
  assert.equal(bResult.status,200)
  const posted=await bResult.json()
  assert.equal((await web('send',{...b,attempt:2})).status,409)
  assert.equal((await web('send',{...b,body:'试图重复写入修改的题目'})).status,409)
  const pending=await call('kedu_chat_pending')
  assert.deepEqual(new Set(pending.items.map(x=>x.id)),new Set([saved.item.id,posted.item.id]))
  assert.equal(pending.items.some(i=>Object.hasOwn(i,'body')),false)
  const p={id:posted.item.id,lease:randomUUID()},home={id:saved.item.id,lease:randomUUID()}
  const callText=await call('kedu_chat_take',p)
  assert.deepEqual([callText.body,callText.thread,callText.attempt,callText.title],[b.body,task,1,'实际任务标题'])
  assert.equal(await call('kedu_chat_take',{...p,lease:randomUUID()}),null)
  const h=await call('kedu_chat_take',home);assert.equal(h.body,a.body)
  assert.equal(await call('kedu_chat_reply',{...home,role:'child',body:'仅首页不通子代理'}),null)
  assert.equal(await call('kedu_chat_reply',{...p,role:'child',body:'不可抢先填原话'}),null)
  assert.ok(await call('kedu_chat_reply',{...home,role:'luo',body:'  洛答复。 '}))
  assert.ok(await call('kedu_chat_reply',{...p,role:'luo',body:'洛的独立判断。'}))
  const child='  子代理原话：\n保留换行来区分。'
  assert.ok(await call('kedu_chat_reply',{...p,role:'child',body:child}))
  assert.equal((await call('kedu_chat_reply',{...p,role:'child',body:child})).duplicate,true)
  assert.equal(await call('kedu_chat_reply',{...p,role:'child',body:'不同原话不能重写'}),null)
  const tasks=await (await web('read',{thread:task,attempt:1})).json(),hs=await (await web('read',{thread:'luo',attempt:0})).json()
  assert.deepEqual(tasks.items.map(x=>[x.luo,x.child]),[['洛的独立判断。',child]])
  assert.deepEqual(hs.items.map(x=>[x.luo,x.child]),[['  洛答复。 ',null]])
  assert.equal((await call('kedu_task_status',{task:'line-one'})).clock.progressAt,null)
  assert.deepEqual((await call('kedu_chat_pending')).items,[])
 }finally{f.db.close()}
})
