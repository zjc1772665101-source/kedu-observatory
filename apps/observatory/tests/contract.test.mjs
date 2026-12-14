import {strict as assert} from 'node:assert'
import test from 'node:test'
import {snapshot,advance,stateOf,eventKey} from '../src/contract.mjs'
import {examples} from '../src/examples.mjs'
import {checkpoint} from '../adapter/checkpoints.mjs'
const sample=()=>snapshot(examples())
const change=(fn,v=sample())=>{const n=structuredClone(v);n.revision++;fn(n);return advance(v,snapshot(n))}
const options={day:'2026-05-01',total:5,observedAt:'2026-05-02T01:00:00Z',revision:1}
test('canonical roundtrip, seven useful scenarios, cross-task ID namespace',()=>{
 const record=sample();assert.deepEqual(record,snapshot(record));assert.equal(record.tasks.length,7)
 assert.equal(new Set(record.events.map(eventKey)).size,record.events.length);assert.ok(record.events.some(e=>e.id==='e1'&&e.taskId==='demo'))
 assert.deepEqual(advance(record,record),record)
})
test('issued ≠ started; requested model ≠ verified model; retry remains inspectable',()=>{
 const v=sample(),t=v.tasks.find(t=>t.id==='research')
 assert.equal(t.phase,'requested');assert.equal(t.actor.confirmed,'');assert.equal(t.actor.proof,null)
 assert.equal(v.events.filter(e=>e.taskId==='audio'&&e.kind==='error').length,1)
 assert.ok(v.events.find(e=>e.kind==='recover').attempt===2)
})
test('unknown counters and missing proof do not become zero / green',()=>{
 const onlySave=checkpoint('16:00:05Z persisted 5',options)
 assert.equal(onlySave.tasks[0].progress.made,null)
 assert.equal(onlySave.tasks[0].phase,'unknown')
 const onlyMake=checkpoint('16:00:04Z progress 0 5 5',options)
 assert.equal(onlyMake.tasks[0].progress.saved,null)
 assert.equal(stateOf(onlyMake.tasks[0],Date.parse(options.observedAt)).waitingForProof,true)
})
test('same second updates, duplicate checkpoints and across-midnight observed counters',()=>{
 const log='23:59:59Z progress 2 5 3\n00:00:05Z persisted 4\n00:00:05Z persisted 5\n00:00:05Z persisted 5'
 const v=checkpoint(log,options)
 assert.equal(v.events.length,3);assert.equal(v.events[0].at,'2026-05-02T00:00:05.000Z')
 assert.equal(v.tasks[0].progress.saved,5)
 assert.equal(stateOf(v.tasks[0],Date.parse(v.observedAt)).finished,false)
 assert.throws(()=>checkpoint('10:00:06Z progress 0 4 4\n10:00:05Z persisted 4',options),/COUNTER_ORDER/)
})
test('separate independent count, export indices, acceptance & actual shutdown proof',()=>{
 const log='16:00:05Z progress 0 5 5\n16:00:06Z persisted 5'
 const stamp=(source,sec)=>({source,at:'2026-05-01T16:00:'+sec+'Z'})
 const extras={...options,verification:{...stamp('storage',10),count:5},chapters:{...stamp('storage',11),ids:Array.from({length:11},(_,i)=>i)},resource:{...stamp('service',13),state:'active'},acceptance:{...stamp('reviewer',12),by:'复核者'}}
 const task=checkpoint(log,extras).tasks[0]
 assert.equal(task.phase,'accepted');assert.equal(stateOf(task,Date.now()).finished,false)
 extras.resource.state='released';assert.equal(stateOf(checkpoint(log,extras).tasks[0],Date.now()).finished,true)
 extras.chapters.ids[10]=0;assert.throws(()=>checkpoint(log,extras),/CHAPTER_DUPLICATE/)
 extras.chapters.ids.pop();assert.throws(()=>checkpoint(log,extras),/INCOMPLETE_OUTPUTS/)
})
test('rolled-back totals, spoofed arrays, replayed terminal state and removed evidence fail',()=>{
 assert.throws(()=>change(n=>n.tasks[0].progress.total=46),/COUNT_ROLLBACK/)
 assert.throws(()=>change(n=>n.tasks[0].progress.total=null),/COUNT_ROLLBACK/)
 assert.throws(()=>change(n=>n.tasks[6].phase=['accepted']))
 assert.throws(()=>change(n=>n.tasks[6].phase='running'),/TERMINAL_REPLAY/)
 assert.throws(()=>change(n=>n.tasks[6].resources[0].state='active'),/RESOURCE_ROLLBACK/)
 assert.throws(()=>change(n=>n.tasks[0].resources[0].mustRelease=false),/RESOURCE_ROLLBACK/)
 assert.throws(()=>change(n=>n.tasks[6].evidence=[]),/REVIEW_PROOF/)
 assert.throws(()=>change(n=>n.tasks[6].progress.saved=17),/ACCEPTANCE/)
 assert.throws(()=>change(n=>n.events.shift()),/HISTORY_LOST/)
 assert.throws(()=>change(n=>n.events[1].text='覆写历史'),/HISTORY_LOST/)
})
test('clock, source staleness, active heartbeat without progress, independent events',()=>{
 const v=sample(),at=Date.parse(v.observedAt),t=v.tasks[0]
 assert.equal(stateOf(t,at).stale,false)
 assert.equal(stateOf(t,at+600000).stale,true)
 assert.equal(stateOf({...t,progressAt:new Date(at-600000).toISOString()},at).noMovement,true)
 assert.throws(()=>change(n=>n.observedAt='2000-01-01T00:00:00Z'))
 assert.throws(()=>change(n=>n.observedAt='2039-01-01T00:00:00Z'))
})
test('events arriving out of order sort by timestamp; duplicates must match exactly',()=>{
 const v=sample();v.events.reverse();v.events.push({...v.events[1]})
 assert.deepEqual(snapshot(v),sample());v.events.at(-1).text='冲突';assert.throws(()=>snapshot(v),/EVENT_CONFLICT/)
})
test('trust boundaries strip unlisted secrets and reject unsafe text',()=>{
 const v=sample();v.raw='never-return';v.tasks[1].cookie='never-return';v.events[2].rawLog='never-return'
 assert.ok(!JSON.stringify(snapshot(v)).includes('never-return'))
 for(const x of ['<style>','account@example.invalid','https://example.invalid','/tmp/proof.json','token=abc','C:\\work\\check','127.0.0.1','13800138000','Bearer word','密钥：xxx','ＡＰＩ＿ＫＥＹ: foo','sk-123abcdefghijk','bad\u202etrace']){
   const y=sample();y.tasks[0].title=x;assert.throws(()=>snapshot(y),/UNSAFE_TEXT/,x)
 }
})
test('counter output stream never includes ignored suffixes or non-counter lines',()=>{
 const v=checkpoint('16:00:05Z progress 0 5 5 OPAQUE-PRIVATE\\work\nopaque unrelated line\n16:00:05Z persisted 4',options)
 assert.ok(!JSON.stringify(v).includes('OPAQUE'));assert.ok(!JSON.stringify(v).includes('unrelated'))
})
