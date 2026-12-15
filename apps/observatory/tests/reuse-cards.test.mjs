import { test } from 'node:test'
import a from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const src=readFileSync('src/interaction.js','utf8')
const part=src.slice(src.indexOf('function patchShelf('),src.indexOf('function initialTask('))
const items='abcdef'.split('').map(id=>({id,note:'ok',attempt:1}))
function patch({old=items,next=items,entry='a',increased=true}={}){
 const held=[],made=[],counts={},heading={textContent:'6'}
 function node(k){
  const root={remove(){const i=held.indexOf(root);if(i>=0)held.splice(i,1)},
   get nextElementSibling(){return held[held.indexOf(root)+1]||null}}
  root.button={dataset:{value:k},parentElement:root}
  return root
 }
 held.push(...old.map(t=>node(t.id)))
 const stable=[...held]
 const sr={get nextElementSibling(){return held[0]||null}}
 const list={clientWidth:300,
  insertBefore(k,cursor){k.remove();held.splice(cursor?held.indexOf(cursor):held.length,0,k)},
  querySelectorAll:()=>held.map(x=>x.button),
  querySelector:s=>s.includes('role=status')?sr:held.find(x=>x.button.dataset.value===entry)?.button,
  parentElement:{querySelector:s=>({getAttribute:()=>'',setAttribute:(k,v)=>counts[s]=v,querySelector:()=>null})}}
 const state={selected:'a',data:{events:increased?[1]:[]}},out=[]
 const apply=runInNewContext(part+';typeof patchShelf==="function"?patchShelf:()=>false',{
  triageOn:()=>true,state,all:()=>next,visibleTasks:()=>next,queueEntry:el=>out.push(el.dataset.value),
  $:()=>heading,alertCount:()=>2,taskCounts:(n,v)=>[['all','全部',n],['watch','关注',v]],
  queueSummary:rows=>'筛选后 '+rows.length+' 个任务',
  taskRows:(rows,stop)=>{made.push(...rows.map(t=>t.id));return rows.map(t=>node(t.id))},
  document:{createElement:()=>({set innerHTML(ns){this.content={querySelectorAll:()=>ns.map(n=>n.button)}}})}
 })
 const ok=apply(list,{tasks:old,events:[]})
 return {ok,order:held.map(n=>n.button.dataset.value).join(''),alive:stable.filter(t=>held.includes(t)).length,
  made,out,counts:Object.values(counts),heading:heading.textContent,summary:sr.textContent}
}
test('顶部新任务仅生成新卡片，原任务与键盘停靠点保留，分组数量同步',()=>{
 const f=patch({next:[{id:'new',note:'arrived'},...items],entry:'d'})
 a.equal(f.ok,true);a.equal(f.order,'newabcdef');a.equal(f.alive,6)
 a.deepEqual(f.made,['new']);a.deepEqual(f.out,[])
 a.deepEqual(f.counts,['全部，7 项','关注，2 项']);a.equal(f.heading,'7');a.equal(f.summary,'筛选后 7 个任务')
})
test('其他条目重新排序、改执行轮次、筛掉键盘焦点，不能复用旧标记和旧停靠点',()=>{
 const [A,B,C,D,E,F]=items
 const f=patch({next:[{...D,attempt:2},C,{...B,note:'changed'},A,F],entry:E.id})
 a.ok(f.ok);a.equal(f.order,'dcbaf');a.equal(f.alive,3)
 a.deepEqual(f.made,['d','b']);a.deepEqual(f.out,['a'])
})
test('空摘要可能引用追加记录，不能只看任务对象；空集交回标准空态',()=>{
 const old=[...items,{id:'z',note:''}]
 a.deepEqual(patch({old,next:old}).made,['z'])
 a.deepEqual(patch({old,next:old,increased:false}).made,[])
 a.equal(patch({old,next:[]}).ok,false)
})

