import test from 'node:test'
import {strict as a} from 'node:assert'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const s=readFileSync('src/glass.js','utf8')
const slice=(from,to)=>{const i=s.indexOf(from),j=s.indexOf(to,i);a.ok(i>=0&&j>i);return s.slice(i,j)}
function setup(){
 let notify,quiet,raf=0
 const callbacks=new Map(),active=new Map(),mounted=[],touch=()=>{}
 const env={deckHeld:false,armed:false,scrollLockUntil:0,active,switches:new Map(),ranges:new Map(),onscreen:new Map(),
  document:{hidden:false},reduced:()=>false,webgl:{wake:touch},tracks:new Map(),IntersectionObserver:class{constructor(cb){notify=cb}observe(){}unobserve(){}},
  performance:{now:()=>0},setTimeout:f=>{quiet=f;return 1},clearTimeout:()=>{quiet=null},
  requestAnimationFrame:f=>{callbacks.set(++raf,f);return raf},cancelAnimationFrame:i=>callbacks.delete(i),
  mount(el){active.set(el,{isPlate:true,view:{}});mounted.push(el.id)},detach(el){active.delete(el)}
 }
 const api=runInNewContext(slice(' const observed=new Set()',' function mount(el)')+slice(' let mountQueue=',' function sync(')+' let settledScroll,ribbonRaf=0;\n'+slice(' const onAnyScroll='," document.addEventListener('scroll'")+';({watchPlate,onAnyScroll,forgetPlates})',env)
 const makeRail=(id='mapList')=>({id,matches:q=>q.includes('#'+id),contains:el=>el.rail===id})
 const rail=makeRail()
 const row=(id,r=rail)=>{const x={id,rail:r.id,isConnected:true,hasAttribute:k=>k==='data-lens'};api.watchPlate(x);return x}
 const reveal=(target,isIntersecting=true)=>notify([{target,isIntersecting}])
 const flush=()=>{let i=0;while(callbacks.size&&i++<16){const list=[...callbacks.values()];callbacks.clear();list.forEach(f=>f())}a.equal(callbacks.size,0)}
 return {env,row,reveal,scroll:(target=rail)=>api.onAnyScroll({target}),flush,mounted,makeRail,forget:api.forgetPlates,quiet:()=>quiet?.()}
}
test('long scrolling list skips transient optics and restores only the endpoint',()=>{
 const f=setup(),x=f.row('p1'),y=f.row('p2')
 f.scroll();f.reveal(x);f.flush();a.deepEqual(f.mounted,[])
 f.scroll();f.reveal(x,false);f.reveal(y);f.flush();a.deepEqual(f.mounted,[])
 f.quiet();f.flush();a.deepEqual(f.mounted,['p2'])
})
test('a pending frame from before scrolling is parked, without delaying unrelated optics',()=>{
 const f=setup(),q=f.row('p1'),b=f.row('else',f.makeRail('other'))
 f.reveal(q);f.scroll();f.reveal(b);f.flush();a.deepEqual(f.mounted,['else'])
 f.quiet();f.flush();a.deepEqual(f.mounted,['else','p1'])
})
test('a list replaced while moving cannot reattach a detached tile after rest',()=>{
 const f=setup(),old=f.row('gone'),next=f.row('new')
 f.scroll();f.reveal(old);f.flush();old.isConnected=false;f.forget()
 f.reveal(next);f.reveal(next);f.scroll();f.flush()
 f.quiet();f.flush();a.deepEqual(f.mounted,['new'])
})
test('switching between list scrollers does not lose either last visible card',()=>{
 const f=setup(),r=f.makeRail('tasks'),q=f.row('atlas'),t=f.row('tasks',r)
 f.scroll();f.reveal(q);f.scroll(r);f.reveal(t);f.flush();a.deepEqual(f.mounted,['atlas'])
 f.quiet();f.flush();a.deepEqual(f.mounted,['atlas','tasks'])
})
test('an ordinary page scroll must not suppress readout cards',()=>{
 const f=setup(),q=f.row('current')
 f.scroll(f.env.document);f.reveal(q);f.flush();a.deepEqual(f.mounted,['current'])
})
