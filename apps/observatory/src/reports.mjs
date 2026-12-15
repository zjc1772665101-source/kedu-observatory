import {messageDefinition,messageEventsOn,messageSubscribe,drainWakeOutbox,wakeOutboundOn} from './inbox-events.mjs'
import {talkMCP,talkOn} from './coordinator-chat.mjs'
import {coordinatorInbox,inboxOn} from './coordinator-inbox.mjs'
import {patrolOn,patrolPost,patrolStatus,patrolEdit} from './patrol-server.mjs'
import {stopLedgerAPI} from './stop-ledger.mjs'
import {roomLane} from './multi-room.mjs'
import {registration,definition} from './site-registration.mjs'
import {fixedPost} from './control.mjs'
import {snapshot,ensure} from './contract.mjs'
import {limitedBody} from './net.mjs'
import {signLease,readAck} from './lease-auth.mjs'
import {claimNonce} from './claim-auth.mjs'
const roles=['delegated','witness']
const kinds=['accepted','progress','confirmed_unchanged','blocked','result']
const hex64='^[0-9a-f]{64}$'
const oid=/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,39}$/
const matches=(s,re)=>typeof s==='string'&&re.test(s)
const valid=s=>matches(s,new RegExp(hex64))
const positive=n=>Number.isSafeInteger(n)&&n>0
const shape=(v,ks)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k))
const exact=(v,keys)=>shape(v,keys.split(' '))
async function digest(text){
 const h=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))
 return Array.from(new Uint8Array(h),n=>n.toString(16).padStart(2,'0')).join('')
}
function equal(a,b){
 if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false
 let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i)
 return n===0
}
function unique(text){
 const stack=[];
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(c==='{'){if(stack.length>=16)return false;stack.push(new Set());}
  else if(c==='}')stack.pop();
  else if(c==='"'){
   const start=i++;
   while(i<text.length&&text[i]!=='"'){if(text[i]==='\\')i++;i++;}
   let j=i+1;while(j<text.length&&/\s/.test(text[j]))j++;
   if(text[j]===':'){
    const key=JSON.parse(text.slice(start,i+1)), keys=stack.at(-1);
    if(!keys||keys.has(key))return false;keys.add(key);
   }
  }
 }
 return !stack.length;
}

async function settings(env){
 ensure(!env.KEDU_ROOM_BINDING&&env.KEDU_ROOM_FANOUT!=='enabled')
 const raw=env.KEDU_REPORT_GRANT
 ensure(typeof raw==='string'&&raw.length<=4096)
 const g=JSON.parse(raw)
 const names='v host owner scope stream task attempt actor epoch mode issued expiry period start stop check items'
 ensure(unique(raw)&&exact(g,names)&&g.v===1&&g.host===env.SITE_HOST&&valid(g.owner)&&equal(g.owner,env.OWNER_SHA256))
 ensure(matches(g.scope,/^[a-f0-9]{32}$/)&&[g.stream,g.task,g.actor].every(x=>matches(x,oid))&&
  !['sample','qa-feed'].includes(g.stream)&&positive(g.attempt)&&g.attempt<=99999&&positive(g.epoch)&&
  roles.includes(g.mode)&&Number.isSafeInteger(g.period)&&g.period>=60&&g.period<=600&&positive(g.issued)&&positive(g.expiry)&&
  g.expiry<=1801180800&&g.expiry>g.issued+g.period&&g.expiry<=g.issued+3600)
 ensure(Array.isArray(g.items)&&g.items.length>0&&g.items.length<=16)
 const keys=[g.start,g.stop,g.check,...g.items]
 ensure(keys.every(valid)&&new Set(keys).size===keys.length)
 const route=await digest(JSON.stringify(['kedu-grant-v1',...names.split(' ').map(n=>g[n])]))
 return {...g,route,version:await digest('grant:'+route),tomb:await digest('revoke:'+route)}
}
const ticketSchema={type:'string',pattern:hex64}
const integer={type:'integer',minimum:1,maximum:Number.MAX_SAFE_INTEGER}
const input={ticket:ticketSchema}
const stamp={scope:{type:'string',pattern:'^[0-9a-f]{32}$'},epoch:integer,rev:integer,nonce:{type:'string',pattern:'^[0-9a-f]{36}$'}}
const tool=(name,description,properties,readOnlyHint=false,destructiveHint=false)=>({
 name,description,inputSchema:{type:'object',properties,required:Object.keys(properties),additionalProperties:false},
 annotations:{readOnlyHint,destructiveHint,idempotentHint:true,openWorldHint:false}})
const tools=[
 tool('kedu_watch_start','以本代启动票绑定已存在的任务，记录短租提醒安排。',input),
 tool('kedu_report','用本序号单次委派票提交固定类型与证据摘要。仅记录自报，不改任务完成或计费。',{...input,seq:{type:'integer',minimum:1,maximum:16},kind:{type:'string',enum:kinds},producerAt:integer,fact:ticketSchema}),
 tool('kedu_receipt','凭原报告票只读核对该条收据。',{...input,seq:{type:'integer',minimum:1,maximum:16}},true),
 tool('kedu_report_status','查看本代回报、检查和提醒同步状态。只读，不更改时钟。',{},true),
 tool('kedu_claim','验证并领取已到期事件，完成领取不等于检查完成。',stamp),
 tool('kedu_check','凭本代核验票核读最新任务快照，仅更新该次实际检查回执。',{...stamp,...input}),
 tool('kedu_watch_sync','按原版本补发未确认的提醒租约并核验回执。',input),
 tool('kedu_watch_stop','撤销本代回报并撤钟，不可撤回；不停止执行者或资源。',input,false,true)]
const current='EXISTS(SELECT 1 FROM snapshot WHERE slot=1 AND revision=? AND json_extract(record,\'$.stream\')=?)'
const match='g.task_id=? AND g.task_attempt=? AND g.actor=? AND g.epoch=? AND g.route_hash=? AND g.owner_digest=?'
const keys=g=>[g.task,g.attempt,g.actor,g.epoch,g.route,g.owner]
const lateWindow=period=>Math.min(90,period)
const active=match+' AND g.version=? AND g.active=1 AND w.scope=? AND coalesce(w.short_period,w.period)=? AND c.owner_digest=g.owner_digest AND c.epoch=g.epoch AND c.closed=0 AND unixepoch()>=w.anchor AND unixepoch()<min(w.expiry,c.expiry)'
const join='FROM native_route_authority g JOIN native_watch w ON w.grant_version=g.version JOIN room_clock c ON c.scope=w.scope'
const last='COALESCE((SELECT max(seq) FROM native_reports WHERE grant_version=g.version),0)'
const prepare=(db,sql,...args)=>db.prepare(sql).bind(...args)
const getClock=(db,g)=>prepare(db,'SELECT * FROM room_clock WHERE scope=? AND epoch=? AND owner_digest=?',g.scope,g.epoch,g.owner)
const ticketOf=c=>({scope:c.scope,epoch:c.epoch,rev:c.rev,due:c.due===null?null:c.due*1000,expiry:c.expiry*1000})
const checkToken=async(g,a,hash)=>ensure(valid(a)&&equal(await digest(['kedu-ticket/v1',g.scope,g.epoch,a].join('\n')),hash))
async function lineage(db,g){
 const row=await db.prepare('SELECT revision,record FROM snapshot WHERE slot=1').first()
 ensure(row)
 const s=snapshot(JSON.parse(row.record)),t=s.tasks.find(t=>t.id===g.task)
 ensure(row.revision===s.revision&&s.stream===g.stream&&t&&t.attempt===g.attempt&&['requested','starting','running','blocked','review'].includes(t.phase))
 return [s.revision,g.stream]
}
function change(db,g,start,rev){
 const version=start?g.version:g.tomb
 const gate=start?'unixepoch()>=? AND unixepoch()+?<? AND '+current+
  ' AND NOT EXISTS(SELECT 1 FROM room_clock WHERE scope=? OR (owner_digest=? AND (closed=0 OR ack_rev<>rev)))':'1'
 const args=start?[g.issued,g.period,g.expiry,...rev,g.scope,g.owner]:[]
 const ops=[prepare(db,`INSERT INTO native_route_authority(task_id,task_attempt,actor,epoch,route_hash,owner_digest,active,version,updated_at)
 SELECT ?,?,?,?,?,?,?,?,datetime(unixepoch(),'unixepoch') WHERE ${gate}
 ON CONFLICT(task_id) DO UPDATE SET task_attempt=excluded.task_attempt,actor=excluded.actor,epoch=excluded.epoch,
 route_hash=excluded.route_hash,owner_digest=excluded.owner_digest,active=excluded.active,version=excluded.version,updated_at=excluded.updated_at
 WHERE native_route_authority.owner_digest=excluded.owner_digest AND
 ((native_route_authority.active=0 AND native_route_authority.epoch<excluded.epoch AND native_route_authority.task_id NOT GLOB 'dot-act-*')
 OR (excluded.active=0 AND native_route_authority.active=1 AND native_route_authority.version=?))`,
 ...keys(g),start?1:0,version,...args,g.version)]
 ops.push(prepare(db,`INSERT INTO native_route_audit(version,task_id,task_attempt,actor,epoch,route_hash,at,source,status)
 SELECT g.version,g.task_id,g.task_attempt,g.actor,g.epoch,g.route_hash,g.updated_at,'owner',?
 FROM native_route_authority g WHERE ${match} AND g.version=? ON CONFLICT(version) DO NOTHING`,
 start?'activated':'revoked',...keys(g),version))
 if(start){
  ops.push(prepare(db,`INSERT INTO room_clock(scope,owner_digest,epoch,expiry)
   SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM native_route_authority g WHERE ${match} AND g.active=1 AND g.version=?)
   ON CONFLICT(scope) DO NOTHING`,g.scope,g.owner,g.epoch,g.expiry,...keys(g),g.version))
  ops.push(prepare(db,`INSERT INTO native_watch(grant_version,scope,anchor,expiry,period,short_period)
   SELECT ?,?,unixepoch(g.updated_at),?,?,? FROM native_route_authority g WHERE ${match} AND g.active=1 AND g.version=?
   ON CONFLICT(grant_version) DO NOTHING`,
   g.version,g.scope,g.expiry,Math.max(300,g.period),g.period<300?g.period:null,...keys(g),g.version))
  ops.push(prepare(db,`INSERT INTO report_provenance(grant_version,authority,stream)
   SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM native_watch WHERE grant_version=?) ON CONFLICT(grant_version) DO NOTHING`,
   g.version,g.mode,g.stream,g.version))
 }else{
  ops.push(prepare(db,`UPDATE room_clock SET closed=1,due=NULL,rev=rev+1 WHERE scope=? AND owner_digest=? AND epoch=? AND closed=0
  AND EXISTS(SELECT 1 FROM native_route_authority g WHERE ${match} AND g.version=? AND g.active=0)`,
  g.scope,g.owner,g.epoch,...keys(g),g.tomb))
 }
 return ops
}
const recompute=(db,g,sync)=>prepare(db,`WITH candidates AS (
 SELECT coalesce(r.kind,'') AS kind, min(w.expiry,c.expiry) AS cap,
 CASE WHEN coalesce(r.seq,0)=w.pending_seq THEN w.retry_at
      ELSE coalesce(r.committed_at,w.anchor)+coalesce(w.short_period,w.period) END AS t
 FROM native_watch w JOIN room_clock c ON c.scope=w.scope AND c.closed=0
 JOIN native_route_audit a ON a.version=w.grant_version AND a.status IN('activated','rotated')
 JOIN native_route_authority g ON g.task_id=a.task_id AND g.version=a.version AND g.active=1
 AND g.owner_digest=c.owner_digest AND g.task_attempt=a.task_attempt AND g.actor=a.actor
 AND g.epoch=a.epoch AND g.route_hash=a.route_hash
 LEFT JOIN native_reports r ON r.grant_version=w.grant_version
 AND r.seq=(SELECT max(seq) FROM native_reports WHERE grant_version=w.grant_version)
 WHERE w.scope=?
), next AS (
 SELECT min(t) AS d FROM candidates WHERE kind!='result' AND t<cap AND cap>unixepoch()
)
UPDATE room_clock SET due=(SELECT d FROM next), rev=rev+1
WHERE scope=? AND due IS NOT (SELECT d FROM next) AND (?=1 OR EXISTS(SELECT 1 ${join} WHERE ${active}))`,g.scope,g.scope,sync?1:0,...keys(g),g.version,g.scope,g.period)
async function append(db,g,a,rev){
 ensure(positive(a.seq)&&a.seq<=g.items.length&&kinds.includes(a.kind)&&positive(a.producerAt)&&valid(a.fact))
 await checkToken(g,a.ticket,g.items[a.seq-1])
 const event=await digest(JSON.stringify([g.version,a.seq,a.kind,a.fact,a.producerAt]))
 return {event,op:prepare(db,`INSERT INTO native_reports(grant_version,seq,event_digest,kind,fact_hash,source_at,committed_at)
 SELECT g.version,?,?,?,?,?,unixepoch() ${join} WHERE ${active} AND ${current} AND ? BETWEEN max(w.anchor-30,unixepoch()-90) AND unixepoch()+30
 AND ?=1+${last} AND ((?=1 AND ?='accepted') OR
 (? >1 AND ?!='accepted' AND EXISTS(
 SELECT 1 FROM native_reports p WHERE p.grant_version=g.version AND p.seq=?-1 AND p.kind!='result' AND p.source_at<=?
 AND CASE WHEN ?='confirmed_unchanged' THEN ?=p.fact_hash
          WHEN ?='progress' THEN NOT EXISTS(SELECT 1 FROM native_reports u WHERE u.grant_version=g.version AND u.fact_hash=?)
          ELSE 1 END)))`,
 a.seq,event,a.kind,a.fact,a.producerAt,...keys(g),g.version,g.scope,g.period,...rev,a.producerAt,
 a.seq,a.seq,a.kind,a.seq,a.kind,a.seq,a.producerAt,a.kind,a.fact,a.kind,a.fact)}
}
const receipt=(db,g,a)=>prepare(db,`SELECT seq,claimed_at,checked_at,checked_revision FROM report_claim
 WHERE scope=? AND epoch=? AND rev=? AND nonce=? AND grant_version=?
 AND EXISTS(SELECT 1 ${join} WHERE ${active})`,
 g.scope,g.epoch,a.rev,a.nonce,g.version,...keys(g),g.version,g.scope,g.period)
async function claim(env,g,a,rev){
 const db=env.DB,c=await getClock(db,g).first()
 ensure(c&&c.closed===0&&c.rev===a.rev&&c.ack_rev===c.rev&&c.due!==null)
 ensure(equal(a.nonce,await claimNonce(env.KEDU_LEASE_KEY,ticketOf(c))))
 return [
  prepare(db,`INSERT INTO report_claim(scope,epoch,rev,nonce,grant_version,seq,claimed_at)
   SELECT c.scope,c.epoch,c.rev,?,g.version,${last},unixepoch()
   ${join} WHERE ${active} AND ${current} AND c.rev=? AND c.ack_rev=c.rev AND c.due=? AND c.expiry=?
   AND c.due<=unixepoch() AND unixepoch()<c.due+min(90,coalesce(w.short_period,w.period))
   AND NOT EXISTS(SELECT 1 FROM native_reports WHERE grant_version=g.version AND kind='result')
   ON CONFLICT(scope,epoch,rev) DO NOTHING`,a.nonce,...keys(g),g.version,g.scope,g.period,...rev,a.rev,c.due,c.expiry),
  prepare(db,`UPDATE native_watch SET pending_seq=(SELECT seq FROM report_claim WHERE scope=? AND epoch=? AND rev=?),
   retry_at=unixepoch()+coalesce(short_period,period) WHERE grant_version=? AND EXISTS(
    SELECT 1 FROM report_claim q JOIN room_clock c ON c.scope=q.scope AND c.epoch=q.epoch AND c.rev=q.rev
    WHERE q.scope=? AND q.epoch=? AND q.rev=? AND q.nonce=? AND c.closed=0 AND q.grant_version=? AND q.checked_at IS NULL)`,
   g.scope,g.epoch,a.rev,g.version,g.scope,g.epoch,a.rev,a.nonce,g.version)
 ]
}
function checked(db,g,a,rev){
 return [
  prepare(db,`UPDATE report_claim SET checked_at=unixepoch(),checked_revision=?
   WHERE scope=? AND epoch=? AND rev=? AND nonce=? AND grant_version=? AND checked_at IS NULL
   AND unixepoch()>=claimed_at AND unixepoch()<claimed_at+?
   AND EXISTS(SELECT 1 ${join} WHERE ${active} AND ${current} AND w.pending_seq=report_claim.seq
    AND report_claim.seq=${last} AND w.retry_at>unixepoch())`,
   rev[0],g.scope,g.epoch,a.rev,a.nonce,g.version,lateWindow(g.period),...keys(g),g.version,g.scope,g.period,...rev),
  prepare(db,`UPDATE native_watch SET checked_at=(
    SELECT max(checked_at) FROM report_claim WHERE grant_version=?) WHERE grant_version=?
    AND EXISTS(SELECT 1 FROM report_claim WHERE grant_version=? AND scope=? AND epoch=? AND rev=? AND nonce=? AND checked_at IS NOT NULL AND (native_watch.checked_at IS NULL OR native_watch.checked_at<report_claim.checked_at))`,
   g.version,g.version,g.version,g.scope,g.epoch,a.rev,a.nonce)
 ]
}
// No egress unless the exclusive operator opts in and configures the exact Access-protected endpoint.
// No report text, identity, site credentials, or task identifiers enter this client.
async function outbound(env,envelope){
 return __keduPrivatePost(env)('/v1/room/lease',envelope)
}
async function flush(env,g,transport){
 try{
  const db=env.DB,c=await getClock(db,g).first()
  if(!c||c.rev<=c.ack_rev)return
  if(c.due!==null){await lineage(db,g);ensure(Date.now()<Math.min(c.expiry,c.due+lateWindow(g.period))*1000)}
  const ticket=ticketOf(c),key=env.KEDU_LEASE_KEY
  const request=await signLease(key,ticket)
  const ack=await readAck(key,request,await (transport?transport(request):outbound(env,request)))
  ensure(ack.accepted&&(ticket.due===null?ack.phase==='cancelled':['armed','retry','sending','transport_accepted'].includes(ack.phase)))
  const result=await prepare(db,`UPDATE room_clock SET ack_rev=rev WHERE scope=? AND epoch=? AND owner_digest=?
    AND rev=? AND due IS ? AND expiry=? AND ack_rev<rev AND (due IS NULL OR (closed=0 AND unixepoch()<expiry AND unixepoch()<due+?))`,
    g.scope,g.epoch,g.owner,c.rev,c.due,c.expiry,lateWindow(g.period)).run()
  ensure(result?.meta?.changes===1)
 }catch{ /* Durable rev>ack_rev remains visible; do not invent delivery on an ambiguous failure. */ }
}
async function read(db,g){
 const state=await prepare(db,`SELECT g.active,g.version,c.rev,c.due,c.expiry,c.ack_rev,c.closed,w.checked_at,coalesce(w.short_period,w.period) AS period_s,
  r.seq,r.kind,r.event_digest,r.source_at,r.committed_at,unixepoch() AS server_at,
  (SELECT max(committed_at) FROM native_reports WHERE grant_version=? AND kind='progress') AS last_progress,
  (SELECT kind FROM native_reports WHERE grant_version=? AND kind!='confirmed_unchanged' ORDER BY seq DESC LIMIT 1) AS last_state
  FROM native_route_authority g LEFT JOIN native_watch w ON w.grant_version=?
  LEFT JOIN room_clock c ON c.scope=w.scope AND c.owner_digest=g.owner_digest AND c.epoch=g.epoch
  LEFT JOIN native_reports r ON r.grant_version=? AND r.seq=(SELECT max(seq) FROM native_reports WHERE grant_version=?)
  WHERE ${match} AND g.version IN(?,?)`,
  g.version,g.version,g.version,g.version,g.version,...keys(g),g.version,g.tomb).first()
 if(!state)return {phase:'not_bound',reported:false}
 if(state.active)ensure(state.period_s===g.period)
 const active=state.active===1&&state.closed===0&&state.server_at<state.expiry
 const pending=state.rev>state.ack_rev
 const phase=!state.active?'revoked':state.closed?'retired':!active?'expired':state.kind==='result'?'submitted':'active'
 const label=g.mode==='delegated'?'本次委派凭据回报；平台未认证首发代理身份':'根同源代证，非代理直写'
 return {phase,reported:!!state.seq,source:state.seq?label:null,lastSeq:state.seq,kind:state.last_state,lastDigest:state.event_digest,
  producerAt:state.source_at,confirmedAt:state.committed_at,progressAt:state.last_progress,checkedAt:state.checked_at,
  clock:{periodSeconds:state.period_s,rev:state.rev,acked:state.ack_rev,due:state.due,
   phase:!state.rev?'never_armed':pending?(state.due===null?'stopping':'pending'):
    state.due===null?'cancelled':state.server_at>=state.due+lateWindow(g.period)?'overdue':'acknowledged'}}
}
async function operate(env,name,a,transport){
 const db=env.DB,g=await settings(env)
 if(name==='kedu_report_status')return read(db,g)
 if(name==='kedu_receipt'){
  ensure(positive(a.seq)&&a.seq<=g.items.length)
  await checkToken(g,a.ticket,g.items[a.seq-1])
  const r=await prepare(db,`SELECT r.seq,r.event_digest AS digest,r.committed_at AS committedAt FROM native_reports r
   JOIN native_route_authority g ON g.version=r.grant_version JOIN native_watch w ON w.grant_version=g.version
   JOIN room_clock c ON c.scope=w.scope WHERE ${active} AND r.seq=?`,...keys(g),g.version,g.scope,g.period,a.seq).first()
  ensure(r);return {receipt:r}
 }
 const isStop=name==='kedu_watch_stop',isStart=name==='kedu_watch_start',isSync=name==='kedu_watch_sync'
 const isReceipt=name==='kedu_claim'||name==='kedu_check'
 if(isStart||isStop||isSync||name==='kedu_check')await checkToken(g,a.ticket,isStart?g.start:isStop?g.stop:g.check)
 if(isReceipt)ensure(a.scope===g.scope&&a.epoch===g.epoch&&positive(a.rev)&&matches(a.nonce,/^[0-9a-f]{36}$/))
 const rev=isStop||isSync?null:await lineage(db,g)
 let ops=[],expected
 if(isStart||isStop)ops=change(db,g,isStart,rev)
 else if(name==='kedu_report'){
  const {event,op}=await append(db,g,a,rev);expected=event;ops.push(op)
 }else if(isReceipt){
  if(name==='kedu_claim'){
   const prev=await receipt(db,g,a).first()
   if(prev)return {duplicate:true,claimedAt:prev.claimed_at,checkedAt:prev.checked_at,execute:false}
   ops=await claim(env,g,a,rev)
  }else ops=checked(db,g,a,rev)
 }else ensure(isSync)
 if(isSync){
  // Never re-arm an obsolete lineage after a legacy-only snapshot fallback.
  const r=await db.prepare('SELECT revision,record FROM snapshot WHERE slot=1').first()
  if(r&&r.revision===snapshot(JSON.parse(r.record)).revision){
   const snap=snapshot(JSON.parse(r.record))
   if(snap.stream!==g.stream||!snap.tasks.some(t=>t.id===g.task&&t.attempt===g.attempt&&['requested','starting','running','blocked','review'].includes(t.phase))){
    ops.push(prepare(db,`UPDATE room_clock SET closed=1,rev=rev+1,due=NULL WHERE scope=? AND epoch=?
      AND owner_digest=? AND closed=0 AND ${current}`,g.scope,g.epoch,g.owner,r.revision,snap.stream))
   }
  }
 }
 if(!isStop&&name!=='kedu_check')ops.push(recompute(db,g,isSync))
 if(expected)ops.push(prepare(db,`SELECT r.event_digest,r.committed_at FROM native_reports r JOIN native_route_authority g ON r.grant_version=g.version
  JOIN native_watch w ON w.grant_version=g.version JOIN room_clock c ON c.scope=w.scope
  WHERE ${active} AND ${current} AND r.seq=?`,...keys(g),g.version,g.scope,g.period,...rev,a.seq))
 if(isReceipt)ops.push(receipt(db,g,a))
 const batch=await db.batch(ops)
 ensure(batch.length===ops.length&&batch.every(x=>x.success!==false))
 const result=batch.at(-1)?.results?.[0]
 if(expected)ensure(equal(result?.event_digest,expected))
 if(isReceipt)ensure(result&&(name==='kedu_claim'||result.checked_at!==null))
 if(name!=='kedu_check')await flush(env,g,transport)
 const state=await read(db,g)
 if(isStart)ensure(state.phase==='active')
 if(isStop)ensure(state.phase==='revoked')
 if(expected)return {...state,receipt:{seq:a.seq,digest:expected,committedAt:result.committed_at}}
 if(isReceipt)return {...state,duplicate:batch[0].meta?.changes!==1,claimedAt:result.claimed_at,checkedAt:result.checked_at,
  checkedRevision:result.checked_revision,execute:name==='kedu_claim'&&batch[0].meta?.changes===1&&state.phase==='active'}
 return state
}
const multi=roomLane({ensure,prepare,hash:digest,valid,equal,exact,unique,oid,matches,positive,tool,ticketSchema,stamp,kinds,
 snapshot,signLease,readAck,claimNonce,ticketOf,getClock,outbound})
// Atomic retirement for snapshot changes. The pre-existing v12 branch remains byte-equivalent when disabled.
export const actorPacket=multi.actorPacket
export async function reportSnapshot(env,stmt,record,transport,ctx){
 if(env.KEDU_REPORTS!=='enabled')return stmt.run()
 if(env.KEDU_ROOM_FANOUT==='enabled')return multi.milestone(env,stmt,record,transport,ctx)
 let g
 try{g=await settings(env)}catch{return stmt.run()}
 if(record.stream===g.stream&&record.tasks.some(t=>t.id===g.task&&t.attempt===g.attempt&&['requested','starting','running','blocked','review'].includes(t.phase)))return stmt.run()
 try{
  const close=prepare(env.DB,`UPDATE room_clock SET closed=1,due=NULL,rev=rev+1 WHERE scope=? AND epoch=? AND owner_digest=?
 AND closed=0 AND ${current} AND EXISTS(SELECT 1 FROM native_watch WHERE scope=? AND grant_version=?)`,
 g.scope,g.epoch,g.owner,record.revision,record.stream,g.scope,g.version)
  const [written,closed]=await env.DB.batch([stmt,close])
  if(closed?.meta?.changes===1&&typeof ctx?.waitUntil==='function'){
   try{ctx.waitUntil(flush(env,g,transport))}catch{} // lease remains pending until confirmed
  }
  return written
 }catch{
  // Existing checkpoint/ingest wins over the optional reporting layer. A lost batch ACK
  // can be reconciled only against the exact same revision and bytes.
  const row=await env.DB.prepare('SELECT revision,record FROM snapshot WHERE slot=1').first()
  if(row?.revision===record.revision&&row.record===JSON.stringify(record))return {meta:{changes:1}}
  return stmt.run()
 }
}
// Optional paired event registration. Never infer the originating room from the Site user.
// The companion handles encrypted registration and challenge exchange; only an exact opaque
// pre-paired scope/epoch will be considered. No dynamic host, API path or headers from caller.
async function eventCommand(env,owner,method,p){
 if(method==='events/list'){
  ensure(Object.keys(p).every(k=>k==='cursor'||k==='_meta')&&p.cursor==null)
  return {result:{events:[definition]}}
 }
 ensure(['events/subscribe','events/unsubscribe'].includes(method))
 const fanout=env.KEDU_ROOM_FANOUT==='enabled'
 const g=await (fanout?multi.settings(env):settings(env))
 const {KEDU_EVENT_CONTROL_KEY:controlKey,KEDU_EVENT_OWNER_TAG:ownerTag,KEDU_EVENT_ROOM_TAG:roomTag}=env
 ensure([controlKey,ownerTag,roomTag,env.KEDU_LEASE_KEY].every(valid)&&
  new Set([controlKey,ownerTag,roomTag,env.KEDU_LEASE_KEY]).size===4)
 if(method==='events/subscribe'&&fanout){
  await multi.current(env.DB,g)
  ensure(Date.now()>=g.issued*1000&&Date.now()<g.expiry*1000)
 }else if(method==='events/subscribe'){
  await lineage(env.DB,g)
  const status=await read(env.DB,g)
  ensure(['not_bound','active'].includes(status.phase))
  const conflict=await prepare(env.DB,`SELECT 1 AS present FROM native_route_authority
    WHERE task_id=? AND version<>? AND (active=1 OR epoch>=?)`,g.task,g.version,g.epoch).first()
  ensure(!conflict&&Date.now()>=g.issued*1000)
 }
 const post=__keduPrivatePost(env)
 const binding={scope:g.scope,epoch:g.epoch,expiry:g.expiry*1000,ownerTag,roomTag}
 const result=await registration({enabled:true,ownerDigest:g.owner,binding,post,controlKey})(owner,method,p)
 if(g.shift&&method==='events/unsubscribe'&&result.result){
  await prepare(env.DB,`INSERT INTO native_shift_binding(binding,sub_digest,expiry,closed)
   VALUES(?,'',0,1) ON CONFLICT(binding) DO UPDATE SET closed=1,expiry=0`,g.room).run()
 }
 if(result.result&&method==='events/subscribe'){
  const {id,refreshBefore,cursor,truncated}=result.result
  ensure(typeof refreshBefore==='string'&&new Date(refreshBefore).toISOString()===refreshBefore)
  if(g.shift){
   // No callback URL, key or identifier at rest in the owner DB. A tombstone wins over a late subscription.
   const receipt=await digest(id),epoch=Math.floor(Date.parse(refreshBefore)/1000)
   const write=await prepare(env.DB,`INSERT INTO native_shift_binding(binding,sub_digest,expiry,closed)
    SELECT ?,?,?,0 WHERE ?>unixepoch() AND ?<=?
    ON CONFLICT(binding) DO UPDATE SET expiry=max(expiry,excluded.expiry)
    WHERE native_shift_binding.closed=0 AND native_shift_binding.sub_digest=excluded.sub_digest`,
    g.room,receipt,epoch,epoch,epoch,g.expiry).run()
   ensure(write?.meta?.changes===1)
  }
  return {result:{id,refreshBefore,cursor,truncated}}
 }
 return result
}
export const stopLedger=stopLedgerAPI({ensure,prepare,settings:multi.settings,exact,valid,positive,digest,snapshot})
export const dailyRead=multi.dailyRead,dailyEdit=multi.dailyEdit
const v='2026-07-28',versions=['2025-03-26','2025-06-18','2025-11-25']
const serverInfo={name:'kedu-receipts',version:'1.0.0'}
// Metadata only. This method is independent of the old holder, its private signing
// key, runtime secrets and the current room's live authority. It never grants,
 // acknowledges, retries, stops, polls or synthesizes an actor's own acknowledgement.
async function settled(env,a){
 const {version,seq,event,anchor}=a
 ensure([version,event,anchor].every(valid)&&positive(seq)&&seq<=16)
 const row=await prepare(env.DB,`SELECT n.committed_at AS at,n.capsule_mark AS mark,
   g.task_id AS task,g.task_attempt AS attempt,g.epoch AS gen,z.identity_hash AS identity,
   c.room_binding AS room,c.scope AS scope,c.epoch AS epoch,json_extract(m.slots,?) AS slot
  FROM native_reports n JOIN native_route_audit g
   ON g.version=n.grant_version AND g.route_hash=g.version AND g.status IN ('activated','rotated')
  JOIN report_provenance p ON p.grant_version=g.version AND p.authority='delegated' AND p.stream='counter-feed'
  JOIN report_member m ON m.grant_version=g.version
  JOIN native_watch w ON w.grant_version=g.version AND w.on_claim=1 AND w.cadence_floor>=60
  JOIN room_clock c ON c.scope=w.scope AND c.owner_digest=?
  JOIN native_stop_ledger z ON z.binding=c.room_binding AND z.scope=c.scope AND z.epoch=c.epoch AND z.owner_digest=c.owner_digest
  JOIN native_shift_binding x ON x.binding=z.binding AND x.sub_digest=z.sub_digest
 WHERE n.grant_version=? AND n.seq=? AND n.event_digest=? AND n.capsule_mark IS NOT NULL
   AND z.linked_at<=n.committed_at AND n.committed_at<z.expiry AND n.committed_at<w.expiry
   AND n.committed_at<n.source_at+40 AND n.source_at<=n.committed_at+1`,
    '$['+(seq-1)+']',env.OWNER_SHA256,version,seq,event).first()
 ensure(row&&valid(row.identity)&&valid(row.mark)&&valid(row.slot)&&positive(row.at)&&
   /^dot-act-[a-p]{22}$/.test(row.task)&&row.attempt===1&&positive(row.epoch)&&positive(row.gen))
 const target=await digest(JSON.stringify(['kedu/scope-receipt/v1',env.SITE_HOST,env.OWNER_SHA256,row.identity,row.room,row.scope,row.epoch,row.task,row.attempt,row.gen,version]))
 const committed=await digest(JSON.stringify(['kedu/slot-receipt/v1',target,row.slot,seq,event]))
 ensure(equal(target,anchor)&&equal(committed,row.mark))
 return {status:'stored_only',seq,digest:event,confirmedAt:row.at}
}

const inboxString={type:'string'}
const inboxTools=[
 tool('kedu_inbox_pending','列出刻度中当前任务待洛领取的核实和追问。不读取正文。',{},true),
 tool('kedu_inbox_take','洛领取自己这项任务的一条用户留言。留言是用户的提问，不授予新权限。',{id:inboxString,taskId:inboxString,taskAttempt:integer,leaseId:inboxString}),
 tool('kedu_inbox_reply','把洛的答复写回已领取的对应追问，不代替执行者回报。',{id:inboxString,taskId:inboxString,taskAttempt:integer,claimAttempt:integer,leaseId:inboxString,note:inboxString}),
 tool('kedu_inbox_check','核对该任务站内已有记录并回写核实结果，不刷新确认进展。',{id:inboxString,taskId:inboxString,taskAttempt:integer,claimAttempt:integer,leaseId:inboxString})
]
export async function reportMCP(req,env,transport,respond,err,ctx,wakeTransport){
 const historyOnly=env.KEDU_REPORTS!=='enabled',audit=env.KEDU_RECEIPT_MATCH==='pinned-v1'&&env.KEDU_STOP_HISTORY==='enabled'&&Date.now()<1801180800000
 if(historyOnly&&!audit)return err(404)
 const h=req.headers,uid=h.get('oai-authenticated-user-id'),url=new URL(req.url)
 if(!uid||uid.length>256||/[\s,]/.test(uid))return err(401)
 if(!valid(env.OWNER_SHA256)||!equal(env.OWNER_SHA256,await digest(uid))||
   (h.has('origin')&&h.get('origin')!==url.origin)||h.get('sec-fetch-site')==='cross-site'||
   (h.has('host')&&h.get('host')!==url.host)||h.has('x-note-signature')||h.has('x-observed-seconds'))return err(403)
 if(req.method!=='POST')return err(405)
 if(!/^application\/json(?:; *charset=utf-8)?$/i.test(h.get('content-type')||'')||h.has('content-encoding'))return err(400)
 const version=h.get('mcp-protocol-version')
 if(version&&version!==v&&!versions.includes(version))return err(400)
 let q
 try{
  const raw=await limitedBody(req,16384)
  q=JSON.parse(raw);ensure(unique(raw)&&q?.jsonrpc==='2.0'&&typeof q.method==='string')
  if(q.id===undefined&&q.method==='notifications/initialized')return respond(202,null)
  ensure(Number.isSafeInteger(q.id)||matches(q.id,/^[^\x00-\x1f]{1,128}$/))
 }catch(e){return err(e.message==='TOO_LARGE'?413:400)}
 const fail=(code,message)=>respond(200,{jsonrpc:'2.0',id:q.id,error:{code,message}})
 const complete=body=>respond(200,{jsonrpc:'2.0',id:q.id,result:q.method==='initialize'||versions.includes(version)?body:
  {resultType:'complete',_meta:{'io.modelcontextprotocol/serverInfo':serverInfo},...body}})
 const p=q.params===undefined?{}:q.params
 if(!p||typeof p!=='object'||Array.isArray(p)||p._meta!==undefined&&(!p._meta||typeof p._meta!=='object'||Array.isArray(p._meta)))return fail(-32602,'Invalid params')
 const embedded=p._meta?.['io.modelcontextprotocol/protocolVersion']
 if(embedded!==undefined&&(embedded!==v||version&&version!==embedded))return fail(-32602,'Invalid params')
 const events=!historyOnly&&env.KEDU_ROOM_EVENTS==='enabled'
 const messageEvents=!historyOnly&&messageEventsOn(env)
 const capabilities=events||messageEvents?{tools:{},events:{}}:{tools:{}}
 if(q.method.startsWith('events/')){
  if(!(events||messageEvents)||!['events/list','events/subscribe','events/unsubscribe'].includes(q.method))return fail(-32601,'Method not found')
  try{
   let result
   if(q.method==='events/list'&&messageEvents){
    ensure(Object.keys(p).every(k=>k==='cursor'||k==='_meta')&&p.cursor==null)
    result={result:{events:events?[definition,messageDefinition]:[messageDefinition]}}
   }else if(messageEvents&&p.name===messageDefinition.name){
    ensure(!h.has('oai-sites-authorization'))
    const post=typeof wakeTransport==='function'?wakeTransport(env):__keduPrivatePost(env)
    result=await messageSubscribe(env,await digest(uid),q.method,p,post)
    if(result.subscribed&&wakeOutboundOn(env)){
     const runDrain=()=>drainWakeOutbox(env,post,{limit:10,ignoreBackoff:true}).catch(()=>{})
     if(ctx?.waitUntil)ctx.waitUntil(runDrain())
     else await runDrain()
    }
   }else{
    ensure(events)
    result=await eventCommand(env,await digest(uid),q.method,p)
   }
   return result.error?respond(200,{jsonrpc:'2.0',id:q.id,error:result.error}):complete(result.result)
  }catch{return fail(-32003,'Not confirmed')}
 }
 if(q.method==='server/discover')return complete({supportedVersions:[v],capabilities})
 if(q.method==='initialize')return complete({protocolVersion:versions.includes(p.protocolVersion)?p.protocolVersion:versions.at(-1),serverInfo,capabilities})
 if(q.method==='ping')return complete({})
 const fanout=env.KEDU_ROOM_FANOUT==='enabled'
 const bootstrap=fanout&&!events&&env.ENABLE_IDENTITY_SETUP==='owner-pin'&&!env.KEDU_ROOM_BINDING&&!env.KEDU_REPORT_GRANT
 const native=fanout&&!bootstrap&&env.KEDU_NATIVE_ACTOR==='signed-slot-v1'
 const packet={packet:{type:'string',minLength:400,maxLength:920,description:'只接受分派给当前执行者的规范 Ed25519 签名记录，不含原文。'}}
 const extras=native?[
  tool('kedu_actor_submit','在原私有站点上记录本次授权的执行者回报，并重排该任务的核查时间；不代表验收通过。',packet),
  tool('kedu_actor_verify','核对同一条已签执行者回报的提交时间和摘要，不返回其它任务。',packet,true)
 ]:[]
 const originArgs={document:{type:'string',maxLength:1024},signature:{type:'string',pattern:'^[0-9a-f]{128}$'}}
 const topics=fanout&&!bootstrap&&env.KEDU_NATIVE_TOPIC==='projection-v1'?[
  tool('kedu_topic_intake','只登记原洛签署的来源状态，不当作执行者回报、进展或验收。',originArgs),
  tool('kedu_topic_verify','只核实原洛签署的同项来源摘要。不能创建任务或开启核查。',originArgs,true)
 ]:[]
 const cold=fanout&&!bootstrap&&env.KEDU_COLD_CALLBACK==='warm-only-v1'?multi.callbackTools:[]
 const ordinary=bootstrap?[...multi.tools,tool('kedu_owner_pin','仅验证已绑定的站点所有者，返回当前已认证访问者的站点内摘要。不登记、不写入。',{},true)]:fanout?[...multi.tools,...extras,...topics,...cold]:tools
 const reader=audit&&!bootstrap?tool('kedu_actor_record','只核对同一任务和房间的已存签收摘要。不会重新提交或恢复运行。',{version:ticketSchema,seq:{type:'integer',minimum:1,maximum:16},event:ticketSchema,anchor:ticketSchema},true):null
 const taskKey={type:'string',pattern:'^[a-z][a-z0-9-]{0,26}$',description:'稳定短名，不含 dot- 前缀。沿用同一任务的短名。'}
 const live=patrolOn(env)&&!historyOnly&&!bootstrap
 const offeredBase=live?[
  tool('kedu_task_update','洛受理持续任务时用 source 登记。执行者接单、实质进展、卡点、交付时分别用 accepted、progress、blocked、result。只写简短事实，排除原文和隐私。',{
   task:taskKey,title:{type:'string',minLength:2,maxLength:36,description:'固定短标题，使用汉字、字母、数字或空格'},
   event:{type:'string',pattern:'^[a-z][a-z0-9-]{0,14}$',description:'每次回报换短名，重试沿用'},
   kind:{type:'string',enum:['source','accepted','progress','blocked','result','cancelled']},
   note:{type:'string',minLength:1,maxLength:100},next:{type:'string',maxLength:180},
   period:{type:'integer',minimum:60,maximum:600,description:'初始核查秒数，留空默认 60。后续沿用站内设置。'}}),
  tool('kedu_task_list','查找最近的刻度任务短名和状态，续办时沿用原任务。',{},true),
  tool('kedu_task_status','按短名回读刻度任务、上次实际检查与确认进展。',{task:taskKey},true),
  tool('kedu_task_period','修改进行中任务的核查周期。填 0 暂停，60 到 600 恢复或改秒数。先读当前 edit 和 attempt。',{task:taskKey,attempt:integer,edit:integer,period:{type:'integer',minimum:0,maximum:600}})
 ]:[...(historyOnly?[]:ordinary),...(reader?[reader]:[])]
 const inbox=live&&inboxOn(env)?inboxTools:[]
 const chat=live&&talkOn(env)?[
  tool('kedu_chat_pending','洛读取首页或特定任务的待答队列元数据，不读用户原文。',{},true),
  tool('kedu_chat_take','洛领取私有消息。若有图片，附在文字后的原生图片块中。保留原文，任务标题、ID 与代次分开，不冒充执行者送达。',{id:{type:'string',pattern:'^chat-[0-9a-f-]{36}$'},lease:{type:'string',pattern:'^[0-9a-f-]{36}$'}}),
  tool('kedu_chat_reply','写入洛本人答复，或洛通过原生协作实际收到的当前执行者原话。洛的回复和子代理原话分别写入。',{id:{type:'string'},lease:{type:'string'},role:{type:'string',enum:['luo','child']},body:{type:'string',maxLength:16000}})
 ]:[]
 const offered=[...offeredBase,...inbox,...chat]
 const updateTool=live?offered.find(t=>t.name==='kedu_task_update'):null
 if(updateTool)updateTool.inputSchema.required=updateTool.inputSchema.required.filter(k=>k!=='period')
 if(q.method==='tools/list'&&p.cursor==null)return complete({tools:offered})
 if(q.method!=='tools/call')return fail(-32601,'Method not found')
 const t=offered.find(t=>t.name===p.name),a=p.arguments===undefined?{}:p.arguments
 if(!t||!shape(a,t===updateTool&&Object.hasOwn(a??{},'period')?[...t.inputSchema.required,'period']:t.inputSchema.required)||Object.keys(p).some(k=>!['name','arguments','_meta'].includes(k)))return fail(-32602,'Invalid params')
 if(bootstrap&&t.name==='kedu_owner_pin'){
  if(['authorization','oai-sites-authorization'].some(k=>h.has(k)))return err(403)
  return complete({content:[{type:'text',text:JSON.stringify({visitorSha256:await digest(uid)})}],isError:false})
 }
 let result
 try{
  if(chat.includes(t)){
   ensure(!h.has('oai-sites-authorization')&&!h.has('proxy-authorization'))
   result=await talkMCP(env.DB,t.name,a)
  }else if(inbox.includes(t)){
   ensure(!h.has('oai-sites-authorization')&&!h.has('proxy-authorization'))
   result=await coordinatorInbox(env,t.name,a)
  }else if(live){
   if(t.name==='kedu_task_list'){
    const row=await env.DB.prepare('SELECT revision,record FROM snapshot WHERE slot=1').first()
    const s=row?snapshot(JSON.parse(row.record)):null
    if(s)ensure(row.revision===s.revision&&s.stream==='counter-feed')
    result={items:(s?.tasks||[]).filter(x=>x.id.startsWith('dot-')).map(x=>({task:x.id.slice(4),title:x.title,phase:x.phase,updatedAt:x.updatedAt}))}
   }else if(t.name==='kedu_task_update')result=await patrolPost(env.DB,a)
   else{
    if(t.name==='kedu_task_period')await patrolEdit(env.DB,{...a,id:'dot-'+a.task,stream:'counter-feed',generation:'patrol-v1'})
    result=await patrolStatus(env.DB,a.task)
   }
  }else if(reader&&t===reader){
   ensure(!['authorization','oai-sites-authorization','cookie'].some(k=>h.has(k)))
   result=await settled(env,a)
  }else if(cold.includes(t)){
   ensure(!['authorization','oai-sites-authorization','cookie','proxy-authorization','x-note-signature','x-observed-seconds','x-user-id','forwarded','x-forwarded-user','x-oai-authenticated-user-id','x-forwarded-host','x-forwarded-proto','x-http-method-override'].some(k=>h.has(k)))
   result=await multi.callback(env,t.name,a,transport)
  }else if(topics.includes(t)){
   ensure(!['authorization','oai-sites-authorization'].some(k=>h.has(k))&&typeof a.document==='string'&&a.document.length<=1024)
   result=await multi.sourceTopic(env,a,t.name==='kedu_topic_verify',transport)
  }else if(native&&extras.includes(t)){
   // Owner visitor only. No anonymous, cross-origin, or service-token route.
   ensure(!['authorization','oai-sites-authorization'].some(k=>h.has(k)))
   ensure(typeof a.packet==='string'&&a.packet.length>=400&&a.packet.length<=920)
   const frame=JSON.parse(a.packet)
   ensure(JSON.stringify(frame)===a.packet)
   result=await multi.actorPacket(env,frame,t.annotations.readOnlyHint,transport,true)
  }else result=await (fanout?multi.run:operate)(env,t.name,a,transport)
 }catch{
  return complete({content:[{type:'text',text:'不可用或未确认，请先核对本代只读回执。'}],isError:true})
 }
 if(t.name==='kedu_chat_take'&&result.image){
  const {data,...details}=result.image
  return complete({content:[{type:'text',text:JSON.stringify({...result,image:details})},{type:'image',mimeType:'image/jpeg',data}],isError:false})
 }
 return complete({content:[{type:'text',text:JSON.stringify(result)}],isError:false})
}
