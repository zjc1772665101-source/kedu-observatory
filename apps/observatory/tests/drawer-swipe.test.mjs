import test from 'node:test'
import {strict as assert} from 'node:assert'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

// Exercise the real popup listeners in immediate/reduced-motion mode.
const text=readFileSync('src/patrol.js','utf8')
function dock(){
 const events={},attr={},stats={dismiss:0,prevented:0,captured:0},popup={
  open:true,clientWidth:350,offsetWidth:350,
  style:{removeProperty(k){delete this[k]},setProperty(k,v){this[k]=v}},
  addEventListener(k,f){events[k]=f},
  hasPointerCapture(){return !!stats.captured}, setPointerCapture(){stats.captured=1}, releasePointerCapture(){stats.captured=0},
  matches:s=>s.includes('.drawer'),classList:{contains:s=>s==='drawer'},
  dataset:attr
 }
 const target=(spot='card')=>({closest:s=>s.split(',').some(q=>q.trim()===(spot==='head'?'.dialog-head':spot==='edit'?'input':spot==='filter'?'[data-lens-track]':spot==='card'?'.task-card':'#tasks'))})
 const hit=(type,x,y=20,t=0,spot='card',props={})=>events[type]?.({type,button:0,isPrimary:true,pointerId:6,pointerType:'touch',clientX:x,clientY:y,timeStamp:t,detail:1,target:target(spot),preventDefault(){stats.prevented++},stopImmediatePropagation(){},...props})
 runInNewContext(text.slice(text.indexOf('let dragSlip='),text.indexOf("$('#popup').addEventListener('pointerdown'")),{
  popup,Glass:{reduced:()=>true},Motion:{animate(){}},innerWidth:390,performance,window:{},state:{modal:'drawer'},
  dismiss(){stats.dismiss++;popup.open=false}
 })
 return {hit,stats}
}
test('选择任务：卡片、标题和空白区都可左滑关闭；快速甩出的松手坐标也计入',()=>{
 for(const spot of ['card','head','blank']){
  const {hit,stats}=dock()
  hit('pointerdown',180,20,0,spot);hit('pointermove',159,23,100,spot);hit('pointerup',95,27,310,spot)
  assert.equal(stats.dismiss,1,spot);assert.equal(stats.captured,0)
 }
 const {hit,stats}=dock()
 hit('pointerdown',180);hit('pointerup',137,22,85)
 assert.equal(stats.dismiss,1,'fast flick')
})
test('短拖、折返、向右、纵滚、取消和控件不误关；拖完不触发任务，下一次点击正常',()=>{
 for(const [x,y,type,spot] of [[155,22,'pointerup','card'],[236,25,'pointerup','blank'],[50,238,'pointerup','card'],[48,20,'pointercancel','card'],[28,20,'pointerup','edit'],[28,20,'pointerup','filter']]){
  const {hit,stats}=dock();hit('pointerdown',180,20,0,spot);hit('pointermove',x,y,180,spot);hit(type,x,y,350,spot)
  assert.equal(stats.dismiss,0,spot);assert.equal(stats.captured,0)
 }
 const {hit,stats}=dock()
 hit('pointerdown',180);hit('pointermove',81);hit('pointerup',169,20,340)
 assert.equal(stats.dismiss,0);const n=stats.prevented
 hit('click',169);assert.equal(stats.prevented,n+1)
 hit('pointerdown',180);hit('pointerup',178);hit('click',178);assert.equal(stats.prevented,n+1)
})
