// Only a trusted, signed checkpoint caller can submit evidence. No visitor editing or automatic inference from a timer.
// The platform entry is explicitly a coordinator attestation following a live get, not a platform-issued digital signature.
export function stopLedgerAPI({ensure,prepare,settings,exact,valid,positive,digest,snapshot}){
 const hex=s=>Uint8Array.from(s.match(/../g),v=>parseInt(v,16))
 const sec=()=>Math.floor(Date.now()/1000)
 const timeOK=x=>positive(x)&&Math.abs(x-sec())<=90
 const get=(env,tag)=>prepare(env.DB,'SELECT * FROM native_stop_ledger WHERE owner_digest=? AND tag=?',env.OWNER_SHA256,tag).first()
 const ref=r=>({linkedAt:r.linked_at,nativeAt:r.native_at,engineAt:r.engine_at,relayAt:r.relay_at,sealedAt:r.sealed_at,
   nativeRef:r.native_hash?.slice(0,12)??null,engineRef:r.engine_hash?.slice(0,12)??null,relayRef:r.relay_hash?.slice(0,12)??null})
 async function signed(r,kind,p){
  ensure(exact(p,'at signature')&&positive(p.at)&&p.at>=(r.linked_at-5)*1000&&p.at<=Date.now()+30000&&
    p.at<(r.expiry+(kind==='engine'?60:0))*1000&&typeof p.signature==='string'&&/^[0-9a-f]{128}$/.test(p.signature))
  const message=['kedu/stop/v1',kind,r.tag,r.expiry*1000,p.at]
  if(kind==='engine')message.push(r.scope,r.epoch,r.sub_digest)
  const key=await crypto.subtle.importKey('raw',hex(r[kind+'_key']),'Ed25519',false,['verify'])
  ensure(await crypto.subtle.verify('Ed25519',key,hex(p.signature),new TextEncoder().encode(JSON.stringify(message))))
  return [Math.floor(p.at/1000),await digest(p.signature)]
 }
 async function proof(env,d){
  ensure(env.KEDU_STOP_HISTORY==='enabled'&&valid(d.tag)&&Date.now()<1801180800000)
  const db=env.DB,tag=d.tag,owner=env.OWNER_SHA256
  if(d.op==='link'){
   ensure(exact(d,'op tag identity source observed')&&valid(d.identity)&&valid(d.source)&&timeOK(d.observed))
   const b=await settings(env),pub=JSON.parse(env.KEDU_STOP_KEYS)
   ensure(b.shift&&env.KEDU_ROOM_EVENTS==='enabled'&&env.KEDU_MAIL_TAG===tag&&Number(env.KEDU_MAIL_END)===b.expiry*1000&&
    exact(pub,'engine relay')&&valid(pub.engine)&&valid(pub.relay)&&pub.engine!==pub.relay&&pub.relay!==tag&&pub.engine!==tag)
   await prepare(db,`INSERT INTO native_stop_ledger(binding,tag,scope,epoch,owner_digest,sub_digest,engine_key,relay_key,identity_hash,active_hash,issued,expiry,linked_at)
    SELECT binding,?,?,?,?,sub_digest,?,?,?,?,?,?,unixepoch() FROM native_shift_binding 
    WHERE binding=? AND closed=0 AND expiry>unixepoch() AND unixepoch()>=? AND unixepoch()<? AND length(sub_digest)=64
    ON CONFLICT(binding) DO NOTHING`,tag,b.scope,b.epoch,owner,pub.engine,pub.relay,d.identity,d.source,b.issued,b.expiry,b.room,b.issued,b.expiry).run()
   const row=await get(env,tag)
   ensure(row&&row.identity_hash===d.identity&&row.binding===b.room&&row.engine_key===pub.engine&&row.relay_key===pub.relay&&!row.sealed_at)
   return ref(row)
  }
  const r=await get(env,tag)
  ensure(r)
  if(d.op==='read'){ensure(exact(d,'op tag'));return ref(r)}
  ensure(d.op==='observe'&&exact(d,'op tag engine relay native')&&(d.engine||d.relay||d.native))
  const [engine,engineHash]=d.engine===null?[null,null]:await signed(r,'engine',d.engine)
  const [relay,relayHash]=d.relay===null?[null,null]:await signed(r,'relay',d.relay)
  const n=d.native
  ensure(n===null||exact(n,'identity source observed')&&r.identity_hash===n.identity&&timeOK(n.observed)&&n.observed>=r.linked_at-5&&
    valid(n.source)&&n.source!==r.active_hash)
  // Commit the first valid receipt per role and preserve it on replay. No synthetic ack_rev; a missed ACK stays missed.
  const sealed='EXISTS(SELECT 1 FROM native_stop_ledger z WHERE z.binding=? AND z.owner_digest=? AND z.sealed_at IS NOT NULL)'
  const out=await db.batch([
   prepare(db,`UPDATE native_stop_ledger SET native_at=coalesce(native_at,?),native_hash=coalesce(native_hash,?),
    engine_at=coalesce(engine_at,?),engine_hash=coalesce(engine_hash,?),relay_at=coalesce(relay_at,?),relay_hash=coalesce(relay_hash,?)
    WHERE binding=? AND owner_digest=? AND tag=? AND sealed_at IS NULL`,n?.observed??null,n?.source??null,engine,engineHash,relay,relayHash,r.binding,owner,tag),
   prepare(db,`UPDATE native_stop_ledger SET sealed_at=unixepoch() WHERE binding=? AND owner_digest=? AND sealed_at IS NULL
     AND native_at IS NOT NULL AND engine_at IS NOT NULL AND relay_at IS NOT NULL`,r.binding,owner),
   prepare(db,`UPDATE native_shift_binding SET closed=1,expiry=0 WHERE binding=? AND sub_digest=? AND closed=0 AND `+sealed,
      r.binding,r.sub_digest,r.binding,owner),
   prepare(db,`UPDATE native_route_authority SET active=0,updated_at=datetime(unixepoch(),'unixepoch')
    WHERE active=1 AND owner_digest=? AND version IN(SELECT w.grant_version FROM native_watch w JOIN room_clock c ON c.scope=w.scope
     WHERE c.scope=? AND c.epoch=? AND c.room_binding=? AND w.on_claim=1) AND `+sealed,owner,r.scope,r.epoch,r.binding,r.binding,owner),
   prepare(db,`UPDATE room_clock SET closed=1,due=NULL,cohort=NULL,rev=rev+CASE WHEN due IS NULL THEN 0 ELSE 1 END 
    WHERE scope=? AND epoch=? AND owner_digest=? AND room_binding=? AND closed=0 AND `+sealed,r.scope,r.epoch,owner,r.binding,r.binding,owner)])
  ensure(out.every(i=>i.success!==false))
  return ref(await get(env,tag))
 }
 async function history(env){
  const db=env.DB
  const [current,found,allRetired]=await db.batch([db.prepare('SELECT revision,record FROM snapshot WHERE slot=1'),
    prepare(db,`SELECT a.task_id AS id,a.task_attempt AS attempt,a.epoch AS generation,
     z.linked_at,z.expiry,z.native_at,z.native_hash,z.engine_at,z.engine_hash,z.relay_at,z.relay_hash,z.sealed_at,
     g.active AS current_active,w.on_claim,w.paused,w.preference_rev,
     ${env.KEDU_OWNER_RELEASE==='specific-v1'?`(
       SELECT e.ended_at FROM native_member_release e JOIN native_route_audit m
        ON m.version=e.receipt AND m.route_hash=e.grant_version AND m.status='revoked' AND m.source='owner'
        WHERE e.grant_version=g.route_hash AND g.active=0 AND e.receipt=g.version
          AND m.task_id=g.task_id AND m.task_attempt=g.task_attempt AND m.epoch=g.epoch AND m.actor=g.actor
      ) AS role_ended_at,substr(g.version,1,12) AS role_ref,`:''}
     (w.cadence_floor>=60 AND w.grant_version=g.route_hash AND w.preference_rev BETWEEN 0 AND 2147483646 AND w.paused IN (0,1) AND EXISTS(
       SELECT 1 FROM report_provenance i WHERE i.grant_version=w.grant_version AND i.stream='counter-feed' AND i.authority='delegated'
     )) AS editable,w.checked_at AS lastCheck,(SELECT max(committed_at) FROM native_reports WHERE grant_version=w.grant_version AND kind='progress') AS lastProgress
    FROM native_route_authority g JOIN native_route_audit a ON a.task_id=g.task_id AND a.task_attempt=g.task_attempt AND a.epoch=g.epoch
     AND a.route_hash=g.route_hash AND a.status IN ('activated','rotated')
    JOIN native_watch w ON w.grant_version=a.version JOIN room_clock c ON c.scope=w.scope
    JOIN native_stop_ledger z ON z.scope=c.scope AND z.epoch=c.epoch AND z.binding=c.room_binding AND z.owner_digest=c.owner_digest
    WHERE w.on_claim=1 AND g.owner_digest=? AND c.owner_digest=? ORDER BY z.linked_at DESC LIMIT 101`,env.OWNER_SHA256,env.OWNER_SHA256),
      prepare(db,`SELECT g.task_id id,g.task_attempt attempt,g.epoch generation FROM native_route_authority g
       WHERE g.active=0 AND g.owner_digest=? AND g.task_id GLOB 'dot-act-*'
       ORDER BY g.updated_at DESC LIMIT 101`,env.OWNER_SHA256)])
  const row=current.results?.[0]
  if(!row||!found.results?.length&&!allRetired.results?.length)return null
  const s=snapshot(JSON.parse(row.record))
  ensure(s.revision===row.revision&&s.stream==='counter-feed')
  // An old tombstone without a corresponding active preference is NOT a pause,
  // nor proof of shutdown. Preserve the old snapshot, ledger, and all visible actions.
  const unknown=allRetired.results.filter(v=>/^dot-act-[a-p]{22}$/.test(v.id)&&
    s.tasks.some(t=>t.id===v.id&&t.attempt===v.attempt)&&!found.results.some(x=>v.id===x.id&&x.generation===v.generation&&x.editable===1))
  return {revision:s.revision,stream:s.stream,...(unknown.length?{unknown}:{}),items:found.results.filter(v=>s.tasks.some(t=>t.id===v.id&&t.attempt===v.attempt))
    .map(v=>({id:v.id,attempt:v.attempt,generation:v.generation,expiry:v.expiry,...(positive(v.role_ended_at)?{roleEnd:{at:v.role_ended_at,ref:v.role_ref}}:{}),lastCheck:v.lastCheck,lastProgress:v.lastProgress,...(v.current_active===0&&v.on_claim===1&&v.editable===1&&/^dot-act-[a-p]{22}$/.test(v.id)?{edit:v.preference_rev,held:v.paused===1}:{}),...ref(v)}))}
 }
 return {proof,history}
}
