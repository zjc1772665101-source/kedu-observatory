import {ensure} from './contract.mjs'
import {subscriptionExchange} from './control.mjs'

const name='kedu.message_ready'
const h64=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const h32=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x)
const id=x=>typeof x==='string'&&/^(?:msg|chat)-[a-f0-9-]{36}$/.test(x)
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>keys.includes(k))
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),v=>v.toString(16).padStart(2,'0')).join('')
const iso=x=>new Date(x).toISOString()
const backoffs=[5000,15000,45000,120000,300000]
const maxAttempts=10,maxAgeMs=86400000
const inactiveReasons=new Set(['inactive','unsubscribed','disabled','not_subscribed','expired'])

export const messageDefinition={name,description:'A message is waiting in the paired owner-only inbox. It carries a reference, never the text.',delivery:['webhook'],
 inputSchema:{type:'object',additionalProperties:false,required:['pair'],properties:{pair:{type:'string',pattern:'^[a-f0-9]{32}$'}}},
 payloadSchema:{type:'object',additionalProperties:false,required:['id','scopeKind','attempt'],properties:{id:{type:'string'},scopeKind:{type:'string',enum:['home','task']},attempt:{type:'integer',minimum:0}}}}

export async function wakeEventId(msgId){
 ensure(id(msgId))
 return 'evt_'+(await hash(name+'|'+msgId)).slice(0,36)
}

async function binding(env,t=Date.now()){
 const mode=env.KEDU_MESSAGE_EVENTS
 const scope=env.KEDU_MESSAGE_SCOPE,epoch=Number(env.KEDU_MESSAGE_EPOCH)
 const key=env.KEDU_MESSAGE_CONTROL_KEY,roomTag=env.KEDU_MESSAGE_ROOM_TAG
 let ownerTag=env.KEDU_MESSAGE_OWNER_TAG
 if(mode==='owner-v2'&&(!ownerTag||ownerTag==='')){
  ensure(h64(env.OWNER_SHA256)&&h32(scope)&&Number.isSafeInteger(epoch)&&epoch>0)
  ownerTag=await hash(JSON.stringify(['kedu/owner/v1',scope,epoch,env.OWNER_SHA256]))
 }
 ensure((mode==='paired-v1'||mode==='owner-v2')&&h32(scope)&&Number.isSafeInteger(epoch)&&epoch>0&&
  [key,ownerTag,roomTag].every(h64)&&new Set([key,ownerTag,roomTag]).size===3)
 let expiry=null
 if(mode==='paired-v1'){
  expiry=Number(env.KEDU_MESSAGE_EXPIRY)
  ensure(Number.isSafeInteger(expiry)&&expiry%1000===0&&expiry>t&&expiry-t<=21600000&&expiry<=1801180800000)
 }else if(env.KEDU_MESSAGE_EXPIRY!==undefined&&env.KEDU_MESSAGE_EXPIRY!==''){
  expiry=Number(env.KEDU_MESSAGE_EXPIRY)
  ensure(Number.isSafeInteger(expiry)&&expiry%1000===0&&expiry>t)
 }
 return {mode,key,base:{scope,epoch,expiry,ownerTag,roomTag,event:name}}
}

function bindingConfigOK(env,t=Date.now()){
 const mode=env?.KEDU_MESSAGE_EVENTS
 const scope=env?.KEDU_MESSAGE_SCOPE,epoch=Number(env?.KEDU_MESSAGE_EPOCH)
 const key=env?.KEDU_MESSAGE_CONTROL_KEY,roomTag=env?.KEDU_MESSAGE_ROOM_TAG
 const explicitOwnerTag=env?.KEDU_MESSAGE_OWNER_TAG
 if(!((mode==='paired-v1'||mode==='owner-v2')&&h32(scope)&&Number.isSafeInteger(epoch)&&epoch>0&&h64(key)&&h64(roomTag)&&key!==roomTag))return false
 if(mode==='paired-v1'){
  if(!h64(explicitOwnerTag)||new Set([key,explicitOwnerTag,roomTag]).size!==3)return false
  const expiry=Number(env.KEDU_MESSAGE_EXPIRY)
  return Number.isSafeInteger(expiry)&&expiry%1000===0&&expiry>t&&expiry-t<=21600000&&expiry<=1801180800000
 }
 if(explicitOwnerTag&&explicitOwnerTag!==''){
  if(!h64(explicitOwnerTag)||new Set([key,explicitOwnerTag,roomTag]).size!==3)return false
 }else if(!h64(env?.OWNER_SHA256))return false
 if(env.KEDU_MESSAGE_EXPIRY!==undefined&&env.KEDU_MESSAGE_EXPIRY!==''){
  const expiry=Number(env.KEDU_MESSAGE_EXPIRY)
  if(!Number.isSafeInteger(expiry)||expiry%1000!==0||expiry<=t)return false
 }
 return true
}

export function messageEventsOn(env){return bindingConfigOK(env)}
export function wakeOutboxOn(env){return env?.KEDU_MESSAGE_EVENTS==='owner-v2'&&bindingConfigOK(env)}
export function wakeOutboundOn(env){return bindingConfigOK(env)&&env?.KEDU_LEASE_OUTBOUND==='enabled'}

export async function messageSubscribe(env,owner,method,p,post){
 const {mode,key,base}=await binding(env)
 const add=method==='events/subscribe',d=p?.delivery,pair=p?.arguments?.pair
 ensure((add||method==='events/unsubscribe')&&h64(owner)&&h32(pair)&&exact(p.arguments,['pair'])&&p.name===name&&
  exact(p,add?['name','arguments','delivery','cursor','ttlMs','_meta']:['name','arguments','delivery','_meta'])&&p.cursor==null&&
  exact(d,add?['mode','url','secret']:['mode','url'])&&d.mode==='webhook'&&typeof d.url==='string'&&d.url.length<=4096&&
  /^https:\/\/connectors\.api\.openai\.com\/[^\/\s\\#][^\s\\#]*$/.test(d.url))
 const own=await hash(JSON.stringify(['kedu/owner/v1',base.scope,base.epoch,owner]))
 const room=await hash(JSON.stringify(['kedu/room/v1',base.scope,base.epoch,pair]))
 ensure(own===base.ownerTag&&room===base.roomTag)
 if(add)ensure(typeof d.secret==='string'&&/^whsec_[A-Za-z0-9+/]{32,86}={0,2}$/.test(d.secret)&&
  (p.ttlMs==null||Number.isSafeInteger(p.ttlMs)&&p.ttlMs>0))
 try{
  const r=await subscriptionExchange(post,key,{...base,op:add?'subscribe':'unsubscribe',url:d.url,...(add?{secret:d.secret,ttlMs:p.ttlMs??null}:{})})
  if(add){
   const refreshMs=Date.parse(r?.refreshBefore)
   ensure(/^sub_[a-f0-9]{64}$/.test(r?.id)&&typeof r.refreshBefore==='string'&&Number.isFinite(refreshMs)&&refreshMs>Date.now()&&
    (base.expiry===null||refreshMs<=base.expiry)&&r.cursor===null&&r.truncated===false)
   return {result:{id:r.id,refreshBefore:r.refreshBefore,cursor:null,truncated:false},subscribed:mode==='owner-v2'}
  }
  return r?.accepted===true&&(r.phase==='withdrawn'||r.phase==='unsubscribed')?{result:{}}:
   {error:{code:-32603,message:'Unsubscribe not confirmed'}}
 }catch{return {error:{code:-32015,message:'Callback not confirmed',data:{reason:'challenge_failed'}}}}
}

export async function notifyMessage(env,m,scopeKind,attempt,post){
 const {mode,base,key}=await binding(env)
 ensure(id(m.id)&&['home','task'].includes(scopeKind)&&Number.isSafeInteger(attempt)&&attempt>=0&&attempt<=99999&&(scopeKind==='home'?attempt===0:attempt>0))
 const born=Date.parse(m.createdAt),now=Date.now()
 const windowMs=mode==='owner-v2'?maxAgeMs:30000
 ensure(Number.isFinite(born)&&born<=now+5000&&now-born<=windowMs)
 const info={id:m.id,scopeKind,attempt}
 // Replaying the same note preserves the provider delivery ID. Text, actor,
 // title, conversation and task alias never leave the owner's site.
 const event={eventId:await wakeEventId(m.id),name,timestamp:iso(born),data:info,cursor:null}
 for(let tries=0;tries<2;tries++){
  try{
   const r=await subscriptionExchange(post,key,{...base,op:'signal',notice:event});
   if(r?.accepted===true||r?.phase==='inactive')return r;
  }catch{}
  if(base.expiry!==null&&Date.now()>=base.expiry||Date.now()-now>10000)break
 }
 return {accepted:false,phase:'unconfirmed'}
}

export function enqueueOutboxStmt(db,eventId,msgId,scopeKind,attempt,createdAt,now=Date.now(),requirePriorChange=false){
 const ts=iso(now)
 return db.prepare(
  'INSERT INTO wake_outbox(event_id,msg_id,scope_kind,attempt,msg_created_at,status,attempts,next_retry_at,created_at,updated_at) '+
  'SELECT ?,?,?,?,?,?,?,?, ?,?'+(requirePriorChange?' WHERE changes()=1':'')+' ON CONFLICT(event_id) DO NOTHING'
 ).bind(eventId,msgId,scopeKind,attempt,createdAt,'pending',0,ts,ts,ts)
}

async function isAlreadyReplied(db,msgId){
 if(msgId.startsWith('chat-')){
  const r=await db.prepare('SELECT luo FROM coordinator_chat WHERE id=?').bind(msgId).first()
  return !r||r.luo!==null
 }
 const r=await db.prepare('SELECT status FROM task_messages WHERE id=?').bind(msgId).first()
 return !r||r.status!=='queued'
}

export async function recordOutboxDisabled(db,eventId,msgId,scopeKind,attempt,createdAt,reason='local_disabled',now=Date.now()){
 const ts=iso(now)
 try{
  await db.prepare(
   'INSERT INTO wake_outbox(event_id,msg_id,scope_kind,attempt,msg_created_at,status,attempts,last_phase,last_attempt_at,next_retry_at,created_at,updated_at) '+
   'VALUES(?,?,?,?,?,?,?,?,?,NULL,?,?) ON CONFLICT(event_id) DO NOTHING'
  ).bind(eventId,msgId,scopeKind,attempt,createdAt,'inactive',0,reason,ts,ts,ts).run()
 }catch{}
 return {status:'disabled',phase:reason,eventId,woken:false}
}

export async function deliverWakeRow(env,row,post,now=Date.now()){
 const db=env.DB,ts=iso(now)
 if(!wakeOutboundOn(env)){
  await db.prepare('UPDATE wake_outbox SET status=?,last_phase=?,last_attempt_at=?,next_retry_at=NULL,updated_at=? WHERE event_id=? AND status=?')
   .bind('inactive','local_disabled',ts,ts,row.event_id,'pending').run()
  return {status:'disabled',phase:'local_disabled',eventId:row.event_id,woken:false}
 }
 const {base,key}=await binding(env,now)
 const born=Date.parse(row.msg_created_at)
 if(!Number.isFinite(born)||now-born>maxAgeMs){
  await db.prepare('UPDATE wake_outbox SET status=?,last_phase=?,last_attempt_at=?,next_retry_at=NULL,updated_at=? WHERE event_id=? AND status=?')
   .bind('failed','expired',ts,ts,row.event_id,'pending').run()
  return {status:'failed',phase:'expired',eventId:row.event_id,woken:false}
 }
 if(await isAlreadyReplied(db,row.msg_id)){
  await db.prepare('UPDATE wake_outbox SET status=?,last_phase=?,last_attempt_at=?,next_retry_at=NULL,updated_at=? WHERE event_id=? AND status=?')
   .bind('delivered','already_replied',ts,ts,row.event_id,'pending').run()
  return {status:'delivered',phase:'already_replied',eventId:row.event_id,woken:false}
 }
 const event={eventId:row.event_id,name,timestamp:row.msg_created_at,data:{id:row.msg_id,scopeKind:row.scope_kind,attempt:row.attempt},cursor:null}
 try{
  const r=await subscriptionExchange((p,o)=>post(p,o,3500),key,{...base,op:'signal',notice:event},()=>Date.now())
  const doneAt=iso(Date.now())
  if(r?.accepted===true&&r.phase==='delivered'){
   const phase=r.duplicate?'duplicate':'delivered'
   await db.prepare('UPDATE wake_outbox SET status=?,attempts=attempts+1,last_phase=?,last_attempt_at=?,next_retry_at=NULL,delivered_at=COALESCE(delivered_at,?),updated_at=? WHERE event_id=?')
    .bind('delivered',phase,doneAt,doneAt,doneAt,row.event_id).run()
   return {status:'delivered',phase,eventId:row.event_id,duplicate:!!r.duplicate,woken:true}
  }
  if(r?.phase==='inactive'){
   const reason=typeof r.reason==='string'&&inactiveReasons.has(r.reason)?r.reason:'inactive'
   await db.prepare('UPDATE wake_outbox SET status=?,attempts=attempts+1,last_phase=?,last_attempt_at=?,next_retry_at=NULL,updated_at=? WHERE event_id=?')
    .bind('inactive',reason,doneAt,doneAt,row.event_id).run()
   return {status:'inactive',phase:reason,eventId:row.event_id,woken:false}
  }
 }catch{}
 const attempts=(row.attempts||0)+1,failAt=Date.now(),failIso=iso(failAt)
 if(attempts>=maxAttempts){
  await db.prepare('UPDATE wake_outbox SET status=?,attempts=?,last_phase=?,last_attempt_at=?,next_retry_at=NULL,updated_at=? WHERE event_id=? AND status=?')
   .bind('failed',attempts,'retry_exhausted',failIso,failIso,row.event_id,'pending').run()
  return {status:'failed',phase:'retry_exhausted',eventId:row.event_id,woken:false}
 }
 const nextAt=iso(failAt+backoffs[Math.min(attempts-1,backoffs.length-1)])
 await db.prepare('UPDATE wake_outbox SET attempts=?,last_phase=?,last_attempt_at=?,next_retry_at=?,updated_at=? WHERE event_id=? AND status=?')
  .bind(attempts,'retry_scheduled',failIso,nextAt,failIso,row.event_id,'pending').run()
 return {status:'queued',phase:'retry_scheduled',eventId:row.event_id,nextRetryAt:nextAt,woken:false}
}

export async function dispatchMessageWake(env,m,scopeKind,attempt,post,now=Date.now()){
 const eventId=await wakeEventId(m.id)
 if(!wakeOutboxOn(env)||!wakeOutboundOn(env)){
  return recordOutboxDisabled(env.DB,eventId,m.id,scopeKind,attempt,m.createdAt,'local_disabled',now)
 }
 let row=null
 try{
  await enqueueOutboxStmt(env.DB,eventId,m.id,scopeKind,attempt,m.createdAt,now,false).run()
  row=await env.DB.prepare('SELECT * FROM wake_outbox WHERE event_id=?').bind(eventId).first()
 }catch{
  return {status:'queued',phase:'outbox_unavailable',eventId,woken:false}
 }
 if(!row)return {status:'queued',phase:'outbox_unavailable',eventId,woken:false}
 if(row.status==='delivered')return {status:'delivered',phase:row.last_phase||'delivered',eventId,duplicate:true,woken:true}
 if(row.status==='inactive')return {status:'inactive',phase:row.last_phase||'inactive',eventId,woken:false}
 return deliverWakeRow(env,row,post,now)
}

export async function drainWakeOutbox(env,post,{limit=5,ignoreBackoff=false,now=Date.now()}={}){
 if(!wakeOutboxOn(env)||!wakeOutboundOn(env))return {attempted:0,delivered:0,inactive:0,pending:0}
 const ts=iso(now)
 let rows
 try{
  const sql=ignoreBackoff
   ?'SELECT * FROM wake_outbox WHERE status=? ORDER BY created_at,event_id LIMIT ?'
   :'SELECT * FROM wake_outbox WHERE status=? AND (next_retry_at IS NULL OR next_retry_at<=?) ORDER BY created_at,event_id LIMIT ?'
  const q=ignoreBackoff
   ?env.DB.prepare(sql).bind('pending',limit)
   :env.DB.prepare(sql).bind('pending',ts,limit)
  rows=(await q.all()).results
 }catch{return {attempted:0,delivered:0,inactive:0,pending:0}}
 let delivered=0,inactive=0,pending=0
 for(const row of rows){
  const r=await deliverWakeRow(env,row,post,now)
  if(r.status==='delivered')delivered++
  else if(r.status==='inactive'||r.status==='disabled')inactive++
  else pending++
 }
 return {attempted:rows.length,delivered,inactive,pending}
}

export async function readWakeReceipts(db,msgIds){
 const out=new Map()
 if(!Array.isArray(msgIds)||!msgIds.length)return out
 try{
  const rs=await db.prepare(
   'SELECT event_id,msg_id,status,last_phase,delivered_at,next_retry_at,updated_at FROM wake_outbox WHERE msg_id IN (SELECT value FROM json_each(?))'
  ).bind(JSON.stringify(msgIds)).all()
  for(const r of rs.results){
   out.set(r.msg_id,{
    status:r.status==='pending'?'queued':r.status,
    phase:r.last_phase||r.status,
    eventId:r.event_id,
    deliveredAt:r.delivered_at||null,
    nextRetryAt:r.next_retry_at||null,
    updatedAt:r.updated_at
   })
  }
 }catch{}
 return out
}
