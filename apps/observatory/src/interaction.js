const blankLogs=()=>({q:'',source:'',actor:'',kind:'',step:'',try:'',limit:30})
// A fresh opening shows ongoing work. Route hints never alter saved preferences.
const routeParams=new URLSearchParams(location.hash.slice(1)),queryParams=new URLSearchParams(location.search)
const routeHint=k=>routeParams.get(k)??queryParams.get(k)
const openingFilter=['all','active','watch','done'].includes(routeHint('filter'))?routeHint('filter'):'active'
const state={
 cursor:'',navigated:false,unfolded:new Set(),newIds:new Set(),etag:'',failures:0,sort:'default',staleNotice:false,
 mode:VARIANT==='offline'?'sample':'live',data:null,selected:'',view:'overview',filter:openingFilter,search:'',logs:blankLogs(),reading:'made',bytes:0,
 link:VARIANT==='offline'?'static':'loading',checkedAt:null,pause:false,pending:null,lowMotion:false,theme:'paper',modal:''
}
const popup=$('#popup')
let lastFocus=null,originAction='',notifyTimer,requestIndex=0,aborter=null,timer=null,importId=0,composing=false,pendingGlass=0
const safePrefs={get:k=>{try{return localStorage.getItem('ke-v1-'+k)}catch{return null}},set:(k,v)=>{try{localStorage.setItem('ke-v1-'+k,v)}catch{}}}
function toast(text,primary=false){
 if(popup.open&&$('#dialogStatus')){const x=$('#dialogStatus');x.hidden=false;x.textContent=text;return}
 const panel=$('#notify');panel.textContent=text;panel.classList.add('on')
 clearTimeout(notifyTimer);notifyTimer=setTimeout(()=>panel.classList.remove('on'),primary?4100:2500)
}
let pendingGlassFull=false
function paintGlass(full=false){
 if(full)pendingGlassFull=true
 if(typeof Deck!=='undefined'&&Deck.busy())return
 if(pendingGlass)cancelAnimationFrame(pendingGlass)
 pendingGlass=requestAnimationFrame(()=>{
  const doRefresh=pendingGlassFull;pendingGlass=0;pendingGlassFull=false
  if(typeof Deck!=='undefined'&&Deck.busy())return
  Glass.sync()
  if(doRefresh)Glass.refresh()
 })
}
const paletteTable={
 paper:['霁纸柔彩','Sun','#f4efe6'],cedar:['青釉润玉','Layers','#e8eee8'],peach:['杏仁陶粉','Sun','#fae8df'],
 night:['夜墨松石','Moon','#121615'],ember:['乌木琥珀','Moon','#1a1411'],starry:['星空','Sparkles','#030303']
}
function theme(next){
 if(!Object.hasOwn(paletteTable,next))next='paper'
 if(state.theme!==next){Motion.stop();Glass.discardMaterials()}
 state.theme=next;document.documentElement.dataset.theme=next;safePrefs.set('theme',next)
 $('meta[name="theme-color"]').content=paletteTable[next][2]
 if(typeof Ambient!=='undefined')Ambient.draw()
 if(task()&&(state.view==='overview'||state.view==='history'))paintTrace(task())
 paintGlass(true)
}
function motion(off){if(off){Motion.stop();stopReplay()}state.lowMotion=off;safePrefs.set('motion',off?'1':'0');Glass.set(off)}
function dialog(title,html,kind,drawer=false){
 Deck.cancel();stopReplay();clearSlip()
 if(state.modal==='map')observationWindow.tape=null
 if(!popup.open){lastFocus=document.activeElement;originAction=lastFocus?.dataset?.action||''}
 delete popup.dataset.receipt;state.modal=kind;popup.className=drawer?'drawer':''
 if(drawer)$('#rail').innerHTML=''
 popup.innerHTML='<div class="dialog-head"><h2 id="dialogTitle">'+esc(title)+'</h2>'+ib('close','关闭','X')+'</div><div class="dialog-inner">'+html+'<p role="status" id="dialogStatus" hidden></p></div>'
 if(!popup.open){popup.showModal();if(!drawer)Motion.reveal?.(popup,lastFocus);Motion.animate($('.dialog-inner'),[{opacity:.72,transform:'translateY(6px)'},{opacity:1,transform:'none'}],200)}paintGlass()
 document.body.classList.add('modal');popup.scrollTop=0
 popup.querySelector('[data-action=close]')?.focus({preventScroll:true})
}
function dismiss(focus=true){
 if(!popup.open)return
 if(state.modal==='map')observationWindow.tape=null
 clearSlip();popup.close();delete popup.dataset.receipt;popup.innerHTML='';state.modal='';document.body.classList.remove('modal')
 if(focus){
  const restore=lastFocus?.isConnected?lastFocus:$$('[data-action]').find(n=>n.dataset.action===originAction)
  restore?.focus({preventScroll:true})
 }
 lastFocus=null;paintGlass()
 if(typeof Ambient!=='undefined')Ambient.wake?.()
}
function dataDialog(){
 const d=state.data,feed=state.mode==='live'
 const copy=state.mode==='sample'?'当前处于隔离示例模式，交互协作由本机沙盒模拟，不连接线上任务。':state.mode==='file'?'静态快照，仅在本机浏览器内存读取。':'私有只读快照 + 可选所有者安全协作队列。每 5 秒检查一次更新。'
 const mode=modeText(),status=feed?$('.signal strong')?.textContent||'等待连接':state.mode==='file'?'已导入':'本机示例'
 const header='<div class="source-plaque" data-lens="tile"><span>'+icon(feed?'Radio':state.mode==='file'?'FileJson':'Glasses',17)+esc(mode)+'</span><b>'+esc(status)+'</b><p>'+copy+'</p></div>'
 const clocks=d?'<section class="clock-list"><h3>记录与读取分开计时</h3>'+
  keyValue('所选任务确认',task()?confirmation(task()):'未选择')+keyValue('记录更新',task()?when(task().updatedAt,true):'未选择')+
  keyValue('数据窗口采集',when(d.observedAt,true))+keyValue(feed?'页面上次读取':'本机加载',state.checkedAt?when(state.checkedAt,true):'未读取')+
  '<div class="subtle">均为北京时间。页面读取成功不等于任务产生了实质新进展。</div></section>':''
 const meter=d?Math.max(d.tasks.length/100,d.events.length/2500,state.bytes/maxBytes):0
 const ident=d?'<section class="file-ticket" data-lens="tile"><div><b>版本 '+d.revision+'</b><span>'+d.tasks.length+' 任务 · '+d.events.length+' 记录</span></div>'+
  '<div class="capacity" role="meter" aria-label="最高窗口用量" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+Math.ceil(100*meter)+'"><i class="'+(meter>=.8?'near':'')+'" style="width:'+Math.max(.5,meter*100)+'%"></i></div>'+
  '<div class="subtle">窗口最高用量 '+Math.ceil(100*meter)+'% · '+numFmt(state.bytes)+' 字节</div>'+
  '<details><summary>文件 SHA-256 校验码</summary><span class="subtle">规范化导出内容摘要，可用于核对两个版本是否逐字节一致。</span><code id="fileProof">正在计算…</code></details></section>':''
 const switches=(feed?button('pause',state.pause?'恢复自动刷新':'暂停自动刷新',state.pause?'Play':'Pause','secondary'):'')+(state.mode!=='sample'?button('sample','打开示例','Glasses','secondary'):'')+(VARIANT!=='offline'&&!feed?button('live',VARIANT==='qa'?'返回测试连接':'返回私有数据','LockKeyhole','primary'):'')
 const help='<details class="source-notes"><summary>任务与协作是怎样接入的？</summary><ol><li>协调方只提交脱敏短名、阶段、角色与实证时间；未接入任务不显示。</li><li>每条进展携带可核对时间戳；Activity 标记「完成」会先落入「待验收」等待独立核证。</li><li>问询先保存到私有队列。只读协调方接入后可根据任务记录回复，不代表执行者已读。备忘不会下发。</li></ol></details>'
 dialog('数据来源',header+clocks+ident+'<div id="incomingNote">'+(state.pending?'有更新待合并，以下导出仍为当前查看版本。':'')+'</div>'+
 '<div class="dialog-actions">'+(d?button('export',testing()?'导出示例':'导出当前版本','Download','primary'):'')+button('file','导入本地快照','FileJson',d?'secondary':'primary')+switches+'</div>'+
 '<p class="subtle">刻度 v1 JSON，上限 1,200,000 字节。'+(VARIANT==='offline'?'离线版完全不联网。':'')+'</p>'+help,'data')
 popup.classList.add('source-card')
 if(d)fingerprint(d)
}
async function fingerprint(d){
 const el=$('#fileProof')
 if(!el||!d)return
 try{
  const bytes=new TextEncoder().encode(JSON.stringify(d))
  const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('')
  if(state.data===d&&el.isConnected)el.textContent=hash
 }catch{if(el.isConnected)el.textContent='当前环境不支持校验码，未生成。'}
}
function settingsDialog(){
 const sys=matchMedia('(prefers-reduced-motion: reduce)').matches
 const materials=Object.entries(paletteTable).map(([k,[name,i]])=>
  button('material','<span class="mini-art" aria-hidden="true"></span><b>'+icon(i,14)+name+(state.theme===k?icon('Check',14):'')+'</b>','','material '+k,k,'aria-pressed="'+(state.theme===k)+'"')).join('')
 const curStyle=typeof Ambient!=='undefined'?Ambient.getStyle():'auto'
 const styles=(typeof Ambient!=='undefined'?Ambient.STYLES:[]).map(([k,label])=>
  button('backdrop',label,'','backdrop-btn',k,'aria-pressed="'+(curStyle===k)+'"')).join('')
 dialog('光境、自定义壁纸与快捷键','<div class="dialog-actions" style="margin-top:0;margin-bottom:14px">'+button('openStudioFromSettings','打开实时工坊（自定义壁纸 · 随机 ASCII · 玻璃物理融合）','Sparkles','primary')+'</div>'+
 '<h3>柔和多彩光境（低饱和 · 零蓝紫）</h3><div class="materials">'+materials+'</div>'+
 '<h3>自然融入动态 ASCII 画境（默认每任务随机）</h3><div class="backdrop-grid">'+styles+'</div>'+
 '<div class="setting"><span>减少动态与光学折射</span>'+button('motion','<span class="switch-bead" aria-hidden="true"></span><b>'+(sys?'跟随系统':state.lowMotion?'已开启':'已关闭')+'</b>','','motion-toggle','','role="switch" aria-checked="'+(state.lowMotion||sys)+'" aria-label="减少动态效果"'+(sys?' disabled':''))+'</div>'+
 '<p class="subtle">壁纸与光境偏好仅保存在本机浏览器，零外链上传。关闭折射与动效后仍完整保留全部切换、阅读锚点与交互能力。</p>'+
 '<h3>键盘操作</h3>'+keyValue('上一项、下一项','<kbd>←</kbd> <kbd>→</kbd>')+keyValue('快速切换','<kbd>Ctrl / ⌘</kbd> <kbd>K</kbd>')+keyValue('搜索任务','<kbd>/</kbd>')+keyValue('列表导航','<kbd>↑</kbd> <kbd>↓</kbd>')+keyValue('进展与记录 / 交付 / 协作','<kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd>')+keyValue('回看滑杆逐条浏览','<kbd>←</kbd> <kbd>→</kbd> <kbd>Enter</kbd>')+keyValue('打开实时光境工坊','<kbd>G</kbd>')+keyValue('收起浮层','<kbd>Esc</kbd>')+keyValue('打开设置','<kbd>?</kbd>')+
 '<div class="dialog-actions">'+button('data','数据来源','Database','secondary')+button('about','说明与开源许可','Info','secondary')+'</div>','settings')
}
function about(){
 dialog('关于刻度 R6','<p>刻度将任务派发、执行、保存、独立验收、资源回收与双向协作清晰分离。收到发起不是已启动，刷新成功不代表任务仍在推进，未接入资源不代表费用为零。</p>'+
 '<p>光学折射层基于 Bilal Abdullah Gürşen 的 liquid-glass 固定提交 492a1cb（含 engine、dom-snapshot 实时折射与周边环境镜面反射、glass-gather 源自 Noman Ijaz 的 GlimmScope、Distortion Waves 源自 Jakub Antalik、Bezel bend 源自 Glisse），图标来自 Lucide 与 Feather。</p>'+
 '<p>动态 ASCII 画境由本机 Canvas 实时生成，可随任务随机切换，也可锁定 '+Ambient.STYLES.slice(1).map(([,label])=>esc(label.split(' · ')[0])).join('、')+' 中的任一风格。</p>'+
 '<details><summary>完整开源许可</summary><pre>'+esc(LICENSES)+'</pre></details><p class="subtle">刻度 R6 候选 · 数据契约 v1 + 可选协作迁移 0001</p>','about')
}
function showAlerts(){
 const rows=alertTasks().map(t=>button('task','<span><strong>'+esc(t.title)+'</strong><span>'+esc(issueOf(t))+'</span><small>'+esc(t.next||'暂无下一步')+'</small></span>'+icon('ChevronRight',16),'','attention-item',t.id)).join('')
 dialog('需要关注 · '+alertTasks().length,rows||empty('Inbox','没有匹配的关注项','只反映已同步记录，不是全局健康保证。'),'alerts')
}
function showStep(id){
 const t=task(),s=t?.steps.find(s=>s.id===id);if(!s)return
 const depends=s.depends.map(k=>t.steps.find(o=>o.id===k)).filter(Boolean)
 dialog(s.name,'<div class="step-dialog-head">'+badge(s.phase)+'<span>第 '+s.attempt+' 次 · '+when(s.updatedAt,true)+'</span></div><p>'+esc(s.note||'暂无步骤说明。')+'</p>'+runnerBlock(s.actor)+
 (depends.length?'<h3>前置步骤</h3>'+depends.map(x=>button('step',esc(x.name)+' '+badge(x.phase),'GitBranch','secondary',x.id)).join(''):'')+
 '<div class="dialog-actions">'+button('forStep','查看此步骤记录','History','primary',s.id)+button('forActor','查看执行者记录','UserRound','secondary',s.actor.name)+'</div>','step')
}
function showDrawer(search=false){
 if(!all().length){dataDialog();return}
 dialog('选择任务',sidebar(true),'drawer',true);const active=$('.task-card.chosen');if(active){const list=$('#tasks');list.scrollTop=Math.max(0,list.scrollTop+active.getBoundingClientRect().top-list.getBoundingClientRect().top-list.clientHeight/3)}
 if(search)$('#taskSearch').focus()
}
function restoreAnchor(){
 const el=document.activeElement
 if(!el||el===document.body||popup.open)return ()=>{}
 const info={action:el.dataset.action,value:el.dataset.value,id:el.id,top:el.getBoundingClientRect().top,start:el.selectionStart,end:el.selectionEnd}
 return ()=>{const q=el.isConnected?el:info.id?document.getElementById(info.id):info.action?$$('[data-action]').find(x=>x.dataset.action===info.action&&x.dataset.value===info.value):null
  if(!q)return
  q.focus({preventScroll:true})
  if(info.start!=null&&typeof q.setSelectionRange==='function')q.setSelectionRange(info.start,info.end)
 }
}
function updateRead(){
 let x=$('#pending');if(x)x.remove()
 if(!state.pending)return
 if($('#incomingNote'))$('#incomingNote').textContent='有更新待合并，以下导出仍为当前查看版本。'
 const n=state.pending.events.length-(state.data?.events.length||0)
 const box=document.createElement('div');box.id='pending';box.innerHTML=button('pending',n>0?'查看 '+n+' 条新记录':'查看新版本','RefreshCw','primary')
 document.body.append(box)
}
function render({same=false,actions=true}={}){
 const refocus=same?restoreAnchor():()=>{}
 const lastScroll=$('#tasks')?.scrollTop??0
 if(!task())state.selected=initialTask()
 const t=task()
 if(actions)ops()
 syncLine();updateRead()
 $('#board').hidden=!t;$('#nil').hidden=!!t
 if(t){
  $('#nil').innerHTML=''
  $('#rail').innerHTML=expanded.matches?sidebar():''
  selection();hero(t);detail(t)
  if($('#tasks'))$('#tasks').scrollTop=lastScroll
 }else{
  for(const k of ['rail','body','phoneNav','hero','selection'])document.getElementById(k).innerHTML=''
  nil()
 }
 refocus();paintGlass()
}
function initialTask(){
 const rows=visibleTasks()
 return (rows.filter(t=>!facts(t).ended||facts(t).unclosed).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))[0]||rows[0])?.id||''
}
function setData(data,keep=false){
 const prev=task(),before=prev?.phase
 observationWindow.tape=null
 if(keep&&state.data){const old=new Set(all().map(t=>t.id));for(const t of data.tasks)if(!old.has(t.id))state.newIds.add(t.id)}
 state.data=data;state.bytes=new TextEncoder().encode(JSON.stringify(data)).length;state.pending=null;state.staleNotice=false
 if(!keep){state.filter=openingFilter;state.search=''}
 if(!keep||!task()){
  const linked=!keep&&data.tasks.find(t=>t.id===routeHint('task'))
  if(linked&&!visibleTasks().includes(linked))state.filter='all'
  state.selected=linked?.id||initialTask();state.view='overview';state.logs=blankLogs();state.reading='made'
 }
 render({same:keep,actions:!keep});Motion.update(prev,before,keep)
 if(keep&&task()?.phase!==before&&task()){
  $('#spoken').textContent=task().title+' · '+phaseFor(task())
  if(['blocked','failed'].includes(before)&&!['blocked','failed'].includes(task().phase)||task().phase==='accepted')requestAnimationFrame(()=>Glass.pulse($('.page-control')||$('.hero-glass')))
 }
 if(state.mode==='live'&&typeof Collab!=='undefined')Collab.syncLive()
 if(state.mode==='live'&&typeof Triage!=='undefined')Triage.sync()
}
function resetAll(){
 Deck.clear();if(typeof Triage!=='undefined')Triage.clear();if(typeof Collab!=='undefined')Collab.clear()
 state.unfolded.clear();pausePoll();importId++;dismiss(false);Glass.stopAll();Motion.stop();stopReplay()
 state.newIds.clear();state.cursor='';state.etag='';state.failures=0;state.filter=openingFilter;state.sort='default'
 state.navigated=false;state.reading='made';state.staleNotice=false;composing=false;lastFocus=null;originAction='';prevFlags=''
 if(typeof observationWindow!=='undefined'){observationWindow.span='day';observationWindow.at=0;observationWindow.cursor=null;observationWindow.page=24;observationWindow.tape=null}
 state.data=null;state.pending=null;state.checkedAt=null;state.bytes=0;state.selected='';state.view='overview';state.search='';state.logs=blankLogs();state.pause=false
 $('#spoken').textContent='';$('#notify').textContent='';$('#notify').classList.remove('on')
 $('#file').value=''
}
function sample(){
 resetAll();state.mode='sample';state.link='static';state.checkedAt=new Date().toISOString();setData(snapshot(examples()))
}
function startLive(){
 resetAll();state.mode='live';state.link='loading';render();refresh(false)
}
async function importFile(file){
 if(!file)return
 const id=++importId
 try{
  if(file.size>maxBytes)throw Error('TOO_LARGE')
  const v=snapshot(JSON.parse(await file.text()));if(id!==importId)return
  if(v.stream==='sample'||v.stream==='qa-feed')throw Error('SAMPLE')
  const keep=state.mode==='file'&&state.data?.stream===v.stream
  if(keep){advance(state.data,v);dismiss(false);stopReplay();state.newIds.clear()}
  else resetAll()
  state.mode='file';state.link='static';state.checkedAt=new Date().toISOString();setData(v,keep)
  toast('已读取版本 '+v.revision+' · '+v.tasks.length+' 个任务，仅在本机读取')
 }catch(e){if(id!==importId)return
  const msg=e.message==='SAMPLE'?'示例不能冒充真实数据，请选择“打开示例”。':e.message==='TOO_LARGE'?'文件超过容量上限。':'格式、来源或版本校验未通过。未替换现有记录。'
  if(popup.open){let p=popup.querySelector('.fileproblem');if(!p){p=document.createElement('p');p.className='fileproblem';p.setAttribute('role','alert');$('.dialog-inner').prepend(p)}p.textContent=msg}
  else toast(msg,true)
 }finally{$('#file').value=''}
}
function download(){
 if(!state.data)return
 const json=JSON.stringify(state.data)
 const url=URL.createObjectURL(new Blob([json],{type:'application/json'}))
 const a=document.createElement('a');a.href=url;a.download=(testing()?'SAMPLE-':'')+'刻度-v'+state.data.revision+'.json';a.click();toast('已请求保存版本 '+state.data.revision+'，请在下载中核对文件。');setTimeout(()=>URL.revokeObjectURL(url),10000)
}
function pausePoll(){
 clearTimeout(timer);timer=null;requestIndex++
 aborter?.abort();aborter=null
 $('.target-refresh')?.classList.remove('busy')
}
function retryDelay(){return Math.min(30,5*2**Math.max(0,state.failures-1))*1000}
function planPoll(){clearTimeout(timer);timer=null
 if(state.mode==='live'&&!state.pause&&!document.hidden&&!['auth','denied'].includes(state.link))timer=setTimeout(()=>refresh(false),retryDelay())
}
function buffered(){
 return !!state.data&&(Triage.engaged()||Deck.busy()||popup.open||!!window.getSelection()?.toString()||state.view==='history'||state.view==='evidence'||state.view==='collab'||!!replayTimer||!!state.cursor||window.scrollY>70||composing||['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName))
}
async function refresh(manual){
 if(state.mode!=='live'||aborter||(!manual&&(state.pause||document.hidden)))return
 clearTimeout(timer)
 const id=++requestIndex,controller=new AbortController();aborter=controller
 const clear=setTimeout(()=>controller.abort(),8000)
 const trigger=$('.target-refresh');trigger?.classList.add('busy')
 if(manual){$('#spoken').textContent='正在检查更新';Glass.light(trigger)}
 const before=state.link
 let error='offline'
 try{
  const response=await fetch('/api/v1/snapshot',{cache:'no-store',redirect:'manual',mode:'same-origin',credentials:'same-origin',headers:{accept:'application/json',...(state.etag&&(state.data||state.pending)?{'If-None-Match':state.etag}:{})},signal:controller.signal})
  if(id!==requestIndex)return
  // Identity gateways may return a login redirect or replace JSON with a sign-in page.
  // Never follow the redirect and never retain the last owner's records in these cases.
  const redirected=response.type==='opaqueredirect'||response.redirected||[301,302,303,307,308].includes(response.status)
  const loginHtml=response.status===200&&/^text\/html(?:;|$)/i.test(response.headers.get('content-type')||'')
  if(response.status===401||response.status===403||redirected||loginHtml){
   resetAll();state.link=response.status===403?'denied':'auth';render()
   $('#spoken').textContent='身份失效，已清除当前数据。';return
  }
  if(response.status===304){
   error='bad'
   if(!state.etag||response.headers.get('etag')!==state.etag||(!state.pending&&!state.data))throw Error('NO_BASE')
   state.failures=0;state.checkedAt=new Date().toISOString();state.link='ok';syncLine()
   if(before!=='ok'&&!buffered()&&task()){hero(task());paintGlass()}
   if(typeof Collab!=='undefined')Collab.syncLive()
   if(manual)toast('已核对版本，没有新记录')
   return
  }
  if(response.status===204){state.etag='';state.checkedAt=new Date().toISOString();error='none';throw Error('NO_DATA')}
  if(!response.ok)throw Error('UNREACHABLE')
  error='bad'
  if(!/^application\/json(?:;|$)/i.test(response.headers.get('content-type')||''))throw Error('TYPE')
  const text=await limitedBody(response);if(id!==requestIndex)return
  const v=snapshot(JSON.parse(text))
  if(v.stream==='sample'||(VARIANT!=='qa'&&v.stream==='qa-feed'))throw Error('TEST_SOURCE')
  error='older'
  if(!v.tasks.length&&state.data?.tasks.length){error='none';throw Error('EMPTY')}
  const previous=state.pending||state.data,record=advance(previous,v)
  state.failures=0;state.etag=v.tasks.length?(response.headers.get('etag')||''):''
  state.checkedAt=new Date().toISOString();state.link=v.tasks.length?'ok':'none'
  if(record!==previous){
   if(buffered()){state.pending=record;updateRead();syncLine();if(typeof Collab!=='undefined'){Collab.refreshPanel();Collab.syncLive()}}
   else setData(record,!!state.data)
  }else {syncLine();if(typeof Collab!=='undefined')Collab.syncLive();if(before!=='ok'&&!buffered()&&task()){hero(task());paintGlass()}}
  if(manual)toast(record===previous?'已读取，记录没有变化':state.pending?'已收到更新，当前阅读位置不变':'已读取最新记录')
  else if(!['loading','ok'].includes(before)&&state.link==='ok')toast('数据源已恢复，任务进度以记录为准')
 }catch{
  if(id!==requestIndex)return
  state.failures=error==='none'?0:Math.min(5,(state.failures||0)+1);state.etag=''
  state.link=controller.signal.aborted?'slow':error;if(typeof Collab!=='undefined')Collab.refreshPanel()
  if(!state.data?.tasks.length)render({same:true,actions:false})
  else{syncLine();if(!buffered()&&task()){hero(task());paintGlass()}}
  if(manual||before!==state.link)$('#spoken').textContent='读取未成功，请检查状态栏。'
 }finally{
  clearTimeout(clear)
  if(id===requestIndex){if(state.link==='ok'&&typeof Triage!=='undefined')Triage.sync();aborter=null;trigger?.classList.remove('busy');if(manual&&trigger?.isConnected)actionFeedback(trigger,state.link==='ok');planPoll()}
 }
}
function pause(){
 stopReplay();state.pause=!state.pause
 if(state.pause)pausePoll()
 ops();syncLine();if(typeof Collab!=='undefined')Collab.refreshPanel();if(task()&&!buffered())hero(task());if(state.modal==='data')dataDialog();paintGlass();$('[data-action=pause]')?.focus({preventScroll:true})
 if(!state.pause)refresh(false)
 toast(state.pause?'只暂停本页刷新，不会停止后台任务。':'已恢复自动刷新')
}
function pending(){
 if(!state.pending)return
 const record=state.pending,anchor=beforeRead()
 if(anchor&&(state.view==='overview'||state.view==='history')){
  const delta=record.events.filter(e=>e.taskId===state.selected).length-logsFor(task()).length
  state.logs.limit+=Math.max(0,delta)
 }
 setData(record,true)
 const found=afterRead(anchor)
 if(!found&&state.view==='history')$('#logSearch')?.focus({preventScroll:true})
 if(state.newIds.size){toast('收到 '+state.newIds.size+' 个新任务'+(found?'，原阅读位置已保留':'，当前选择不变'));return}
 toast(found?'已合并新记录，保留阅读位置':'已更新当前视图')
}
function rowsOnly(){
 Triage.syncFilter()
 const visible=visibleTasks(),cur=task()
 if(!cur&&visible.length){state.selected=initialTask();render();return}
 if(cur&&['active','inbox','watch'].includes(state.filter)&&!visible.includes(cur)){state.selected=initialTask();render();return}
 if(!cur&&all().length){render();return}
 renderPulseStrip()
 if(!$('#tasks')){selection();paintGlass();return}
 $('#tasks').innerHTML=taskRows();$('#tasks').scrollTop=0
 $$('.filter').forEach(b=>{const selected=b.dataset.value===state.filter;b.setAttribute('aria-pressed',String(selected));if(selected)b.dataset.lens='pill';else b.removeAttribute('data-lens')})
 const st=$('.sort-toggle');if(st){st.setAttribute('aria-pressed',String(state.sort==='priority'));st.textContent=state.sort==='priority'?'需关注优先':'最近更新'}
 paintGlass()
 selection()
}
function view(v,focusTarget=false){
 if(!task())return
 if(v==='collab'&&state.view==='collab'&&focusTarget){
  const box=$('.composer')||$('.views');box?.scrollIntoView({block:'center',behavior:Glass.reduced()?'instant':'smooth'})
  const draft=$('#collabDraft');if(draft&&!draft.disabled)draft.focus({preventScroll:true})
  return
 }
 const old=$('.views')?.getBoundingClientRect()
 const keys=['overview','history','evidence','collab'],dir=Math.sign(keys.indexOf(v)-keys.indexOf(state.view))
 Deck.cancel();stopReplay()
 state.view=v
 if(facts(task()).stale||facts(task()).noMovement){syncLine();hero(task())}
 detail(task())
 if(dir)Motion.enter($('#viewPanel'),dir)
 if(focusTarget){
  const a=$('.view[aria-pressed=true]');a?.focus({preventScroll:true})
  const available=innerHeight-(expanded.matches?0:84)
  if(old&&(old.top<0||old.bottom>available-140))$('.views')?.scrollIntoView({block:'start'})
 }
}
function choose(id,opts){return Deck.select(id,opts)}
function refreshLog(){
 if(!task()||!$('#eventList'))return
 const old=$('.history .incident')
 if(old)old.remove()
 const f=state.logs
 if(!f.q&&!f.source&&!f.step&&!f.actor&&!f.kind&&!f.try)$('.history .log-filters')?.insertAdjacentHTML('beforebegin',recentIncident(task()))
 $('#eventList').innerHTML=logResult(task())
}
let chatView=0
function openLuoChat(t=null){
 if(state.mode!=='live'||document.documentElement.dataset.luoChat!=='on')return
 const thread=t?.id||'luo',attempt=t?.attempt||0,title=t?'当前任务 · '+t.title:'与洛对话',serial=++chatView
 dialog(title,'<div class="luo-thread" aria-live="polite" aria-label="对话记录"></div>'+
  '<form class="luo-form"><label class="sr" for="luo-input">对洛说</label><textarea id="luo-input" maxlength="2400" placeholder="'+(t?'围绕当前任务写下你想说的话':'写下你想对洛说的话')+'" required></textarea><div class="dialog-actions">'+
  '<span class="luo-state" role="status">读取中</span><button type="button" data-luo-refresh class="plain">刷新</button><button type="submit" class="primary">发送</button></div></form>','luo-chat')
 const form=popup.querySelector('.luo-form'),list=popup.querySelector('.luo-thread'),status=form.querySelector('.luo-state'),field=form.querySelector('textarea')
 let key=null,sentText=null,sending=false,loading=false,pollTimer=0
 const active=()=>serial===chatView&&form.isConnected&&popup.open
 const stopChatPoll=()=>{if(pollTimer){clearTimeout(pollTimer);pollTimer=0}}
 const format=(name,msg,role='luo')=>'<div class="luo-message '+role+'"><b>'+name+'</b><p>'+esc(msg)+'</p></div>'
 const wakeLabel=w=>{
  if(!w)return '待洛领取或回复'
  if(w.status==='delivered')return '已发出唤醒 · 待洛领取或回复'
  if(w.status==='queued')return '已保存 · 唤醒待补发（暂未唤醒）'
  if(w.status==='inactive'||w.status==='disabled')return '已保存 · 自动唤醒已停用（未唤醒）'
  if(w.status==='failed')return '已保存 · 唤醒未送达（待手工领取）'
  return '待洛领取或回复'
 }
 const sendReceipt=w=>{
  if(!w)return ''
  if(w.status==='delivered')return '已保存并通知原洛'
  if(w.status==='queued')return '已保存 · 唤醒待补发'
  if(w.status==='inactive'||w.status==='disabled')return '已保存 · 自动唤醒已停用（未唤醒）'
  if(w.status==='failed')return '已保存 · 唤醒未送达'
  return ''
 }
 async function request(op,args){
  const r=await fetch('/api/v1/luo-chat',{method:'POST',credentials:'same-origin',mode:'same-origin',cache:'no-store',redirect:'manual',headers:{'content-type':'application/json'},body:JSON.stringify({op,args:{thread,attempt,...args}}),signal:AbortSignal.timeout(10000)})
  if(r.status===401||r.status===403||r.type==='opaqueredirect'||r.redirected){
   if(active()){list.replaceChildren();field.value='';field.disabled=true;status.textContent='请重新登录'}
   throw Error('IDENTITY')
  }
  if(!r.ok)throw Error('UNCONFIRMED')
  return r.json()
 }
 async function refreshChat(receiptNote='',silent=false){
  if(loading||!active())return
  stopChatPoll()
  loading=true
  try{
   const q=await request('read',{})
   if(!active())return
   if(q.thread!==thread||q.attempt!==attempt||!Array.isArray(q.items))throw Error('RECEIPT')
   const html=q.items.map(x=>format('我',x.body,'mine')+(x.luo?format('洛',x.luo,'luo'):'<div class="quiet luo-wait">'+esc(wakeLabel(x.wake))+'</div>')+(x.child?format('子代理原话 · 洛转发',x.child,'child'):'')).join('')||'<p class="quiet">还没有消息。</p>'
   if(list.innerHTML!==html){
    list.innerHTML=html
    list.scrollTop=list.scrollHeight
   }
   field.disabled=!!q.readOnly
   const hasPending=q.items.some(x=>!x.luo)
   if(q.readOnly)status.textContent='此任务已结束'
   else if(receiptNote)status.textContent=receiptNote
   else if(!silent)status.textContent=''
   if(!q.readOnly&&hasPending&&!document.hidden){
    pollTimer=setTimeout(()=>refreshChat('',true),3000)
   }
  }catch(e){if(active()&&e.message!=='IDENTITY'&&!silent)status.textContent='未能确认，请刷新'}
  finally{loading=false}
 }
 popup.addEventListener('close',stopChatPoll,{once:true})
 form.querySelector('[data-luo-refresh]').onclick=()=>refreshChat('')
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(!active()||sending||!field.value.trim())return
  const body=field.value
  if(body!==sentText||!key){key=crypto.randomUUID();sentText=body}
  sending=true;status.textContent='保存中'
  try{
   const r=await request('send',{key,body})
   if(!active())return
   if(r.item?.thread!==thread||r.item?.attempt!==attempt||r.item?.body!==body)throw Error('RECEIPT')
   if(field.value===body)field.value=''
   key=sentText=null
   await refreshChat(sendReceipt(r.wake))
  }catch(e){if(active()&&e.message!=='IDENTITY')status.textContent='发送未确认，草稿已保留'}
  finally{sending=false}
 })
 refreshChat()
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button[data-action]')
 if(!b||b.disabled)return
 const a=b.dataset.action,v=b.dataset.value
 if(!popup.open&&['owner','proof','ticket','traceOpen','alerts','portfolio','map','settings','about','data','drawer','changes','step','jump'].includes(a)&&document.activeElement!==b)b.focus({preventScroll:true})
 switch(a){
 case 'unfold':{
  const id=state.selected,isOpen=state.unfolded.has(id)
  if(isOpen)state.unfolded.delete(id);else state.unfolded.add(id)
  const box=$('.brief');box.dataset.unfolded=String(!isOpen);b.setAttribute('aria-expanded',String(!isOpen))
  b.innerHTML=icon('ChevronDown')+(isOpen?'展开全文':'收起全文')
  if(isOpen){fitBrief();if(box.getBoundingClientRect().top<0)box.scrollIntoView({block:'start'})}
  else Motion.animate($('.hero-content'),[{opacity:.82},{opacity:1}],180)
  break
 }
 case 'returnTop':
  Deck.cancel();stopReplay();$('#focus').focus({preventScroll:true})
  window.scrollTo({top:0,behavior:Glass.reduced()?'instant':'smooth'});break
 case 'turn':Deck.go(Number(v));break
 case 'sort':state.sort=state.sort==='priority'?'default':'priority';rowsOnly();break
 case 'cycleBackdrop':{
  if(typeof Ambient!=='undefined'){
   const list=Ambient.STYLES,idx=list.findIndex(([k])=>k===Ambient.getStyle())
   const [nextKey,nextLabel]=list[(idx+1)%list.length]
   Ambient.setStyle(nextKey)
   const lbl=$('.desk-art-cycle i');if(lbl)lbl.textContent=asciiBadgeText()
   if(typeof Studio!=='undefined'&&Studio.isOpen())Studio.syncLiveReadout()
   toast('ASCII 画境：'+nextLabel)
  }
  break
 }
 case 'rerollAscii':{
  if(typeof Ambient!=='undefined'){
   const eff=Ambient.reroll()
   const lbl=$('.desk-art-cycle i');if(lbl)lbl.textContent=asciiBadgeText()
   if(typeof Studio!=='undefined'&&Studio.isOpen())Studio.syncLiveReadout()
   Glass.pulse(b,.28)
   toast('已为各任务重摇随机 ASCII · 当前：'+styleLabel(eff.style)+' · '+subjectLabel(eff.subject))
  }
  break
 }
 case 'studio':if(typeof Studio!=='undefined')Studio.toggle();break
 case 'studioClose':if(typeof Studio!=='undefined')Studio.close();break
 case 'openStudioFromSettings':dismiss(false);if(typeof Studio!=='undefined')Studio.open();break
 case 'studioTheme':theme(v);if(typeof Studio!=='undefined')Studio.syncLiveReadout();break
 case 'studioClarity':if(typeof Ambient!=='undefined'){Ambient.setConfig({glassClarity:v});Studio.syncLiveReadout()}break
 case 'studioPhysics':if(typeof Ambient!=='undefined'){Ambient.setConfig({glassPhysics:v});Studio.syncLiveReadout();Glass.nod(b,.24)}break
 case 'studioBgMode':
  if(typeof Ambient!=='undefined'){
   if(v==='image'&&!Ambient.getConfig().hasCustomImage){$('#bgFile')?.click()}
   else{Ambient.setConfig({bgMode:v});Studio.syncLiveReadout()}
  }
  break
 case 'studioBgPreset':if(typeof Ambient!=='undefined'){Ambient.setConfig({bgMode:'art',bgPreset:v});Studio.syncLiveReadout()}break
 case 'studioSolidSwatch':
  if(typeof Ambient!=='undefined'){
   const darkWant=Ambient.hexLuma(v)<.42
   if(darkWant!==isDarkPalette(state.theme))theme(darkWant?'night':'paper')
   Ambient.setConfig({bgMode:'solid',bgSolid:v});Studio.syncLiveReadout()
  }
  break
 case 'studioSolidGlow':if(typeof Ambient!=='undefined'){Ambient.setConfig({bgSolidGlow:!Ambient.getConfig().bgSolidGlow});Studio.syncLiveReadout()}break
 case 'studioGradPreset':
  if(typeof Ambient!=='undefined'){
   const p=Ambient.GRADIENT_PRESETS[Number(v)]
   if(p){
    const darkWant=(Ambient.hexLuma(p[0])+Ambient.hexLuma(p[1]))*.5<.42
    if(darkWant!==isDarkPalette(state.theme))theme(darkWant?'night':'paper')
    Ambient.setConfig({bgMode:'gradient',bgColorA:p[0],bgColorB:p[1],bgAngle:p[2]})
    const angEl=$('#stBgAngle'),angVal=$('#stBgAngleVal')
    if(angEl)angEl.value=String(p[2]);if(angVal)angVal.textContent=p[2]+'°'
    Studio.syncLiveReadout()
   }
  }
  break
 case 'studioBgFit':if(typeof Ambient!=='undefined'){Ambient.setConfig({bgFit:v});Studio.syncLiveReadout()}break
 case 'studioPickImg':$('#bgFile')?.click();break
 case 'studioClearImg':
  if(typeof Ambient!=='undefined'){Ambient.clearImage();Studio.close();Studio.open();toast('已清除自定义背景图片')}
  break
 case 'studioAsciiToggle':if(typeof Ambient!=='undefined'){Ambient.setConfig({asciiEnabled:!Ambient.getConfig().asciiEnabled});Studio.syncLiveReadout()}break
 case 'studioReactiveToggle':if(typeof Ambient!=='undefined'){Ambient.setConfig({reactive:!Ambient.getConfig().reactive});Studio.syncLiveReadout()}break
 case 'studioStyle':if(typeof Ambient!=='undefined'){Ambient.setConfig({asciiEnabled:true,style:v});Studio.syncLiveReadout()}break
 case 'studioSubject':if(typeof Ambient!=='undefined'){Ambient.setConfig({asciiEnabled:true,subject:v});Studio.syncLiveReadout()}break
 case 'studioPhotoAscii':
  if(typeof Ambient!=='undefined'){
   const c=Ambient.getConfig()
   const patch={asciiEnabled:true,subject:'photo',intensity:Math.max(1.25,c.intensity)}
   if(c.bgMode==='mineral')patch.bgMode='art'
   Ambient.setConfig(patch)
   const intEl=$('#stIntensity'),intVal=$('#stIntensityVal')
   if(intEl)intEl.value=String(patch.intensity)
   if(intVal)intVal.textContent=Math.round(patch.intensity*100)+'%'
   Studio.syncLiveReadout()
   toast('已开启「依背景图实时字符化」增强模式')
  }
  break
 case 'studioDensity':if(typeof Ambient!=='undefined'){Ambient.setConfig({density:v});Studio.syncLiveReadout()}break
 case 'studioSpeed':if(typeof Ambient!=='undefined'){Ambient.setConfig({speed:Number(v)});Studio.syncLiveReadout()}break
 case 'studioReset':
  if(typeof Ambient!=='undefined'){
   Ambient.resetStudio();theme('paper');Glass.applyPhysics('authentic')
   if(typeof Studio!=='undefined'&&Studio.isOpen()){Studio.close();Studio.open()}
   toast('已还原默认光境、壁纸与 ASCII 设置')
  }
  break
 case 'backdrop':{
  if(typeof Ambient!=='undefined'){
   Ambient.setStyle(v)
   $$('.backdrop-btn').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.value===v)))
   const lbl=$('.desk-art-cycle i');if(lbl)lbl.textContent=asciiBadgeText()
   if(typeof Studio!=='undefined'&&Studio.isOpen())Studio.syncLiveReadout()
   toast('ASCII 画境：'+styleLabel(v))
  }
  break
 }
 case 'collabLatest':Collab.latest();break
 case 'collabRetry':Collab.syncLive(true);break
 case 'policySave':if(task())Collab.savePolicy(task().id);break
 case 'collabPrompt':Collab.setPrompt(v);break
 case 'collabKind':Collab.setKind(v);break
 case 'collabSend':if(task())Collab.send(task().id);break
 case 'policyToggle':Collab.togglePolicy();break
 case 'policyStale':Collab.toggleStale();break
 case 'policyInterval':Collab.setIntervalMin(v);break
 case 'nativeCadence':Collab.changeDaily(v);break
 case 'policyPingNow':Collab.pingNow();break
 case 'owner':{const current=task();if(current)dialog('执行信息',actorPanel(current),'owner');break}
 case 'map':openMap();break
 case 'scope':openMap(v,true);break
 case 'slot':jumpSlot(Number(v));break
 case 'allSlots':jumpSlot(null);$('#sweepTime').focus({preventScroll:true});break
 case 'mapMore':{const m=observationWindow,k=m.page;m.page+=24;mapEntries();document.querySelectorAll('.ribbon-row')[k]?.focus({preventScroll:true});break}
 case 'mapEvent':mapEvent(v);break
 case 'jump':jump();break
 case 'jumpTo':dismiss(false);if(['overview','history','evidence','collab'].includes(v))view(v,true);else if(v==='data')dataDialog();else if(v==='portfolio')showPortfolio();else if(v==='homeChat'||v==='luoChat')openLuoChat(null);else settingsDialog();break
 case 'ticket':case 'traceOpen':showTicket(v);break
 case 'proof':showProof(v);break
 case 'locate':locate(v);break
 case 'changes':showChanges();break
 case 'markAll':state.newIds.clear();dismiss();render({same:true,actions:false});break
 case 'playhead':replay();break
 case 'latest':stopReplay();$('#reel').value=$('#reel').max;updateTrace();$('#reel').focus({preventScroll:true});break
 case 'facets':state.logs.open=!state.logs.open;b.setAttribute('aria-expanded',String(state.logs.open));$('#facets').hidden=!state.logs.open;if(state.logs.open)Motion.enter($('#facets'));break
 case 'close':dismiss();break
 case 'data':dataDialog();break
 case 'about':about();break
 case 'settings':settingsDialog();break
 case 'drawer':showDrawer();break
 case 'alerts':showAlerts();break
 case 'portfolio':showPortfolio(v||'all');break
 case 'incident':state.logs=blankLogs();state.logs.kind='problems';view('history',true);$('.views')?.scrollIntoView({block:'start'});break
 case 'step':showStep(v);break
 case 'material':theme(v);settingsDialog();popup.querySelector('.material[aria-pressed=true]')?.focus();break
 case 'theme':theme(isDarkPalette(state.theme)?'paper':'night');settingsDialog();$('[data-action=theme]')?.focus();break
 case 'motion':Deck.cancel();motion(!state.lowMotion);settingsDialog();$('[data-action=motion]')?.focus();break
 case 'sample':sample();break
 case 'file':$('#file').click();break
 case 'live':if(VARIANT!=='offline')startLive();break
 case 'export':download();break
 case 'refresh':refresh(true);break
 case 'pause':pause();break
 case 'pending':stopReplay();pending();break
 case 'task':choose(v);break
 case 'filter':{const lens=$('.filter[aria-pressed=true]')?.getBoundingClientRect();state.filter=v;rowsOnly();Motion.lens(lens,'.filter[aria-pressed=true]');Motion.enter($('#tasks'));break}
 case 'clearSearch':state.search='';state.filter='all';if($('#taskSearch'))$('#taskSearch').value='';rowsOnly();$('#taskSearch')?.focus();break
 case 'reading':{
  const width=$('.meter .bar-primary')?.getBoundingClientRect().width
  state.reading=state.reading==='made'?'saved':'made';hero(task());$('.gauge')?.focus({preventScroll:true})
  const line=$('.meter .bar-primary')
  if(width!=null&&line)Motion.animate(line,[{width:width+'px'},{width:line.style.width}],250)
  Motion.animate($('.digit'),[{opacity:.65},{opacity:1}],175)
  $('#spoken').textContent=$('.gauge')?.innerText||'';break
 }
 case 'luoChat':case 'homeChat':openLuoChat(null);break
 case 'taskChat':if(task()?.id===v)view('collab',true);break
 case 'view':view(v,true);break
 case 'forStep':case 'forActor':dismiss(false);state.logs=blankLogs();state.logs.open=true;state.logs[a==='forStep'?'step':'actor']=v;view('history',true);$('.views')?.scrollIntoView({block:'start'});break
 case 'more':{const old=state.logs.limit;state.logs.limit+=30;refreshLog();const i=$$('#eventList li')[old];if(i){i.tabIndex=-1;i.focus({preventScroll:true})}break}
 case 'clearEvents':state.logs=blankLogs();detail(task());paintGlass();$('#logSearch')?.focus({preventScroll:true});break
 }
})
popup.addEventListener('cancel',e=>{e.preventDefault();dismiss()})
popup.addEventListener('click',e=>{const r=popup.getBoundingClientRect();if(e.target===popup&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))dismiss()})
function search(e){
 if(e.isComposing||composing)return
 if(e.target.id==='jumpSearch')renderJump()
 if(e.target.id==='sweepTime'){jumpSlot(Number(e.target.value));return}
 if(e.target.id==='reel'){stopReplay();updateTrace()}
 if(e.target.id==='taskSearch'){state.search=e.target.value;rowsOnly()}
 if(e.target.id==='logSearch'){state.logs.q=e.target.value;state.logs.limit=30;refreshLog()}
}
document.addEventListener('compositionstart',()=>{composing=true})
document.addEventListener('compositionend',e=>{composing=false;search(e)})
document.addEventListener('input',search)
document.addEventListener('change',e=>{
 if(e.target.id==='personalFilter'){state.filter=e.target.value||'active';rowsOnly();return}
 if(e.target.id==='file'){importFile(e.target.files?.[0]);return}
 const key={logKind:'kind',logSource:'source',logActor:'actor',logStep:'step',logTry:'try'}[e.target.id]
 if(key){state.logs[key]=e.target.value;state.logs.limit=30;refreshLog();const b=$('.facets');if(b)b.innerHTML=icon('ListFilter')+facetLabel()}
})
document.addEventListener('keydown',e=>{
 if(e.isComposing||composing||Triage.engaged())return
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!e.altKey&&!popup.open){e.preventDefault();jump();return}
 if(e.target.id==='sweepTime'&&e.key==='Escape'&&observationWindow.cursor!==null){e.preventDefault();jumpSlot(null);return}
 if(e.target.matches('.view,.filter')&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey&&['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
  const options=Array.from(e.target.parentElement.querySelectorAll('.view,.filter')).filter(b=>!b.disabled)
  const index=options.indexOf(e.target)
  const next=e.key==='Home'?0:e.key==='End'?options.length-1:(index+(e.key==='ArrowLeft'?-1:1)+options.length)%options.length
  e.preventDefault()
  if(index!==next){options[next]?.focus({preventScroll:true});options[next]?.click()}
  return
 }
 if(e.target.matches('.task-card')&&['ArrowDown','ArrowUp','Home','End'].includes(e.key)&&!e.ctrlKey&&!e.metaKey){
  const list=$$('.task-card'),i=list.indexOf(e.target)
  const next=e.key==='Home'?0:e.key==='End'?list.length-1:Math.min(list.length-1,Math.max(0,i+(e.key==='ArrowDown'?1:-1)))
  e.preventDefault();list[next]?.focus({preventScroll:true});list[next]?.scrollIntoView({block:'nearest'});return
 }
 if(state.modal==='jump'){
  const rows=$$('.jump-row'),i=rows.indexOf(document.activeElement)
  if(e.key==='Enter'&&i===-1&&e.target.id==='jumpSearch'){e.preventDefault();rows[0]?.click()}
  if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();(rows[i+(e.key==='ArrowDown'?1:-1)]||$('#jumpSearch')).focus()}
 }
 if(state.modal==='ticket'&&['ArrowLeft','ArrowRight'].includes(e.key)){
  const k=e.key==='ArrowLeft'?0:1;e.preventDefault();$$('.ticket-actions button')[k]?.click()
 }
 if(e.key==='Escape'&&replayTimer)stopReplay()
 if(e.target.id==='reel'&&e.key==='Enter'){e.preventDefault();showTicket($('#eventPeek')?.dataset.value);return}
 if(e.isComposing||composing||e.ctrlKey||e.metaKey||e.altKey||popup.open||['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)||e.target.closest('#slideCheck,.msg-stream,.composer,.policy-sheet,.quick-prompts'))return
 if((e.key==='ArrowLeft'||e.key==='ArrowRight')&&!e.shiftKey&&task()&&!window.getSelection()?.toString()){
  e.preventDefault();Deck.go(e.key==='ArrowLeft'?-1:1);return
 }
 if(e.key==='/'){e.preventDefault();if(expanded.matches&&$('#taskSearch'))$('#taskSearch').focus();else showDrawer(true)}
 if(e.key==='g'||e.key==='G'){e.preventDefault();if(typeof Studio!=='undefined')Studio.toggle()}
 if(e.key==='?'){e.preventDefault();settingsDialog()}
 const pane={'1':'overview','2':'evidence','3':'collab','4':'collab'}[e.key]
 if(pane){e.preventDefault();view(pane,true)}
})
expanded.addEventListener?.('change',()=>{if(state.modal==='drawer')dismiss(false);if(task()){$('#rail').innerHTML=expanded.matches?sidebar():'';selection();paintGlass()}})
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){pausePoll();Glass.stopAll();stopReplay()}
 else if(state.mode==='live'&&!state.pause&&!['auth','denied'].includes(state.link))refresh(false)
})
window.addEventListener('pagehide',()=>{pausePoll();if(state.mode==='live'){resetAll();state.link='loading';render()}})
window.addEventListener('pageshow',e=>{if(e.persisted&&state.mode==='live')startLive()})
window.addEventListener('online',()=>{if(state.mode==='live'&&!state.pause&&!['auth','denied'].includes(state.link))refresh(false)})
window.addEventListener('offline',()=>{if(state.mode==='live'){pausePoll();state.link='offline';syncLine();if(typeof Collab!=='undefined')Collab.refreshPanel();planPoll()}})
let prevFlags=''
setInterval(()=>{
 if(state.mode==='sample'||document.hidden||!state.data)return
 $$('[data-age]').forEach(e=>{const t=age(e.dataset.age);if(e.textContent!==t)e.textContent=t})
 const flags=all().map(t=>phaseFor(t)).join('|')+';'+all().flatMap(t=>t.resources.map(r=>now()-Date.parse(r.at)>t.staleAfter*1000?'1':'0')).join('')
 if(flags!==prevFlags){prevFlags=flags
  if(!buffered()){state.staleNotice=false;render({same:true,actions:false})}
  else if(task()&&facts(task()).stale){state.staleNotice=true;syncLine()}
 }
},10000)

/* Personal marks are owner-scoped, separate from the immutable runtime stream. */
const Triage=(()=>{
 const url='/api/v1/task-triage',modal=$('#markDialog')
 let items=new Map(),ready=false,stale=false,editor=null
 let epoch=0,reader,readFlight,writer,wake,repaint,notice,noticeTimer,channel,scope
 const day=86400000
 const beijing=ms=>new Date(ms+8*3600000).toISOString().slice(0,16)
 const fromLocal=input=>Date.parse(input+':00+08:00')
 const tomorrow=()=>fromLocal(beijing(Date.now()+day).slice(0,10)+'T09:00')
 const current=(t,at=Date.now())=>{
  const mark=items.get(t.id)
  const same=mark?.taskAttempt===t.attempt&&scope===state.data?.stream
  if(!same||mark.state==='snoozed'&&Date.parse(mark.until)<=at)
   return {taskId:t.id,taskAttempt:t.attempt,state:'none',until:null,revision:same?mark.revision:0}
  return mark
 }
 const matches=(t,f)=>ready&&current(t).state===({inbox:'none',later:'snoozed',handled:'handled'})[f]
 const live=()=>state.mode==='live'&&state.data&&state.link==='ok'&&!state.pause&&!state.pending
 const choice=(op,content,label,attrs='')=>'<button type="button" class="mark-act" data-mark="'+op+'" aria-label="'+esc(label)+'" title="'+esc(label)+'" '+attrs+'>'+content+'</button>'
 function filter(){
  return '<label class="personal-filter">'+icon('ListTodo',15)+'<select id="personalFilter" aria-label="按个人标记查看，不影响任务运行">'+
   [['','我的标记'],['inbox','待处理'],['later','稍后处理'],['handled','已处理']].map(([k,v])=>option(k,personalView()?state.filter:'',v)).join('')+'</select>'+icon('ChevronDown',13)+'</label>'
 }
 function syncFilter(){
  const el=$('#personalFilter')
  if(el)el.value=personalView()?state.filter:''
 }
 function controls(t){
  const m=current(t),done=m.state==='handled',later=m.state==='snoozed'
  const desc=done?'已处理':later?'稍后 · '+clock(m.until).slice(0,5):''
  const title=later?'稍后处理，'+short(m.until)+'（北京时间）':desc
  return '<div class="mark-kit" data-task="'+esc(t.id)+'" data-attempt="'+t.attempt+'" data-version="'+m.revision+'" data-flag="'+m.state+'" role="group" aria-label="'+esc(t.title+' · 个人标记')+'">'+
   '<span class="mark-tag" title="'+esc(title)+'">'+(desc?icon(done?'Check':'Clock3',13)+esc(desc):'')+'</span>'+
   '<div class="mark-actions">'+
   choice('later',icon('Clock3',17),later?'修改稍后时间：'+title:'稍后处理','aria-haspopup="dialog"')+
   choice(done?'none':'done',icon(done?'RotateCcw':'Check',17)+(done?'撤销':'搞定'),done?'撤销已处理':'搞定，仅标记我已处理')+'</div>'+
   choice('menu',icon(done?'Check':later?'Clock3':'Ellipsis',19),'处理任务：'+t.title+(title?'，'+title:''),'aria-haspopup="dialog"')+'</div>'
 }
 function dismissNotice(){clearTimeout(noticeTimer);notice?.remove();notice=null}
 function hint(message,back){
  dismissNotice()
  const n=document.createElement('div')
  n.className='mark-notice';n.setAttribute('role','status')
  n.innerHTML='<span>'+esc(message)+'</span>'+(back?choice('undo','撤销','撤销本次个人标记'):'')
  if(back)n.querySelector('button').onclick=()=>{dismissNotice();save(back)}
  ;(popup.open?popup:document.body).append(n)
  notice=n
  noticeTimer=setTimeout(()=>{if(!n.contains(document.activeElement))dismissNotice()},6500)
  n.addEventListener('focusout',()=>{if(notice===n)dismissNotice()})
 }
 function hide(){editor=null;if(modal.open)modal.close();modal.replaceChildren()}
 function clear(){
  epoch++;reader?.abort();writer?.abort();reader=writer=null;ready=stale=false;items.clear();scope=null
  clearTimeout(wake);clearTimeout(repaint);dismissNotice();hide()
  channel?.close();channel=null
 }
 function schedule(){
  clearTimeout(wake)
  const now=Date.now()
  let next=Infinity
  for(const m of items.values())if(m.state==='snoozed'&&Date.parse(m.until)>now)next=Math.min(next,Date.parse(m.until))
  if(Number.isFinite(next))wake=setTimeout(()=>{paint();schedule()},Math.min(2147483647,next-now+12))
 }
 function paint(){
  clearTimeout(repaint)
  if(state.mode!=='live'||!state.data)return
  if(Deck.busy()){repaint=setTimeout(paint,140);return}
  const focused=document.activeElement,owner=focused?.closest('.mark-kit')
  const zone=owner?.closest('#tasks,#hero,.ledger'),op=focused?.dataset?.mark
  if(personalView()||['active','done','watch'].includes(state.filter)){
   const visible=typeof visibleTasks==='function'?visibleTasks():null
   const linked=typeof routeHint==='function'?routeHint('task'):''
   const cur=typeof task==='function'?task():null
   if(visible&&(!cur&&visible.length||cur&&['active','inbox','watch'].includes(state.filter)&&!visible.includes(cur)&&cur.id!==linked)){
    state.selected=typeof initialTask==='function'?initialTask():(visible[0]?.id||'')
    render();return
   }
   if(!cur){render();return}
   const list=$('#tasks'),y=list?.scrollTop||0
   if(list){list.innerHTML=taskRows();list.scrollTop=y}
   selection();paintGlass()
  }
  if(typeof renderPulseStrip==='function')renderPulseStrip()
  const aria={active:['进行',all().filter(listedAsActive).length],done:['完成',all().filter(listedAsDone).length]}
  if(typeof alertTasks==='function')aria.watch=['关注',alertTasks().length]
  for(const b of $$('.filter')){
   const a=aria[b.dataset.value]
   if(a)b.setAttribute('aria-label',a[0]+'，'+a[1]+' 项')
  }
  const tasks=new Map(all().map(t=>[t.id,t]))
  for(const group of $$('.mark-kit')){
   const t=tasks.get(group.dataset.task)
   if(!t||Number(group.dataset.attempt)!==t.attempt)continue
   const m=current(t)
   if(group.dataset.flag!==m.state||Number(group.dataset.version)!==m.revision)group.outerHTML=controls(t)
  }
  if(owner&&zone&&!owner.isConnected){
   const card=[...zone.querySelectorAll('.mark-kit')].find(x=>x.dataset.task===owner.dataset.task)
   const next=card?.querySelector('[data-mark="'+op+'"]')||card?.querySelector('[data-mark=done],[data-mark=none]')||$('#personalFilter')
   next?.focus({preventScroll:true})
  }
 }
 function validate(x){
  if(!x||typeof x.taskId!=='string'||!Number.isSafeInteger(x.taskAttempt)||x.taskAttempt<1||
   !Number.isSafeInteger(x.revision)||x.revision<1||!['none','snoozed','handled'].includes(x.state)||
   (x.state==='snoozed'?typeof x.until!=='string'||!Number.isFinite(Date.parse(x.until))||new Date(x.until).toISOString()!==x.until:x.until!==null))throw Error('BAD_MARK')
  return {taskId:x.taskId,taskAttempt:x.taskAttempt,state:x.state,until:x.until,revision:x.revision}
 }
 async function request(config,ctrl,version){
  const timeout=setTimeout(()=>ctrl.abort(),8500)
  try{
   const r=await fetch(url,{credentials:'same-origin',mode:'same-origin',cache:'no-store',redirect:'manual',...config,signal:ctrl.signal})
   if(version!==epoch||ctrl.signal.aborted)throw Error('STALE')
   const type=r.headers.get('content-type')||''
   if(r.status===401||r.status===403||r.redirected||r.type==='opaqueredirect'||[301,302,303,307,308].includes(r.status)||r.ok&&/^text\/html/i.test(type)){
    resetAll();state.link=r.status===403?'denied':'auth';render();throw Error('IDENTITY')
   }
   if(r.status===409)throw Error('CONFLICT')
   if(!r.ok||!/^application\/json(?:;|$)/i.test(type))throw Error('READ')
   return JSON.parse(await limitedBody(r,65536))
  }finally{clearTimeout(timeout)}
 }
 function sync(){
  if(!live()||writer||document.hidden||!all().length)return
  if(scope&&scope!==state.data.stream)clear()
  if(reader)return readFlight
  // No task IDs or contents are sent across browser tabs.
  if(!channel&&typeof BroadcastChannel!=='undefined'){
   try{
    channel=new BroadcastChannel('kedu-private-triage')
    channel.onmessage=e=>{if(e.data==='changed')sync()}
   }catch{} // The normal refresh loop also reconciles tabs and devices.
  }
  return readFlight=loadMarks()
 }
 async function loadMarks(){
  const ctrl=reader=new AbortController(),version=epoch,base=state.data
  try{
   const response=await request({headers:{'X-Kedu-Triage':'1',accept:'application/json'}},ctrl,version)
   if(version!==epoch||ctrl!==reader||!live()||base!==state.data)return
   if(response.stream!==base.stream||!Array.isArray(response.items)||response.items.length>100)throw Error('BAD_STREAM')
   const next=new Map(),tasks=new Map(all().map(t=>[t.id,t]))
   for(const raw of response.items){
    const m=validate(raw),t=tasks.get(m.taskId)
    if(!t||m.taskAttempt!==t.attempt||next.has(m.taskId))throw Error('ATTEMPT')
    next.set(m.taskId,m)
   }
   for(const t of all())if(current(t).revision>(next.get(t.id)?.revision??0))throw Error('ROLLBACK')
   const changed=!ready||stale||items.size!==next.size||[...next].some(([id,x])=>{
    const y=items.get(id);return !y||y.revision!==x.revision||y.state!==x.state||y.taskAttempt!==x.taskAttempt||y.until!==x.until
   })
   scope=base.stream;items=next;ready=true;stale=false
   if(changed){paint();schedule()}
  }catch(e){
   if(version===epoch&&reader===ctrl){
    stale=true
    if(e.message==='ATTEMPT'||e.message==='BAD_STREAM')$('#spoken').textContent='任务有新版本，请刷新后再标记。'
    if(personalView())paint()
   }
  }finally{if(reader===ctrl){reader=null;if(base!==state.data)sync()}}
 }
 async function begin(button){
  const group=button.closest('.mark-kit')
  if(!group||writer)return
  const t=all().find(x=>x.id===group.dataset.task)
  if(!t||!live()||t.attempt!==Number(group.dataset.attempt)){
   hint(state.link==='offline'?'当前离线，标记未保存。请联网后重试。':state.pause?'先恢复页面刷新，再标记。':state.pending?'先合并新记录，再标记。':'标记未保存。请先刷新任务再试。');return
  }
  if(!ready||stale){
   const start=epoch
   await sync()
   if(start!==epoch||writer||editor)return
   if(!ready||stale||!live()){hint('暂时无法核对，标记未保存。请刷新重试。');return}
   if(!button.isConnected){hint('标记已变化，请重新选择。');return}
  }
  const m=current(t)
  if(m.revision!==Number(group.dataset.version)||m.state!==group.dataset.flag){paint();hint('标记已变化，请重新选择。');return}
  const base={id:t.id,attempt:t.attempt,stream:state.data.stream,rev:m.revision}
  const op=button.dataset.mark
  if(op==='done'||op==='none'){save({...base,state:op==='done'?'handled':'none',until:null});return}
  editor=base
  const custom=beijing(tomorrow())
  modal.innerHTML='<div class="dialog-head"><h2 id="markTitle">'+(op==='menu'?'处理任务':'稍后处理')+'</h2>'+choice('close',icon('X',18),'关闭个人标记')+'</div>'+
   '<div class="mark-options"><strong>'+esc(t.title)+'</strong><p id="markNote">个人标记随账号同步，不影响任务运行、验收和计费。</p>'+
   (op==='menu'&&m.state!=='handled'?choice('done',icon('Check',18)+'搞定','搞定'):'')+
   (m.state!=='none'?choice('none',icon('RotateCcw',18)+(m.state==='handled'?'撤销已处理':'取消稍后 · '+short(m.until)),'恢复待处理'):'')+
   '<h3>稍后处理 · 北京时间</h3>'+choice('hour',icon('Clock3',17)+'1 小时后','1 小时后')+
   choice('tomorrow',icon('CalendarClock',17)+'明天上午 9 点','明天上午 9 点')+
   '<label for="markWhen">自选时间</label><div class="mark-custom"><input type="datetime-local" id="markWhen" required min="'+beijing(Date.now()+60000)+'" max="'+beijing(Date.now()+366*day)+'" value="'+custom+'">'+choice('custom','确定','确定稍后时间')+'</div><p role="status" id="markError"></p></div>'
  modal.showModal();modal.scrollTop=0
  if(typeof Motion!=='undefined')Motion.reveal?.(modal,button)
 }
 async function save(a){
  if(writer)return
  const t=all().find(x=>x.id===a.id)
  if(!live()||!t||t.attempt!==a.attempt||state.data.stream!==a.stream||!ready||stale||current(t).revision!==a.rev){
   hide();hint(state.link==='offline'?'当前离线，标记未保存。请联网后重试。':'任务或标记已变化，未保存。请刷新后再选。');sync();return
  }
  const old=current(t),stream=state.data.stream,ctrl=writer=new AbortController(),version=epoch
  reader?.abort();reader=null;hide();dismissNotice()
  const post={taskId:t.id,state:a.state,until:a.until,expectedRevision:a.rev}
  hint('正在保存个人标记…')
  try{
   const result=await request({method:'POST',headers:{'Content-Type':'application/json','X-Kedu-Task-Attempt':String(t.attempt),'X-Kedu-Task-Stream':stream},body:JSON.stringify(post)},ctrl,version)
   if(epoch!==version||ctrl!==writer)return
   const m=validate(result.item)
   if(m.taskId!==t.id||m.taskAttempt!==t.attempt||m.revision!==a.rev+1||m.state!==a.state||m.until!==a.until||
    state.data?.stream!==stream||!all().some(x=>x.id===t.id&&x.attempt===t.attempt))throw Error('CONFLICT')
   items.set(m.taskId,m);paint();schedule()
   if(typeof Motion!=='undefined'&&!Deck.busy()){
    for(const kit of $$('.mark-kit'))if(kit.dataset.task===t.id){
     const glyph=kit.querySelector('.mark-tag svg')||kit.querySelector('.mark-act svg')
     if(glyph)Motion.animate(glyph,[{scale:.6,opacity:.6},{scale:1.18},{scale:1,opacity:1}],270)
    }
   }
   try{channel?.postMessage('changed')}catch{}
   const back={id:t.id,attempt:t.attempt,stream,rev:m.revision,state:old.state,until:old.until}
   hint(a.state==='handled'?'已标记为我已处理，不影响任务运行。':a.state==='snoozed'?'将在 '+short(a.until)+' 回到待处理。':'已恢复待处理。',back)
  }catch(e){
   if(epoch!==version||ctrl!==writer)return
   stale=true
   hint(e.message==='CONFLICT'?'另一处已修改，未覆盖。请核对后再选。':'保存结果未确认，正在重新核对。')
  }finally{
   if(epoch===version&&writer===ctrl){writer=null;if(stale)sync()}
  }
 }
 document.addEventListener('click',e=>{
  const b=e.target.closest('.mark-kit [data-mark]')
  if(b)begin(b)
 })
 modal.addEventListener('cancel',e=>{e.preventDefault();hide()})
 modal.addEventListener('click',e=>{
  const op=e.target.closest('[data-mark]')?.dataset.mark
  if(!editor)return
  if(!op){if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)hide()}return}
  if(op==='close'){hide();return}
  const taskState=op==='done'?'handled':op==='none'?'none':'snoozed'
  const time=op==='hour'?Date.now()+3600000:op==='tomorrow'?tomorrow():fromLocal($('#markWhen').value)
  if(taskState==='snoozed'&&(!Number.isFinite(time)||time<=Date.now()||time>Date.now()+366*day)){
   $('#markError').textContent='请选择未来 366 天内的时间。';$('#markWhen').focus();return
  }
  save({...editor,state:taskState,until:taskState==='snoozed'?new Date(time).toISOString():null})
 })
 return {controls,matches,filter,syncFilter,clear,sync,engaged:()=>modal.open||!!writer,
  emptyText:()=>stale?'暂时无法核对个人标记，请刷新重试。':!ready?'正在读取个人标记…':'没有匹配的个人标记。'}
})()
