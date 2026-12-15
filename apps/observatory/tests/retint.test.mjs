import {test} from 'node:test'
import a from 'node:assert/strict'
import {runInNewContext} from 'node:vm'
import fs from 'node:fs'
const file=s=>fs.readFileSync(new URL('../src/'+s,import.meta.url),'utf8')
const slice=(s,a,b)=>{const src=file(s);return src.slice(src.indexOf(a),src.indexOf(b))}
const builder=slice('interaction.js','const paletteTable=','function motion(')
function palette(){
 const log=[]
 const hit=s=>()=>log.push(s)
 const state={theme:'paper',view:'history'}
 const root={dataset:{theme:'paper'}}
 const theme=runInNewContext(builder+';theme',{
  state,document:{documentElement:root},Motion:{stop:hit('stop')},$ : ()=>({}),task:()=>true,
  safePrefs:{set:hit('persist')},Ambient:{draw:hit('draw'),resetStudio:hit('restore')},Glass:{discardMaterials:hit('detach'),retint:hit('retint')},
  paintTrace:hit('trace'),paintGlass:hit('sync')
 })
 return {log,root,theme,state}
}
test('重复点选同一光境不重绘、不废弃贴片、不刷新图谱',()=>{
 const f=palette()
 f.theme('paper');f.theme('paper');a.deepEqual(f.log,[])
 f.theme('starry')
 a.equal(f.root.dataset.theme,'starry')
 a.equal(f.log.filter(x=>x==='draw').length,1)
 a.equal(f.log.includes('retint'),true)
 a.equal(f.log.includes('detach'),false)
 f.log.length=0;f.theme('starry');a.deepEqual(f.log,[])
})
test('恢复默认时无论原先主题如何，只画一次，并按新底色采样',()=>{
 for(const hasChanged of [false,true]){
  const f=palette()
  if(hasChanged)f.theme('night')
  f.log.length=0;f.theme('paper',true)
  a.equal(f.log.filter(x=>x==='restore').length,1)
  a.equal(f.log.filter(x=>x==='draw').length,0)
  a.equal(f.state.theme,'paper')
  a.equal(f.root.dataset.theme,'paper')
 }
})
function glass(){
 const pending=new Map(),active=new Map(),document={hidden:false}
 let n=0
 const frame=()=>{for(const [id,fn] of [...pending])if(pending.delete(id))fn()}
 const env={document,active,requestAnimationFrame:f=>{pending.set(++n,f);return n},cancelAnimationFrame:i=>pending.delete(i),
  clearTimeout(){},webgl:{add(){},wake(){}},mountQueue:[],mountRaf:0,ranges:new Map(),switches:new Map(),tracks:new Map(),reduced(){return false}}
 const s=slice('glass.js',' let deckHeld=', ' function updateBadge(')
 const api=runInNewContext(s+'\n;({addOptic,armDeck,holdDeck,retint})',env)
 const mounted=['card','sheet','mast','studio','tile','dock','offscreen'].map(kind=>{
  const key={dataset:{optics:'webgl2',lens:kind},isConnected:true,closest:()=>null}
  const view={dirty:false,repaint:false,step:()=>true,visible:kind!=='offscreen'}
  const item={key,view,domCache:{},inStudio:kind==='studio'}
  active.set(key,item)
  api.addOptic(view)
  return item
 })
 const visible=()=>mounted.filter(x=>x.view.visible).map(x=>x.key.dataset.lens)
 const settle=()=>{for(let i=0;i<35&&pending.size;i++)frame();a.equal(pending.size,0)}
 return {api,mounted,active,document,pending,frame,visible,settle}
}
test('换色不销毁已连接透镜；旧色让位，分帧回填，新的拖动可中断',()=>{
 const f=glass(),before=[...f.active.values()]
 f.api.retint()
 a.deepEqual([...f.active.values()],before)
 for(const v of before){
  a.notEqual(v.key.dataset.optics,'webgl2')
  a.ok(v.domCache.dirty&&v.view.dirty&&v.view.repaint)
 }
 a.deepEqual(f.visible(),[])
 f.frame();f.frame()
 a.ok(f.visible().length>=1&&f.visible().length<6)
 f.api.armDeck(true);f.frame();a.deepEqual(f.visible(),[])
 f.api.holdDeck(true);f.api.armDeck(false);f.frame();a.deepEqual(f.visible(),[])
 f.api.holdDeck(false);f.settle()
 a.deepEqual(f.visible(),['card','sheet','mast','studio','tile','dock'])
})
test('短时连选只照亮最后一次；视窗藏起不遗留屏蔽',()=>{
 const f=glass()
 for(let i=0;i<8;i++)f.api.retint()
 a.equal(f.pending.size,1)
 const hidden=f.mounted.at(-1)
 hidden.view.visible=true
 f.frame();f.document.hidden=true;f.settle()
 f.document.hidden=false
 a.equal(f.visible().length,7)
})
test('工坊内第一次设置局部色板，不触发原版引擎的整页 data-theme 观察器',()=>{
 const attrs=[],paints=[],state={theme:'paper'},cfg={asciiColor:'auto'}
 const row={dataset:new Proxy({},{set(t,k,v){attrs.push(k);t[k]=v;return true}}),querySelectorAll:()=>[]}
 const drawer={querySelector:s=>s==='.st-inks'?row:null}
 const api=runInNewContext(slice('studio.js',' function syncInk(', ' function applyInk(')+';syncInk',{
  state,Ambient:{inkColor(){return '#ffa025'}},drawer,document:{},paintProofs(){paints.push(1)},
  $:id=>id==='#stStarPhysics'?null:{getAttribute(){return null}}
 })
 api(cfg);api(cfg);state.theme='starry';api(cfg)
 a.ok(!attrs.includes('theme'))
 a.equal(attrs.length,2)
 a.equal(paints.length,3)
})
