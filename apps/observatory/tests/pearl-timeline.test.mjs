import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import * as contract from '../src/contract.mjs'
const read=name=>readFileSync(new URL('../src/'+name+'.js',import.meta.url),'utf8')
const ui=[read('views'),read('overview'),read('bench'),'({traceMarkup,logPanel,logResult,filteredLogs,showTicket,locate,eventRows})'].join('\n')
const time=m=>new Date(Date.parse('2026-12-14T00:00:00Z')+m*60000).toISOString()
const events=['start','error','progress','recover','progress'].map((kind,i)=>({
 taskId:'folio',id:'e'+i,seq:i+1,source:'agent',at:time(i),actor:i===3?'小树':'芒种',kind,
 text:['上次分组','纸面错位','原标题','重新对齐','最新版标题'][i],attempt:i<2?1:2
}))
const cases=(patch={})=>{
 const data=contract.snapshot({schema:1,stream:'case',revision:1,observedAt:time(6),tasks:[{
 id:'folio',title:'图集校对',phase:'running',source:'agent',group:'校对',actor:{name:'芒种'},attempt:2,
 note:'进行中',updatedAt:time(5),staleAfter:600}],events})
 const t=data.tasks[0],blankLogs=()=>({q:'',actor:'',step:'',try:'',kind:'',source:'',limit:30})
 const state={data,selected:t.id,mode:'sample',view:'overview',logs:{...blankLogs(),...patch}}
 const noop=()=>{}
 let modal=''
 const pane=runInNewContext(ui,{...contract,state,ICONS:{Circle:''},VARIANT:'offline',blankLogs,
  window:{addEventListener:noop},document:{documentElement:{dataset:{}},addEventListener:noop,querySelector:()=>({}),querySelectorAll:()=>[]},
  isDarkPalette:()=>false,matchMedia:()=>({matches:false}),ResizeObserver:class{observe(){}},
  dialog:(title,html)=>{modal=html},popup:{classList:{add:noop},dataset:{}},dismiss:noop,view:key=>{state.view=key}})
 return {pane,t,state,panel:()=>pane.logPanel(t),trace:()=>pane.traceMarkup(t),
  detail:i=>{pane.showTicket(contract.eventKey(events[i]));return modal},jump:i=>pane.locate(contract.eventKey(events[i]))}
}
test('Timeline: the playback ruler and list follow the exact same filter including latest match',()=>{
 const s=cases({kind:'problems'})
 const trace=s.trace()
 assert.match(trace,/max="1"/)
 assert.match(trace,/2 \/ 2/)
 assert.match(trace,/重新对齐/)
 assert.doesNotMatch(trace,/最新版标题/)
 assert.deepEqual(Array.from(s.pane.filteredLogs(s.t),x=>x.seq),[4,2])
})
test('Timeline: single and empty matches do not offer unrelated replay, nor two redundant clear actions',()=>{
 const s=cases({kind:'error'})
 assert.equal(s.trace(),'')
 const html=cases({q:'没有这个条目'}).panel()
 assert.equal((html.match(/data-action="clearEvents"/g)||[]).length,1)
 assert.doesNotMatch(html,/id="reel"|最新版标题|重新对齐/)
})
test('Timeline: previous/next remain scoped while incident evidence still sees surrounding receipts',()=>{
 const s=cases({kind:'problems'}),ticket=s.detail(1)
 assert.match(ticket,/data-action="ticket" data-value="folio:agent:e3"/)
 assert.doesNotMatch(ticket,/data-action="ticket" data-value="folio:agent:e2"/)
 assert.match(ticket,/上次分组/)
 assert.match(ticket,/重新对齐/)
})
test('Timeline: jumping into a filtered receipt preserves the selected lens',()=>{
 const s=cases({q:'对齐',actor:'小树'})
 s.jump(3)
 assert.equal(s.state.view,'history')
 assert.equal(s.state.logs.q,'对齐')
 assert.equal(s.state.logs.actor,'小树')
})
test('Timeline: stepping out of a filter can still locate a direct event from another source',()=>{
 const s=cases({q:'对齐'})
 s.jump(1);assert.equal(s.state.view,'history')
 assert.ok(s.pane.filteredLogs(s.t).some(e=>e.seq===2))
})
test('Timeline: changing query or task never reuses another event group',()=>{
 const s=cases({q:'标题'})
 assert.equal(s.pane.filteredLogs(s.t).length,2)
 s.state.logs.q='　错位　'
 assert.deepEqual(Array.from(s.pane.filteredLogs(s.t),x=>x.seq),[2])
 s.state.logs.q='';s.state.logs.try='2'
 assert.deepEqual(Array.from(s.pane.filteredLogs(s.t),x=>x.seq),[5,4,3])
 s.state.data={...s.state.data,events:[]}
 assert.equal(s.pane.filteredLogs(s.t).length,0)
})
test('Timeline: locating the second issue places the thumb on that exact receipt, not the previous one',()=>{
 const s=cases({kind:'problems'})
 s.state.cursor=contract.eventKey(events[3]);s.jump(1)
 assert.equal(s.state.cursor,contract.eventKey(events[1]))
 assert.match(s.trace(),/1 \/ 2/)
 s.jump(3)
 assert.equal(s.state.cursor,'')
 assert.match(s.trace(),/2 \/ 2/)
})
test('Timeline: filter count is scoped and the sole clear action is in the heading',()=>{
 const panel=cases({kind:'error'}).panel()
 assert.match(panel,/class="chronicle-heading".*1 \/ 5.*data-action="clearEvents".*筛选记录/)
 assert.equal((panel.match(/data-action="clearEvents"/g)||[]).length,1)
})
test('Timeline: immutable event IDs and actor names survive a change of day or attempt',()=>{
 const s=cases()
 const html=s.pane.eventRows(s.pane.filteredLogs(s.t))
 assert.equal((html.match(/class="record-date"/g)||[]).length,2)
 assert.equal((html.match(/data-event=/g)||[]).length,5)
 assert.equal((html.match(/class="record-open"/g)||[]).length,5)
 for(const e of events){
  assert.ok(html.includes('data-event="'+contract.eventKey(e)+'"'))
  assert.ok(html.includes(e.actor))
  assert.ok(html.includes(e.text))
 }
 // Adjacent timestamps straddle midnight in Beijing, on the same UTC day.
 const change=s.pane.eventRows([{...events[2],at:'2026-12-14T16:00:01Z'},{...events[3],at:'2026-12-14T15:59:59Z'}])
 assert.equal((change.match(/class="record-date"/g)||[]).length,2)
 assert.match(change,/2026年12月15日/)
 assert.match(change,/2026年12月14日/)
})
test('Timeline: even long runs repeat their heading and preserve quoted text as text',()=>{
 const s=cases()
 const html=s.pane.eventRows(Array.from({length:17},(_,i)=>({...events[2],id:'log'+i,text:'<em>留档</em>',actor:'说“好” & "<证人>"'})))
 assert.equal((html.match(/class="record-date"/g)||[]).length,3)
 assert.ok(html.includes('&lt;em&gt;留档&lt;/em&gt;'))
 assert.doesNotMatch(html,/<em>|<证人>/)
})
test('Timeline: first-attempt result after retry still marks which attempt produced it',()=>{
 const s=cases({kind:'error'})
 assert.match(s.panel(),/第 1 次尝试/)
})

test('默认最新原文只保留一次，历史定位及筛选回放继续展示当前匹配项',()=>{
 const q=cases()
 const peek=x=>x.match(/<button[^>]+id="eventPeek"[^>]*>/)?.[0]||''
 assert.match(peek(q.trace()),/ hidden/)
 assert.match(q.panel(),/id="logScope" role="status"><\/span>/)
 assert.match(q.panel(),/data-value="folio:agent:e4"/)
 q.state.cursor=contract.eventKey(events[1])
 assert.doesNotMatch(peek(q.trace()),/ hidden/)
 assert.match(peek(q.trace()),/folio:agent:e1/)
 const f=cases({kind:'problems'})
 assert.doesNotMatch(peek(f.trace()),/ hidden/)
 assert.match(f.trace(),/重新对齐/)
 assert.match(f.panel(),/2 \/ 5/)
})
test('尺面的序号与历史状态分开渲染，图标按钮仍有明确名称',()=>{
 const t=cases().trace()
 assert.match(t,/id="traceIndex">5 \/ 5<\/span><span id="tracePhase"> · 最新/)
 assert.match(t,/class="trace-span"/)
 assert.match(t,/时间轴回看/)
 assert.match(t,/aria-label="回到最新"/)
})
