import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const text=readFileSync('src/interaction.js','utf8')
const part=(a,b)=>text.slice(text.indexOf(a),text.indexOf(b,text.indexOf(a)+1))
const noop=()=>{}
function harness(){
 const item={id:'sample-task',attempt:1,actor:{name:'主办'},phase:'running'}
 const state={mode:'live',view:'overview',data:{tasks:[item],events:[],revision:15},selected:item.id,link:'ok',logs:{limit:30},pause:false}
 const doc={activeElement:{tagName:'BODY'},hidden:false},ctx={state,document:doc,popup:{open:false},Triage:{engaged:()=>false},Deck:{busy:()=>false},window:{scrollY:520,getSelection:()=>null},composing:false,replayTimer:0,terminal:new Set(['accepted','cancelled']),task:()=>state.data.tasks[0],beforeRead:()=>({key:'anchor'}),pinReading:noop,afterRead:()=>true,logsFor:()=>state.data.events,toast:noop}
 const events=[]
 ctx.setData=(r,k,thread)=>{events.push([r.revision,k,thread]);state.data=r;state.pending=null}
 const logic=part('function sameConversation(','async function refresh(')+part('function pending(){','function rowsOnly(')
 const api=runInNewContext(logic+';({buffered,absorbPending})',ctx)
 const next=()=>{state.pending=structuredClone(state.data);state.pending.revision++;state.pending.events.push({taskId:item.id})}
 return {state,doc,ctx,next,events,...api}
}
test('无需手点合并：下滚、历史、协作与证据都能跟进并保留阅读锚点',()=>{
 const h=harness()
 for(const view of ['overview','history','evidence','collab']){
  h.state.view=view;h.next()
  assert.equal(h.buffered(),false)
  assert.equal(h.absorbPending(),true);assert.equal(h.state.pending,null)
 }
 assert.equal(h.state.logs.limit,32)
 assert.deepEqual(h.events,[[16,true,false],[17,true,false],[18,true,false],[19,true,true]])
})
test('同一代输入法不被新状态中断，跨代、终态及正在编辑的周期不会被偷换',()=>{
 const h=harness();h.state.view='collab';h.doc.activeElement={tagName:'TEXTAREA',id:'collabDraft'}
 h.ctx.composing=true;h.next();assert.equal(h.absorbPending(),true);assert.equal(h.events[0][2],true)
 for(const change of [{attempt:2},{phase:'cancelled'},{actor:{name:'另一人'}}]){
  h.next();Object.assign(h.state.pending.tasks[0],change)
  assert.equal(h.absorbPending(),false)
 }
 h.ctx.composing=false;h.next();h.doc.activeElement={id:'nativeSeconds',tagName:'INPUT'}
 assert.equal(h.absorbPending(),false);h.doc.activeElement={tagName:'BODY'}
 assert.equal(h.absorbPending(),true)
})
test('真正暂停、断连、选择文字、弹窗与页面横滑期间保留版本，解除后自动接续',()=>{
 const h=harness();h.next()
 h.state.pause=true;assert.equal(h.absorbPending(),false);h.state.pause=false
 h.state.link='bad';assert.equal(h.absorbPending(),false);h.state.link='ok'
 h.doc.hidden=true;assert.equal(h.absorbPending(),false);h.doc.hidden=false
 h.ctx.popup.open=true;assert.equal(h.absorbPending(),false);h.ctx.popup.open=false
 h.ctx.window.getSelection=()=>'选区';assert.equal(h.absorbPending(),false);h.ctx.window.getSelection=()=>null
 h.ctx.Deck.busy=()=>true;assert.equal(h.absorbPending(),false);h.ctx.Deck.busy=()=>false
 assert.equal(h.absorbPending(),true);assert.equal(h.events.length,1)
})

test('Chromium：选中输入框里的两个字后点别处，外层映射选区不阻止同步或旧消息选区保护',()=>{
 const h=harness();h.state.view='collab';h.next()
 const wrap={matches:q=>q==='.compose-input'}
 const selection=(a,b)=>()=>({anchorNode:a,focusNode:b,toString:()=> '二行'})
 h.ctx.window.getSelection=selection(wrap,wrap)
 assert.equal(h.absorbPending(),true)
 assert.deepEqual(h.events,[[16,true,true]])
 for(const [a,b] of [[wrap,{}],[{},wrap],[null,null]]){
  h.next();h.ctx.window.getSelection=selection(a,b);assert.equal(h.absorbPending(),false)
 }
})
