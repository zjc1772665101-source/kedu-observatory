import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {strict as a} from 'node:assert'
import test from 'node:test'
const src=readFileSync('src/ambient.js','utf8')
const field=src.slice(src.indexOf(' const STYLES='),src.indexOf(' function draw(ts)'))
function stage(){
 let ops=0
 const math=Object.create(Math)
 for(const k of ['cos','sin'])math[k]=x=>{ops++;return Math[k](x)}
 const sample=runInNewContext(field+'\n;({scalarSculpture,CONCRETE_SUBJECTS})',{Math:math})
 return {...sample,ops:()=>ops}
}
test('光境：同帧复用旋转，跨形态不串色，再回首帧完全一致',()=>{
 const {scalarSculpture:f,CONCRETE_SUBJECTS:keys,ops}=stage()
 const all=t=>keys.map(k=>({...f(k,.315,-.182,t)}))
 const first=all(0),later=all(3.1)
 a.notDeepEqual(later,first)
 a.deepEqual(all(0),first)
 const before=ops()
 for(let i=0;i<100;i++)f('orbit',i*.009,.22,0)
 a.equal(ops()-before,0)
})
test('光境：切回预览固定时码不会沿用上一帧的位移或照明',()=>{
 const {scalarSculpture:f,CONCRETE_SUBJECTS:keys}=stage()
 for(const key of keys){
  const ref=stage().scalarSculpture
  f('running',.25,.36,147)
  const s=f(key,.362,-.134,1.4),r=ref(key,.362,-.134,1.4)
  a.deepEqual([s.v,s.warm],[r.v,r.warm],key)
 }
})
