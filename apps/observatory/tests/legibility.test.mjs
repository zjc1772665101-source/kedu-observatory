import { test } from 'node:test'
import a from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import * as contract from '../src/contract.mjs'
const file=s=>fs.readFileSync(new URL('../src/'+s,import.meta.url),'utf8')
function scene(){
 const at=i=>'2026-12-13T11:04:0'+i+'.000Z'
 const all=[[2,'running'],[1,'blocked'],[3,'running'],[2,'review']].map(([i,phase],j)=>({
   id:'task'+j,title:'案头校样 '+j,updatedAt:at(i),source:'agent',staleAfter:360,group:'打样',
   phase,actor:{name:'墨'},confirmedAt:at(i),progress:{made:46,saved:43,total:64,unit:'段'}
 }))
 const data=contract.snapshot({schema:1,stream:'prepress',revision:7,observedAt:at(4),tasks:all,events:[]})
 const t=data.tasks[0],state={data,mode:'sample',search:'',sort:'default',filter:'active',selected:t.id,unfolded:new Set(),reading:'made'}
 const api=vm.runInNewContext(file('views.js')+file('overview.js')+'\n;({sidebar,progressLine,visibleTasks,taskTimes,selectedSequence})',{...contract,state,
   window:{addEventListener(){}},document:{querySelector(){return null}},matchMedia:()=>({matches:true}),ICONS:{},VARIANT:'offline',ResizeObserver:class{observe(){}}
 })
 return {state,data,t,api}
}
test('最近更新排序：非时间顺序输入、相同时间和切换关注后，列表与翻页都从真实顺序取值，不改原数组',()=>{
 const {state,data,api}=scene()
 const ids=()=>Array.from(api.visibleTasks(),t=>t.id)
 const raw=data.tasks.map(t=>t.id)
 a.deepEqual(ids(),['task2','task0','task3','task1'])
 a.equal(api.selectedSequence().index,1)
 state.sort='priority'
 a.equal(ids()[0],'task1')
 state.sort='default'
 a.equal(ids()[0],'task2')
 a.deepEqual(data.tasks.map(t=>t.id),raw)
})
test('同一入口只输出一个排序按钮，排序含义与下一动作清晰，桌面无空筛选层',()=>{
 const {state,api}=scene()
 for(const b of [false,true]){
  const rail=api.sidebar(b)
  a.equal(rail.match(/data-action="sort"/g).length,1)
  a.match(rail,/title="切换为需关注优先"/)
  if(!b)a.doesNotMatch(rail,/class="sort-bar"/)
 }
 state.sort='priority'
 a.match(api.sidebar(),/title="切换为最近更新"/)
})
test('进度副数字与切换图标不可孤行，切换后仍分别展示两种口径',()=>{
 const {state,api,t}=scene()
 for(const [reading,number] of [['made',43],['saved',46]]){
  state.reading=reading
  const bar=api.progressLine(t)
  a.match(bar,new RegExp('<span class="subcount">已[^<>]*'+number+' 段<span class="toggle-hint">'))
  a.match(bar,/aria-label="[^"]+，切换为(产出|保存)口径"/)
 }
})

test('刻尺无障碍名称同时给出口径、精确数量、占比和待保存差值',()=>{
 const {state,api,t}=scene()
 for(const [reading,label] of [
  ['made','已产出 46 / 64 段，71.9%，已保存 43 段，3 段待保存，切换为保存口径'],
  ['saved','已保存 43 / 64 段，67.2%，已产出 46 段，3 段待保存，切换为产出口径']
 ]){
  state.reading=reading;const bar=api.progressLine(t)
  a.ok(bar.includes('aria-label="'+label+'"'))
  a.ok(bar.indexOf('class="meter')<bar.indexOf('class="subcount"'))
  a.match(bar,/data-tail="open"/)
 }
})
test('刻尺保留整数百分比与未保存提醒，不把满产当作满存或验收完成',()=>{
 const {state,api,t}=scene()
 const task=progress=>({...t,progress:{...t.progress,...progress}})
 const pending=api.progressLine(task({made:12,saved:8,total:12}))
 a.match(pending,/100%/);a.match(pending,/4 段待保存/);a.match(pending,/data-tail="full"/)
 state.reading='saved'
 const ack=api.progressLine(task({made:12,saved:8,total:12}))
 a.match(ack,/class="digit">66\.7%/);a.doesNotMatch(ack.replace(/<[^>]+>/g,''),/100%/)
 a.doesNotMatch(ack,/aria-label="[^"]*100%/);a.match(ack,/class="bar-made" style="width:100%"/);a.match(ack,/class="bar-primary" style="width:66\.6667%"/)
 const caught=api.progressLine(task({made:12,saved:12,total:12}))
 a.doesNotMatch(caught,/data-tail="full"|待保存|验收完成/)
})
test('存储证据未知时只展示一次待确认，产出未知时不造进度条',()=>{
 const {state,api,t}=scene()
 state.reading='saved'
 const task=progress=>({...t,progress:{...t.progress,...progress}})
 const missing=api.progressLine(task({saved:null}))
 a.equal((missing.match(/保存数量待确认/g)||[]).length,1)
 a.doesNotMatch(missing,/已保存 未知|切换为|bar-primary/)
 const known=api.progressLine(task({made:null}))
 a.match(known,/已保存 43 段/);a.match(known,/产出未知/);a.doesNotMatch(known,/class="meter|%|已产出 未知/)
 const indefinite=api.progressLine(task({total:null}))
 a.match(indefinite,/总量未知 · 3 段待保存/);a.doesNotMatch(indefinite,/class="meter|%|切换为/)
})
test('双向切换在同一个按钮和刻尺上原位生效，不重建玻璃或动焦点',()=>{
 const {state,t}=scene()
 const alt={},main={},num={},ratio={},btn={setAttribute(key,v){this[key]=v}}
 const block={dataset:{reading:'made'},querySelector:k=>({'.gauge':btn,'.readout':{firstChild:main},'.readout strong':num,'.digit':ratio,'.subcount':{firstChild:alt}})[k]}
 const fn=vm.runInNewContext(file('views.js')+file('overview.js')+'\n;typeof switchReading==="function"&&switchReading',{...contract,state,window:{addEventListener(){}},document:{querySelector(){return null}},matchMedia:()=>({matches:false}),ICONS:{},ResizeObserver:class{observe(){}}})
 a.equal(typeof fn,'function')
 for(const [word,n,other,pct] of [['saved',43,46,'67.2%'],['made',46,43,'71.9%']]){
  a.ok(fn(t,block))
  a.equal(block.dataset.reading,word);a.equal(state.reading,word)
  a.equal(main.data.trim(),word==='saved'?'已保存':'已产出')
  a.equal(num.textContent,n+' / 64');a.ok(alt.data.includes(other+' 段'));a.equal(ratio.textContent,pct)
  a.ok(btn['aria-label'].includes(pct))
 }
 a.ok(!fn({...t,progress:{...t.progress,saved:null}},block));a.equal(state.reading,'made')
})

