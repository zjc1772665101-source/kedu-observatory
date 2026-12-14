/**
 * Owner-to-agent interaction queue & scheduled check-in policy contract.
 * Reuses the strict v1 text safety boundary; never grants browser direct agent credentials.
 * Owner-only storage + signed, alias-bound, read-only claim/ACK/reply.
 */
import {ensure,terminal,stateOf,snapshot} from './contract.mjs'

const unsafeText=/(?:[<>\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\u200b-\u200f]|\b(?:https?|ftp|file|ssh|data|javascript):|\/\/|(?:\b|[\\/])(?:home|users?|root|tmp|mnt|content|etc|var|workspace|private|srv|opt|proc|run)[\\/]|[a-z]:[\\/]|[\\]|[\w.%+-]+@[\w.-]+|(?:\b(?:authorization|bearer|session(?:id)?|token|password|passwd|secret|cookie|api[-_ ]?key|client[-_]secret|private[-_]key|x-amz-signature|access[-_]?key|auth[-_]?token)\b)|(?:sk-|gh[pousr]_|github_pat_|AIza|AKIA|ASIA|xox[baprs]-|eyJ[a-zA-Z0-9_-]+\.|ya29\.)[a-zA-Z0-9._-]{6,}|[a-zA-Z0-9_+=-]{44,}|(?:\d[ -]?){11,}|\b(?:\d{1,3}\.){3}\d{1,3}\b|口令|密钥|密码|令牌)/i
const taskIdent=/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,39}$/
const keyIdent=/^[a-zA-Z0-9][a-zA-Z0-9_.-]{5,63}$/
export const ALLOWED_INTERVALS=[5,15,30,60,120]
export const MESSAGE_KINDS=['ask','directive','ping']
export const DEFAULT_CHECKIN_PROMPT='请回报当前最新进展、是否存在阻塞或仍占用的计费资源，以及下一步计划。'

function cleanText(v,min=1,max=360){
 ensure(typeof v==='string','INVALID_TEXT')
 const s=v.trim()
 ensure(s.length>=min&&s.length<=max&&!unsafeText.test(s.normalize('NFKC')),'UNSAFE_TEXT')
 return s
}

export function validateSendInput(raw){
 ensure(raw&&typeof raw==='object'&&!Array.isArray(raw),'INVALID_BODY')
 const allowed=['taskId','clientKey','kind','body']
 ensure(Object.keys(raw).every(k=>allowed.includes(k)),'UNKNOWN_FIELDS')
 const taskId=raw.taskId,clientKey=raw.clientKey,kind=raw.kind||'ask'
 ensure(typeof taskId==='string'&&taskIdent.test(taskId),'INVALID_TASK')
 ensure(typeof clientKey==='string'&&keyIdent.test(clientKey),'INVALID_KEY')
 ensure(MESSAGE_KINDS.includes(kind),'INVALID_KIND')
 const body=cleanText(raw.body,1,360)
 return {taskId,clientKey,kind,body}
}

export function validateScheduleInput(raw){
 ensure(raw&&typeof raw==='object'&&!Array.isArray(raw),'INVALID_BODY')
 const allowed=['taskId','enabled','intervalMin','promptTemplate','onlyWhenStale','stopOnTerminal','maxPings']
 ensure(Object.keys(raw).every(k=>allowed.includes(k)),'UNKNOWN_FIELDS')
 const taskId=raw.taskId
 ensure(typeof taskId==='string'&&taskIdent.test(taskId),'INVALID_TASK')
 ensure(typeof raw.enabled==='boolean'&&['onlyWhenStale','stopOnTerminal'].every(k=>raw[k]===undefined||typeof raw[k]==='boolean'),'INVALID_FLAG')
 const enabled=raw.enabled
 const intervalMin=Number(raw.intervalMin??30)
 ensure(ALLOWED_INTERVALS.includes(intervalMin),'INVALID_INTERVAL')
 const promptTemplate=cleanText(raw.promptTemplate||DEFAULT_CHECKIN_PROMPT,4,220)
 const onlyWhenStale=raw.onlyWhenStale!==false
 const stopOnTerminal=true // No terminal task can receive work.
 const maxPings=Number(raw.maxPings??6)
 ensure(Number.isSafeInteger(maxPings)&&maxPings>=1&&maxPings<=24,'INVALID_MAX_PINGS')
 return {taskId,enabled,intervalMin,promptTemplate,onlyWhenStale,stopOnTerminal,maxPings}
}

const leaseMs=120000,maxAttempts=3,routeMs=180000
const iso=t=>new Date(t).toISOString()
const newId=prefix=>prefix+'-'+crypto.randomUUID()
const strict=(v,names)=>Boolean(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>names.includes(k)))
const validAttempt=n=>Number.isSafeInteger(n)&&n>0&&n<=99999
const validRoute=v=>typeof v.taskId==='string'&&taskIdent.test(v.taskId)&&validAttempt(v.taskAttempt)&&typeof v.actor==='string'&&/^[a-z][a-z0-9-]{1,24}$/.test(v.actor)
const routeFields=['taskId','taskAttempt','actor']
const ackFields=[...routeFields,'replyTo','leaseId','attempt']
function sameRoute(a,b){return Boolean(a&&b&&routeFields.every(k=>a[k]===b[k]))}
function validBinding(raw){
 return validRoute(raw)&&Number.isSafeInteger(raw.attempt)&&raw.attempt>=1&&raw.attempt<=maxAttempts&&
  typeof raw.replyTo==='string'&&keyIdent.test(raw.replyTo)&&typeof raw.leaseId==='string'&&/^lease-[a-f0-9-]{36}$/.test(raw.leaseId)
}
export function validateAckInput(raw){
 ensure(strict(raw,ackFields)&&validBinding(raw),'INVALID_ACK')
 return Object.fromEntries(ackFields.map(k=>[k,raw[k]]))
}
export function validateReplyInput(raw){
 ensure(strict(raw,[...ackFields,'body','clientKey','at'])&&validBinding(raw),'INVALID_REPLY')
 ensure(typeof raw.clientKey==='string'&&keyIdent.test(raw.clientKey),'INVALID_KEY')
 const at=raw.at??iso(Date.now())
 ensure(typeof at==='string'&&Number.isFinite(Date.parse(at)),'INVALID_TIME')
 return {...Object.fromEntries(ackFields.map(k=>[k,raw[k]])),clientKey:raw.clientKey,body:cleanText(raw.body),at:iso(at)}
}
export function validatePullInput(raw){
 ensure(strict(raw,['routes','limit']),'INVALID_PULL')
 const limit=raw.limit??8,routes=raw.routes
 ensure(Number.isInteger(limit)&&limit>=1&&limit<=20&&Array.isArray(routes)&&routes.length>=1&&routes.length<=8&&
  routes.every(v=>strict(v,routeFields)&&validRoute(v))&&new Set(routes.map(r=>r.taskId)).size===routes.length,'INVALID_PULL')
 return {limit,routes}
}
// Deployment-owned aliases only. No credential, URL, raw thread id or executable is accepted.
export function readonlyRoutes(raw){
 try{
  const cfg=JSON.parse(raw)
  if(!Array.isArray(cfg)||cfg.length>100||!cfg.every(r=>strict(r,routeFields)&&validRoute(r)))return new Map()
  const map=new Map(cfg.map(r=>[r.taskId,r]))
  return map.size===cfg.length?map:new Map()
 }catch{return new Map()}
}
export function authorizedRoute(route,registry){
 return sameRoute(registry.get(route.taskId),route)
}

// Missing migrations can degrade to storage-only. Connectivity and other operational
// failures must not be mistaken for a missing table and silently shed a binding.
function missingMigration(e){
 if(/no such (?:table|column):/i.test(e?.message||''))return false
 throw e
}
export async function ensureCollabSchema(db){
 try{
  await db.prepare('SELECT 1 FROM task_messages,checkin_policies LIMIT 0').first()
  return true
 }catch(e){return missingMigration(e)}
}
async function hasRelay(db){
 try{
  await db.prepare('SELECT d.ack_attempt,r.expires_at,b.generation FROM collab_dispatch d,collab_routes r,collab_policy_bindings b LIMIT 0').first()
  return typeof db.batch==='function'
 }catch(e){return missingMigration(e)}
}
async function relayForStorage(db){
 const ready=await hasRelay(db)
 ensure(ready||await ensureCollabSchema(db),'COLLAB_UNAVAILABLE')
 return ready
}
function selectMessages(ready){
 return ready
  ?'SELECT m.*,d.task_attempt,d.lease_until,d.ack_at,d.claim_attempt,d.ack_attempt FROM task_messages m LEFT JOIN collab_dispatch d ON d.message_id=m.id'
  :'SELECT m.* FROM task_messages m'
}
function presentMessage(r,nowIso,task){
 let status=r.status,storedOnly=r.kind==='directive'
 const bound=r.task_attempt!=null
 if(r.status==='queued'&&!storedOnly){
  if(!bound)storedOnly=true
  if(task&&(terminal.has(task.phase)||(bound&&r.task_attempt!==task.attempt)))status='cancelled'
  else if(r.lease_until>nowIso)status=r.ack_attempt===r.claim_attempt&&r.ack_at?'acknowledged':'claimed'
  else if(r.claim_attempt>=maxAttempts)status='expired'
 }
 return {id:r.id,taskId:r.task_id,clientKey:r.client_key,direction:r.direction,kind:r.kind,body:r.body,
  status,createdAt:r.created_at,updatedAt:r.updated_at,deliveredAt:r.delivered_at||null,replyTo:r.reply_to||null,
  storedOnly,acknowledgedAt:r.ack_at||null}
}
function presentPolicy(p,task){
 const stopped=task&&(terminal.has(task.phase)||(p.task_attempt!=null&&task.attempt!==p.task_attempt))
 return {taskId:p.task_id,enabled:!stopped&&Boolean(p.enabled),intervalMin:p.interval_min,promptTemplate:p.prompt_template,
  onlyWhenStale:Boolean(p.only_when_stale),stopOnTerminal:true,maxPings:p.max_pings,sentCount:p.sent_count,
  lastSentAt:p.last_sent_at||null,nextDueAt:stopped?null:p.next_due_at||null,updatedAt:p.updated_at,needsRebind:p.task_attempt==null||task?.attempt!==p.task_attempt}
}
export async function readInteractions(db,snap,registry=new Map(),nowMs=Date.now()){
 const now=iso(nowMs)
 // One D1 round trip, one point-in-time view, and one bounded tail scan. No schema probes
 // on the normal path. Downlevel installations remain usable for owner-only storage.
 async function load(ready){
  const stmts=[
   db.prepare(selectMessages(ready)+' ORDER BY m.created_at DESC,m.rowid DESC LIMIT 501'),
   db.prepare('SELECT p.*'+(ready?',b.task_attempt':'')+' FROM checkin_policies p '+
    (ready?'LEFT JOIN collab_policy_bindings b ON b.task_id=p.task_id ':'')+'ORDER BY p.updated_at DESC LIMIT 100')
  ]
  if(snap===undefined)stmts.push(db.prepare('SELECT revision,record FROM snapshot WHERE slot=1'))
  if(ready&&registry.size)stmts.push(db.prepare('SELECT * FROM collab_routes WHERE expires_at>? LIMIT 100').bind(now))
  return typeof db.batch==='function'?db.batch(stmts):Promise.all(stmts.map(v=>v.all()))
 }
 let relayReady=typeof db.batch==='function',data
 try{data=await load(relayReady)}
 catch(e){
  if(!await ensureCollabSchema(db))return {enabled:false,messages:[],policies:[]}
  if(!relayReady||await hasRelay(db))throw e
  relayReady=false
  data=await load(false)
 }
 const [msgs,pols,...rest]=data
 if(snap===undefined){
  const row=rest.shift().results[0]
  snap=row?snapshot(JSON.parse(row.record)):null
  ensure(!row||snap.revision===row.revision,'SNAPSHOT_MISMATCH')
 }
 const tasks=new Map((snap?.tasks||[]).map(t=>[t.id,t]))
 const routes=(rest[0]?.results||[]).filter(r=>{
  const t=tasks.get(r.task_id)
  return t&&!terminal.has(t.phase)&&t.attempt===r.task_attempt&&authorizedRoute({taskId:r.task_id,actor:r.actor,taskAttempt:r.task_attempt},registry)
 }).map(r=>({taskId:r.task_id,mode:'readonly',lastPollAt:r.last_poll_at,expiresAt:r.expires_at}))
 return {enabled:true,relayReady,routes,truncated:msgs.results.length>500,
  messages:msgs.results.slice(0,500).reverse().map(r=>presentMessage(r,now,tasks.get(r.task_id))),
  policies:pols.results.map(r=>presentPolicy(r,tasks.get(r.task_id)))}
}
const sameRevision='EXISTS(SELECT 1 FROM snapshot WHERE slot=1 AND revision=?)'
const bindDispatch=(db,id,attempt)=>db.prepare('INSERT INTO collab_dispatch(message_id,task_attempt) SELECT id,? FROM task_messages WHERE id=?').bind(attempt,id)
function messageByKey(db,input,ready=false){
 return db.prepare(selectMessages(ready)+' WHERE m.task_id=? AND m.client_key=?').bind(input.taskId,input.clientKey)
}
export async function enqueueMessage(db,input,snap,nowIso=iso(Date.now())){
 const task=snap.tasks.find(t=>t.id===input.taskId)
 ensure(task&&!terminal.has(task.phase),'CLOSED')
 const id=newId('msg'),relayReady=await relayForStorage(db)
 const ins=db.prepare(`INSERT INTO task_messages(id,task_id,client_key,direction,kind,body,status,created_at,updated_at)
  SELECT ?,?,?,'owner_to_agent',?,?,'queued',?,? WHERE `+sameRevision+' AND NOT EXISTS(SELECT 1 FROM task_messages WHERE client_key=?) ON CONFLICT(task_id,client_key) DO NOTHING')
  .bind(id,input.taskId,input.clientKey,input.kind,input.body,nowIso,nowIso,snap.revision,input.clientKey)
 const read=messageByKey(db,input,relayReady)
 let r
 if(relayReady){
  const stmts=input.kind==='directive'?[ins,read]:[ins,bindDispatch(db,id,task.attempt),read]
  r=(await db.batch(stmts)).at(-1).results[0]
 }else{await ins.run();r=await read.first()}
 ensure(r&&r.body===input.body&&r.kind===input.kind&&r.direction==='owner_to_agent','KEY_CONFLICT')
 return {duplicate:r.id!==id,message:presentMessage(r,nowIso,task)}
}

export async function upsertPolicy(db,input,snap,nowIso=iso(Date.now())){
 const t=snap.tasks.find(x=>x.id===input.taskId)
 ensure(t&&(!input.enabled||!terminal.has(t.phase)),'CLOSED')
 const nextDue=input.enabled?iso(Date.parse(nowIso)+input.intervalMin*60000):null
 const relayReady=await relayForStorage(db),key=newId('pol')
 const reset='excluded.enabled=1 AND (enabled=0'+(relayReady?' OR NOT EXISTS(SELECT 1 FROM collab_policy_bindings b WHERE b.task_id=excluded.task_id AND b.task_attempt=?)':'')+')'
 const write=db.prepare(`INSERT INTO checkin_policies(task_id,enabled,interval_min,prompt_template,only_when_stale,stop_on_terminal,max_pings,sent_count,last_sent_at,next_due_at,updated_at)
   SELECT ?,?,?,?,?,1,?,0,NULL,?,? WHERE `+sameRevision+`
   ON CONFLICT(task_id) DO UPDATE SET enabled=excluded.enabled,interval_min=excluded.interval_min,prompt_template=excluded.prompt_template,
    only_when_stale=excluded.only_when_stale,stop_on_terminal=1,max_pings=excluded.max_pings,next_due_at=excluded.next_due_at,
    updated_at=excluded.updated_at,sent_count=CASE WHEN ${reset} THEN 0 ELSE sent_count END,
    last_sent_at=CASE WHEN ${reset} THEN NULL ELSE last_sent_at END`)
  .bind(t.id,input.enabled?1:0,input.intervalMin,input.promptTemplate,input.onlyWhenStale?1:0,input.maxPings,nextDue,nowIso,snap.revision,...(relayReady?[t.attempt,t.attempt]:[]))
 const read=db.prepare('SELECT * FROM checkin_policies WHERE task_id=?').bind(t.id)
 let p
 if(relayReady){
  const stmts=[write,db.prepare(`INSERT INTO collab_policy_bindings(task_id,task_attempt,generation) SELECT ?,?,? WHERE `+sameRevision+`
    ON CONFLICT(task_id) DO UPDATE SET task_attempt=excluded.task_attempt,generation=excluded.generation`).bind(t.id,t.attempt,key,snap.revision)]
  if(!input.enabled)stmts.push(db.prepare("UPDATE task_messages SET status='cancelled',updated_at=? WHERE task_id=? AND direction='auto_checkin' AND status='queued' AND "+sameRevision).bind(nowIso,t.id,snap.revision))
  const result=await db.batch([...stmts,read])
  ensure(result[0].meta.changes===1,'RETRY')
  p=result.at(-1).results[0]
 }else{
  ensure((await write.run()).meta.changes===1,'RETRY')
  p=await read.first()
 }
 return presentPolicy({...p,task_attempt:relayReady?t.attempt:null},t)
}

async function materializeDue(db,snap,t,nowMs,p){
 const now=iso(nowMs)
 const cond=`task_id=? AND enabled=1 AND next_due_at=? AND sent_count=? AND
  EXISTS(SELECT 1 FROM collab_policy_bindings WHERE task_id=? AND generation=?) AND `+sameRevision
 const args=[t.id,p.next_due_at,p.sent_count,t.id,p.generation,snap.revision]
 if(p.sent_count>=p.max_pings){
  await db.prepare('UPDATE checkin_policies SET enabled=0,next_due_at=NULL,updated_at=? WHERE '+cond).bind(now,...args).run()
  return
 }
 const f=stateOf(t,nowMs),nextDue=iso(nowMs+p.interval_min*60000)
 if(p.only_when_stale&&!f.stale&&!f.noMovement&&!['blocked','failed','unknown'].includes(t.phase)){
  await db.prepare('UPDATE checkin_policies SET next_due_at=?,updated_at=? WHERE '+cond).bind(nextDue,now,...args).run()
  return
 }
 const id=newId('msg'),key=newId('auto'),stillOn=p.sent_count+1<p.max_pings
 // Atomic enqueue+bind+counter: losers of a concurrent poll cannot increment the count.
 await db.batch([
  db.prepare(`INSERT INTO task_messages(id,task_id,client_key,direction,kind,body,status,created_at,updated_at)
   SELECT ?,task_id,?,'auto_checkin','ping',prompt_template,'queued',?,? FROM checkin_policies WHERE `+cond+`
   AND NOT EXISTS(SELECT 1 FROM task_messages m JOIN collab_dispatch d ON d.message_id=m.id
    WHERE m.task_id=? AND m.direction='auto_checkin' AND m.status='queued' AND d.task_attempt=? AND (d.claim_attempt<? OR d.lease_until>?))`)
   .bind(id,key,now,now,...args,t.id,t.attempt,maxAttempts,now),
  bindDispatch(db,id,t.attempt),
  db.prepare(`UPDATE checkin_policies SET sent_count=sent_count+1,last_sent_at=?,next_due_at=?,enabled=?,updated_at=?
   WHERE task_id=? AND EXISTS(SELECT 1 FROM task_messages WHERE id=?)`).bind(now,stillOn?nextDue:null,stillOn?1:0,now,t.id,id)
 ])
}

export async function pullDueWork(db,snap,input,nowMs=Date.now()){
 ensure(await hasRelay(db),'COLLAB_UNAVAILABLE')
 const now=iso(nowMs),out={pulledAt:now,items:[]}
 if(!snap)return out
 const tasks=new Map(snap.tasks.map(t=>[t.id,t])),active=[],writes=[]
 for(const route of input.routes){
  const t=tasks.get(route.taskId)
  if(!t||t.attempt!==route.taskAttempt)continue
  if(terminal.has(t.phase)){
   writes.push(db.prepare('UPDATE checkin_policies SET enabled=0,next_due_at=NULL,updated_at=? WHERE task_id=? AND enabled=1 AND '+sameRevision)
    .bind(now,t.id,snap.revision))
   continue
  }
  active.push(route)
  // Record actual polls, not browser refreshes. Coalesce redundant heartbeats within 30s.
  writes.push(db.prepare(`INSERT INTO collab_routes(task_id,task_attempt,actor,last_poll_at,expires_at) SELECT ?,?,?,?,? WHERE `+sameRevision+`
   ON CONFLICT(task_id) DO UPDATE SET task_attempt=excluded.task_attempt,actor=excluded.actor,last_poll_at=excluded.last_poll_at,
   expires_at=excluded.expires_at WHERE excluded.last_poll_at>=last_poll_at AND
    (last_poll_at<=? OR expires_at<=? OR task_attempt<>excluded.task_attempt OR actor<>excluded.actor)`)
   .bind(t.id,t.attempt,route.actor,now,iso(nowMs+routeMs),snap.revision,iso(nowMs-30000),now))
 }
 if(!active.length){if(writes.length)await db.batch(writes);return out}
 const ids=active.map(r=>r.taskId)
 const due=db.prepare(`SELECT p.*,b.task_attempt,b.generation FROM checkin_policies p
  JOIN collab_policy_bindings b ON b.task_id=p.task_id WHERE p.enabled=1 AND p.next_due_at<=?
  AND p.task_id IN (${ids.map(()=>'?').join(',')})`).bind(now,...ids)
 const policies=(await db.batch([...writes,due])).at(-1).results
 for(const p of policies){
  const t=tasks.get(p.task_id)
  if(t?.attempt===p.task_attempt)await materializeDue(db,snap,t,nowMs,p)
 }
 const filter=active.map(()=>'(m.task_id=? AND d.task_attempt=?)').join(' OR ')
 const rows=await db.prepare(`SELECT m.id,m.task_id,m.direction,m.kind,m.created_at,d.claim_attempt FROM task_messages m
  JOIN collab_dispatch d ON d.message_id=m.id WHERE m.status='queued' AND m.kind IN ('ask','ping')
  AND d.claim_attempt<? AND (d.lease_until IS NULL OR d.lease_until<=?) AND (`+filter+`)
  ORDER BY m.created_at,m.rowid LIMIT ?`)
  .bind(maxAttempts,now,...active.flatMap(r=>[r.taskId,r.taskAttempt]),input.limit).all()
 if(!rows.results.length)return out
 // No free-form text exits the inbox. Each reader sees only typed, alias-bound status requests.
 const candidates=rows.results.map(m=>({...active.find(r=>r.taskId===m.task_id),id:m.id,direction:m.direction,kind:m.kind,
  createdAt:m.created_at,attempt:m.claim_attempt+1,leaseId:newId('lease'),leaseUntil:iso(nowMs+leaseMs),claimedAt:now}))
 const results=await db.batch(candidates.map(i=>db.prepare(`UPDATE collab_dispatch SET actor=?,claim_attempt=?,lease_id=?,claimed_at=?,lease_until=?
   WHERE message_id=? AND claim_attempt=? AND (lease_until IS NULL OR lease_until<=?)
   AND EXISTS(SELECT 1 FROM task_messages WHERE id=? AND status='queued') AND `+sameRevision)
   .bind(i.actor,i.attempt,i.leaseId,now,i.leaseUntil,i.id,i.attempt-1,now,i.id,snap.revision)))
 out.items=candidates.filter((_,i)=>results[i].meta.changes===1)
 return out
}
const activeClaim=`message_id=? AND actor=? AND task_attempt=? AND claim_attempt=? AND lease_id=?`
const claimArgs=i=>[i.replyTo,i.actor,i.taskAttempt,i.attempt,i.leaseId]
function boundSource(db,i){
 return db.prepare(`SELECT d.*,m.status FROM collab_dispatch d JOIN task_messages m ON m.id=d.message_id
  WHERE `+activeClaim+` AND m.task_id=? AND m.kind IN ('ask','ping')`).bind(...claimArgs(i),i.taskId)
}
export async function acknowledgeClaim(db,i,snap,nowIso=iso(Date.now())){
 ensure(await hasRelay(db),'COLLAB_UNAVAILABLE')
 const [saved,read]=await db.batch([
  db.prepare(`UPDATE collab_dispatch SET ack_at=?,ack_attempt=claim_attempt WHERE `+activeClaim+`
   AND lease_until>? AND ack_attempt IS NOT claim_attempt
   AND EXISTS(SELECT 1 FROM task_messages WHERE id=? AND task_id=? AND status='queued' AND kind IN ('ask','ping'))
   AND `+sameRevision).bind(nowIso,...claimArgs(i),nowIso,i.replyTo,i.taskId,snap.revision),
  boundSource(db,i)
 ])
 const seen=read.results[0]
 ensure(seen?.ack_at&&seen.ack_attempt===i.attempt&&(seen.status==='replied'||(seen.status==='queued'&&seen.lease_until>nowIso)),'STALE_CLAIM')
 return {duplicate:saved.meta.changes!==1,taskId:i.taskId,replyTo:i.replyTo,attempt:i.attempt,actor:i.actor,acknowledgedAt:seen.ack_at}
}
export async function recordAgentReply(db,i,snap,nowIso=iso(Date.now())){
 ensure(await hasRelay(db),'COLLAB_UNAVAILABLE')
 const row=await boundSource(db,i).first()
 ensure(row?.ack_at&&row.ack_attempt===i.attempt,'ACK_REQUIRED')
 const id=newId('rep')
 // No partial replies: stale/mismatched claims cannot create orphan replies or modify an unrelated request.
 const result=await db.batch([
  db.prepare(`INSERT INTO task_messages(id,task_id,client_key,direction,kind,body,status,created_at,updated_at,delivered_at,reply_to)
   SELECT ?,?,?,'agent_to_owner','reply',?,'replied',?,?,?,? FROM collab_dispatch WHERE `+activeClaim+`
   AND ack_attempt=claim_attempt AND ack_at IS NOT NULL AND lease_until>? AND EXISTS(SELECT 1 FROM task_messages WHERE id=? AND status='queued')
   AND `+sameRevision+` ON CONFLICT(task_id,client_key) DO NOTHING`)
   .bind(id,i.taskId,i.clientKey,i.body,nowIso,nowIso,nowIso,i.replyTo,...claimArgs(i),nowIso,i.replyTo,snap.revision),
  db.prepare(`UPDATE task_messages SET status='replied',updated_at=?,delivered_at=?
   WHERE task_id=? AND id=? AND status='queued' AND EXISTS(SELECT 1 FROM task_messages WHERE id=?)`)
   .bind(nowIso,row.ack_at,i.taskId,i.replyTo,id),
  messageByKey(db,i)
 ])
 const r=result.at(-1).results[0]
 ensure(r&&r.body===i.body&&r.direction==='agent_to_owner'&&r.kind==='reply'&&r.reply_to===i.replyTo,'KEY_CONFLICT')
 return {duplicate:r.id!==id,message:presentMessage(r,nowIso)}
}

