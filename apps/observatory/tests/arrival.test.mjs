import test from 'node:test'
import {strict as a} from 'node:assert'
import {runInNewContext} from 'node:vm'
import {readFileSync} from 'node:fs'
const read=n=>readFileSync(new URL('../src/'+n,import.meta.url),'utf8')
const source=read('bench.js'),code=source.slice(source.indexOf('function changeBar(){'),source.indexOf('function showChanges(){'))+';changeBar'
function mailbox(){
 const jobs=[{id:'old',title:'优先读'},{id:'later',title:'下一章'},{id:'next',title:'复查'}]
 const state={selected:'old',data:{tasks:jobs,events:[{}]},newIds:new Set()}
 let control=null,article={},writes=0,dom=''
 const document={activeElement:null},focus=q=>document.activeElement=q
 article.focus=()=>focus(article)
 const slot={get innerHTML(){return dom},replaceChildren(){control=null;dom='';writes++},
 set innerHTML(s){
  writes++;dom=s
  if(!s)return
  let caption=s.match(/class="delivery-copy">([^<]*)/)?.[1]
  const r={dataset:{action:s.match(/data-action="([^"]+)/)?.[1]},title:s.match(/title="([^"]+)/)?.[1],setAttribute(k,v){r[k]=v},querySelector:()=>({set textContent(t){caption=t}}),focus:()=>focus(r),caption:()=>caption};control=r
 },
 querySelector:()=>control}
 const button=(action,content,i,cls,val,attr)=>'<button data-action="'+action+'" '+attr+'>'+content+'</button>'
 const render=runInNewContext(code,{state,document,$:s=>s==='#changes'?slot:article,all:()=>jobs,task:()=>jobs[0],esc:x=>x,button})
 return {jobs,state,render,count:()=>writes,btn:()=>control,focused:()=>document.activeElement,article,buffer:n=>{state.pending={events:Array(n+1).fill({})};render()}}
}
test('收件位在页眉内，不再漂浮在标题或发送键上方',()=>{
 const page=read('page.html')
 a.ok(page.slice(page.indexOf('<header'),page.indexOf('</header>')).includes('id="changes"'))
 a.doesNotMatch(read('interaction.js'),/box\.id='pending'/)
})
test('新任务的按钮在无变化的轮询中不重建、不掉焦点',()=>{
 const f=mailbox();f.state.newIds.add('later');f.render();const original=f.btn();original.focus()
 f.render();f.render()
 a.equal(f.count(),1);a.ok(f.focused()===f.btn())
 f.state.newIds.add('next');f.render()
 a.ok(f.btn()===original);a.equal(f.btn().title,'2 个新任务')
})
test('多批回执只更新数量，合并完回到原阅读任务',()=>{
 const f=mailbox();f.buffer(1);const first=f.btn();a.equal(first?.title,'查看 1 条新记录')
 first.focus();f.buffer(2);f.buffer(2)
 a.ok(f.btn()===first);a.equal(first.title,'查看 2 条新记录');a.equal(first.caption(),'2 条更新')
 a.equal(f.count(),1);f.state.pending=null;f.render();a.equal(f.btn(),null);a.ok(f.focused()===f.article)
})
test('版本待合并先于新任务，过渡不偷走外部焦点',()=>{
 const f=mailbox();f.state.newIds.add('later');f.render();f.buffer(0)
 a.equal(f.btn()?.title,'查看新版本');a.equal(f.focused(),null)
 f.btn().focus();f.state.pending=null;f.render();a.equal(f.btn()?.title,'新任务 · 下一章');a.equal(f.focused(),f.btn())
 f.state.newIds.clear();f.render();a.ok(f.focused()===f.article)
})

test('到达提示与打开后的明细使用同一批任务，不含屏幕上已选项',()=>{
 const f=mailbox()
 f.state.newIds=new Set(['old','later','next']);f.render();a.equal(f.btn().title,'2 个新任务')
 let html=''
 runInNewContext(source.slice(source.indexOf('function changeBar(){'),source.indexOf('function beforeRead(){'))+';showChanges()',
  {state:f.state,all:()=>f.jobs,dialog:(_,s)=>{html=s},button:(k,c)=>k==='task'?c:'',phaseBadge:()=>'',esc:String})
 a.doesNotMatch(html,/优先读/);a.match(html,/下一章/);a.match(html,/复查/)
})
test('连续检查有旧未读时，收进来的这一批不再把同几项说成刚刚收到',()=>{
 const script=read('interaction.js')
 const state={data:{tasks:[{id:'old'},{id:'earlier'}]},selected:'old',view:'overview',newIds:new Set(['earlier'])}
 let text=''
 const merge=runInNewContext(script.slice(script.indexOf('function pending(){'),script.indexOf('function rowsOnly('))+';pending',
 {state,toast:s=>{text=s},beforeRead:()=>null,pinReading:()=>null,afterRead:()=>true,setData:r=>{
  for(const t of r.tasks)if(!state.data.tasks.some(y=>y.id===t.id))state.newIds.add(t.id)
  state.data=r;state.pending=null
 }})
 state.pending={tasks:state.data.tasks.slice()};merge();a.doesNotMatch(text,/新任务/)
 state.pending={tasks:[...state.data.tasks,{id:'later'}]};merge();a.match(text,/收到 1 个新任务/)
 a.deepEqual([...state.newIds],['earlier','later'])
})
test('从空队列等来的第一批与首次进入一致，且保留打开特定任务的入口',async()=>{
 const js=read('interaction.js'),state={mode:'live',link:'none',data:{tasks:[]}}
 const record={tasks:[{id:'a'},{id:'b'}],events:[]},calls=[]
 const run=runInNewContext(js.slice(js.indexOf('async function refresh(manual)'),js.indexOf('function pause(){'))+';refresh',
 {state,VARIANT:'private',document:{hidden:false},requestIndex:0,aborter:null,timer:null,AbortController,
  fetch:async()=>new Response('{}',{headers:{'content-type':'application/json'}}),limitedBody:async()=>'{}',
  snapshot:()=>record,advance:()=>record,$:()=>({classList:{add(){},remove(){}}}),task:()=>null,
  buffered:()=>true,setTimeout:()=>1,clearTimeout(){},planPoll(){},syncLine(){},toast(){},
  setData:(v,keep)=>{calls.push([v,keep]);state.data=v}
 })
 await run(false);a.deepEqual(calls,[[record,false]]);a.equal(state.pending,undefined)
})
