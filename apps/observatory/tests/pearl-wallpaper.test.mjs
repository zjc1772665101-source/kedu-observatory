import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const src=readFileSync(new URL('../src/ambient.js',import.meta.url),'utf8')
const studio=readFileSync(new URL('../src/studio.js',import.meta.url),'utf8')
const key='ke-v1-bg-img',prefs='ke-v1-studio',noop=()=>{}
const file=name=>({name,type:'image/jpeg',size:12})
function scene({loaded=false,full=false}={}){
 const images=[],reads=[],store=new Map()
 if(loaded){
  store.set(key,'data:image/jpeg;base64,eA==')
  store.set(prefs,JSON.stringify({bgMode:'image',customImgName:'旧图'}))
 }
 const api=runInNewContext(src.replace('  get canvas(){','  wall:()=>customImg,get canvas(){')+'\n;Ambient',{
  window:{addEventListener:noop},document:{
   getElementById:()=>null,documentElement:{dataset:{}},addEventListener:noop,
   createElement:()=>({getContext:()=>({drawImage(){}}),toDataURL:()=> 'data:image/webp;base64,eg=='})},
  performance:{now:()=>0},matchMedia:()=>({matches:true}),getComputedStyle:()=>({getPropertyValue:()=>''}),
  localStorage:{getItem:k=>store.get(k),setItem(k,v){if(k===key&&full)throw new Error('quota');store.set(k,v)},removeItem:k=>store.delete(k)},
  FileReader:class{constructor(){reads.push(this)}readAsDataURL(f){this.result=f.name}},
  Image:class{constructor(){this.naturalWidth=7680;this.naturalHeight=4320;images.push(this)}}
 })
 return {images,reads,store,api,read:()=>JSON.parse(store.get(prefs)),finish:()=>{reads.at(-1).onload();images.at(-1).onload()}}
}
test('Wallpaper: a delayed cold-start decode cannot resurrect a cleared wall',()=>{
 const s=scene({loaded:true});s.api.resetStudio();s.images[0].onload()
 assert.equal(s.api.getConfig().hasCustomImage,false)
 assert.equal(s.store.has(key),false)
})
test('Wallpaper: an unrelated color change does not disable a photo still being decoded',()=>{
 const s=scene({loaded:true});s.api.setConfig({asciiColor:'#be8061'});s.images[0].onload()
 assert.equal(s.api.getConfig().bgMode,'image')
 assert.equal(s.api.getConfig().customImgName,'旧图')
})
test('Wallpaper: loading last is not choosing last, even if an older image is already decoding',async()=>{
 const s=scene({loaded:true}),a=s.api.setImageFile(file('先选'))
 s.reads[0].onload()
 const b=s.api.setImageFile(file('后选'));s.finish()
 s.images[1].onload();s.images[0].onload()
 assert.equal((await b).ok,true)
 assert.equal((await a).cancelled,true)
 assert.equal(s.api.getConfig().customImgName,'后选')
 assert.equal(s.read().customImgName,'后选')
 assert.equal(s.store.get(key),'data:image/webp;base64,eg==')
})
test('Wallpaper: explicitly re-selecting mineral cancels even before FileReader returns',async()=>{
 const s=scene(),a=s.api.setImageFile(file('取消'))
 s.api.setConfig({bgMode:'mineral'});s.reads[0].onload()
 if(s.images.length)s.images[0].onload()
 assert.equal((await a).cancelled,true)
 assert.equal(s.images.length,0);assert.equal(s.store.has(key),false)
 assert.equal(s.api.getConfig().bgMode,'mineral')
})
test('Wallpaper: confirmed reset stays reset while a local file decodes',async()=>{
 const s=scene(),a=s.api.setImageFile(file('取消'))
 s.reads[0].onload();s.api.resetStudio();s.images[0].onload()
 assert.equal(s.read().bgMode,'mineral');assert.equal(s.store.has(key),false)
 assert.equal((await a).cancelled,true)
})
test('Wallpaper: a 7680×4320 image leaves a 1920×1080 working bitmap, not a full decode',async()=>{
 const s=scene(),a=s.api.setImageFile(file('宽幅'));s.finish()
 assert.equal((await a).ok,true)
 const wall=s.api.wall()
 assert.deepEqual([wall.naturalWidth||wall.width,wall.naturalHeight||wall.height],[1920,1080])
})
test('Wallpaper: quota exhaustion must not relabel a previously stored picture or delete its bytes',async()=>{
 const s=scene({loaded:true,full:true});s.images[0].onload()
 const a=s.api.setImageFile(file('仅此会话'));s.finish()
 assert.equal((await a).persisted,false)
 assert.equal(s.api.getConfig().customImgName,'仅此会话')
 assert.equal(s.store.get(key),'data:image/jpeg;base64,eA==')
 assert.equal(s.read().customImgName,'旧图')
 s.api.setConfig({asciiColor:'#bb6600'})
 assert.equal(s.read().customImgName,'旧图')
})
test('Wallpaper: failed local decode leaves the previous image intact',async()=>{
 const s=scene({loaded:true});s.images[0].onload()
 const a=s.api.setImageFile(file('失败'));s.reads.at(-1).onload();s.images.at(-1).onerror()
 assert.equal((await a).ok,false)
 assert.equal(s.api.getConfig().customImgName,'旧图')
 assert.equal(s.store.get(key),'data:image/jpeg;base64,eA==')
})
test('Wallpaper: corrupt startup picture falls back without breaking the drawer',()=>{
 const s=scene({loaded:true});s.images[0].onerror?.()
 assert.equal(s.api.getConfig().bgMode,'mineral')
 assert.equal(s.api.getConfig().hasCustomImage,false)
})
test('Wallpaper: a superseded operation never fires a misleading failure toast',async()=>{
 const seen=[],drawer={addEventListener:noop}
 const api=runInNewContext(studio+'\n;Studio',{document:{addEventListener:noop},$:s=>s==='#studioDrawer'?drawer:null,
 Ambient:{setImageFile:async()=>({ok:false,cancelled:true})},toast:x=>seen.push(x)})
 await api.handleImageFile(file('取消'))
 assert.deepEqual(seen,[])
})
test('Wallpaper: first and replacement drops survive panel replacement; other panels ignore them',()=>{
 const listeners={},files=[]
 const drawer={addEventListener:(event,fn)=>{listeners[event]=fn}}
 runInNewContext(studio.replace('let openState=false','let openState=true').replace("currentPane='tone'","currentPane='wall'"),{
  document:{addEventListener:noop},$:s=>s==='#studioDrawer'?drawer:null,
  Ambient:{setImageFile:async f=>{files.push(f.name);return {ok:false,cancelled:true}}}})
 for(const name of ['第一张','第二张','其他面板']){
  const root={classList:{add:noop,remove:noop}}
  const evt={target:{closest:q=>q==='#stPanel-wall'&&name!=='其他面板'?root:null},
             dataTransfer:{types:['Files'],files:[file(name)]},preventDefault(){this.prevented=true}}
  listeners.dragover(evt);listeners.drop(evt)
  assert.equal(!!evt.prevented,name!=='其他面板')
 }
 assert.deepEqual(files,['第一张','第二张'])
})
