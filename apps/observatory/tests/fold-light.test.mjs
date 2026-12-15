import {test} from 'node:test'
import a from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const src=readFileSync('src/motion.js','utf8')
const part=src.slice(src.indexOf(' function update('),src.indexOf(" document.addEventListener('visibilitychange'"))
const then='2026-01-01T00:00:00.000Z',now='2026-01-01T00:10:45.000Z'
function run({after={},old={},st={},flags={},keep=true,reduce=false,top=253,coin=true}={}){
 const before={id:'sample',attempt:1,phase:'running',note:'正在校对',next:'核对时长',progressAt:then,...old}
 const fresh={...before,note:'已核对三份，正在复听',progressAt:now,...after}
 const state={mode:'live',link:'ok',view:'overview',pending:null,pause:false,...st}
 const node=q=>({q,getBoundingClientRect:()=>({top,bottom:top+28,width:175}),getClientRects:()=>q.endsWith('.imprint')&&!coin?[]:[{}]})
 const calls=[]
 const move=runInNewContext(part+';update',{state,task:()=>fresh,off:()=>reduce,innerHeight:800,facts:()=>flags,
   shortNote:t=>t.note,planText:t=>t.next,$:node,wave:()=>{},animate:(el,frames,ms)=>calls.push({q:el.q,frames,ms})})
 move(before,before.phase,keep)
 return calls.filter(c=>/imprint|summary|next/.test(c.q))
}
test('同次的文字进展连结正文和任务印记，落定后不留下缩放或漂移',()=>{
 for(const opt of [{},{old:{progressAt:null}}]){
  const actual=run(opt)
  a.equal(actual.length,2)
  const seal=actual.find(c=>c.q.endsWith('.imprint')),note=actual.find(c=>c.q.includes('.summary'))
  a.equal(seal.frames.at(-1).transform,'none')
  a.ok(seal.ms<=500&&note.ms<=250)
  a.ok(actual.every(c=>c.frames.every(f=>Object.keys(f).every(k=>['translate','transform','offset','easing'].includes(k)))))
 }
})
test('下一步单独变化只提示下一步；无图案、字大和小屏不补画装饰',()=>{
 const plan=run({after:{note:'正在校对',next:'交给第二人复核'}})
 a.equal(plan.some(c=>c.q.includes('.summary')),false)
 a.equal(plan.some(c=>c.q.includes('.next')),true)
 const mobile=run({coin:false})
 a.equal(mobile.length,1)
 a.ok(mobile[0].q.includes('.summary'))
})
test('同文、单纯刷新、过期或已切页，不闪印记，不把连通误作进展',()=>{
 const opts=[{after:{note:'正在校对'}},{after:{progressAt:then}},{after:{progressAt:null}},{old:{progressAt:now},after:{progressAt:then}},
  {after:{phase:'accepted'}},{after:{attempt:2}},{after:{id:'else'}},{keep:false},{reduce:true},{top:-180},{top:900},
  {flags:{stale:true}},{flags:{noMovement:true}},{flags:{ended:true}},{st:{mode:'file'}},{st:{mode:'sample'}},
  {st:{pending:{}}},{st:{pause:true}},{st:{link:'bad'}},{st:{view:'evidence'}},{st:{view:'collab'}},{st:{view:'history'}}]
 for(const opt of opts)a.equal(run(opt).length,0,JSON.stringify(opt))
})
