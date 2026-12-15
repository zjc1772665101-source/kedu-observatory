import test from 'node:test'
import {strict as a} from 'node:assert'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import * as contract from '../src/contract.mjs'

const read=n=>readFileSync(new URL('../src/'+n,import.meta.url),'utf8')
const src=[read('views.js'),read('overview.js'),'({leadMarkup,resourceSignal,resources,peek:typeof peekResources==="function"?peekResources:null,focusFacts,update:typeof syncResources==="function"?syncResources:null})'].join('\n')
const ms=Date.parse('2026-12-13T10:00:00Z'),at=m=>new Date(ms+m*60000).toISOString()
const entry=(id,m=0,state='active',n=2.4,unit='CU')=>({id,name:'算力 '+id,state,source:'service',at:at(m),rate:n,used:0,unit,mustRelease:true})
function testBed(resources,status={}){
 const actor={name:'测试员'},task={id:'parse',title:'图册校对',phase:'running',source:'agent',group:'检查',actor,updatedAt:at(0),confirmedAt:at(0),staleAfter:600,resources}
 const data=contract.snapshot({schema:1,stream:'case',revision:1,observedAt:at(5),tasks:[task],events:[]})
 const t=data.tasks[0],state={data,selected:t.id,view:'overview',filter:'active',search:'',reading:'made',mode:'live',link:'ok',unfolded:new Set(),bytes:500,...status}
 const overlays=[],dom={}
 const functions=runInNewContext(src,{...contract,state,ICONS:{},VARIANT:'private',Date:class extends Date{static now(){return ms+5*60000}},
  window:{addEventListener(){}},document:{querySelector:s=>dom[s]||null,querySelectorAll:()=>[]},matchMedia:()=>({matches:false}),ResizeObserver:class{observe(){}},
  popup:{classList:{add(){}},querySelector:()=>null},dialog:(title,html,kind)=>overlays.push({title,html,kind})})
 return {ui:functions,state,t,dom,overlays,rank:()=>functions.resourceSignal(t),body:()=>functions.resources(t)}
}
test('收费入口：查看实际资源证据不替换当前记录、筛选和选择',()=>{
 const f=testBed([entry('cloud')]);const card=f.ui.focusFacts(f.t)
 a.match(card,/data-action="resource"/);a.match(card,/查看资源证据/)
 f.ui.peek()
 const box=f.overlays.at(-1)
 a.equal(f.state.view,'overview');a.equal(box.title,'资源与费用')
 for(const item of ['图册校对','2.4','CU','记录费率','累计用量','算力 cloud','服务状态','18:00:00'])a.ok(box.html.includes(item),item)
})
test('混合时效：过期设备不能跟另一台新的设备一起宣称仍在使用，混合单位不合计',()=>{
 const fresh=entry('new'),old=entry('old',-20,'active',7,'元')
 for(const r of [[fresh,old],[old,fresh]]){
  const f=testBed(r),rank=f.rank()
  a.match(rank,/2\.4 CU\/时/);a.match(rank,/1 项待核对/)
  a.doesNotMatch(rank,/2 项占用中|7 元|9\.4/)
  a.match(f.body(),/历史费率/);a.match(f.body(),/记录费率/)
 }
})
for(const [k,v] of [['pause',true],['mode','file'],['link','offline'],['pending',{revision:2}]])test('读数历史化：'+k+' 不宣称当前仍在计费',()=>{
 const f=testBed([entry('a')],{[k]:v})
 a.match(f.rank(),/待核对/);a.match(f.body(),/历史费率/);a.doesNotMatch(f.body(),/记录费率/)
 a.match(f.body(),/曾占用/);a.doesNotMatch(f.body(),/>占用中</)
})
test('释放凭证是终态；零费率与未知费率不是同一件事',()=>{
 const old=testBed([entry('done',-40,'released',0)],{link:'offline'})
 a.equal(old.rank(),'资源已释放');a.match(old.body(),/已释放/);a.doesNotMatch(old.body(),/仍需确认释放|过期/)
 const free=testBed([entry('zero',0,'active',0)]),missing=testBed([entry('nothing',0,'active',null)])
 a.match(free.rank(),/0 CU\/时/);a.doesNotMatch(free.rank(),/未知/)
 a.match(missing.rank(),/费率未知/)
})
test('只有请求没有分配、已发起回收没有回执、未知状态，都不得改称已释放',()=>{
 for(const phase of ['pending','releasing','unknown']){
  const f=testBed([entry(phase,0,phase)])
  a.doesNotMatch(f.rank(),/已释放|占用中/)
  a.doesNotMatch(f.body(),/已确认释放/)
 }
})

test('The owner action exposes the verified model to assistive technology without treating a request as an observation',()=>{
 const {ui,t}=testBed([entry('cloud')])
 const actor=a=>({...t,actor:{name:'栗子',...a}})
 const observed=ui.focusFacts(actor({requested:'Astra Ultra',confirmed:'Astra · Max'}))
 a.match(observed,/aria-(?:label|description)="[^"]*已确认模型[： ]Astra · Max"/)
 a.doesNotMatch(observed,/Ultra/)
 const pending=ui.focusFacts(actor({requested:'Astra Ultra'}))
 a.doesNotMatch(pending,/已确认模型|Astra Ultra/)
 a.match(pending,/查看执行信息：栗子/)
 for(const item of [observed,pending]){
  a.match(item,/data-action="owner"/);a.match(item,/data-action="resource"/)
  a.match(item,/占用中 2\.4 CU\/时/)
 }
})
