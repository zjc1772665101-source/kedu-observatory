import test from 'node:test'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {strict as a} from 'node:assert'
const source=readFileSync(new URL('../src/glass.js',import.meta.url),'utf8')
function experiment(){
 let k=0,ticks=0
 const frames=new Map(),timers=new Map(),active=new Map(),ranges=new Map(),document={hidden:false}
 const requestAnimationFrame=f=>{frames.set(++k,f);return k}
 const api=runInNewContext(source.slice(source.indexOf(' let deckHeld='),source.indexOf(' function updateBadge('))+'\n;({addOptic,tune,settleTune,deferArt,stopTuning})',{
  active,ranges,document,webgl:{wake(){ticks++},add(){}},reduced:()=>false,
  requestAnimationFrame,cancelAnimationFrame:n=>frames.delete(n),setTimeout:f=>{timers.set(++k,f);return k},clearTimeout:n=>timers.delete(n)
 })
 const entries=['mast','card','sheet','studio','range'].map((kind,i)=>{
  const el={dataset:{lens:kind},isConnected:true,closest:q=>q==='#studioDrawer'&&i>=3}
  const view={visible:true,step:()=>true,dirty:false,repaint:false}
  active.set(el,{view,kind,isPlate:i===1||i===2})
  api.addOptic(view)
  if(kind==='range')ranges.set(el,{view})
  return {el,view}
 })
 const slider={closest:q=>q==='.glass-range'?entries.at(-1).el:null}
 const frame=()=>{for(const [n,f] of [...frames])if(frames.delete(n))f()}
 const flush=()=>{for(const [n,f] of [...timers])if(timers.delete(n))f()}
 const count=()=>entries.filter(p=>p.view.repaint).length
 return {...api,frames,timers,flush,frame,count,entries,slider,ticks:()=>ticks}
}
test('背景连续拖动：只保留手指下的玻璃滑块；8 次输入收敛为一次可中断的更新',()=>{
 const f=experiment()
 for(let i=0;i<8;i++){
  f.tune(f.slider);a.equal(f.deferArt(),true)
  a.deepEqual(f.entries.map(e=>e.view.visible),[false,false,false,false,true])
 }
 a.equal(f.timers.size,1);a.equal(f.count(),0)
 f.flush()
 a.deepEqual(f.entries.map(e=>e.view.visible),[true,true,true,true,true])
 for(let i=0;i<8;i++){
  const before=f.count()
  f.frame()
  a.ok(f.count()-before<=1,'one non-inspector surface per frame')
 }
 a.equal(f.count(),3)
 a.equal(f.deferArt(),false);a.equal(f.timers.size+f.frames.size,0)
})
test('背景连续拖动：新手势接管后不让旧调色偷跑；隐藏页面或退回静态时释放定时器与遮罩',()=>{
 const f=experiment()
 f.tune(f.slider);f.deferArt();f.settleTune();f.frame()
 f.tune(f.slider);f.deferArt();const before=f.count()
 f.frame();a.equal(f.count(),before)
 f.stopTuning();f.flush();f.frame()
 a.equal(f.timers.size+f.frames.size,0)
 a.equal(f.count(),before)
 a.ok(f.entries.every(e=>e.view.visible));a.equal(f.deferArt(),false)
})
test('背景连续拖动：保留原交叉观察，手势中滚出屏幕的表面不再补绘',()=>{
 const f=experiment()
 f.tune(f.slider);f.deferArt()
 f.entries[1].view.visible=false
 f.entries[2].el.isConnected=false
 f.settleTune();for(let i=0;i<6;i++)f.frame()
 a.equal(f.entries[1].view.visible,false)
 a.equal(f.count(),1)
})

