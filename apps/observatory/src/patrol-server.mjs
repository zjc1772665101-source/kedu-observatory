import {snapshot,ensure} from './contract.mjs'
import {pulseInput,pulseMerge,pulseFingerprint} from './pulse.mjs'

export const patrolOn=e=>e.KEDU_PATROL==='v1'&&!e.KEDU_ROOM_BINDING&&!e.KEDU_REPORT_GRANT
const seconds=()=>Math.floor(Date.now()/1000)
const validPeriod=n=>Number.isInteger(n)&&n>=60&&n<=600
const currentSnapshot=async db=>{
 const row=await db.prepare('SELECT revision,record FROM snapshot WHERE slot=1').first()
 if(!row)return null
 const s=snapshot(JSON.parse(row.record))
 ensure(s.revision===row.revision&&s.stream==='counter-feed')
 return s
}
// The snapshot CAS and enrolment share a transaction. A losing writer cannot
// arm a watch for another writer's revision. User pauses survive new reports.
export async function patrolSave(db,stmt,s,id,kind=null,period=60){
 const t=s.tasks.find(t=>t.id===id),now=seconds()
 ensure(t&&validPeriod(period))
 const at=Math.floor(Date.parse(t.updatedAt)/1000)
 const upsert=db.prepare(`INSERT INTO task_patrol(stream,task,attempt,period,phase,due,kind,reported,progress)
 SELECT ?,?,?,?,?,?,?,?,? WHERE changes()=1
 ON CONFLICT(stream,task,attempt) DO UPDATE SET
 phase=excluded.phase,
 due=CASE WHEN excluded.phase!='running' OR paused THEN NULL ELSE COALESCE(due,?+period) END,
 kind=coalesce(excluded.kind,kind),reported=coalesce(excluded.reported,reported),
 progress=coalesce(excluded.progress,progress)`).bind(s.stream,id,t.attempt,period,t.phase,t.phase==='running'?now+period:null,
 kind,kind?at:null,['progress','result'].includes(kind)?at:null,now)
 const retire=db.prepare('UPDATE task_patrol SET due=NULL,phase=? WHERE stream=? AND task=? AND attempt<? AND due IS NOT NULL AND changes()=1')
 .bind('ended',s.stream,id,t.attempt)
 const [out]=await db.batch([stmt,upsert,retire])
 return out
}
export async function patrolRead(db){
 const s=await currentSnapshot(db)
 if(!s)return {stream:'counter-feed',revision:0,records:[]}
 const rows=(await db.prepare('SELECT * FROM task_patrol WHERE stream=?').bind(s.stream).all()).results
 const records=[]
 for(const r of rows){
  const t=s.tasks.find(t=>t.id===r.task&&t.attempt===r.attempt)
  if(!t)continue
  const state=t.phase!=='running'?(t.phase==='review'?'result':t.phase==='blocked'?'blocked':'ended'):
   r.paused?'paused':'scheduled'
  records.push({id:r.task,attempt:r.attempt,generation:'patrol-v1',edit:r.edit,period:r.period,floor:60,
   state,via:'patrol',proof:r.reported?'reported':'none',kind:r.kind,reportedAt:r.reported,
   progressAt:r.progress,checkedAt:r.checked,checkedRevision:r.checked_rev,checks:r.checks,due:r.due})
 }
 return {stream:s.stream,revision:s.revision,records}
}
// The check button reads the saved record, not a second message or a
// manual policy edit. Keep report/progress, next due and pause untouched.
export async function patrolCheck(db,a){
 ensure(Object.keys(a).sort().join(' ')==='attempt generation id intent'&&a.intent==='read-now'&&a.generation==='patrol-v1')
 const s=await currentSnapshot(db),t=s?.tasks.find(x=>x.id===a.id&&x.attempt===a.attempt)
 ensure(t&&!['accepted','cancelled'].includes(t.phase))
 const at=seconds()
 const out=await db.prepare('UPDATE task_patrol SET checked=?,checked_rev=?,checks=checks+1 WHERE stream=? AND task=? AND attempt=? AND (checked IS NULL OR checked<=?) AND EXISTS(SELECT 1 FROM snapshot WHERE slot=1 AND revision=?)')
  .bind(at,s.revision,s.stream,t.id,t.attempt,at,s.revision).run()
 ensure(out.meta.changes===1)
 return {id:t.id,attempt:t.attempt,phase:t.phase,revision:s.revision,source:'saved_record',checkedAt:at}
}
export async function patrolEdit(db,a){
 const {stream,id,attempt,period,edit,generation}=a
 ensure(generation==='patrol-v1'&&stream==='counter-feed'&&Number.isSafeInteger(edit)&&Number.isSafeInteger(attempt)&&typeof id==='string'&&(period===0||validPeriod(period)))
 const out=await db.prepare(`UPDATE task_patrol SET period=coalesce(?,period),paused=?,edit=edit+1,due=?
 WHERE stream=? AND task=? AND attempt=? AND edit=? AND phase='running'`)
 .bind(period||null,period?0:1,period?seconds()+period:null,stream,id,attempt,edit).run()
 ensure(out.meta.changes===1)
 return patrolRead(db)
}
// Idle wakeups consult just the indexed due time. Only a due task causes a
// snapshot read. A check never publishes a pulse or advances the report clock.
export async function patrolTick(db,now=seconds()){
 const pending=async()=> (await db.prepare('SELECT min(due) AS at FROM task_patrol WHERE due IS NOT NULL').first()).at
 let at=await pending(),checked=0
 if(at!==null&&at<=now){
  const s=await currentSnapshot(db)
  ensure(s)
  const due=(await db.prepare('SELECT * FROM task_patrol WHERE due<=?').bind(now).all()).results
  const updates=due.map(r=>{
   const t=s.stream===r.stream&&s.tasks.find(t=>t.id===r.task&&t.attempt===r.attempt)
   const next=t?.phase==='running'?r.due+(1+Math.floor((now-r.due)/r.period))*r.period:null
   return db.prepare(`UPDATE task_patrol SET checked=?,checked_rev=?,checks=checks+1,due=?,phase=?
    WHERE stream=? AND task=? AND attempt=? AND due=? AND edit=? AND paused=0
    AND EXISTS(SELECT 1 FROM snapshot WHERE slot=1 AND revision=?)`)
    .bind(now,s.revision,next,t?.phase||'ended',r.stream,r.task,r.attempt,r.due,r.edit,s.revision)
  })
  if(updates.length)checked=(await db.batch(updates)).reduce((n,r)=>n+r.meta.changes,0)
  at=await pending()
 }
 return {checked,next:at}
}
const phasesByKind={source:'running',accepted:'running',progress:'running',blocked:'blocked',result:'review',cancelled:'cancelled'}
export async function patrolPost(db,a){
 const {task,title,event,kind,note,next,period=60}=a
 ensure(Object.hasOwn(phasesByKind,kind)&&typeof note==='string'&&note.trim()&&note.length<=100&&typeof next==='string'&&next.length<=180&&validPeriod(period))
 const key=await pulseFingerprint(JSON.stringify([task,title,event,kind,note,next,period]),event)
 for(let i=0;i<4;i++){
  const previous=await currentSnapshot(db),now=Date.now(),id='dot-'+task
  const old=previous?.tasks.find(t=>t.id===id)
  const raw={task,title,id:event,attempt:old?.attempt||1,phase:phasesByKind[kind],
   role:kind==='source'?'collector':kind==='cancelled'?'coordinator':'implementer',
   stage:({source:'activity',accepted:'received',progress:'build',blocked:'testing',result:'delivery',cancelled:'cancelled'})[kind],
   at:new Date(now).toISOString(),...(kind==='blocked'?{reason:'other'}:{})}
  const t=pulseInput(raw)
  t.note=note.trim();t.next=next.trim()
  const prior=previous?.events.find(e=>e.taskId===id&&e.id===key.full)
  if(prior)return {id,revision:previous.revision,event,at:prior.at,duplicate:true}
  ensure(!old||old.phase!=='review'||kind==='cancelled')
  ensure(kind!=='source'||!old||old.source==='monitor')
  const {record}=pulseMerge(previous,raw,t,key,now,false,true)
  const data=JSON.stringify(record)
  const stmt=previous?db.prepare('UPDATE snapshot SET revision=?,record=? WHERE slot=1 AND revision=?').bind(record.revision,data,previous.revision):
   db.prepare('INSERT OR IGNORE INTO snapshot(slot,revision,record) VALUES(1,?,?)').bind(record.revision,data)
  const result=await patrolSave(db,stmt,record,id,['source','cancelled'].includes(kind)?null:kind,period)
  if(result.meta.changes===1)return {id,revision:record.revision,event,at:raw.at,duplicate:false}
 }
 throw Error('busy')
}
export async function patrolStatus(db,task){
 const daily=await patrolRead(db),s=await currentSnapshot(db)
 ensure(s&&s.revision===daily.revision)
 const t=s.tasks.find(t=>t.id==='dot-'+task)
 ensure(t)
 return {revision:s.revision,title:t.title,phase:t.phase,note:t.note,next:t.next,latest:t.updatedAt,
  clock:daily.records.find(x=>x.id===t.id)??null}
}
