import { test } from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {snapshot,advance} from '../src/contract.mjs'
import {examples} from '../src/examples.mjs'

const source=readFileSync('src/interaction.js','utf8')
const code=source.slice(source.indexOf('function render({'),source.indexOf('function resetAll()'))
const no=()=>{}
function reply(modify=no,at={}){
 const old=snapshot({...examples(),stream:'local'})
 const next=structuredClone(old)
 next.revision++
 modify(next)
 const fresh=advance(old,snapshot(next))
 const state={selected:old.tasks[0].id,data:old,mode:'live',view:'overview',link:'ok',newIds:new Set(),logs:{},...at.state}
 const mounted=new Map(),node=id=>{if(!mounted.has(id))mounted.set(id,{scrollTop:id==='#tasks'?177:0,dataset:{}});return mounted.get(id)}
 const out=[],seen=[]
 const note=id=>()=>out.push(id)
 const ctx={state,all:()=>state.data.tasks,task:()=>state.data.tasks.find(t=>t.id===state.selected),
  $:node,expanded:{matches:true},document:{documentElement:{dataset:{historical:at.historical||'no'}}},
  observationWindow:{},TextEncoder,Motion:{update:note('motion')},Glass:{},popup:{open:false},
  clockFlags:()=>at.flags||'same',prevFlags:'same',clockDeferred:false,syncStepAge:note('age'),
  syncLine:note('status'),hero:note('hero'),detail:note('detail'),selection:note('ribbon'),
  sidebar:()=>{seen.push(state.data.revision);return 'done'},paintGlass:no,restoreAnchor:()=>note('focus'),
  Triage:{sync:note('marks')},Collab:{syncLive:note('collab'),refreshPanel:note('clocks')},
  visibleTasks:()=>state.data.tasks,routeHint:no,ops:no,blankLogs:no,revealSelection:no}
 runInNewContext(code+';setData',ctx)(fresh,at.keep!==false)
 assert.equal(state.data.revision,fresh.revision)
 assert.equal(node('#tasks').scrollTop,177)
 assert.deepEqual(seen,[fresh.revision])
 assert.ok(out.includes('ribbon')&&out.includes('status')&&out.includes('focus'))
 assert.ok(out.includes('marks')&&out.includes('collab'))
 return {out,state}
}
const newTask=v=>{
 const t=structuredClone(v.tasks[1]);t.id='new-entry'
 v.tasks.push(t);v.events.push({...v.events.find(e=>e.taskId===v.tasks[1].id),taskId:t.id})
}
test('另一个任务的进展和新任务不打断已选卡片、事件和数字按钮，独立时钟仍核对',()=>{
 for(const change of [newTask,v=>{v.tasks[1].note='新回报'},no]){
  const {out,state}=reply(change)
  assert.ok(!out.includes('hero')&&!out.includes('detail'))
  assert.ok(out.includes('age')&&out.includes('clocks'))
  if(change===newTask)assert.ok(state.newIds.has('new-entry'))
 }
})
test('同一时间补发旧事件、正文、心跳、子任务或资源发生变化，不会被无关刷新优化吞掉',()=>{
 for(const change of [
  v=>{const t=v.tasks[0],e=v.events.find(x=>x.taskId===t.id);v.events.push({...e,id:'late',seq:805,text:'补录'})},
  v=>{v.tasks[0].note='收到一项新回报'},v=>{v.tasks[0].confirmedAt=v.tasks[0].updatedAt},
  v=>{v.tasks[0].steps[1].note='重跑完成'},v=>{v.tasks[0].resources[0].rate++},
  v=>{v.tasks[0].progress.made++},v=>{v.tasks[0].actor.role='复核'}]){
  const {out}=reply(change)
  assert.ok(out.includes('hero')&&out.includes('detail'))
 }
})
test('陈旧、待合并、断连恢复、时钟边界、协作、交付和历史一律做完整校准',()=>{
 for(const arg of [{flags:'changed'},{historical:'yes'},{state:{pending:{}}},{state:{staleNotice:true}},
  {state:{pause:true}},{state:{link:'slow'}},{state:{view:'history'}},{state:{view:'collab'}},{state:{view:'evidence'}}]){
  const {out}=reply(newTask,arg)
  assert.ok(out.includes('hero')&&out.includes('detail'))
 }
})

