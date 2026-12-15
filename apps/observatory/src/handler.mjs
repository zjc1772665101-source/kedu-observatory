import {messageEventsOn,notifyMessage,wakeOutboxOn,wakeOutboundOn,dispatchMessageWake,drainWakeOutbox,readWakeReceipts} from './inbox-events.mjs'
import {talkWeb,talkOn} from './coordinator-chat.mjs'
import {immediateInboxRecord,inboxOn} from './coordinator-inbox.mjs'
import {patrolOn,patrolSave,patrolTick,patrolRead,patrolEdit,patrolPost,patrolStatus,patrolCheck} from './patrol-server.mjs'
import {reportMCP,reportSnapshot,dailyRead,dailyEdit,stopLedger,actorPacket} from './reports.mjs'
import {pulseInput,pulseFingerprint,pulseSignature,pulseMerge} from './pulse.mjs'
import {snapshot,advance,maxBytes,ensure,terminal} from './contract.mjs'
import {limitedBody} from './net.mjs'
import {validateSendInput,validateScheduleInput,validateReplyInput,validatePullInput,validateAckInput,acknowledgeClaim,authorizedRoute,readonlyRoutes,readInteractions,enqueueMessage,upsertPolicy,pullDueWork,recordAgentReply} from './collab.mjs'
export {limitedBody}
const enc=new TextEncoder()
const hex=bytes=>[...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('')
export async function hashText(value){return hex(await crypto.subtle.digest('SHA-256',enc.encode(value)))}
function constant(a,b){
 if(typeof a!=='string'||typeof b!=='string'||a.length!==64||b.length!==64)return false
 let v=0;for(let i=0;i<64;i++)v|=a.charCodeAt(i)^b.charCodeAt(i);return v===0
}
export async function signText(key,text,at){
 const k=await crypto.subtle.importKey('raw',enc.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign'])
 return hex(await crypto.subtle.sign('HMAC',k,enc.encode('POST\n/api/v1/ingest\n'+at+'\n'+await hashText(text))))
}
// Private inbox metadata belongs to the signed-in owner, not to the observed job.
// Only the additive triage table is writable here, never the event or runner tables.
const triageID=/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,39}$/
function triageInput(body,headers){
 const input=JSON.parse(body)
 ensure(input&&typeof input==='object'&&!Array.isArray(input)&&JSON.stringify(input)===body)
 ensure(Object.keys(input).length===4&&['taskId','state','until','expectedRevision'].every(k=>Object.hasOwn(input,k)))
 const {taskId,state,until,expectedRevision}=input
 const stream=headers.get('x-kedu-task-stream'),attempt=headers.get('x-kedu-task-attempt')
 ensure(stream&&triageID.test(stream)&&/^[1-9]\d{0,4}$/.test(attempt))
 ensure(typeof taskId==='string'&&triageID.test(taskId)&&['none','handled','snoozed'].includes(state))
 ensure(Number.isSafeInteger(expectedRevision)&&expectedRevision>=0&&expectedRevision<Number.MAX_SAFE_INTEGER)
 let untilMs=null
 if(state==='snoozed'){
  ensure(typeof until==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(until))
  untilMs=Date.parse(until)
  const now=Date.now()
  ensure(untilMs>now&&untilMs<=now+366*86400000&&new Date(untilMs).toISOString().replace('.000Z','Z')===until.replace('.000Z','Z'))
 }else ensure(until===null)
 return {taskId,state,expectedRevision,untilMs,stream,taskAttempt:Number(attempt)}
}
function triageItem({taskId,taskAttempt,state,untilMs,revision},now){
 ensure(Number.isSafeInteger(revision)&&revision>0&&['handled','snoozed','none'].includes(state))
 if(state==='snoozed'){
  ensure(Number.isSafeInteger(untilMs)&&untilMs>0&&untilMs<=253402300799999)
  // Expiration is a projection, never a timer, DB mutation or reset of the CAS token.
  if(untilMs<=now)state='none'
 }else ensure(untilMs===null)
 return {taskId,taskAttempt,state,until:state==='snoozed'?new Date(untilMs).toISOString():null,revision}
}
async function triageEndpoint(req,env,url,uid,respond,err){
 const h=req.headers,write=req.method==='POST'
 if(!write&&req.method!=='GET')return err(405)
 if(!uid)return err(401)
 const owner=env.OWNER_SHA256
 if(!/^[a-f0-9]{64}$/.test(owner??''))return err(503)
 if(!constant(await hashText(uid),owner)||['authorization','oai-sites-authorization','x-note-signature','x-observed-seconds'].some(k=>h.has(k)))return err(403)
 // The Sites-injected visitor ID above is the only identity. These checks are
 // independent anti-CSRF guards; never treat browser metadata as an identity.
 if((write||h.has('origin'))&&h.get('origin')!==url.origin)return err(403)
 if(h.has('sec-fetch-site')&&h.get('sec-fetch-site')!=='same-origin')return err(403)
 if(!write&&!h.has('origin')&&!h.has('sec-fetch-site')&&h.get('x-kedu-triage')!=='1')return err(403)
 let input
 if(write){
  if(!/^application\/json(?:; *charset=utf-8)?$/i.test(h.get('content-type')||''))return err(400)
  try{input=triageInput(await limitedBody(req,1024),h)}catch(e){return err(e.message==='TOO_LARGE'?413:400)}
 }
 const db=env.DB,row=await db.prepare('SELECT revision,record FROM snapshot WHERE slot=1').first()
 if(!row)return write?err(404):respond(200,{stream:null,items:[]})
 const current=snapshot(JSON.parse(row.record))
 if(row.revision!==current.revision||['sample','qa-feed'].includes(current.stream))return err(503)
 const {stream,tasks}=current
 if(!write){
  // At most the 100 live task/attempt pairs. Old attempts and other owners
  // must never appear, even when the same task ID is used again.
  const ids=tasks.map(t=>[t.id,t.attempt])
  const rows=await db.prepare(
   "SELECT m.task_id AS taskId,m.task_attempt AS taskAttempt,m.state,m.until_ms AS untilMs,m.revision "+
   "FROM json_each(?) AS t JOIN task_triage AS m ON m.owner_hash=? AND m.stream=? "+
   "AND m.task_id=json_extract(t.value,'$[0]') AND m.task_attempt=json_extract(t.value,'$[1]') ORDER BY t.key"
  ).bind(JSON.stringify(ids),owner,stream).all()
  const now=Date.now()
  return respond(200,{stream,items:rows.results.map(r=>triageItem(r,now))})
 }
 const {taskId,taskAttempt,state,untilMs,expectedRevision}=input
 if(stream!==input.stream)return err(409)
 const task=tasks.find(t=>t.id===taskId)
 if(!task)return err(404)
 if(task.attempt!==taskAttempt)return err(409)
 // Check live source revision AND current private revision in the write itself.
 // An UPDATE must never turn into an INSERT on an absent/wrong baseline.
 const key=[owner,stream,taskId,taskAttempt]
 const match="EXISTS(SELECT 1 FROM snapshot WHERE slot=1 AND revision=? AND json_extract(record,'$.stream')=?)"
 const statement=expectedRevision===0?
  db.prepare('INSERT INTO task_triage(owner_hash,stream,task_id,task_attempt,state,until_ms,revision) '+
   'SELECT ?,?,?,?,?,?,1 WHERE '+match+' ON CONFLICT(owner_hash,stream,task_id,task_attempt) DO NOTHING')
   .bind(...key,state,untilMs,row.revision,stream):
  db.prepare('UPDATE task_triage SET state=?,until_ms=?,revision=revision+1 '+
   'WHERE owner_hash=? AND stream=? AND task_id=? AND task_attempt=? AND revision=? AND '+match)
   .bind(state,untilMs,...key,expectedRevision,row.revision,stream)
 const result=await statement.run()
 if(result?.meta?.changes!==1)return err(409)
 return respond(200,{item:triageItem({...input,revision:expectedRevision+1},Date.now())})
}
const allowedPaths=new Set([
 '/api/v1/patrol','/api/v1/work',
 '/api/v1/stop-evidence','/api/v1/task-triage','/api/v1/luo-chat',
 '/','/api/v1/snapshot','/api/v1/ingest','/api/v1/identity','/api/v1/checkpoint','/api/v1/receipt',
 '/api/v1/interactions','/api/v1/interactions/send','/api/v1/interactions/schedule',
 '/api/v1/interactions/native','/api/v1/relay/pull','/api/v1/relay/ack','/api/v1/relay/reply',
 '/manifest.webmanifest','/app-icon-192.png','/app-icon-512.png'
])
const decodeB64=b64=>{const bin=atob(b64),out=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)out[i]=bin.charCodeAt(i);return out}
export function makeWorker(html,reportTransport,wakeTransport,pwa){
 const base={'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Permissions-Policy':'camera=(), microphone=(), geolocation=()','X-Robots-Tag':'noindex, nofollow','Vary':'Cookie, oai-authenticated-user-id'}
 const respond=(status,data,extra={})=>new Response(data==null?null:JSON.stringify(data),{status,headers:{...base,...extra,'Content-Type':'application/json; charset=utf-8'}})
 const err=status=>respond(status,{error:({400:'invalid_record',401:'login_required',403:'access_denied',404:'not_found',405:'read_only',409:'conflict',413:'too_large',503:'not_ready'})[status]})
 const collabError=e=>err(['CLOSED','KEY_CONFLICT','STALE_CLAIM','ACK_REQUIRED','RETRY'].includes(e?.message)?409:503)
 const wakePost=env=>typeof wakeTransport==='function'?wakeTransport(env):__keduPrivatePost(env)
 return {async fetch(req,env,ctx){
  try{
   const url=new URL(req.url),h=req.headers
   // Owner-private Sites dispatch is the authenticated ingress. Only it must
   // supply the site-scoped identity header. Request.cf is optional transport
   // metadata, not caller authentication. Host, owner digest and HMAC are strict.
   if(!env?.DB||!env.SITE_HOST||url.protocol!=='https:'||url.host!==env.SITE_HOST)return err(503)
   if(!url.search&&url.pathname==='/mcp')return await reportMCP(req,env,reportTransport,respond,err,ctx,wakeTransport)
   if(url.search||!allowedPaths.has(url.pathname))return err(404)
   const uid=h.get('oai-authenticated-user-id')
   const tell=(m,channel,attempt)=>{
    if(messageEventsOn(env)&&ctx?.waitUntil)ctx.waitUntil(
     Promise.resolve().then(()=>notifyMessage(env,m,channel,attempt,wakePost(env))).catch(()=>{}))
   }
   if(url.pathname==='/api/v1/luo-chat'){
    if(!talkOn(env))return err(404)
    if(req.method!=='POST')return err(405)
    if(!uid)return err(401)
    if(!/^[a-f0-9]{64}$/.test(env.OWNER_SHA256??'')||!constant(await hashText(uid),env.OWNER_SHA256)||
     ['authorization','oai-sites-authorization','x-note-signature','x-observed-seconds'].some(k=>h.has(k))||
     h.get('origin')!==url.origin||h.has('sec-fetch-site')&&h.get('sec-fetch-site')!=='same-origin')return err(403)
    if(!/^application\/json(?:; *charset=utf-8)?$/i.test(h.get('content-type')||'')||h.has('content-encoding'))return err(400)
    let input;try{input=JSON.parse(await limitedBody(req,644000))}catch(e){return err(e.message==='TOO_LARGE'?413:400)}
    if(!input||Object.keys(input).length!==2||!Object.hasOwn(input,'args'))return err(400)
    try{
     const useOutbox=input.op==='send'&&wakeOutboxOn(env)&&wakeOutboundOn(env)
     const saved=await talkWeb(env.DB,input.op,input.args,Date.now(),{outbox:useOutbox})
     if(input.op==='send'){
      const scopeKind=saved.item.thread==='luo'?'home':'task'
      if(wakeOutboxOn(env)){
       let wake
       if(saved.duplicate){
        const receipts=await readWakeReceipts(env.DB,[saved.item.id])
        wake=receipts.get(saved.item.id)||{status:'queued',phase:'duplicate_cached',woken:false}
       }else{
        wake=await dispatchMessageWake(env,saved.item,scopeKind,saved.item.attempt,wakeOutboundOn(env)?wakePost(env):null)
       }
       return respond(200,{...saved,wake})
      }
      if(!saved.duplicate&&messageEventsOn(env))tell(saved.item,scopeKind,saved.item.attempt)
      return respond(200,{...saved,wake:{status:'disabled',phase:'local_disabled',woken:false}})
     }
     return respond(200,saved)
    }catch{return err(409)}
   }
   if(url.pathname==='/api/v1/task-triage')return await triageEndpoint(req,env,url,uid,respond,err)
   const checkServiceAuth=async(path,maxLen,key=env.CHECKPOINT_KEY)=>{
    if(['origin','sec-fetch-site','oai-authenticated-user-id','oai-authenticated-user-email','oai-authenticated-user-full-name'].some(k=>h.has(k))||
     !/^[a-f0-9]{64}$/.test(env.OWNER_SHA256??'')||!/^[a-f0-9]{64}$/.test(key??''))return {error:403}
    const at=h.get('x-observed-seconds'),signature=h.get('x-note-signature')
    if(!/^\d{10}$/.test(at)||Math.abs(Math.floor(Date.now()/1000)-Number(at))>90||!/^[a-f0-9]{64}$/.test(signature))return {error:403}
    if(!/^application\/json(?:; *charset=utf-8)?$/i.test(h.get('content-type')||''))return {error:400}
    let body;try{body=await limitedBody(req,maxLen)}catch(e){return {error:e.message==='TOO_LARGE'?413:400}}
    if(!constant(await pulseSignature(key,path,at,body),signature))return {error:403}
    return {body}
   }
   if(url.pathname==='/api/v1/patrol'||url.pathname==='/api/v1/work'){
    if(!patrolOn(env))return err(404)
    if(req.method!=='POST')return err(405)
    const tick=url.pathname==='/api/v1/patrol'
    const auth=await checkServiceAuth(url.pathname,2048,tick?(env.KEDU_TICK_KEY||''):env.CHECKPOINT_KEY)
    if(auth.error)return err(auth.error)
    if(tick){
     if(auth.body!=='{}')return err(400)
     const result=await patrolTick(env.DB)
     if(wakeOutboxOn(env)&&wakeOutboundOn(env)){
      const runDrain=()=>drainWakeOutbox(env,wakePost(env),{limit:5}).catch(()=>{})
      if(ctx?.waitUntil)ctx.waitUntil(runDrain())
      else await runDrain()
     }
     return respond(200,result)
    }
    try{
     const {op,args}=JSON.parse(auth.body)
     if(op==='post')return respond(200,await patrolPost(env.DB,args))
     if(op==='status')return respond(200,await patrolStatus(env.DB,args.task))
     if(op==='period'){
      await patrolEdit(env.DB,args)
      return respond(200,await patrolStatus(env.DB,args.id.slice(4)))
     }
    }catch{return err(409)}
    return err(400)
   }
   if(url.pathname==='/api/v1/stop-evidence'){
    if(env.KEDU_STOP_HISTORY!=='enabled')return err(404)
    if(req.method!=='POST')return err(405)
    if(['authorization','oai-sites-authorization','content-encoding'].some(k=>h.has(k)))return err(403)
    const auth=await checkServiceAuth(url.pathname,1024)
    if(auth.error)return err(auth.error)
    try{
     const d=JSON.parse(auth.body)
     ensure(JSON.stringify(d)===auth.body)
     return respond(200,await stopLedger.proof(env,d))
    }catch{return err(409)}
   }
   // Optional setup. Return only the current visitor's own binding digest, never grant access.
   if(url.pathname==='/api/v1/identity'){
    if(env.ENABLE_IDENTITY_SETUP==='owner-pin'&&env.KEDU_ROOM_FANOUT==='enabled'&&env.KEDU_REPORTS==='enabled'&&
       !env.KEDU_ROOM_BINDING&&!env.KEDU_REPORT_GRANT&&env.KEDU_ROOM_EVENTS!=='enabled'&&req.method==='GET'){
     if(!uid)return err(401)
     const digest=await hashText(uid)
     if(uid.length>256||/[\s,]/.test(uid)||!constant(digest,env.OWNER_SHA256)||h.get('sec-fetch-site')!=='same-origin'||
       (h.has('origin')&&h.get('origin')!==url.origin)||(h.has('host')&&h.get('host')!==url.host)||
       ['authorization','oai-sites-authorization','x-note-signature','x-observed-seconds'].some(k=>h.has(k)))return err(403)
     return respond(200,{visitorSha256:digest})
    }
    if(env.ENABLE_IDENTITY_SETUP!=='yes'||env.OWNER_SHA256||req.method!=='GET')return err(404)
    if(!uid)return err(401)
    return respond(200,{visitorSha256:await hashText(uid)})
   }
   if(url.pathname==='/api/v1/checkpoint'||url.pathname==='/api/v1/receipt'){
    if(req.method!=='POST')return err(405)
    // Sites consumes the service credential. Missing visitor ID alone is NOT auth.
    const auth=await checkServiceAuth(url.pathname,1024)
    if(auth.error)return err(auth.error)
    const body=auth.body
    let raw,t;try{raw=JSON.parse(body);ensure(JSON.stringify(raw)===body)}catch{return err(400)}
    if(raw?.frame==='actor-v1'){
     if(env.KEDU_SOURCE_INTAKE!=='actor-v1')return err(404)
     if(['authorization','oai-sites-authorization','content-encoding'].some(k=>h.has(k)))return err(403)
     try{return respond(200,await actorPacket(env,raw,url.pathname==='/api/v1/receipt',reportTransport))}catch{return err(409)}
    }
    try{t=pulseInput(raw)}catch{return err(400)}
    const key=await pulseFingerprint(body,raw.id),readOnly=url.pathname==='/api/v1/receipt',digest=await hashText(body)
    for(let i=0;i<3;i++){
     const row=await env.DB.prepare('SELECT revision,record FROM snapshot WHERE slot=1').first()
     const previous=row?snapshot(JSON.parse(row.record)):null
     if(row&&row.revision!==previous.revision)return err(503)
     let result;try{result=pulseMerge(previous,raw,t,key,Date.now(),readOnly)}catch(e){return err(e.message==='TOO_LARGE'?413:409)}
     if(!result)return err(404)
     const {record,duplicate}=result
     if(!duplicate){
      const sql=row?'UPDATE snapshot SET revision=?,record=? WHERE slot=1 AND revision=?':'INSERT OR IGNORE INTO snapshot(slot,revision,record) VALUES (1,?,?)'
      const params=[record.revision,JSON.stringify(record)];if(row)params.push(row.revision)
      const stmt=env.DB.prepare(sql).bind(...params)
      const kind=raw.role!=='implementer'?null:t.phase==='review'?'result':t.phase==='blocked'?'blocked':
        t.phase!=='running'?null:['received','dispatch','started'].includes(raw.stage)?'accepted':
        ['readback','check'].includes(raw.stage)?'confirmed_unchanged':'progress'
      const saved=patrolOn(env)?await patrolSave(env.DB,stmt,record,t.id,kind):
       await reportSnapshot(env,stmt,record,reportTransport,ctx)
      if(saved?.meta?.changes!==1)continue
     }
     return respond(200,{revision:record.revision,observedAt:record.observedAt,taskId:t.id,eventId:raw.id,digest,...(readOnly?{}:{duplicate})})
    }
    return err(409)
   }
   if(url.pathname.startsWith('/api/v1/relay/')){
    if(req.method!=='POST')return err(405)
    const auth=await checkServiceAuth(url.pathname,4096)
    if(auth.error)return err(auth.error)
    let raw;try{raw=JSON.parse(auth.body);ensure(JSON.stringify(raw)===auth.body)}catch{return err(400)}
    const snapRow=await env.DB.prepare('SELECT revision,record FROM snapshot WHERE slot=1').first()
    const currentSnap=snapRow?snapshot(JSON.parse(snapRow.record)):null
    if(currentSnap&&currentSnap.revision!==snapRow.revision)return err(503)
    const registry=readonlyRoutes(env.KEDU_READONLY_ROUTES)
    const pull=url.pathname==='/api/v1/relay/pull',ack=url.pathname==='/api/v1/relay/ack'
    let input
    try{input=pull?validatePullInput(raw):ack?validateAckInput(raw):validateReplyInput(raw)}catch{return err(400)}
    if(!(pull?input.routes:[input]).every(r=>authorizedRoute(r,registry)))return err(403)
    if(!pull){
     const t=currentSnap?.tasks.find(t=>t.id===input.taskId)
     if(!t)return err(404)
     if(t.attempt!==input.taskAttempt||terminal.has(t.phase))return err(409)
    }
    try{return respond(200,await (pull?pullDueWork(env.DB,currentSnap,input):
      ack?acknowledgeClaim(env.DB,input,currentSnap):recordAgentReply(env.DB,input,currentSnap)))}
    catch(e){return collabError(e)}
   }
   if(url.pathname==='/api/v1/ingest'){
    if(req.method!=='POST')return err(405)
    if(h.has('origin')||h.has('sec-fetch-site')||uid||!/^[a-f0-9]{64}$/.test(env.OWNER_SHA256??'')||!env.INGEST_KEY||env.INGEST_KEY.length<32)return err(403)
    const at=h.get('x-observed-seconds'),signature=h.get('x-note-signature')
    if(!/^\d{10}$/.test(at)||Math.abs(Math.floor(Date.now()/1000)-Number(at))>90||!/^[a-f0-9]{64}$/.test(signature))return err(403)
    if(!/^application\/json(?:; *charset=utf-8)?$/i.test(h.get('content-type')||''))return err(400)
    let body;try{body=await limitedBody(req)}catch(e){return err(e.message==='TOO_LARGE'?413:400)}
    if(!constant(await signText(env.INGEST_KEY,body,at),signature))return err(403)
    let incoming;try{incoming=snapshot(JSON.parse(body));ensure(!['sample','qa-feed'].includes(incoming.stream),'SAMPLE')}catch{return err(400)}
    const row=await env.DB.prepare('SELECT revision,record FROM snapshot WHERE slot=1').first()
    const reserved=s=>JSON.stringify({tasks:s.tasks.filter(t=>t.id.startsWith('dot-')),events:s.events.filter(e=>e.taskId.startsWith('dot-'))})
    if(!row&&incoming.tasks.some(t=>t.id.startsWith('dot-')))return err(409)
    if(row){let old;try{old=snapshot(JSON.parse(row.record))}catch{return err(503)}
     if(reserved(old)!==reserved(incoming)||incoming.revision<=row.revision)return err(409)
     try{advance(old,incoming)}catch{return err(409)}}
    const sql=row?'UPDATE snapshot SET revision=?,record=? WHERE slot=1 AND revision=?':'INSERT OR IGNORE INTO snapshot(slot,revision,record) VALUES (1,?,?)'
    const params=[incoming.revision,JSON.stringify(incoming)]
    if(row)params.push(row.revision)
    const done=await reportSnapshot(env,env.DB.prepare(sql).bind(...params),incoming,reportTransport,ctx)
    return done?.meta?.changes===1?respond(200,{revision:incoming.revision,observedAt:incoming.observedAt}):err(409)
   }
   if(url.pathname==='/api/v1/interactions/native'){
    const enabled=env.KEDU_REPORTS==='enabled'&&env.KEDU_ROOM_FANOUT==='enabled'
    if(!enabled&&env.KEDU_STOP_HISTORY!=='enabled')return err(404)
    if(req.method!=='POST')return err(405)
    if(!uid)return err(401)
    if(uid.length>256||/[\s,]/.test(uid)||!constant(await hashText(uid),env.OWNER_SHA256)||
      h.get('origin')!==url.origin||h.get('sec-fetch-site')!=='same-origin'||(h.has('host')&&h.get('host')!==url.host)||
      ['authorization','oai-sites-authorization','x-note-signature','x-observed-seconds','content-encoding'].some(k=>h.has(k)))return err(403)
    if(!/^application\/json(?:; *charset=utf-8)?$/i.test(h.get('content-type')||''))return err(400)
    let body,value
    try{body=await limitedBody(req,512);value=JSON.parse(body);ensure(JSON.stringify(value)===body)}catch{return err(400)}
    if(!enabled&&!value?.intent&&value?.period!==0)return err(404)
    if(patrolOn(env)&&value?.generation==='patrol-v1'){
     try{return respond(200,await (value.intent==='read-now'?patrolCheck:patrolEdit)(env.DB,value))}catch{return err(409)}
    }
    if(value?.intent==='end-role'){
     if(!enabled||env.KEDU_OWNER_RELEASE!=='specific-v1')return err(404)
     if(h.has('forwarded')||h.has('proxy-authorization')||
       (h.has('x-forwarded-host')&&h.get('x-forwarded-host')!==url.host)||
       (h.has('x-forwarded-proto')&&h.get('x-forwarded-proto')!=='https')||
       ['x-user-id','x-oai-authenticated-user-id','x-forwarded-user','x-http-method-override'].some(k=>h.has(k)))return err(403)
    }
    try{return respond(200,await dailyEdit(env,value,reportTransport))}catch{
     // A pause clicked just before revocation still applies to exactly that retired generation.
     if(value?.period===0&&Object.keys(value).sort().join(' ')==='attempt edit generation id period stream'){
      const {period,...rest}=value
      try{return respond(200,await dailyEdit(env,{...rest,intent:'hold'},reportTransport))}catch{}
     }
     return err(409)
    }
   }
   // Owner-only interaction endpoints (strict owner auth + same-origin CSRF guard)
   if(url.pathname==='/api/v1/interactions/send'||url.pathname==='/api/v1/interactions/schedule'){
    if(req.method!=='POST')return err(405)
    if(!uid)return err(401)
    if(!/^[a-f0-9]{64}$/.test(env.OWNER_SHA256??''))return err(503)
    if(!constant(await hashText(uid),env.OWNER_SHA256))return err(403)
    if(h.get('sec-fetch-site')==='cross-site'||(h.has('origin')&&h.get('origin')!==url.origin))return err(403)
    if(!/^application\/json(?:; *charset=utf-8)?$/i.test(h.get('content-type')||''))return err(400)
    let body;try{body=await limitedBody(req,4096)}catch(e){return err(e.message==='TOO_LARGE'?413:400)}
    let parsed;try{parsed=JSON.parse(body)}catch{return err(400)}
    const snapRow=await env.DB.prepare('SELECT revision,record FROM snapshot WHERE slot=1').first()
    const currentSnap=snapRow?snapshot(JSON.parse(snapRow.record)):null
    if(currentSnap&&snapRow.revision!==currentSnap.revision)return err(503)
    if(url.pathname==='/api/v1/interactions/send'){
     let input;try{input=validateSendInput(parsed)}catch{return err(400)}
     const targetTask=currentSnap?.tasks.find(t=>t.id===input.taskId)
     if(!targetTask)return err(404)
     if(terminal.has(targetTask.phase))return err(409)
     try{
      const saved=await enqueueMessage(env.DB,input,currentSnap)
      let wake
      if(input.kind!=='directive'){
       if(wakeOutboxOn(env)){
        if(saved.duplicate){
         const receipts=await readWakeReceipts(env.DB,[saved.message.id])
         wake=receipts.get(saved.message.id)||{status:'queued',phase:'duplicate_cached',woken:false}
        }else{
         wake=await dispatchMessageWake(env,saved.message,'task',targetTask.attempt,wakeOutboundOn(env)?wakePost(env):null)
        }
       }else if(!saved.duplicate){
        tell(saved.message,'task',targetTask.attempt)
       }
      }
      let checkedNow
      if(input.kind==='ping'&&inboxOn(env)){
       try{checkedNow=await immediateInboxRecord(env,input,saved,currentSnap)}catch{}
      }
      return respond(200,{...saved,...(checkedNow?{checkedNow}:{}),...(wake?{wake}:{})})
     }
     catch(e){return collabError(e)}
    }
    let sched;try{sched=validateScheduleInput(parsed)}catch{return err(400)}
    const targetTask=currentSnap?.tasks.find(t=>t.id===sched.taskId)
    if(!targetTask)return err(404)
    if(sched.enabled&&terminal.has(targetTask.phase))return err(409)
    try{return respond(200,{policy:await upsertPolicy(env.DB,sched,currentSnap)})}
    catch(e){return collabError(e)}
   }
   if(req.method!=='GET')return err(405)
   if(!uid)return err(401)
   if(!/^[a-f0-9]{64}$/.test(env.OWNER_SHA256??''))return err(503)
   if(!constant(await hashText(uid),env.OWNER_SHA256))return err(403)
   if(url.pathname==='/')return new Response(talkOn(env)?html.replace('data-luo-chat="off"','data-luo-chat="on"'):html,{headers:{...base,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'; connect-src 'self'"}})
   if(url.pathname==='/manifest.webmanifest'){
    if(!pwa?.manifest)return err(404)
    return new Response(pwa.manifest,{headers:{...base,'Cache-Control':'private, max-age=3600','Content-Type':'application/manifest+json; charset=utf-8'}})
   }
   if(url.pathname==='/app-icon-192.png'||url.pathname==='/app-icon-512.png'){
    const raw=url.pathname==='/app-icon-192.png'?pwa?.icon192:pwa?.icon512
    if(!raw)return err(404)
    return new Response(decodeB64(raw),{headers:{...base,'Cache-Control':'private, max-age=86400','Content-Type':'image/png'}})
   }
   if(h.get('sec-fetch-site')==='cross-site'||(h.has('origin')&&h.get('origin')!==url.origin))return err(403)
   if(url.pathname==='/api/v1/interactions'){
    const data=await readInteractions(env.DB,undefined,readonlyRoutes(env.KEDU_READONLY_ROUTES))
    if(inboxOn(env))data.inboxReady=true
    if(env.KEDU_STOP_HISTORY==='enabled'&&!['authorization','oai-sites-authorization','x-note-signature','x-observed-seconds'].some(k=>h.has(k))){
     try{data.stops=await stopLedger.history(env)}catch{data.stops={unavailable:true}}
    }
    if(env.KEDU_REPORTS==='enabled'&&env.KEDU_ROOM_FANOUT==='enabled'&&
      !['authorization','oai-sites-authorization','x-note-signature','x-observed-seconds'].some(k=>h.has(k))){
     const daily=patrolOn(env)?await patrolRead(env.DB):await dailyRead(env)
     if(daily)return respond(200,{...data,daily})
    }
    return respond(200,data)
   }
   const row=await env.DB.prepare('SELECT revision,record FROM snapshot WHERE slot=1').first()
   if(!row)return respond(204,null)
   const etag='"kedu-'+await hashText(row.record)+'"'
   const record=snapshot(JSON.parse(row.record));if(['sample','qa-feed'].includes(record.stream)||record.revision!==row.revision)return err(503)
   if(h.get('if-none-match')===etag)return respond(304,null,{ETag:etag})
   return respond(200,record,{ETag:etag})
  }catch{return err(503)}
 }}
}
