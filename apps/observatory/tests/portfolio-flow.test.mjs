import {test} from 'node:test'
import a from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import * as c from '../src/contract.mjs'
const code=['views.js','overview.js'].map(s=>readFileSync('src/'+s,'utf8')).join('\n')
const at='2026-12-13T08:00:00.000Z',actor={name:'海棠'}
const slot=(id,phase,extra={})=>({id,title:id+'题目',phase,group:'观察',source:'agent',actor,updatedAt:at,confirmedAt:at,staleAfter:600,next:'核对页码。',...extra})
const kit=(tasks,marks=[])=>{
 const data=c.snapshot({schema:1,stream:'spec',revision:1,observedAt:at,tasks,events:[]})
 const state={data,mode:'live',link:'ok',selected:data.tasks[0]?.id}
 let text='',raw='',head=''
 const seen=new Set(marks)
 const p=runInNewContext(code+'\n;({showPortfolio,visibleTasks,phaseFor,boardCollection})',{
  ...c,state,ICONS:{},VARIANT:'qa',Date:class extends Date{static now(){return Date.parse(at)+9000}},
  document:{querySelector(){return null}},matchMedia(){return {matches:false}},
  ResizeObserver:class{observe(){}},window:{addEventListener(){}},
  popup:{classList:{add(){}},querySelector(){return null}},Triage:{matches:(t,m)=>m==='handled'&&seen.has(t.id),controls:()=>''},
  dialog(limit,html,kind,drawer,btn){raw=html;head=btn??'';text=html.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim()}
 })
 return {seen,state,follow:p.boardCollection,go(m){p.showPortfolio(m);return {text,raw,head}}}
}
test('归入完成的待验收不会挡在当前任务前，也不冒充已验收',()=>{
 const f=kit([slot('old','review'),slot('now','running'),slot('warn','blocked')],['old'])
 const s=f.go('all').text
 a.ok(s.indexOf('warn题目')<s.indexOf('now题目')&&s.indexOf('now题目')<s.indexOf('old题目'))
 const d=f.go('done').text
 a.match(d,/已处理/);a.match(d,/待验收/);a.doesNotMatch(d,/验收完成|now题目|warn题目/)
})
test('处理与撤销改变列表和计数，确认依据独立保留',()=>{
 const f=kit([slot('review','review'),slot('other','running')])
 a.match(f.go('watch').text,/review题目/)
 f.seen.add('review')
 a.doesNotMatch(f.go('watch').text,/review题目/)
 a.match(f.go('done').text,/review题目/)
 f.seen.delete('review')
 a.doesNotMatch(f.go('done').text,/review题目/)
 a.match(f.go('watch').text,/review题目/)
})
test('一个任务的状态只说一次，未接入不填每行，图谱进入标题栏',()=>{
 const r=kit([slot('a','review')]).go()
 a.equal(r.text.match(/待验收/g)?.length,1);a.ok(!/无资源记录|先列出|未提供下一步/.test(r.text))
 a.match(r.head,/data-action="map"/)
})
test('资源费用仍显示在个人已处理事项中，离线即更换为历史态',()=>{
 const b=kit([slot('pending','running',{resources:[{id:'g',name:'设备',source:'service',state:'active',mustRelease:true,at,rate:2.4,unit:'CU'}]})],['pending'])
 const x=b.go('cost').text
 a.match(x,/pending题目/);a.match(x,/2.4 CU\/时/)
 b.state.link='offline'
 a.match(b.go('cost').text,/曾占用.*待核对/)
 a.doesNotMatch(b.go('cost').text,/2.4 CU\/时/)
})
test('任务总览保留缺失数量、独立保存数、原始更新时间和可点击主体',()=>{
 const r=kit([slot('x','running',{progress:{made:null,total:111,saved:3,unit:'段'}})]).go()
 a.match(r.text,/产出未知|产出 未知/);a.match(r.text,/保存 3/);a.match(r.text,/更新.*16:00:00/)
 a.equal(r.raw.match(/data-action="task"/g)?.length,1);a.match(r.raw,/data-lens="tile"/)
})
test('总览的个人标记处理和状态到期走同一更新入口',()=>{
 const events=readFileSync('src/interaction.js','utf8')
 a.ok(events.slice(events.indexOf('function paint(',events.indexOf('const Triage'))).includes('refreshPortfolio('))
 a.match(code.slice(code.indexOf('function syncResources(')),/refreshPortfolio\(/)
})

test('从完成或关注里打开时，主列表也进入同组；有搜索词时不冲掉当前输入',()=>{
 const {state,seen,follow}=kit([slot('x','running'),slot('y','review')])
 state.search=''; state.filter='active'
 a.equal(follow('all','x'),'active')
 a.equal(follow('watch','y'),'watch')
 seen.add('y')
 a.equal(follow('done','y'),'done')
 a.equal(follow('cost','y'),'all')
 state.search='归档'
 a.equal(follow('done','y'),'active')
 a.equal(state.search,'归档')
})
test('资源未接入，不能写成已经核实没有占用',()=>{
 const {go}=kit([slot('x','running')])
 const s=go('cost').text
 a.match(s,/暂无资源记录/);a.doesNotMatch(s,/没有占用/)
})
