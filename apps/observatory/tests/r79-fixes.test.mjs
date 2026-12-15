import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const raw=name=>readFileSync(new URL('../src/'+name,import.meta.url),'utf8')

test('P0: 底部跟随发原话与图文不触发 anchor 布尔 TypeError，且服务端确认后与 UI 异常严格隔离',async()=>{
 const source=raw('collab-ui.js')
 const toasts=[],reqs=[]
 const state={
  mode:'live',link:'ok',view:'overview',collabOpen:true,selected:'r78',
  data:{tasks:[{id:'r78',title:'刻度 R78 柔光发布',attempt:1,phase:'running',actor:{name:'洛'}}]}
 }
 const seenRow={dataset:{message:'chat:prev-img',sig:'old'},getBoundingClientRect:()=>({top:100,bottom:300,height:200})}
 const scroller={
  scrollTop:300,scrollHeight:600,clientHeight:300,
  getBoundingClientRect:()=>({top:100,bottom:400}),
  scrollTo:({top})=>{scroller.scrollTop=top}
 }
 const stream={
  isConnected:true,contains:()=>false,querySelector:()=>null,
  querySelectorAll:q=>q==='[data-message]'?[seenRow]:[],
  getBoundingClientRect:()=>({top:100,bottom:400}),innerHTML:''
 }
 const dock={getBoundingClientRect:()=>({top:410,bottom:560})}
 const draftEl={id:'collabDraft',value:'第一条原话',dataset:{composerFrame:'r78:1'},focus:()=>{},setAttribute:()=>{},getAttribute:()=>'false'}
 const sendBtn={disabled:false,dataset:{state:'idle'},setAttribute:()=>{},querySelector:q=>q==='.send-label'?{textContent:'发送原话',innerHTML:''}:{innerHTML:''}}
 const issueEl={textContent:''}
 const hostMap={'.collab-scroll':scroller,'.msg-stream':stream,'.reply-dock':dock,'#collabDraft':draftEl,'.action-send':sendBtn,'[data-send-issue]':issueEl,'#policyPrompt':{disabled:false,value:''},'.composer':{}}
 const host={querySelector:q=>hostMap[q]||null,querySelectorAll:()=>[]}
 const listeners={}
 let windowScrollCalls=0
 const ctx={
  state,innerHeight:844,
  window:{getSelection:()=>null,scrollBy:()=>{windowScrollCalls++}},
  document:{documentElement:{dataset:{luoChat:'on'}},addEventListener:(k,f)=>{listeners[k]=f},activeElement:null,hidden:false},
  $:q=>q==='#taskCollab'?host:q==='#collabDraft'?draftEl:q==='.action-send'?sendBtn:null,
  $$:()=>[],task:()=>state.data.tasks[0],all:()=>state.data.tasks,terminal:new Set(['accepted','cancelled']),
  esc:String,icon:()=>'',when:()=>'',short:()=>'',now:Date.now,empty:()=>'',heading:()=>'',button:()=>'',
  Glass:{reduced:()=>true,sync:()=>{},refresh:()=>{},pulse:()=>{},mark:()=>{}},Motion:{wave:()=>{}},
  toast:t=>toasts.push(t),render:()=>{},resetAll:()=>{},
  fetch:async(url,init)=>{
   if(url.includes('interactions'))return Response.json({enabled:true,inboxReady:true,messages:[],policies:[]})
   const body=JSON.parse(init.body);reqs.push(body)
   if(body.op==='send'){
    if(body.args.body==='触发网络失败')return new Response(null,{status:503})
    return Response.json({item:{id:'chat-'+reqs.length,thread:'r78',attempt:1,body:body.args.body,createdAt:new Date().toISOString(),wake:{status:'delivered'}}})
   }
   return Response.json({thread:'r78',attempt:1,items:[]})
  },
  AbortController,AbortSignal,crypto,URLSearchParams,performance,TextEncoder,
  setTimeout:()=>1,clearTimeout:()=>{},requestAnimationFrame:()=>1,cancelAnimationFrame:()=>{}
 }
 runInNewContext(source+';globalThis.ui=Collab',ctx)
 await ctx.ui.syncLive()
 listeners.input({target:draftEl,inputType:'insertText',isComposing:false})
 assert.equal(await ctx.ui.send('r78'),true)
 assert.equal(draftEl.value,'')
 assert.equal(issueEl.textContent,'')
 assert.equal(toasts.at(-1),'已通知洛')
 assert.equal(windowScrollCalls,0)

 // 服务端成功落库后即便 Glass.sync 抛出渲染异常，也不得倒打一耙报失败
 draftEl.value='第二条隔离测试'
 listeners.input({target:draftEl,inputType:'insertText',isComposing:false})
 let calls=0
 ctx.Glass.sync=()=>{if(++calls>=2)throw new Error('ui-crash')}
 assert.equal(await ctx.ui.send('r78'),true)
 assert.equal(draftEl.value,'')
 assert.equal(issueEl.textContent,'')
 assert.equal(toasts.at(-1),'已通知洛')

 // 真正的服务端 503 故障仍准确保留草稿和幂等键
 ctx.Glass.sync=()=>{}
 draftEl.value='触发网络失败'
 listeners.input({target:draftEl,inputType:'insertText',isComposing:false})
 assert.equal(await ctx.ui.send('r78'),false)
 assert.equal(draftEl.value,'触发网络失败')
 assert.match(issueEl.textContent,/503/)
 const key1=reqs.at(-1).args.key
 assert.equal(await ctx.ui.send('r78'),false)
 assert.equal(reqs.at(-1).args.key,key1)
})

test('P1 & P3: 暗色发送按钮恢复真实液态玻璃融合与回弹，主卡与背景星点实时同步',()=>{
 const glass=raw('glass.js'),pearl=raw('pearl.css'),ambient=raw('ambient.js')
 // P1: 不再对暗色 action-send 压黑或糊 62% 死灰
 assert.doesNotMatch(pearl,/\.action-send:is\(\[data-state=success\],\[data-state=pending\]\)>canvas\[data-glass-skip\]\{filter:brightness\(\.58\)\}/)
 assert.doesNotMatch(glass,/isAction\?'rgba\(82,82,78,0\.62\)'/)
 assert.match(glass,/const curState=el\.dataset\.state\|\|'idle'/)
 assert.match(glass,/isAction\?\(el\.dataset\.state\|\|'idle'\):''/)
 // P3: starry 主题下主卡不再叠加静态局部假星，且 repaintLive 同步可见主卡
 assert.match(glass,/if\(isPlate&&physicsMode==='starry'&&thKey!=='starry'\)/)
 assert.match(glass,/if\(q\.kind==='card'&&onscreen\.get\(q\.view\)\?\.\(\)&&longPlates<2\)/)
 assert.match(ambient,/const idleGlass=Math\.max\(coarsePtr\.matches\?220:140,frameCost\*10\)/)
})

test('P2: 协作拆出详情页签，双页签并列，独立侧面板与手机右下入口共存且保留首页与洛入口',()=>{
 const html=raw('page.html'),views=raw('views.js'),interaction=raw('interaction.js')
 assert.match(html,/id="taskCollab"/)
 assert.match(html,/id="taskCollabBackdrop"/)
 const bodySlice=views.slice(views.indexOf('function bodyMarkup('),views.indexOf('function detail('))
 assert.match(bodySlice,/进展与记录/)
 assert.match(bodySlice,/交付与资源/)
 assert.doesNotMatch(bodySlice,/\['collab',/)
 assert.match(views,/task-chat-fab/)
 assert.match(views,/task-collab-trigger/)
 assert.match(interaction,/function openCollab\(/)
 assert.match(interaction,/function closeCollab\(/)
 // 3A: 顶栏全局与洛对话合并进入双页签面板（支持回退 openLuoChat）
 assert.match(interaction,/case 'luoChat':case 'homeChat':if\(\$\('#taskCollab'\)&&typeof Collab!=='undefined'\)openCollab\(true,'global'\);else openLuoChat\(null\);break/)
})
