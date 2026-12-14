import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

// Animated-path unit tests. No DOM layout or phone-performance claims.
function harness(){
 const noop=()=>{},raf=new Map(),listeners={},watch=[],items=['a','b','c','d'].map(id=>({id,title:id}))
 const style=()=>({setProperty:noop,removeProperty(k){delete this[k]}})
 const classes={add:noop,remove:noop}
 const node=id=>({id,style:style(),dataset:{},classList:classes,removeAttribute:noop,querySelectorAll:()=>[],childNodes:[],replaceChildren(...kids){this.childNodes=kids},append(...kids){this.childNodes.push(...kids)},focus:noop})
 let time=0,ix=0,cap=null,writes=0,changes=0,copies=0,held=false
 const root={adoptedStyleSheets:[{}],childNodes:[],replaceChildren(...a){this.childNodes=a;writes++}}
 const leaf=node('leaf'),peek={...node('peek'),hidden:true,attachShadow:()=>root}
 const book={...node('book'),clientWidth:358,getBoundingClientRect:()=>({top:220-ctx.scrollY}),
  setPointerCapture:()=>{cap=book},hasPointerCapture:()=>cap===book,releasePointerCapture:()=>{cap=null}}
 const ghost=()=>({...node(''),querySelector:id=>node(id)})
 leaf.cloneNode=()=>{copies++;return ghost()}
 const hero=node('hero'),body=node('body'),spoken=node('spoken')
 const $=q=>({'#book':book,'#peek':peek,'#hero':hero,'#body':body,'#leaf':leaf,'#spoken':spoken,'#focus':body})[q]||null
 const child={closest:k=>k==='#book,.page-control'?book:null}
 const listen=(k,fn)=>{listeners[k]=fn}
 const state={selected:'a',view:'overview',logs:{limit:50},data:{revision:4,stream:'m'},newIds:new Set(),filter:'active'}
 const task=()=>items.find(t=>t.id===state.selected)
 const ctx={state,$,$$:()=>[],task,all:()=>items,logsFor:()=>[],blankLogs:()=>({limit:50}),
  selectedSequence:()=>({list:items,index:items.indexOf(task())}),document:{hidden:false,createElement:ghost,addEventListener:listen,body},
  window:{addEventListener:listen,scrollTo(x,y){ctx.scrollY=y}},innerWidth:390,scrollY:0,
  matchMedia:()=>({matches:false}),getSelection:()=>null,expanded:{matches:false},popup:{open:false},
  requestAnimationFrame:cb=>{raf.set(++ix,cb);return ix},cancelAnimationFrame:id=>raf.delete(id),performance:{now:()=>time},
  Glass:{reduced:()=>false,mark:noop,sync:noop,holdDeck:v=>{held=v}},GL:{rubberBand:x=>x*.3,stepSpring(s,t,p,dt){if(dt)s.x*=.62;s.v=-s.x*15;return Math.abs(s.x)>.01}},
  beforeRead:()=>({key:'ev',offset:18}),afterRead:()=>{ctx.scrollY+=36},fitBrief:noop,centerActiveRibbon:noop,selection:()=>{changes++},
  stopReplay:noop,leadMarkup:t=>{watch.push(t.id);return t.id},bodyMarkup:()=>'',hero:noop,detail:noop,phaseFor:noop,paintGlass:noop,syncLine:noop,
  shortNote:noop,updateBookmark:noop,Motion:{enter:noop}}
 const deck=runInNewContext(readFileSync('src/deck.js','utf8')+'\n;Deck',ctx)
 const frame=()=>{time+=16;for(const [id,cb] of [...raf])if(raf.delete(id))cb(time)}
 const rest=()=>{for(let i=0;i<100&&raf.size;i++)frame();assert.equal(raf.size,0);assert.equal(deck.busy(),false);assert.equal(peek.hidden,true);assert.equal(held,false)}
 const fire=(type,dx=0,dy=0,dt=14)=>{time+=dt;listeners[type]({type,target:cap||child,pointerType:'touch',pointerId:1,button:0,isPrimary:true,timeStamp:time,clientX:220+dx,clientY:325+dy})}
 const down=()=>fire('pointerdown'),move=(dx,dy)=>fire('pointermove',dx,dy),up=dx=>fire('pointerup',dx)
 const turn=dx=>{down();move(dx*.5);move(dx);up(dx)}
 const coord=()=>[leaf,peek].map(n=>n.hidden?null:parseFloat(n.style.transform?.split('(')[1])||0)
 return {deck,ctx,watch,book,state,frame,rest,fire,turn,down,move,up,coord,get held(){return held},get writes(){return writes},get copies(){return copies},get changes(){return changes}}
}
test('animated: every displacement is current, release does not rebuild the page or promote a hidden clone',()=>{
 const x=harness();x.down()
 for(const dx of [-12,-26,-55,-87,-159]){x.move(dx);assert.equal(x.coord()[0],dx);x.frame()}
 assert.equal(x.held,true);const pair=x.coord();x.up(-159)
 assert.deepEqual(x.coord(),pair);assert.equal(x.copies,0);assert.equal(x.changes,0)
 x.rest();assert.equal(x.state.selected,'b');assert.equal(x.changes,1)
})
test('animated: reversal bursts touch at most one final preview per frame',()=>{
 const x=harness();x.down();x.move(-30)
 for(let i=0;i<12;i++){x.move(-20);x.move(16);x.move(-14);x.move(-30);x.frame()}
 assert.equal(x.writes,1);assert.deepEqual(x.watch,['b']);x.fire('pointercancel');x.rest()
 assert.equal(x.state.selected,'a')
})
test('animated: immediate re-grab does not snap and a second short flick never drops both left edges',()=>{
 const x=harness();x.turn(-100);x.frame()
 const before=x.coord();x.down();assert.deepEqual(x.coord(),before)
 x.move(-38);const second=x.coord();x.up(-38)
 assert.deepEqual(x.coord(),second)
 for(let i=0;i<40;i++){
  const edges=x.coord().filter(n=>n!=null)
  assert.ok(Math.min(...edges)<=.1,'uncovered gap '+String(edges))
  x.frame()
 }
 x.rest();assert.equal(x.state.selected,'c')
})
test('animated: pending selection may be cleared, resized or interrupted without repopulating an old source',()=>{
 for(const reset of ['clear','resize','keydown']){
  const x=harness();x.turn(-115)
  if(reset==='clear'){x.deck.clear();x.state.selected='d';x.state.data={revision:1,stream:'other'}}
  else x.fire(reset)
  x.rest();assert.equal(x.state.selected,reset==='clear'?'d':'b')
  assert.equal(x.changes,reset==='clear'?0:1);assert.equal(x.book.dataset.arriving,undefined)
 }
})
test('animated: same revision and width roundtrip keeps exact history y; changed data retains anchor correction',()=>{
 const x=harness();x.ctx.scrollY=1200;x.state.view='history'
 for(let i=0;i<3;i++){
  x.turn(-140);x.rest();assert.equal(x.ctx.scrollY,0)
  x.turn(140);x.rest();assert.equal(x.ctx.scrollY,1200);assert.equal(x.state.view,'history')
 }
 x.turn(-140);x.rest();x.state.data.revision++;x.turn(140);x.rest();assert.equal(x.ctx.scrollY,1236)
})
test('animated: nonhorizontal and cancelled gestures never change the selected task or leave work behind',()=>{
 const x=harness();x.down();x.move(16,72);x.move(124,165);x.up(124);x.rest()
 assert.equal(x.state.selected,'a');assert.equal(x.writes,0)
 x.down();x.move(-120);x.move(14);x.fire('pointercancel');x.rest()
 assert.equal(x.state.selected,'a');assert.equal(x.state.filter,'active')
})

