/* Agent collaboration & scheduled auto-check-in UI controller (v3).
 * - Full bilalgursen/liquid-glass physics:
 *     * GlassActionButton: gooey droplet separation/merge, letter-by-letter glass blur reveal, pulse bend
 *     * GlassSlideToConfirm: velocity squash-and-stretch, elastic membrane track bulge (omega 24 / zeta 0.32),
 *       delayed spring viscous tail bridge with neck pinch, wall-impact squash on spring-back & shimmer label
 *     * GlassSwitch toggles ([data-glass-switch]) & All-Surface Liquid Glass message bubbles/banners/sheets.
 * - Surgical DOM updates never interrupt active drafting or slide gestures. */
// Coordinator receives UTF-8, not a UTF-16 character count. A typical
// short message cannot exceed the budget, even at three bytes per unit.
const originalIssue=raw=>raw.length>2666&&(raw.length>8000||new TextEncoder().encode(raw).length>8000)?'原话太长，请分开发送。':''
// An auto-growing textarea may settle a frame after a paste. Reveal only
// its own last line, never the surrounding page or an edited middle line.
function followDraftTail(el,old,e){
 if(!el?.isConnected||e.isComposing||!el.value||
    (e.inputType!=='insertFromPaste'&&el.value.length<old.length+24))return
 const at=el.value.length
 if(el.selectionStart!==at||el.selectionEnd!==at)return
 requestAnimationFrame(()=>{
  if(el.isConnected&&el===document.activeElement&&el.selectionStart===at&&el.selectionEnd===at&&el.value.length===at)
   el.scrollTop=el.scrollHeight
 })
}
const Collab=(()=>{
 const INTERVALS=[5,15,30,60,120]
 const QUICK_PROMPTS=[
  ['追问进展','请汇报当前最新进展、已完成比例与下一步动作。'],
  ['核查阻塞','当前卡点的根因和具体修复计划是什么？预计何时恢复？'],
  ['核对资源','请确认关联计算/存储资源是否仍在占用计费，完工后是否可立即释放？']
 ]
 const DEFAULT_PROMPT='请回报当前最新进展、是否存在阻塞或仍占用的计费资源，以及下一步计划。'
 const store={
  daily:null,stops:null,nativeBusy:new Set(),nativeIssues:new Map(),nativeDrafts:new Map(),
  truncated:false,serverReady:null,relayReady:false,inboxReady:false,error:'',messages:[],policies:new Map(),routes:new Map(),
  chatItems:new Map(),chatRaw:new Map(),chatReads:new Map(),chatPendingKeys:new Map(),
  drafts:new Map(),draftOrigins:new Map(),carets:new Map(),kind:new Map(),sending:new Map(),pendingKeys:new Map(),inputVersion:new Map(),
  policyDrafts:new Map(),saving:new Set(),issues:new Map(),policyIssues:new Map()
 }
 let sandboxSeeded=false,slideCtrl=null,epoch=0,readSeq=0,revision=0,routeTimer=0,fastPollTimer=0,fastPollLeft=0,reading=false,lastRead='',lastLink=''
 const RECENT_VISIBLE=4
 const luoChatOn=()=>state.mode==='live'&&document.documentElement?.dataset?.luoChat==='on'
 const chatKey=t=>t?t.id+':'+(t.attempt||0):''
 const belongs=(el,t)=>!el.dataset?.composerFrame||el.dataset.composerFrame===chatKey(t)
 const chatItemsFor=t=>t?(store.chatItems.get(chatKey(t))||[]):[]
 const entryCount=t=>messagesFor(t.id).length+chatItemsFor(t).length
 const hasPendingReply=t=>{
  if(!t)return false
  if(messagesFor(t.id).some(m=>m.direction==='owner_to_agent'&&m.kind!=='directive'&&['queued','claimed','acknowledged','delivered'].includes(m.status)))return true
  return chatItemsFor(t).some(x=>!x.luo)
 }
 const stopFastPoll=()=>{if(fastPollTimer){clearTimeout(fastPollTimer);fastPollTimer=0}fastPollLeft=0}
 function startFastPoll(taskId){
  if(isSandbox()||state.mode!=='live')return
  stopFastPoll()
  fastPollLeft=12
  const session=epoch
  const step=()=>{
   fastPollTimer=0
   const cur=all().find(x=>x.id===taskId)
   if(epoch!==session||state.mode!=='live'||state.pause||document.hidden||state.view!=='collab'||state.selected!==taskId||fastPollLeft<=0||!hasPendingReply(cur)){fastPollLeft=0;return}
   fastPollLeft--
   Promise.allSettled([syncLive(false,false),syncTaskChat(cur)]).finally(()=>{
    const after=all().find(x=>x.id===taskId)
    if(epoch!==session||fastPollLeft<=0||state.view!=='collab'||state.selected!==taskId)return
    if(hasPendingReply(after))fastPollTimer=setTimeout(step,2500)
    else fastPollLeft=0
   })
  }
  fastPollTimer=setTimeout(step,2500)
 }
 const isSandbox=()=>state.mode==='sample'
 const current=id=>state.selected===id
 const ended=t=>terminal.has(t.phase)||!!state.pending&&!state.pending.tasks.some(n=>n.id===t.id&&!terminal.has(n.phase))
 // A new attempt may arrive while a reader is still editing. Keep draft
 // and selection editable, but do not dispatch against an obsolete thread.
 const retryAhead=t=>!!state.pending?.tasks?.some(n=>n.id===t.id&&n.attempt>t.attempt)
 const allowed=t=>!!t&&!ended(t)&&(isSandbox()||state.mode==='live'&&state.link==='ok'&&store.serverReady===true&&!store.error)
 // One lock per task. Only the control that initiated a send owns
 // its pending indicator: a quick query must not look like a sent draft.
 const sending=id=>{const job=store.sending.get(id);return !!job&&job!=='success'}
 const pendingDraft=id=>{const job=store.sending.get(id);return job?.draft&&job.version===store.inputVersion.get(id)}
 const draftState=(id,off)=>pendingDraft(id)?'pending':store.sending.get(id)==='success'?'success':off?'rest':'idle'
 const quickLabel=id=>store.sending.get(id)?.quick>=0?'发送中…':isSandbox()?'模拟发送':'一键发送'
 function clear(){
  epoch++;readSeq++;revision++;lastRead='';reading=false;clearTimeout(routeTimer);stopFastPoll();stopSlideSim()
  for(const value of Object.values(store))if(value instanceof Map||value instanceof Set)value.clear()
  store.daily=null;store.stops=null;store.messages=[];store.truncated=false;store.serverReady=null;store.relayReady=false;store.inboxReady=false;store.error='';sandboxSeeded=false
 }
 function seedSandbox(){
  if(sandboxSeeded||!isSandbox())return
  sandboxSeeded=true
  const nowMs=now(),at=n=>new Date(nowMs-n*1000).toISOString()
  store.messages=[
   {id:'sb-1',taskId:'build',clientKey:'sb-ask-1',direction:'owner_to_agent',kind:'ask',body:'320px 窄屏标题遮挡返回键的问题，目前修到哪一步了？',status:'replied',createdAt:at(240),updatedAt:at(210),deliveredAt:at(236),replyTo:null},
   {id:'sb-2',taskId:'build',clientKey:'sb-rep-1',direction:'agent_to_owner',kind:'reply',body:'砚台回执：已定位到顶部栏未设容器查询折叠，正在调整换行与 44px 触控区，修完后会发新检查点给南风复核。',status:'replied',createdAt:at(210),updatedAt:at(210),deliveredAt:at(210),replyTo:'sb-1'},
   {id:'sb-3',taskId:'audio',clientKey:'sb-auto-1',direction:'auto_checkin',kind:'ping',body:'自动巡检：请确认第 43 段之后的保存进度与 GPU 实例占用状态。',status:'replied',createdAt:at(95),updatedAt:at(82),deliveredAt:at(94),replyTo:null},
   {id:'sb-4',taskId:'audio',clientKey:'sb-rep-2',direction:'agent_to_owner',kind:'reply',body:'栗子回执：已产出 46/64 段、确认落盘 43 段，余下 3 段正在写入独立存储；图形计算实例仍占用（2.4 CU/时），待验收后释放。',status:'replied',createdAt:at(82),updatedAt:at(82),deliveredAt:at(82),replyTo:'sb-3'}
  ]
  store.policies.set('audio',{taskId:'audio',enabled:true,intervalMin:30,promptTemplate:'自动巡检：请回报最新保存段数与 GPU 实例状态。',onlyWhenStale:true,stopOnTerminal:true,maxPings:6,sentCount:1,lastSentAt:at(95),nextDueAt:new Date(nowMs+30*60000).toISOString(),updatedAt:at(95)})
 }
 function makeKey(taskId,kind,text){
  // A timeout does not tell us whether the server committed. Retry only the identical payload.
  const signature=JSON.stringify([taskId,kind,text])
  if(!store.pendingKeys.has(signature)){
   const rand=Array.from(crypto.getRandomValues(new Uint8Array(12)),b=>b.toString(16).padStart(2,'0')).join('')
   store.pendingKeys.set(signature,'k-'+Date.now().toString(36)+'-'+rand)
  }
  return {signature,clientKey:store.pendingKeys.get(signature)}
 }
 function messagesFor(taskId){if(isSandbox())seedSandbox();return store.messages.filter(m=>m.taskId===taskId)}
 function policyFor(taskId){
  if(isSandbox())seedSandbox()
  return store.policies.get(taskId)||{taskId,enabled:false,intervalMin:30,promptTemplate:DEFAULT_PROMPT,onlyWhenStale:true,stopOnTerminal:true,maxPings:6,sentCount:0,lastSentAt:null,nextDueAt:null}
 }
 function unreadCount(taskId){return messagesFor(taskId).filter(m=>m.direction==='agent_to_owner').length}
 const validTime=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))
 function route(t){
  const r=store.routes.get(t.id)
  return allowed(t)&&!isSandbox()&&!state.pause&&store.relayReady&&r?.mode==='readonly'&&
   validTime(r.lastPollAt)&&Date.parse(r.lastPollAt)<=Date.now()+5000&&Date.parse(r.expiresAt)>Date.now()?r:null
 }
 function policyActive(t){
  const p=policyFor(t.id)
  return !!(route(t)&&!p.needsRebind&&p.enabled&&p.nextDueAt&&p.sentCount<p.maxPings)
 }
 function policyLabel(t){
  const p=policyFor(t.id)
  if(ended(t))return '任务已结束'
  if(state.mode==='file')return '本地快照 · 只读'
  if(isSandbox())return p.enabled?'模拟规则已保存':'模拟 · 未开启'
  if(store.error||state.link!=='ok')return '未能核实'
  if(store.serverReady===null)return '正在读取'
  if(!store.serverReady)return '仅可查看'
  if(!p.enabled)return '未开启'
  if(p.needsRebind)return store.relayReady?'待重新确认':'已保存 · 尚未接入'
  if(p.sentCount>=p.maxPings)return '已达次数上限'
  if(state.pause)return '已暂停刷新'
  if(!route(t))return '已保存 · 等待协调方'
  return policyActive(t)?'每 '+p.intervalMin+' 分钟 · 只读核查':'已保存 · 暂无计划'
 }
 function policyInfo(t){
  const p=policyFor(t.id)
  const count='已入队 '+p.sentCount+' / '+p.maxPings+' 次'
  if(isSandbox())return '仅演示设置与单次核查，不在后台自动运行。'
  if(!p.enabled||ended(t)||!allowed(t))return count
  if(p.needsRebind&&!store.relayReady)return '暂不运行。接入协调方后需重新保存以绑定本次任务。'
  if(p.needsRebind)return '旧规则不会自动运行。核对后，重新保存以绑定本次任务。'
  return (policyActive(t)&&validTime(p.nextDueAt)?'计划核查：'+short(p.nextDueAt)+' · ':'')+count
 }
 function banner(t){
  if(isSandbox())return ['本机沙盒','模拟消息与回执，不连接后台。']
  if(state.mode==='file')return ['静态快照','仅显示文件中的记录。']
  if(ended(t))return ['只读','任务已结束或已移出列表。']
  if(store.error)return ['协作同步失败',store.error+'。仅显示上次记录，草稿保留在本页。']
  if(state.link!=='ok')return ['只读','任务状态未能核实，请先刷新任务。']
  if(store.serverReady===null)return ['正在核实','读取协作权限和最近消息…']
  if(!store.serverReady)return ['只读模式','协作存储尚未启用，当前不能提交消息或规则。']
  if(state.pause)return ['刷新已暂停','仍可保存消息与规则。恢复刷新后再核对回执。']
  if(store.inboxReady)return ['任务核查与收件','右滑核对已有记录；追问由洛领取。']
  const r=route(t)
  if(r)return ['只读协调方','最近轮询 '+short(r.lastPollAt)+'。可按任务记录答复，不会更改任务或转交执行指令。']
  if(dailyItem(t)?.via==='patrol')return ['站内留言','消息保存在这里，等待协调方领取。']
  return ['仅保存',store.relayReady?'消息等待协调方领取。':'协调方尚未接入。可保存消息与规则，暂不自动问询。']
 }
 function armExpiry(){
  clearTimeout(routeTimer)
  const at=Date.now(),deadlines=[...store.routes.values()].map(r=>Date.parse(r.expiresAt))
  // Advance visible deadlines, never poll or touch the backend from this timer.
  if(Array.isArray(store.daily?.records))for(const x of store.daily.records)
   deadlines.push(x.expiry*1000,x.due*1000,(x.reportedAt+x.period)*1000)
  if(Array.isArray(store.stops?.items))for(const x of store.stops.items)deadlines.push(x.expiry*1000)
  const next=Math.min(...deadlines.filter(x=>x>at))
  if(Number.isFinite(next))routeTimer=setTimeout(()=>{refreshPanel();armExpiry()},Math.min(2147483647,next-at+1))
 }
 async function request(path='',body){
  const session=epoch,controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000)
  try{
   const res=await fetch('/api/v1/interactions'+path,{
    method:body?'POST':'GET',cache:'no-store',credentials:'same-origin',mode:'same-origin',redirect:'manual',signal:controller.signal,
    headers:{accept:'application/json',...(body?{'content-type':'application/json'}:{})},body:body&&JSON.stringify(body)
   })
   if(epoch!==session)throw Error('session')
   if([401,403,301,302,303,307,308].includes(res.status)||res.type==='opaqueredirect'||res.redirected||
       res.status===200&&/^text\/html(?:;|$)/i.test(res.headers.get('content-type')||'')){
    resetAll();state.link=res.status===403?'denied':'auth';render()
    const spoken=$('#spoken');if(spoken)spoken.textContent='协作身份已失效，已清除数据和草稿。'
    throw Error('session')
   }
   if(!res.ok)throw Object.assign(Error('http'),{status:res.status})
   return body?await res.json():await res.text()
  }finally{clearTimeout(timer)}
 }
 const failure=e=>({400:'请检查长度，移除换行、链接或敏感信息',404:'任务不存在，请刷新',409:'任务已结束或记录冲突，请刷新核对',503:'协作服务暂不可用'}[e.status]||'未能确认结果')+(e.status?'（HTTP '+e.status+'）':e.name==='AbortError'?'（请求超时）':'')
 const validMessage=m=>m&&typeof m.id==='string'&&typeof m.body==='string'&&typeof m.taskId==='string'&&validTime(m.createdAt)&&['agent_to_owner','owner_to_agent','auto_checkin'].includes(m.direction)
 const validPolicy=p=>p&&typeof p.taskId==='string'&&typeof p.enabled==='boolean'&&INTERVALS.includes(p.intervalMin)&&typeof p.promptTemplate==='string'&&Number.isSafeInteger(p.sentCount)&&Number.isSafeInteger(p.maxPings)
 async function chatRequest(op,args){
  const session=epoch,controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000)
  try{
   const res=await fetch('/api/v1/luo-chat',{
    method:'POST',cache:'no-store',credentials:'same-origin',mode:'same-origin',redirect:'manual',signal:controller.signal,
    headers:{accept:'application/json','content-type':'application/json'},body:JSON.stringify({op,args})
   })
   if(epoch!==session)throw Error('session')
   if([401,403,301,302,303,307,308].includes(res.status)||res.type==='opaqueredirect'||res.redirected||
       res.status===200&&/^text\/html(?:;|$)/i.test(res.headers.get('content-type')||'')){
    resetAll();state.link=res.status===403?'denied':'auth';render()
    throw Error('session')
   }
   if(!res.ok)throw Object.assign(Error('http'),{status:res.status})
   return await res.text()
  }finally{clearTimeout(timer)}
 }
 async function syncTaskChat(t){
  // Dragging prepares both neighbours. Never contact a thread until selected.
  if(!luoChatOn()||!t||!state.data||!current(t.id))return
  const session=epoch,key=chatKey(t),attempt=t.attempt||0
  if(store.chatReads.has(key))return
  const token={}
  store.chatReads.set(key,token)
  try{
   const raw=await chatRequest('read',{thread:t.id,attempt})
   if(epoch!==session||store.chatReads.get(key)!==token||store.chatRaw.get(key)===raw)return
   const q=JSON.parse(raw)
   if(q?.thread!==t.id||q?.attempt!==attempt||!Array.isArray(q.items))return
   // Historical reads can omit the disabled-outbox receipt attached at send time.
   // Preserve that negative result for this id only, never infer a notification.
   const receipts=new Map(chatItemsFor(t).filter(x=>['disabled','inactive'].includes(x.wake?.status)).map(x=>[x.id,x.wake]))
   if(receipts.size)for(const x of q.items)if(!x.wake&&!x.luo&&receipts.has(x.id))x.wake=receipts.get(x.id)
   store.chatRaw.set(key,raw);store.chatItems.set(key,q.items)
   if(current(t.id))refreshPanel()
  }catch{}finally{
   if(store.chatReads.get(key)===token)store.chatReads.delete(key)
  }
 }
 function resume(t){
  if(!current(t.id))return
  refreshPanel()
  if(!store.chatRaw.has(chatKey(t)))syncTaskChat(t)
 }
 async function syncLive(force=false,withChat=true){
  if(state.mode!=='live'||!state.data||reading&&!force)return
  const id=++readSeq,base=revision;reading=true
  let changed=true
  try{
   const raw=await request()
   if(readSeq!==id||base!==revision)return
   // The snapshot can be unchanged while a reply arrives. Read independently, but
   // do not parse, rebuild hundreds of bubbles or rescan glass on identical results.
   if(!force&&!store.error&&lastRead===raw&&lastLink===state.link){changed=false;return}
   const data=JSON.parse(raw)
   if(typeof data?.enabled!=='boolean'||!Array.isArray(data.messages)||!data.messages.every(validMessage)||!Array.isArray(data.policies)||!data.policies.every(validPolicy))throw Error('contract')
   lastRead=raw;lastLink=state.link;store.serverReady=data.enabled;store.error='';store.relayReady=data.enabled&&data.relayReady===true;store.inboxReady=data.enabled&&data.inboxReady===true
   store.daily=data.daily||null;store.stops=data.stops||null;store.truncated=data.truncated===true;store.messages=data.messages;store.policies=new Map(data.policies.map(p=>[p.taskId,p]))
   store.routes=new Map((Array.isArray(data.routes)?data.routes:[]).filter(r=>r&&typeof r.taskId==='string'&&validTime(r.expiresAt)).map(r=>[r.taskId,r]))
   armExpiry()
  }catch(e){
   if(readSeq!==id||base!==revision)return
   store.error=failure(e);store.relayReady=false;store.inboxReady=false;store.routes.clear()
  }finally{
   if(readSeq===id){reading=false;if(changed)refreshPanel();if(withChat&&luoChatOn()&&task())syncTaskChat(task())}
  }
 }
 function statusLabel(m){
  if(m.direction==='agent_to_owner'&&m.kind==='system')return '仅核对已有记录'
  if(m.direction==='agent_to_owner')return isSandbox()?'模拟回执':'已收到回复'
  if(m.kind==='directive')return '仅保存 · 不下发'
  if(m.storedOnly&&m.status==='queued')return '仅保存 · 不再转交'
  const labels={queued:'已保存 · 待领取',claimed:'协调方已领取',acknowledged:'协调方已签收',delivered:'旧版取件 · 未证实送达',replied:'已获回执',expired:'已失效',cancelled:'已取消'}
  return Object.hasOwn(labels,m.status)?labels[m.status]:'状态待核实'
 }
 function letterMarkup(text,animate=false){
  if(!animate||Glass.reduced())return esc(text)
  return Array.from(text,(ch,i)=>'<span data-glass-letter style="--glass-c:'+i+'">'+esc(ch)+'</span>').join('')
 }
 function bubble(t,m){
  const cls=m.direction==='agent_to_owner'?'agent':m.direction==='auto_checkin'?'auto':'mine'
  const tint=cls==='agent'?'active':cls==='auto'?'warn':'accent'
  const who=cls==='agent'?(m.kind==='system'?'刻度核查':isSandbox()?t.actor.name+' · 模拟':'协调方回复'):cls==='auto'?'定时核查':'我 · '+({ask:'追问',directive:'备忘',ping:'核实'}[m.kind]||'消息')
  return '<div class="msg-bubble '+cls+'" data-message="'+esc(m.id)+'" data-lens="tile" data-tint="'+tint+'"><div class="msg-head"><b>'+esc(who)+'</b>'+when(m.createdAt,true)+'<span class="msg-status s-'+esc(m.status)+'">'+esc(statusLabel(m))+'</span></div><div class="msg-body">'+esc(m.body)+'</div></div>'
 }
 function chatWakeText(w){
  if(!w)return '待洛领取或回复'
  if(w.status==='delivered')return '已唤醒 · 待回复'
  if(w.status==='queued')return '已保存 · 待补发唤醒'
  if(w.status==='inactive'||w.status==='disabled')return '已保存 · 自动唤醒已停用'
  if(w.status==='failed')return '已保存 · 待手工领取'
  return '待洛领取或回复'
 }
 function chatGroupMarkup(x){
  const sig=JSON.stringify([x.body,x.luo||'',x.child||'',x.wake?.status||''])
  const mine='<div class="msg-bubble mine"><div class="msg-head"><b>我 · 原话</b>'+when(x.createdAt,true)+'<span class="msg-status s-'+(x.luo?'replied':'queued')+'">'+esc(x.luo?'已收到回复':chatWakeText(x.wake))+'</span></div><div class="msg-body">'+esc(x.body)+'</div></div>'
  const luo=x.luo?'<div class="msg-bubble agent"><div class="msg-head"><b>洛回复</b>'+(x.luoAt?when(x.luoAt,true):'')+'<span class="msg-status s-replied">已收到回复</span></div><div class="msg-body">'+esc(x.luo)+'</div></div>':''
  const child=x.child?'<div class="msg-bubble agent msg-child"><div class="msg-head"><b>子代理原话 · 洛转发</b>'+(x.childAt?when(x.childAt,true):'')+'</div><div class="msg-body">'+esc(x.child)+'</div></div>':''
  return '<div class="msg-chat-group" data-message="chat:'+esc(x.id)+'" data-sig="'+esc(sig)+'">'+mine+luo+child+'</div>'
 }
 function orderedEntries(t){
  const list=messagesFor(t.id).map((m,i)=>({kind:'msg',id:m.id,at:Date.parse(m.createdAt)||0,ord:i,m}))
  const chats=chatItemsFor(t).map((x,i)=>({kind:'chat',id:'chat:'+x.id,sig:JSON.stringify([x.body,x.luo||'',x.child||'',x.wake?.status||'']),at:Math.max(Date.parse(x.childAt)||0,Date.parse(x.luoAt)||0,Date.parse(x.createdAt)||0),ord:10000+i,x}))
  if(!chats.length)return list.reverse()
  return [...list,...chats].sort((a,b)=>b.at-a.at||b.ord-a.ord)
 }
 function renderEntry(t,item){return item.kind==='chat'?chatGroupMarkup(item.x):bubble(t,item.m)}
 function streamMarkup(t,olderOpen=false){
  const items=orderedEntries(t)
  if(!items.length)return '<div class="msg-quiet">暂无协作记录</div>' 
  const recent=items.slice(0,RECENT_VISIBLE),older=items.slice(RECENT_VISIBLE)
  return recent.map(item=>renderEntry(t,item)).join('')+(older.length?'<details class="msg-older"'+(olderOpen?' open':'')+'><summary>查看更早 '+older.length+' 条记录</summary><div class="msg-older-list">'+older.map(item=>renderEntry(t,item)).join('')+'</div></details>':'')
 }
 const rebind=p=>store.relayReady&&p.needsRebind
 const promptText=id=>store.policyDrafts.get(id)??policyFor(id).promptTemplate
 const disabled=off=>off?' disabled':''
 function dailyItem(t){
  const d=store.daily
  if(!t||!d||state.mode!=='live'||d.stream!==state.data?.stream||!Array.isArray(d.records))return null
  const item=d.records.find(x=>x.id===t.id&&x.attempt===t.attempt)
  if(d.revision===state.data.revision)return item
  // The reader may be parked on an older card. Keep its live clock visible
  // while a newer snapshot is buffered, never across attempts or streams.
  if(item?.via==='patrol'&&d.revision>=state.data.revision)return item
  return null
 }
 const everydayTime=x=>Number.isSafeInteger(x)&&x>0?when(new Date(x*1000).toISOString(),true):'暂无'
 const dailyKey=x=>[x.id,x.attempt,x.generation].join(':')
 // Wheel scrolling must not change a pending frequency. Keep the native
 // text caret and numeric keypad; only explicit keys step by one second.
 const secondsValue=raw=>{
  const digits=String(raw??'').trim()
  return /^[0-9０-９]+$/.test(digits)?Number(digits.normalize('NFKC')):NaN
 }
 const secondsBox=(key,value,lock)=>'<label for="nativeSeconds">每</label><input aria-label="核查间隔，单位秒" id="nativeSeconds" type="text" inputmode="numeric" pattern="[0-9０-９]*" enterkeyhint="done" autocomplete="off" aria-keyshortcuts="ArrowUp ArrowDown Enter" data-watch-frame="'+esc(key)+'" value="'+esc(value)+'"'+disabled(lock)+'><span>秒</span>'
 const frameOwns=(el,x)=>x&&(!el.dataset?.watchFrame||el.dataset.watchFrame===dailyKey(x))
 const dailyStates={blocked:'阻塞中 · 已停查',awaiting:'待核实 · 等待首次回报',scheduled:'已安排',checking:'已领取 · 待核实',paused:'核查已暂停',unconfirmed:'同步待核实',
  expired:'授权到期',revoked:'授权已撤销',result:'已交结果 · 待验收',ended:'已不在核查范围',window_end:'本轮即将到期'}
 const dailyReport={accepted:'已接单',progress:'有新进展',blocked:'遇到阻塞',confirmed_unchanged:'确认无变化',result:'已提交结果'}
 const dailyBusy=(t,x)=>!allowed(t)||state.pause||!!state.pending||store.nativeBusy.has(dailyKey(x))||
  !['scheduled','checking','paused','unconfirmed','window_end','awaiting'].includes(x.state)||Date.now()>=x.expiry*1000
 function receiptLabel(t){
  const x=dailyItem(t)
  if(!x)return ''
  if(state.pause||state.link!=='ok'||state.pending||store.error)return '待核实 · 记录未刷新'
  if(x.state==='revoked')return showsCut(x)?'本项发报权限已撤':'核查授权已撤'
  if(x.state==='paused')return ['pending','stopping','requires_sync'].includes(x.roomPhase)?'暂停待核实':'核查已暂停'
  if(x.state==='ended')return '已不在核查范围'
  if(x.kind==='result')return '已提交结果 · 待验收'
  if(x.kind==='blocked')return '阻塞 · 待恢复回执'
  if(x.via!=='patrol'&&Date.now()>=x.expiry*1000)return '授权到期 · 待核实'
  if(x.proof!=='reported'||Date.now()>=(x.reportedAt+x.period)*1000)return '待核实 · 无新回报'
  return dailyReport[x.kind]||'待核实'
 }
 // A monitor can confirm that an activity was recorded, not that a role is active.
 // Suppress this note on stale snapshots, evidence conflicts and any existing watch/retirement.
 function sourceOnly(t){
  if(state.mode!=='live'||state.link!=='ok'||state.pause||state.pending||store.error||store.serverReady!==true||
     state.data?.stream!=='counter-feed'||t?.group!=='协作任务'||!/^dot-act-[a-p]{22}$/.test(t.id)||
     t.phase!=='running'||t.source!=='monitor'||t.attempt!==1||t.progressAt||t.confirmedAt||dailyItem(t)||stopItem(t))return false
  for(const z of [store.daily,store.stops])if(z&&(z.unavailable||z.stream!==state.data.stream||
     z.revision!==state.data.revision||z.unknown?.some(v=>v.id===t.id&&v.attempt===t.attempt)))return false
  let known=false
  for(const e of state.data.events)if(e.taskId===t.id&&e.attempt===t.attempt){
   if(e.source!=='monitor')return false
   known=true
  }
  return known
 }
 function dailySummary(t){
  const x=dailyItem(t)
  const closing=stopItem(t)
  if(closing&&(closing.uncertain||closing.sealed))return stopTitle(closing)
  if(!x&&sourceOnly(t))return policyFor(t.id).enabled?'原规则 · '+policyLabel(t):'待核实 · 仅有来源记录'
  if(!x)return store.daily?.unavailable?'待核实 · 未读到后台状态':policyLabel(t)
  const label=receiptLabel(t)
  if(x.state!=='scheduled')return label
  const cadence='每 '+x.period+' 秒'
  // Drop only a positive label that the selected card already shows.
  if(label&&dailyReport[x.kind]===label&&typeof phaseStatus==='function'&&phaseStatus(t).label===label)return cadence
  return label+' · '+cadence
 }
 // No report, an old generation, a claim without a report, or a pause is not proof of running.
 function signal(t){
  const x=dailyItem(t),pending={tone:'review',label:'待核实'}
  const stamp=n=>Number.isSafeInteger(n)&&n>0&&n<=8640000000000?new Date(n*1000).toISOString():null
  if(!x){
   const closed=stopItem(t)
   if(closed)return {badge:pending,check:stamp(closed.x.lastCheck),progress:stamp(closed.x.lastProgress)}
   if(store.daily?.unavailable||store.error||store.serverReady===null)return {badge:pending}
   return null
  }
  const value={check:stamp(x.checkedAt),progress:stamp(x.progressAt),badge:pending}
  if(state.pause||state.link!=='ok'||state.pending||store.error)return value
  if(x.via==='patrol'&&x.state==='paused')value.badge={tone:'review',label:'核查已暂停'}
  else if(x.kind==='blocked')value.badge={tone:'blocked',label:'遇到问题'}
  else if(x.kind==='result')value.badge={tone:'review',label:'待验收'}
  else if(x.state==='scheduled'&&x.proof==='reported'&&x.reportedAt>0&&
    Date.now()<Math.min(x.expiry??Infinity,x.reportedAt+x.period)*1000&&dailyReport[x.kind])
   value.badge={tone:'running',label:dailyReport[x.kind]}
  return value
 }
 function updateCards(){
  const byId=new Map(all().map(t=>[t.id,t]))
  for(const n of $$('[data-live-badge]')){
   const t=byId.get(n.dataset.liveBadge)
   if(!t)continue
   const {tone,label}=phaseStatus(t)
   if(n.className==='tag '+tone&&n.textContent===label)continue
   n.className='tag '+tone
   n.innerHTML=icon(phaseGlyph[tone],15)+esc(label)
  }
  for(const n of $$('[data-ribbon-signal]')){
   const t=byId.get(n.dataset.ribbonSignal)
   if(!t)continue
   const {tone,label}=phaseStatus(t),name=t.title+'，'+label
   if(n.dataset.statusTone!==tone){
    n.classList.replace('p-'+n.dataset.statusTone,'p-'+tone)
    n.dataset.statusTone=tone
   }
   if(n.getAttribute('aria-label')!==name)n.setAttribute('aria-label',name)
  }
  for(const n of $$('[data-live-times]')){
   const t=byId.get(n.dataset.liveTimes)
   if(!t)continue
   const html=taskTimes(t)
   if(n._clocks!==html){n.innerHTML=html;n._clocks=html}
  }
  for(const n of $$('[data-daily-title]')){
   const t=byId.get(n.dataset.dailyTitle)
   if(!t)continue
   const value=dailyItem(t)?.via==='patrol'?'':receiptLabel(t)
   textAt(n,value||n.dataset.fallback)
  }
 }
 function stopItem(t){
  const d=store.stops
  if(!t||!d||state.mode!=='live'||d.stream!==state.data?.stream||d.revision!==state.data.revision||!Array.isArray(d.items))return null
  const x=d.items.find(v=>v.id===t.id&&v.attempt===t.attempt)
  if(!x)return null
  const live=dailyItem(t)
  if(live&&live.generation!==x.generation)return null
  const lost=state.pause||state.link!=='ok'||!!state.pending||!!store.error
  const proven=['native','engine','relay'].filter(k=>Number.isSafeInteger(x[k+'At'])&&x[k+'At']>0&&/^[0-9a-f]{12}$/.test(x[k+'Ref']||''))
  const sealed=!lost&&Number.isSafeInteger(x.sealedAt)&&proven.length===3
  const uncertain=!!lost||!!x.sealedAt&&!sealed||proven.length>0||Date.now()>=x.expiry*1000||!live||
    ['expired','unconfirmed','window_end'].includes(live.state)||(live.state==='revoked'&&live.roomPhase!=='acknowledged')||['cancelled','stopping','requires_sync'].includes(live.roomPhase)
  return {x,proven,sealed,lost,uncertain}
 }
 function stopTitle(s){
  return s.sealed?'本轮核查后台已停':s.uncertain?'停机待核实':'本轮尚未停机'
 }
 // This controls whether a fresh authorization can reuse this retired task.
 // It is not a restart button and is independent of the three shutdown receipts.
 function holdControl(t,s){
  const x=s.x
  if(!Number.isSafeInteger(x.edit)||typeof x.held!=='boolean'||!['starting','running','blocked'].includes(t.phase))return ''
  const key=dailyKey(x),busy=s.lost||!allowed(t)||store.nativeBusy.has(key)
  return '<div class="daily-row" data-next-hold><span>'+(x.held?'已暂停后续核查':'下次核查需重新授权')+'</span>'+
   button('nativeCadence',x.held?'解除暂停':'保持暂停','','int-btn',x.held?'allow':'hold',disabled(busy))+'</div>'+
   '<small role="status">'+esc(store.nativeIssues.get(key)||(x.held?'解除后也不会自动启动后台。':'保持暂停后，新授权也不能恢复本项核查。'))+'</small>'
 }
 async function holdChange(value){
  const t=task(),s=stopItem(t)
  if(!s||s.lost||!allowed(t))return
  const x=s.x,k=dailyKey(x),session=epoch
  if(!Number.isSafeInteger(x.edit)||typeof x.held!=='boolean'||value!==(x.held?'allow':'hold')||store.nativeBusy.has(k))return
  store.nativeBusy.add(k);store.nativeIssues.set(k,'正在核实偏好…');++revision;refreshDaily(t)
  try{
   const r=await request('/native',{id:x.id,stream:state.data.stream,attempt:x.attempt,generation:x.generation,edit:x.edit,intent:value})
   if(r.id!==x.id||r.attempt!==x.attempt||r.generation!==x.generation||r.edit!==x.edit+1||r.held!==(value==='hold')||r.started!==false)throw Error('unverified')
   if(session===epoch)store.nativeIssues.delete(k)
  }catch{
   if(session===epoch)store.nativeIssues.set(k,'偏好未确认。请核对最新一轮的状态。')
  }finally{
   if(session===epoch){store.nativeBusy.delete(k);lastRead='';refreshPanel();await syncLive(true)}
  }
 }

 function stopMarkup(t){
  const s=stopItem(t)
  if(!s)return store.stops?.unavailable?'<p role="status">停机凭据暂无法核实。</p>':''
  const {x,proven,sealed,lost,uncertain}=s
  const row=(name,value)=>'<div class="daily-row"><dt>'+name+'</dt><dd>'+value+'</dd></div>'
  const status=(k,title)=>row(title,proven.includes(k)?everydayTime(x[k+'At'])+' · <code>'+esc(x[k+'Ref'])+'</code>':'待核实')
  const prior=!dailyItem(t)
  return '<section class="close-audit" data-stop-receipts><div class="daily-row"><strong role="status">'+stopTitle(s)+'</strong>'+
    '<span class="count">'+(lost?'记录未刷新':proven.length+' / 3')+'</span></div>'+
    '<small>'+(sealed?'仅核查后台，不代表任务或计费资源已停止。':uncertain?'缺少回执或连接中断，不能确认停机。':'暂停单项不会停止其他任务。')+'</small>'+
    (prior?'<dl class="daily-rows">'+row('上次检查',everydayTime(x.lastCheck))+row('上次确认进展',everydayTime(x.lastProgress))+'</dl>':'')+
    (prior?cutProof(x,lost,true):'')+holdControl(t,s)+
    '<details data-stop-detail'+(uncertain&&!sealed?' open':'')+'><summary>本轮停机回执</summary><dl class="daily-rows">'+
    status('native','订阅暂停 · 洛核对')+status('engine','调度关停与排空')+status('relay','信箱关闭与清空')+
    (sealed?row('全部核实',everydayTime(x.sealedAt)):'')+'</dl></details></section>'
 }
 function dailyMarkup(t,frame={}){
  const z=store.stops
  const unknown=t&&z&&state.mode==='live'&&z.stream===state.data?.stream&&z.revision===state.data.revision&&
     Array.isArray(z.unknown)&&z.unknown.some(v=>v.id===t.id&&v.attempt===t.attempt)&&!dailyItem(t)
  const editor=dailyPanel(t,frame)
  const after=(unknown?'<p role="status" data-next-unknown>未确认是否继续。旧记录没有可核对的偏好，不会自动恢复核查。</p>':'')+stopMarkup(t)
  if(!frame.head)return editor+after
  frame.log+=after
  return '<div data-watch-readout>'+frame.head+'</div>'+editor+'<div data-watch-log>'+frame.log+'</div>'
 }
 // One independent, deliberate, terminal action. Keep it separate from the
 // reversible cadence switch, the executor's actual task and the three stop receipts.
 let beforeCut=null
 const cutKey=x=>[epoch,dailyKey(x),x.edit,x.endRole?.point,x.endRole?.seen].join(':')
 const showsCut=x=>x?.roleEnd&&Number.isSafeInteger(x.roleEnd.at)&&x.roleEnd.at>0&&/^[0-9a-f]{12}$/.test(x.roleEnd.ref)
 function scopeNote(x){
   const others=store.daily?.records?.filter(y=>y.id!==x.id&&y.roomRevision===x.roomRevision&&y.ackRevision===y.roomRevision&&
     y.roomPhase==='acknowledged'&&['checking','scheduled'].includes(y.state)&&y.due&&y.expiry*1000>Date.now())||[]
   if(others.length)return '另有 '+others.length+' 项仍在核查。'
   if(['stopping','pending','requires_sync'].includes(x.roomPhase))return '调度回执待核实。'
   if(x.roomPhase==='cancelled')return '本轮提醒已撤，后台停机另看三方回执。'
   return '这不是整轮后台的停机回执。'
 }
 function cutProof(x,lost,history=false){
  if(!showsCut(x))return ''
  return '<div class="role-fence" data-role-receipt role="status"><strong>'+(lost?'发报权限 · 未刷新':'本项发报权限已撤')+'</strong>'+
   '<small>'+everydayTime(x.roleEnd.at)+' · <code>'+esc(x.roleEnd.ref)+'</code></small>'+
   (history||lost?'':'<small>'+scopeNote(x)+'撤销不代表任务结束。</small>')+'</div>'
 }
 function cutControl(t,x,lost){
  if(!x.endRole||!Number.isSafeInteger(x.endRole.seen)||!/^[a-f0-9]{64}$/.test(x.endRole.point))return ''
  const armed=beforeCut?.key===cutKey(x)&&beforeCut.until>Date.now()
  const off=disabled(lost||dailyBusy(t,x))
  const ask=button('nativeCadence','撤销发报权限','','plain','cut-ask',off)
  const choices=button('nativeCadence','取消','','plain','cut-cancel')+button('nativeCadence','确认撤销','','int-btn','cut-confirm',off)
  const prompt=armed?'只撤销「'+esc(t.title)+'」本次授权，同时停止本项核查。不能撤回，其他任务不受影响。':
    (x.state==='paused'?'核查已暂停，仍可接收回报。':'暂停核查不会阻止回报。')
  return '<section class="role-fence" data-role-action aria-label="本项发报权限"><small role="status">'+prompt+'</small>'+
   '<div class="daily-custom">'+(armed?choices:ask)+'</div></section>'
 }
 async function changeRole(value){
  const t=task(),x=dailyItem(t)
  if(!x?.endRole||state.link!=='ok'||store.error||dailyBusy(t,x))return
  const k=dailyKey(x),session=epoch
  const focus=button=>$('#viewPanel [data-value="'+button+'"]')?.focus({preventScroll:true})
  if(value==='cut-ask'){
    beforeCut={key:cutKey(x),until:Date.now()+30000}
    refreshDaily(t);focus('cut-cancel');return
  }
  const allowed=beforeCut?.key===cutKey(x)&&beforeCut.until>Date.now()
  beforeCut=null
  if(value!=='cut-confirm'||!allowed){
   if(value==='cut-confirm')store.nativeIssues.set(k,'记录有变，请重新核对本项。')
   refreshDaily(t);focus('cut-ask');return
  }
  store.nativeBusy.add(k);++revision
  store.nativeIssues.set(k,'正在核对撤销回执…');refreshDaily(t)
  // The POST status alone never makes this action green. Even on a timeout
  // the original task is read back independently; no mutation is replayed.
  try{
    await request('/native',{id:x.id,stream:state.data.stream,attempt:x.attempt,generation:x.generation,edit:x.edit,
       intent:'end-role',seen:x.endRole.seen,point:x.endRole.point})
  }catch{}
  finally{
    if(session===epoch){
      lastRead=''
      await syncLive(true)
      if(session===epoch){
        const latest=dailyItem(t)
        const confirmed=!store.error&&state.link==='ok'&&latest?.generation===x.generation&&showsCut(latest)
        store.nativeBusy.delete(k)
        if(confirmed)store.nativeIssues.delete(k)
        else store.nativeIssues.set(k,'撤销未确认。请核对最新回报和权限后再决定。')
        refreshPanel()
        const spoken=$('#spoken')
        if(spoken)spoken.textContent=confirmed?'本项发报权限已撤。':'未能确认撤销。'
      }
    }
  }
 }

 function dailyPanel(t,frame){
  const x=dailyItem(t)
  if(!x&&sourceOnly(t))return '<p class="source-wait" data-source-wait role="status"><strong>执行待核实</strong><span>已收录任务，未收到执行者回报。下方规则仅用于向协调方发起问询。</span></p>'
  if(!x)return store.daily?.unavailable?'<p role="status">暂时无法核实后台状态</p>':''
  const lost=state.pause||state.link!=='ok'||!!state.pending||!!store.error
  const label=lost?'未刷新':showsCut(x)?'本项授权已撤':x.state==='paused'&&['stopping','pending','requires_sync'].includes(x.roomPhase)?'暂停待确认':
   Date.now()>=x.expiry*1000?'授权到期':x.state==='scheduled'&&x.due*1000<=Date.now()?'到期 · 待核实':dailyStates[x.state]||'待核实'
  const key=dailyKey(x),lock=dailyBusy(t,x),isPaused=x.state==='paused'
  const controls=[60,120,300,600].map(n=>button('nativeCadence',n/60+' 分','','int-btn',String(n),'aria-pressed="'+(x.period===n&&!isPaused)+'"'+disabled(lock||n<x.floor))).join('')
  if(x.via==='patrol'){
   const row=(k,v)=>'<div class="daily-row"><dt>'+k+'</dt><dd>'+v+'</dd></div>'
   const running=x.state==='scheduled',late=running&&x.due&&x.due*1000<Date.now()-15000
   const badge=state.pending?'有新记录':lost?'未刷新':isPaused?'已暂停':running?(!x.due?'待核实':late?'检查延迟':'每 '+x.period+' 秒'):x.state==='blocked'?'阻塞中 · 已停查':'已停查'
   const alert=lost||late||running&&!x.due||x.state==='blocked'
   const progress=x.kind==='progress'&&x.reportedAt>0&&x.reportedAt===x.progressAt
   frame.head=heading('后台核查','', '<span class="watch-state'+(alert?' caution':'')+'">'+badge+'</span>')+
    '<dl class="daily-rows">'+
    (progress?'':row('最新回报',x.reportedAt?esc(dailyReport[x.kind]||'已收到')+' · '+everydayTime(x.reportedAt):'待核实'))+
    row('上次确认进展',everydayTime(x.progressAt))+row('上次检查',everydayTime(x.checkedAt))+
    (running?row(late||lost?'原计划检查':'下次检查',everydayTime(x.due)):'')+'</dl>'
   frame.log='<small role="status">'+esc(store.nativeIssues.get(key)||'')+'</small>'+
    (x.checks?'<details data-stop-detail><summary>检查记录</summary>共 '+x.checks+' 次 · 最近快照 '+x.checkedRevision+'</details>':'')
   if(!running&&!isPaused)return ''
   frame.id=[key,x.state,x.edit,x.period,x.floor,lock].join(':')
   frame.value=String(store.nativeDrafts.get(key)??x.period)
   const precise=store.nativeDrafts.has(key)||isPaused||![60,120,300,600].includes(x.period)
   return '<div class="daily-presets" role="group" aria-label="后台核查周期">'+controls+'</div>'+
    '<div class="precise-watch"><details data-precision'+(precise?' open':'')+'><summary>自定秒数'+icon('ChevronDown',15)+'</summary>'+
    '<div class="daily-custom">'+secondsBox(key,frame.value,lock)+
    button('nativeCadence',isPaused?'恢复':'应用','','plain','custom',disabled(lock))+'</div></details>'+
    (running?button('nativeCadence','暂停核查','','plain','0',disabled(lock)):'')+'</div>'
  }
  const detail=x.via==='delegated'?'委派票回报 · 非平台身份认证':'协调方代证 · 非代理直写'
  const status=x.roomPhase==='cancelled'?'本房间提醒已撤，不代表执行或计费已停。':
    ['stopping','requires_sync','pending'].includes(x.roomPhase)?'等待调度回执，暂不确认启停。':
    x.state==='awaiting'?'收到首条真实回报后才启动。':isPaused?'本任务不再定时核查，其他任务不受影响。':'核读任务快照，不等于执行者回复。'
  const row=(k,v)=>'<div class="daily-row"><dt>'+k+'</dt><dd>'+v+'</dd></div>'
  return heading('后台核查','', '<span class="count">'+esc(label)+'</span>')+
   '<small>'+detail+'</small><dl class="daily-rows">'+
   row('实际进展',esc(receiptLabel(t)))+
   row('最近回报',(dailyReport[x.kind]?dailyReport[x.kind]+' · ':'')+everydayTime(x.reportedAt))+
   row('上次确认进展',everydayTime(x.progressAt))+
   row('上次检查',everydayTime(x.checkedAt)+(x.checkedRevision?' · 快照 '+x.checkedRevision:''))+
   row('调度回执',x.roomRevision?('已确认 '+x.ackRevision+' / '+x.roomRevision):'尚无请求')+
   row('下次核查',x.due&&!lost&&x.roomPhase==='acknowledged'?everydayTime(x.due):'未确认')+
   row('授权截止',everydayTime(x.expiry))+'</dl>'+
   (showsCut(x)?cutProof(x,lost):'<div class="daily-presets" role="group" aria-label="后台核查周期">'+controls+'</div>'+
   '<div class="daily-custom">'+secondsBox(key,store.nativeDrafts.get(key)??x.period,lock)+
   button('nativeCadence',isPaused?'恢复':'应用','','plain','custom',disabled(lock))+
   (!isPaused?button('nativeCadence','暂停核查','','plain','0',disabled(lock)):'')+'</div>'+
   '<small role="status">'+esc(store.nativeIssues.get(key)||status)+'</small>'+cutControl(t,x,lost))
 }
 function refreshDaily(t){
  const panel=$('#viewPanel [data-native-clock]'),legacy=$('#viewPanel [data-old-policy]')
  if(!panel||!legacy)return
  legacy.hidden=dailyItem(t)?.via==='patrol'
  const frame={},html=dailyMarkup(t,frame),active=!!(dailyItem(t)||stopItem(t)||ended(t)||state.mode==='file')
  const a=document.activeElement,wasActive=panel.contains(a)
  if(panel._daily!==html){
   const wasOpen=panel.querySelector('[data-stop-detail]')?.open
   // Re-focusing a replaced number control cannot restore its caret.
   // Keep it mounted through delay, check and message updates. Locks,
   // retries and committed edits still replace the whole schedule.
   const old=panel._frame,keep=frame.id&&old?.id===frame.id&&panel.querySelector('#nativeSeconds')?.value===frame.value
   const precision=panel.querySelector('[data-precision]')?.open
   if(keep){
    if(old.head!==frame.head)panel.querySelector('[data-watch-readout]').innerHTML=frame.head
    if(old.log!==frame.log)panel.querySelector('[data-watch-log]').innerHTML=frame.log
   }else{
    panel.innerHTML=html
    if(precision&&panel.querySelector('[data-precision]'))panel.querySelector('[data-precision]').open=true
   }
   panel._daily=html;panel._frame=frame
   if(wasOpen&&panel.querySelector('[data-stop-detail]'))panel.querySelector('[data-stop-detail]').open=true
   if(wasActive&&!panel.contains(a)){
    const next=a.id==='nativeSeconds'?panel.querySelector('input'):
      a.tagName==='SUMMARY'?panel.querySelector(a.parentElement?.hasAttribute('data-precision')?'[data-precision] summary':'[data-stop-detail] summary'):
      [...panel.querySelectorAll('button')].find(n=>n.dataset.value===a.dataset.value)
    if(next&&!next.disabled)next.focus({preventScroll:true})
   }
  }
  panel.hidden=!html
  if(legacy.dataset.hasDaily===String(active))return
  legacy.dataset.hasDaily=String(active)
  const summary=legacy.querySelector('summary')
  summary.hidden=!active
  textAt(summary,ended(t)||state.mode==='file'?'查看核查规则':'原协调方规则')
  legacy.open=!active
 }
 async function changeDaily(value){
  if(['cut-ask','cut-cancel','cut-confirm'].includes(value))return changeRole(value)
  beforeCut=null
  if(value==="hold"||value==="allow")return holdChange(value)
  const t=task(),x=dailyItem(t)
  if(!x||dailyBusy(t,x))return
  const k=dailyKey(x),session=epoch,period=value==='custom'?secondsValue($('#nativeSeconds')?.value):Number(value)
  if(value!=='0'&&(!Number.isInteger(period)||period<x.floor||period>600)){
   store.nativeIssues.set(k,'请输入 '+x.floor+' 到 600 之间的整数秒。');refreshDaily(t);return
  }
  if(period===x.period&&x.state!=='paused'){
   store.nativeIssues.delete(k);store.nativeDrafts.delete(k);refreshDaily(t);return
  }
  store.nativeBusy.add(k);store.nativeIssues.set(k,'正在核对生效状态…');refreshDaily(t)
  ++revision
  try{
   const d=await request('/native',{id:x.id,stream:state.data.stream,attempt:x.attempt,generation:x.generation,edit:x.edit,period})
   if(session!==epoch)return
   if(!d.held)store.daily=d
   store.nativeDrafts.delete(k);store.nativeIssues.delete(k)
  }catch{
   if(session===epoch)store.nativeIssues.set(k,'未能确认变更。请以重新读取的状态为准。')
  }finally{
   if(session===epoch){store.nativeBusy.delete(k);lastRead='';refreshPanel();await syncLive(true)}
  }
 }

 function scheduleMarkup(t){
  const p=policyFor(t.id),off=!allowed(t),busy=store.saving.has(t.id),lock=disabled(off||busy)
  return heading('定时核查','', '<span class="count" data-policy-label>'+esc(policyLabel(t))+'</span>')+
   '<div class="policy-row"><div><strong>启用核查规则</strong><small style="display:block">由只读协调方轮询时核对，任务结束后停止。</small></div>'+
   button('policyToggle','<span class="switch-bead" aria-hidden="true"></span>','','motion-toggle glass-sw','','data-glass-switch role="switch" aria-checked="'+(p.enabled&&!ended(t))+'" aria-label="启用核查规则"'+lock)+'</div>'+
   '<div class="policy-row"><span>核查周期</span><div class="interval-pills seg-mini" data-lens-track role="group" aria-label="核查周期">'+INTERVALS.map(m=>button('policyInterval',m===120?'2 时':m+' 分','','int-btn',String(m),(p.intervalMin===m?'data-lens="pill" ':'')+'aria-pressed="'+(p.intervalMin===m)+'"'+lock)).join('')+'</div></div>'+
   '<div class="policy-row"><div><span>仅在过期或停滞时核查</span><small style="display:block">有近期实质进展时跳过。</small></div>'+
   button('policyStale','<span class="switch-bead" aria-hidden="true"></span>','','motion-toggle glass-sw','','data-glass-switch role="switch" aria-checked="'+p.onlyWhenStale+'" aria-label="仅在过期或停滞时核查"'+lock)+'</div>'+
   '<div style="margin-top:8px"><label for="policyPrompt"><small>问询文案</small></label><textarea id="policyPrompt" class="policy-prompt" maxlength="220" aria-label="问询文案"'+disabled(off)+'>'+esc(promptText(t.id))+'</textarea></div>'+
   '<div class="policy-foot"><small data-policy-info>'+esc(policyInfo(t))+'</small>'+
   button('policySave',busy?'保存中…':rebind(p)?'重新保存规则':'保存文案','','plain','',''+disabled(off||busy||!rebind(p)&&!store.policyDrafts.has(t.id)))+
   button('policyPingNow',isSandbox()?'模拟一次核查':'提交一次核查','Play','secondary','','data-lens="btn"'+disabled(off||busy||sending(t.id)||retryAhead(t)))+'</div>'+
   '<p role="status" class="collab-issue" data-policy-issue>'+esc(store.policyIssues.get(t.id)||'')+'</p>'
 }
 function updateTabCount(t){
  const tab=$('.view[data-value="collab"]')
  if(!tab)return
  const count=entryCount(t)
  const label='协作'+(count?'<small>'+count+'</small>':'')+(policyActive(t)?'<i class="dot-unread" aria-label="已配置核查 · 近期有轮询"></i>':'')
  if(tab.dataset.label===label)return
  const lens=tab.querySelector(':scope > canvas[data-glass-skip]')
  tab.innerHTML=label;if(lens)tab.prepend(lens)
  tab.dataset.label=label
 }
 const kindFor=id=>store.kind.get(id)||'ask'
 const note=id=>kindFor(id)==='directive'
 const sendLabel=id=>pendingDraft(id)?(note(id)?'保存中…':'发送中…'):store.sending.get(id)==='success'?(note(id)?'已保存':'已提交'):note(id)?'保存备忘':isSandbox()?'模拟发问':luoChatOn()?'发送原话':'提交问询'
 const sendIcon=id=>pendingDraft(id)?'LoaderCircle':store.sending.get(id)==='success'?'Check':'ChevronRight'
 const hint=id=>note(id)?'记一条备忘…':luoChatOn()?'发原话给洛与执行者…':'补充想核实的事…'
 function textAt(el,value){if(el&&el.textContent!==value)el.textContent=value}
 function setPill(b,on){
  b.setAttribute('aria-pressed',String(on))
  if(on)b.dataset.lens='pill';else b.removeAttribute('data-lens')
 }
 // Render newest messages right beneath the composer without nested scroll traps.
 function paintStream(t,stream){
  const items=orderedEntries(t),seen=[...stream.querySelectorAll('[data-message]')]
  const olderOpen=!!stream.querySelector('.msg-older')?.open
  const sameOrder=seen.length===items.length&&seen.every((el,i)=>el.dataset.message===items[i]?.id&&(items[i].kind!=='chat'||el.dataset.sig===items[i].sig))
  if(!sameOrder){
   stream.innerHTML=streamMarkup(t,olderOpen)
  }else{
   for(const [i,el] of seen.entries()){
    if(items[i].kind==='chat')continue
    const m=items[i].m,status=el.querySelector('.msg-status')
    textAt(status,statusLabel(m))
    const category='msg-status s-'+m.status;if(status.className!==category)status.className=category
    textAt(el.querySelector('.msg-body'),m.body)
   }
  }
  const more=$('#viewPanel [data-action="collabLatest"]')
  if(more)more.hidden=true
  textAt($('#viewPanel [data-history-limit]'),store.truncated?'仅显示最近 500 条记录中的本任务消息。':'')
  const counter=$('#viewPanel .collab-count')
  if(counter)counter.hidden=items.length===0
  textAt(counter,String(items.length))
 }
 // A stale report becomes unconfirmed even when successive reads are
 // byte-identical. Update the small clocks, not the composer or its history.
 function pulseTime(){
  if(state.mode!=='live'||(!store.daily&&!store.stops))return
  const t=task();if(!t)return
  textAt($('[data-policy-summary]'),dailySummary(t))
  updateCards()
  if(state.view==='collab')refreshDaily(t)
 }
 function refreshPanel(){
  lastLink=state.link
  if(state.modal==='data')syncDataDialog()
  const t=task();if(!t)return
  updateTabCount(t)
  textAt($('[data-policy-summary]'),dailySummary(t));updateCards()
  if(state.view!=='collab')return
  const stream=$('#viewPanel .msg-stream')
  if(!stream)return
  const grid=$('#viewPanel .collab-grid')
  if(grid)grid.dataset.readonly=String(state.mode==='file'||ended(t))
  refreshDaily(t);paintStream(t,stream)
  const id=t.id,off=!allowed(t),busy=store.saving.has(id),p=policyFor(id),block=off||sending(id)||retryAhead(t)
  const [headline,desc]=banner(t),bannerEl=$('#viewPanel .collab-banner'),online=!!(route(t)||store.inboxReady),showBanner=!online||ended(t)||!!(state.mode==='live'&&(state.link!=='ok'||state.pause||store.error||store.serverReady===false))
  if(bannerEl){
   bannerEl.hidden=!showBanner
   textAt(bannerEl.querySelector('b'),headline);textAt(bannerEl.querySelector('em'),desc)
   bannerEl.classList.toggle('sandbox',!online);bannerEl.dataset.tint=online?'active':'warn'
   const retry=bannerEl.querySelector('button')
   retry.hidden=!(state.mode==='live'&&(store.error||store.serverReady===false));retry.disabled=reading
  }
  const sendBtn=$('#viewPanel .action-send'),lbl=sendBtn.querySelector('.send-label')
  if(lbl.textContent!==sendLabel(id)){
   sendBtn.setAttribute('aria-label',sendLabel(id));lbl.innerHTML=letterMarkup(sendLabel(id),true)
   sendBtn.querySelector('.drop-ico').innerHTML=pendingDraft(id)?'<span data-glass-spin style="display:inline-flex">'+icon(sendIcon(id),15)+'</span>':icon(sendIcon(id),15)
   Glass.mark(sendBtn)
  }
  const slide=$('#viewPanel #slideCheck')
  slide.setAttribute('aria-disabled',String(block));slide.tabIndex=off?-1:0
  if(block&&slideCtrl?.dragging&&slideCtrl.track===slide){slideCtrl.dragging=false;wakeSlide(slideCtrl)}
  textAt($('#viewPanel [data-prompt-label]'),quickLabel(id))
  $$('#viewPanel .q-chip').forEach((b,i)=>{
   b.disabled=block
   const busy=String(store.sending.get(id)?.quick===i)
   if(b.getAttribute('aria-busy')!==busy)b.setAttribute('aria-busy',busy)
  })
  $$('#viewPanel .kind-btn').forEach(b=>{b.disabled=off;setPill(b,b.dataset.value===kindFor(id))})
  updateDraftUI(t)
  const draft=$('#viewPanel #collabDraft')
  draft.disabled=off;draft.placeholder=hint(id)
  textAt($('#viewPanel [data-note-hint]'),note(id)?'仅保存在本任务，不发送。':'')
  textAt($('#viewPanel [data-send-issue]'),store.issues.get(id)||'')
  textAt($('#viewPanel [data-policy-label]'),policyLabel(t));textAt($('#viewPanel [data-policy-info]'),policyInfo(t))
  textAt($('#viewPanel [data-policy-issue]'),store.policyIssues.get(id)||'')
  const prompt=$('#viewPanel #policyPrompt');prompt.disabled=off
  if(document.activeElement!==prompt&&prompt.value!==promptText(id))prompt.value=promptText(id)
  $$('#viewPanel .policy-sheet button').forEach(b=>{
   const a=b.dataset.action
   if(a==='nativeCadence')return
   b.disabled=off||busy||(a==='policyPingNow'&&(sending(id)||retryAhead(t)))||(a==='policySave'&&!rebind(p)&&!store.policyDrafts.has(id))
   if(a==='policyToggle')b.setAttribute('aria-checked',String(p.enabled&&!ended(t)))
   if(a==='policyStale')b.setAttribute('aria-checked',String(p.onlyWhenStale))
   if(a==='policyInterval')setPill(b,Number(b.dataset.value)===p.intervalMin)
   if(a==='policySave')textAt(b,busy?'保存中…':rebind(p)?'重新保存规则':'保存文案')
  })
  Glass.sync()
 }
 function simulateReply(t,msg){
  const session=epoch
  setTimeout(()=>{
   if(epoch!==session||!isSandbox())return
   msg.status='acknowledged';msg.deliveredAt=new Date().toISOString()
   if(state.view==='collab'&&state.selected===t.id)refreshPanel(false)
  },360)
  setTimeout(()=>{
   if(epoch!==session||!isSandbox())return
   const f=facts(t),p=t.progress
   const replyText=f.blocked||t.phase==='blocked'
    ?`${t.actor.name}回执（沙盒模拟）：已收到追问。当前阻塞为「${shortNote(t)}」，正按计划「${planText(t)}」推进，修复完成后会立即发出新检查点。`
    :f.unclosed
    ?`${t.actor.name}回执（沙盒模拟）：已收到核查。内容已验收，但仍有 ${f.outstanding.length} 项资源未取得释放回执，已通知服务侧核对回收。`
    :p&&p.total
    ?`${t.actor.name}回执（沙盒模拟）：已收到。当前实测已产出 ${numFmt(p.made)}/${numFmt(p.total)} ${p.unit}，确认落盘 ${numFmt(p.saved)} ${p.unit}，链路正常。`
    :`${t.actor.name}回执（沙盒模拟）：已收到「${msg.kind==='ping'?'定时核查':'追问'}」。当前阶段「${phaseFor(t)}」，下一步：${planText(t)||'等待核证'}。`
   const at=new Date().toISOString()
   msg.status='replied';msg.updatedAt=at
   store.messages.push({id:'sb-rep-'+Date.now().toString(36),taskId:t.id,clientKey:'rep-'+msg.clientKey,direction:'agent_to_owner',kind:'reply',body:replyText,status:'replied',createdAt:at,updatedAt:at,deliveredAt:at,replyTo:msg.id})
   if(state.selected===t.id){
    if(state.view==='collab')refreshPanel(false)
    else updateTabCount(t)
    const target=$('.action-send')||$('.brief')
    if(target)Glass.pulse(target,.55)
    Motion.wave('center','jade')
    toast(`${t.actor.name} 已返回新回执（本机沙盒）`)
   }
  },1050)
 }
 function problem(id,message,policy=false){
  ;(policy?store.policyIssues:store.issues).set(id,message)
  if(current(id)){toast(message,true);refreshPanel()}
  return false
 }
 // Keep the selection with its own draft. Restoring a card must never open
 // the software keyboard or scroll the page until the reader taps the field.
 function rememberCaret({target:el,type}){
  if(el?.id!=='collabDraft'||!el.value||el.selectionStart==null)return
  const t=task(),key=chatKey(t)
  if(t&&el.dataset?.composerFrame===key&&store.drafts.get(t.id)===el.value)
   store.carets.set(key,{range:[el.selectionStart,el.selectionEnd,el.selectionDirection],
    top:type==='focusout'||type==='select'?el.scrollTop:store.carets.get(key)?.top})
 }
 function restoreDraft(t){
  const key=chatKey(t),p=store.carets.get(key)
  if(!p)return
  const el=$('#collabDraft')
  if(el&&el.dataset?.composerFrame===key&&el!==document.activeElement&&el.value===store.drafts.get(t.id)){
   el.setSelectionRange(...p.range)
   if(p.top>0)el.scrollTop=p.top
  }
 }
 document.addEventListener('select',rememberCaret,true)
 // The personal queue accepts a single line of 360 UTF-16 units. The
 // original chat receives multiline text unmodified. Never shorten a draft
 // when the owner switches tracks; conversion is a separate, explicit edit.
 function draftInfo(t){
  const id=t.id,input=store.drafts.get(id)||'',from=store.draftOrigins.get(id)
  if(!note(id)&&retryAhead(t))return {issue:'任务已重试，先查看更新。',notice:true}
  if(!note(id)&&input&&from&&from!==t.attempt)return {issue:'第 '+from+' 次的草稿',notice:true,carry:true}
  if(!note(id)&&luoChatOn())return {issue:originalIssue(input),merge:false}
  const raw=input.trim()
  const merge=/[\r\n\t]/.test(raw),name=note(id)?'备忘':'问询'
  const issue=raw.length>360?name+'最多 360 字，超出 '+(raw.length-360)+' 字。':merge?name+'仅支持单行。':''
  return {issue,merge}
 }
 function updateDraftUI(t){
  if(!t||!current(t.id))return
  const el=$('#viewPanel #collabDraft')
  if(!el)return
  const {issue,merge,carry,notice}=draftInfo(t),block=!allowed(t)||sending(t.id)
  const box=$('#viewPanel [data-draft-feedback]'),join=$('#viewPanel [data-action="mergeLines"]'),send=$('#viewPanel .action-send')
  if(box){textAt(box.querySelector('span'),issue);box.hidden=!issue}
  if(join){join.hidden=!merge;join.disabled=block}
  const reuse=box?.querySelector('[data-action="carryDraft"]')
  if(reuse){reuse.hidden=!carry;reuse.disabled=block}
  if(send){
   const off=block||!!issue||!(store.drafts.get(t.id)||'').trim()
   if(send.disabled!==off)send.disabled=off
   const next=draftState(t.id,off)
   if(send.dataset.state!==next){send.dataset.state=next;Glass.mark(send)}
  }
  const invalid=String(!!issue&&!notice)
  if(el.getAttribute('aria-invalid')!==invalid)el.setAttribute('aria-invalid',invalid)
 }
 function mergeLines(){
  const t=task(),el=$('#collabDraft')
  if(!el||!allowed(t)||sending(t.id)||!draftInfo(t).merge)return
  const text=el.value.trim().replace(/[ \r\n\t]*[\r\n\t]+[ \r\n\t]*/g,' ')
  el.value=text
  editDraft(t.id,text,t.attempt);updateDraftUI(t)
  el.focus({preventScroll:true});el.setSelectionRange(text.length,text.length);rememberCaret({target:el})
 }
 function carryDraft(){
  const t=task(),el=$('#collabDraft')
  if(!el||!allowed(t)||sending(t.id)||!draftInfo(t).carry||el.value!==store.drafts.get(t.id))return
  editDraft(t.id,el.value,t.attempt);updateDraftUI(t)
  el.focus({preventScroll:true})
 }
 function editDraft(id,value,attempt){
  if(!value.trim())store.draftOrigins.delete(id)
  else if(attempt)store.draftOrigins.set(id,attempt)
  store.drafts.set(id,value)
  if(store.issues.delete(id)&&current(id))textAt($('#viewPanel [data-send-issue]'),'')
  store.inputVersion.set(id,(store.inputVersion.get(id)||0)+1)
  if(!sending(id))store.sending.delete(id)
 }
 async function send(taskId,overrideText=null,overrideKind=null,auto=false,readCheck=null){
  const t=all().find(x=>x.id===taskId)
  if(!allowed(t)||sending(taskId))return false
  const rawInput=overrideText??store.drafts.get(taskId)??''
  const text=rawInput.trim()
  if(!text)return false
  const kind=overrideKind||kindFor(taskId)
  if(kind!=='directive'&&retryAhead(t))return false
  const useRichChat=luoChatOn()&&kind==='ask'
  if(overrideText!==null&&useRichChat&&originalIssue(rawInput))return false
  if(overrideText===null&&draftInfo(t).issue){
   if(current(taskId)){updateDraftUI(t);$('#collabDraft')?.focus()}
   return false
  }
  const version=store.inputVersion.get(taskId),session=epoch
  const quick=kind==='ask'&&overrideText!=null?QUICK_PROMPTS.findIndex(([,text])=>text===overrideText):-1
  store.sending.set(taskId,{version,draft:overrideText===null,quick});store.issues.delete(taskId)
  if(current(taskId))refreshPanel()
  if(useRichChat){
   const cKey=chatKey(t),sig=JSON.stringify([cKey,rawInput])
   if(!store.chatPendingKeys.has(sig))store.chatPendingKeys.set(sig,crypto.randomUUID())
   const key=store.chatPendingKeys.get(sig),attempt=t.attempt||0
   try{
    const out=JSON.parse(await chatRequest('send',{thread:t.id,attempt,key,body:rawInput}))
    if(epoch!==session)return false
    if(out?.item?.thread!==t.id||out?.item?.attempt!==attempt||out?.item?.body!==rawInput)throw Error('receipt')
    store.chatPendingKeys.delete(sig)
    // A read started before this receipt can only describe an earlier inbox.
    store.chatReads.delete(cKey)
    const prev=chatItemsFor(t).filter(x=>x.id!==out.item.id)
    const wake=out.item.wake??out.wake
    store.chatItems.set(cKey,[...prev,{...out.item,wake}]);store.chatRaw.delete(cKey)
    const unchanged=version===store.inputVersion.get(taskId)&&kind===kindFor(taskId)
    if(overrideText==null&&unchanged){
     store.drafts.delete(taskId);store.draftOrigins.delete(taskId);store.carets.delete(chatKey(t))
     const d=current(taskId)&&$('#collabDraft')
     if(d&&d.value===rawInput)d.value=''
    }
    store.sending.delete(taskId)
    if(overrideText==null&&unchanged){
     store.sending.set(taskId,'success')
     setTimeout(()=>{if(session===epoch&&store.sending.get(taskId)==='success'){store.sending.delete(taskId);if(current(taskId))refreshPanel()}},1100)
    }
    startFastPoll(taskId)
    if(current(taskId)){
     refreshPanel()
     const feedback=chatWakeText(wake)
     toast(wake?.status==='delivered'?'已通知洛':feedback.startsWith('已保存')?'原话'+feedback:'原话已保存 · '+feedback)
     const btn=$('.action-send');if(btn&&overrideText==null)Glass.pulse(btn,.62)
    }
    return true
   }catch(e){
    if(epoch!==session)return false
    store.sending.delete(taskId)
    return problem(taskId,failure(e)+'。'+(overrideText==null?'草稿已保留。':'')+'可按原操作重试。')
   }
  }
  const {clientKey,signature}=makeKey(taskId,kind,text)
  const payload={taskId,clientKey,kind,body:text}
  try{
   const demo=isSandbox(),at=new Date().toISOString()
   const out=demo?{message:{...payload,id:'sb-'+clientKey,direction:auto?'auto_checkin':'owner_to_agent',status:'queued',createdAt:at,updatedAt:at}}:await request('/send',payload)
   if(epoch!==session)return false
   const msg=out?.message
   if(!validMessage(msg)||!Object.keys(payload).every(k=>payload[k]===msg[k])||!demo&&msg.direction!=='owner_to_agent')throw Error('receipt')
   revision++;lastRead='';store.pendingKeys.delete(signature)
   const index=store.messages.findIndex(m=>m.id===msg.id)
   if(index<0)store.messages.push(msg)
   else if(Date.parse(store.messages[index].updatedAt)<=Date.parse(msg.updatedAt))store.messages[index]=msg
   const unchanged=version===store.inputVersion.get(taskId)&&kind===kindFor(taskId)
   if(overrideText==null&&unchanged){
    store.drafts.delete(taskId);store.draftOrigins.delete(taskId);store.carets.delete(chatKey(t))
    const d=current(taskId)&&$('#collabDraft')
    if(d&&d.value.trim()===text)d.value=''
   }
   store.sending.delete(taskId)
   if(overrideText==null&&unchanged){
    store.sending.set(taskId,'success')
    setTimeout(()=>{
     if(session!==epoch||store.sending.get(taskId)!=='success')return
     store.sending.delete(taskId);if(current(taskId))refreshPanel()
    },1100)
   }
   if(demo&&kind!=='directive')simulateReply(t,msg)
   else if(!demo&&kind!=='directive')startFastPoll(taskId)
   const checked=out.checkedNow?.source==='saved_record'&&out.checkedNow.agentReply===false&&validTime(out.checkedNow.checkedAt)
   if(checked&&readCheck)readCheck()
   if(current(taskId)){
    refreshPanel()
    toast(checked?'已核对已有记录':(demo?'本机模拟 · ':out.duplicate?'原记录已确认 · ':'')+statusLabel(msg))
    const btn=$('.action-send');if(btn&&overrideText==null)Glass.pulse(btn,.62)
   }
   return true
  }catch(e){
   if(epoch!==session)return false
   store.sending.delete(taskId)
   return problem(taskId,failure(e)+'。'+(overrideText==null?'草稿已保留。':'')+(e.status&&e.status<500?'':'可按原操作重试。'))
  }
 }
 function editPolicy(id,value){
  if(value===policyFor(id).promptTemplate&&!store.saving.has(id))store.policyDrafts.delete(id)
  else store.policyDrafts.set(id,value)
  const b=$('#viewPanel [data-action="policySave"]')
  if(b)b.disabled=!allowed(task())||store.saving.has(id)||!rebind(policyFor(id))&&!store.policyDrafts.has(id)
 }
 async function savePolicy(taskId,patch={}){
  const t=all().find(x=>x.id===taskId)
  if(!allowed(t)||store.saving.has(taskId))return false
  const session=epoch,raw=patch.promptTemplate??promptText(taskId)
  const next={...policyFor(taskId),...patch,taskId,promptTemplate:raw.trim()||DEFAULT_PROMPT}
  const {enabled,intervalMin,promptTemplate,onlyWhenStale,stopOnTerminal,maxPings}=next
  if(promptTemplate.length<4)return problem(taskId,'问询文案至少需要 4 个字。',true)
  const payload={taskId,enabled,intervalMin,promptTemplate,onlyWhenStale,stopOnTerminal,maxPings}
  store.saving.add(taskId);store.policyIssues.delete(taskId)
  if(current(taskId))refreshPanel()
  try{
   const p=isSandbox()?{...next,updatedAt:new Date().toISOString(),nextDueAt:null}:(await request('/schedule',payload))?.policy
   if(epoch!==session)return false
   if(!validPolicy(p)||!Object.keys(payload).every(k=>p[k]===payload[k]))throw Error('receipt')
   revision++;lastRead=''
   if(store.policyDrafts.get(taskId)===raw)store.policyDrafts.delete(taskId)
   store.policies.set(taskId,p)
   if(current(taskId))toast(isSandbox()?'模拟规则已保存，不会自动运行':'规则已保存 · '+policyLabel(t))
   return true
  }catch(e){
   if(epoch!==session)return false
   return problem(taskId,'保存未确认：'+failure(e)+'。请核对后重试。',true)
  }finally{
   if(epoch===session){store.saving.delete(taskId);if(current(taskId))refreshPanel()}
  }
 }
 function renderPanel(t){
  const id=t.id,totalCount=entryCount(t),draft=store.drafts.get(id)||'',kind=kindFor(id)
  if(luoChatOn()&&!store.chatRaw.has(chatKey(t)))syncTaskChat(t)
  const off=!allowed(t),lock=off||sending(id),dispatchLock=lock||retryAhead(t)
  const [headline,desc]=banner(t),online=!!(route(t)||store.inboxReady),showBanner=!online||ended(t)||!!(state.mode==='live'&&(state.link!=='ok'||state.pause||store.error||store.serverReady===false))
  const info='<div class="collab-banner'+(online?'':' sandbox')+'" data-lens="tile" data-tint="'+(online?'active':'warn')+'"'+(showBanner?'':' hidden')+'><span><b>'+esc(headline)+'</b><em>'+esc(desc)+'</em></span>'+
   button('collabRetry','重新同步','','plain','',state.mode==='live'&&(store.error||store.serverReady===false)?'':'hidden')+'</div>'
  const stream='<small class="collab-hint" data-history-limit>'+(store.truncated?'仅显示最近 500 条记录中的本任务消息。':'')+'</small><div class="msg-stream" aria-label="任务协作消息记录（最新在前）">'+streamMarkup(t)+'</div>'+button('collabLatest','查看最新消息','ChevronDown','plain','','hidden')
  const quick='<div class="quick-prompts" role="group" aria-label="快捷追问"><span class="quick-label">'+icon('Zap',14)+'<span data-prompt-label aria-live="polite">'+quickLabel(id)+'</span></span>'+
   QUICK_PROMPTS.map(([l,p],i)=>button('collabPrompt','<span><span class="quick-verb">'+esc(l.slice(0,2))+'</span>'+esc(l.slice(2))+'</span>','','q-chip',String(i),'data-lens="tile" aria-busy="'+(store.sending.get(id)?.quick===i)+'" aria-label="'+esc(l)+'" aria-description="点击直接发送：'+esc(p)+'" title="点击直接发送：'+esc(p)+'"'+disabled(dispatchLock))).join('')+'</div>'
  const feedback=draftInfo(t),offSend=lock||!!feedback.issue||!draft.trim(),sendState=draftState(id,offSend)
  const validation='<div id="draftFeedback" data-draft-feedback'+(feedback.issue?'':' hidden')+'><span role="status">'+esc(feedback.issue)+'</span>'+
   button('mergeLines','合并换行','','plain','',(feedback.merge?'':' hidden')+disabled(lock))+
   (store.draftOrigins.has(id)&&store.draftOrigins.get(id)!==t.attempt?button('carryDraft','沿用到第 '+t.attempt+' 次','','plain','',(feedback.carry?'':' hidden')+disabled(lock)):'')+'</div>'
  const composer='<div class="composer"><label class="sr" for="collabDraft">提交问询或保存备忘</label><textarea id="collabDraft" aria-describedby="draftFeedback" aria-invalid="'+(!!feedback.issue&&!feedback.notice)+'" data-composer-frame="'+esc(chatKey(t))+'" rows="2" placeholder="'+hint(id)+'"'+disabled(off)+'>'+esc(draft)+'</textarea>'+validation+
   '<div class="composer-bar"><div class="kind-pills seg-mini" data-lens-track role="group" aria-label="消息类型">'+[['ask','追问'],['directive','备忘']].map(([k,v])=>button('collabKind',v,'','kind-btn',k,(kind===k?'data-lens="pill" ':'')+'aria-pressed="'+(kind===k)+'"'+disabled(off))).join('')+'</div>'+
   '<button type="button" class="action-send" aria-label="'+sendLabel(id)+'" data-action="collabSend" data-lens="action" data-state="'+sendState+'"'+disabled(offSend)+'><span class="send-label">'+sendLabel(id)+'</span><span class="drop-ico" aria-hidden="true">'+icon(sendIcon(id),15)+'</span></button></div>'+
   '<small class="collab-hint" data-note-hint>'+(note(id)?'仅保存在本任务，不发送。':'')+'</small><p role="status" class="collab-issue" data-send-issue>'+esc(store.issues.get(id)||'')+'</p></div>'
  const slide='<div class="slide-confirm"><div class="slide-track" id="slideCheck" role="slider" tabindex="'+(off?-1:0)+'" aria-disabled="'+dispatchLock+'" aria-label="右滑提交状态核查，键盘按 End 或回车确认" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div class="slide-bed"><div class="slide-fill"></div></div><span class="slide-label shimmer-text">右滑提交状态核查</span><div class="slide-thumb" data-lens="slide" aria-hidden="true">'+icon('ChevronRight',17)+'</div></div></div>'
  const readonly=state.mode==='file'||ended(t),hasDaily=!!(dailyItem(t)||stopItem(t)||readonly),dailyHTML=dailyMarkup(t)
  return '<div class="collab-grid" data-readonly="'+readonly+'"><section class="sheet" data-lens="sheet"><div class="section-title"><h2>任务协作 · '+esc(t.actor.name)+'</h2><span class="count collab-count"'+(totalCount?'':' hidden')+'>'+totalCount+'</span></div>'+info+composer+quick+stream+slide+'</section><section class="sheet policy-sheet" data-lens="sheet"><div data-native-clock'+(dailyHTML?'':' hidden')+'>'+dailyHTML+'</div><details data-old-policy'+(dailyItem(t)?.via==='patrol'?' hidden':'')+' data-has-daily="'+!!hasDaily+'"'+(hasDaily?'':' open')+'><summary'+(hasDaily?'':' hidden')+'>'+(readonly?'查看核查规则':'原协调方规则')+'</summary>'+scheduleMarkup(t)+'</details></section></div>'
 }
 /* ==================== Authentic GlassSlideToConfirm Physics Engine ====================
  * Velocity squash & stretch + underdamped elastic membrane track bulge (omega 24 / zeta 0.32)
  * + lagging spring viscous tail neck-pinch bridge + wall-impact squash + success pop wobble! */
 const TAIL_SP={omega:17,zeta:.8},MEMB_SP={omega:24,zeta:.32},HOME_SP={omega:22,zeta:.72},DRAG_SP={omega:40,zeta:1}
 const STRETCH_W=.22,STRETCH_H=.13,SQUASH=.22,SQUASH_TALL=.62,BULGE=.075,BULGE_REACH=1.4,NECK_PINCH=.72
 function stopSlideSim(){
  if(slideCtrl?.raf)cancelAnimationFrame(slideCtrl.raf)
  slideCtrl=null
 }
 function ensureSlide(track){
  if(slideCtrl&&slideCtrl.track===track)return slideCtrl
  stopSlideSim()
  slideCtrl={
   track,dragging:false,pointerId:-1,locked:false,
   startX:0,basePx:0,dragGoal:0,
   x:{x:0,v:0},tail:{x:0,v:0},swell:{x:0,v:0},press:{x:0,v:0},popX:{x:0,v:0},popY:{x:0,v:0},
   raf:0,last:0
  }
  return slideCtrl
 }
 function writeSlide(c){
  const {track}=c
  if(!track.isConnected){stopSlideSim();return}
  const thumb=track.querySelector('.slide-thumb'),bed=track.querySelector('.slide-bed'),fill=track.querySelector('.slide-fill')
  if(!thumb||!bed||!fill)return
  const W=track.clientWidth,h=track.clientHeight||48,d=thumb.offsetWidth||42,pad=(h-d)/2,travel=Math.max(1,W-h)
  const r=d/2,margin=8
  // Wall squash when flying back into start wall (not dragged)
  const push=c.dragging?0:Math.max(0,-c.x.x)
  const squash=Math.min(SQUASH,(1.15*push)/d)
  const at=Math.max(c.x.x,-(pad+r*squash))
  const p=GL.clamp(at/travel)
  const speed=GL.clamp(Math.abs(c.x.v)/(18*d))
  const sx=(1+STRETCH_W*speed)*(1-squash)*(1+.12*c.popX.x)
  const sy=(1-STRETCH_H*speed)*(1+SQUASH_TALL*squash)*(1+.12*c.popY.x)
  track.style.setProperty('--p',p.toFixed(4))
  thumb.style.setProperty('--tx',at.toFixed(2)+'px')
  thumb.dataset.sx=sx.toFixed(3)
  thumb.dataset.sy=sy.toFixed(3)
  thumb.dataset.live=GL.clamp(c.press.x).toFixed(3)
  thumb.dataset.done=c.locked?'1':'0'
  track.setAttribute('aria-valuenow',String(Math.round(p*100)))

  // Elastic membrane bulge around thumb via dynamic SVG clip-path
  const amp=Math.max(0,c.swell.x)*BULGE*h*(1+.7*speed)
  const reach=(BULGE_REACH*d)/2
  if(amp>.04&&W-h>2){
   const R=h/2,centre=pad+at+r
   const rise=pos=>amp*Math.exp(-(((pos-centre)/reach)**2))
   const steps=Math.max(4,Math.round((W-h)/8))
   let upper='',lower=''
   for(let i=0;i<=steps;i++){
    const px=R+((W-h)*i)/steps,up=rise(px)
    upper+=`L${px.toFixed(1)} ${(margin-up).toFixed(2)}`
    lower=`L${px.toFixed(1)} ${(margin+h+up).toFixed(2)}${lower}`
   }
   const f0=rise(R),f1=rise(W-R)
   const cap=by=>`A${R} ${(R+by).toFixed(2)} 0 0 1 `
   bed.style.clipPath=`path('M${R} ${(margin-f0).toFixed(2)}${upper}${cap(f1)}${(W-R).toFixed(1)} ${(margin+h+f1).toFixed(2)}${lower}${cap(f0)}${R} ${(margin-f0).toFixed(2)}Z')`
  }else{
   bed.style.clipPath='inset(8px 0 round 999px)'
  }

  // Lagging spring viscous tail bridge with neck pinch!
  const tailAt=Math.max(0,c.tail.x),headAt=Math.max(0,at),gap=headAt-tailAt
  fill.style.width=(Math.max(tailAt,headAt)+d+pad*2).toFixed(1)+'px'
  if(gap>2&&headAt>4){
   const a=tailAt+r+pad,b=headAt+r+pad,waist=Math.min(.22*gap,NECK_PINCH*r),mid=((a+b)/2).toFixed(1)
   const top=(margin+pad+waist).toFixed(1),low=(margin+pad+d-waist).toFixed(1)
   const y0=(margin+pad).toFixed(1),y1=(margin+pad+d).toFixed(1)
   fill.style.clipPath=`path('M${r+pad} ${y0}L${a.toFixed(1)} ${y0}C${mid} ${top} ${mid} ${top} ${b.toFixed(1)} ${y0}A${r} ${r} 0 0 1 ${b.toFixed(1)} ${y1}C${mid} ${low} ${mid} ${low} ${a.toFixed(1)} ${y1}L${r+pad} ${y1}A${r} ${r} 0 0 1 ${r+pad} ${y0}Z')`
  }else{
   fill.style.clipPath='inset(8px 0 round 999px)'
  }
  Glass.mark(thumb)
 }
 function wakeSlide(c){
  if(c.raf)return
  c.last=performance.now()
  const loop=ts=>{
   c.raf=0
   if(!c.track.isConnected){stopSlideSim();return}
   const dt=Math.min(.045,Math.max(.004,(ts-c.last)/1000));c.last=ts
   const W=c.track.clientWidth,h=c.track.clientHeight||48,travel=Math.max(1,W-h)
   const goal=c.locked||c.pending?travel:c.dragging?GL.clamp(c.dragGoal,-10,travel):c.keyboard||0
   if(Glass.reduced()){
    c.x.x=c.tail.x=Math.max(0,goal);c.x.v=c.tail.v=0;c.swell.x=0;c.press.x=c.dragging?1:0;writeSlide(c);return
   }
   const m1=GL.stepSpring(c.x,goal,c.dragging?DRAG_SP:HOME_SP,dt)
   const m2=GL.stepSpring(c.tail,Math.max(0,c.x.x),TAIL_SP,dt)
   const m3=GL.stepSpring(c.swell,c.dragging||Math.abs(c.x.v)>30?1:0,MEMB_SP,dt)
   const m4=GL.stepSpring(c.press,c.dragging||Math.abs(c.x.v)>25?1:0,GL.SPRINGS.press,dt)
   const m5=GL.stepSpring(c.popX,0,GL.SPRINGS.hoverX,dt)
   const m6=GL.stepSpring(c.popY,0,GL.SPRINGS.hoverY,dt)
   writeSlide(c)
   if(m1||m2||m3||m4||m5||m6||c.dragging)c.raf=requestAnimationFrame(loop)
  }
  c.raf=requestAnimationFrame(loop)
 }
 function slideBlocked(track){
  return !track||!allowed(task())||sending(task().id)||track.getAttribute('aria-disabled')==='true'||track.classList.contains('done')||track.classList.contains('pending')
 }
 async function confirmSlide(track){
  if(slideBlocked(track))return
  const c=ensureSlide(track),id=task().id,session=epoch
  const lbl=track.querySelector('.slide-label'),th=track.querySelector('.slide-thumb')
  c.dragging=false;c.keyboard=0;c.pending=true;c.pointerId=-1
  track.classList.add('pending')
  if(lbl){lbl.classList.remove('shimmer-text');lbl.textContent='正在保存…'}
  wakeSlide(c)
  let checked=false
  const ok=await send(id,'滑动即时核实：请立即回报当前最新进展、卡点与计费资源状态。','ping',false,()=>{checked=true})
  if(!track.isConnected||epoch!==session||!current(id)||slideCtrl!==c)return
  c.pending=false;track.classList.remove('pending')
  const home=()=>{
   if(!track.isConnected||slideCtrl!==c)return
   track.classList.remove('done')
   if(lbl){lbl.classList.add('shimmer-text');lbl.textContent='右滑提交状态核查'}
   if(th)th.innerHTML=icon('ChevronRight',17)
   c.locked=false;c.x.v=-240;wakeSlide(c)
  }
  if(!ok){home();return}
  c.locked=true;c.popX.v=26;c.popY.v=18
  track.classList.add('done')
  if(lbl)lbl.textContent=isSandbox()?'模拟已保存 ✓':checked?'已核对已有记录 ✓':'核查已保存 ✓'
  if(th)th.innerHTML=icon('Check',17)
  wakeSlide(c);Glass.pulse(track);setTimeout(home,1600)
 }
 document.addEventListener('pointerdown',e=>{
  const track=e.target.closest('#slideCheck')
  if(slideBlocked(track)||e.button!==0||e.isPrimary===false)return
  const c=ensureSlide(track)
  c.dragging=true;c.pointerId=e.pointerId;c.startX=e.clientX;c.basePx=0;c.dragGoal=0;c.keyboard=0
  try{track.setPointerCapture(e.pointerId)}catch{}
  wakeSlide(c)
 })
 document.addEventListener('pointermove',e=>{
  if(!slideCtrl||!slideCtrl.dragging||e.pointerId!==slideCtrl.pointerId)return
  slideCtrl.dragGoal=e.clientX-slideCtrl.startX
  wakeSlide(slideCtrl)
 })
 for(const ev of ['pointerup','pointercancel','lostpointercapture']){
  document.addEventListener(ev,e=>{
   if(!slideCtrl||!slideCtrl.dragging||e.pointerId!==slideCtrl.pointerId)return
   const c=slideCtrl,travel=Math.max(1,c.track.clientWidth-(c.track.clientHeight||48))
   c.dragging=false;c.pointerId=-1
   if(ev==='pointerup'&&!slideBlocked(c.track)&&(e.clientX-c.startX)/travel>=.86)confirmSlide(c.track)
   else wakeSlide(c)
  })
 }
 document.addEventListener('keydown',e=>{
  if(e.target.id==='collabDraft'&&(e.ctrlKey||e.metaKey)&&e.key==='Enter'&&!e.isComposing){
   const t=task();if(t&&belongs(e.target,t)){e.preventDefault();if(!e.repeat)send(t.id)}
   return
  }
  if(e.target.id==='nativeSeconds'&&!e.isComposing&&!e.target.disabled){
   const t=task(),x=t&&dailyItem(t)
   if(!frameOwns(e.target,x)||dailyBusy(t,x))return
   if(e.key==='Enter'){e.preventDefault();if(!e.repeat)changeDaily('custom');return}
   if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||!['ArrowUp','ArrowDown'].includes(e.key))return
   const n=secondsValue(e.target.value)
   if(!Number.isSafeInteger(n))return
   e.preventDefault()
   const next=String(Math.min(600,Math.max(x.floor,n+(e.key==='ArrowUp'?1:-1))))
   e.target.value=next;store.nativeDrafts.set(dailyKey(x),next)
   return
  }
  if(e.target.id!=='slideCheck'||slideBlocked(e.target)||e.isComposing)return
  const c=ensureSlide(e.target),travel=Math.max(1,e.target.clientWidth-(e.target.clientHeight||48))
  if(e.key==='End'||e.key==='Enter'||e.key===' '){e.preventDefault();if(!e.repeat)confirmSlide(e.target)}
  else if(['Home','ArrowRight','ArrowLeft'].includes(e.key)){
   e.preventDefault()
   c.keyboard=e.key==='Home'?0:Math.max(0,Math.min(travel,(c.keyboard||0)+(e.key==='ArrowRight'?1:-1)*travel*.2))
   wakeSlide(c)
  }
 })
 document.addEventListener('focusout',e=>{
  rememberCaret(e)
  if(e.target===slideCtrl?.track&&slideCtrl.keyboard){slideCtrl.keyboard=0;wakeSlide(slideCtrl)}
 },true)
 document.addEventListener('input',e=>{
  const t=task();if(!t)return
  if(e.target.id==='collabDraft'){
   if(!belongs(e.target,t))return
   followDraftTail(e.target,store.drafts.get(t.id)||'',e)
   const redraw=pendingDraft(t.id)||store.sending.get(t.id)==='success'
   editDraft(t.id,e.target.value,t.attempt);rememberCaret(e);updateDraftUI(t)
   if(redraw)refreshPanel()
  }
  if(e.target.id==='policyPrompt')editPolicy(t.id,e.target.value)
  if(e.target.id==='nativeSeconds'){const x=dailyItem(t);if(frameOwns(e.target,x))store.nativeDrafts.set(dailyKey(x),e.target.value)}
 })
 return {
  changeDaily,signal,receiptLabel,dailySummary,QUICK_PROMPTS,clear,syncLive,renderPanel,send,savePolicy,policyFor,policyLabel,policyActive,messagesFor,entryCount,resume,restoreDraft,pulseTime,mergeLines,carryDraft,unreadCount,refreshPanel,
  latest:()=>{const stream=$('#viewPanel .msg-stream');if(stream){stream.scrollTop=stream.scrollHeight;stream.focus({preventScroll:true});$('#viewPanel [data-action="collabLatest"]').hidden=true}},
  setPrompt:(idx)=>{
   const t=task(),item=QUICK_PROMPTS[Number(idx)];if(!allowed(t)||!item||sending(t.id))return false
   return send(t.id,item[1],'ask')
  },
  setKind:k=>{const t=task();if(!allowed(t)||!['ask','directive','ping'].includes(k))return
   if(k!==kindFor(t.id))editDraft(t.id,store.drafts.get(t.id)||'')
   store.kind.set(t.id,k);refreshPanel()},
  togglePolicy:()=>{const t=task();if(t)savePolicy(t.id,{enabled:!policyFor(t.id).enabled})},
  toggleStale:()=>{const t=task();if(t)savePolicy(t.id,{onlyWhenStale:!policyFor(t.id).onlyWhenStale})},
  setIntervalMin:m=>{const t=task();if(t)savePolicy(t.id,{intervalMin:Number(m)})},
  pingNow:()=>{const t=task();if(t)send(t.id,promptText(t.id).trim()||DEFAULT_PROMPT,'ping',true)}
 }
})()

