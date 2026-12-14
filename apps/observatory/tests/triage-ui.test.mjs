import test from 'node:test'
import {strict as assert} from 'node:assert'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {limitedBody} from '../src/net.mjs'

const file=readFileSync('src/interaction.js','utf8')
const start=file.indexOf('const Triage=')
assert.ok(start>0)
const url='/api/v1/task-triage'
const stream='daily',t=Object.freeze({id:'one',attempt:2,title:'朗读',phase:'running',fee:'active'})
const mark=(revision=1,state='handled',until=null)=>({taskId:t.id,taskAttempt:t.attempt,state,until,revision})
const json=(data,status=200)=>Response.json(data,{status})
const response=(...items)=>json({stream,items})
const turn=()=>new Promise(resolve=>setImmediate(resolve))

// Run production handlers against DOM sinks, a controllable clock and explicit
// network responses. No localStorage shim or access to real visitor data.
function fixture(...replies){
 const calls=[],messages=[],timers=new Map(),events={},actions={},noop=()=>{}
 const state={mode:'live',data:{stream,tasks:[t]},link:'ok'}
 let now=Date.parse('2026-12-13T16:02:23.125Z'),bus
 const modal={addEventListener:(name,fn)=>{actions[name]=fn},replaceChildren:noop,showModal(){this.open=true},close(){this.open=false}}
 const ctx={state,all:()=>state.data?.tasks||[],popup:{open:false},esc:String,icon:()=>'',short:String,clock:String,limitedBody,
  Deck:{busy:()=>false},personalView:()=>false,listedAsActive:()=>true,listedAsDone:()=>false,$$:()=>[],$:s=>s==='#markDialog'?modal:{},
  Date:class extends Date{static now(){return now}},AbortController,render:noop,
  resetAll(){api.clear();state.data=null},
  setTimeout(fn,delay){timers.set(fn,delay);return fn},clearTimeout(fn){timers.delete(fn)},
  BroadcastChannel:class{constructor(){bus=this}postMessage(value){messages.push(value)}close(){bus=null}},
  document:{addEventListener:(name,fn)=>{events[name]=fn},body:{append(n){ctx.notice=n}},
   createElement(){return {setAttribute:noop,remove:noop,addEventListener:noop,querySelector:()=>({})}}},
  fetch:async(path,init)=>{
   calls.push({path,init})
   const handler=replies.shift()
   return typeof handler==='function'?handler():handler
  }}
 const api=runInNewContext(file.slice(start)+'\nTriage',ctx)
 function click(op,revision=0,flag='none'){
  const row={dataset:{task:t.id,attempt:String(t.attempt),version:String(revision),flag}}
  const button={dataset:{mark:op},closest:()=>row,isConnected:true}
  events.click({target:{closest:()=>button}})
 }
 return {api,calls,messages,state,ctx,modal,click,
  action:op=>actions.click({target:{closest:()=>({dataset:{mark:op}})}}),
  changed:()=>bus.onmessage({data:'changed'}),
  expire(){const next=[...timers].find(([,ms])=>ms>60000);assert.ok(next);now+=next[1];next[0]()}}
}

test('triage: a first click joins the initial read and sends only the scoped disposition',async()=>{
 let release
 const f=fixture(()=>new Promise(r=>{release=r}),json({item:mark()}))
 const loading=f.api.sync()
 f.click('done')
 assert.equal(f.calls.length,1)
 assert.equal(f.api.matches(t,'handled'),false)
 release(response());await loading;await turn()
 assert.equal(f.calls.length,2)
 const {path,init}=f.calls[1]
 assert.equal(path,url);assert.equal(init.mode,'same-origin');assert.equal(init.redirect,'manual')
 assert.equal(init.headers['X-Kedu-Task-Stream'],stream)
 assert.equal(init.headers['X-Kedu-Task-Attempt'],'2')
 assert.deepEqual(JSON.parse(init.body),{taskId:'one',state:'handled',until:null,expectedRevision:0})
 assert.ok(f.api.matches(t,'handled'));assert.equal(t.phase,'running');assert.equal(t.fee,'active')
 assert.deepEqual(f.messages,['changed'])
})
test('triage: tomorrow is Beijing 09:00, expiry retains the revision and new attempts are separate',async()=>{
 const iso='2026-12-15T01:00:00.000Z'
 const f=fixture(response(),json({item:mark(1,'snoozed',iso)}),json({item:mark(2)}))
 await f.api.sync();f.click('later');assert.ok(f.modal.open)
 f.action('tomorrow');await turn()
 assert.equal(JSON.parse(f.calls[1].init.body).until,iso)
 assert.ok(f.api.matches(t,'later'));assert.ok(!f.api.matches({...t,attempt:3},'later'))
 f.expire();assert.ok(f.api.matches(t,'inbox'))
 f.click('done',1);await turn()
 assert.equal(JSON.parse(f.calls[2].init.body).expectedRevision,1)
 assert.ok(f.api.matches(t,'handled'))
})
test('triage: conflict refreshes instead of retrying a destructive stale write',async()=>{
 const f=fixture(response(),json({},409),response(mark(3,'none')))
 await f.api.sync();f.click('done');await turn()
 assert.equal(f.calls.length,3);assert.equal(f.calls.filter(x=>x.init.method==='POST').length,1)
 assert.ok(f.api.matches(t,'inbox'));assert.match(f.ctx.notice.innerHTML,/未覆盖/)
 f.click('done');await turn();assert.equal(f.calls.length,3)
})
test('triage: uncertain write is never presented as committed before readback',async()=>{
 let release
 const f=fixture(response(),()=>{throw Error('lost')},()=>new Promise(r=>{release=r}))
 await f.api.sync();f.click('done');await turn()
 assert.ok(!f.api.matches(t,'handled'));assert.match(f.ctx.notice.innerHTML,/未确认/)
 release(response(mark()));await turn()
 assert.ok(f.api.matches(t,'handled'))
})
test('triage: an invalidation reads the server but never trusts event contents or stale data',async()=>{
 const f=fixture(response(),response(mark(2)),response(mark(1,'none')))
 await f.api.sync();f.changed();await turn();assert.ok(f.api.matches(t,'handled'))
 await f.api.sync();assert.ok(f.api.matches(t,'handled'))
 f.ctx.document.hidden=true;f.changed();await turn();assert.equal(f.calls.length,3)
})
test('triage: mismatched attempts, foreign streams and duplicates cannot establish a write baseline',async()=>{
 for(const invalid of [response({...mark(),taskAttempt:7}),json({stream:'different',items:[mark()]}),response(mark(),mark())]){
  const f=fixture(invalid,invalid.clone())
  await f.api.sync()
  assert.ok(!f.api.matches(t,'handled'));f.click('done');await turn()
  assert.equal(f.calls.filter(x=>x.init.method==='POST').length,0)
 }
})
test('triage: offline is explicit, blocked identities purge marks, no sample or file writes',async()=>{
 const f=fixture(response(mark()),new Response('<html>',{headers:{'Content-Type':'text/html'}}))
 await f.api.sync();assert.ok(f.api.matches(t,'handled'))
 f.state.link='offline';f.click('none',1,'handled')
 assert.match(f.ctx.notice.innerHTML,/未保存/);assert.equal(f.calls.length,1)
 f.state.link='ok';await f.api.sync()
 assert.equal(f.state.data,null);assert.equal(f.state.link,'auth');assert.ok(!f.api.matches(t,'handled'))
 for(const mode of ['file','sample']){
  f.state.mode=mode;f.state.data={stream,tasks:[t]};f.state.link='ok'
  await f.api.sync();f.click('done');assert.equal(f.calls.length,2)
 }
})


test('triage: active home moves off handled tasks on initial sync and mark-done, and clears when none remain',async()=>{
 const t1=Object.freeze({id:'one',attempt:1,title:'已处理任务',phase:'running',updatedAt:'2026-12-14T06:00:00Z'})
 const t2=Object.freeze({id:'two',attempt:1,title:'进行中任务',phase:'running',updatedAt:'2026-12-14T05:00:00Z'})
 const m1={taskId:'one',taskAttempt:1,state:'handled',until:null,revision:1}
 const m2={taskId:'two',taskAttempt:1,state:'handled',until:null,revision:1}
 let renders=0
 const calls=[],events={},noop=()=>{}
 const state={mode:'live',data:{stream,tasks:[t1,t2]},link:'ok',filter:'active',selected:'one'}
 const modal={addEventListener:noop,replaceChildren:noop,showModal:noop,close:noop}
 const ctx={state,all:()=>state.data?.tasks||[],task:()=>state.data?.tasks.find(x=>x.id===state.selected)||null,
  routeHint:()=>'',popup:{open:false},esc:String,icon:()=>'',short:String,clock:String,limitedBody,
  Deck:{busy:()=>false},personalView:()=>false,
  listedAsActive:x=>!api.matches(x,'handled'),listedAsDone:x=>api.matches(x,'handled'),
  visibleTasks:()=>state.data.tasks.filter(x=>state.filter==='all'||(state.filter==='active'&&!api.matches(x,'handled'))||(state.filter==='done'&&api.matches(x,'handled'))),
  initialTask:()=>ctx.visibleTasks()[0]?.id||'',
  render:()=>{renders++},renderPulseStrip:noop,selection:noop,paintGlass:noop,taskRows:()=>'',
  $$:()=>[],$:s=>s==='#markDialog'?modal:null,
  Date,AbortController,resetAll:noop,setTimeout:()=>1,clearTimeout:noop,
  document:{addEventListener:(n,fn)=>{events[n]=fn},body:{append:noop},
   createElement(){return {setAttribute:noop,remove:noop,contains:()=>false,addEventListener:noop,querySelector:()=>({})}}},
  fetch:async(path,init)=>{
   calls.push({path,init})
   return replies.shift()
  }}
 const replies=[json({stream,items:[m1]}),json({item:m2})]
 const api=runInNewContext(file.slice(start)+'\nTriage',ctx)
 // 1. Initial sync discovers currently selected 'one' is handled -> auto-switches home to active 'two'
 await api.sync()
 assert.equal(state.selected,'two')
 assert.equal(renders,1)
 // 2. Marking 'two' as handled leaves no active tasks -> home clears selected to '' so nil empty view shows
 const row={dataset:{task:'two',attempt:'1',version:'0',flag:'none'}}
 const button={dataset:{mark:'done'},closest:()=>row,isConnected:true}
 events.click({target:{closest:()=>button}})
 await turn()
 assert.equal(state.selected,'')
 assert.equal(renders,2)
})
