import { test } from 'node:test'
import a from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const src=readFileSync('src/interaction.js','utf8')
const part=src.slice(src.indexOf('function pinList('),src.indexOf('function initialTask('))
const doc={activeElement:null}
const pin=runInNewContext(part+';typeof pinList==="function"?pinList:()=>null',{document:doc,queueCard:el=>el})
function queue(horizontal=false){
 const key=horizontal?'scrollLeft':'scrollTop'
 let reads=0
 const build=(ids,p)=>{
  const rows=ids.map((id,i)=>({dataset:{value:id},getBoundingClientRect(){
   reads++
   const x=65+(i*100)-list[key]
   return {left:x,top:x,right:x+84,bottom:x+84}
  }}))
  const list={clientWidth:300,[key]:p,querySelectorAll:()=>rows,contains:el=>rows.includes(el),getBoundingClientRect:()=>({top:65,left:65,right:365,bottom:365})}
  return list
 }
 const ids=Array.from({length:100},(_,i)=>'task-'+i)
 const old=build(ids,5050)
 return {old,key,ids,fresh:(items=ids,scroll=0)=>build(items,scroll),read:()=>reads}
}
test('视窗中部任务留在原位：顶部插入、批量重排和已有原生补偿，不二次滚动',()=>{
 for(const mode of [false,true]){
  const q=queue(mode),restore=pin(q.old,mode)
  a.ok(restore)
  for(const y of [0,5050,5150]){
   const fresh=q.fresh(['new',...q.ids],y)
   a.ok(restore(fresh))
   a.equal(fresh[q.key],5150)
  }
  a.ok(q.read()<=14)
 }
})
test('锚点被筛掉取相邻任务；全部移除则回退，刚到顶部不强留',()=>{
 const q=queue(),restore=pin(q.old)
 a.ok(restore)
 const fresh=q.fresh(q.ids.filter(id=>id!=='task-52'))
 a.equal(restore(fresh),true)
 a.equal(fresh[q.key],5050)
 a.equal(restore(q.fresh(['else'])),false)
 a.equal(pin(q.fresh()),null)
})
test('键盘正在操作的可见任务优先；滚出屏幕的旧焦点不截走位置',()=>{
 for(const mode of [false,true]){
  const q=queue(mode)
  const pushed=q.fresh([...q.ids.slice(0,51),'new',...q.ids.slice(51)])
  doc.activeElement=q.old.querySelectorAll()[50]
  a.ok(pin(q.old,mode)?.(pushed))
  a.equal(pushed[q.key],5050)
  doc.activeElement=q.old.querySelectorAll()[0]
  a.ok(pin(q.old,mode)?.(pushed))
  a.equal(pushed[q.key],5150)
  doc.activeElement=null
 }
})
