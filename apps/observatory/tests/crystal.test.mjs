import test from 'node:test'
import {strict as a} from 'node:assert'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const src=readFileSync('src/glass.js','utf8'),sky=readFileSync('src/ambient.js','utf8')
const block=(s,f,l)=>s.slice(s.indexOf(f),s.indexOf(l,s.indexOf(f)+1))
test('晶透档：深色阅读板去掉原有半透明上限；仍保留正文保护和无边线',()=>{
 const p=runInNewContext(block(src,'function plateProfile','function paintsStars')+';plateProfile')
 const sample={tile:false,focus:false,dialog:false,press:0,hover:0,dark:true,clarity:{bendMul:1},mode:'authentic'}
 const normal=p(sample).frostFloor
 a.ok(normal>=.10&&normal<=.38)
 a.ok(p({...sample,dialog:true}).frostFloor>=.48)
 a.ok(p({...sample,focus:true}).frostFloor>normal&&p({...sample,focus:true}).frostFloor>=.40)
 const body=block(src,'     if(asPlate){','     if(isTrace){')
 a.match(body,/borderAlpha:0,outline:undefined/)
 a.match(body,/shadow:0/)
})
test('光学压力：有余量时保留引擎逐帧输出，投影仅在慢帧后按原形变参数工作',()=>{
 const project=runInNewContext(block(src,'function platePose','function paintsStars')+';platePose')
 for(const [w,h] of [[358,302],[920,380],[277,4750]]){
  const box={w,h,padX:6,padTop:8}
  for(const x of [0,w/2,w])for(const y of [0,h/2,h])for(const k of [-.4,.24,1,1.45]){
   const val=project(box,{x,y},k)
   const [tx,ty]=val.translate.split(' ').map(parseFloat),[sx,sy]=val.scale.split(' ').map(Number)
   a.ok(Math.abs(tx+(sx-1)*(w/2+6)-(x/w-.5)*k*2.6)<.01)
   a.ok(Math.abs(ty+(sy-1)*(h/2+8)-(y/h-.5)*k*2.6)<.01)
   a.ok(Math.abs((sx-1)*w-3.1*k)<.01)
   a.ok(Math.abs((sy-1)*h-2.6*k)<.01)
  }
  a.equal(project(box,{x:0,y:0},0),null)
 }
})
test('交互：只刷新指尖附近的反射，情境变更和真实按住仍完整失效',()=>{
 const near=runInNewContext(block(src,'function nearPaint','function repaintLive')+';nearPaint')
 const v={cx:158,cy:450,rx:46,ry:24},point={x:180,y:440,pointer:true,ripples:[]}
 a.ok(near(v,point));a.ok(!near(v,{...point,y:26}))
 a.ok(near(v,null));a.ok(near({...v,held:true},{...point,y:10}))
 a.ok(near(v,{...point,pointer:false,ripples:[{x:124,y:404,r:16}]}))
 a.ok(!near(v,{...point,pointer:false}))
})
test('背景：交互可快于 28Hz，重负载自动让路，空闲时不跟屏幕空转',()=>{
 const fn=(coarse,ms)=>runInNewContext(block(sky,'const cadence=','function enqueue')+';cadence',{cfg:{speed:1},coarsePtr:{matches:coarse},frameCost:ms})
 for(const mobile of [true,false]){
  a.ok(fn(mobile,1)(true)<=16.67)
  a.ok(fn(mobile,12)(true)>=42)
  a.equal(fn(mobile,1)(false),mobile?165:82)
 }
})

test('过载发生在按下之后时，释放阶段绝不把已弯曲的纹理再次放大',()=>{
 const gate=runInNewContext(block(src,'function projectOnContact','function platePose')+';projectOnContact')
 const box={w:350,h:300}
 a.ok(gate(box,true,false,true,true))
 for(const args of [[box,false,true,true,true],[box,false,false,true,true],[box,true,true,true,true],[box,true,false,false,true],[box,true,false,true,false],[null,true,false,true,true],[{w:112,h:48},true,false,true,true]])a.equal(gate(...args),false)
})
test('滚动过视口边缘后，折射背景保留有符号坐标和原始大小，不把半幅拉伸成整幅',()=>{
 const env={canvas:{width:800,height:1600},dpr:2,getPalette:()=>({set:{base:'#111'}})}
 const {sample,sampleRect}=runInNewContext(block(sky,'function sample(targetCtx,rect,tw,th)',' loadPrefs()')+';({sample,sampleRect})',env)
 const draws=[],fills=[],dst={save(){},restore(){},drawImage(...args){draws.push(args.slice(1))},fillRect(...a){fills.push(a)}}
 a.ok(sampleRect(dst,20,-150,130,300,6,8,100,300))
 a.deepEqual(draws[0],[40,-300,260,600,6,8,100,300]);a.equal(fills.length,1)
 a.ok(sampleRect(dst,360,20,150,74,0,0,150,74))
 a.deepEqual(draws[1],[720,40,300,148,0,0,150,74]);a.equal(fills.length,2)
 a.ok(sample(dst,{left:10,top:20,width:200,height:320},200,320));a.equal(fills.length,2)
 a.equal(sampleRect(dst,100,860,170,60,0,0,170,60),false);a.equal(draws.length,3)
})
