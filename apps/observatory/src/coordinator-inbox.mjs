import {patrolOn} from './patrol-server.mjs'
import {ensure,terminal,stateOf,snapshot,phases} from './contract.mjs'
import {acknowledgeClaim,recordAgentReply,validateReplyInput} from './collab.mjs'

const actor='luo-inbox',stream='counter-feed',iso=n=>new Date(n).toISOString()
const mid=/^msg-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const lid=/^lease-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const shape=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k))
const bind=(x)=>ensure(typeof x.id==='string'&&mid.test(x.id)&&typeof x.taskId==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,39}$/.test(x.taskId)&&Number.isInteger(x.taskAttempt)&&x.taskAttempt>0&&x.taskAttempt<=99999)
const fixedSlide='滑动即时核实：请立即回报当前最新进展、卡点与计费资源状态。'
const checkedText=(task,now)=>'已核对刻度记录。当前：'+phases[task.phase]+'。'+
 (stateOf(task,now).stale||!task.progressAt?'实际状态或新进展仍待核实。':'仅核对已有记录，确认进展时间未改变。')
export const inboxOn=env=>patrolOn(env)&&env.KEDU_COORDINATOR_INBOX==='owner-v1'
const scoped="m.direction IN ('owner_to_agent','auto_checkin') AND m.kind IN ('ask','ping')"
const scan=body=>"SELECT m.id,m.task_id,m.kind,m.created_at,m.status,"+(body?"m.body,":"")+"d.task_attempt,d.lease_id,d.lease_until,d.claim_attempt,d.actor FROM task_messages m JOIN collab_dispatch d ON d.message_id=m.id WHERE "+scoped
const inSnap="EXISTS(SELECT 1 FROM snapshot WHERE slot=1 AND revision=? AND json_extract(record,'$.stream')=?)"
const item=m=>({id:m.id,taskId:m.task_id,taskAttempt:m.task_attempt,kind:m.kind,createdAt:m.created_at})

export async function coordinatorInbox(env,name,x,now=Date.now()){
 ensure(inboxOn(env))
 const db=env.DB,n=iso(now),r=await db.prepare('SELECT revision,record FROM snapshot WHERE slot=1').first()
 const s=r?snapshot(JSON.parse(r.record)):null
 ensure(s?.revision===r?.revision&&s?.stream===stream)
 const live=s.tasks.filter(t=>!terminal.has(t.phase))
 if(name==='kedu_inbox_pending'){
  ensure(shape(x,[]))
  const keys=JSON.stringify(live.map(t=>[t.id,t.attempt]))
  const rs=await db.prepare(scan(false)+" AND m.status='queued' AND d.claim_attempt<3 AND (d.lease_until IS NULL OR d.lease_until<=?) AND EXISTS(SELECT 1 FROM json_each(?) j WHERE json_extract(j.value,'$[0]')=m.task_id AND json_extract(j.value,'$[1]')=d.task_attempt) AND "+inSnap+' ORDER BY m.created_at,m.id LIMIT 17').bind(n,keys,r.revision,stream).all()
  return {items:rs.results.slice(0,16).map(item),more:rs.results.length>16}
 }
 ensure(['kedu_inbox_take','kedu_inbox_reply','kedu_inbox_check'].includes(name))
 ensure(shape(x,name==='kedu_inbox_reply'?['id','taskId','taskAttempt','claimAttempt','leaseId','note']:name==='kedu_inbox_check'?['id','taskId','taskAttempt','claimAttempt','leaseId']:['id','taskId','taskAttempt','leaseId']))
 bind(x);ensure(typeof x.leaseId==='string'&&lid.test(x.leaseId))
 const task=live.find(t=>t.id===x.taskId&&t.attempt===x.taskAttempt)
 ensure(task)
 const lookup=(readBody=false)=>db.prepare(scan(readBody)+' AND m.id=? AND m.task_id=? AND d.task_attempt=? AND '+inSnap).bind(x.id,x.taskId,x.taskAttempt,r.revision,stream)
 if(name==='kedu_inbox_take'){
  const [_,q]=await db.batch([db.prepare("UPDATE collab_dispatch AS d SET actor=?,claim_attempt=claim_attempt+1,lease_id=?,claimed_at=?,lease_until=?,ack_attempt=NULL,ack_at=NULL WHERE d.message_id=? AND d.task_attempt=? AND d.claim_attempt<3 AND (d.lease_until IS NULL OR d.lease_until<=?) AND EXISTS(SELECT 1 FROM task_messages m WHERE "+scoped+" AND m.id=d.message_id AND m.task_id=? AND m.status='queued') AND "+inSnap)
   .bind(actor,x.leaseId,n,iso(now+120000),x.id,x.taskAttempt,n,x.taskId,r.revision,stream),lookup(true)])
  const m=q.results[0]
  ensure(m?.actor===actor&&m.lease_id===x.leaseId&&m.status==='queued'&&m.lease_until>n)
  return {...item(m),leaseId:x.leaseId,claimAttempt:m.claim_attempt,leaseUntil:m.lease_until,...(m.kind==='ask'?{ownerQuestion:m.body}:{})}
 }
 const m=await lookup().first()
 ensure(Number.isInteger(x.claimAttempt)&&x.claimAttempt>=1&&x.claimAttempt<=3&&m?.claim_attempt===x.claimAttempt&&m.actor===actor&&m.lease_id===x.leaseId&&((m.status==='queued'&&m.lease_until>n)||m.status==='replied'))
 ensure(name!=='kedu_inbox_check'||m.kind==='ping')
 // A check reports only this site's saved source. Never write confirmed progress,
 // complete a task, stop a resource, or claim the execute-side agent answered.
 const check=name==='kedu_inbox_check'
 ensure(check||(typeof x.note==='string'&&x.note.trim()===x.note&&x.note.length>0&&x.note.length<=180))
 const body=check?checkedText(task,now):('洛回复：'+x.note)
 const i=validateReplyInput({taskId:x.taskId,taskAttempt:x.taskAttempt,actor,replyTo:x.id,attempt:m.claim_attempt,leaseId:x.leaseId,clientKey:'reply-'+x.id,body})
 if(check&&m.status==='replied'){
  const prior=await db.prepare("SELECT id,created_at FROM task_messages WHERE task_id=? AND client_key=? AND reply_to=? AND kind='reply'").bind(i.taskId,i.clientKey,i.replyTo).first()
  ensure(prior)
  return {replyId:prior.id,checkedAt:prior.created_at,observedSource:'saved_record',duplicate:true}
 }
 await acknowledgeClaim(db,i,s,n)
 const saved=await recordAgentReply(db,i,s,n)
 try{
  await db.prepare("UPDATE wake_outbox SET status='delivered',last_phase=COALESCE(last_phase,'already_replied'),next_retry_at=NULL,updated_at=? WHERE msg_id=? AND status='pending'").bind(n,x.id).run()
 }catch{}
 return {replyId:saved.message.id,...(check?{checkedAt:saved.message.createdAt,observedSource:'saved_record'}:{repliedAt:saved.message.createdAt,observedSource:'coordinator'}),duplicate:saved.duplicate}
}

export async function immediateInboxRecord(env,input,saved,snap,now=Date.now()){
 const m=saved?.message
 if(!inboxOn(env)||input.kind!=='ping'||input.body!==fixedSlide||snap.stream!==stream||
  m?.taskId!==input.taskId||m?.kind!=='ping'||typeof m.id!=='string'||!mid.test(m.id))return null
 const task=snap.tasks.find(t=>t.id===input.taskId&&!terminal.has(t.phase))
 if(!task)return null
 const time=iso(now),ts=Math.floor(now/1000),id='obs-'+m.id.slice(4),key='observed-'+m.id
 const body=checkedText(task,now)
 // Only the checked clock advances for this task; existing due, pause, cadence,
 // confirmed progress and the snapshot itself remain unchanged.
 const [_,__,r]=await env.DB.batch([
  env.DB.prepare("INSERT INTO task_messages(id,task_id,client_key,direction,kind,body,status,created_at,updated_at,reply_to) SELECT ?,?,?,'agent_to_owner','system',?,'replied',?,?,? WHERE "+inSnap+
   " AND EXISTS(SELECT 1 FROM task_messages q JOIN collab_dispatch d ON q.id=d.message_id WHERE q.id=? AND q.task_id=? AND q.kind='ping' AND q.direction='owner_to_agent' AND q.status='queued' AND d.task_attempt=?) ON CONFLICT DO NOTHING")
   .bind(id,task.id,key,body,time,time,m.id,snap.revision,stream,m.id,task.id,task.attempt),
  env.DB.prepare('UPDATE task_patrol SET checked=?,checked_rev=?,checks=checks+1 WHERE stream=? AND task=? AND attempt=? AND (checked IS NULL OR checked<=?) AND changes()=1 AND '+inSnap)
   .bind(ts,snap.revision,stream,task.id,task.attempt,ts,snap.revision,stream),
  env.DB.prepare("SELECT created_at FROM task_messages WHERE id=? AND task_id=? AND client_key=? AND kind='system' AND reply_to=?").bind(id,task.id,key,m.id)
 ])
 const record=r.results[0]
 return record?{checkedAt:record.created_at,source:'saved_record',agentReply:false}:null
}
