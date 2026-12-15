import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import * as contract from '../src/contract.mjs'
const read=name=>readFileSync(new URL('../src/'+name+'.js',import.meta.url),'utf8')
const ui=[read('views'),read('overview'),'({leadMarkup,summaryView,actorPanel,logPanel,logResult,eventRows})'].join('\n')
const time=m=>new Date(Date.parse('2026-12-13T18:04:00Z')+m*60000).toISOString()
const brief='三张表已核验，正在对照图例。'
const event={taskId:'dot-map',id:'checkpoint',seq:1,source:'agent',at:time(0),actor:'芒种',kind:'progress',text:brief,attempt:1}
const plain=html=>html.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim()
function scene(task={},events=[event],options={}){
 const data=contract.snapshot({schema:1,stream:'case',revision:1,observedAt:time(1),tasks:[{
  id:'dot-map',title:'图集校对',phase:'running',source:'agent',group:'协作任务',actor:{name:'芒种',role:'复核'},
  note:brief,updatedAt:time(0),confirmedAt:time(-2),staleAfter:600,...task}],events})
 const t=data.tasks[0],state={data,selected:t.id,mode:'live',view:'overview',link:'ok',filter:'all',reading:'made',unfolded:new Set(),...options}
 const pane=runInNewContext(ui,{...contract,state,Date:class extends Date{static now(){return Date.parse(data.observedAt)}},ICONS:{Circle:''},VARIANT:'worker',Collab:{policyFor:()=>({}),dailySummary:()=>'每 60 秒'},
  window:{addEventListener(){}},document:{querySelector:()=>({})},matchMedia:()=>({matches:false}),ResizeObserver:class{observe(){}}})
 return {pane,t,state,body:()=>pane.summaryView(t),hero:()=>pane.leadMarkup(t),actor:()=>pane.actorPanel(t)}
}
test('Receipts: a single report quoted by the headline needs no duplicate identity panel',()=>{
 const s=scene(),panel=s.body(),screen=plain(s.hero()+panel)
 assert.equal((screen.match(/芒种/g)||[]).length,1)
 assert.equal((screen.match(/三张表/g)||[]).length,1)
 assert.equal((panel.match(/data-action="ticket"/g)||[]).length,1)
 assert.equal((panel.match(/data-action="owner"/g)||[]).length,0)
 assert.match(panel,/原始回报/)
 assert.match(panel,/data-policy-summary.*?每 60 秒/)
 assert.match(panel,/dot-map:agent:checkpoint/)
 assert.match(s.hero(),/data-action="owner"/)
 assert.match(s.actor(),/复核/)
})
test('Receipts: irreducible provenance and requested-only model remain visible',()=>{
 const s=scene({actor:{name:'芒种',requested:'Astra'},updatedAt:time(1)},[{...event,actor:'白露',source:'reviewer'}])
 const panel=plain(s.body())
 assert.match(panel,/白露/)
 assert.match(panel,/独立验收/)
 assert.match(panel,/要求.*Astra.*实际.*(未证实|待核实|待实证)/)
 assert.match(panel,/记录更新.*02:05:00/)
})
test('Receipts: different note, retry, explicit history or active matching filter never collapse into the brief row',()=>{
 for(const s of [scene({note:'现已转交用户。'}),scene({attempt:2}),scene({},[event],{view:'history'}),scene({},[event],{logs:{q:'表',limit:30}})]){
  assert.match(plain(s.body()),/三张表/)
 }
})
test('Receipts: an empty timeline is not a failed search and has no dead reset button',()=>{
 const s=scene({},[]),html=s.body()
 assert.doesNotMatch(html,/没有匹配记录|data-action="clearEvents"/)
 assert.match(html,/暂无记录|尚无记录|还没有记录/)
})
test('Receipts: the appended stale warning need not duplicate a full receipt',()=>{
 const s=scene({confirmedAt:time(-45)})
 assert.match(plain(s.hero()),/未收到新确认/)
 assert.equal((plain(s.hero()+s.body()).match(/三张表/g)||[]).length,1)
 assert.match(s.body(),/原始回报/)
})
test('Receipts: a reminder, error and retry stay distinguishable from new progress even on a source card',()=>{
 for(const kind of ['warn','error','retry','recover','verify','note']){
  const s=scene({},[{...event,kind}])
  const body=s.body()
  assert.match(body,new RegExp('data-event-kind="'+kind+'"'))
  assert.equal((body.match(/data-action="ticket"/g)||[]).length,1)
  assert.doesNotMatch(body,/data-event-kind="progress"/)
 }
})

test('Profile: one verified model and its source, not two copies of the same model',()=>{
 const p=scene({actor:{name:'芒种',role:'执行',requested:'Astra Max',confirmed:'Astra Max',proof:{source:'service',at:time(-4)}}})
 const raw=p.actor(),face=plain(raw.split('<details')[0])
 assert.equal((face.match(/Astra Max/g)||[]).length,1)
 assert.match(face,/实证模型/);assert.match(face,/与要求(模型)?一致/)
 assert.match(face,/服务状态.*02:00:00/);assert.match(face,/第 1 次/)
 assert.match(raw,/<details[^>]*>[\s\S]*原始说明.*三张表.*任务代号.*dot-map/)
 assert.doesNotMatch(face,/三张表/)
})
test('Profile: mismatch and missing model observations remain distinct before disclosure',()=>{
 const model=opts=>plain(scene({actor:{name:'芒种',...opts}}).actor().split('<details')[0])
 const mismatch=model({requested:'Astra Max',confirmed:'Astra High',proof:{source:'monitor',at:time(-2)}})
 assert.match(mismatch,/要求模型 Astra Max/);assert.match(mismatch,/实证模型 Astra High/)
 assert.doesNotMatch(mismatch,/与要求(模型)?一致/)
 const pending=model({requested:'Astra Max'})
 assert.match(pending,/实证模型 未证实/);assert.match(pending,/要求模型 Astra Max/)
 assert.doesNotMatch(pending,/与要求(模型)?一致/)
 const empty=model({});assert.match(empty,/要求模型 未指定/);assert.match(empty,/实证模型 未证实/)
})
test('Profile: show the real progress and check, never substitute the last passive record',()=>{
 const raw=scene({source:'monitor',actor:{name:'活动记录'},progressAt:time(-6),confirmedAt:time(-3)}).actor()
 const face=plain(raw.split('<details')[0])
 assert.match(face,/执行者待确认/);assert.match(face,/上次确认进展 12\/14 01:58:00/)
 assert.match(face,/上次检查 12\/14 02:01:00/)
 assert.doesNotMatch(face,/02:04:00/)
 assert.match(plain(raw),/最近记录 12\/14 02:04:00/)
 const noClock=plain(scene({confirmedAt:null,progressAt:null}).actor().split('<details')[0])
 assert.match(noClock,/上次检查 尚未确认/)
 assert.match(noClock,/上次确认进展 暂无/)
 assert.doesNotMatch(noClock,/02:04:00/)
})
