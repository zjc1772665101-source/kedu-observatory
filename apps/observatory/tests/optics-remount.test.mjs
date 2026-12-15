import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {strict as a} from 'node:assert'
import test from 'node:test'

const read=n=>readFileSync(new URL('../src/'+n,import.meta.url),'utf8')
const glass=read('glass.js')
const sync=glass.slice(glass.indexOf(' function sync(immediate='),glass.indexOf(' const modalOpen='))
const attrs=['data-lens','data-lens-track','data-glass-switch','data-glass-range']
function redraw(disconnected){
 const hosts=attrs.map(k=>({clientWidth:320,isConnected:true,hasAttribute:f=>k===f,dataset:{lens:'studio'}}))
 const collections=hosts.map((el,i)=>new Map([[el,{kind:'studio',view:{canvas:{parentNode:disconnected?null:el}},syncTarget(){}}]]))
 const [active,tracks,switches,ranges]=collections
 const dropped=[],mounted=[]
 const drop=i=>el=>{a.equal(el,hosts[i]);collections[i].delete(el);dropped.push(i)}
 const add=i=>el=>{a.equal(el,hosts[i]);mounted.push(i)}
 const noop=()=>{}
 const network={
  active,tracks,switches,ranges,detach:drop(0),detachTrack:drop(1),detachSwitch:drop(2),detachRange:drop(3),
  mount:add(0),mountTrack:add(1),mountSwitch:add(2),mountRange:add(3),
  mountQueue:[],mountRaf:0,queued:new Set(),forgetPlates:noop,updateBadge:noop,reduced:()=>false,webgl:null,
  document:{hidden:false,querySelectorAll:q=>hosts.filter((h,i)=>q.startsWith('['+attrs[i]+']'))}
 }
 runInNewContext(sync+'\n;sync(true)',network)
 return {dropped,mounted}
}
test('玻璃：宿主保留但内部重建时，旧表面必须释放并重挂，且每个宿主只有一个有效画布',()=>{
 const {dropped,mounted}=redraw(true)
 a.deepEqual(dropped,[0,1,2,3])
 a.deepEqual([...mounted].sort(),[0,1,2,3])
})
test('玻璃：完整的四类表面在无关状态刷新时不重复挂载',()=>{
 a.deepEqual(redraw(false),{dropped:[],mounted:[]})
})
test('玻璃：在重绘的短窗口内，只有真实且可见的画布才可取代底色',()=>{
 const css=read('folio.css')
 const rules=css.split('\n').filter(l=>l.startsWith('[data-lens][data-optics=webgl2]')&&l.includes('background:transparent!important'))
 a.equal(rules.length,1)
 a.match(rules[0],/:has\(>canvas\[data-glass-skip\]:not\(\[hidden\]\)\)/)
})

