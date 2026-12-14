/*
 * 刻度 · transport contract v1. Only this allow-list can cross the network.
 * A revision is a full observation window. Events are NOT allowed to modify task state.
 * Keep this module free of DOM/Worker specifics for producer/client parity.
 */
export const phases={requested:'已发起',starting:'启动中',running:'运行中',blocked:'阻塞',review:'待验收',accepted:'验收完成',failed:'失败',cancelled:'已取消',unknown:'状态未知'}
export const kinds={request:'发起',start:'启动',progress:'进展',persist:'保存',warn:'提醒',error:'异常',retry:'重试',recover:'已恢复',verify:'验收',release:'释放资源',cancel:'取消',note:'记录'}
export const sources={coordinator:'任务协调',agent:'执行者',service:'服务状态',monitor:'采集器',storage:'持久化',reviewer:'独立验收',owner:'用户确认'}
export const resourceStates={pending:'等资源',active:'占用中',releasing:'释放中',released:'已释放',unknown:'未确认'}
export const terminal=new Set(['accepted','cancelled'])
export const maxBytes=1_200_000
export function ensure(ok,code='INVALID'){if(!ok)throw new Error(code)}
function obj(o){ensure(o&&typeof o==='object'&&!Array.isArray(o));return o}
function arr(a,max=128){ensure(Array.isArray(a)&&a.length<=max);return a}
function nat(v,min=0,max=1e10){ensure(Number.isSafeInteger(v)&&v>=min&&v<=max);return v}
function bool(v){ensure(typeof v==='boolean');return v}
function num(v){ensure(v===null||v===undefined||(typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1e10));return v??null}
function one(v,choices){ensure(typeof v==='string'&&Object.hasOwn(choices,v));return v}
function date(v,limit=Infinity){
 ensure(typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(v),'TIME')
 const t=Date.parse(v);ensure(Number.isFinite(t)&&t<=limit&&new Date(t).toISOString().replace('.000Z','Z')===v.replace('.000Z','Z'),'TIME')
 return new Date(t).toISOString()
}
const unsafe=/(?:[<>\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\u200b-\u200f]|\b(?:https?|ftp|file|ssh|data|javascript):|\/\/|(?:\b|[\\/])(?:home|users?|root|tmp|mnt|content|etc|var|workspace|private|srv|opt|proc|run)[\\/]|[a-z]:[\\/]|[\\/][._\w-]+[\\/]|[\\]|[\w.%+-]+@[\w.-]+|(?:\b(?:authorization|bearer|session(?:id)?|token|password|passwd|secret|cookie|api[-_ ]?key|client[-_]secret|private[-_]key|x-amz-signature|access[-_]?key|auth[-_]?token)\b)|(?:sk-|gh[pousr]_|github_pat_|AIza|AKIA|ASIA|xox[baprs]-|eyJ[a-zA-Z0-9_-]+\.|ya29\.)[a-zA-Z0-9._-]{6,}|[a-zA-Z0-9_+=-]{44,}|(?:\d[ -]?){11,}|\b(?:\d{1,3}\.){3}\d{1,3}\b|口令|密钥|密码|令牌)/i
function label(v,max=110,optional=false){
 if((v===undefined||v===null||v==='')&&optional)return ''
 ensure(typeof v==='string'&&v.length<=max&&v.trim().length>0&&!unsafe.test(v.normalize('NFKC')),'UNSAFE_TEXT')
 return v.trim()
}
function ident(v){ensure(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,39}$/.test(label(v,40)),'ID');return v}
function unique(a,key=x=>x){ensure(new Set(a.map(key)).size===a.length,'DUPLICATE');return a}
function stamped(o,limit){return {source:one(o.source,sources),at:date(o.at,limit)}}
function attempt(o){return nat(o??1,1,99999)}
function runner(a,limit){
 obj(a)
 const asked=label(a.requested,75,true),actual=label(a.confirmed,75,true)
 const modelProof=actual?stamped(obj(a.proof),limit):null
 ensure(!actual||['service','monitor','owner'].includes(modelProof.source),'MODEL_PROOF')
 return {name:label(a.name,55),role:label(a.role,50,true),requested:asked,confirmed:actual,proof:modelProof}
}
function counters(p){
 if(p===null||p===undefined)return null
 obj(p)
 const made=p.made===null?null:nat(p.made),total=p.total==null?null:nat(p.total,1),saved=p.saved==null?null:nat(p.saved)
 const needsSave=bool(p.needsSave??(saved!==null))
 const previousMade=p.previousMade==null?null:nat(p.previousMade)
 if(previousMade!==null)ensure(made===null&&saved!==null&&previousMade<saved,'ASYNC_COUNTERS')
 ensure((total===null||((made===null||made<=total)&&(saved===null||saved<=total)))&&(made===null||saved===null||saved<=made)&&(needsSave||saved===null),'COUNTS')
 return {made,total,saved,needsSave,unit:label(p.unit,10),...(previousMade!==null?{previousMade}:{})}
}
function resource(r,limit){
 obj(r)
 const state=one(r.state,resourceStates),proof=stamped(r,limit)
 const rate=num(r.rate),used=num(r.used)
 if(state==='released')ensure(['service','monitor','owner'].includes(proof.source),'RELEASE_PROOF')
 return {id:ident(r.id),name:label(r.name,45),state,rate,used,unit:(rate!=null||used!=null)?label(r.unit,12):'',mustRelease:bool(r.mustRelease??true),...proof}
}
function step(s,limit){
 obj(s)
 const updatedAt=date(s.updatedAt,limit),depends=unique(arr(s.depends??[],16).map(ident))
 return {id:ident(s.id),name:label(s.name,64),phase:one(s.phase,phases),actor:runner(s.actor,Date.parse(updatedAt)),updatedAt,depends,attempt:attempt(s.attempt),note:label(s.note,150,true)}
}
function milestone(m,limit){
 obj(m)
 const count=nat(m.count),total=nat(m.total,1)
 ensure(count<=total,'MILESTONE_COUNT')
 const indices=m.indices==null?null:unique(arr(m.indices,1000).map(i=>nat(i,0,total-1))).sort((a,b)=>a-b)
 if(indices)ensure(indices.length===count,'MILESTONE_INDEX_COUNT')
 const st=stamped(m,limit)
 ensure(['storage','reviewer','monitor','service','owner'].includes(st.source),'MILESTONE_SOURCE')
 return {id:ident(m.id),name:label(m.name,36),count,total,unit:label(m.unit,10),indices,...st}
}
function task(t,limit){
 obj(t)
 const updatedAt=date(t.updatedAt,limit),cap=Date.parse(updatedAt)
 const confirmedAt=t.confirmedAt?date(t.confirmedAt,cap):null
 const progressAt=t.progressAt?date(t.progressAt,cap):null
 const actor=runner(t.actor,cap)
 const resources=unique(arr(t.resources??[],16).map(r=>resource(r,cap)),r=>r.id)
 const steps=unique(arr(t.steps??[],64).map(s=>step(s,cap)),s=>s.id)
 const milestones=unique(arr(t.milestones??[],24).map(m=>milestone(m,cap)),m=>m.id)
 const evidence=unique(arr(t.evidence??[],40).map(e=>({id:ident(obj(e).id),label:label(e.label,100),detail:label(e.detail,180,true),...stamped(e,cap)})),e=>e.id)
 const stepMap=new Map(steps.map(s=>[s.id,s]))
 const checked=new Set()
 function visit(id,seen){ensure(stepMap.has(id)&&!seen.has(id),'DEPENDENCY');if(checked.has(id))return
  const stack=new Set(seen);stack.add(id);for(const d of stepMap.get(id).depends)visit(d,stack);checked.add(id)}
 for(const s of steps)visit(s.id,new Set())
 const phase=one(t.phase,phases),progress=counters(t.progress)
 const check=t.acceptance==null?null:{by:label(obj(t.acceptance).by,50),proofId:ident(t.acceptance.proofId)}
 const proof=check?evidence.find(e=>e.id===check.proofId):null
 if(check)ensure(proof&&['reviewer','owner'].includes(proof.source)&&check.by!==actor.name,'REVIEW_PROOF')
 if(phase==='accepted'){
  ensure(check&&milestones.every(m=>m.count===m.total)&&steps.every(s=>s.phase==='accepted')&&(!progress||(progress.made!==null&&(progress.total===null||progress.made===progress.total)&&(!progress.needsSave||progress.saved===progress.made))),'ACCEPTANCE')
 }
 return {id:ident(t.id),title:label(t.title,130),group:label(t.group,42),phase,source:one(t.source,sources),updatedAt,confirmedAt,progressAt,
  actor,attempt:attempt(t.attempt),note:label(t.note,240,true),next:label(t.next,180,true),staleAfter:nat(t.staleAfter??300,5,604800),
  progress,steps,resources,evidence,milestones,acceptance:check}
}
export function eventKey(e){return [e.taskId,e.source,e.id].join(':')}
export function snapshot(v,now=Date.now()){
 obj(v);ensure(v.schema===1,'SCHEMA')
 const stream=ident(v.stream),revision=nat(v.revision,1,Number.MAX_SAFE_INTEGER)
 const observedAt=date(v.observedAt,now+60_000),limit=Date.parse(observedAt)
 const tasks=unique(arr(v.tasks,100).map(t=>task(t,limit)),t=>t.id)
 const map=new Map(tasks.map(t=>[t.id,t]))
 const events=[],seen=new Map(),seqs=new Set()
 for(const e of arr(v.events,2500)){
  const taskId=ident(obj(e).taskId),t=map.get(taskId);ensure(t,'TASK')
  const stepId=e.stepId?ident(e.stepId):null
  ensure(!stepId||t.steps.some(s=>s.id===stepId),'STEP')
  const ob={id:ident(e.id),taskId,stepId,seq:nat(e.seq,1,Number.MAX_SAFE_INTEGER),...stamped(e,Date.parse(t.updatedAt)),actor:label(e.actor,55),kind:one(e.kind,kinds),attempt:attempt(e.attempt),text:label(e.text,225)}
  const key=eventKey(ob),seqKey=[taskId,ob.seq].join(':')
  if(seen.has(key)){ensure(seen.get(key)===JSON.stringify(ob),'EVENT_CONFLICT');continue}
  ensure(!seqs.has(seqKey),'SEQ_CONFLICT');seqs.add(seqKey);seen.set(key,JSON.stringify(ob));events.push(ob)
 }
 events.sort((a,b)=>b.at.localeCompare(a.at)||b.seq-a.seq||a.taskId.localeCompare(b.taskId))
 const result={schema:1,stream,revision,observedAt,tasks,events}
 ensure(new TextEncoder().encode(JSON.stringify(result)).length<=maxBytes,'TOO_LARGE');return result
}
export function advance(old,next){
 if(!old)return next
 ensure(next.stream===old.stream,'STREAM_CHANGED')
 if(next.revision===old.revision){ensure(JSON.stringify(next)===JSON.stringify(old),'REVISION_CONFLICT');return old}
 ensure(next.revision>old.revision&&next.observedAt>=old.observedAt,'ROLLBACK')
 const incoming=new Map(next.tasks.map(t=>[t.id,t]))
 for(const was of old.tasks){
  const t=incoming.get(was.id);ensure(t,'TASK_REMOVED')
  ensure(t.updatedAt>=was.updatedAt&&t.attempt>=was.attempt,'TASK_ROLLBACK')
  if(terminal.has(was.phase))ensure(t.phase===was.phase&&t.attempt===was.attempt,'TERMINAL_REPLAY')
  if(was.progressAt&&was.attempt===t.attempt)ensure(t.progressAt&&t.progressAt>=was.progressAt,'PROGRESS_ROLLBACK')
  if(was.confirmedAt)ensure(t.confirmedAt&&t.confirmedAt>=was.confirmedAt,'HEARTBEAT_ROLLBACK')
  if(was.phase==='failed'&&!['failed','cancelled'].includes(t.phase))ensure(t.attempt>was.attempt,'RETRY_REQUIRED')
  if(t.attempt===was.attempt&&was.progress){
   ensure(t.progress&&(was.progress.total===null||(t.progress.total!==null&&t.progress.total>=was.progress.total))&&t.progress.unit===was.progress.unit&&((t.progress.made??t.progress.previousMade??-1)>=(was.progress.made??was.progress.previousMade??-1))&&(t.progress.saved??-1)>=(was.progress.saved??-1)&&(!was.progress.needsSave||t.progress.needsSave),'COUNT_ROLLBACK')
  }
  if(was.attempt===t.attempt)for(const a of was.milestones??[]){
   const b=t.milestones.find(m=>m.id===a.id)
   ensure(b&&b.at>=a.at&&b.count>=a.count&&b.total>=a.total&&a.unit===b.unit,'MILESTONE_ROLLBACK')
   if(a.indices){const keep=new Set(b.indices||[]);ensure(a.indices.every(i=>keep.has(i)),'MILESTONE_LOST')}
  }
  for(const a of was.resources){
   const b=t.resources.find(r=>r.id===a.id);ensure(b&&b.at>=a.at&&(!a.mustRelease||b.mustRelease)&&(a.state!=='released'||b.state==='released'),'RESOURCE_ROLLBACK')
  }
  for(const a of was.steps){
   const b=t.steps.find(s=>s.id===a.id);ensure(b&&b.updatedAt>=a.updatedAt&&b.attempt>=a.attempt,'STEP_ROLLBACK')
   if(a.phase==='failed'&&b.attempt===a.attempt)ensure(['failed','cancelled'].includes(b.phase),'STEP_RETRY_REQUIRED')
   if(terminal.has(a.phase)&&b.attempt===a.attempt)ensure(b.phase===a.phase,'STEP_TERMINAL')
  }
 }
 const mapped=new Map(next.events.map(e=>[eventKey(e),JSON.stringify(e)]))
 for(const e of old.events)ensure(mapped.get(eventKey(e))===JSON.stringify(e),'HISTORY_LOST')
 return next
}
export function stateOf(t,now){
 // A passive receipt may move the record date, not the producer's freshness.
 const daily=t.group==='协作任务'&&t.id?.startsWith('dot-')
 const shadow=daily&&t.source!=='monitor'&&t.evidence?.length&&(t.source!==t.evidence.at(-1).source||t.evidence.at(-1).at!==t.updatedAt)
 const prior=shadow?(t.evidence.findLast(e=>e.source===t.source)??t.evidence[0])?.at:null
 const check=Date.parse(t.confirmedAt??prior??t.updatedAt)
 const fresh=daily&&t.progressAt?Math.max(check,Date.parse(t.progressAt)):check
 const stale=!terminal.has(t.phase)&&now-fresh>t.staleAfter*1000
 const outstanding=t.resources.filter(r=>r.mustRelease&&r.state!=='released')
 const ended=terminal.has(t.phase)
 const unclosed=ended&&outstanding.length>0
 const blocked=t.steps.find(s=>['failed','blocked'].includes(s.phase))
 const needsSave=t.progress?.needsSave&&t.progress.made!==null&&t.progress.saved!==null&&t.progress.saved<t.progress.made
 const waitingForProof=t.progress?.needsSave&&t.progress.saved===null
 const noMovement=Boolean(!stale&&t.phase==='running'&&t.progressAt&&now-Date.parse(t.progressAt)>t.staleAfter*1000)
 const needsAttention=Boolean(waitingForProof||noMovement||t.progress?.made===null||stale||unclosed||blocked||['failed','blocked','unknown','review'].includes(t.phase)||(needsSave&&t.progress.total===t.progress.made))
 return {stale,unclosed,blocked,needsSave,waitingForProof,noMovement,needsAttention,ended,finished:t.phase==='accepted'&&!unclosed,outstanding}
}
