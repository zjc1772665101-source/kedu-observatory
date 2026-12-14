import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const at=Date.parse('2026-05-01T14:30:00Z'),hour=3600000
const data=(...ages)=>({tasks:[{id:'t',title:'示例'}],observedAt:new Date(at).toISOString(),
 events:ages.map((age,i)=>({taskId:'t',at:new Date(at-age).toISOString(),kind:i%2?'warn':'start',id:'e'+i}))})
// Run the real map, dialog lifetime, source changes and map actions with DOM sinks.
function fixture(record){
 const p=readFileSync('src/patrol.js','utf8'),j=readFileSync('src/interaction.js','utf8')
 const cut=(a,b)=>{const i=j.indexOf(a),k=j.indexOf(b,i);assert.ok(i>=0&&k>i);return j.slice(i,k)}
 const noop=()=>{},classList={add:noop,remove:noop},nodes={},$=id=>nodes[id]??={classList,style:{},setAttribute:noop,focus:noop}
 const popup={classList,dataset:{},showModal(){this.open=true},close(){this.open=false},querySelector:()=>null}
 const state={mode:'live',data:record,unfolded:new Set(),newIds:new Set()}
 const ctx={state,popup,$,location:{hash:'',search:''},URLSearchParams,$$:()=>[],document:{body:{classList},querySelectorAll:()=>Array.from({length:48},(_,i)=>({focus(){ctx.focus=i}}))},
  now:()=>ctx.clock,clock:at,parses:0,Date:{parse:v=>{ctx.parses++;return Date.parse(v)}},TextEncoder,
  Deck:{cancel:noop,clear:noop},Motion:{animate:noop,update:noop,stop:noop},Glass:{stopAll:noop},paintGlass:noop,
  stopReplay:noop,clearSlip:noop,pausePoll:noop,blankLogs:noop,render:noop,initialTask:noop,task:()=>state.data?.tasks[0],
  lastFocus:null,originAction:'',importId:0,composing:false,prevFlags:'',all:()=>state.data.tasks,
  esc:String,ib:noop,short:String,numFmt:String,when:String,icon:noop,eventGlyph:{},eventKey:e=>e.id,
  button:(action,label,icon,cls,key)=>action==='mapEvent'?key+'|':action==='mapMore'?'+':'',empty:()=>'-'}
 const api=runInNewContext([p.slice(0,p.indexOf('function mapEvent(')),cut('function dialog(','function dataDialog('),cut('const routeParams=','const state='),
  cut('function setData(','function sample('),cut('function search(e)',"document.addEventListener('compositionstart'"),
  "function more(){switch('mapMore'){"+cut("case 'mapMore':","case 'mapEvent':")+"}}",
  'function escape(e){'+cut("if(e.target.id==='sweepTime'&&e.key===","if(e.target.matches('.task-card')")+'}',
  '({openMap,jumpSlot,cluster,dismiss,dialog,setData,resetAll,search,escape,more,m:observationWindow})'].join('\n'),ctx)
 return Object.assign(ctx,api)
}

test('atlas: frozen interval, boundaries, source order and no repeat scan on seek, Escape or more',()=>{
 const f=fixture(data(-1,0,0,hour,24*hour,24*hour+1,7*24*hour)),m=f.m
 f.openMap()
 assert.equal(m.span,'day');assert.equal(f.parses,7)
 assert.equal(f.$('#mapList').innerHTML,'e1|e2|e3|e4|')
 f.clock+=hour
 for(const span of ['hour','week','all','day']){
  f.openMap(span,true);assert.equal(m.at,at)
  const tape=m.tape,expected=f.cluster(span,at)
  assert.deepEqual(tape,expected)
  const parses=f.parses
  for(let i=0;i<24;i++){
   f.search({target:{id:'sweepTime',value:String(i)}})
   assert.equal(f.$('#mapList').innerHTML,expected.bins[i].events.map(e=>e.id+'|').join('')||'-')
  }
  let escaped=false
  f.escape({target:{id:'sweepTime'},key:'Escape',preventDefault(){escaped=true}})
  assert.ok(escaped);assert.equal(m.cursor,null);assert.equal(m.tape,tape);assert.equal(f.parses,parses)
  assert.deepEqual(tape,expected)
 }
 const page=fixture(data(...Array(50).fill(0)))
 page.openMap();assert.equal(page.m.span,'hour')
 const parses=page.parses
 page.more();assert.equal(page.focus,24);assert.equal(page.parses,parses)
 assert.equal(page.$('#mapList').innerHTML,Array.from({length:48},(_,i)=>'e'+i+'|').join('')+'+')
})

test('atlas: discard on dismiss, reopen, dialog replacement, source replacement and identity reset',()=>{
 const f=fixture(data(25*hour)),m=f.m
 f.openMap();assert.equal(m.span,'all')
 const prev=m.tape
 f.dismiss(false);assert.equal(m.tape,null)
 f.clock+=2*hour;f.openMap();assert.notEqual(m.tape,prev);assert.equal(m.at,f.clock)
 f.dialog('other','','other');assert.equal(m.tape,null)
 f.openMap();f.setData(data());assert.equal(m.tape,null)
 f.jumpSlot(23);assert.equal(f.$('#mapList').innerHTML,'-')
 f.state.data=data(-2*hour);f.jumpSlot(23);assert.equal(f.$('#mapList').innerHTML,'e0|')
 f.resetAll();assert.equal(f.state.data,null);assert.equal(m.tape,null);assert.equal(m.at,0)
 f.openMap();assert.equal(f.popup.open,false)
 f.state.mode='file';f.setData(data(1));f.openMap();assert.equal(m.at,at);assert.equal(m.span,'day')
 assert.equal(f.$('#mapList').innerHTML,'e0|')
})
