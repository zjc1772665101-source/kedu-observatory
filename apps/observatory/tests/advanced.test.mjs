import test from 'node:test'
import assert from 'node:assert/strict'
import {assemble} from '../adapter/assemble.mjs'
import {checkpoint} from '../adapter/checkpoints.mjs'
import {examples} from '../src/examples.mjs'
import {snapshot,stateOf,advance} from '../src/contract.mjs'
const day='2026-05-01'
const now='2026-05-01T17:00:00Z'
const late='2026-05-01T17:30:00Z'
const meta=(revision=1,observedAt=now)=>({revision,observedAt,stream:'board'})
const sheet=(s,revision=1,observedAt=now,more={})=>checkpoint(s,{day,total:64,observedAt,revision,...more})
const head='16:59:30Z progress 53 61 8\n16:59:32Z persisted 60'
const tail=head+'\n16:59:35Z persisted 63'
test('two counters may arrive independently; retain last measured lower bound, recover on newer evidence',()=>{
 const a=sheet(head),b=advance(a,sheet(tail,2))
 assert.deepEqual(b.tasks[0].progress,{made:null,saved:63,total:64,needsSave:true,unit:'段',previousMade:61})
 assert.equal(b.tasks[0].phase,'unknown')
 assert.ok(b.tasks[0].evidence.some(e=>e.detail.includes('61')))
 assert.equal(advance(b,sheet(tail+'\n16:59:40Z progress 61 64 3',3)).tasks[0].progress.made,64)
 const missing=structuredClone(b);missing.revision++;delete missing.tasks[0].progress.previousMade
 assert.throws(()=>advance(b,snapshot(missing)),/COUNT_ROLLBACK/)
})
test('UTC proof required; chapter count and membership cannot retreat silently',()=>{
 const mk=(ids,at='2026-05-01T16:59:58Z',n=1)=>sheet(head,n,now,{chapters:{ids,source:'monitor',at}})
 assert.throws(()=>mk([0],'2026-05-01T16:59:58'),/STAMP/)
 const a=mk([0,1,4,7,8,10])
 assert.throws(()=>advance(a,mk([0,1],undefined,2)),/MILESTONE_ROLLBACK/)
 assert.throws(()=>advance(a,mk([0,1,2,4,7,8],undefined,2)),/MILESTONE_LOST/)
 assert.equal(advance(a,mk([0,1,2,4,7,8,10],undefined,2)).tasks[0].milestones[0].count,7)
})
test('two tasks share local IDs, but not history or freshness; preserving an absent source never refreshes it',()=>{
 const one=assemble(null,{worker:sheet(head),voice:sheet(head)},meta())
 assert.equal(one.record.tasks.length,2);assert.equal(one.record.events.length,4)
 const newFeed=sheet(tail+'\n17:29:58Z progress 61 64 3',2,late)
 const two=assemble(JSON.parse(JSON.stringify(one)),{worker:newFeed},meta(2,late))
 assert.equal(two.record.events.length,6)
 for(const t of two.record.tasks){
   const old=t.id==='voice__reading'
   assert.equal(stateOf(t,Date.parse(late)).stale,old)
   assert.equal(t.progress.made,old?61:64)
   assert.equal(two.record.events.filter(e=>e.taskId===t.id).length,old?2:4)
 }
 assert.throws(()=>assemble(two,{worker:sheet(head)},meta(3,late)),/ROLLBACK/)
 assert.equal(one.record.events.length,4)
})
test('no silent sample injection, collection conflicts or hidden checkpoint edits',()=>{
 const one=assemble(null,{voice:sheet(head)},meta())
 assert.throws(()=>assemble(one,{eta:examples()},meta(2)),/NOT_A_LIVE_SOURCE/)
 assert.throws(()=>assemble(one,{voice:sheet(head)},meta()),/COLLECTION_REVISION/)
 assert.throws(()=>assemble(one,{voice:sheet(head,2,late)},meta(2,now)),/SOURCE_AFTER_COLLECTION/)
 assert.throws(()=>assemble(one,{'bad__id':sheet(head)},meta(2)),/ALIAS/)
 const altered=structuredClone(one);altered.sources.voice.tasks[0].title='替换'
 assert.throws(()=>assemble(altered,{voice:sheet(head)},meta(2)),/CHECKPOINT_MISMATCH/)
})
test('a no-count task and a counted task travel together without inventing a percentage',()=>{
 const source=snapshot({schema:1,stream:'build-runs',revision:1,observedAt:now,tasks:[{id:'compile',group:'工程',title:'兼容性核对',phase:'starting',updatedAt:now,source:'agent',actor:{name:'小组甲'}}],events:[]})
 const {record}=assemble(null,{build:source,reading:sheet(head)},meta())
 assert.equal(record.tasks.length,2);assert.equal(record.tasks.find(t=>t.id==='build__compile').progress,null)
 assert.equal(record.tasks.find(t=>t.id==='reading__reading').progress.made,61)
})
test('normal capacity for an observation window of one hundred tasks',()=>{
 const feeds=Object.fromEntries(Array.from({length:100},(_,n)=>['op-'+n,sheet(head)]))
 const {record}=assemble(null,feeds,meta())
 assert.equal(record.tasks.length,100);assert.equal(record.events.length,200)
 assert.throws(()=>assemble(null,{...feeds,another:sheet(head)},meta()),/FEED_COUNT/)
})
test('abbreviated IDs retain full digest entropy without accidental telephone-shaped digits',()=>{
 const id='annual-report-long-editing-and-review-CW'
 const f=snapshot({schema:1,stream:'staff',revision:1,observedAt:now,events:[{id:'r',seq:1,taskId:id,actor:'阿禾',source:'agent',at:now,kind:'request',text:'任务已派出'}],
   tasks:[{id,actor:{name:'阿禾'},title:'年度校对',group:'测试',updatedAt:now,source:'agent',phase:'requested'}]})
 const first=assemble(null,{northwest:f},meta())
 const item=first.record.tasks[0]
 assert.match(item.id,/^northwest__h[a-p]{23}$/)
 assert.equal(first.record.events[0].taskId,item.id)
 const next=assemble(first,{northwest:f},meta(2))
 assert.equal(next.record.tasks[0].id,item.id)
 f.tasks.push({...f.tasks[0],id:item.id.slice('northwest__'.length)})
 assert.throws(()=>assemble(null,{northwest:f},meta()),/DUPLICATE/)
})
