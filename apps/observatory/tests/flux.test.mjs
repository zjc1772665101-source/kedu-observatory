import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID,createHash} from 'node:crypto'
import {readFileSync,existsSync} from 'node:fs'
import {local} from './helpers.mjs'
import worker from '../dist/server/index.js'
import {talkWeb} from '../src/coordinator-chat.mjs'
// A 2×1 white baseline JPEG. No external file, private metadata or network.
const jpeg='/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAQDAwQDAwQEBAQFBQQFBwsHBwYGBw4KCggLEA4RERAOEA8SFBoWEhMYEw8QFh8XGBsbHR0dERYgIh8cIhocHRz/wAALCAABAAIBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8Afz//2Q=='
const digest=data=>createHash('sha256').update(Buffer.from(data,'base64')).digest('hex')
const pic={data:jpeg,sha256:digest(jpeg)}
const home={thread:'luo',attempt:0}
async function setup(t,images=true){
 const f=await local(worker,{collab:true,relay:true});t.after(()=>f.db.close())
 for(const m of ['0018_patrol','0019_coordinator_chat','0020_wake_outbox',...(images?['0021_chat_images']:[])]){
  const path='drizzle/'+m+'.sql';if(existsSync(path))f.db.exec(readFileSync(path,'utf8'))
 }
 Object.assign(f.env,{KEDU_REPORTS:'enabled',KEDU_PATROL:'v1',KEDU_COORDINATOR_INBOX:'owner-v1',KEDU_ROOM_FANOUT:'enabled',KEDU_CHAT:'owner-v1'})
 const headers={'oai-authenticated-user-id':f.visitor,'content-type':'application/json'},origin='https://'+f.env.SITE_HOST
 const post=(path,args,h)=>f.request(path,{method:'POST',body:JSON.stringify(args),headers:h},f.env,false)
 const web=(op,args,h={})=>post('/api/v1/luo-chat',{op,args},{...headers,origin,...h})
 const check=(args,h={})=>post('/api/v1/interactions/native',args,{...headers,origin,'sec-fetch-site':'same-origin',...h})
 let i=0
 const call=async(name,a={})=>(await (await post('/mcp',{jsonrpc:'2.0',id:++i,method:'tools/call',params:{name,arguments:a}},headers)).json()).result
 const task={thread:'dot-sand',attempt:1}
 const r=await call('kedu_task_update',{task:'sand',title:'图文回执',kind:'progress',note:'完成校对',next:'复阅',event:'one'})
 assert.equal(r.isError,false)
 return {...f,call,web,task,check}
}
test('私有图文和纯图：列表不读像素，领取时给 MCP 原生图片而非文字或公网 URL',async t=>{
 const {task,call,web,db}=await setup(t)
 for(const target of [task,home]){
  const a={...target,body:target===home?'':'  保留\n原来的换行。',key:randomUUID(),image:pic}
  const r=await web('send',a);assert.equal(r.status,200)
  const {item}=await r.json()
  assert.equal(item.body,a.body)
  assert.deepEqual(item.image,{width:2,height:1,sha256:pic.sha256})
  const again=await (await web('send',a)).json()
  assert.equal(again.duplicate,true);assert.equal(again.item.id,item.id)
  const {image,...without}=a
  assert.equal((await web('send',without)).status,409)
  const list=await (await web('read',target)).json()
  assert.equal(list.items.length,1)
  assert.deepEqual(list.items[0].image,item.image);assert.ok(!JSON.stringify(list).includes(jpeg))
  const pending=await call('kedu_chat_pending');assert.ok(!JSON.stringify(pending).includes(jpeg))
  assert.ok(!JSON.stringify(pending).includes(pic.sha256))
  const args={...target,id:item.id}
  const imageRead=await web('image',args)
  assert.equal(imageRead.status,200);assert.match(imageRead.headers.get('cache-control'),/no-store/)
  assert.equal((await imageRead.json()).data,jpeg)
  assert.equal((await web('image',{...(target===home?task:home),id:item.id})).status,409)
  assert.equal((await web('image',args,{origin:'https://other.invalid'})).status,403)
  assert.equal((await web('image',args,{'oai-authenticated-user-id':'not-owner'})).status,403)
  const lease={id:item.id,lease:randomUUID()}
  const taken=await call('kedu_chat_take',lease)
  assert.equal(taken.isError,false);assert.equal(taken.content.length,2)
  assert.equal(JSON.parse(taken.content[0].text).body,a.body)
  assert.ok(!taken.content[0].text.includes(jpeg))
  assert.deepEqual(taken.content[1],{type:'image',data:jpeg,mimeType:'image/jpeg'})
  assert.deepEqual((await call('kedu_chat_take',lease)).content[1],taken.content[1])
  const other=await call('kedu_chat_take',{id:item.id,lease:randomUUID()})
  assert.equal(other.isError,true);assert.ok(!JSON.stringify(other).includes(jpeg))
  assert.equal((await call('kedu_chat_reply',{...lease,role:'luo',body:'收到'})).isError,false)
 }
 assert.equal(db.prepare('SELECT count(*) n FROM coordinator_chat').get().n,2)
 assert.equal(db.prepare('SELECT count(*) n FROM chat_images').get().n,2)
})
test('拒绝伪造、超量、改图重试和错误代次，不把图片塞进消息或唤醒事件',async t=>{
 const {task,web,db,env}=await setup(t)
 const a={...task,body:'同一条说明',key:randomUUID(),image:pic}
 for(const data of ['not-jpeg','<svg>','/9j/2Q==',jpeg.slice(0,-4),'A'.repeat(635000)]){
  assert.notEqual((await web('send',{...a,image:{data,sha256:digest(data)}})).status,200)
 }
 assert.equal((await web('send',{...a,image:{...pic,name:'bad.jpg'}})).status,409)
 assert.equal((await web('send',{...a,image:{...pic,sha256:'0'.repeat(64)}})).status,409)
 assert.equal((await web('send',{...a,attempt:2})).status,409)
 assert.equal((await web('send',{...a,image:{...pic,data:'A'.repeat(700000)}})).status,413)
 assert.equal(db.prepare('SELECT count(*) n FROM coordinator_chat').get().n,0)
 const save=o=>talkWeb(env.DB,'send',o,Date.now(),{outbox:true})
 await save(a);await save(a)
 const changed=Buffer.from(jpeg,'base64');changed[30]^=1;const data=changed.toString('base64')
 await assert.rejects(save({...a,image:{data,sha256:digest(data)}}))
 const queue=db.prepare('SELECT * FROM wake_outbox').all()
 assert.equal(queue.length,1);assert.ok(!JSON.stringify(queue).includes(pic.sha256))
 assert.ok(!JSON.stringify(queue).includes(jpeg));assert.ok(!JSON.stringify(queue).includes(a.body))
 const {image,...without}=a;await save({...without,key:'0'.repeat(36)})
 await assert.rejects(save({...a,key:'0'.repeat(36)}))
 assert.equal(db.prepare('SELECT count(*) n FROM chat_images').get().n,1)
})
test('附件事务失败时原话与出站事件共同回退；旧库未迁移仍能收发纯文字',async t=>{
 const {task,web,db,env}=await setup(t,false)
 const a={...task,body:'普通文字',key:randomUUID()}
 assert.equal((await web('send',a)).status,200)
 assert.equal((await web('read',task)).status,200)
 await assert.rejects(talkWeb(env.DB,'send',{...a,key:randomUUID(),image:pic},Date.now(),{outbox:true}))
 assert.equal(db.prepare('SELECT count(*) n FROM coordinator_chat').get().n,1)
 assert.equal(db.prepare('SELECT count(*) n FROM wake_outbox').get().n,0)
})
test('短滑只核对已有记录，不发送、唤醒、改计划、跨代或重置真实进展',async t=>{
 const {task,check,db}=await setup(t)
 const q={generation:'patrol-v1',intent:'read-now',id:task.thread,attempt:1}
 const row=()=>db.prepare('SELECT * FROM task_patrol').get()
 const snap=()=>db.prepare('SELECT record FROM snapshot').get().record
 db.prepare('UPDATE task_patrol SET paused=1,due=NULL').run()
 const old=row(),before=snap()
 assert.equal((await check({...q,attempt:2})).status,409)
 assert.equal((await check({...q,period:120})).status,409)
 assert.equal((await check(q,{origin:'https://other.invalid'})).status,403)
 assert.equal((await check(q,{'sec-fetch-site':'cross-site'})).status,403)
 assert.deepEqual(row(),old)
 const response=await check(q);assert.equal(response.status,200)
 const v=await response.json(),after=row()
 assert.equal(v.source,'saved_record');assert.equal(v.checkedAt,after.checked)
 assert.equal(v.id,q.id);assert.equal(v.attempt,q.attempt);assert.equal(v.revision,after.checked_rev)
 assert.ok(after.checked>0);assert.equal(after.checks,1)
 for(const k of ['edit','due','period','paused','progress','reported','phase'])assert.equal(old[k],after[k])
 assert.equal(before,snap())
 for(const table of ['coordinator_chat','task_messages','collab_dispatch','wake_outbox'])assert.equal(db.prepare('SELECT count(*) n FROM '+table).get().n,0)
})
