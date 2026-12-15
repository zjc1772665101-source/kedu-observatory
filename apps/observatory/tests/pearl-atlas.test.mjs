import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const source=name=>readFileSync('src/'+name+'.js','utf8')
const patrol=source('patrol'),bench=source('bench')
const at=Date.parse('2026-05-01T14:30:00.000Z')
function fixture({facets=true,view='history'}={}){
 const tasks=[{id:'bird',title:'鸟鸣'}],events=[
  ['recorded','persist',1000],['recording','progress',3000],
  ['recovered','recover',900000],['retried','retry',930000],['stopped','error',958000],
  ['began','start',1700000],['waiting','warn',3*3600000]
 ].map(([id,kind,age])=>({id,kind,taskId:'bird',actor:'春',text:id,at:new Date(at-age).toISOString()}))
 const state={data:{tasks,events},cursor:'retried',view,modal:'',mode:'live'}
 const noop=()=>{},nodes={},$=id=>nodes[id]??={style:{},dataset:{},focus:noop,setAttribute(k,v){this[k]=v}}
 const rows=()=>facets?events.filter(e=>['error','retry','recover'].includes(e.kind)):events
 const ctx={state,now:()=>at,all:()=>tasks,task:()=>tasks[0],choose:()=>true,logFacets:()=>facets,
  logsFor:()=>events,filteredLogs:rows,paintGlass:noop,esc:x=>String(x),when:x=>String(x),icon:()=>'',short:x=>String(x),
  numFmt:String,eventKey:e=>e.id,eventGlyph:{},kinds:{error:'异常',warn:'提醒'},ib:()=>'',popup:{querySelector:()=>null,classList:{add:noop}},$, $$:()=>[],
  dialog(title,markup,mode){state.modal=mode;ctx.visible=markup}, Motion:{animate:noop},empty:()=>'-',
  button:(action,label,i,cls,key)=>action==='mapEvent'?key+'|':label,
  view(v){state.view=v;ctx.rendered=state.cursor},showTicket(id){ctx.shown=id},
  updateTrace(){ctx.queried=true},lastFocus:null,originAction:'',reads:0}
 return Object.assign(ctx,runInNewContext(bench.slice(bench.indexOf('function eventContext'),bench.indexOf('function showTicket'))+
  patrol.slice(0,patrol.indexOf('let dragSlip'))+
  '({mapByline,openMap,mapEvent,mapEntries,jumpSlot,m:observationWindow,alerts:typeof mapAlerts==="function"?mapAlerts:null})',ctx))
}

test('map peek aligns the exception with its filtered ruler before the history render',()=>{
 const f=fixture();f.mapEvent('stopped')
 assert.equal(f.shown,'stopped');assert.equal(f.rendered,'stopped')
 assert.equal(f.state.cursor,'stopped');assert.equal(f.queried,undefined)
})
test('looking outside a task filter keeps its previous position until locate is requested',()=>{
 const f=fixture({view:'evidence'});f.mapEvent('recorded')
 assert.equal(f.shown,'recorded');assert.equal(f.state.cursor,'retried')
 assert.equal(f.rendered,'retried')
})
test('a latest receipt follows the head and older receipts pin a key',()=>{
 const f=fixture({facets:false});f.mapEvent('began')
 assert.equal(f.rendered,'began');f.mapEvent('recorded');assert.equal(f.state.cursor,'')
})
test('alert filter narrows the list, not the denominator, and intersects the time window',()=>{
 const f=fixture();f.openMap()
 const tape=f.m.tape
 assert.equal(tape.count,7);assert.equal(tape.problem,2)
 assert.equal(typeof f.alerts,'function');f.alerts()
 assert.equal(f.$('#mapList').innerHTML,'stopped|waiting|')
 assert.equal(f.m.tape,tape);assert.equal(f.$('#mapAlerts')['aria-pressed'],'true')
 f.jumpSlot(23);assert.equal(f.$('#mapList').innerHTML,'stopped|')
 f.jumpSlot(0);assert.equal(f.$('#mapList').innerHTML,'-')
 f.jumpSlot(null);assert.equal(f.$('#mapList').innerHTML,'stopped|waiting|')
 f.openMap('hour',true);assert.equal(f.$('#mapList').innerHTML,'stopped|')
 f.alerts();assert.equal(f.$('#mapList').innerHTML,'recorded|recording|recovered|retried|stopped|began|')
})
test('touchdown then native input for the same bin does not rebuild lenses twice',()=>{
 const f=fixture();f.openMap()
 const holder=f.$('#mapList');let writes=0
 Object.defineProperty(holder,'innerHTML',{set(){writes++}})
 f.jumpSlot(23);f.jumpSlot(23);assert.equal(writes,1)
 f.jumpSlot(22);assert.equal(writes,2)
 f.jumpSlot(22);assert.equal(writes,2)
})
test('the frozen map labels live failure, new data, file and sample separately',()=>{
 const f=fixture()
 f.state.link='offline';assert.equal(f.mapByline(),'已断连')
 f.state.link='ok';f.state.pending={};assert.equal(f.mapByline(),'有更新')
 f.state.pause=true;assert.equal(f.mapByline(),'暂停刷新')
 f.state.mode='file';assert.equal(f.mapByline(),'本地快照')
 f.state.mode='sample';assert.equal(f.mapByline(),'示例')
})
