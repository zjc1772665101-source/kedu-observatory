/**
 * Narrow, signed events; no raw Activity, logs, user IDs, model claims or URLs.
 * This module is shared between the off-page producer and the Worker ONLY.
 */
import {snapshot,advance,terminal,phases,ensure} from './contract.mjs'
const pulseRoles={
 coordinator:['任务协调','协调与跟进','coordinator'],
 implementer:['执行代理','受派执行','agent'],
 reviewer:['独立复核','交叉验收','reviewer'],
 owner:['本人确认','使用者验收','owner'],
 service:['计算服务','服务回执','service'],
 collector:['活动记录','状态采集','monitor']
}
const pulseStages={
 activity:'协作记录',received:'需求登记',dispatch:'发起委派',started:'启动确认',baseline:'基线核对',research:'调研',design:'设计',
 build:'实现',integration:'联调',testing:'测试',check:'进展核对',review:'验收',fix:'修复',retry:'重试',
 release:'发布',readback:'回读核对',delivery:'交付',cleanup:'收尾',paused:'暂缓',cancelled:'取消'
}
const pulseIssues={access:'需要授权',login:'需要登录',input:'缺少材料',timeout:'等候超时',network:'连接中断',startup:'未能启动',quota:'额度或资源不足',test:'未通过检查',platform:'平台暂不可用',upstream:'上游未就绪',other:'等待进一步核对'}
const pulseNext={
 requested:'等执行者确认，未收到回执前不当作已启动。',starting:'核对实际启动结果。',running:'等待下一条有依据的检查点。',
 blocked:'解除阻塞后核对恢复结果。',failed:'核对失败原因；重试时另记尝试次数。',review:'等待独立验收或本人确认。',
 accepted:'已记录验收回执。',cancelled:'已记录取消，不再追踪本次尝试。',unknown:'等待有依据的新状态。'
}
const substantiveStages=new Set(['started','baseline','research','design','build','integration','testing','fix','retry','release','delivery'])
const pulseFields=['task','title','id','phase','role','at','stage','reason','attempt']
export function pulseInput(raw){
 ensure(raw&&typeof raw==='object'&&!Array.isArray(raw)&&Object.keys(raw).every(k=>pulseFields.includes(k)),'FIELDS')
 const {task,title,id,phase,role,at,stage,reason,attempt=1}=raw
 ensure(typeof task==='string'&&/^[a-z][a-z0-9-]{0,26}$/.test(task)&&typeof id==='string'&&/^[a-z][a-z0-9-]{0,14}$/.test(id),'ALIAS')
 ensure(!/\d{10,}/.test(task+':'+id),'ALIAS')
 ensure(typeof title==='string'&&title===title.trim()&&/^[\p{Script=Han}A-Za-z0-9 ·（）()_.-]{2,36}$/u.test(title),'TITLE')
 for(const [x,set] of [[phase,phases],[role,pulseRoles],[stage,pulseStages]])ensure(typeof x==='string'&&Object.hasOwn(set,x),'ENUM')
 if(['failed','blocked'].includes(phase))ensure(typeof reason==='string'&&Object.hasOwn(pulseIssues,reason),'REASON')
 else ensure(!Object.hasOwn(raw,'reason'),'REASON')
 ensure(Number.isSafeInteger(attempt)&&attempt>=1&&attempt<=99999,'ATTEMPT')
 ensure(typeof at==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(at)&&Number.isFinite(Date.parse(at))&&new Date(at).toISOString().replace('.000Z','Z')===at.replace('.000Z','Z'),'TIME')
 ensure(phase!=='accepted'||(['owner','reviewer'].includes(role)&&stage==='review'),'PROOF')
 ensure((phase==='cancelled')===(stage==='cancelled'),'CANCEL')
 ensure(!['requested','starting'].includes(phase)||['received','dispatch','retry','check','started'].includes(stage),'STAGE')
 ensure(stage!=='retry'||attempt>1,'RETRY')
 const [name,roleName,source]=pulseRoles[role]
 ensure(stage!=='activity'||(role==='collector'&&['running','unknown','review'].includes(phase)),'ACTIVITY')
 const note=stage==='activity'?({running:'来源标记为进行中，未单独确认执行者状态。',unknown:'来源标记为需要关注，实际卡点尚未核实。',review:'来源标记为已完成，尚未收到独立验收回执。'})[phase]:pulseStages[stage]+' · '+phases[phase]+(reason?'：'+pulseIssues[reason]:'')
 const t={id:'dot-'+task,title,group:'协作任务',phase,actor:{name,role:roleName},source,attempt,updatedAt:at,staleAfter:2100,note,next:pulseNext[phase]}
 if(phase!=='accepted')snapshot({schema:1,stream:'counter-feed',revision:1,observedAt:at,tasks:[t],events:[]},Date.parse(at))
 else snapshot({schema:1,stream:'counter-feed',revision:1,observedAt:at,tasks:[{...t,phase:'review'}],events:[]},Date.parse(at))
 return t
}
function pulseMatch(record,t,prefix,full){
 const same=record?.events.find(e=>e.taskId===t.id&&e.id.startsWith(prefix))
 if(!same)return null
 ensure(same.id===full,'ID_COLLISION')
 return same
}
export async function pulseFingerprint(body,id){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body))
 // Only letters, so a digest can never look like a phone number in v1 labels.
 const bits=[...new Uint8Array(bytes).slice(0,11)].map(n=>String.fromCharCode(97+(n>>4),97+(n&15))).join('')

 // Never alter caller IDs, raw bytes or their validation. The legacy [a-p]
 // suffix cannot contain q. Escape only a k in a credential-shaped digest.
 // Keep the lookahead non-consuming: akiakia... may overlap.
 const suffix=bits.replace(/ak(?=ia[a-p]{6})/g,'aq')
 return {prefix:id+'.',full:id+'.'+suffix}
}
function appendEvidence(priorEvidence,proof,keepSource){
 const keep=(priorEvidence||[]).filter(e=>e.id!==proof.id)
 keep.push(proof)
 // Keep within the v1 40-proof cap while preserving earliest anchor and most recent checkpoints.
 if(keep.length<=40)return keep
 const tail=keep.slice(-39)
 // Preserve the anchor and the last attributed evidence if Activity floods the tail.
 const actor=keepSource&&keep.findLast(e=>e.source===keepSource)
 if(actor&&actor!==keep[0]&&!tail.includes(actor))tail[0]=actor
 return [keep[0],...tail]
}
export function pulseMerge(previous,raw,t,key,now,readOnly=false,sourceOnly=false,signedActor=false){
 const prior=previous?.tasks.find(x=>x.id===t.id),stamp=Date.parse(raw.at)
 ensure(!previous||previous.stream==='counter-feed','STREAM_CHANGED')
 const duplicate=pulseMatch(previous,t,key.prefix,key.full)
 if(duplicate)return {record:previous,task:prior,event:duplicate,duplicate:true}
 if(readOnly)return null
 ensure(stamp<=now+60000&&stamp>=now-7*86400000,'STALE_EVIDENCE')
 const repeat=prior&&t.attempt!==prior.attempt
 // The legacy owner summary and signed roles may commit in either order.
 // Never let the passive source claim a role's submission. Keep source
 // time per producer; a late frame must still be strictly newer on its own lane.
 const daily=/^act-[a-p]{22}$/.test(raw.task)
 const monitor=raw.stage==='activity'&&t.source==='monitor'
 let interleaved=false
 if(prior){
  ensure(prior.title===t.title&&prior.group==='协作任务'&&!terminal.has(prior.phase),'IMMUTABLE')
  if(stamp<=Date.parse(prior.updatedAt)){
   ensure(!repeat&&daily&&stamp>=now-80000&&(signedActor||monitor&&prior.source!=='monitor'),'OUT_OF_ORDER')
   const events=previous.events.filter(e=>e.taskId===t.id&&e.attempt===t.attempt)
   ensure(events.some(e=>(e.source==='monitor')!==monitor&&e.at===prior.updatedAt),'OUT_OF_ORDER')
   ensure(!events.some(e=>(e.source==='monitor')===monitor&&Date.parse(e.at)>=stamp),'OUT_OF_ORDER')
   interleaved=true
  }
  if(repeat)ensure(t.attempt===prior.attempt+1&&['failed','blocked'].includes(prior.phase)&&raw.stage==='retry'&&['requested','starting','running'].includes(t.phase),'RETRY')
  else ensure(raw.stage!=='retry'&&(prior.phase!=='failed'||['failed','cancelled'].includes(t.phase)),'RETRY')
  if(t.phase==='requested'&&!repeat)ensure(prior.phase==='requested','REQUEST_ROLLBACK')
  if(t.phase==='starting'&&!repeat)ensure(['requested','starting'].includes(prior.phase),'START_ROLLBACK')
 }else ensure(t.attempt===1&&!['accepted','cancelled'].includes(t.phase),'START')
 const actor=t.actor.name,source=t.source
 const rows=(previous?.events??[]).filter(e=>e.taskId===t.id)
 const seq=rows.reduce((n,e)=>Math.max(n,e.seq),0)+1
 // A start request, a source record and a check are observations, never progress or recovery.
 const observation=t.phase==='running'&&['received','activity','check','dispatch','readback'].includes(raw.stage)
 const kind=repeat?'retry':observation?'note':prior?.phase==='blocked'&&t.phase==='running'?'recover':
  ({requested:'request',starting:'start',running:raw.stage==='started'?'start':'progress',failed:'error',blocked:'warn',review:'note',accepted:'verify',cancelled:'cancel',unknown:'note'})[t.phase]
 const event={id:key.full,seq,at:raw.at,actor,taskId:t.id,kind,source,attempt:t.attempt,text:t.note}
 // Preserve chronological evidence chain (cp-<seq>) instead of overwriting a single checkpoint.
 const proof={id:'cp-'+seq,at:raw.at,source,label:t.note,detail:'第 '+seq+' 条检查点（'+pulseStages[raw.stage]+'），由'+actor+'确认。'}
 // Distinguish heartbeat/check confirmation from substantive movement for noMovement detection.
 const isSubstantive=substantiveStages.has(raw.stage)&&['running','review','accepted'].includes(t.phase)
 const progressAt=isSubstantive?raw.at:(!repeat&&prior?.progressAt?prior.progressAt:null)
 const confirmedAt=raw.stage==='check'?raw.at:(prior?.confirmedAt??null)
 // A weaker observation is evidence in the timeline, not authority to wake a
 // submitted attempt or to turn 'waiting for login' into 'running'. Collector-
 // only tasks still follow the activity source, including upstream submission.
 const hold=prior&&!repeat&&prior.source!=='monitor'&&(
   raw.stage==='activity'&&(sourceOnly||daily||t.phase!=='review'||['blocked','review'].includes(prior.phase))||
   ['check','readback'].includes(raw.stage)&&t.phase==='running'&&['blocked','review','running','starting'].includes(prior.phase))
 const base={...(hold?prior:t),updatedAt:interleaved?prior.updatedAt:t.updatedAt}
 const updated={...base,...(confirmedAt?{confirmedAt}:{}),...(progressAt?{progressAt}:{}),evidence:appendEvidence(prior?.evidence,proof,hold?prior.source:null)}
 if(t.phase==='accepted'){
  ensure(prior?.phase==='review'&&prior.actor.name!==actor,'PROOF')
  updated.actor=prior.actor;updated.acceptance={by:actor,proofId:proof.id}
 }
 const tasks=[updated,...(previous?.tasks??[]).filter(other=>other.id!==t.id)]
 const observedAt=new Date(Math.max(now,stamp,previous?Date.parse(previous.observedAt):0)).toISOString()
 const record=snapshot({schema:1,stream:'counter-feed',revision:(previous?.revision??0)+1,observedAt,tasks,events:[...(previous?.events??[]),event]},now)
 return {record:advance(previous,record),task:updated,event,duplicate:false}
}
export async function pulseMac(key,text){
 const u=new TextEncoder(),k=await crypto.subtle.importKey('raw',u.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign'])
 return [...new Uint8Array(await crypto.subtle.sign('HMAC',k,u.encode(text)))].map(v=>v.toString(16).padStart(2,'0')).join('')
}
export async function pulseSignature(key,path,at,body){
 const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body)))].map(v=>v.toString(16).padStart(2,'0')).join('')
 return pulseMac(key,'POST\n'+path+'\n'+at+'\n'+hash)
}
