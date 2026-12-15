import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const raw=name=>readFileSync(new URL('../src/'+name,import.meta.url),'utf8')

test('UX: two clean chat places only — masthead opens global Luo chat, task collab unifies original chat and inquiry stream',()=>{
 const views=raw('views.js'),interaction=raw('interaction.js'),bench=raw('bench.js'),collab=raw('collab-ui.js')
 // Top bar & homeChat route into merged dual-scope panel (global tab); taskChat opens task scope
 assert.match(interaction,/case 'luoChat':case 'homeChat':if\(\$\('#taskCollab'\)&&typeof Collab!=='undefined'\)openCollab\(true,'global'\);else openLuoChat\(null\);break/)
 assert.match(interaction,/case 'taskChat':if\(task\(\)\?\.id===v\)openCollab\(true,'task'\);break/)
 assert.match(views,/button\('homeChat','与洛对话'/)
 assert.match(bench,/\['homeChat','与洛对话（全局）','MessagesSquare'\]/)
 // Collab panel removes redundant popup taskChat button and routes ask/quick-prompts to original chat when enabled
 assert.doesNotMatch(collab,/button\('taskChat','原话对话'/)
 assert.match(collab,/const useRichChat=luoChatOn\(\)&&kind==='ask'/)

 // Execute openLuoChat in a lightweight VM to verify global Luo dialog without clutter switch bar
 const dialogs=[],requests=[]
 const popup={
  open:true,
  addEventListener(){},
  querySelector(sel){
   if(sel==='.luo-form')return {
    isConnected:true,
    querySelector(s){
     if(s==='.luo-state')return {textContent:''}
     if(s==='textarea')return {value:'',disabled:false}
     if(s==='[data-luo-refresh]')return {onclick:null}
     return null
    },
    addEventListener(){}
   }
   if(sel==='.luo-thread')return {innerHTML:'',scrollTop:0,scrollHeight:0,replaceChildren(){}}
   return null
  }
 }
 const cut=interaction.slice(interaction.indexOf('let chatView=0'),interaction.indexOf("document.addEventListener('click'"))
 const ctx={
  state:{mode:'live'},
  document:{documentElement:{dataset:{luoChat:'on'}}},
  popup,
  task:()=>({id:'dot-kedu-1',attempt:3,title:'刻度任务甲'}),
  esc:String,
  button:(action,caption,i='',cls='',val='')=>`<button data-action="${action}" data-value="${val}" class="${cls}">${caption}</button>`,
  dialog:(title,html,kind)=>{dialogs.push({title,html,kind})},
  fetch:async(_url,opts)=>{requests.push(JSON.parse(opts.body));return {ok:true,status:200,type:'basic',redirected:false,json:async()=>({thread:JSON.parse(opts.body).args.thread,attempt:JSON.parse(opts.body).args.attempt,items:[],readOnly:false})}},
  AbortSignal:{timeout:()=>undefined},
  crypto:{randomUUID:()=>'uuid-1'},
  setTimeout:()=>1,clearTimeout:()=>{}
 }
 const openLuoChat=runInNewContext(cut+';openLuoChat',ctx)

 openLuoChat(null)
 assert.equal(dialogs.at(-1).title,'与洛对话')
 assert.doesNotMatch(dialogs.at(-1).html,/luo-switch-bar/)
 assert.equal(requests.at(-1).args.thread,'luo')
 assert.equal(requests.at(-1).args.attempt,0)
})

test('Perf: Ambient pauses idle loop when modal dialog is open or during active scroll, and tracks scene version',()=>{
 const ambient=raw('ambient.js')
 let time=100
 const noop=()=>{},listeners={},frames=[]
 const canvas={
  width:390,height:844,
  getContext:()=>({
   save:noop,restore:noop,setTransform:noop,clearRect:noop,drawImage:noop,
   fillRect:noop,fillText:noop,beginPath:noop,moveTo:noop,lineTo:noop,arc:noop,fill:noop,stroke:noop,
   createRadialGradient:()=>({addColorStop:noop}),
   getImageData:(x,y,w,h)=>({data:new Uint8ClampedArray(w*h*4)})
  })
 }
 const modal={open:false}
 const view={
  window:{addEventListener:(k,fn)=>{listeners[k]=fn}},
  document:{
   hidden:false,
   documentElement:{dataset:{theme:'night'},scrollHeight:2400},
   getElementById:id=>id==='ambient'?canvas:id==='popup'?modal:null,
   createElement:()=>({width:100,height:100,getContext:canvas.getContext}),
   addEventListener:(k,fn)=>{listeners[k]=fn}
  },
  getComputedStyle:()=>({getPropertyValue:()=>''}),
  matchMedia:()=>({matches:false}),
  innerWidth:390,innerHeight:844,scrollY:0,
  performance:{now:()=>time},
  requestAnimationFrame:fn=>frames.push(fn),
  cancelAnimationFrame:noop,
  localStorage:{getItem:()=>null,setItem:noop,removeItem:noop}
 }
 const api=runInNewContext(ambient+'\n;Ambient',view)
 const v0=api.version()
 assert.ok(v0>=1)
 assert.equal(frames.length,1)

 // Idle scroll updates goal smoothly while respecting cadence, and modal pauses loop
 listeners.scroll()
 time+=100
 frames.shift()(time)
 assert.ok(api.version()>=v0)
 assert.equal(frames.length,1)

 // After scroll settles (>180ms), normal animation resumes
 time+=200
 frames.shift()(time)
 assert.ok(api.version()>v0)

 // Opening a modal dialog stops idle RAF scheduling completely
 const vBeforeModal=api.version()
 modal.open=true
 time+=300
 frames.shift()(time)
 assert.equal(api.version(),vBeforeModal)
 assert.equal(frames.length,0)

 // Closing the modal and waking Ambient resumes animation
 modal.open=false
 api.wake()
 assert.equal(frames.length,1)
})

test('Perf: Glass avoids scroll-frame DOM snapshots, enables zero-upload backdrop cache and skips heavy idle plate repaints',()=>{
 const glass=raw('glass.js'),interaction=raw('interaction.js')
 assert.match(glass,/if\(!needDomDraw&&backdropSig===sig\)return false/)
 assert.match(glass,/if\(cachedCssR<0\|\|cachedCssRTheme!==thKey\)/)
 assert.match(glass,/if\(!q\.isPlate&&q\.view\.visible\)/)
 assert.match(glass,/if\(\(isDock\|\|isMast\)&&!asPlate&&!coarsePtr\.matches&&!deckHeld&&performance\.now\(\)>=scrollLockUntil\)/)
 assert.doesNotMatch(glass.slice(glass.indexOf('const onAnyScroll=')),/cancel=requestAnimationFrame/)
 assert.match(interaction,/function paintGlass\(full=false\)/)
 assert.match(interaction,/if\(doRefresh\)Glass\.refresh\(\)/)
 assert.match(interaction,/Ambient\.wake\?\.\(\)/)
})

test('UX: decluttered chrome removes duplicate Studio/ASCII mobile buttons, merges overview+history tabs and trims collab controls',()=>{
 const views=raw('views.js'),collab=raw('collab-ui.js')
 // Mobile index no longer duplicates Studio / rerollAscii buttons
 assert.doesNotMatch(views,/mobile-index-ops/)
 // Detail tabs are consolidated to 3 non-overlapping tabs (overview+history merged)
 const bodySlice=views.slice(views.indexOf('function bodyMarkup('),views.indexOf('function detail('))
 assert.match(bodySlice,/进展与记录/)
 assert.doesNotMatch(bodySlice,/\['history',/)
 // Collab quick prompts trimmed to 3 concise one-tap actions, kind pills trimmed to 2 (ask/directive)
 const qpBlock=collab.slice(collab.indexOf('const QUICK_PROMPTS=['),collab.indexOf('const DEFAULT_PROMPT='))
 assert.equal((qpBlock.match(/\[/g)||[]).length-1,3)
 assert.doesNotMatch(collab,/\['ping','状态核实'\]/)
 // Healthy online banner stays hidden so composer & one-tap prompts sit immediately on top
 assert.match(collab,/showBanner=globalMode\?/)
})

test('Bugfix & Perf: #pending floats below masthead without covering bottom send bar, chat auto-polls pending replies, and first load mounts progressively',()=>{
 const sheets=raw('sheets.css'),glass=raw('glass.js'),ambient=raw('ambient.js'),interaction=raw('interaction.js')
 // #pending sits below top masthead instead of overlapping bottom composer/send buttons
 assert.match(sheets,/#pending\{[^}]*top:calc\(var\(--head\)/)
 assert.doesNotMatch(sheets,/#notify,#pending,#changes\{bottom:/)
 // First-load Glass.sync uses frame-budgeted progressive queue instead of eager full mount
 assert.match(glass,/const eager=!!immediate/)
 assert.match(glass,/performance\.now\(\)-budgetStart<5/)
 assert.match(glass,/!coarsePtr\.matches&&\(isDock\|\|isMast\)/)
 // Ambient hot loop reuses scalar/color scratch buffers without per-cell heap churn
 assert.match(ambient,/const _f=\{v:0,warm:0\}/)
 assert.match(ambient,/const mixRgbInto=/)
 // openLuoChat auto-polls while awaiting reply and stops when closed or replied
 assert.match(interaction,/const hasPending=q\.items\.some\(x=>!x\.luo\)/)
 assert.match(interaction,/popup\.addEventListener\('close',stopChatPoll,\{once:true\}\)/)
})

test('PWA: standalone manifest and PNG app icons are owner-authenticated, valid PNGs, and wired in HTML',async()=>{
 const {default:worker}=await import('../dist/server/index.js')
 const {local}=await import('./helpers.mjs')
 const f=await local(worker)
 const owner={'oai-authenticated-user-id':f.visitor}
 try{
  // Anonymous requests remain closed (401)
  for(const path of ['/manifest.webmanifest','/app-icon-192.png','/app-icon-512.png']){
   assert.equal((await f.request(path,{},f.env,false)).status,401,path)
  }
  // Authenticated HTML declares manifest, standalone meta and icon links
  const page=await (await f.request('/',{headers:owner},f.env,false)).text()
  assert.match(page,/rel="manifest" href="\/manifest\.webmanifest" crossorigin="use-credentials"/)
  assert.match(page,/name="mobile-web-app-capable" content="yes"/)
  assert.match(page,/href="\/app-icon-192\.png"/)
  assert.match(page,/manifest-src 'self'/)
  // Authenticated manifest returns standalone PWA definition
  const mRes=await f.request('/manifest.webmanifest',{headers:owner},f.env,false)
  assert.equal(mRes.status,200)
  assert.match(mRes.headers.get('content-type')||'',/application\/manifest\+json/)
  const manifest=await mRes.json()
  assert.equal(manifest.name,'刻度')
  assert.equal(manifest.display,'standalone')
  assert.ok(manifest.icons.some(i=>i.src==='/app-icon-192.png'&&i.sizes==='192x192'))
  assert.ok(manifest.icons.some(i=>i.src==='/app-icon-512.png'&&i.sizes==='512x512'))
  // Authenticated PNG icons carry valid PNG magic header and private cache control
  for(const path of ['/app-icon-192.png','/app-icon-512.png']){
   const r=await f.request(path,{headers:owner},f.env,false)
   assert.equal(r.status,200)
   assert.equal(r.headers.get('content-type'),'image/png')
   assert.match(r.headers.get('cache-control')||'',/private/)
   const bytes=new Uint8Array(await r.arrayBuffer())
   assert.deepEqual(Array.from(bytes.slice(0,8)),[137,80,78,71,13,10,26,10])
  }
 }finally{f.db.close()}
})
