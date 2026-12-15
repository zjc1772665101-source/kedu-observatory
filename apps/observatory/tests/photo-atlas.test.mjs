import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {strict as a} from 'node:assert'
import test from 'node:test'
const src=readFileSync('src/ambient.js','utf8')
function prepare(fail=false){
 const ctx=()=>({save(){},restore(){},setTransform(){},fillRect(){},drawImage(){},arc(){},fill(){},beginPath(){},moveTo(){},lineTo(){},stroke(){}})
 const bgCtx=ctx(),sampleCtx=ctx(),bgCache={},sampleCanvas={},document={documentElement:{dataset:{theme:'paper'}}}
 let reads=0
 sampleCtx.getImageData=(x,y,w,h)=>{
  reads++
  if(fail)throw Error('blocked sample')
  return {data:Uint8ClampedArray.from({length:w*h*4},(_,i)=>(i*35+reads*17)%255)}
 }
 const script=src.slice(src.indexOf(' const STYLES='),src.indexOf(' function draw(ts)'))
 const api=runInNewContext(script+'\n;'+[
  'w=353;h=491;dpr=1;Object.assign(cfg,{bgMode:"solid",bgSolidGlow:false,subject:"running",style:"dither"})',
  '({paint:(p={})=>{Object.assign(cfg,p);paintField(surface,w,h,4.8)},invalidate:()=>{bgDirty=true},photo:()=>photoData,plane:(dark,step)=>typeof photoGrid==="function"?photoGrid(w,h,Math.ceil(w/step),Math.ceil(h/step),step,dark):null})'
 ].join(';\n'),{document,surface:ctx(),bgCtx,sampleCtx,bgCache,sampleCanvas,isReduced:()=>true,Math})
 return {...api,reads:()=>reads}
}
test('依壁纸：普通色纸、关闭纹理不回读像素；需要时才取，重复绘制与换字形复用',()=>{
 const h=prepare()
 h.paint();a.equal(h.reads(),0)
 h.paint({subject:'photo',asciiEnabled:false});a.equal(h.reads(),0)
 h.paint({asciiEnabled:true});a.equal(h.reads(),1)
 const photo=h.photo();h.paint({style:'braille'});h.paint({asciiScale:1.8})
 a.equal(h.photo(),photo);a.equal(h.reads(),1)
 h.invalidate();h.paint();a.notEqual(h.photo(),photo);a.equal(h.reads(),2)
})
test('依壁纸：拒绝回读时退回原图形，不在每帧重试',()=>{
 const h=prepare(true)
 h.paint({subject:'photo'});h.paint();h.paint()
 a.equal(h.reads(),1);a.equal(h.photo(),null)
 h.invalidate();h.paint();a.equal(h.reads(),2)
})
test('依壁纸：暗色反向亮度与四周边界逐点相同；更换图片必须失效',()=>{
 const h=prepare()
 h.paint({subject:'photo'})
 for(const step of [8,13,21])for(const dark of [false,true]){
  const grid=h.plane(dark,step);a.ok(grid)
  const {value,x,y}=grid,bytes=h.photo()
  for(let i=-1;i<=Math.ceil(353/step);i++)for(let j=-1;j<=Math.ceil(491/step);j++){
   const u=Math.min(63,Math.max(0,Math.floor((i*step+step/2)/353*64)))
   const v=Math.min(60,Math.max(0,Math.floor((j*step+step/2)/491*61)))
   const k=(v*64+u)*4
   const shade=(bytes[k]*.2126+bytes[k+1]*.7152+bytes[k+2]*.0722)/255
   a.equal(value[x[i+1]+y[j+1]],dark?shade:1-shade)
  }
 }
 const previous=h.plane(true,12).value
 h.invalidate();h.paint();a.notEqual(h.plane(true,12).value,previous)
})
