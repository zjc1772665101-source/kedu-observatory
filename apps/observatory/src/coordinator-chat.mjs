import {ensure,snapshot,terminal} from './contract.mjs'
import {patrolOn} from './patrol-server.mjs'
import {wakeEventId,enqueueOutboxStmt,readWakeReceipts} from './inbox-events.mjs'
export const talkOn=e=>patrolOn(e)&&e.KEDU_COORDINATOR_INBOX==='owner-v1'&&e.KEDU_CHAT==='owner-v1'
const head='luo', stream='counter-feed', idrx=/^chat-[a-f0-9-]{36}$/, keyrx=/^[a-f0-9-]{36}$/
const iso=t=>new Date(t).toISOString()
const shape=(x,...k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(a=>Object.hasOwn(x,a))
const text=(s,max)=>typeof s==='string'&&s.trim().length>0&&new TextEncoder().encode(s).length<=max&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]|(?:\bBearer\s+[A-Za-z0-9._~-]{20,}|\b(?:sk-|gh[pousr]_|github_pat_|AIza|AKIA|xox[baprs]-)[A-Za-z0-9_-]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/.test(s)
const cas="EXISTS(SELECT 1 FROM snapshot WHERE slot=1 AND revision=? AND json_extract(record,'$.stream')='counter-feed')"
const publicEntry=(r,wake)=>({id:r.id,thread:r.thread,attempt:r.attempt,title:r.title,body:r.body,createdAt:r.created_at,luo:r.luo,luoAt:r.luo_at,child:r.child,childAt:r.child_at,...(wake?{wake}:{})})
const meta=r=>({id:r.id,thread:r.thread,attempt:r.attempt,title:r.title,createdAt:r.created_at})
async function scope(db,thread,attempt){
 if(thread===head){ensure(attempt===0);return {thread,attempt,title:'与洛对话',revision:null}}
 ensure(typeof thread==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$/.test(thread)&&Number.isSafeInteger(attempt)&&attempt>=1&&attempt<=99999)
 const r=await db.prepare('SELECT revision,record FROM snapshot WHERE slot=1').first()
 const s=r?snapshot(JSON.parse(r.record)):null
 ensure(r&&r.revision===s?.revision&&s.stream===stream)
 const t=s.tasks.find(x=>x.id===thread&&x.attempt===attempt)
 ensure(t)
 return {thread,attempt,title:t.title,revision:r.revision,readOnly:terminal.has(t.phase)}
}
const slot=(db,id)=>db.prepare('SELECT * FROM coordinator_chat WHERE id=?').bind(id)
// Normalized, bounded canvas JPEG only. No active SVG, user filename,
// EXIF, external URL or arbitrary MIME type enters storage or the inbox.
async function verifiedImage(v){
 ensure(shape(v,'data','sha256')&&typeof v.data==='string'&&v.data.length<=611672&&typeof v.sha256==='string'&&/^[0-9a-f]{64}$/.test(v.sha256))
 const raw=atob(v.data)
 ensure(raw.length<=448*1024&&raw.length>=64&&btoa(raw)===v.data)
 const word=i=>raw.charCodeAt(i)*256+raw.charCodeAt(i+1)
 ensure(word(0)===0xffd8&&word(raw.length-2)===0xffd9)
 let pos=2,width=0,height=0,scan=false
 while(pos+4<raw.length){
  const marker=word(pos),size=word(pos+2)
  ensure(size>=2&&pos+2+size<raw.length-2)
  if(marker===0xffda){scan=true;break}
  if(marker===0xffc0||marker===0xffc2){
   ensure(!width&&size>=11&&raw.charCodeAt(pos+4)===8)
   width=word(pos+7);height=word(pos+5)
   ensure(width>0&&height>0&&width<=2048&&height<=2048)
  }else ensure([0xffdb,0xffc4,0xffdd,0xffe0,0xffe2,0xffee].includes(marker))
  pos+=size+2
 }
 ensure(width&&scan)
 const bytes=new Uint8Array(raw.length)
 for(let i=0;i<bytes.length;i++)bytes[i]=raw.charCodeAt(i)
 const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')
 ensure(sha256===v.sha256)
 return {sha256,width,height}
}
async function imagesFor(db,ids,pixels=false){
 if(!ids.length)return new Map()
 try{
  const fields='message_id,sha256,width,height'+(pixels?',data':'')
  const q=await db.prepare('SELECT '+fields+' FROM chat_images WHERE message_id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(ids)).all()
  return new Map(q.results.map(({message_id,...image})=>[message_id,image]))
 }catch(e){
  // The text-only predecessor has no attachment table. Any other storage
  // error must be visible; do not silently deliver a caption by itself.
  if(!/no such table: (?:main\.)?chat_images\b/i.test(e?.message))throw e
  return new Map()
 }
}
const withImage=(message,image)=>image?{...message,image}:message
export async function talkWeb(db,method,a,now=Date.now(),opts={}){
 ensure(method==='read'||method==='send'||method==='image')
 ensure(method==='read'?shape(a,'thread','attempt'):method==='image'?shape(a,'thread','attempt','id'):
  shape(a,'thread','attempt','key','body')||shape(a,'thread','attempt','key','body','image'))
 const {thread,attempt,title,revision,readOnly}=await scope(db,a.thread,a.attempt)
 if(method==='image'){
  ensure(typeof a.id==='string'&&idrx.test(a.id))
  const r=await db.prepare('SELECT i.data,i.sha256 FROM chat_images i JOIN coordinator_chat c ON c.id=i.message_id WHERE c.thread=? AND c.attempt=? AND c.id=?').bind(thread,attempt,a.id).first()
  ensure(r)
  return {id:a.id,...r}
 }
 if(method==='read'){
  const q=await db.prepare('SELECT * FROM coordinator_chat WHERE thread=? AND attempt=? ORDER BY created_at DESC,id DESC LIMIT 20').bind(thread,attempt).all()
  const rows=q.results.reverse(),ids=rows.map(r=>r.id)
  const [receipts,images]=await Promise.all([readWakeReceipts(db,ids),imagesFor(db,ids)])
  return {thread,attempt,title,readOnly:!!readOnly,items:rows.map(r=>withImage(publicEntry(r,receipts.get(r.id)),images.get(r.id)))}
 }
 ensure(!readOnly&&typeof a.key==='string'&&keyrx.test(a.key))
 const image=Object.hasOwn(a,'image')?await verifiedImage(a.image):null
 ensure(image&&a.body===''||text(a.body,8000))
 const id='chat-'+crypto.randomUUID(),t=iso(now)
 const batch=[db.prepare('INSERT INTO coordinator_chat(id,thread,attempt,title,client_key,body,created_at) SELECT ?,?,?,?,?,?,?'+(revision===null?'':' WHERE '+cas)+' ON CONFLICT(thread,attempt,client_key) DO NOTHING')
  .bind(id,thread,attempt,title,a.key,a.body,t,...(revision===null?[]:[revision]))]
 // The outbox relies on changes() from the message insert. It and the image
 // commit atomically; a duplicate cannot add a photo to an old message.
 if(opts?.outbox===true)batch.push(enqueueOutboxStmt(db,await wakeEventId(id),id,thread===head?'home':'task',attempt,t,now,true))
 if(image)batch.push(db.prepare('INSERT INTO chat_images(message_id,sha256,width,height,data) SELECT id,?,?,?,? FROM coordinator_chat WHERE id=?').bind(image.sha256,image.width,image.height,a.image.data,id))
 batch.push(db.prepare('SELECT * FROM coordinator_chat WHERE thread=? AND attempt=? AND client_key=?').bind(thread,attempt,a.key))
 const row=(await db.batch(batch)).at(-1).results[0]
 ensure(row&&row.body===a.body)
 if(row.id!==id)ensure((await imagesFor(db,[row.id])).get(row.id)?.sha256===image?.sha256)
 return {item:withImage(publicEntry(row),image),duplicate:row.id!==id}
}
export async function talkMCP(db,name,a,now=Date.now()){
 const ts=iso(now)
 if(name==='kedu_chat_pending'){
  ensure(shape(a))
  const q=await db.prepare("SELECT id,thread,attempt,title,created_at FROM coordinator_chat m WHERE (m.lease_until IS NULL OR m.lease_until<=?) AND m.luo IS NULL AND (m.thread='luo' OR EXISTS(SELECT 1 FROM snapshot q,json_each(q.record,'$.tasks') t WHERE q.slot=1 AND json_extract(q.record,'$.stream')='counter-feed' AND json_extract(t.value,'$.id')=m.thread AND json_extract(t.value,'$.attempt')=m.attempt AND json_extract(t.value,'$.phase') NOT IN ('accepted','cancelled'))) ORDER BY created_at,id LIMIT 20").bind(ts).all()
  return {items:q.results.map(meta)}
 }
 const take=name==='kedu_chat_take'
 ensure(take?shape(a,'id','lease'):name==='kedu_chat_reply'&&shape(a,'id','lease','role','body'))
 ensure(typeof a.id==='string'&&idrx.test(a.id)&&typeof a.lease==='string'&&keyrx.test(a.lease))
 const row=await slot(db,a.id).first();ensure(row)
 const binding=await scope(db,row.thread,row.attempt);ensure(!binding.readOnly)
 const gate=binding.revision===null?'':' AND '+cas,attrs=binding.revision===null?[]:[binding.revision]
 if(take){
  const reserved=await db.prepare("UPDATE coordinator_chat SET lease=?,lease_until=? WHERE id=? AND luo IS NULL AND (lease_until IS NULL OR lease_until<=?)"+gate).bind(a.lease,iso(now+900000),a.id,ts,...attrs).run()
  const r=await slot(db,a.id).first()
  ensure(r?.lease===a.lease&&r.lease_until>ts)
  const image=(await imagesFor(db,[r.id],true)).get(r.id)
  return withImage({...meta(r),body:r.body,lease:a.lease,leaseUntil:r.lease_until,duplicate:reserved.meta.changes!==1},image)
 }
 ensure((a.role==='luo'||a.role==='child'&&row.thread!==head)&&text(a.body,32000))
 const k=a.role
 const [result,q]=await db.batch([db.prepare('UPDATE coordinator_chat SET '+k+'=?,'+k+'_at=? WHERE id=? AND lease=? AND lease_until>? AND '+k+' IS NULL'+(k==='child'?' AND luo IS NOT NULL':'')+gate).bind(a.body,ts,a.id,a.lease,ts,...attrs),slot(db,a.id)])
 const r=q.results[0];ensure(r?.lease===a.lease&&r[k]===a.body)
 if(k==='luo'){
  try{
   await db.prepare("UPDATE wake_outbox SET status='delivered',last_phase=COALESCE(last_phase,'already_replied'),next_retry_at=NULL,updated_at=? WHERE msg_id=? AND status='pending'").bind(ts,a.id).run()
  }catch{}
 }
 return {id:r.id,role:k,at:r[k+'_at'],duplicate:result.meta.changes!==1}
}
