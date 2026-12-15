import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const source=readFileSync(new URL('../src/ambient.js',import.meta.url),'utf8')
function clock(coarse=true){
 let id=0,now=0,ticks=0
 const frames=new Map(),timers=new Map(),events={}
 const touch=(type,fn)=>{events[type]=fn}
 const panel={open:false},later={open:false}
 const ctx=new Proxy({},{get:(o,k)=>o[k]||(()=>ctx)})
 const newCanvas=()=>({getContext:()=>ctx})
 const panelCanvas=newCanvas()
 const browser={window:{devicePixelRatio:1,addEventListener:touch},document:{
  createElement:newCanvas,documentElement:{dataset:{theme:'paper'}},addEventListener:touch,hidden:false,
  getElementById:id=>({ambient:panelCanvas,popup:panel,markDialog:later})[id]},
  localStorage:{getItem:()=>JSON.stringify({asciiEnabled:false,bgMode:'mineral'}),setItem(){}},
  innerWidth:390,innerHeight:844,matchMedia:q=>({matches:coarse&&q.includes('coarse')}),getComputedStyle:()=>({getPropertyValue:()=>''}),
  requestAnimationFrame:f=>{frames.set(++id,f);return id},cancelAnimationFrame:key=>frames.delete(key),
  performance:{now:()=>now},setTimeout:(f,n)=>{timers.set(++id,{f,at:now+n});return id},clearTimeout:key=>timers.delete(key)}
 const api=runInNewContext(source+'\n;Ambient',browser)
 function run(n,hz=120){
  for(let k=0;k<n;k++){
   now+=1000/hz
   for(const [key,{f,at}]of [...timers])if(at<=now){timers.delete(key);f()}
   const queue=[...frames.values()];frames.clear()
   for(const f of queue){ticks++;f(now)}
   assert.ok(frames.size+timers.size<=1,'at most one scheduled frame or delayed wake')
  }
 }
 return {api,browser,events,panel,later,run,ticks:()=>ticks,pending:()=>frames.size+timers.size}
}
test('Ambient clock: skip empty high-refresh frames without reducing the visible idle cadence',()=>{
 for(const coarse of [true,false]){
  const s=clock(coarse),v=s.api.version();s.run(120)
  const draws=s.api.version()-v
  assert.ok(draws>=(coarse?5:10)&&draws<=(coarse?6:12),'visible field cadence')
  assert.ok(s.ticks()<=draws*2+3,'not every display scan needs a callback')
 }
})
test('Ambient clock: only a change in CSS size or device pixel ratio reallocates the layer',()=>{
 const s=clock(),v=s.api.version()
 for(let i=0;i<12;i++)s.events.resize()
 assert.equal(s.api.version(),v)
 s.browser.innerWidth=460;s.events.resize();assert.equal(s.api.version(),v+1)
 s.browser.window.devicePixelRatio=2;s.events.resize();assert.equal(s.api.version(),v+2)
 assert.equal(s.api.canvas.width,552)
 s.events.resize();assert.equal(s.api.version(),v+2)
})
test('Ambient clock: a new task gets the next frame, not the next idle deadline',()=>{
 const s=clock(),v=s.api.version()
 s.run(2)
 s.api.setTask('another','review',true);s.api.setTask('final','blocked',true)
 s.run(1)
 assert.equal(s.api.version(),v+1)
 const after=s.api.version();s.events.pointermove({clientX:90,clientY:190})
 s.run(7)
 assert.ok(s.api.version()>after,'pointer wakes before a coarse idle period')
})
test('Ambient clock: hide, nested dialogs and reduced motion leave nothing scheduled; a real close resumes',()=>{
 const s=clock()
 s.run(2);s.browser.document.hidden=true;s.events.visibilitychange();assert.equal(s.pending(),0)
 const from=s.api.version();s.api.setTask('other','blocked',true);s.run(60);assert.equal(s.api.version(),from)
 s.browser.document.hidden=false;s.events.visibilitychange()
 assert.equal(s.api.version(),from+1)
 s.later.open=true;s.run(36);assert.equal(s.pending(),0)
 s.panel.open=true;s.later.open=false;s.api.wake();s.run(2)
 assert.equal(s.pending(),0)
 s.panel.open=false;s.api.wake();s.run(28)
 assert.ok(s.api.version()>from+1)
 s.browser.document.documentElement.dataset.motion='off';s.api.wake()
 assert.equal(s.pending(),0)
})
test('Ambient clock: zero speed stops a scheduled idle pulse, but explicit edits still draw',()=>{
 const s=clock();s.run(2);s.api.setConfig({speed:0})
 const from=s.api.version()
 assert.equal(s.pending(),0);s.run(180)
 assert.equal(s.api.version(),from)
 s.api.setConfig({asciiColor:'#aa8833'});assert.equal(s.api.version(),from+1)
 assert.equal(s.pending(),0)
})
