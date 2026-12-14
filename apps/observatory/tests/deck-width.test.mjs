import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

test('task body: one measurement per drag, resize cancels tracking and rebound, next gesture uses new width',()=>{
 const noop=()=>{},hooks={},listen=(k,v)=>{hooks[k]=v}
 const style=()=>({removeProperty(k){delete this[k]},setProperty:noop})
 const ghost=()=>({removeAttribute:noop,querySelectorAll:()=>[]})
 const leaf={style:style()},peek={style:style(),attachShadow:()=>({adoptedStyleSheets:[{}],childNodes:[],replaceChildren:noop})}
 let width=370,reads=0,capture=null,frame=null
 const book={dataset:{},classList:{add:noop,remove:noop},get clientWidth(){reads++;return width},
  setPointerCapture(i){capture=i},releasePointerCapture(){capture=null},hasPointerCapture:i=>i===capture}
 const $=key=>({'#book':book,'#peek':peek,'#leaf':leaf})[key]
 const child={closest:key=>key==='#book,.page-control'?book:null}
 const ctx={$,state:{selected:'a'},task:()=>({id:'a'}),selectedSequence:()=>({list:[{id:'a'},{id:'b'}],index:0}),
  document:{addEventListener:listen,createElement:ghost},window:{addEventListener:listen},matchMedia:()=>({}),innerWidth:390,scrollY:0,
  requestAnimationFrame(cb){frame=cb;return 1},cancelAnimationFrame(){frame=null},performance:{now:()=>1},getSelection:()=>null,
  Glass:{reduced:()=>false},GL:{stepSpring(s){s.x/=2;return true}},stopReplay:noop,popup:{open:false},
  leadMarkup:noop,bodyMarkup:noop,blankLogs:()=>({limit:30})}
 const deck=runInNewContext(readFileSync('src/deck.js','utf8')+'\n;Deck',ctx)
 const send=(type,x,t)=>hooks[type]({type,clientX:x,clientY:200,timeStamp:t,pointerType:'touch',pointerId:4,target:child,button:0})
 const begin=()=>{
  send('pointerdown',190,1)
  for(let n=1;n<=24;n++)send('pointermove',190-n,10*n)
  assert.equal(capture,4)
  assert.equal(peek.hidden,false)
  assert.equal(peek.style.transform,'translate3d('+(width+12-24).toFixed(2)+'px,0px,0) scale('+(.978+24/(width+12)*.022).toFixed(4)+')')
  assert.equal(leaf.style.transform,'translate3d(-24.00px,0,0) scale('+(1-24/(width+12)*.022).toFixed(4)+')')
 }
 const resize=next=>{
  width=next;ctx.innerWidth=next+20;hooks.resize()
  assert.equal(capture,null);assert.equal(frame,null);assert.equal(deck.busy(),false)
  assert.equal(peek.hidden,true);assert.equal(leaf.style.transform,undefined);assert.equal(peek.style.transform,undefined)
  assert.equal(book.dataset.arriving,undefined)
 }
 begin();resize(660);send('pointerup',166,350)
 begin();send('pointerup',166,350);assert.ok(frame);frame(17)
 assert.equal(deck.busy(),true);resize(300)
 begin();resize(370);assert.equal(ctx.state.selected,'a')
 assert.equal(reads,3)
})

