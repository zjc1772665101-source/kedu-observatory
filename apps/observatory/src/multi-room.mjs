// Isolated, bounded room mode. Existing single-grant/legacy routes remain separate.
// No control command is authorized by a caller-supplied identity or by a shared shell account.
import {actorMessage,actorSlot} from './actor-frame.mjs'
import {pulseInput,pulseMerge,pulseFingerprint} from './pulse.mjs'
// Only content-free, derived actor prefixes. Do not touch the signed frame.
export async function actorEventId(version,seq,hash){
 const original=version+':'+seq
 for(let i=0;i<=4;i++){
  const input=i===0?original:'kedu/actor-event/label-v2\n'+i+'\n'+original
  const id='f'+(await hash(input)).slice(0,14).replace(/[0-9a-f]/g,v=>String.fromCharCode(97+parseInt(v,16)))
  if(!id.includes('akia'))return id
 }
 throw Error('UNSAFE_TEXT')
}
export function roomLane(api){
 const {ensure,prepare,hash,valid,equal,exact,unique,oid,matches,positive,tool,ticketSchema,stamp,kinds,
  snapshot,signLease,readAck,claimNonce,ticketOf,getClock,outbound}=api
 const cap=16
 const signed={document:{type:'string',maxLength:4096},signature:{type:'string',pattern:'^[0-9a-f]{128}$'}}
 const tools=[
  tool('kedu_room_grant','只接受本房间 owner 签名，登记一条现有任务的限时授权。',signed),
  tool('kedu_room_revoke','只撤销 owner 指定的任务代次；不会取消同房间其他授权。',signed,false,true),
  tool('kedu_room_report','向已绑定任务提交一个委派回执，绝不修改任务的真实阶段或计费。',
    {version:ticketSchema,ticket:ticketSchema,seq:{type:'integer',minimum:1,maximum:16},kind:{type:'string',enum:kinds},producerAt:{type:'integer',minimum:1},fact:ticketSchema}),
  tool('kedu_room_receipt','只凭本次序号的原报告票核读该条回执，不返回其他任务信息。',{version:ticketSchema,ticket:ticketSchema,seq:{type:'integer',minimum:1,maximum:16}},true),
  tool('kedu_room_status','读取本房间已绑定任务、回报、时钟状态。',signed,true),
  tool('kedu_room_claim','按一次签名通知领取本次所有同秒到期成员，不等于已核查。',stamp),
  tool('kedu_room_check','凭 owner 签收指令逐一复核本批次仍有效的最新快照。',signed),
  tool('kedu_room_sync','凭 owner 签名同步本房间待签收的租约。',signed)
 ]
 const validTask=x=>matches(x,oid)
 const fromHex=s=>Uint8Array.from(s.match(/../g),v=>parseInt(v,16))
 async function settings(env){
  ensure(env.KEDU_ROOM_FANOUT==='enabled'&&!env.KEDU_REPORT_GRANT)
  const shift=env.KEDU_MAIL_MODE==='owner-private-shift-v1'&&env.KEDU_SHIFT_AUTH==='snapshot-only-v1'
  const raw=env.KEDU_ROOM_BINDING
  ensure(typeof raw==='string'&&raw.length<1800)
  const b=JSON.parse(raw)
  ensure(unique(raw)&&exact(b,'host owner scope stream epoch issued expiry publicKey')&&b.host===env.SITE_HOST&&
   valid(b.owner)&&equal(b.owner,env.OWNER_SHA256)&&matches(b.scope,/^[a-f0-9]{32}$/)&&
   validTask(b.stream)&&!['sample','qa-feed'].includes(b.stream)&&positive(b.epoch)&&positive(b.issued)&&positive(b.expiry)&&
   b.expiry>b.issued&&b.expiry-b.issued<=(shift?21500:3600)&&b.expiry<=1801180800&&matches(b.publicKey,/^04[0-9a-f]{128}$/))
  const room=await hash(JSON.stringify(['kedu-multi/v1',b.host,b.owner,b.scope,b.stream,b.epoch,b.issued,b.expiry,b.publicKey]))
  if(shift)ensure(b.stream==='counter-feed'&&b.issued*1000>=Number(env.KEDU_MAIL_BEGIN)&&b.expiry*1000<=Number(env.KEDU_MAIL_END))
  return {...b,room,shift}
 }
 async function command(b,a,want){
  ensure(typeof a.document==='string'&&a.document.length<=4096&&matches(a.signature,/^[a-f0-9]{128}$/))
  const key=await crypto.subtle.importKey('raw',fromHex(b.publicKey),{name:'ECDSA',namedCurve:'P-256'},false,['verify'])
  ensure(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,fromHex(a.signature),new TextEncoder().encode(a.document)))
  const d=JSON.parse(a.document)
  ensure(JSON.stringify(d)===a.document&&d.op===want&&d.room===b.room&&positive(d.at)&&Math.abs(Math.floor(Date.now()/1000)-d.at)<=30)
  if(want==='grant'){
   const daily=Object.hasOwn(d,'floor'),prior=Object.hasOwn(d,'previous'),end=Object.hasOwn(d,'end')
   if(end)ensure(b.shift&&daily&&d.end==='same-owner-v1'&&d.mode==='delegated'&&d.attempt===1&&/^dot-act-[a-p]{22}$/.test(d.task))
   if(prior)ensure(daily&&b.shift&&exact(d.previous,'version edit')&&valid(d.previous.version)&&Number.isSafeInteger(d.previous.edit)&&d.previous.edit>=0&&d.previous.edit<2147483647)
   ensure(!b.shift||daily&&d.snapshotOnClaim===true)
   ensure(exact(d,'room at op task attempt actor gen period expiry mode slots'+(daily?' floor':'')+(b.shift?' snapshotOnClaim':'')+(prior?' previous':'')+(end?' end':''))&&
     (!daily||positive(d.floor)&&d.floor>=60&&d.floor<=d.period&&d.task.startsWith('dot-')&&b.stream!=='private-fixture')&&positive(d.attempt)&&d.attempt<=99999&&
    validTask(d.task)&&validTask(d.actor)&&positive(d.gen)&&['delegated','witness'].includes(d.mode)&&positive(d.period)&&
    d.period>=60&&d.period<=600&&positive(d.expiry)&&d.expiry<=b.expiry&&d.expiry>d.at+d.period&&
    Array.isArray(d.slots)&&d.slots.length>=1&&d.slots.length<=16&&d.slots.every(valid)&&new Set(d.slots).size===d.slots.length)
  }else if(want==='revoke')ensure(exact(d,'room at op task attempt gen version')&&validTask(d.task)&&positive(d.attempt)&&positive(d.gen)&&valid(d.version))
  else if(want==='pin')ensure(b.shift&&exact(d,'room at op rev nonce marker identity')&&positive(d.rev)&&matches(d.nonce,/^[a-f0-9]{36}$/)&&valid(d.marker)&&valid(d.identity))
  else if(want==='check')ensure(exact(d,'room at op rev nonce')&&positive(d.rev)&&matches(d.nonce,/^[a-f0-9]{36}$/))
  else if(want==='activity_record'||want==='activity_read')ensure(exact(d,'room at op projection'))
  else ensure(['sync','status'].includes(want)&&exact(d,'room at op'))
  return {...d,id:await hash(a.document)}
 }
 const roomMatch='c.scope=? AND c.epoch=? AND c.owner_digest=? AND c.room_binding=? AND c.closed=0'
 const rb=b=>[b.scope,b.epoch,b.owner,b.room]
 const scopeOK='EXISTS(SELECT 1 FROM room_clock c WHERE '+roomMatch+')'
 const revOK='EXISTS(SELECT 1 FROM snapshot WHERE slot=1 AND revision=? AND json_extract(record,\'$.stream\')=?)'
 async function current(db,b){
  const row=await db.prepare('SELECT revision,record FROM snapshot WHERE slot=1').first()
  ensure(row)
  const s=snapshot(JSON.parse(row.record))
  ensure(s.revision===row.revision&&s.stream===b.stream)
  return s
 }
 // All cross-room and cross-generation validity predicates are recomputed in the transaction.
 const members=`live AS (
   SELECT g.task_id task,g.task_attempt attempt,g.actor,g.epoch gen,g.version v,p.authority via,
    coalesce(w.short_period,w.period) span,w.cadence_floor,w.on_claim,w.paused,w.changed_at,json_extract(t.value,'$.phase') task_phase,w.anchor,w.pending_seq,w.retry_at,w.checked_at,
    min(w.expiry,c.expiry) cap,coalesce(r.seq,0) seq,r.committed_at,r.source_at,r.kind,r.fact_hash,r.event_digest,
    c.scope,c.epoch room_epoch,c.rev,c.ack_rev,c.due room_due,c.cohort,c.expiry,m.slots
   FROM room_clock c JOIN native_watch w ON w.scope=c.scope
   JOIN report_member m ON m.grant_version=w.grant_version
   JOIN native_route_audit a ON a.version=w.grant_version AND a.status IN ('activated','rotated')
   JOIN native_route_authority g ON g.task_id=a.task_id AND g.version=a.version AND g.active=1
    AND g.actor=a.actor AND g.epoch=a.epoch AND g.task_attempt=a.task_attempt AND g.owner_digest=c.owner_digest AND g.route_hash=a.route_hash
   JOIN report_provenance p ON p.grant_version=g.version
   JOIN snapshot s ON s.slot=1 AND json_extract(s.record,'$.stream')=p.stream
   JOIN json_each(s.record,'$.tasks') t ON json_extract(t.value,'$.id')=g.task_id
     AND coalesce(json_extract(t.value,'$.attempt'),1)=g.task_attempt
     AND json_extract(t.value,'$.phase') IN ('requested','starting','running','blocked','review')
   LEFT JOIN native_reports r ON r.grant_version=g.version AND r.seq=(SELECT max(seq) FROM native_reports WHERE grant_version=g.version)
   WHERE ${roomMatch} AND (w.on_claim=0 OR EXISTS(SELECT 1 FROM native_shift_binding z WHERE z.binding=c.room_binding AND z.closed=0 AND z.expiry>unixepoch()))
    AND w.anchor<=unixepoch() AND min(w.expiry,c.expiry)>unixepoch()
 ), raw_schedule AS (
  SELECT *,CASE WHEN pending_seq=seq THEN retry_at ELSE max(coalesce(committed_at,anchor),coalesce(changed_at,anchor))+span END raw_due
  FROM live WHERE coalesce(kind,'')<>'result' AND paused=0
    AND (cadence_floor IS NULL OR (seq>0 AND task_phase IN ('starting','running','blocked')))
 ), due_items AS (
  -- Never let an unclaimable old slot starve a later member. Skip only fully missed windows.
  SELECT *,raw_due+(CAST(max(0,unixepoch()-raw_due+span-min(90,span))/span AS INTEGER)*span) at_due
  FROM raw_schedule
 ), first_at AS (
  SELECT min(at_due) d FROM due_items WHERE at_due<cap
 ), scheduled AS (
  SELECT d.*,v||':'||seq AS slot FROM due_items d,first_at f WHERE d.at_due=f.d AND d.at_due<d.cap
 ), plan AS (
  SELECT d, (SELECT group_concat(slot,'|') FROM (SELECT slot FROM scheduled ORDER BY slot)) sig,
   (SELECT min(min(span,90)) FROM scheduled) late FROM first_at
 )`
 const plan=(db,b,guard='1',args=[])=>prepare(db,`WITH ${members}
 UPDATE room_clock SET due=(SELECT d FROM plan),cohort=(SELECT sig FROM plan),rev=rev+1
 WHERE scope=? AND epoch=? AND room_binding=? AND closed=0
 AND (${guard}) AND (due IS NOT (SELECT d FROM plan) OR cohort IS NOT (SELECT sig FROM plan))`,...rb(b),b.scope,b.epoch,b.room,...args)
 const select=(db,b,sql,...values)=>prepare(db,`SELECT * FROM (WITH ${members} ${sql})`,...rb(b),...values)
 function grant(db,b,d,s,history,fenced){
  // The previous owner-approved binding and exact preference revision form the write CAS.
  // Both initial clock creation and replacement of authority are guarded inside one D1 batch.
  // No old binding on a rollover, missing evidence, or old hold => no grant.
  const parent=d.previous
  if(parent)ensure(fenced&&history&&b.shift&&d.mode==='delegated'&&d.snapshotOnClaim&&
    s.tasks.some(t=>t.id===d.task&&t.attempt===d.attempt&&t.phase==='running'))
  // Original non-Activity probes stay compatible. A Dot Activity cannot bypass the
  // previous intent by changing proof/transport mode or turning an intake flag off.
  const guarded=fenced||/^dot-act-[a-p]{22}$/.test(d.task)
  const policy=!guarded?'':!parent?' AND NOT EXISTS(SELECT 1 FROM native_route_authority WHERE task_id=?)':
    ` AND EXISTS(SELECT 1 FROM native_route_authority h
       JOIN native_route_audit a ON a.task_id=h.task_id AND a.task_attempt=h.task_attempt AND a.epoch=h.epoch
        AND a.version=h.route_hash AND a.route_hash=h.route_hash AND a.status IN ('activated','rotated')
       JOIN native_watch w ON w.grant_version=h.route_hash AND w.on_claim=1
       JOIN room_clock c ON c.scope=w.scope AND h.owner_digest=c.owner_digest AND c.closed=1 AND c.due IS NULL
       JOIN report_provenance p ON p.grant_version=w.grant_version AND p.stream='counter-feed' AND p.authority='delegated'
       JOIN native_shift_binding x ON x.binding=c.room_binding AND x.closed=1
       JOIN native_stop_ledger z ON z.scope=c.scope AND z.owner_digest=c.owner_digest AND z.epoch=c.epoch
        AND z.binding=c.room_binding AND z.sub_digest=x.sub_digest AND z.sealed_at IS NOT NULL
       WHERE h.task_id=? AND h.task_attempt=? AND h.actor=? AND h.owner_digest=? AND h.active=0
        AND h.epoch=? AND h.route_hash=? AND c.scope<>? AND c.epoch<? AND z.sealed_at<=?
        AND z.native_at IS NOT NULL AND z.engine_at IS NOT NULL AND z.relay_at IS NOT NULL
        AND w.paused=0 AND w.preference_rev=? AND coalesce(w.short_period,w.period)=?
        AND (SELECT kind FROM native_reports r WHERE r.grant_version=w.grant_version ORDER BY seq DESC LIMIT 1) IN ('accepted','progress')
      )`
  const policyArgs=!guarded?[]:!parent?[d.task]:[d.task,d.attempt,d.actor,b.owner,d.gen-1,parent.version,b.scope,b.epoch,b.issued,parent.edit,d.period]


  // Re-check termination and subscription INSIDE the batch, not only in the earlier read.
  const canIssue=history&&b.shift?' AND EXISTS(SELECT 1 FROM native_stop_ledger z JOIN native_shift_binding f ON f.binding=z.binding WHERE z.binding=? AND f.closed=0 AND f.expiry>unixepoch() AND z.sealed_at IS NULL AND z.native_at IS NULL AND z.engine_at IS NULL AND z.relay_at IS NULL)':''
  const envGuard=history?'AND NOT EXISTS(SELECT 1 FROM native_stop_ledger q WHERE q.binding=room_clock.room_binding AND q.owner_digest=room_clock.owner_digest AND q.sealed_at IS NOT NULL AND room_clock.closed=1)':''
  ensure(s.tasks.some(t=>t.id===d.task&&t.attempt===d.attempt&&['requested','starting','running','blocked','review'].includes(t.phase)))
  return [
   prepare(db,`INSERT INTO room_clock(scope,owner_digest,epoch,expiry,room_binding)
    SELECT ?,?,?,?,? WHERE unixepoch()>=? AND unixepoch()+?<? AND abs(unixepoch()-?)<=30 AND ${revOK}${policy}
    AND NOT EXISTS(SELECT 1 FROM native_route_authority WHERE task_id=? AND epoch>=?)
    AND NOT EXISTS(SELECT 1 FROM room_clock WHERE owner_digest=? AND scope<>? AND (ack_rev<rev OR (closed=0 AND due IS NOT NULL)) ${envGuard})
    ON CONFLICT(scope) DO NOTHING`,b.scope,b.owner,b.epoch,b.expiry,b.room,b.issued,d.period,d.expiry,d.at,s.revision,b.stream,...policyArgs,d.task,d.gen,b.owner,b.scope),
   prepare(db,`INSERT INTO native_route_authority(task_id,task_attempt,actor,epoch,route_hash,owner_digest,active,version,updated_at)
    SELECT ?,?,?,?,?,?,1,?,datetime(unixepoch(),'unixepoch')
    WHERE ${scopeOK}${canIssue} AND ${revOK}${policy} AND abs(unixepoch()-?)<=30 AND unixepoch()>=? AND unixepoch()+?<?
     AND NOT EXISTS(SELECT 1 FROM room_clock WHERE scope=? AND due IS NULL AND ack_rev<rev)
     AND (SELECT count(*) FROM native_route_authority h JOIN native_watch w ON w.grant_version=h.version
       WHERE h.active=1 AND w.scope=? AND w.expiry>unixepoch())<?
    ON CONFLICT(task_id) DO UPDATE SET task_attempt=excluded.task_attempt,actor=excluded.actor,epoch=excluded.epoch,
     route_hash=excluded.route_hash,active=1,version=excluded.version,updated_at=excluded.updated_at
    WHERE native_route_authority.owner_digest=excluded.owner_digest AND native_route_authority.active=0
     AND native_route_authority.epoch<excluded.epoch`,d.task,d.attempt,d.actor,d.gen,d.id,b.owner,d.id,
    ...rb(b),...(canIssue?[b.room]:[]),s.revision,b.stream,...policyArgs,d.at,b.issued,d.period,d.expiry,b.scope,b.scope,cap),
   prepare(db,`INSERT INTO native_route_audit(version,task_id,task_attempt,actor,epoch,route_hash,at,source,status)
    SELECT version,task_id,task_attempt,actor,epoch,route_hash,updated_at,'owner','activated'
    FROM native_route_authority WHERE version=? AND active=1 AND owner_digest=? ON CONFLICT(version) DO NOTHING`,d.id,b.owner),
   prepare(db,`INSERT INTO native_watch(grant_version,scope,anchor,expiry,period,short_period,cadence_floor,on_claim)
    SELECT version,?,unixepoch(updated_at),?,?,?,?,? FROM native_route_authority WHERE version=? AND active=1 AND owner_digest=?
    ON CONFLICT(grant_version) DO NOTHING`,b.scope,d.expiry,Math.max(300,d.period),d.period<300?d.period:null,d.floor??null,d.snapshotOnClaim===true?1:0,d.id,b.owner),
   prepare(db,`INSERT INTO report_provenance(grant_version,authority,stream)
    SELECT grant_version,?,? FROM native_watch WHERE grant_version=? AND scope=? ON CONFLICT(grant_version) DO NOTHING`,d.mode,b.stream,d.id,b.scope),
   prepare(db,`INSERT INTO report_member(grant_version,slots)
    SELECT grant_version,? FROM native_watch WHERE grant_version=? AND scope=? ON CONFLICT(grant_version) DO NOTHING`,JSON.stringify(d.slots),d.id,b.scope)
  ]
 }
 function revoke(db,b,d){
  // A signed revoke may precede grant delivery. Create a tombstone, but never overwrite a different active version.
  return [
   prepare(db,`INSERT INTO native_route_authority(task_id,task_attempt,actor,epoch,route_hash,owner_digest,active,version,updated_at)
    SELECT ?,?,'unbound',?,?,?,0,?,datetime(unixepoch(),'unixepoch') WHERE abs(unixepoch()-?)<=30
     AND (EXISTS(SELECT 1 FROM native_route_authority h WHERE h.task_id=? AND h.owner_digest=?) OR
      (unixepoch()>=? AND unixepoch()<? AND EXISTS(SELECT 1 FROM snapshot s JOIN json_each(s.record,'$.tasks') t
       WHERE s.slot=1 AND json_extract(s.record,'$.stream')=? AND json_extract(t.value,'$.id')=?
       AND coalesce(json_extract(t.value,'$.attempt'),1)=?)))
    ON CONFLICT(task_id) DO UPDATE SET active=0,version=excluded.version,updated_at=excluded.updated_at
    WHERE native_route_authority.version=? AND native_route_authority.active=1 AND native_route_authority.owner_digest=?
     AND native_route_authority.task_attempt=? AND native_route_authority.epoch=? AND
     ${scopeOK} AND EXISTS(SELECT 1 FROM native_watch w JOIN report_member m ON m.grant_version=w.grant_version WHERE w.scope=? AND w.grant_version=?)`,
    d.task,d.attempt,d.gen,d.version,b.owner,d.id,d.at,d.task,b.owner,b.issued,b.expiry,b.stream,d.task,d.attempt,d.version,b.owner,d.attempt,d.gen,...rb(b),b.scope,d.version),
   prepare(db,`INSERT INTO native_route_audit(version,task_id,task_attempt,actor,epoch,route_hash,at,source,status)
    SELECT version,task_id,task_attempt,actor,epoch,route_hash,updated_at,'owner','revoked'
    FROM native_route_authority WHERE version=? AND active=0 AND owner_digest=? ON CONFLICT(version) DO NOTHING`,d.id,b.owner)
  ]
 }
 async function report(db,b,a,s){
  ensure(valid(a.version)&&valid(a.ticket)&&positive(a.seq)&&a.seq<=16&&positive(a.producerAt)&&valid(a.fact)&&kinds.includes(a.kind))
  const row=await select(db,b,'SELECT task,attempt,gen,slots FROM live WHERE v=?',a.version).first()
  ensure(row)
  const token=await hash(JSON.stringify(['kedu-member/v1',b.room,row.task,row.attempt,row.gen,a.seq,a.ticket]))
  ensure(equal(token,JSON.parse(row.slots)[a.seq-1]))
  const event=await hash(JSON.stringify([a.version,a.seq,a.kind,a.fact,a.producerAt]))
  const stmt=prepare(db,`WITH ${members}
   INSERT INTO native_reports(grant_version,seq,event_digest,kind,fact_hash,source_at,committed_at)
    SELECT v,?,?,?,?,?,unixepoch() FROM live WHERE v=? AND ${revOK} AND json_extract(slots,?)=?
     AND seq+1=? AND ? BETWEEN max(anchor-30,unixepoch()-90) AND unixepoch()+30 AND ?>=coalesce(source_at,0)
     AND coalesce(kind,'')<>'result' AND ((seq=0 AND ?='accepted') OR
      (seq>0 AND ?<>'accepted' AND CASE WHEN ?='confirmed_unchanged' THEN fact_hash=?
        WHEN ?='progress' THEN NOT EXISTS(SELECT 1 FROM native_reports p WHERE p.grant_version=live.v AND p.fact_hash=?)
        ELSE 1 END))`,...rb(b),a.seq,event,a.kind,a.fact,a.producerAt,a.version,s.revision,b.stream,'$['+(a.seq-1)+']',token,
     a.seq,a.producerAt,a.producerAt,a.kind,a.kind,a.kind,a.fact,a.kind,a.fact)
  return {stmt,event}
 }
 async function claim(db,b,a,s,key,seal){
  ensure(a.scope===b.scope&&a.epoch===b.epoch&&positive(a.rev)&&matches(a.nonce,/^[0-9a-f]{36}$/))
  const c=await getClock(db,b).first()
  ensure(c&&c.room_binding===b.room&&c.closed===0&&c.rev===a.rev&&c.ack_rev===c.rev&&c.due!==null)
  ensure(equal(a.nonce,await claimNonce(key,ticketOf(c))))
  if(seal)ensure(c.due===a.due)
  const id=crypto.randomUUID()
  const ops=[
   prepare(db,`WITH ${members} INSERT INTO room_claim_member(scope,room_epoch,rev,nonce,grant_version,seq,at_claim,claim_id)
    SELECT scope,room_epoch,rev,?,v,seq,unixepoch(),? FROM scheduled JOIN plan ON plan.d=scheduled.room_due
    WHERE rev=? AND ack_rev=rev AND room_due=? AND expiry=? AND cohort=plan.sig AND ${revOK}
     AND room_due<=unixepoch() AND unixepoch()<room_due+plan.late
    ${seal?'AND '+callbackGate+' AND NOT EXISTS(SELECT 1 FROM scheduled WHERE on_claim IS NOT 1)':''}
    ON CONFLICT(scope,room_epoch,rev,grant_version) DO NOTHING`,
    ...rb(b),a.nonce,id,a.rev,c.due,c.expiry,s.revision,b.stream,...(seal??[])),
   prepare(db,`UPDATE native_watch SET pending_seq=(SELECT q.seq FROM room_claim_member q WHERE q.claim_id=? AND q.grant_version=native_watch.grant_version),
    retry_at=unixepoch()+coalesce(short_period,period)
    WHERE scope=? AND grant_version IN(SELECT grant_version FROM room_claim_member WHERE claim_id=?)`,id,b.scope,id)
  ]
  return {id,ops}
 }
 function check(db,b,d,s,auto=false,seal){
  return [
   prepare(db,`WITH ${members} UPDATE room_claim_member AS q SET checked_at=unixepoch(),checked_revision=?
    WHERE q.scope=? AND q.room_epoch=? AND q.rev=? AND q.nonce=? AND q.checked_at IS NULL AND ${revOK}
    AND abs(unixepoch()-?)<=30 AND q.at_claim<=unixepoch() AND EXISTS(
      SELECT 1 FROM live WHERE live.v=q.grant_version AND live.seq=q.seq AND live.pending_seq=q.seq
      AND (live.cadence_floor IS NULL OR (live.task_phase IN ('starting','running','blocked') AND live.paused=0 AND live.kind<>'result'))
      AND (live.on_claim=1 OR ?=0) AND live.retry_at>unixepoch() AND unixepoch()<q.at_claim+min(90,live.span)) ${seal?'AND '+callbackGate:''}`,
    ...rb(b),s.revision,b.scope,b.epoch,d.rev,d.nonce,s.revision,b.stream,d.at,auto?1:0,...(seal??[])),
   prepare(db,`UPDATE native_watch SET checked_at=(SELECT max(q.checked_at) FROM room_claim_member q WHERE q.grant_version=native_watch.grant_version)
    WHERE scope=? AND EXISTS(SELECT 1 FROM room_claim_member q WHERE q.scope=? AND q.room_epoch=? AND q.rev=? AND q.nonce=?
      AND q.grant_version=native_watch.grant_version AND q.checked_at IS NOT NULL
      AND (native_watch.checked_at IS NULL OR native_watch.checked_at<q.checked_at))`,b.scope,b.scope,b.epoch,d.rev,d.nonce)
  ]
 }
 const statusSQL=`SELECT task,attempt,gen,v AS version,span AS periodSeconds,seq,via AS provenance,
     source_at AS producerAt,committed_at AS confirmedAt,checked_at AS checkedAt,kind,
     (SELECT max(committed_at) FROM native_reports WHERE grant_version=v AND kind='progress') AS progressAt,
     (SELECT at_due FROM due_items d WHERE d.v=live.v AND at_due<cap) AS due
    FROM live ORDER BY task`
 async function read(db,b){
  const result=await db.batch([getClock(db,b),select(db,b,statusSQL),select(db,b,'SELECT * FROM plan')])
  const c=result[0]?.results?.[0],all=result[1]?.results,p=result[2]?.results?.[0]
  ensure(p&&all&&(!c||c.room_binding===b.room))
  return {items:all.map(x=>({...x,provenance:x.provenance==='delegated'?'委派凭据，非平台身份认证':'根同源代证，非代理直写'})),
   clock:c?{rev:c.rev,due:c.due,ack:c.ack_rev,phase:c.due!==p.d||c.cohort!==p.sig?'requires_sync':c.rev!==c.ack_rev?(c.due===null?'stopping':'pending'):
     c.due===null?'cancelled':'acknowledged'}:null}
 }
 async function flush(env,b,transport,seal){
  try{
   const db=env.DB,c=await getClock(db,b).first()
   if(!c||c.room_binding!==b.room||c.rev<=c.ack_rev)return
   let late=90
   if(c.due!==null){
    await current(db,b)
    const p=await select(db,b,'SELECT * FROM plan').first()
    ensure(p?.d===c.due&&p.sig===c.cohort&&p.late>0)
    late=p.late;ensure(Date.now()<1000*Math.min(c.due+late,c.expiry))
   }
   const ticket=ticketOf(c),key=env.KEDU_LEASE_KEY,envelope=await signLease(key,ticket)
   if(seal&&c.due!==null)ensure(await prepare(db,'SELECT 1 ok WHERE '+callbackGate,...seal).first())
   const ack=await readAck(key,envelope,await (transport?transport(envelope):outbound(env,envelope)))
   ensure(ack.accepted&&(c.due===null?ack.phase==='cancelled':['armed','retry','sending','transport_accepted'].includes(ack.phase)))
   await prepare(db,`UPDATE room_clock SET ack_rev=rev WHERE scope=? AND epoch=? AND room_binding=? AND owner_digest=? AND rev=?
    AND due IS ? AND cohort IS ? AND expiry=? AND ack_rev<rev AND (due IS NULL OR (closed=0 AND unixepoch()<expiry AND unixepoch()<due+?)) ${seal?'AND (due IS NULL OR '+callbackGate+')':''}`,
    b.scope,b.epoch,b.room,b.owner,c.rev,c.due,c.cohort,c.expiry,late,...(seal??[])).run()
  }catch{} // No ACK, no confirmed delivery. Same version remains pending and explicitly repairable.
 }
 async function receipt(db,b,a){
  ensure(valid(a.version)&&valid(a.ticket)&&positive(a.seq)&&a.seq<=16)
  const row=await prepare(db,`SELECT a.task_id AS task,a.task_attempt AS attempt,a.epoch AS gen,m.slots,
    r.seq,r.event_digest AS digest,r.committed_at AS confirmedAt FROM room_clock c
    JOIN native_watch w ON w.scope=c.scope JOIN report_member m ON m.grant_version=w.grant_version
    JOIN native_route_audit a ON a.version=m.grant_version
    JOIN native_reports r ON r.grant_version=m.grant_version
    WHERE ${roomMatch} AND r.grant_version=? AND r.seq=? AND unixepoch()<w.expiry`,...rb(b),a.version,a.seq).first()
  ensure(row&&equal(JSON.parse(row.slots)[a.seq-1],await hash(JSON.stringify(['kedu-member/v1',b.room,row.task,row.attempt,row.gen,a.seq,a.ticket]))))
  return {seq:row.seq,digest:row.digest,confirmedAt:row.confirmedAt}
 }
 const deliveryActive=async(db,b)=>{
  const row=await prepare(db,'SELECT expiry,closed FROM native_shift_binding WHERE binding=?',b.room).first()
  return row&&row.closed===0&&row.expiry>Math.floor(Date.now()/1000)
 }
  // An opt-in for the *same* snapshot-on-claim authority, never an automatic
 // grant, signer recovery, subscription renewal, sync, UI or credential API.
 const callbackTools=[
  tool('kedu_alarm_pin','仅原所有者在已核查的第一次通知后，确认同一短班的回调范围。',signed),
  tool('kedu_alarm_match','仅比对本次通知与原授权、到期成员摘要，不领取。',{...stamp,marker:ticketSchema,due:{type:'integer',minimum:1}},true),
  tool('kedu_alarm_collect','仅按原所有者已签的同班通知核查到期快照，不改变进展。',{...stamp,marker:ticketSchema,due:{type:'integer',minimum:1}})
 ]
 const callbackLive=`x.binding=z.binding AND x.sub_digest=z.sub_digest AND x.closed=0 AND x.expiry>unixepoch()
   AND z.binding=? AND z.owner_digest=? AND z.tag=? AND z.scope=? AND z.epoch=? AND z.expiry=? 
   AND z.issued<=unixepoch() AND z.expiry>unixepoch() AND z.sealed_at IS NULL AND z.native_at IS NULL
   AND z.engine_at IS NULL AND z.relay_at IS NULL`
 const liveKeys=(env,b)=>[b.room,b.owner,env.KEDU_MAIL_TAG,b.scope,b.epoch,b.expiry]
 const callbackGate=`EXISTS(SELECT 1 FROM native_callback_mark m JOIN native_stop_ledger z
    ON z.binding=m.binding AND z.sub_digest=m.sub_digest AND z.identity_hash=m.identity_hash
    JOIN native_shift_binding x ON x.binding=m.binding
    WHERE ${callbackLive} AND m.marker=? AND m.rev<? AND m.confirmed<=unixepoch())`
 async function callback(env,name,a,transport){
  const b=await settings(env),db=env.DB
  ensure(b.shift&&valid(env.KEDU_MAIL_TAG)&&env.KEDU_COLD_CALLBACK==='warm-only-v1'&&env.KEDU_STOP_HISTORY==='enabled'
   &&env.KEDU_ROOM_EVENTS==='enabled'&&env.KEDU_SOURCE_INTAKE==='native-only-v1'&&env.KEDU_NATIVE_ACTOR==='signed-slot-v1'
   &&Date.now()<b.expiry*1000&&b.issued*1000<=Date.now())
  const keys=liveKeys(env,b)
  if(name==='kedu_alarm_pin'){
   const d=await command(b,a,'pin')
   const sql=`INSERT INTO native_callback_mark(binding,marker,identity_hash,sub_digest,rev,proof_hash,confirmed)
    SELECT z.binding,?,z.identity_hash,z.sub_digest,?,?,unixepoch() FROM native_stop_ledger z
    JOIN native_shift_binding x ON x.binding=z.binding
    WHERE ${callbackLive} AND z.identity_hash=? AND abs(unixepoch()-?)<=30
    AND EXISTS(SELECT 1 FROM room_clock c WHERE ${roomMatch} AND c.rev>? AND c.rev=c.ack_rev)
    AND EXISTS(SELECT 1 FROM room_claim_member q WHERE q.scope=z.scope AND q.room_epoch=z.epoch AND q.rev=?)
    AND NOT EXISTS(SELECT 1 FROM room_claim_member q LEFT JOIN native_watch w ON w.grant_version=q.grant_version
      WHERE q.scope=z.scope AND q.room_epoch=z.epoch AND (q.rev<? OR (q.rev=? AND
       (q.nonce<>? OR w.scope IS NOT z.scope OR w.on_claim IS NOT 1 OR q.checked_revision IS NULL
       OR q.checked_at IS NULL OR q.checked_at>unixepoch() OR q.checked_at<=unixepoch()-30))))
    ON CONFLICT(binding) DO NOTHING`
   const write=prepare(db,sql,d.marker,d.rev,d.id,...keys,d.identity,d.at,...rb(b),d.rev,d.rev,d.rev,d.rev,d.nonce)
   const outcome=await db.batch([write,prepare(db,'SELECT confirmed FROM native_callback_mark WHERE binding=? AND proof_hash=? AND marker=? AND rev=? AND '+callbackGate,b.room,d.id,d.marker,d.rev,...keys,d.marker,d.rev+1)])
   ensure(outcome[1]?.results?.[0]?.confirmed)
   return {pinned:true,marker:d.marker,rev:d.rev}
  }
  ensure(a.scope===b.scope&&a.epoch===b.epoch&&positive(a.rev)&&valid(a.marker)&&positive(a.due)&&matches(a.nonce,/^[0-9a-f]{36}$/))
  const args=[...keys,a.marker,a.rev]
  if(name==='kedu_alarm_collect')return run(env,'kedu_room_claim',a,transport,args)
  ensure(name==='kedu_alarm_match')
  const c=await getClock(db,b).first()
  ensure(c?.room_binding===b.room&&c.rev===a.rev&&c.ack_rev===a.rev&&c.due===a.due&&equal(a.nonce,await claimNonce(env.KEDU_LEASE_KEY,ticketOf(c))))
  const s=await current(db,b)
  const q=await prepare(db,`WITH ${members} SELECT task,attempt,gen,v,plan.late
    FROM scheduled JOIN plan ON plan.d=scheduled.room_due
    WHERE rev=? AND ack_rev=rev AND room_due=? AND expiry=? AND cohort=plan.sig AND ${revOK}
    AND room_due<=unixepoch() AND unixepoch()<room_due+plan.late AND ${callbackGate}
    AND NOT EXISTS(SELECT 1 FROM scheduled WHERE on_claim<>1) ORDER BY task`,
     ...rb(b),a.rev,c.due,c.expiry,s.revision,b.stream,...args).all()
  const rows=q.results
  ensure(rows?.length&&rows.length<=cap)
  const list=rows.map(r=>[r.task,r.attempt,r.gen,r.v])
  return {rev:a.rev,due:c.due,late:rows[0].late,marker:a.marker,cohort:await hash(JSON.stringify(list))}
 }

 async function run(env,name,a,transport,seal){
  const db=env.DB,b=await settings(env),op=name.slice('kedu_room_'.length)
  if(op==='receipt')return receipt(db,b,a)
  const d=['report','claim'].includes(op)?a:await command(b,a,op)
  if(b.shift&&['claim','check'].includes(op))ensure(await deliveryActive(db,b))
  const s=op==='revoke'?null:await current(db,b)
  if(op==='status')return read(db,b)
  const claimed=()=>prepare(db,'SELECT at_claim FROM room_claim_member WHERE scope=? AND room_epoch=? AND rev=? AND nonce=? LIMIT 1',b.scope,b.epoch,d.rev,d.nonce).first()
  let ops=[],verify,grd,args=[],wakeupId,event
  if(op==='grant'||op==='revoke'){
   const issuing=op==='grant'
   if(issuing&&b.shift){
    ensure(await deliveryActive(db,b))
    if(env.KEDU_STOP_HISTORY==='enabled')ensure(await prepare(db,'SELECT 1 ok FROM native_stop_ledger WHERE binding=? AND owner_digest=? AND scope=? AND epoch=? AND sealed_at IS NULL AND engine_at IS NULL AND relay_at IS NULL AND native_at IS NULL',b.room,b.owner,b.scope,b.epoch).first())
   }
   ops=issuing?grant(db,b,d,s,env.KEDU_STOP_HISTORY==='enabled',b.shift&&env.KEDU_SOURCE_INTAKE==='native-only-v1'):revoke(db,b,d)
   if(issuing&&d.end){
    ensure(permits(env,b))
    // The original owner signs this specific permission, including the original
    // room, task, attempt, generation and actor slots. Never infer it later.
    const point=await hash(JSON.stringify(['kedu/owner-end/v1',b.room,d.id]))
    ops.push(prepare(db,`INSERT INTO native_member_release(grant_version,point)
      SELECT g.version,? FROM native_route_authority g JOIN native_watch w ON w.grant_version=g.version
      WHERE g.active=1 AND g.owner_digest=? AND g.version=? AND g.route_hash=g.version AND
        g.task_id=? AND g.epoch=? AND g.task_attempt=? AND w.scope=? AND w.on_claim=1 AND w.cadence_floor>=60
      ON CONFLICT(grant_version) DO NOTHING`,point,b.owner,d.id,d.task,d.gen,d.attempt,b.scope))
   }
   grd='EXISTS(SELECT 1 FROM native_route_authority WHERE owner_digest=? AND task_id=? AND task_attempt=? AND epoch=? AND route_hash=? AND active=?)'
   args=[b.owner,d.task,d.attempt,d.gen,issuing?d.id:d.version,issuing?1:0]
   verify=prepare(db,'SELECT 1 AS ok WHERE '+grd,...args)
  }else if(op==='report'){
   const value=await report(db,b,d,s)
   ops=[value.stmt];event=value.event
   grd=`EXISTS(SELECT 1 FROM native_reports r JOIN native_route_authority h ON h.version=r.grant_version
    JOIN native_watch w ON w.grant_version=h.version WHERE h.active=1 AND w.scope=? AND h.version=?
    AND r.seq=? AND r.event_digest=? AND unixepoch()<w.expiry AND ${revOK})`
   args=[b.scope,d.version,d.seq,event,s.revision,b.stream]
   verify=prepare(db,'SELECT committed_at FROM native_reports WHERE grant_version=? AND seq=? AND '+grd,d.version,d.seq,...args)
  }else if(op==='claim'){
   ensure(d.scope===b.scope&&d.epoch===b.epoch&&positive(d.rev)&&matches(d.nonce,/^[0-9a-f]{36}$/))
   let q
   try{q=await claim(db,b,d,s,env.KEDU_LEASE_KEY,seal)}catch(e){
    if(await claimed())return {execute:false,duplicate:true}
    throw e
   }
   ops=q.ops;wakeupId=q.id
   grd='EXISTS(SELECT 1 FROM room_claim_member WHERE scope=? AND room_epoch=? AND rev=? AND nonce=? AND claim_id=?)'
   args=[b.scope,b.epoch,d.rev,d.nonce,q.id]
   verify=prepare(db,`SELECT a.task_id AS task,a.task_attempt AS attempt,a.epoch AS gen,a.version AS version,q.at_claim AS claimedAt FROM room_claim_member q
    JOIN native_route_audit a ON a.version=q.grant_version WHERE q.claim_id=? ORDER BY task`,wakeupId)
  }else if(op==='check'){
   ops=check(db,b,d,s)
   verify=prepare(db,`SELECT a.task_id AS task,q.checked_at AS checkedAt,q.checked_revision AS revision
    FROM room_claim_member q JOIN native_route_authority a ON a.version=q.grant_version AND a.active=1
    WHERE q.scope=? AND q.room_epoch=? AND q.rev=? AND q.nonce=? AND q.checked_at IS NOT NULL ORDER BY task`,b.scope,b.epoch,d.rev,d.nonce)
  }else ensure(op==='sync')
  if(op!=='check')ops.push(plan(db,b,grd,args))
  if(verify)ops.push(verify)
  const batch=await db.batch(ops)
  ensure(batch.length===ops.length&&batch.every(r=>r.success!==false))
  const rows=verify?batch.at(-1)?.results:null
  if(op==='claim'&&!rows?.length&&await claimed())return {execute:false,duplicate:true}
  if(verify)ensure(rows?.length)
  // This is NOT a synthetic check. The owner signed snapshotOnClaim for each exact member.
  // The current authenticated, paired claim is committed first. Then reopen and validate
  // the real snapshot, including a new revision/attempt CAS inside the check transaction.
  let autoCheck
  if(op==='claim'&&b.shift){
   try{
    const actual=await current(db,b)
    const cmd={rev:d.rev,nonce:d.nonce,at:Math.floor(Date.now()/1000)}
    const ops=check(db,b,cmd,actual,true,seal)
    ops.push(prepare(db,`SELECT a.task_id AS task,q.checked_at AS checkedAt,q.checked_revision AS revision
      FROM room_claim_member q JOIN native_route_authority a ON a.version=q.grant_version AND a.active=1
      JOIN native_watch w ON w.grant_version=q.grant_version AND w.on_claim=1
      WHERE q.scope=? AND q.room_epoch=? AND q.rev=? AND q.nonce=? AND q.claim_id=? AND q.checked_at IS NOT NULL ORDER BY task`,
      b.scope,b.epoch,d.rev,d.nonce,wakeupId))
    const verified=await db.batch(ops)
    ensure(verified.length===3&&verified.every(x=>x.success!==false))
    autoCheck=verified[2].results
   }catch{autoCheck=[]}
  }
  if(op!=='check')await flush(env,b,transport,seal)
  if(op==='report')return {seq:a.seq,digest:event,confirmedAt:rows[0].committed_at}
  if(op==='claim')return {execute:true,batch:rows,...(b.shift?{verified:autoCheck}:{})}
  if(op==='check')return {verified:rows}
  const result=await read(db,b)
  if(op==='revoke'&&b.shift&&env.KEDU_SOURCE_INTAKE==='native-only-v1'){
   // Only this exact P-256 signed revocation can attest to its last preference.
   try{
    const x=await prepare(db,`SELECT w.preference_rev edit,w.paused,coalesce(w.short_period,w.period) period FROM native_watch w JOIN native_route_authority g ON g.route_hash=w.grant_version WHERE w.scope=? AND w.grant_version=? AND w.on_claim=1 AND g.task_id=? AND g.task_attempt=? AND g.epoch=? AND g.owner_digest=? AND g.version=? AND g.active=0`, b.scope,d.version,d.task,d.attempt,d.gen,b.owner,d.id).first()
    if(x)result.finalPreference={version:d.version,edit:x.edit,held:x.paused===1,period:x.period}
   }catch{}
  }
  return result
 }
 async function milestone(env,stmt,record,transport,ctx){
  let b
  try{b=await settings(env)}catch{return stmt.run()}
  try{
   const [out,tick]=await env.DB.batch([stmt,plan(env.DB,b,revOK,[record.revision,record.stream])])
   if(tick?.meta?.changes===1&&typeof ctx?.waitUntil==='function'){
    try{ctx.waitUntil(flush(env,b,transport))}catch{}
   }
   return out
  }catch{
   const r=await env.DB.prepare('SELECT revision,record FROM snapshot WHERE slot=1').first()
   if(r?.revision===record.revision&&r.record===JSON.stringify(record))return {meta:{changes:1}}
   return stmt.run()
  }
 }
 // A daily grant is explicitly signed with floor = owner-approved fastest interval.
 // It cannot publish an alarm on enrollment alone. Private owner reads contain no credentials or raw reports.
 // No release proof is inherited from an old grant, a lease, a pause, another role
 // or the existence of a D1 row. A signed and explicitly opted-in assignment must exist.
 const releasedFeature=env=>env.KEDU_OWNER_RELEASE==='specific-v1'&&env.KEDU_STOP_HISTORY==='enabled'
 const permits=(env,b)=>releasedFeature(env)&&b.shift&&env.KEDU_REPORTS==='enabled'&&
  env.KEDU_SOURCE_INTAKE==='native-only-v1'&&env.KEDU_NATIVE_ACTOR==='signed-slot-v1'&&
  env.KEDU_ROOM_EVENTS==='enabled'&&Date.now()>=b.issued*1000&&Date.now()<b.expiry*1000
 function releaseFields(env){
   if(!releasedFeature(env))return ''
   return `,rr.point AS signal,rr.receipt AS ended,rr.ended_at AS endedAt,coalesce(r.seq,0) AS lastSeq,
     (rr.receipt=g.version AND g.active=0 AND g.route_hash=q.version AND EXISTS(
        SELECT 1 FROM native_route_audit ar WHERE ar.version=g.version AND ar.route_hash=q.version
          AND ar.task_id=g.task_id AND ar.task_attempt=g.task_attempt AND ar.actor=g.actor
          AND ar.epoch=g.epoch AND ar.status='revoked' AND ar.source='owner'
     )) AS endProven`
 }
 // Input is one precise task, revision, registration and last-seen report.
 // This accessor has no signing method. The caller is the original owner web session.
 async function release(env,a,transport){
  ensure(exact(a,'intent stream id attempt generation edit seen point')&&a.intent==='end-role'&&a.stream==='counter-feed'&&
   matches(a.id,/^dot-act-[a-p]{22}$/)&&a.attempt===1&&positive(a.generation)&&valid(a.point)&&
   Number.isSafeInteger(a.edit)&&a.edit>=0&&a.edit<2147483646&&Number.isSafeInteger(a.seen)&&a.seen>=0&&a.seen<=16)
  const b=await settings(env),db=env.DB
  ensure(permits(env,b)&&b.stream===a.stream)
  const s=await current(db,b)
  ensure(s.tasks.some(t=>t.id===a.id&&t.attempt===a.attempt))
  const receipt=await hash(JSON.stringify(['kedu/role-end/v1',b.room,a.point,a.edit,a.seen,crypto.randomUUID()]))
  const mark=prepare(db,`WITH ${members}
    UPDATE native_member_release SET receipt=?,ended_at=unixepoch(),seen=?,edit=?
    WHERE point=? AND receipt IS NULL AND ${revOK}
     AND grant_version IN (SELECT l.v FROM live l JOIN native_watch ww ON ww.grant_version=l.v
      JOIN native_stop_ledger z ON z.scope=ww.scope AND z.owner_digest=? AND z.binding=? AND z.epoch=?
      WHERE l.task=? AND l.attempt=? AND l.gen=? AND l.v=ww.grant_version AND l.via='delegated'
      AND l.seq=? AND ww.preference_rev=? AND l.on_claim=1 AND l.cadence_floor>=60
      AND z.sealed_at IS NULL AND z.native_at IS NULL AND z.engine_at IS NULL AND z.relay_at IS NULL
      AND unixepoch()>=z.linked_at AND unixepoch()<min(z.expiry,l.cap) AND coalesce(l.kind,'')<>'result')`,
   ...rb(b),receipt,a.seen,a.edit,a.point,s.revision,b.stream,b.owner,b.room,b.epoch,a.id,a.attempt,a.generation,a.seen,a.edit)
  const replan=plan(db,b,'EXISTS(SELECT 1 FROM native_member_release WHERE receipt=?)',[receipt])
  const check=prepare(db,`SELECT e.receipt,e.ended_at AS at FROM native_member_release e
    JOIN native_route_authority g ON g.route_hash=e.grant_version AND g.version=e.receipt AND g.active=0
    JOIN native_route_audit ar ON ar.version=g.version AND ar.route_hash=g.route_hash AND ar.status='revoked' AND ar.source='owner'
    JOIN native_watch w ON w.grant_version=g.route_hash
    JOIN room_clock c ON c.scope=w.scope AND c.owner_digest=g.owner_digest
    WHERE ${roomMatch} AND g.task_id=? AND g.task_attempt=? AND g.epoch=?
     AND e.point=? AND e.edit=? AND e.seen=?`,...rb(b),a.id,a.attempt,a.generation,a.point,a.edit,a.seen)
  const [fenced,changed,confirmed]=await db.batch([mark,replan,check])
  const row=confirmed.results?.[0]
  ensure(confirmed.results?.length===1&&valid(row?.receipt)&&positive(row?.at))
  const fresh=row.receipt===receipt
  ensure(fresh===(fenced?.meta?.changes>0)&&(!changed?.meta?.changes||fresh))
  if(fresh&&changed?.meta?.changes)try{await flush(env,b,transport)}catch{/* Do not conflate a lease failure with authority. */}
  // Never infer an end to the underlying job or room from this local fence.
  const result=await dailyRead(env)
  const seen=result?.records?.find(x=>x.id===a.id&&x.attempt===a.attempt&&x.generation===a.generation)
  ensure(seen?.roleEnd?.at===row.at&&seen.roleEnd.ref===row.receipt.slice(0,12)&&seen.state==='revoked')
  return result
 }

 async function dailyRead(env){
  if(env.KEDU_REPORTS!=='enabled'||env.KEDU_ROOM_FANOUT!=='enabled')return null
  // An explicitly idle room has source history, but no daily binding to parse.
  if(env.KEDU_ROOM_BINDING===''&&env.KEDU_REPORT_GRANT===''&&env.KEDU_ROOM_EVENTS==='off'&&env.KEDU_LEASE_OUTBOUND==='off')return null
  try{
   const b=await settings(env),db=env.DB
   if(b.stream==='private-fixture')return null
   const q=prepare(db,`SELECT q.task_id AS id,q.task_attempt AS attempt,q.epoch AS generation,
     g.active AS active,g.version=q.version AS currentVersion,w.cadence_floor AS floor,
     coalesce(w.short_period,w.period) AS period,w.paused,w.preference_rev AS edit,
     min(w.expiry,c.expiry) AS expiry,w.checked_at AS checkedAt,p.authority AS via,
     r.kind,r.source_at AS producerAt,r.committed_at AS reportedAt,
     (SELECT max(committed_at) FROM native_reports x WHERE x.grant_version=q.version AND kind='progress') AS progressAt,
     (SELECT checked_revision FROM room_claim_member k WHERE k.grant_version=q.version AND k.checked_at IS NOT NULL
        ORDER BY k.checked_at DESC,k.rev DESC LIMIT 1) AS checkedRevision,
     (SELECT max(at_claim) FROM room_claim_member k WHERE k.grant_version=q.version AND k.checked_at IS NULL) AS unanswered,
     unixepoch() AS currentSecond ${releaseFields(env)}
    FROM room_clock c JOIN native_watch w ON w.scope=c.scope
    JOIN native_route_audit q ON q.version=w.grant_version AND q.status IN ('activated','rotated')
    JOIN native_route_authority g ON g.task_id=q.task_id AND g.owner_digest=c.owner_digest AND g.task_attempt=q.task_attempt AND q.epoch=g.epoch
    JOIN report_provenance p ON p.grant_version=q.version AND p.stream=?
    ${releasedFeature(env)?'LEFT JOIN native_member_release rr ON rr.grant_version=q.version':''}
    LEFT JOIN native_reports r ON r.grant_version=q.version AND r.seq=(SELECT max(seq) FROM native_reports tt WHERE tt.grant_version=q.version)
    WHERE ${roomMatch} AND w.cadence_floor IS NOT NULL ORDER BY q.task_id LIMIT 17`,b.stream,...rb(b))
   const [rs,rq,rc,ri,rp]=await db.batch([
    db.prepare('SELECT revision,record FROM snapshot WHERE slot=1'),q,getClock(db,b),select(db,b,statusSQL),select(db,b,'SELECT * FROM plan')])
   const row=rs.results[0],rows=rq.results,clock=rc.results[0],items=ri.results,p=rp.results[0]
   if(!row||!clock||!rows.length)return null
   const s=snapshot(JSON.parse(row.record))
   ensure(s.revision===row.revision&&s.stream===b.stream&&clock.room_binding===b.room&&rows.length<=16&&p)
   const phase=clock.due!==p.d||clock.cohort!==p.sig?'requires_sync':clock.rev!==clock.ack_rev?
     (clock.due===null?'stopping':'pending'):clock.due===null?(clock.rev>0?'cancelled':'idle'):'acknowledged'
   const linked=!b.shift||await deliveryActive(db,b)
   const records=[]
   for(const x of rows){
    const t=s.tasks.find(y=>y.id===x.id&&y.attempt===x.attempt)
    if(!t)continue
    const entry=items.find(y=>y.task===x.id&&y.attempt===x.attempt&&y.gen===x.generation)
    const state=!x.active||!x.currentVersion?'revoked':x.currentSecond>=x.expiry?'expired':
     !linked?'unconfirmed':!entry?'ended':x.kind==='result'?'result':!['starting','running','blocked'].includes(t.phase)?'ended':x.paused?'paused':
      !x.kind?'awaiting':entry.due==null?'window_end':phase!=='acknowledged'?'unconfirmed':
       (x.unanswered??0)>(x.checkedAt??0)&&(x.unanswered??0)>=(x.reportedAt??0)?'checking':'scheduled'
    const {id,attempt,generation,floor,period,edit,expiry,checkedAt,checkedRevision,via,kind,producerAt,reportedAt,progressAt}=x
    const edge=!valid(x.signal)?{}:
      x.endProven===1&&state==='revoked'&&valid(x.ended)&&positive(x.endedAt)?{roleEnd:{at:x.endedAt,ref:x.ended.slice(0,12)}}:
      permits(env,b)&&entry&&x.active===1&&x.currentVersion===1&&via==='delegated'&&x.kind!=='result'&&x.ended===null&&x.currentSecond<expiry&&linked?
       {endRole:{point:x.signal,seen:x.lastSeq}}:{}
    records.push({...edge,id,attempt,generation,floor,period,edit,expiry,checkedAt,checkedRevision,via,kind,producerAt,reportedAt,progressAt,
      state,due:entry?.due??null,roomPhase:phase,roomRevision:clock.rev,ackRevision:clock.ack_rev,
      proof:!reportedAt?'awaiting':kind==='result'?'submitted':kind==='blocked'?'blocked':
       ((checkedAt??0)>=reportedAt||x.currentSecond>=reportedAt+period)?'unverified':'reported'})
   }
   return {stream:s.stream,revision:s.revision,records}
  }catch{return {unavailable:true}}
 }

 // A retired preference is neither a new task nor a receipt. It writes only
 // the last owner's inactive preference, never the immutable report/ledger.
 async function retiredPreference(env,a){
  ensure(env.KEDU_STOP_HISTORY==='enabled'&&valid(env.OWNER_SHA256)&&
    exact(a,'id stream attempt generation edit intent')&&matches(a.id,/^dot-act-[a-p]{22}$/)&&
    a.stream==='counter-feed'&&positive(a.attempt)&&positive(a.generation)&&
    Number.isSafeInteger(a.edit)&&a.edit>=0&&a.edit<2147483647&&['hold','allow'].includes(a.intent))
  const db=env.DB,off=a.intent==='hold'?1:0,token=crypto.randomUUID()
  const source=await current(db,{stream:a.stream})
  ensure(source.tasks.some(t=>t.id===a.id&&t.attempt===a.attempt&&['running','starting','blocked'].includes(t.phase)))
  const retired=`SELECT g.route_hash FROM native_route_authority g
   JOIN native_route_audit r ON r.task_id=g.task_id AND r.epoch=g.epoch AND r.task_attempt=g.task_attempt
    AND r.version=g.route_hash AND r.route_hash=g.route_hash AND r.status IN ('activated','rotated')
   JOIN native_watch p ON p.grant_version=g.route_hash
   JOIN room_clock c ON c.scope=p.scope AND c.owner_digest=g.owner_digest
   JOIN native_stop_ledger z ON z.binding=c.room_binding AND z.scope=c.scope AND z.epoch=c.epoch AND z.owner_digest=g.owner_digest
   JOIN report_provenance i ON i.grant_version=g.route_hash AND i.stream='counter-feed' AND i.authority='delegated'
   WHERE g.owner_digest=? AND g.task_id=? AND g.task_attempt=? AND g.epoch=? AND g.active=0
    AND p.cadence_floor>=60 AND p.on_claim=1 AND ${revOK}`
  const params=[env.OWNER_SHA256,a.id,a.attempt,a.generation,source.revision,a.stream]
  const update=prepare(db,`UPDATE native_watch SET paused=?,preference_rev=preference_rev+1,edit_tag=?,changed_at=unixepoch()
      WHERE grant_version IN (${retired}) AND preference_rev=? AND paused<>?`,off,token,...params,a.edit,off)
  const read=prepare(db,`SELECT preference_rev,paused FROM native_watch
      WHERE grant_version IN (${retired}) AND edit_tag=?`,...params,token)
  const [write,verification]=await db.batch([update,read])
  ensure(write?.meta?.changes===1&&verification?.results?.length===1)
  const r=verification.results[0]
  ensure(r.preference_rev===a.edit+1&&r.paused===off)
  return {id:a.id,attempt:a.attempt,generation:a.generation,edit:r.preference_rev,held:off===1,started:false}
 }

 async function dailyEdit(env,a,transport){
  if(a?.intent==='end-role')return release(env,a,transport)
  if(a&&Object.hasOwn(a,"intent"))return retiredPreference(env,a)
  ensure(env.KEDU_REPORTS==='enabled'&&env.KEDU_ROOM_FANOUT==='enabled'&&env.KEDU_ROOM_EVENTS==='enabled')
  const b=await settings(env),db=env.DB
  ensure(b.stream!=='private-fixture'&&exact(a,'id stream attempt generation edit period')&&validTask(a.id)&&a.stream===b.stream&&
   positive(a.attempt)&&positive(a.generation)&&Number.isSafeInteger(a.edit)&&a.edit>=0&&
   (a.period===0||positive(a.period)&&a.period>=60&&a.period<=600))
  const s=await current(db,b)
  ensure(s.tasks.some(t=>t.id===a.id&&t.attempt===a.attempt&&['starting','running','blocked'].includes(t.phase)))
  const tag=crypto.randomUUID(),pause=a.period===0?1:0
  // Recheck effective clock, owner, source revision, generation and expected control revision atomically.
  const save=prepare(db,`WITH ${members} UPDATE native_watch SET
    period=CASE WHEN ?=1 THEN period ELSE ? END,short_period=CASE WHEN ?=1 THEN short_period ELSE ? END,
    paused=?,preference_rev=preference_rev+1,edit_tag=?,changed_at=unixepoch(),pending_seq=NULL,retry_at=NULL
    WHERE scope=? AND preference_rev=? AND cadence_floor IS NOT NULL AND ${revOK}
    AND (paused<>? OR (?=0 AND coalesce(short_period,period)<>?))
    AND (?=1 OR (? >= cadence_floor AND unixepoch()+?<expiry AND preference_rev<24))
    AND grant_version IN(SELECT v FROM live WHERE task=? AND attempt=? AND gen=? AND coalesce(kind,'')<>'result')`,
    ...rb(b),pause,Math.max(300,a.period),pause,a.period<300?a.period:null,pause,tag,b.scope,a.edit,s.revision,b.stream,
    pause,pause,a.period,pause,a.period,a.period,a.id,a.attempt,a.generation)
  const changed=plan(db,b,'EXISTS(SELECT 1 FROM native_watch WHERE scope=? AND edit_tag=?)',[b.scope,tag])
  const [write]=await db.batch([save,changed])
  ensure(write?.meta?.changes===1)
  await flush(env,b,transport)
  const confirmed=await dailyRead(env)
  const target=confirmed?.records?.find(x=>x.id===a.id&&x.attempt===a.attempt&&x.generation===a.generation)
  ensure(target&&target.edit===a.edit+1&&(pause?target.state==='paused':target.period===a.period))
  return confirmed
 }
 // Actor capture is a strictly additional path on the original HMAC-protected
 // checkpoint route. Authority requires BOTH a P-256 owner-signed route with
 // a slot in the actor-only domain AND a live possession signature from that actor.
 // No ordinary ticket, lease key or access token is sufficient.
 async function actorPacket(env,a,readOnly,transport,native=false){
  // Separate P-256 owner grant domain. A service-bound role is NEVER implicitly an MCP role.
  if(native)ensure(env.KEDU_NATIVE_ACTOR==='signed-slot-v1')
  ensure(env.KEDU_SOURCE_INTAKE==='actor-v1'||(native===true&&env.KEDU_SOURCE_INTAKE==='native-only-v1'))
  ensure(env.KEDU_STOP_HISTORY==='enabled'&&
   env.KEDU_REPORTS==='enabled'&&env.KEDU_ROOM_EVENTS==='enabled'&&Date.now()<1801180800000)
  const b=await settings(env),db=env.DB
  ensure(b.shift&&b.issued*1000<=Date.now()&&Date.now()<b.expiry*1000)
  const message=actorMessage(a)
  const key=await crypto.subtle.importKey('raw',fromHex(a.publicKey),'Ed25519',false,['verify'])
  ensure(await crypto.subtle.verify('Ed25519',key,fromHex(a.signature),new TextEncoder().encode(message)))
  const event=await hash(message),sourceAt=Math.floor(a.at/1000)
  const available=`EXISTS(SELECT 1 FROM native_stop_ledger z WHERE z.scope=? AND z.binding=? AND z.owner_digest=?
    AND z.epoch=? AND z.native_at IS NULL AND z.engine_at IS NULL AND z.relay_at IS NULL AND z.sealed_at IS NULL)`
  // The private capsule cannot outlive its 40 s operator deadline, even if
  // a write was in transit across the boundary. D1 here uses whole seconds:
  // the final fractional second is intentionally not granted. A prior receipt
  // remains independently readable under the unchanged owner and live-slot guards.
  const capsule=!readOnly&&native===true&&env.KEDU_SOURCE_INTAKE==='native-only-v1'
  if(capsule)ensure(Date.now()>=a.at-1000&&Date.now()<a.at+40000)
  const gate=[b.scope,b.room,b.owner,b.epoch,...(capsule?[sourceAt+40]:[])]
  const gateLive="via='delegated' AND on_claim=1 AND cadence_floor IS NOT NULL AND v=? AND "+available+
   (capsule?' AND unixepoch()<?':'')
  const route=await select(db,b,'SELECT task,attempt,gen,slots FROM live WHERE '+gateLive,a.version,...gate).first()
  ensure(route)
  const slot=await hash(actorSlot(b.room,route.task,route.attempt,route.gen,a.seq,a.publicKey,a.role,native))
  const pointer='$['+(a.seq-1)+']'
  ensure(equal(slot,JSON.parse(route.slots)[a.seq-1]))
  const read=async()=>select(db,b,`SELECT n.seq seq,n.event_digest digest,n.committed_at confirmedAt
    FROM live JOIN native_reports n ON n.grant_version=live.v
    WHERE ${gateLive} AND n.seq=? AND n.event_digest=? AND json_extract(slots,?)=?`,a.version,...gate,a.seq,event,pointer,slot).first()
  let receipt=await read()
  if(readOnly||receipt){ensure(receipt);return receipt}
  // Only the owner-authenticated native-only signed path can record the recovery
  // domain. A pre-existing row or a service grant cannot acquire this bit on read.
  const marked=capsule&&env.KEDU_RECEIPT_MATCH==='pinned-v1'
  let extra='',field='',value='',writeArgs=[],writeIds=[]
  if(marked){
    const z=await prepare(db,'SELECT identity_hash FROM native_stop_ledger WHERE owner_digest=? AND scope=? AND epoch=? AND binding=? AND sealed_at IS NULL',b.owner,b.scope,b.epoch,b.room).first()
    ensure(valid(z?.identity_hash))
    const anchor=await hash(JSON.stringify(['kedu/scope-receipt/v1',b.host,b.owner,z.identity_hash,b.room,b.scope,b.epoch,route.task,route.attempt,route.gen,a.version]))
    const commitment=await hash(JSON.stringify(['kedu/slot-receipt/v1',anchor,slot,a.seq,event]))
    field=',capsule_mark'; value=',?';writeArgs=[commitment];writeIds=[b.room,z.identity_hash]
    extra=" AND EXISTS(SELECT 1 FROM native_stop_ledger z WHERE z.binding=? AND z.identity_hash=?)"
  }

  const id=await actorEventId(a.version,a.seq,hash)
  for(let i=0;i<3;i++){
   const s=await current(db,b)
   const t=s.tasks.find(j=>j.id===route.task&&j.attempt===route.attempt)
   ensure(t&&t.id.startsWith('dot-')&&['requested','starting','running','blocked'].includes(t.phase))
   const raw={task:t.id.slice(4),title:t.title,id,attempt:t.attempt,stage:a.stage,role:a.role,
     phase:a.kind==='result'?'review':a.kind==='blocked'?'blocked':'running',at:new Date(a.at).toISOString(),...(a.reason?{reason:a.reason}:{})}
   const merged=pulseMerge(s,raw,pulseInput(raw),await pulseFingerprint(message,id),Date.now(),false,false,true)
   if(merged.duplicate){receipt=await read();ensure(receipt);return receipt}
   const r=merged.record
   const fact=`EXISTS(SELECT 1 FROM native_reports n WHERE n.grant_version=? AND n.seq=? AND n.event_digest=?)`
   const args=[a.version,a.seq,event]
   const insert=prepare(db,`WITH ${members} INSERT INTO native_reports(grant_version,seq,event_digest,kind,fact_hash,source_at,committed_at${field})
    SELECT v,?,?,?,?,?,unixepoch()${value} FROM live WHERE ${gateLive}${extra} AND ${revOK} AND json_extract(slots,?)=? AND seq+1=?
      AND ? BETWEEN max(anchor-30,unixepoch()-80) AND unixepoch()+5 AND ?>=coalesce(source_at,0)
      AND coalesce(kind,'')<>'result' AND NOT EXISTS(SELECT 1 FROM native_reports old WHERE old.grant_version=live.v AND old.fact_hash=?)`,
    ...rb(b),a.seq,event,a.kind,a.fact,sourceAt,...writeArgs,a.version,...gate,...writeIds,s.revision,b.stream,pointer,slot,a.seq,sourceAt,sourceAt,a.fact)
   // Same batch: either the created report is valid for this exact previous snapshot,
   // or NO revision, room alarm, UI note or source progress can be advanced.
   const save=prepare(db,`UPDATE snapshot SET revision=?,record=? WHERE slot=1 AND revision=? AND ${fact}`,
    r.revision,JSON.stringify(r),s.revision,...args)
   const batch=await db.batch([insert,save,plan(db,b,fact+' AND '+revOK,[...args,r.revision,r.stream])])
   ensure(batch.length===3&&batch.every(v=>v.success!==false))
   receipt=await read()
   if(receipt){await flush(env,b,transport);return receipt}
   if(capsule)ensure(await select(db,b,'SELECT 1 AS present FROM live WHERE '+gateLive,a.version,...gate).first())
  }
  ensure(false)
 }

 // Originating Dot may submit ONLY its signed three-field Activity projection.
 // A record advances source history. It does not make any new actor assertion or arm a check.
 async function sourceTopic(env,a,readOnly,transport){
  ensure(env.KEDU_NATIVE_TOPIC==='projection-v1'&&env.KEDU_ROOM_EVENTS==='enabled'&&env.KEDU_STOP_HISTORY==='enabled'&&
   env.KEDU_REPORTS==='enabled'&&Date.now()<1801180800000)
  const b=await settings(env),db=env.DB
  ensure(b.shift)
  const d=await command(b,a,readOnly?'activity_read':'activity_record')
  const raw=d.projection
  ensure(exact(raw,'task title id phase role stage at')&&matches(raw.task,/^act-[a-p]{22}$/)&&
   matches(raw.id,/^m[a-p]{14}$/)&&raw.role==='collector'&&raw.stage==='activity')
  const t=pulseInput(raw),body=JSON.stringify(raw)
  ensure(Date.parse(t.updatedAt)<=Date.now()+5000)
  const key=await pulseFingerprint(body,raw.id),fact=await hash(body)
  const gate=`EXISTS (SELECT 1 FROM native_stop_ledger z JOIN native_shift_binding w ON w.binding=z.binding
    WHERE z.binding=? AND z.tag=? AND z.owner_digest=? AND z.scope=? AND z.epoch=? AND z.sub_digest=w.sub_digest
     AND w.closed=0 AND w.expiry>unixepoch() AND z.sealed_at IS NULL AND z.native_at IS NULL AND z.engine_at IS NULL
     AND z.relay_at IS NULL AND z.issued<=unixepoch() AND z.expiry>unixepoch()+120 AND abs(unixepoch()-?)<=30)`
  const args=[b.room,env.KEDU_MAIL_TAG,b.owner,b.scope,b.epoch,d.at]
  const bodyMatches=`EXISTS (SELECT 1 FROM snapshot s JOIN json_each(s.record,'$.events') e WHERE s.slot=1
    AND json_extract(e.value,'$.taskId')=? AND json_extract(e.value,'$.id')=?)`
  for(let i=0;i<3;i++){
   const row=await prepare(db,'SELECT revision,record FROM snapshot WHERE slot=1 AND '+gate,...args).first()
   ensure(row)
   const s=snapshot(JSON.parse(row.record))
   ensure(s.stream===b.stream&&s.revision===row.revision)
   const old=s.tasks.find(j=>j.id===t.id)
   ensure(!old||old.attempt===1&&old.title===t.title)
   const entry=pulseMerge(s,raw,t,key,Date.now(),readOnly,true)
   ensure(entry)
   if(entry.duplicate)return {task:t.id,attempt:t.attempt,phase:entry.task.phase,source:'monitor',
    revision:s.revision,fact,sourceAt:Math.floor(Date.parse(raw.at)/1000),duplicate:true}
   ensure(!readOnly)
   const r=entry.record
   const save=prepare(db,'UPDATE snapshot SET revision=?,record=? WHERE slot=1 AND revision=? AND '+gate,
     r.revision,JSON.stringify(r),s.revision,...args)
   const out=await db.batch([save,plan(db,b,gate+' AND '+revOK+' AND '+bodyMatches,[...args,r.revision,b.stream,t.id,key.full])])
   ensure(out.length===2&&out.every(v=>v.success!==false))
   if(out[0].meta?.changes===1){
    if(out[1].meta?.changes===1)await flush(env,b,transport)
    return {task:t.id,attempt:t.attempt,phase:entry.task.phase,source:'monitor',
     revision:r.revision,fact,sourceAt:Math.floor(Date.parse(raw.at)/1000),duplicate:false}
   }
  }
  ensure(false)
 }
 return {callback,callbackTools,tools,run,settings,current,milestone,dailyRead,dailyEdit,actorPacket,sourceTopic}

}
