import {readFileSync} from 'node:fs'
import {strict as a} from 'node:assert'
import test from 'node:test'
import {runInNewContext} from 'node:vm'

const src=readFileSync('src/glass.js','utf8')
const boot=()=>{
 const s=src.slice(src.indexOf('function textureScale'),src.indexOf('function plateProfile'))
 return runInNewContext(s+';({textureScale,recordPlate,plateBudget})',{})
}
test('采样只随重负载收缩，单次编译、后台长间隔和小控件不触发',()=>{
 const {recordPlate,plateBudget}=boot()
 a.equal(plateBudget(),180000)
 for(let i=0;i<7;i++)recordPlate(4200,120)
 recordPlate(120000,180)
 recordPlate(120000,7)
 recordPlate(120000,178)
 recordPlate(120000,5)
 for(let i=0;i<7;i++)recordPlate(120000,2040)
 a.equal(plateBudget(),180000)
})
test('相邻大表面多次超时后只收一次，保留每个小控件原始采样',()=>{
 const {recordPlate,plateBudget,textureScale}=boot()
 for(let i=0;i<4;i++)recordPlate(128000,139)
 a.ok(plateBudget()>=64000&&plateBudget()<=102400)
 const w=plateBudget()
 for(let i=0;i<90;i++)recordPlate(170000,i%2?126:2)
 a.equal(plateBudget(),w)
 for(const dpr of [1,1.25,2,3]){
  for(const [x,y] of [[186,65],[372,428],[544,760],[390,12405]]){
   const q=textureScale(x,y,dpr,w)
   const dev=q*Math.min(dpr,2)
   a.ok(x*y*dev*dev<w+.2&&Math.max(x,y)*dev<=3072.01)
   if(x*y<24000)a.equal(q,textureScale(x,y,dpr))
  }
 }
})
test('背景光学预算同时覆盖工坊，倒角深度与采样率一同变换',()=>{
 const s=src.slice(src.indexOf('// The studio has its own bezel'),src.indexOf('if(isTrace){\n      const extra'))
 a.ok(s.includes('textureScale(cw,ch,window.devicePixelRatio,plateBudget())'))
 a.ok(s.includes('Math.min(24,shortSide*.34)*quality'))
 a.ok(!/plateStudio\?1:textureScale/.test(s))
 a.ok(s.includes('radius:radius*quality')&&s.includes('scale:r.width/Math.max(w*quality'))
})

