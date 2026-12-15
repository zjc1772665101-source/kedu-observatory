import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import * as contract from '../src/contract.mjs'

// Exercise the production renderers against contract-normalized synthetic records.
const read=file=>readFileSync(new URL('../src/'+file,import.meta.url),'utf8')
const actions=read('interaction.js')
const source=[read('views.js'),read('overview.js'),
 actions.slice(actions.indexOf('function dataDialog()'),actions.indexOf('async function fingerprint(')),
 '({leadMarkup,taskRows,taskRibbonMarkup,progressLine,summaryView,showPortfolio,dataDialog,visibleTasks,filterTabs})'].join('\n')
const text=html=>html.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim()
const at=m=>new Date(Date.parse('2026-12-13T10:00:00Z')+m*60000).toISOString()
const actor={name:'测试员'}
function render(overrides={}){
 const task={id:'parse',title:'校对',phase:'running',source:'agent',group:'检查',actor,updatedAt:at(0),confirmedAt:at(0),staleAfter:600,...overrides}
 const data=contract.snapshot({schema:1,stream:'case',revision:1,observedAt:at(5),tasks:[task],events:[]})
 const t=data.tasks[0],state={data,selected:t.id,filter:'all',search:'',reading:'made',mode:'sample',unfolded:new Set(),bytes:500}
 let panel
 const ui=runInNewContext(source,{...contract,state,ICONS:{},VARIANT:'offline',
  window:{addEventListener(){}},document:{querySelector:()=>({})},matchMedia:()=>({matches:false}),ResizeObserver:class{observe(){}},
  popup:{classList:{add(){}},querySelector:()=>null},dialog:(_,html)=>{panel=text(html)},fingerprint(){},toast(){}})
 return {hero:ui.leadMarkup(t),rows:ui.taskRows(),ribbon:ui.taskRibbonMarkup([t]),summary:()=>text(ui.summaryView(t)),
  read:key=>{state.reading=key;return ui.progressLine(t)},portfolio:()=>{ui.showPortfolio();return panel},
  clocks:()=>{ui.dataDialog();return panel},
  facts:contract.stateOf(t,Date.parse(data.observedAt))}
}

test('17:40 confirmed vs 18:00 recorded, still stale at 18:05',async()=>{
 const r=render({confirmedAt:at(-20)})
 assert.equal(r.facts.stale,true)
 const hero=text(r.hero)
 assert.match(hero,/确认于\s*17:40:00/)
 assert.match(hero,/更新于\s*18:00:00/)
 assert.doesNotMatch(hero,/确认于\s*18:00|失败/)
 assert.match(r.summary(),/确认时刻.*?17:40:00.*?记录更新.*?18:00:00/)
 assert.match(r.clocks(),/所选任务确认.*?17:40:00.*?更新.*?18:00:00/)
 assert.match(r.portfolio(),/更新.*18:00:00/)
})
test('missing confirmation is not synthesized from the record time',async()=>{
 const r=render({confirmedAt:null})
 assert.doesNotMatch(text(r.hero),/确认于/)
 for(const s of [text(r.hero),r.summary(),r.clocks()])assert.match(s,/未确认.*?18:00:00/)
})
for(const [desc,extra,reason,tone] of [
 ['blocked child',{steps:[{id:'q',name:'复查',phase:'blocked',actor,updatedAt:at(0)}]},/步骤阻塞/,'blocked'],
 ['failed child',{steps:[{id:'q',name:'复查',phase:'failed',actor,updatedAt:at(0)}]},/步骤失败/,'failed'],
 ['unknown production',{progress:{made:null,saved:32,total:611,unit:'段'}},/产出未知/,'review'],
 ['missing save receipt',{progress:{made:611,saved:null,needsSave:true,total:611,unit:'段'}},/保存未知/,'review'],
 ['all produced, not all saved',{progress:{made:611,saved:608,total:611,unit:'段'}},/待保存/,'review'],
 ['unknown phase',{phase:'unknown'},/状态未知/,'review'],
 ['stale',{confirmedAt:at(-20)},/状态过期/,'review'],
 ['actual failure even if stale',{phase:'failed',confirmedAt:at(-20)},/失败/,'failed']
]){
 test(desc+' has a consistent warning across surfaces',()=>{
  const r=render(extra)
  assert.equal(r.facts.needsAttention,true)
  for(const html of [r.hero,r.rows]){
   assert.ok(html.includes('class="tag '+tone+'"'))
   assert.match(text(html),reason)
  }
  assert.ok(r.ribbon.includes('p-'+tone))
  assert.match(r.portfolio(),reason)
  if(extra.steps)assert.match(text(r.hero),/运行中.*复查/)
 })
}
test('missing counts never invent a bar or hide known saved numbers',()=>{
 const r=render({progress:{made:null,saved:32,total:611,unit:'段'}})
 assert.doesNotMatch(r.read('made'),/%/)
 assert.match(text(r.rows),/未知.*32/)
 const pending=render({progress:{made:611,saved:null,total:611,needsSave:true,unit:'段'}})
 assert.doesNotMatch(pending.read('saved'),/class="bar-primary"/)
 assert.match(text(pending.rows),/保存未知.*611/)
 assert.equal(pending.facts.finished,false)
 assert.doesNotMatch(render({progress:{made:10,total:null,unit:'个'}}).read('made'),/%/)
})
for(const [made,saved,total] of [[9999,9998,10000],[9988,9987,10000],[9999999999,9999999998,1e10]]){
 test('partial counts never round up to full '+made+'/'+total,async()=>{
  const r=render({progress:{made,saved,total,unit:'件'}})
  for(const html of [r.read('made'),r.read('saved'),r.rows]){
   assert.doesNotMatch(html,/100(?:\.0+)?%/)
   const widths=[...html.matchAll(/width:([\d.]+)%/g)].map(m=>+m[1])
   assert.equal(widths.length,2)
   assert.ok(widths.every(w=>w>99&&w<100))
  }
  assert.equal(r.facts.finished,false)
 })
}
test('full production is distinct from persistence and acceptance',()=>{
 const r=render({progress:{made:10000,saved:9999,total:10000,unit:'件'}})
 assert.match(text(r.read('made')),/100%/)
 assert.doesNotMatch(text(r.read('saved')),/100%/)
 assert.match(text(r.read('saved')),/99\.99%/)
 assert.equal(r.facts.finished,false)
 const ok=render({progress:{made:46,saved:46,total:64,unit:'件'}})
 assert.match(text(ok.hero),/71\.9%/)
 assert.match(ok.ribbon,/p-running/)
 assert.equal(ok.facts.needsAttention,false)
})
test('active resource of unknown rate is not a billing claim',()=>{
 const r=render({resources:[{id:'r',name:'服务',state:'active',source:'service',at:at(0)}]})
 assert.match(text(r.rows),/占用中/)
 assert.doesNotMatch(text(r.rows),/计费/)
 assert.match(text(r.hero),/费率未知/)
})

 test('personal handling moves a running card to Completed and undo returns it without faking acceptance',()=>{
 const t={id:'running',title:'运行中任务',phase:'running',group:'协作任务',actor,steps:[],resources:[],updatedAt:at(1200),staleAfter:300}
 const state={mode:'live',data:{tasks:[t]},filter:'active',search:'',sort:'recent'}
 let flag='none'
 const ui=runInNewContext(source,{...contract,state,ICONS:{},matchMedia:()=>({matches:true}),window:{addEventListener(){}},document:{querySelector:()=>({})},ResizeObserver:class{observe(){}},
  Triage:{matches:(_,kind)=>kind==='handled'&&flag==='handled'}})
 assert.equal(ui.visibleTasks()[0].id,'running')
 state.filter='watch';assert.equal(ui.visibleTasks().length,1)
 state.filter='active'
 flag='handled'
 assert.equal(ui.visibleTasks().length,0)
 state.filter='watch';assert.equal(ui.visibleTasks().length,0)
 assert.match(ui.filterTabs(1,0),/完成，1 项/)
 state.filter='done'
 assert.equal(ui.visibleTasks()[0].phase,'running')
 flag='none'
 assert.equal(ui.visibleTasks().length,0)
 state.filter='active'
 assert.equal(ui.visibleTasks()[0].id,'running')
})

test('旧记录：把时效写在出处，只出现一次，保留原句与切换计划的时间含义',()=>{
 const r=render({note:'三份复查报告刚刚到齐。',next:'等待最后一份复查。',confirmedAt:null,updatedAt:at(-15)})
 const h=text(r.hero)
 assert.ok(r.facts.stale)
 assert.match(h,/状态过期.*三份复查报告刚刚到齐。.*上次计划.*等待最后一份复查。/)
 assert.match(h,/上次.*运行中.*超 10 分钟.*未确认.*17:45:00/)
 assert.equal(h.match(/10 分钟/g)?.length,1)
 assert.equal(h.match(/未确认/g)?.length,1)
})
test('失败证据过期时，原因仍在正文；不能用不新鲜覆盖失败',()=>{
 const r=render({phase:'failed',note:'签名摘要未通过。',confirmedAt:at(-25),updatedAt:at(-20)})
 const h=text(r.hero)
 assert.match(h,/失败.*签名摘要未通过。.*未确认.*确认于 17:35:00.*更新于 17:40:00/)
 assert.equal(h.match(/签名摘要未通过/g)?.length,1)
})


test('keep short Chinese ordinals intact without modifying visible or copied task titles',()=>{
 for(const title of ['公园鸟类观察手册 · 第 2 卷，清点插图、收集修订并复核信息来源','城市地图 · 第17期 · 第八册','索引 A&B（复核）第三次','第１２章']) {
  const markup=render({title}).hero.match(/<h1>(.*?)<\/h1>/)[1]
  const expected=title.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  assert.equal(markup.replaceAll(/<\/?span[^>]*>/g,''),expected)
  assert.equal(markup.match(/<span class="ordinal">.*?<\/span>/g)?.length,title.split('第').length-1)
 }
})
test('angle brackets are still rejected by the contract before formatting',()=>{
 assert.throws(()=>render({title:'索引 A&B <复核> 第三次'}),/UNSAFE_TEXT/)
})
test('ordinary labels and large values avoid accidental ordinal wrapping',()=>{
 const title='临时 第 1234567 次，主章：12 · 报告 A'
 assert(render({title}).hero.includes('<h1>'+title+'</h1>'))
})
