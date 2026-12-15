import {readFileSync} from 'node:fs'
import {strict as a} from 'node:assert'
import {runInNewContext} from 'node:vm'
import test from 'node:test'
const read=n=>readFileSync(new URL('../src/'+n,import.meta.url),'utf8')
const raw=read('collab-ui.js')
const immediate=()=>new Promise(resolve=>setImmediate(resolve))
const now=new Date().toISOString()
function controlled(){
 const tasks=['a','b'].map(id=>({id,attempt:1,phase:'running',actor:{name:'执行者 '+id}}))
 const state={mode:'live',view:'collab',link:'ok',selected:'a',data:{tasks}}
 const task=()=>tasks.find(t=>t.id===state.selected)
 const noop=()=>{},pending=[],calls=[],handlers={},alerts=[],dom={}
 let clock=Date.now()
 const receipts={wake:{status:'disabled'}}
 const get={enabled:true,policies:[],messages:[],inboxReady:true}
 const ctx={TextEncoder,state,task,all:()=>tasks,now:Date.now,terminal:new Set(['accepted','cancelled']),
  Date:class extends Date{static now(){return clock}},document:{documentElement:{dataset:{luoChat:'on'}},addEventListener:(n,f)=>handlers[n]=f},$:s=>dom[s]||null,$$:()=>[],esc:String,icon:()=>'',when:()=>'',short:()=>'',empty:(_i,t,s)=>t+s,
  button:(a,b,i,c,v,attrs)=>'<button data-action="'+a+'" '+attrs+'>'+b+'</button>',heading:(h,c,t)=>h+t,
  toast:s=>alerts.push(s),render:noop,resetAll:noop,Glass:{mark:noop,reduced:()=>true,refresh:noop},Motion:{wave:noop},
  fetch:async(path,init)=>{
   if(!init.body)return Response.json(get)
   const body=JSON.parse(init.body);calls.push(body)
   if(body.op==='read')return await new Promise(resolve=>pending.push(items=>resolve(Response.json({...body.args,items}))))
   if(path.endsWith('interactions/send'))return Response.json({message:{...body,id:'note',createdAt:now,direction:'owner_to_agent',status:'queued'}})
   if(body.op==='send')return Response.json({...receipts,item:{...body.args,id:'issued',createdAt:now}})
   throw Error('unexpected endpoint')
  },AbortController,AbortSignal,performance,URLSearchParams,crypto,setTimeout:()=>1,clearTimeout:noop,requestAnimationFrame:()=>1,cancelAnimationFrame:noop}
 const ui=runInNewContext(raw+'\n;Collab',ctx)
 return {ui,calls,handlers,ctx,state,tasks,pending,get,dom,alerts,receipts,advance:ms=>clock+=ms,render:(i=0)=>ui.renderPanel(tasks[i])}
}
test('滑动预览：未正式进入的相邻协作页不发读取请求；活动页重绘复用在途读取',async()=>{
 const f=controlled()
 f.render(1);a.equal(f.pending.length,0)
 f.render();f.render();f.render()
 a.equal(f.pending.length,1)
 a.equal(f.calls[0].args.thread,'a')
 f.pending.shift()([{id:'1',body:'初次答复',createdAt:now}]);await immediate()
 a.match(f.render(),/初次答复/)
 a.equal(f.pending.length,0)
 f.state.selected='b';f.render(1)
 a.equal(f.pending.length,1);a.equal(f.calls.at(-1).args.thread,'b')
})
test('聊天顺序：旧读取晚于真实发送回执时，不可抹掉刚发的内容或改变计数',async()=>{
 const f=controlled()
 await f.ui.syncLive()
 a.equal(f.pending.length,1)
 a.equal(await f.ui.send('a','已经送达的新消息','ask'),true)
 f.pending.shift()([]);await immediate()
 a.match(f.render(),/已经送达的新消息/)
 a.equal(f.ui.entryCount(f.tasks[0]),1)
})
test('聊天顺序：旧尝试和当前尝试单独计数，任务的普通备忘和原话都计入',async()=>{
 const f=controlled()
 f.get.messages=[{taskId:'a',direction:'owner_to_agent',id:'old',kind:'directive',status:'queued',body:'备忘',createdAt:now}]
 await f.ui.syncLive();f.pending.shift()([{id:'v1',body:'第一次原话',createdAt:now}]);await immediate()
 a.equal(f.ui.entryCount(f.tasks[0]),2)
 f.tasks[0].attempt=2
 a.equal(f.ui.entryCount(f.tasks[0]),1)
 a.doesNotMatch(f.render(),/第一次原话/)
})
test('协作：真实收件通道已通仍须标明离线与只读；无消息时不放两段空白引导',async()=>{
 const f=controlled()
 await f.ui.syncLive();f.pending.shift()([]);await immediate()
 a.doesNotMatch(f.render(),/点上方快捷按钮/)
 f.state.link='offline'
 a.doesNotMatch(f.render(),/<div class="collab-banner"[^>]* hidden>/)
 f.state.link='ok';f.tasks[0].phase='accepted'
 a.match(f.render(),/data-readonly="true"/)
 a.doesNotMatch(f.render(),/<div class="collab-banner"[^>]* hidden>/)
})
test('空数据：区分等待上报、离线和身份失效，不把示例或促销当作用户的任务',()=>{
 const views=read('views.js')
 const code=views.slice(views.indexOf('function nil()'),views.indexOf('\n}',views.indexOf('function nil()'))+2)
 const nil={innerHTML:''},state={mode:'live',link:'none'}
 const run=runInNewContext(code+'\n;nil',{state,VARIANT:'private',all:()=>[],$:()=>nil,icon:()=>'',esc:String,button:(_,label)=>label})
 run();a.ok(!nil.innerHTML.includes('想先体验'))
 state.link='offline';run()
 a.match(nil.innerHTML,/无法连接/);a.doesNotMatch(nil.innerHTML,/已连通/)
 state.link='auth';run()
 a.match(nil.innerHTML,/重新登录/);a.doesNotMatch(nil.innerHTML,/示例/)
})
test('协作：保存和唤醒是不同结果。回执不重复已保存，不把禁用说成已通知',async()=>{
 const f=controlled();await f.ui.syncLive()
 a.equal(await f.ui.send('a','试制消息','ask'),true)
 a.match(f.alerts.at(-1),/已保存.*唤醒已停用/)
 a.doesNotMatch(f.alerts.at(-1),/已保存.*已保存/)
 a.match(f.render(),/自动唤醒已停用/)
 const q={id:'issued',thread:'a',attempt:1,createdAt:now,body:'试制消息'}
 await f.ui.syncLive();f.pending.pop()([q]);await immediate()
 a.match(f.render(),/自动唤醒已停用/)
 await f.ui.syncLive();f.pending.pop()([{...q,wake:{status:'delivered'}}]);await immediate()
 a.match(f.render(),/已唤醒/);a.doesNotMatch(f.render(),/自动唤醒已停用/)
})
test('协作：切回未发草稿恢复中文选区，不抢焦点；清除身份即丢弃',async()=>{
 const f=controlled();await f.ui.syncLive()
 const value='未发送的甲\n与下一行。',history=[]
 const el={id:'collabDraft',dataset:{composerFrame:'a:1'},value,selectionStart:1,selectionEnd:4,selectionDirection:'backward',
  setSelectionRange:(...p)=>history.push(p),focus:()=>{throw Error('抢焦点')}}
 f.handlers.input({target:el});f.handlers.focusout({target:el})
 f.dom['#collabDraft']={...el,selectionStart:0,selectionEnd:0}
 f.ui.restoreDraft(f.tasks[0]);a.deepEqual(history,[[1,4,'backward']])
 f.ui.clear();f.ui.restoreDraft(f.tasks[0]);a.equal(history.length,1)
})
test('空闲协作页：不等新快照，到了检查窗口要把「有新进展」切为「待核实」',async()=>{
 const f=controlled(),t=f.tasks[0],n=Math.floor(Date.now()/1000)
 const x={id:t.id,attempt:1,generation:'patrol-v1',via:'patrol',state:'scheduled',proof:'reported',
  period:60,kind:'progress',reportedAt:n,progressAt:n,checkedAt:0,due:n+60}
 f.get.daily={records:[x]};await f.ui.syncLive()
 const summary={textContent:'起始'},tabs={textContent:'',className:'',dataset:{liveBadge:'a'}}
 f.dom['[data-policy-summary]']=summary
 a.match(f.ui.receiptLabel(t),/有新进展/)
 f.advance(80000)
 a.match(f.ui.receiptLabel(t),/待核实/);f.ui.pulseTime()
 a.match(summary.textContent,/待核实/)
 a.match(f.render(),/检查延迟/)
 a.doesNotMatch(f.render(),/下次检查/)
})
test('已验收任务缺监控心跳：标出验收凭证时间，不把记录更新伪装为验收，也不再写尚未确认',()=>{
 const views=read('views.js'),ctx={now:Date.now,dtZone:{timeZone:'Asia/Shanghai'},sourceCard:()=>false,when:x=>x}
 const taskTimes=runInNewContext(views.slice(views.indexOf('const taskDay='),views.indexOf('function leadMarkup'))+';taskTimes',ctx)
 const at='2026-12-13T00:00:00Z',updatedAt='2026-12-14T00:00:00Z'
 const t={phase:'accepted',updatedAt,acceptance:{proofId:'checked'},evidence:[{id:'checked',at}]}
 const html=taskTimes(t)
 a.match(html,/验收于 2026-12-13/);a.match(html,/记录更新于 2026-12-14/);a.doesNotMatch(html,/尚未确认|验收于 2026-12-14/)
 a.match(taskTimes({...t,phase:'running',acceptance:null}),/未确认/)
})

test('发送边界：多行备忘先就地提示，可一键合并但不得自动提交；问询仍保留原文',async()=>{
 const f=controlled();await f.ui.syncLive()
 const draft=f.dom['#collabDraft']={id:'collabDraft',value:'第一句\n第二句',focus:()=>{},setSelectionRange:()=>{}}
 f.ui.setKind('directive');f.handlers.input({target:draft})
 a.match(f.render(),/备忘.*单行/);a.match(f.render(),/合并换行/)
 const before=f.calls.length
 a.equal(await f.ui.send('a'),false);a.equal(f.calls.length,before)
 a.equal(draft.value,'第一句\n第二句')
 f.ui.mergeLines();a.equal(f.calls.length,before)
 a.equal(draft.value,'第一句 第二句')
 a.equal(await f.ui.send('a'),true);a.equal(f.calls.at(-1).body,'第一句 第二句')
 f.ui.setKind('ask');draft.value='甲\n乙';f.handlers.input({target:draft})
 a.equal(await f.ui.send('a'),true);a.equal(f.calls.at(-1).args.body,'甲\n乙')
})
test('发送边界：长问询切到备忘保留原文、超限在写入之前反馈，切回即可发送',async()=>{
 const f=controlled();await f.ui.syncLive()
 const text='稿'.repeat(411),draft=f.dom['#collabDraft']={id:'collabDraft',value:text,focus:()=>{}}
 f.handlers.input({target:draft});f.ui.setKind('directive')
 a.match(f.render(),/超出 51/);const before=f.calls.length
 a.equal(await f.ui.send('a'),false);a.equal(f.calls.length,before)
 a.equal(draft.value,text)
 f.ui.setKind('ask');a.doesNotMatch(f.render(),/超出 51/)
 a.equal(await f.ui.send('a'),true);a.equal(f.calls.at(-1).args.body,text)
})


test('原话按真实字节上限判断：8001 不截断也不发出；8000 逐字回执',async()=>{
 const f=controlled();await f.ui.syncLive()
 const legal='稿'.repeat(2666)+'  ',draft=f.dom['#collabDraft']={id:'collabDraft',value:legal+' ',focus:()=>{}}
 f.handlers.input({target:draft})
 const before=f.calls.length
 a.match(f.render(),/原话太长/);a.equal(await f.ui.send('a'),false)
 a.equal(f.calls.length,before);a.equal(draft.value,legal+' ')
 draft.value=legal;f.handlers.input({target:draft})
 a.doesNotMatch(f.render(),/原话太长|id="collabDraft"[^>]+maxlength/i)
 a.equal(await f.ui.send('a'),true);a.equal(f.calls.at(-1).args.body,legal)
})
test('空稿时发送键安静禁用，快捷追问仍然是一次点击，保存备忘不显示为发出',async()=>{
 const f=controlled();await f.ui.syncLive()
 const draft=f.dom['#collabDraft']={id:'collabDraft',value:'  ',focus:()=>{}}
 f.handlers.input({target:draft})
 a.match(f.render(),/class="action-send"[^>]+disabled/)
 a.equal(await f.ui.setPrompt(1),true);a.equal(draft.value,'  ')
 f.ui.setKind('directive');draft.value='这句话不应显示已发送';f.handlers.input({target:draft})
 a.doesNotMatch(f.render(),/class="action-send"[^>]+disabled/)
 a.equal(await f.ui.send('a'),true)
 a.match(f.render(),/class="action-send" aria-label="已保存"/)
})

test('任务长稿：仅整段插入行尾后显示句末；读回中段则保留滚动位置而非跳到开头',async()=>{
 const f=controlled(),frames=[];await f.ui.syncLive()
 const n={id:'collabDraft',dataset:{composerFrame:'a:1'},value:'稿'.repeat(480),selectionStart:480,
  selectionEnd:480,selectionDirection:'none',scrollHeight:1400,scrollTop:0,clientHeight:180,isConnected:true}
 f.ctx.requestAnimationFrame=cb=>frames.push(cb);f.ctx.document.activeElement=n
 f.handlers.input({target:n,inputType:'insertFromPaste'});frames.splice(0).forEach(cb=>cb())
 a.ok(n.scrollTop>=1220,'应看到末行')
 n.scrollTop=333;n.selectionStart=20;n.selectionEnd=24
 f.handlers.focusout({target:n,type:'focusout'})
 const returned=f.dom['#collabDraft']={...n,scrollTop:0,setSelectionRange:()=>{}}
 f.ui.restoreDraft(f.tasks[0]);a.equal(returned.scrollTop,333)
 n.value+='x'.repeat(230);n.selectionEnd=n.selectionStart=24
 f.handlers.input({target:n,inputType:'insertFromPaste'});frames.splice(0).forEach(cb=>cb())
 a.equal(n.scrollTop,333)
})

async function watchFixture(){
 const f=controlled(),n=Math.floor(Date.now()/1000)
 const w={id:'a',attempt:1,generation:'patrol-v1',via:'patrol',edit:3,floor:60,state:'scheduled',
  period:60,proof:'reported',kind:'progress',reportedAt:n,progressAt:n,checkedAt:n-10,due:n+60,checks:1,checkedRevision:72}
 f.get.daily={records:[w]}
 f.ctx.when=x=>'<time>'+x+'</time>'
 await f.ui.syncLive()
 return {f,w,n}
}
test('同秒同一进展只展一次；另一次“未变化”绝不覆盖原进展。中断后原计划不说成下次检查',async()=>{
 const {f,w,n}=await watchFixture(),when=s=>new Date(s*1000).toISOString()
 a.equal(f.render().split(when(n)).length-1,1)
 a.match(f.render(),/上次确认进展/);a.match(f.render(),/下次检查/)
 Object.assign(w,{kind:'confirmed_unchanged',reportedAt:n+5});await f.ui.syncLive(true)
 const html=f.render()
 a.match(html,/最新回报/);a.match(html,/确认无变化/)
 a.ok(html.includes(when(n+5))&&html.includes(when(n)))
 f.state.link='offline'
 a.match(f.render(),/原计划检查/);a.doesNotMatch(f.render(),/下次检查/)
})
test('巡查跨延迟时更新钟面，不替换正在输入的数字或抢焦点；断连立即重新锁定',async()=>{
 const {f}=await watchFixture(),head={},foot={},input={id:'nativeSeconds',value:'196',focus:()=>{throw Error('重获焦点')}}
 let reflows=0
 const dom={'[data-watch-readout]':head,'[data-watch-log]':foot,'#nativeSeconds':input}
 const panel=f.dom['#viewPanel [data-native-clock]']={querySelector:q=>dom[q]||null,querySelectorAll:()=>[],
  contains:n=>n===input,set innerHTML(v){reflows++}}
 f.dom['#viewPanel [data-old-policy]']={dataset:{hasDaily:'true'}}
 f.ui.pulseTime()
 f.ctx.document.activeElement=input
 f.handlers.input({target:input})
 const before=reflows
 f.advance(81000);f.ui.pulseTime()
 a.equal(reflows,before);a.match(head.innerHTML,/检查延迟/)
 f.ctx.document.activeElement=null
 f.state.link='offline';f.ui.pulseTime()
 a.equal(reflows,before+1);a.match(f.render(),/id="nativeSeconds"[^>]+disabled/)
})

test('换次：第 1 次草稿仍可见，不因切换页签或备忘模式而直接提交到第 2 次',async()=>{
 const f=controlled();await f.ui.syncLive()
 const draft=f.dom['#collabDraft']={id:'collabDraft',value:'上次导出失败的三张表\n只修复这三张。',focus:()=>{}}
 f.handlers.input({target:draft})
 f.tasks[0]={...f.tasks[0],attempt:2,actor:{name:'接手人'}}
 f.ui.setKind('directive');f.ui.setKind('ask')
 const panel=f.render()
 a.match(panel,/第 1 次的草稿/);a.match(panel,/沿用到第 2 次/)
 a.match(panel,/只修复这三张。/)
 a.equal(await f.ui.send('a'),false)
 a.equal(f.calls.filter(c=>c.op==='send').length,0)
 f.ui.carryDraft()
 a.equal(f.calls.filter(c=>c.op==='send').length,0)
 a.doesNotMatch(f.render(),/第 1 次的草稿/)
 a.equal(await f.ui.send('a'),true)
 const sent=f.calls.filter(c=>c.op==='send')
 a.equal(sent.length,1);a.equal(sent[0].args.attempt,2)
 a.equal(sent[0].args.body,'上次导出失败的三张表\n只修复这三张。')
})
test('换次：明确修改旧稿可直接发送；快捷询问不隐式沿用或清掉草稿',async()=>{
 const f=controlled();await f.ui.syncLive()
 const draft=f.dom['#collabDraft']={id:'collabDraft',value:'旧稿',focus:()=>{}}
 f.handlers.input({target:draft});f.tasks[0]={...f.tasks[0],attempt:3}
 a.equal(await f.ui.setPrompt(0),true)
 a.match(f.render(),/第 1 次的草稿/);a.equal(draft.value,'旧稿')
 draft.value='旧稿，第三次只做一次。';f.handlers.input({target:draft})
 a.doesNotMatch(f.render(),/第 1 次的草稿/)
 a.equal(await f.ui.send('a'),true)
 a.deepEqual(f.calls.filter(c=>c.op==='send').map(c=>[c.args.attempt,c.args.body]),[[3,f.ui.QUICK_PROMPTS[0][1]],[3,'旧稿，第三次只做一次。']])
})
test('已缓冲的重试：编辑不丢，但旧页面不能发询问到过期尝试；同次普通刷新仍可用',async()=>{
 const f=controlled();await f.ui.syncLive()
 const draft=f.dom['#collabDraft']={id:'collabDraft',value:'保留旧页的编写位置',focus:()=>{}}
 f.handlers.input({target:draft})
 f.state.pending={tasks:[{...f.tasks[0],attempt:2}]}
 a.equal(await f.ui.send('a'),false)
 a.equal(await f.ui.setPrompt(0),false)
 a.equal(f.calls.filter(c=>c.op==='send').length,0)
 a.match(f.render(),/任务已重试/);a.equal(draft.value,'保留旧页的编写位置')
 f.state.pending={tasks:[{...f.tasks[0]}]}
 a.equal(await f.ui.send('a'),true)
 a.equal(f.calls.filter(c=>c.op==='send').length,1)
})

test('离场的输入框：迟到的中文输入与 Ctrl Enter 不能覆盖、提交新卡草稿',async()=>{
 const f=controlled();await f.ui.syncLive()
 const first={id:'collabDraft',dataset:{composerFrame:'a:1'},value:'第一份观测',focus(){}}
 f.handlers.input({target:first})
 f.state.selected='b'
 const second={id:'collabDraft',dataset:{composerFrame:'b:1'},value:'第二份观测',focus(){}}
 f.handlers.input({target:second})
 first.value='第一份观测（迟到）'
 f.handlers.input({target:first})
 a.match(f.render(1),/第二份观测/);a.doesNotMatch(f.render(1),/（迟到）/)
 f.handlers.keydown({target:first,key:'Enter',ctrlKey:true,preventDefault(){}})
 await immediate();a.equal(f.calls.filter(c=>c.op==='send').length,0)
 f.state.selected='a';a.match(f.render(),/第一份观测/)
})
test('核查输入：仅直接编辑或主动按方向键改变秒数；Home 留给光标，不自动写后台',async()=>{
 const {f}=await watchFixture(),n={id:'nativeSeconds',value:'196',disabled:false}
 a.match(f.render(),/id="nativeSeconds" type="text" inputmode="numeric"/)
 f.dom['#nativeSeconds']=n
 const key=(k,extra={})=>{let used=false;f.handlers.keydown({target:n,key:k,preventDefault(){used=true},...extra});return used}
 f.handlers.input({target:n})
 const calls=f.calls.length
 a.equal(key('ArrowUp'),true);a.equal(n.value,'197')
 a.equal(key('ArrowDown'),true);a.equal(n.value,'196')
 a.equal(key('Home'),false);a.equal(key('ArrowDown',{ctrlKey:true}),false)
 a.equal(key('ArrowUp',{isComposing:true}),false)
 n.value='60';key('ArrowDown');a.equal(n.value,'60')
 n.value='600';key('ArrowUp');a.equal(n.value,'600')
 n.value='１２３';key('ArrowUp');a.equal(n.value,'124')
 a.match(f.render(),/id="nativeSeconds"[^>]+value="124"/);a.equal(f.calls.length,calls)
})
test('核查输入：全角秒数可用，不将科学计数、十六进制、小数或空白误认成选项',async()=>{
 const {f}=await watchFixture(),n=f.dom['#nativeSeconds']={id:'nativeSeconds',value:''}
 const posts=[]
 f.ctx.fetch=async(path,init)=>{
  if(!init.body)return Response.json(f.get)
  const body=JSON.parse(init.body)
  if(path.endsWith('/native')){posts.push(body.period);return Response.json(f.get.daily)}
  return Response.json({thread:'a',attempt:1,items:[]})
 }
 for(const value of ['1e2','0x7b','123.0',' ', '０',' １９６ ']){
  n.value=value;f.handlers.input({target:n});await f.ui.changeDaily('custom')
 }
 a.deepEqual(posts,[196])
})

test('快捷追问标清直接发送；在途反馈归本人，不能把输入框里的原话说成正在发送',async()=>{
 const f=controlled();await f.ui.syncLive()
 const draft=f.dom['#collabDraft']={id:'collabDraft',value:'还未发出的另一句话'}
 f.handlers.input({target:draft})
 const ready=f.render()
 a.match(ready,/class="quick-prompts" role="group"/)
 a.doesNotMatch(ready,/一键发送|class="quick-label"/)
 const request=f.ui.setPrompt(1),busy=f.render()
 a.match(busy,/data-prompt-label[^>]*>发送中…</)
 a.match(busy,/aria-busy="true"[^>]*aria-label="核查阻塞"/)
 a.equal((busy.match(/data-action="collabPrompt"[^>]+aria-busy="true"/g)||[]).length,1)
 a.match(busy,/class="action-send" aria-label="发送原话"[^>]+data-state="rest"[^>]+disabled/)
 a.equal(await f.ui.setPrompt(0),false)
 a.equal(await request,true);a.equal(draft.value,'还未发出的另一句话')
 a.deepEqual(f.calls.filter(c=>c.op==='send').map(c=>c.args.body),[f.ui.QUICK_PROMPTS[1][1]])
 const done=f.render();a.doesNotMatch(done,/一键发送|class="quick-label"/)
 a.match(done,/class="action-send" aria-label="发送原话"[^>]+data-state="idle"/)
})
test('滑动核查不能把备忘显示为正在保存，草稿在回执后依然存在',async()=>{
 const f=controlled();await f.ui.syncLive();f.ui.setKind('directive')
 const draft=f.dom['#collabDraft']={id:'collabDraft',value:'留给自己的笔记'}
 f.handlers.input({target:draft})
 const check=f.ui.send('a','单独核实状态','ping')
 const h=f.render()
 a.match(h,/class="action-send" aria-label="保存备忘"[^>]+data-state="rest"[^>]+disabled/)
 a.doesNotMatch(h,/保存中…|发送中…/)
 a.equal(await check,true);a.equal(draft.value,'留给自己的笔记')
})
test('原文在途时继续编辑，只给提交过的版本显示发送反馈',async()=>{
 const f=controlled();await f.ui.syncLive()
 const draft=f.dom['#collabDraft']={id:'collabDraft',value:'第一条'}
 f.handlers.input({target:draft})
 const req=f.ui.send('a')
 a.match(f.render(),/class="action-send" aria-label="发送中…"[^>]+data-state="pending"/)
 draft.value='第二条留着不发';f.handlers.input({target:draft})
 a.match(f.render(),/class="action-send" aria-label="发送原话"[^>]+data-state="rest"[^>]+disabled/)
 a.equal(await req,true);a.equal(draft.value,'第二条留着不发')
 a.deepEqual(f.calls.filter(c=>c.op==='send').map(c=>c.args.body),['第一条'])
 a.match(f.render(),/class="action-send" aria-label="发送原话"[^>]+data-state="idle"/)
})

test('仅消息端异常时提示自动重试，未变的收件箱恢复也会清提示，旧记录不丢',async()=>{
 const f=controlled(),items=[{id:'1',body:'不丢这一条',createdAt:now}]
 await f.ui.syncLive()
 f.pending.shift()(items);await immediate()
 a.doesNotMatch(f.render(),/消息未更新/)
 await f.ui.syncLive()
 f.pending.shift()(null);await immediate()
 a.match(f.render(),/消息未更新 · 正在重试/);a.match(f.render(),/不丢这一条/)
 f.state.selected='b';a.doesNotMatch(f.render(1),/消息未更新/)
 f.pending.shift()([]);await immediate()
 f.state.selected='a';f.state.pause=true;a.match(f.render(),/消息未更新 · 已暂停刷新/)
 f.state.pause=false;await f.ui.syncLive()
 f.pending.shift()(items);await immediate()
 a.doesNotMatch(f.render(),/消息未更新/);a.match(f.render(),/不丢这一条/)
})

test('协作：交错回报仍逐条正序，转述保留作者，迟到的回话可追溯原问',async()=>{
 const f=controlled(),time=n=>new Date(1762550100000+1000*n).toISOString()
 await f.ui.syncLive()
 f.pending.shift()([
  {id:'A',body:'第一问',createdAt:time(1),luo:'迟到的回答',luoAt:time(5)},
  {id:'B',body:'第二问',createdAt:time(2),luo:'较早的回答',luoAt:time(3),child:'补充说明',childAt:time(4)}
 ])
 await immediate()
 const h=f.render()
 a.deepEqual([...h.matchAll(/data-message="([^"]+)"/g)].map(m=>m[1]),['chat:A','chat:B','chat:B:luo','chat:B:child','chat:A:luo'])
 a.match(h,/子代理原话 · 洛转发/)
 a.match(h,/回复：第一问/)
 a.equal(f.ui.entryCount(f.tasks[0]),5)
})
