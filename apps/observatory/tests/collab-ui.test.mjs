import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
const files=name=>readFileSync('src/'+name+'.js','utf8')
const source=files('collab-ui')
const noop=()=>{},json=data=>Response.json(data)
const instant=new Date().toISOString()
const liveRoute={taskId:'a',mode:'readonly',lastPollAt:instant,expiresAt:new Date(Date.now()+90000).toISOString()}
const policy={taskId:'a',enabled:true,intervalMin:30,promptTemplate:'检查当前进度',onlyWhenStale:true,stopOnTerminal:true,maxPings:6,sentCount:1,nextDueAt:instant}
function fixture(){
 const tasks=['a','b'].map(id=>({id,phase:'running',actor:{name:'worker-'+id}}))
 const state={mode:'live',link:'ok',view:'overview',selected:'a',data:{tasks}}
 const request=[],toasts=[],listeners={},dom={},timers=[]
 const get={enabled:true,messages:[],policies:[]}
 const ctx={state,task:()=>state.data?.tasks.find(t=>t.id===state.selected),all:()=>state.data?.tasks||[],terminal:new Set(['accepted','cancelled']),
  document:{addEventListener:(k,f)=>{listeners[k]=f},activeElement:null},$:q=>dom[q],$$:()=>[],
  esc:String,icon:()=>'',when:()=>'',short:()=>'',now:Date.now,empty:(_i,a,b)=>a+b,heading:(h,c,t)=>h+t,
  button:(a,b,i,c,v,opts)=>'<button data-action="'+a+'" '+opts+'>'+b+'</button>',
  Glass:{reduced:()=>true,sync:noop,refresh:noop,pulse:noop,mark:noop},Motion:{wave:noop},
  toast:(t)=>toasts.push(t),render:noop,resetAll:()=>{ctx.ui.clear();state.data=null;state.selected=''},
  fetch:async(path,init)=>{if(!init.body)return ctx.read();const body=JSON.parse(init.body);request.push(body);return ctx.write(body)},
  read:()=>json(get),write:body=>receipt(body),AbortController,AbortSignal,crypto,URLSearchParams,performance,
  setTimeout:(fn,n)=>{timers.push([fn,n]);return timers.length},clearTimeout:noop,requestAnimationFrame:()=>1,cancelAnimationFrame:noop}
 vm.runInNewContext(source+';globalThis.ui=Collab',ctx)
 const input=(value,id='collabDraft')=>{const el=dom['#'+id]??={id,focus:noop};el.value=value;listeners.input({target:el})}
 return {ctx,ui:ctx.ui,state,dom,listeners,get,input,toasts,request,timers,panel:()=>ctx.ui.renderPanel(ctx.task())}
}
function receipt(body,extra={}){return json({message:{...body,id:crypto.randomUUID(),status:'queued',direction:'owner_to_agent',createdAt:instant,...extra}})}
const isDisabled=(s,attr)=>new RegExp('<[^>]*'+attr+'[^>]*(?: disabled|aria-disabled="true")[^>]*>').test(s)
test('fresh launch defaults to active, preserves explicit route and ignores unknown options',()=>{
 const src=files('interaction')
 for(const [hash,filter] of [['','active'],['#filter=done','done'],['#filter=unknown','active']]){
  const ctx={VARIANT:'private',location:{hash,search:''},URLSearchParams,Set}
  vm.runInNewContext(src.slice(0,src.indexOf('const popup='))+';globalThis.initial=state.filter',ctx)
  assert.equal(ctx.initial,filter)
 }
})
test('unknown capability, unavailable, file, terminal and buffered terminal fence all write paths',async()=>{
 const f=fixture(),{ui,get,state,panel}=f
 for(const type of ['unknown','unavailable','file','terminal','buffered']){
  if(type==='unavailable'){get.enabled=false;await ui.syncLive()}
  if(type==='file')state.mode='file'
  if(type==='terminal'){state.mode='live';get.enabled=true;await ui.syncLive();state.data.tasks[0].phase='accepted'}
  if(type==='buffered'){state.data.tasks[0].phase='running';state.pending={tasks:[{id:'a',phase:'cancelled'}]}}
  const html=panel()
  for(const attr of ['data-action="collabSend"','data-action="policyToggle"','data-action="policyInterval"','data-action="policyStale"','id="policyPrompt"','data-action="policyPingNow"'])assert.ok(isDisabled(html,attr),type+' '+attr)
  assert.doesNotMatch(html,/id="slideCheck"|data-value="read-now"/)
  assert.equal(await ui.changeDaily('read-now'),false)
  assert.equal(await ui.send('a','核对进展','ask'),false)
  await ui.savePolicy('a',{enabled:true})
  assert.equal(f.request.length,0)
 }
})
test('old delivered, signed claim, ACK and genuine reply do not conflate; no implicit agent promise',async()=>{
 const {ui,get,panel}=fixture()
 get.messages=['queued','claimed','acknowledged','delivered','replied','expired','cancelled'].map((status,i)=>({taskId:'a',id:'m'+i,createdAt:instant,direction:'owner_to_agent',kind:'ask',status,body:'消息'}))
 get.messages.push({...get.messages[0],id:'note',kind:'directive'},{...get.messages[4],id:'reply',kind:'reply',direction:'agent_to_owner',body:'收到问题'})
 await ui.syncLive()
 const html=panel()
 assert.doesNotMatch(html,/已送达执行者|已投递|发往执行代理|>worker-a<|运行中/)
 for(const text of ['待领取','协调方已领取','协调方已签收','旧版取件','已获回执','已失效','已取消','仅保存','收到问题'])assert.ok(html.includes(text),text)
})
test('enabled policy is not proof of a worker: missing, old, other task, stale, bad mode and migration',async()=>{
 const {ui,get,panel}=fixture()
 get.policies=[policy]
 for(const r of [null,{...liveRoute,taskId:'b'},{...liveRoute,expiresAt:instant},{...liveRoute,mode:'other'},liveRoute]){
  get.routes=r?[r]:[];get.relayReady=r!==liveRoute;await ui.syncLive()
  assert.doesNotMatch(panel(),/运行中|下次计划|已连接/)
  assert.match(panel(),/已保存.*等待协调方/)
 }
 get.relayReady=true;await ui.syncLive();assert.match(panel(),/只读协调方/);assert.match(panel(),/最近轮询/)
})
test('slow POST cannot clear a newer draft or a different task; repeat click makes one write',async()=>{
 for(const switchTask of [false,true]){
  const {ui,input,ctx,dom,state,request,panel}=fixture()
  await ui.syncLive();input('旧草稿')
  const wait=Promise.withResolvers();ctx.write=()=>wait.promise
  const first=ui.send('a');assert.equal(await ui.send('a'),false);assert.equal(request.length,1)
  if(switchTask)state.selected='b'
  input('保留我');wait.resolve(receipt(request[0]));assert.equal(await first,true)
  assert.equal(dom['#collabDraft'].value,'保留我');assert.match(panel(),/保留我/)
 }
})
test('network ambiguity preserves key on exact retry and rotates for edited text, changed kind and quick-ping',async()=>{
 const {ui,input,ctx,request}=fixture()
 await ui.syncLive();ctx.write=()=>{throw Error('network')}
 input('原文');await ui.send('a');await ui.send('a');input('修订');await ui.send('a')
 ui.setKind('directive');await ui.send('a');await ui.send('a','核实','ping');await ui.send('a','核实','ping')
 const k=request.map(m=>m.clientKey)
 assert.equal(k[0],k[1]);assert.notEqual(k[1],k[2]);assert.notEqual(k[2],k[3]);assert.equal(k[4],k[5])
})
test('bad or mismatched write receipt never acknowledged; 503 is explicit and recoverable',async()=>{
 const {ui,input,ctx,panel}=fixture()
 await ui.syncLive();input('保留我')
 for(const write of [()=>json({}),b=>receipt(b,{body:'其他文字'}),b=>receipt(b,{clientKey:'unrelated'}),()=>new Response(null,{status:503})]){
  ctx.write=write
  assert.equal(await ui.send('a'),false);assert.match(panel(),/保留我/)
 }
 assert.match(panel(),/503/);ctx.write=b=>receipt(b);await ui.syncLive();assert.equal(await ui.send('a'),true)
})
test('GET failure is visible, disables writes and preserves the unsent draft until retry',async()=>{
 const {ui,input,ctx,panel}=fixture()
 await ui.syncLive();input('保留我');ctx.read=()=>new Response(null,{status:503});await ui.syncLive()
 assert.match(panel(),/503/);assert.match(panel(),/保留我/);assert.ok(isDisabled(panel(),'data-action="collabSend"'))
 ctx.read=()=>json({enabled:true,messages:[],policies:[]});await ui.syncLive()
 assert.ok(!isDisabled(panel(),'data-action="collabSend"'));assert.match(panel(),/保留我/)
})
test('collaboration 401, 403, redirect and login HTML purge all private content; late response ignored',async()=>{
 for(const [response,link] of [[new Response(null,{status:401}),'auth'],[new Response(null,{status:403}),'denied'],[new Response(null,{status:302}),'auth'],[new Response('<h1>login</h1>',{headers:{'content-type':'text/html'}}),'auth']]){
  const {ui,state,ctx,input,request}=fixture()
  await ui.syncLive();input('保密')
  const wait=Promise.withResolvers();ctx.write=()=>wait.promise
  const pending=ui.send('a');ctx.read=()=>response;await ui.syncLive()
  wait.resolve(receipt(request[0]));await pending
  assert.equal(state.link,link);assert.equal(state.data,null);assert.equal(ui.messagesFor('a').length,0)
 }
})
test('a stale GET started before a write must not erase the write receipt',async()=>{
 const {ui,input,ctx}=fixture()
 await ui.syncLive();input('我的问题')
 const wait=Promise.withResolvers();ctx.read=()=>wait.promise
 const old=ui.syncLive();await ui.send('a')
 wait.resolve(json({enabled:true,messages:[],policies:[]}));await old
 assert.equal(ui.messagesFor('a').length,1)
})
test('policy text stays local through polls and in-flight saves; no phantom success on failure',async()=>{
 const {ui,input,ctx,panel,get,request}=fixture()
 get.policies=[policy];await ui.syncLive();input('我的草稿','policyPrompt')
 assert.equal(ui.policyFor('a').promptTemplate,policy.promptTemplate);await ui.syncLive();assert.match(panel(),/我的草稿/)
 const wait=Promise.withResolvers();ctx.write=()=>wait.promise
 const first=ui.savePolicy('a',{intervalMin:15});input('修改后草稿','policyPrompt')
 await ui.savePolicy('a',{intervalMin:60});assert.equal(request.length,1)
 wait.resolve(json({policy:{...policy,...request[0]}}));await first
 assert.match(panel(),/修改后草稿/);assert.equal(ui.policyFor('a').intervalMin,15)
 ctx.write=()=>new Response(null,{status:503});await ui.savePolicy('a',{intervalMin:30})
 assert.match(panel(),/503/);assert.match(panel(),/修改后草稿/);assert.equal(ui.policyFor('a').intervalMin,15)
})
test('手动核对时只允许一份在途请求，失败无假成功，旧的发问协议仍可原键重试',async()=>{
 const {ui,ctx,state,get,request,toasts}=fixture()
 state.data.tasks[0].attempt=1;state.data.stream='counter-feed';state.data.revision=7
 get.daily={stream:'counter-feed',revision:7,records:[{id:'a',attempt:1,generation:'patrol-v1',via:'patrol',state:'scheduled',checkedAt:null,period:60,edit:1,due:0}]}
 await ui.syncLive()
 const wait=Promise.withResolvers();ctx.write=()=>wait.promise
 const a=ui.changeDaily('read-now');assert.equal(await ui.changeDaily('read-now'),false);assert.equal(request.length,1)
 wait.resolve(new Response(null,{status:503}));assert.equal(await a,false)
 assert.doesNotMatch(toasts.join(''),/✓|已核对|已触发/)
 assert.equal(await ui.send('a','独立问询','ping'),false)
 ctx.write=b=>receipt(b);assert.equal(await ui.send('a','独立问询','ping'),true)
 assert.equal(request[1].clientKey,request[2].clientKey)
})
test('migration gap: an older rule needs explicit rebinding, unbound messages are stored only',async()=>{
 const {ui,get,panel}=fixture()
 Object.assign(get,{relayReady:true,routes:[liveRoute],truncated:true,policies:[{...policy,needsRebind:true}],messages:[{id:'old',taskId:'a',createdAt:instant,kind:'ask',status:'queued',direction:'owner_to_agent',body:'旧记录',storedOnly:true}]})
 await ui.syncLive()
 assert.match(panel(),/重新保存规则/);assert.match(panel(),/仅保存 · 不再转交/);assert.match(panel(),/最近 500 条/)
 assert.doesNotMatch(panel(),/计划核查：/)
})
test('10 unchanged interaction polls: no repeated renders, single changed receipt repaints',async()=>{
 const {ui,get,ctx,state}=fixture()
 state.view='collab'
 let checks=0
 ctx.$=selector=>{if(selector==='#viewPanel .msg-stream')checks++;return null}
 await ui.syncLive()
 for(let i=0;i<10;i++)await ui.syncLive()
 assert.equal(checks,1)
 get.messages=[{id:'first',taskId:'a',createdAt:instant,kind:'ask',status:'queued',direction:'owner_to_agent',body:'甲'}]
 await ui.syncLive();assert.equal(checks,2)
})
test('fresh active selects an active task, empty stays empty, explicit route and retained filter survive refresh',()=>{
 const s=files('interaction')
 const patrol=files('patrol')
 const src=patrol.slice(0,patrol.indexOf('function windowClock('))+s.slice(0,s.indexOf('const popup='))+s.slice(s.indexOf('function initialTask('),s.indexOf('function resetAll('))
 const ctx={VARIANT:'offline',location:{hash:'',search:''},URLSearchParams,Set,TextEncoder,render:noop,Motion:{update:noop},facts:t=>({ended:t.phase==='accepted'}),task:()=>ctx.state.data?.tasks.find(t=>t.id===ctx.state.selected),all:()=>ctx.state.data?.tasks||[],
  visibleTasks:()=>ctx.all().filter(t=>ctx.state.filter==='all'||ctx.state.filter==='active'&&t.phase==='running'||ctx.state.filter==='done'&&t.phase==='accepted')}
 vm.runInNewContext(src+';globalThis.state=state;globalThis.load=setData;globalThis.route=routeParams',ctx)
 const a={id:'a',phase:'accepted',updatedAt:'2026-02-20'},b={id:'b',phase:'running',updatedAt:'2026-01-13'}
 ctx.load({tasks:[a]});assert.equal(ctx.state.selected,'');assert.equal(ctx.state.filter,'active')
 ctx.load({tasks:[a,b]});assert.equal(ctx.state.selected,'b')
 ctx.route.set('task','a');ctx.load({tasks:[a,b]});assert.equal(ctx.state.selected,'a');assert.equal(ctx.state.filter,'all')
 ctx.state.filter='done';ctx.load({tasks:[a,b]},true);assert.equal(ctx.state.filter,'done')
})
test('cached Chinese number formatting is byte-identical for 312 inputs',()=>{
 const views=files('views'),src=views.slice(views.indexOf('const numberFormat='),views.indexOf('const dtZone='))
 const fmt=vm.runInNewContext(src+';numFmt')
 const inputs=[undefined,null,0,-0,1,-1,NaN,Infinity,-Infinity,1.00000049,1.00000051,Number.MAX_SAFE_INTEGER,...Array.from({length:300},(_,i)=>(i-150)*1234567.8901234567)]
 for(const n of inputs)assert.equal(fmt(n),n==null?'未知':n.toLocaleString('zh-CN',{maximumFractionDigits:6}))
})
test('live clock stays in place when a report arrives during reading',async()=>{
 const {state,ui,get,panel}=fixture()
 Object.assign(state.data,{stream:'counter-feed',revision:41})
 state.data.tasks[0].attempt=1
 state.pending={...state.data,revision:42}
 get.daily={stream:'counter-feed',revision:42,records:[{
  id:'a',attempt:1,generation:'patrol-v1',via:'patrol',state:'scheduled',period:60,
  edit:2,floor:60,checks:5,checkedRevision:42,due:Math.floor(Date.now()/1000)+60
 }]}
 await ui.syncLive()
 assert.match(panel(),/后台核查/)
 assert.match(panel(),/共 5 次/)
 assert.doesNotMatch(panel(),/巡检规则暂不运行/)
 assert.ok(isDisabled(panel(),'id="nativeSeconds"'))
 state.data.tasks[0].attempt=2
 assert.doesNotMatch(panel(),/后台核查周期/)
})

test('协作：核查不再单列，历史在吸底输入上方，保留页面连续滚动',()=>{
 const {panel}=fixture()
 const html=panel()
 const composerAt=html.indexOf('id="collabDraft"')
 const streamAt=html.indexOf('class="msg-stream"')
 const policyAt=html.indexOf('class="policy-sheet"')
 assert.ok(policyAt>0&&streamAt>policyAt&&composerAt>streamAt)
 const detailsCss=readFileSync('src/details.css','utf8')
 const folioCss=readFileSync('src/folio.css','utf8')
 assert.doesNotMatch(detailsCss,/\.policy-sheet:has\(\[data-native-clock\]:not\(\[hidden\]\)\)\{order:-1\}/)
 assert.doesNotMatch(detailsCss,/\.msg-stream\{[^}]*overscroll-behavior-y:contain/)
 assert.doesNotMatch(folioCss,/\.luo-thread\{[^}]*overscroll-behavior:contain/)
})

test('quick prompt chip sends immediately without overwriting user draft and blocks double-send while pending',async()=>{
 const f=fixture(),{ui,input,request,dom,panel}=f
 await ui.syncLive()
 input('正在写的草稿内容')
 let release
 const hold=new Promise(r=>{release=r})
 f.ctx.write=async body=>{await hold;return receipt(body)}
 const first=ui.setPrompt(0)
 assert.equal(request.length,1)
 assert.equal(request[0].kind,'ask')
 assert.equal(request[0].body,ui.QUICK_PROMPTS[0][1])
 // In-flight send disables quick prompt chips and rejects repeat click
 assert.ok(isDisabled(panel(),'data-action="collabPrompt"'))
 assert.equal(await ui.setPrompt(1),false)
 assert.equal(request.length,1)
 release()
 assert.equal(await first,true)
 // Unsent user draft remains untouched after quick prompt send
 assert.equal(dom['#collabDraft'].value,'正在写的草稿内容')
 assert.equal(isDisabled(panel(),'data-action="collabPrompt"'),false)
})

test('协作：正文按时间正序，默认只露最新四条，隐藏重复接通提示',async()=>{
 const f=fixture(),{ui,get,panel}=f
 get.inboxReady=true
 get.messages=Array.from({length:6},(_,i)=>({
  id:'m'+i,taskId:'a',createdAt:instant,direction:i%2?'agent_to_owner':'owner_to_agent',
  kind:i%2?'reply':'ask',status:'replied',body:'第'+(i+1)+'条消息'
 }))
 await ui.syncLive()
 const html=panel()
 // Healthy inboxReady banner stays hidden
 assert.match(html,/<div class="collab-banner"[^>]* hidden>/)
 // Retain the complete archive before the recent exchange and composer.
 const composerAt=html.indexOf('id="collabDraft"')
 const newestAt=html.indexOf('第6条消息')
 const oldestAt=html.indexOf('第1条消息')
 assert.doesNotMatch(html,/id="slideCheck"|右滑提交状态核查/)
 const olderFoldAt=html.indexOf('class="msg-older"')
 assert.ok(olderFoldAt>0&&oldestAt>olderFoldAt&&newestAt>oldestAt&&composerAt>newestAt)
 // Older items (>4) are folded by default inside <details class="msg-older">
 assert.match(html,/<details class="msg-older"><summary>查看更早 2 条记录<\/summary>/)
 // No nested scrollbox on .msg-stream
 const detailsCss=readFileSync('src/details.css','utf8')
 assert.doesNotMatch(detailsCss,/\.msg-stream\{[^}]*overflow-y:auto/)
})

test('when luoChat is on, task collab ask & quick-prompt send via /api/v1/luo-chat original chat, merge Luo + child replies, while directive stays on interactions',async()=>{
 const f=fixture(),{ui,ctx,input,state,get,panel,dom}=f
 state.data.tasks[0].attempt=2
 ctx.document.documentElement={dataset:{luoChat:'on'}}
 const calls=[]
 ctx.fetch=async(path,init)=>{
  const body=init.body?JSON.parse(init.body):null
  calls.push({path,body})
  if(path==='/api/v1/luo-chat'){
   if(body.op==='read')return json({thread:'a',attempt:2,readOnly:false,items:[{id:'c1',thread:'a',attempt:2,body:'历史原话',createdAt:'2026-12-14T06:00:00Z',luo:'洛的答复',luoAt:'2026-12-14T06:00:05Z',child:'子代理真实原话',childAt:'2026-12-14T06:00:08Z'}]})
   if(body.op==='send')return json({item:{id:'c2',thread:'a',attempt:2,body:body.args.body,createdAt:'2026-12-14T07:00:00Z',luo:null,child:null,wake:{status:'delivered'}},wake:{status:'delivered'}})
  }
  if(!init.body)return json(get)
  return receipt(body)
 }
 await ui.syncLive()
 await new Promise(setImmediate)
 // 1) Quick prompt sends directly to /api/v1/luo-chat without touching draft
 input('未发草稿\n保留第二行')
 assert.equal(await ui.setPrompt(0),true)
 const quickCall=calls.find(c=>c.path==='/api/v1/luo-chat'&&c.body.op==='send')
 assert.ok(quickCall)
 assert.equal(quickCall.body.args.thread,'a')
 assert.equal(quickCall.body.args.attempt,2)
 assert.equal(quickCall.body.args.body,ui.QUICK_PROMPTS[0][1])
 assert.equal(dom['#collabDraft'].value,'未发草稿\n保留第二行')

 // 2) Multi-line draft ask sends verbatim to /api/v1/luo-chat and clears draft
 assert.equal(await ui.send('a'),true)
 const richCalls=calls.filter(c=>c.path==='/api/v1/luo-chat'&&c.body.op==='send')
 assert.equal(richCalls.length,2)
 assert.equal(richCalls[1].body.args.body,'未发草稿\n保留第二行')
 assert.equal(dom['#collabDraft'].value,'')

 // 3) Directive memo still uses /api/v1/interactions/send
 ui.setKind('directive');input('仅本地备忘')
 assert.equal(await ui.send('a'),true)
 assert.ok(calls.some(c=>c.path==='/api/v1/interactions/send'&&c.body.kind==='directive'))

 // 4) Unified stream renders both Luo reply and forwarded child original reply inline
 const html=panel()
 assert.match(html,/洛回复/)
 assert.match(html,/子代理原话 · 洛转发/)
 assert.match(html,/发送原话|保存备忘/)
})

test('日常核对只点一次，不再要求右滑，也不发送追问或显示一键发送',async()=>{
 const {ctx,request,ui,state,get,panel,toasts}=fixture()
 state.data.tasks[0].attempt=1;state.data.stream='counter-feed';state.data.revision=7
 get.daily={stream:'counter-feed',revision:7,records:[{id:'a',attempt:1,generation:'patrol-v1',via:'patrol',state:'scheduled',checkedAt:null,period:60,edit:1,due:0}]}
 await ui.syncLive()
 const h=panel()
 assert.doesNotMatch(h,/右滑|一键发送|class="slide-track"/)
 assert.match(h,/上次检查.*?立即核对本站记录/)
 ctx.write=async args=>json({id:'a',attempt:1,revision:7,source:'saved_record',checkedAt:Math.floor(Date.now()/1000),phase:'running'})
 assert.equal(await ui.changeDaily('read-now'),true)
 assert.deepEqual(request,[{generation:'patrol-v1',intent:'read-now',id:'a',attempt:1}])
 assert.match(toasts.join(''),/已核对/)
})
test('防误触滑条只用于已明确展开的撤权二次确认，保留键盘和减动效替代',async()=>{
 const {ctx,request,ui,state,get,panel,listeners}=fixture()
 state.data.tasks[0].attempt=1;state.data.stream='counter-feed';state.data.revision=7
 get.daily={stream:'counter-feed',revision:7,records:[{id:'a',attempt:1,generation:'role-v1',via:'native',state:'scheduled',checkedAt:null,period:60,edit:1,due:0,expiry:Date.now()/1000+300,endRole:{seen:1,point:'b'.repeat(64)}}]}
 await ui.syncLive()
 assert.doesNotMatch(panel(),/右滑撤销/)
 await ui.changeDaily('cut-ask');assert.match(panel(),/确认撤销/)
 ctx.Glass.reduced=()=>false;assert.match(panel(),/右滑撤销/)
 const track={id:'cutSlide',isConnected:true,clientWidth:194,clientHeight:48,dataset:{},getAttribute:()=>null,setAttribute:noop}
 const event=(x,y,id=1)=>({target:{closest:()=>track},button:0,clientX:x,clientY:y,pointerId:id})
 const drag=(x,y,name='pointerup')=>{listeners.pointerdown(event(30,20));listeners[name](event(30+x,20+y))}
 drag(0,0);drag(20,3);drag(75,119);drag(120,0,'pointercancel')
 assert.equal(request.length,0)
 listeners.pointerdown(event(30,20));listeners.pointerup(event(150,20,2));assert.equal(request.length,0)
 listeners.pointerup(event(102,24));await new Promise(setImmediate)
 assert.equal(request.length,1);assert.equal(request[0].intent,'end-role')
 listeners.keydown({target:track,key:'End',preventDefault:noop})
 assert.equal(request.length,1)
})
