import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

// Exercise the actual visibility bridge with a deterministic animation clock.
// The engine and browser are not emulated as performance evidence.
function fixture(){
 const source=readFileSync('src/glass.js','utf8')
 const cut=source.slice(source.indexOf(' let deckHeld='),source.indexOf(' function updateBadge('))
 const active=new Map(),queue=new Map(),frames=[],views=[],document={hidden:false}
 let next=0
 const visible=()=>views.filter(v=>v.el.isConnected&&v.visible).map(v=>v.el.dataset.lens)
 const frame=()=>{
  for(const [key,fn] of [...queue])if(queue.delete(key))fn()
  frames.push(visible())
 }
 const env={document,active,mountRaf:0,mountQueue:[],reduced:()=>false,webgl:{wake(){},add(){}},
  requestAnimationFrame:f=>{queue.set(++next,f);return next},cancelAnimationFrame:i=>queue.delete(i)}
 const bridge=runInNewContext(cut+'\n;({addOptic,holdDeck,armDeck})',env)
 for(const kind of ['removed','mast','card','sheet','tile','dock','outside']){
  const el={isConnected:kind!=='removed',dataset:{lens:kind},closest:()=>kind==='tile'}
  const view={el,visible:kind!=='outside',step:()=>true}
  active.set(el,{view});views.push(view);bridge.addOptic(view)
 }
 const end=()=>{for(let i=0;i<20&&queue.size;i++)frame();assert.equal(queue.size,0)}
 return {...bridge,frame,frames,views,queue,visible,active,document,end}
}
test('optics: potential tap suspends immediately, releases cleanly and remembers real intersection changes',()=>{
 const h=fixture()
 h.armDeck(true);assert.deepEqual(h.visible(),[]);assert.equal(h.views[1].step(),false)
 h.views.at(-1).visible=true;h.views[2].visible=false;h.armDeck(false)
 assert.deepEqual(h.visible(),['mast','sheet','tile','dock','outside'])
 assert.equal(h.views[1].step(),true)
})
test('optics: landing groups do not all relight at once or advance under a waiting finger',()=>{
 const h=fixture()
 h.holdDeck(true);h.holdDeck(false);h.frame();h.frame()
 assert.deepEqual(h.visible(),['card'])
 h.armDeck(true);h.frame();h.frame();assert.deepEqual(h.visible(),[])
 h.armDeck(false);assert.deepEqual(h.visible(),['card'])
 h.end();assert.deepEqual(h.visible(),['mast','card','sheet','tile','dock'])
 const counts=h.frames.slice(4).map(x=>x.length)
 for(let i=1;i<counts.length;i++)assert.ok(counts[i]-counts[i-1]<=1)
})
test('optics: cancelling an immediate second swipe resumes the interrupted optical pass, not an all-at-once burst',()=>{
 const h=fixture()
 h.holdDeck(true);h.holdDeck(false);h.frame();h.frame()
 h.armDeck(true);h.holdDeck(true);h.armDeck(false)
 h.active.delete(h.views[0].el)
 h.holdDeck(false)
 assert.deepEqual(h.visible(),[])
 h.frame();h.frame();assert.deepEqual(h.visible(),['card'])
 h.end();assert.deepEqual(h.visible(),['mast','card','sheet','tile','dock'])
})
test('optics: hidden tab discontinues activation and relinquishes any temporary visibility mask',()=>{
 const h=fixture()
 h.holdDeck(true);h.holdDeck(false);h.document.hidden=true
 h.end();assert.equal(h.queue.size,0);h.document.hidden=false
 assert.deepEqual(h.visible(),['mast','card','sheet','tile','dock'])
})
