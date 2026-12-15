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


test('reading a task: changing only viewport height does not eat the horizontal gesture',()=>{
 const x=harness()
 x.ctx.innerHeight=844
 x.down();x.move(-65)
 x.ctx.innerHeight=790
 x.fire('resize')
 x.move(-137);x.up(-137);x.rest()
 assert.equal(x.state.selected,'b')
 x.down();x.move(-62);x.ctx.innerWidth=740;x.fire('resize')
 x.move(-166);x.up(-166);x.rest()
 assert.equal(x.state.selected,'b')
})
test('changing the reading height keeps the second gesture responsive; true width change cancels it',()=>{
 const x=harness()
 x.ctx.innerHeight=700
 x.turn(-175);x.frame()
 x.down();x.move(-58)
 x.ctx.innerHeight=812;x.fire('resize')
 x.move(-133);x.up(-133);x.rest()
 assert.equal(x.state.selected,'c')
})
test('a short flick must include the final up position, even when move events are coalesced',()=>{
 const x=harness()
 x.down();x.move(-15);x.fire('pointerup',-132,0,28);x.rest()
 assert.equal(x.state.selected,'b')
 x.down();x.move(119);x.fire('pointerup',2,0,15);x.rest()
 assert.equal(x.state.selected,'b')
})
test('an edge pull cannot start a delayed move into an unrelated task',()=>{
 const x=harness()
 x.down();x.move(120);x.up(128);x.rest()
 assert.equal(x.state.selected,'a')
 x.down();x.move(-39);x.move(-4);x.fire('pointercancel');x.rest()
 assert.equal(x.state.selected,'a')
})


test('three compact committed flicks before the second handoff must reach the fourth task',()=>{
 const x=harness()
 x.turn(-38);x.turn(-38);x.turn(-38);x.rest()
 assert.equal(x.state.selected,'d')
 x.turn(38);x.turn(38);x.turn(38);x.rest()
 assert.equal(x.state.selected,'a')
})
test('capturing a new item before the pending cross cannot lose the intervening selection on cancel',()=>{
 const x=harness()
 x.turn(-38);x.turn(-38)
 x.down();x.move(-28);x.fire('pointercancel')
 x.rest()
 assert.equal(x.state.selected,'c')
})
test('a valid flick followed by two compact flicks to reverse direction preserves order',()=>{
 const x=harness()
 x.turn(-39);x.turn(-39);x.turn(39);x.rest()
 assert.equal(x.state.selected,'b')
})
test('pending crossing cannot re-open an old stream after revocation',()=>{
 const x=harness()
 x.turn(-38);x.turn(-38);x.deck.clear();x.state.selected='d';x.state.data={revision:1,stream:'other'}
 x.rest();assert.equal(x.state.selected,'d')
})


// Couple the production rail to the deck. Widths are deterministic; real timing is tested separately.
function withRibbon(start=0){
 const x=harness(),source=readFileSync('src/views.js','utf8')
 let left=start,reads=0,width=300,scroll=()=>{},ties=0
 const rail={dataset:{},clientWidth:width,scrollWidth:652,isConnected:true,
  get scrollLeft(){return left},set scrollLeft(value){left=value;scroll()},
  addEventListener(name,fn){if(name==='scroll'){scroll=()=>fn({target:rail});ties++}},
  getBoundingClientRect(){reads++;return {left:50,width:rail.clientWidth}},
  scrollTo(o){rail.scrollLeft=o.left},scrollBy(o){rail.scrollLeft+=o.left}}
 const items=['a','b','c','d'].map((value,index)=>({parentElement:rail,dataset:{value},
  getBoundingClientRect(){reads++;return {left:50+166*index-left,width:154}}
 }))
 items.forEach((it,i)=>{it.previousElementSibling=items[i-1];it.nextElementSibling=items[i+1]})
 const act=()=>items.find(item=>item.dataset.value===x.state.selected)
 rail.querySelector=act
 const ctx={...x.ctx,$:s=>s==='.task-ribbon'?rail:s.includes('ribbon-pill')?act():null}
 const from=source.indexOf('function centerActiveRibbon(')
 const rb=runInNewContext(source.slice(from,source.indexOf('function updateBookmark(',from))+
  ';({centerActiveRibbon,beginRibbonTrack:typeof beginRibbonTrack==="function"?beginRibbonTrack:undefined})',ctx)
 Object.assign(x.ctx,rb)
 return Object.assign(x,{rail,rb,read:()=>({left,reads,ties}),fit:w=>{rail.clientWidth=w;rb.centerActiveRibbon(true,true)}})
}
test('body displacement moves the active strip before release, with no second measurement',()=>{
 const x=withRibbon();x.down();x.move(-68)
 const p=x.read();assert.ok(p.left>11&&p.left<24)
 x.move(-182);assert.ok(x.read().left>42&&x.read().left<51)
 assert.equal(x.read().reads,p.reads)
 x.up(-182);x.rest();assert.equal(x.state.selected,'b')
 assert.ok(Math.abs(x.read().left-93)<1)
})
test('a cancelled pull returns to the manual scroll offset, including a reversed move',()=>{
 const x=withRibbon(45);x.down();x.move(-135)
 assert.ok(x.read().left>56);x.move(6);x.fire('pointercancel');x.rest()
 assert.equal(x.state.selected,'a');assert.equal(x.read().left,45)
})
test('blur between a committed selection and landing does not strand the selected label',()=>{
 const x=withRibbon();x.ctx.document.activeElement={isConnected:true,matches:()=>false}
 x.turn(-166);assert.equal(x.state.selected,'b')
 x.fire('blur');x.rest()
 assert.ok(Math.abs(x.read().left-93)<1)
 x.fit(210);assert.ok(Math.abs(x.read().left-138)<1)
})
test('ribbon overflow is directional, not a permanent mask over the final label',()=>{
 const x=withRibbon();const show=x.rb.centerActiveRibbon
 show();show();assert.equal(x.read().ties,1);assert.equal(x.rail.dataset.fade,'end')
 x.rail.scrollLeft=132;assert.equal(x.rail.dataset.fade,'both')
 x.rail.scrollLeft=x.rail.scrollWidth-x.rail.clientWidth;assert.equal(x.rail.dataset.fade,'start')
 x.fit(810);assert.equal(x.rail.dataset.fade,'none')
})
test('an unchanged refresh respects manual exploration; explicit task changes still center',()=>{
 const x=withRibbon();x.rb.centerActiveRibbon();x.rail.scrollLeft=177
 x.rb.centerActiveRibbon();x.fit(300);assert.equal(x.read().left,177)
 x.state.selected='c';x.rb.centerActiveRibbon();assert.equal(x.read().left,259)
})
test('re-grab across two committed flicks lands on the final task without a later rail correction',()=>{
 const x=withRibbon();x.turn(-160);x.frame()
 x.turn(-144);x.frame();x.turn(-146);x.rest()
 assert.equal(x.state.selected,'d');assert.ok(Math.abs(x.read().left-352)<1)
})


function tapBench(){
 const x=withRibbon(),lights=[],waves=[],stages=[],merge=[]
 x.ctx.Glass.light=()=>lights.push(x.state.selected)
 x.ctx.Motion.wave=()=>waves.push(x.state.selected)
 x.ctx.paintTrace=t=>stages.push(t.id)
 x.ctx.setData=d=>merge.push(d)
 return {x,lights,waves,stages,merge}
}
test('a pager press owns only one spring; expensive accent and paint wait for the landing',()=>{
 const {x,waves,lights,stages}=tapBench()
 x.deck.go(1);assert.equal(x.state.selected,'b');assert.equal(x.held,true)
 x.frame();x.frame();assert.ok(x.read().left>5&&x.read().left<93)
 assert.equal(waves.length+lights.length+stages.length,0)
 x.rest();assert.deepEqual(waves,['b']);assert.deepEqual(stages,['b']);assert.equal(x.read().left,93)
})
test('superseded pager presses cannot render a late wave or paint the previous task',()=>{
 const {x,waves,stages}=tapBench()
 x.deck.go(1);x.frame();x.deck.go(1);x.frame();x.deck.go(1)
 x.rest();assert.equal(x.state.selected,'d')
 assert.deepEqual(stages,['d']);assert.deepEqual(waves,['d'])
})
test('interrupting a tap finishes the selected surface but never consumes an unviewed edition',()=>{
 const {x,stages,waves,merge}=tapBench()
 x.state.pending={revision:7};x.deck.go(1);x.frame();x.fire('blur');x.rest()
 assert.equal(x.state.selected,'b');assert.equal(x.read().left,93)
 assert.deepEqual(stages,['b']);assert.equal(waves.length,0);assert.equal(merge.length,0)
})
test('revocation drops committed pager work, including late callbacks and any pending edition',()=>{
 const {x,waves,stages,merge}=tapBench()
 x.state.pending={revision:7};x.deck.go(1);x.frame();x.deck.clear();x.state.data={revision:1,stream:'other'};x.rest()
 assert.equal(merge.length,0);assert.equal(waves.length,0);assert.equal(stages.length,0)
})
test('an explicit jump and a reduced-motion page turn require no tracking frames',()=>{
 const {x,waves}=tapBench()
 x.deck.select('d',{immediate:true});assert.equal(x.held,false);x.rest()
 x.ctx.Glass.reduced=()=>true;x.deck.go(-1)
 assert.equal(x.held,false);x.rest();assert.equal(x.state.selected,'c');assert.equal(waves.length,0)
})

test('on horizontal lock, move the measured ribbon before attaching the incoming page',()=>{
 const x=withRibbon(),trace=[],begin=x.ctx.beginRibbonTrack,lead=x.ctx.leadMarkup
 x.ctx.beginRibbonTrack=(...args)=>{
  const apply=begin(...args)
  return dx=>{trace.push('ribbon');return apply(dx)}
 }
 x.ctx.leadMarkup=t=>{trace.push('prepare');return lead(t)}
 x.down();x.move(-126);assert.deepEqual(trace,['ribbon','prepare'])
 const dx=x.read().left;assert.ok(dx>0)
 x.move(-145);assert.deepEqual(trace,['ribbon','prepare','ribbon']);assert.ok(x.read().left>dx)
 x.fire('pointercancel');x.rest();assert.equal(x.state.selected,'a')
 assert.equal(x.read().left,0)
})

test('re-grab the landing page: measure and advance the strip before promoting its DOM',()=>{
 for(const [dx,expected] of [[-104,'c'],[113,'a']]){
  const x=withRibbon(),trace=[],begin=x.ctx.beginRibbonTrack,select=x.ctx.selection
  x.ctx.beginRibbonTrack=(...args)=>{
   trace.push('measure')
   const apply=begin(...args)
   return (...coords)=>{
    const left=x.read().left
    apply(...coords)
    if(x.read().left!==left)trace.push('scroll')
   }
  }
  x.ctx.selection=()=>{trace.push('commit');select()}
  x.turn(-180);x.frame();trace.length=0
  x.down();x.move(dx);assert.deepEqual(trace,['measure','scroll','commit'])
  const expectedLeft=Math.round(93*(1-x.coord()[0]/370))
  assert.equal(x.read().left,expectedLeft)
  x.up(dx);x.rest();assert.equal(x.state.selected,expected)
  assert.equal(x.read().left,expected==='c'?259:0)
 }
})
test('a cancelled re-grab returns to the committed page, not the old starting card',()=>{
 const x=withRibbon()
 x.turn(-148);x.frame();x.down();x.move(-181);x.fire('pointercancel');x.rest()
 assert.equal(x.state.selected,'b');assert.equal(x.read().left,93)
 x.turn(-154);x.rest();assert.equal(x.state.selected,'c');assert.equal(x.read().left,259)
})
