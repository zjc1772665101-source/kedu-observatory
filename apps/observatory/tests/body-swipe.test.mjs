import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {examples} from '../src/examples.mjs'
import {snapshot,stateOf,phases} from '../src/contract.mjs'

// Pointer Events §4.1.3.2: after implicit touch capture, transfer fires lost on
// the old *child* before got on #book. A cancellation or true loss still aborts.
function fixture(filter='active',area=''){
 const src=file=>readFileSync('src/'+file+'.js','utf8')
 const state={data:snapshot(examples()),view:'overview',filter,search:'',sort:'default',selected:'audio',newIds:new Set(),logs:{limit:30}}
 const v=src('views'),noop=()=>{},listeners={},nodes={},styles={removeProperty:noop,setProperty:noop}
 const $=id=>id==='.task-card.chosen'?null:nodes[id]??={style:styles,classList:{add:noop,remove:noop},dataset:{},focus:noop}
 const book=$('#book'),layer={adoptedStyleSheets:[{}],childNodes:[],replaceChildren:noop}
 let capture=null
 Object.assign(book,{clientWidth:370,setPointerCapture(){capture=book},hasPointerCapture(){return capture===book},releasePointerCapture(){capture=null}})
 $('#peek').attachShadow=()=>layer
 const child={closest:selector=>selector==='#book,.page-control'||area&&selector.split(',').includes(area)?book:null}
 const document={hidden:false,addEventListener:(name,fn)=>listeners[name]=fn}
 const ctx={state,document,$,$$:()=>[],expanded:{matches:false},phases,stateOf,now:()=>Date.parse(state.data.observedAt),
  matchMedia:()=>({matches:false}),getSelection:()=>null,window:{addEventListener:noop,scrollTo:noop},innerWidth:390,scrollY:0,
  blankLogs:()=>({limit:30}),logsFor:()=>[],popup:{open:false},requestAnimationFrame:noop,performance:{now:()=>1},
  Glass:{reduced:()=>true,mark:noop},GL:{rubberBand:x=>x/5},stopReplay:noop,Motion:{enter:noop},updateBookmark:noop,
  selection:noop,syncLine:noop,hero:noop,detail:noop,shortNote:()=>'',paintGlass:noop}
 const deck=runInNewContext([v.slice(v.indexOf('const task=()'),v.indexOf('function keyValue')),
  v.slice(v.indexOf('function selectedSequence'),v.indexOf('function taskRibbonMarkup')),src('deck'),';({Deck,selectedSequence})'].join('\n'),ctx)
 function swipe({type='touch',dx=-145,dy=0,transfer=true,abort='',reverse=false}={}){
  capture=type==='touch'&&transfer?child:null
  let prevented=0
  const fire=(name,target,x,y,t)=>listeners[name]?.({type:name,target,pointerId:3,pointerType:type,button:0,isPrimary:true,
   timeStamp:t,clientX:195+x,clientY:200+y,cancelable:true,preventDefault(){prevented++}})
  fire('pointerdown',child,0,0,0)
  const old=capture
  fire('pointermove',child,dx/4,dy/4,20)
  if(old===child&&capture===book){fire('lostpointercapture',child,dx/4,dy/4,21);fire('gotpointercapture',book,dx/4,dy/4,21)}
  fire('pointermove',capture||child,dx,dy,82)
  if(reverse)fire('pointermove',capture||child,0,0,120)
  if(abort){capture=null;fire(abort,book,dx,dy,121)}
  fire('pointerup',capture||child,reverse?0:dx,dy,125);capture=null
  assert.equal(deck.Deck.busy(),false)
  return prevented
 }
 return {swipe,state,...deck}
}
test('task body: implicit child capture transfers to the deck in both directions',()=>{
 const {state,swipe,selectedSequence}=fixture()
 const [a,b,c]=selectedSequence().list
 swipe();assert.equal(state.selected,b.id)
 swipe();assert.equal(state.selected,c.id)
 swipe({dx:150});assert.equal(state.selected,b.id)
 swipe({dx:150});assert.equal(state.selected,a.id)
})
test('task body: mouse, simple touch, edges, vertical pan, reversal, cancellation and real capture loss',()=>{
 const {state,swipe,selectedSequence}=fixture()
 const [a,b]=selectedSequence().list
 swipe({type:'mouse'});assert.equal(state.selected,b.id)
 swipe({dx:145,transfer:false});assert.equal(state.selected,a.id)
 assert.equal(swipe({dx:20,dy:150}),0);assert.equal(state.selected,a.id)
 for(const x of [{dx:145},{dx:-15},{reverse:true},{abort:'pointercancel'},{abort:'lostpointercapture'}]){
  swipe(x);assert.equal(state.selected,a.id)
 }
 state.selected=selectedSequence().list.at(-1).id
 swipe();assert.equal(state.selected,selectedSequence().list.at(-1).id)
})

test('task body: selectedSequence and swipe stay inside the visible active filter',()=>{
 const {state,swipe,selectedSequence}=fixture('active')
 const ids=selectedSequence().list.map(t=>t.id)
 assert.equal(ids.includes('demo'),false)
 state.selected=ids.at(-1)
 swipe();assert.equal(state.selected,ids.at(-1))
 state.filter='all';swipe();assert.equal(state.selected,'demo')
 state.filter='active'
 assert.equal(selectedSequence().index,-1)
 swipe({dx:145});assert.equal(state.selected,'demo')
})


test('协作两块贴片的空白、正文与底栏：原地轻触不翻，下一次横滑可进可退',()=>{
 for(const area of ['.composer','.msg-stream','.quick-prompts','.policy-sheet','.page-control']){
  const {swipe,state,selectedSequence}=fixture('active',area)
  const [a,b]=selectedSequence().list
  swipe({dx:0});assert.equal(state.selected,a.id)
  swipe({dx:-116});assert.equal(state.selected,b.id,area)
  swipe({dx:112});assert.equal(state.selected,a.id,area)
  swipe({dx:44,dy:94});assert.equal(state.selected,a.id,area)
 }
})
test('协作区只保护真实控件：文本、滑条、分段切换和输入框不翻页',()=>{
 for(const area of ['.slide-track','[data-lens-track]','[data-glass-switch]','[role="slider"]','input','textarea','summary']){
  const {swipe,state}=fixture('active',area),start=state.selected
  assert.equal(swipe({dx:-136}),0,area);assert.equal(state.selected,start,area)
 }
})
