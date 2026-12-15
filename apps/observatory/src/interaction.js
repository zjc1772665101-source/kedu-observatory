const blankLogs=()=>({q:'',source:'',actor:'',kind:'',step:'',try:'',limit:30,panel:false})
// A fresh opening shows ongoing work. Route hints never alter saved preferences.
const routeParams=new URLSearchParams(location.hash.slice(1)),queryParams=new URLSearchParams(location.search)
const routeHint=k=>routeParams.get(k)??queryParams.get(k)
const openingFilter=['all','active','watch','done'].includes(routeHint('filter'))?routeHint('filter'):'active'
const state={
 cursor:'',navigated:false,unfolded:new Set(),newIds:new Set(),etag:'',failures:0,sort:'default',staleNotice:false,
 mode:VARIANT==='offline'?'sample':'live',data:null,selected:'',view:'overview',collabOpen:false,collabScope:'task',filter:openingFilter,search:'',logs:blankLogs(),reading:'made',bytes:0,
 link:VARIANT==='offline'?'static':'loading',checkedAt:null,pause:false,pending:null,lowMotion:false,theme:'paper',modal:''
}
const popup=$('#popup')
let lastFocus=null,collabFocus=null,originAction='',notifyTimer,requestIndex=0,aborter=null,timer=null,importId=0,composing=false,pendingGlass=0
const safePrefs={get:k=>{try{return localStorage.getItem('ke-v1-'+k)}catch{return null}},set:(k,v)=>{try{localStorage.setItem('ke-v1-'+k,v)}catch{}}}
function toast(text,primary=false,source=''){
 const sheet=popup.open&&$('#dialogStatus')
 const panel=sheet||$('#notify')
 panel._noticeFrom=source
 if(sheet){panel.hidden=false;panel.textContent=text;return}
 panel.textContent=text;panel.classList.add('on')
 clearTimeout(notifyTimer)
 notifyTimer=setTimeout(()=>{
  panel.classList.remove('on')
  // Opacity alone does not retire a live-region announcement. One timer
  // owns both stages, so a newer message cancels the old fade cleanup.
  notifyTimer=setTimeout(()=>{panel.textContent='';panel._noticeFrom=''},200)
 },primary?4100:2500)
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
 paper:['霁纸柔彩','Sun','#eae5dc'],cedar:['青釉润玉','Layers','#e1e8e4'],mist:['岚雾冰川','Sun','#e5e9ef'],peach:['杏烟素粉','Sun','#ede4e1'],ivory:['皎月霜白','Sun','#efeeec'],
 starry:['素墨星河','Sparkles','#0a0a0b'],night:['苍松黛墨','Moon','#0b0e0d'],slate:['沧溟幽蓝','Moon','#0b0d10'],plum:['紫檀暮霭','Moon','#0e0c0e'],ember:['沉香玄墨','Moon','#0e0d0c']
}
const preferredDarkTheme=()=>{
 const saved=safePrefs.get('darkTheme')
 return saved&&Object.hasOwn(paletteTable,saved)&&isDarkPalette(saved)?saved:'starry'
}
const preferredLightTheme=()=>{
 const saved=safePrefs.get('lightTheme')
 return saved&&Object.hasOwn(paletteTable,saved)&&!isDarkPalette(saved)?saved:'paper'
}
function theme(next,reset=false){
 if(!Object.hasOwn(paletteTable,next))next='paper'
 if(!reset&&state.theme===next&&document.documentElement.dataset.theme===next)return false
 Motion.stop();Glass.retint?.()
 state.theme=next;document.documentElement.dataset.theme=next;safePrefs.set('theme',next)
 if(typeof isDarkPalette==='function')safePrefs.set(isDarkPalette(next)?'darkTheme':'lightTheme',next)
 $('meta[name="theme-color"]').content=paletteTable[next][2]
 if(typeof Ambient!=='undefined'){
  if(reset)Ambient.resetStudio()
  else Ambient.draw()
 }
 if(task()&&(state.view==='overview'||state.view==='history'))paintTrace(task())
 paintGlass()
 return true
}
function motion(off){if(off){Motion.stop();stopReplay()}state.lowMotion=off;safePrefs.set('motion',off?'1':'0');Glass.set(off)}
function dialog(title,html,kind,drawer=false,tools=''){
 Deck.cancel();stopReplay();clearSlip()
 if(state.collabOpen&&!expanded.matches)closeCollab(false)
 if(state.modal==='map')observationWindow.tape=null
 if(!popup.open){lastFocus=document.activeElement;originAction=lastFocus?.dataset?.action||''}
 if(state.modal==='settings'&&(kind==='data'||kind==='about')){
  state.returnSettings={from:kind,top:popup.scrollTop,texture:popup.querySelector('.quick-texture')?.open,guide:popup.querySelector('.shortcut-guide')?.open}
 }else if(kind!=='data'||state.modal!=='data')delete state.returnSettings
 const back=state.returnSettings?ib('settingsBack','返回设置','ChevronRight','prefs-back'):''
 const inward=state.modal==='settings'&&back,outward=kind==='settings'&&(state.modal==='data'||state.modal==='about')
 delete popup.dataset.receipt;state.modal=kind;popup.className=drawer?'drawer':kind==='settings'?'preferences':kind==='jump'?'palette':''
 if(drawer)$('#rail').innerHTML=''
 popup.innerHTML='<div class="dialog-head">'+back+'<h2 id="dialogTitle">'+esc(title)+'</h2>'+tools+ib('close','关闭','X')+'</div><div class="dialog-inner">'+html+'<p role="status" id="dialogStatus" hidden></p></div>'
 if(!popup.open){popup.showModal();if(!drawer)Motion.reveal?.(popup,lastFocus);Motion.animate($('.dialog-inner'),[{opacity:.72,transform:'translateY(6px)'},{opacity:1,transform:'none'}],200)}paintGlass()
 document.body.classList.add('modal');popup.scrollTop=0
 if(inward||outward)Motion.animate($('.dialog-inner'),[{opacity:.7,translate:(inward?12:-12)+'px 0'},{opacity:1,translate:'0 0'}],190)
 popup.querySelector(kind==='jump'?'#jumpSearch':'[data-action=close]')?.focus({preventScroll:true})
}
function dismiss(focus=true){
 if(!popup.open)return
 if(state.modal==='map')observationWindow.tape=null
 clearSlip();popup.close();delete popup.dataset.receipt;delete state.returnSettings;state.modal='';document.body.classList.remove('modal')
 if(typeof Triage!=='undefined')Triage.returned?.(focus)
 popup.innerHTML=''
 if(popup.dataset.refreshShelf){
  delete popup.dataset.refreshShelf
  if(task())selection()
 }
 if(focus){
  const restore=lastFocus?.isConnected?lastFocus:$$('[data-action]').find(n=>n.dataset.action===originAction)
  restore?.focus({preventScroll:true})
 }
 lastFocus=null;paintGlass()
 if(typeof Ambient!=='undefined')Ambient.wake?.()
}
function settingsBack(){
 const route=state.returnSettings
 if(!route)return
 settingsDialog()
 const sheet=popup.querySelector('.quick-texture'),guide=popup.querySelector('.shortcut-guide')
 sheet.open=route.texture;guide.open=route.guide
 syncPreferences()
 popup.scrollTop=route.top
 const control=popup.querySelector('[data-action="'+route.from+'"]')
 control?.focus({preventScroll:true})
 if(control){
  const p=popup.getBoundingClientRect(),c=control.getBoundingClientRect()
  if(c.top<p.top+60||c.bottom>p.bottom)control.scrollIntoView?.({block:'nearest'})
 }
}
function dataDialog(){
 const d=state.data,t=task(),feed=state.mode==='live',daily=t&&sourceCard(t)&&recordSignals(t)
 const {health,hint,tone}=sourceView()
 const pauseButton=feed?button('pause',pauseLabel(),'','source-stop','','aria-label="'+pauseAction()+'" title="'+pauseAction()+'"'):''
 const status='<div class="source-live" role="status"><strong id="sourceHealth">'+esc(health)+'</strong><span id="sourceHint">'+esc(hint)+'</span></div>'
 const header='<div class="source-plaque" data-lens="tile" data-tone="'+tone+'"><span aria-hidden="true">'+icon(feed?'Radio':state.mode==='file'?'FileJson':'Glasses',20)+'</span>'+status+pauseButton+'</div>'
 const stamp=(id,value,none='暂无')=>'<span id="'+id+'"'+(value?' title="'+full(value)+' 北京时间"':'')+'>'+(value?short(value):none)+'</span>'
 const title=t?esc(t.title):'更新时间'
 const clocks=d?'<section class="clock-list"><h3><span title="'+title+'">'+title+'</span><small>北京时间</small></h3>'+
  (daily?keyValue('上次确认进展',stamp('taskProgress',daily.progress))+keyValue('上次检查',stamp('taskCheck',daily.check)):
   t?keyValue('所选任务确认',confirmation(t)):'')+
  (t?keyValue('记录更新',when(t.updatedAt,true)):'')+
  keyValue('数据采集',when(d.observedAt,true))+keyValue(feed?'页面上次读取':'本机加载',stamp('readStamp',state.checkedAt,'未读取'))+'</section>':''
 const meter=d?Math.max(d.tasks.length/100,d.events.length/2500,state.bytes/maxBytes):0
 const pct=Math.ceil(100*meter)
 const ident=d?'<section class="file-ticket" data-lens="tile"><div><b>版本 '+d.revision+'</b><span>'+d.tasks.length+' 任务 · '+d.events.length+' 记录</span></div>'+
  '<div class="capacity" role="meter" aria-label="最高窗口用量" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+pct+'"><i class="'+(meter>=.8?'near':'')+'" style="width:'+Math.max(.5,meter*100)+'%"></i></div>'+
  '<details id="sourceStamp"><summary><span>容量 '+pct+'% · '+numFmt(state.bytes)+' 字节</span><b>SHA-256'+icon('ChevronDown',15)+'</b></summary><p>按任务数、记录数和文件大小中最高的占比计算。以下为当前导出文件的校验码。</p><code id="fileProof">正在计算…</code></details></section>':''
 const switches=(state.mode!=='sample'?button('sample','打开示例','Glasses','secondary'):'')+(VARIANT!=='offline'&&!feed?button('live',VARIANT==='qa'?'返回测试连接':'返回私有数据','LockKeyhole','primary'):'')
 const help='<details class="source-notes"><summary>格式与接入说明'+icon('ChevronDown',16)+'</summary><ol><li>支持刻度 v1 JSON，限 1,200,000 字节。本地导入只在本页读取。</li><li>页面刷新不是任务核查。只显示已接入的记录，核查间隔可在任务的「协作」中调整。</li><li>Activity 报告完成后仍待独立验收。问询保存到私有队列不代表执行者已读，备忘不会下发。</li></ol></details>'
 dialog('数据来源',header+clocks+ident+'<div id="incomingNote" role="status">'+esc(nextEdition())+'</div>'+
  '<div class="dialog-actions">'+(d?button('export',testing()?'导出示例':'导出当前版本','Download','primary'):'')+button('file','导入本地快照','FileJson',d?'secondary':'primary')+switches+'</div>'+help,'data')
 popup.classList.add('source-card')
}
function nextEdition(){
 return state.pending?'已收到版本 '+state.pending.revision+'，当前查看和导出的是版本 '+state.data.revision+'。':''
}
function sourceView(){
 if(state.mode!=='live')return {health:modeText(),tone:'neutral',hint:state.mode==='file'?'仅本页可见，不自动更新':'本地演示，不连接真实任务'}
 const link=state.link,known=state.data?.tasks.length
 const failed=!['ok','loading'].includes(link)&&(link!=='none'||known)
 let hint=modeText()+' · 每 5 秒刷新页面'
 if(failed)hint=(known?'上次记录 · ':'')+(state.pause?'刷新暂停':['auth','denied'].includes(link)?'请核对访问权限':'自动重试')
 else if(state.pause)hint='不影响后台任务'
 else if(link==='none')hint='尚无任务记录'
 return {health:connectionHealth(),hint,tone:failed?'danger':state.pause?'pause':link==='ok'?'active':'neutral'}
}
function pauseAction(){return state.pause?'恢复自动刷新':'暂停自动刷新'}
function pauseLabel(){return icon(state.pause?'Play':'Pause',15)+'<b>'+(state.pause?'恢复':'暂停')+'</b>'}
function syncDataDialog(){
 if(state.modal!=='data'||!popup.open)return
 const get=q=>popup.querySelector(q)
 // If the first successful read arrived while the empty page was open,
 // install the clocks and export once. Follow-up reads never replace them.
 const pane=get('.source-plaque')
 if(!pane)return
 if(state.data&&!get('#readStamp')){
  const focused=document.activeElement?.dataset?.action,help=get('.source-notes')?.open,pos=popup.scrollTop
  dataDialog()
  if(help)get('.source-notes').open=true
  popup.scrollTop=pos
  if(focused)Array.from(popup.querySelectorAll('button')).find(b=>b.dataset.action===focused)?.focus({preventScroll:true})
  return
 }
 const patch=(key,value)=>{
  const el=get(key);if(el&&el.textContent!==value)el.textContent=value
 }
 const {health,hint,tone}=sourceView()
 if(pane.dataset.tone!==tone)pane.dataset.tone=tone
 patch('#sourceHealth',health);patch('#sourceHint',hint);patch('#incomingNote',nextEdition())
 const play=get('[data-action=pause]')
 if(play&&play.getAttribute('aria-label')!==pauseAction()){
  play.setAttribute('aria-label',pauseAction());play.title=pauseAction();play.innerHTML=pauseLabel()
 }
 const stamp=(q,value,none='暂无')=>{
  const el=get(q)
  if(!el||el.dataset.stamp===(value||'-'))return
  el.dataset.stamp=value||'-'
  el.textContent=value?short(value):none
  el.title=value?full(value)+' 北京时间':''
 }
 stamp('#readStamp',state.checkedAt,'未读取')
 const t=task()
 if(t&&sourceCard(t)){
  const {check,progress}=recordSignals(t)
  stamp('#taskCheck',check);stamp('#taskProgress',progress)
 }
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
 const mark='<i class="proof-tick" aria-hidden="true">'+icon('Check',13)+'</i>'
 const materials=Object.entries(paletteTable).map(([k,[name]])=>
  button('material','<span class="choice-proof" aria-hidden="true"><canvas class="preference-print" data-material-proof="'+k+'" width="260" height="120"></canvas>'+mark+'</span><b>'+esc(name)+'</b>','','material '+k,k,'data-lens="tile" data-glass-item aria-pressed="'+(state.theme===k)+'"')).join('')
 const styles=Ambient.STYLES.map(([k,name])=>{
  const print=k==='auto'?icon('Sparkles',17):'<span class="choice-proof" aria-hidden="true"><canvas data-quick-proof="'+k+'" width="186" height="72"></canvas>'+mark+'</span>'
  return button('backdrop',print+'<span>'+esc(styleLabel(k))+'</span>'+(k==='auto'?mark:''),'','backdrop-btn',k,'aria-label="'+esc(name)+'" title="'+esc(name)+'"')
 }).join('')
 const row=(symbol,key,detail='')=>icon(symbol,17)+'<span>'+key+'</span>'+detail
 const action=button('openStudioFromSettings','外观工坊','Sparkles','pref-studio','','data-lens="btn"')
 const iconDown=icon('ChevronDown',16),go=icon('ChevronRight',16)
 dialog('设置','<div class="materials" role="group" aria-label="主题" title="外观只保存在本机">'+materials+'</div>'+
  '<div class="pref-folio"><details class="quick-texture"><summary class="pref-row" aria-label="字符纹理" aria-describedby="selectedTexture">'+row('Hash','字符纹理','<small id="selectedTexture"></small>')+iconDown+'</summary><div class="backdrop-grid">'+styles+'</div></details>'+
  button('motion',row('Glasses','减少动效','<small id="systemMotion" hidden>跟随系统</small>')+'<span class="switch-bead" aria-hidden="true"></span>','','pref-row motion-toggle','','role="switch" aria-label="减少动态效果"')+
  '<details class="shortcut-guide"><summary class="pref-row" aria-label="键盘操作">'+row('Keyboard','键盘操作')+iconDown+'</summary><div class="shortcut-list">'+
  keyValue('上一项、下一项','<kbd>←</kbd> <kbd>→</kbd>')+keyValue('快速查找','<kbd>Ctrl / ⌘</kbd> <kbd>K</kbd>')+keyValue('搜索任务','<kbd>/</kbd>')+keyValue('列表导航','<kbd>↑</kbd> <kbd>↓</kbd>')+keyValue('进展 / 交付 / 协作','<kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd>')+keyValue('回看滑杆逐条浏览','<kbd>←</kbd> <kbd>→</kbd> <kbd>Enter</kbd>')+keyValue('外观工坊','<kbd>G</kbd>')+keyValue('收起浮层','<kbd>Esc</kbd>')+keyValue('打开设置','<kbd>?</kbd>')+
  '</div></details></div><div class="pref-folio">'+
  button('data',row('Database','数据来源','<small>'+esc(modeText())+'</small>')+go,'','pref-row','','aria-label="数据来源"')+
  button('about',row('Info','关于刻度','<small>开源许可</small>')+go,'','pref-row','','aria-label="关于刻度与开源许可"')+'</div>','settings',false,action)
 for(const tile of popup.querySelectorAll('[data-material-proof]'))Ambient.paintThemeProof(tile,tile.dataset.materialProof)
 syncPreferences()
}
function syncPreferences(){
 if(!popup.open||state.modal!=='settings')return
 const sys=matchMedia('(prefers-reduced-motion: reduce)').matches
 const cfg=Ambient.getConfig(),style=cfg.asciiEnabled?cfg.style:''
 const refresh=(sel,value)=>{
  for(const button of popup.querySelectorAll(sel)){
   const token=String(button.dataset.value===value)
   if(button.getAttribute('aria-pressed')!==token)button.setAttribute('aria-pressed',token)
  }
 }
 refresh('.material',state.theme)
 refresh('.backdrop-btn',style)
 const motion=popup.querySelector('[data-action=motion]')
 motion.disabled=sys
 motion.setAttribute('aria-checked',String(sys||state.lowMotion))
 popup.querySelector('#systemMotion').hidden=!sys
 const label=style?styleLabel(style):'已隐藏',current=popup.querySelector('#selectedTexture')
 if(current.textContent!==label)current.textContent=label
 // Small proofs, never the user's wallpaper. Keep open sections, focus,
 // and the six palette canvases in place when adjusting a preference.
 const sheet=popup.querySelector('.quick-texture')
 if(!sheet.open||sheet.dataset.proofTheme===state.theme)return
 for(const tile of popup.querySelectorAll('[data-quick-proof]'))Ambient.paintProof(tile,tile.dataset.quickProof)
 sheet.dataset.proofTheme=state.theme
}
function about(){
 const mark='<svg viewBox="0 0 28 28" fill="none" stroke-width="3.2" stroke-linecap="round" aria-hidden="true"><path d="M4 19 7 9M12 23 17 5" stroke="currentColor"/><path d="M22 19 25 9" stroke="var(--accent)"/></svg>'
 const line=(heading,body)=>'<details><summary>'+heading+icon('ChevronDown',16)+'</summary>'+body+'</details>'
 const credits='<p>光学折射基于 Bilal Abdullah Gürşen 的 liquid-glass，固定版本 492a1cb。使用 engine、dom-snapshot、环境镜面反射。</p><p>Glass Gather 来自 Noman Ijaz 的 GlimmScope，Distortion Waves 来自 Jakub Antalik，Bezel bend 来自 Glisse。图标来自 Lucide 与 Feather。</p><p>字符画由本机 Canvas 生成，支持 '+(Ambient.STYLES.length-1)+' 种纹理。</p>'
 const notes='<p>发起、启动、保存、独立验收和资源回收分别记录。页面刷新不等于任务推进；没有资源数据也不等于零费用。</p>'
 dialog('关于刻度','<div class="edition-mark" data-lens="tile">'+mark+'<div><b>刻度</b><small>任务与进展 · 数据格式 v1</small></div></div>'+
  '<div class="edition-lines">'+line('如何理解进展',notes)+line('设计与鸣谢',credits)+line('完整开源许可','<pre>'+esc(LICENSES)+'</pre>')+'</div>','about')
 popup.classList.add('edition')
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
 dialog('选择任务',sidebar(true),'drawer',true,drawerTools())
 if(search){$('#taskSearch').focus();return}
 revealSelection(popup)
}
function revealSelection(sheet){
 const active=$('.task-card.chosen')
 if(!active)return
 // On short screens the complete sheet, controls included, is the scroller.
 const list=$('#tasks'),pane=list.scrollHeight>list.clientHeight+1?list:sheet?.querySelector('.dialog-inner')
 if(pane&&pane.scrollHeight>pane.clientHeight+1){
  const row=active.getBoundingClientRect(),top=pane.getBoundingClientRect().top
  if(row.top>=top&&row.top+row.height<=top+pane.clientHeight)return
  const space=Math.min(pane.clientHeight/3,Math.max(0,(pane.clientHeight-row.height)/2))
  pane.scrollTop=Math.max(0,pane.scrollTop+row.top-top-space)
 }
}
function restoreAnchor(){
 const el=document.activeElement
 if(!el||el===document.body||popup.open)return ()=>{}
 if(el.dataset?.mark){
  const row=queueCard(el),owner=el.closest('.mark-kit'),scope=row?'#tasks':'#hero'
  if(owner)return ()=>{
   const group=$$(scope+' .mark-kit').find(kit=>kit.dataset.task===owner.dataset.task&&kit.dataset.attempt===owner.dataset.attempt)
   const mark=group&&Array.from(group.querySelectorAll('[data-mark]')).find(b=>b.dataset.mark===el.dataset.mark)
   const dest=mark||group?.closest('.rail-entry')?.querySelector('.task-card')||$(row?'#personalFilter':'#focus')
   dest?.focus({preventScroll:true})
  }
 }
 const info={action:el.dataset.action,value:el.dataset.value,id:el.id,top:el.getBoundingClientRect().top,start:el.selectionStart,end:el.selectionEnd}
 return ()=>{const q=el.isConnected?el:info.id?document.getElementById(info.id):info.action?$$('[data-action]').find(x=>x.dataset.action===info.action&&x.dataset.value===info.value):null
  if(!q||q===document.activeElement)return
  q.focus({preventScroll:true})
  if(info.start!=null&&typeof q.setSelectionRange==='function')q.setSelectionRange(info.start,info.end)
 }
}
function render({same=false,actions=true,clockOnly=false,prior=null,retain=false,thread=false}={}){
 clockDeferred=state.staleNotice=false
 prevFlags=clockFlags()
 const refocus=same?restoreAnchor():()=>{}
 const shelf=$('#tasks'),lastScroll=shelf?.scrollTop??0
 const park=same&&expanded.matches?pinList(shelf):null
 if(!task())state.selected=initialTask()
 const t=task()
 if(t)state.newIds?.delete(t.id)
 if(actions)ops()
 syncLine(false,true)
 $('#board').hidden=!t;$('#nil').hidden=!!t
 if(t){
  $('#nil').innerHTML=''
  const patched=expanded.matches&&prior&&patchShelf(shelf,prior)
  if(!patched)$('#rail').innerHTML=expanded.matches?sidebar():''
  selection(same)
  if(retain)syncStepAge(t)
  else{hero(t);if(!clockOnly)detail(t,false,thread)}
  if((retain||patched)&&typeof Collab!=='undefined')Collab.refreshPanel()
  if(typeof syncEmptyStage==='function'&&typeof visibleTasks==='function')syncEmptyStage(visibleTasks())
  const fresh=$('#tasks')
  if(fresh&&!park?.(fresh))fresh.scrollTop=lastScroll
  if(!same&&expanded.matches)revealSelection()
 }else{
  for(const k of ['rail','body','phoneNav','hero','selection'])document.getElementById(k).innerHTML=''
  nil()
 }
 refocus();paintGlass()
}
// New work may sort ahead of what someone is already reading. Restore a
// visible task, not an old scroll extent. Keep a neighbour if it leaves
// the filter, and let an intentional search, turn or selection take over.
function pinList(list,horizontal=false){
 const scroll=horizontal?'scrollLeft':'scrollTop'
 if(!list?.clientWidth||list[scroll]<1)return null
 const selector=horizontal?'.ribbon-pill':'.task-card'
 const rows=Array.from(list.querySelectorAll(selector))
 if(!rows.length)return null
 const start=horizontal?'left':'top',end=horizontal?'right':'bottom'
 const box=list.getBoundingClientRect(),middle=(box[start]+box[end])/2
 const points=[]
 const keep=row=>{
  if(!row||points.some(v=>v.id===row.dataset.value))return
  const r=row.getBoundingClientRect()
  if(r[start]<box[end]&&r[end]>box[start])points.push({id:row.dataset.value,at:r[start]})
 }
 if(list.contains(document.activeElement))keep(horizontal?document.activeElement:queueCard(document.activeElement))
 let a=0,b=rows.length
 while(a<b){
  const i=(a+b)>>>1
  if(rows[i].getBoundingClientRect()[end]>middle)b=i
  else a=i+1
 }
 keep(rows[a]);keep(rows[a-1]);keep(rows[a+1])
 if(!points.length)return null
 return fresh=>{
  if(!fresh?.clientWidth)return false
  const map=new Map(Array.from(fresh.querySelectorAll(selector),el=>[el.dataset.value,el]))
  for(const {id,at} of points){
   const row=map.get(id)
   if(!row)continue
   const shift=row.getBoundingClientRect()[start]-at
   if(Math.abs(shift)>.5)fresh[scroll]+=shift
   return true
  }
  return false
 }
}
// An incoming task should neither unmount its neighbours nor interrupt
// an action being read. Keep the existing shelf and its controls; build
// just the rows whose source changed. The old records live only this call.
function patchShelf(list,previous){
 if(!list?.clientWidth||!triageOn())return false
 const count=$('#rail .rail-head .count'),summary=list.querySelector(':scope > .sr[role=status]')
 if(!count||!summary)return false
 const rows=visibleTasks()
 if(!rows.length)return false
 const old=new Map(previous.tasks.map(t=>[t.id,t]))
 const mounted=new Map(Array.from(list.querySelectorAll('.task-card'),el=>[el.dataset.value,el]))
 const prior=list.querySelector('.task-card[tabindex="0"]')?.dataset.value
 const entry=rows.find(t=>t.id===prior)||rows.find(t=>t.id===state.selected)||rows[0]
 const keep=new Map(),missing=[]
 for(const t of rows){
  const node=mounted.get(t.id)
  // A note may fall back to a late event independently of the task itself.
  if(node&&(t.note||previous.events.length===state.data.events.length)&&
     JSON.stringify(t)===JSON.stringify(old.get(t.id)))keep.set(t.id,node)
  else missing.push(t)
 }
 if(!keep.size)return false
 if(missing.length){
  const doc=document.createElement('template')
  doc.innerHTML=taskRows(missing,entry)
  for(const el of doc.content.querySelectorAll('.task-card'))keep.set(el.dataset.value,el)
 }
 for(const [id,el] of mounted)if(keep.get(id)!==el)el.parentElement.remove()
 placeRows(list,summary.nextElementSibling,rows,t=>keep.get(t.id).parentElement)
 if(!prior||prior!==entry.id)queueEntry(keep.get(entry.id))
 const n=all().length,caption=queueSummary(rows)
 if(count.textContent!==String(rows.length))count.textContent=String(rows.length)
 if(summary.textContent!==caption)summary.textContent=caption
 for(const [key,name,total] of taskCounts(n,alertCount())){
  const control=list.parentElement.querySelector('.filter[data-value="'+key+'"]')
  const label=name+'，'+total+' 项'
  if(control.getAttribute('aria-label')===label)continue
  control.setAttribute('aria-label',label)
  const badge=control.querySelector('b')
  if(badge){badge.hidden=!total;badge.textContent=String(total)}
 }
 return true
}
function placeRows(parent,cursor,rows,nodeFor){
 for(const t of rows){
  const node=nodeFor(t)
  if(node===cursor)cursor=node.nextElementSibling
  else if(node.parentElement===parent&&parent.moveBefore)parent.moveBefore(node,cursor)
  else parent.insertBefore(node,cursor)
 }
}
function initialTask(){
 const rows=visibleTasks()
 return (rows.filter(t=>!facts(t).ended||facts(t).unclosed).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))[0]||rows[0])?.id||''
}
// advance() has already proved every old event survives byte-for-byte.
// A newer stream revision need not replace the selected task's optical
// surfaces. Retain them only if both its record and its whole event set
// are unchanged; the two independent clocks still have to be refreshed.
function currentEdition(prev,data){
 return !!prev&&state.mode==='live'&&state.view==='overview'&&state.link==='ok'&&!state.pause&&
  !state.pending&&!state.staleNotice&&state.data.stream===data.stream&&
  document.documentElement.dataset.historical!=='yes'&&$('#hero .brief')&&$('#viewPanel')&&clockFlags()===prevFlags
}
function samePage(prev,data){
 const next=data.tasks.find(t=>t.id===prev.id)
 if(JSON.stringify(prev)!==JSON.stringify(next))return false
 if(data.events.length===state.data.events.length)return true
 const count=events=>events.reduce((n,e)=>n+(e.taskId===prev.id),0)
 return count(data.events)===count(state.data.events)
}
function setData(data,keep=false,thread=false){
 const prev=task(),before=prev?.phase
 const prior=keep&&currentEdition(prev,data)?state.data:null,retain=prior&&samePage(prev,data)
 observationWindow.tape=null
 if(keep&&state.data){const old=new Set(all().map(t=>t.id));for(const t of data.tasks)if(!old.has(t.id))state.newIds.add(t.id)}
 state.data=data;state.bytes=new TextEncoder().encode(JSON.stringify(data)).length;state.pending=null;state.staleNotice=false
 if(!keep){state.filter=openingFilter;state.search=''}
 if(!keep||!task()){
  const linked=keep?null:data.tasks.find(t=>t.id===routeHint('task'))
  if(linked&&!visibleTasks().includes(linked))state.filter='all'
  state.selected=linked?.id||initialTask();state.view='overview';state.logs=blankLogs();state.reading='made'
 }
 render({same:keep,actions:!keep,prior,retain,thread});Motion.update(prev,before,keep)
 if(keep&&task()?.phase!==before&&task()){
  $('#spoken').textContent=task().title+' · '+phaseFor(task())
  if(['blocked','failed'].includes(before)&&!['blocked','failed'].includes(task().phase)||task().phase==='accepted')requestAnimationFrame(()=>Glass.pulse($('.page-control')||$('.hero-glass')))
 }
 if(state.mode==='live'&&typeof Collab!=='undefined'){Collab.syncLive();Collab.syncGlobalChat?.()}
 if(state.mode==='live'&&typeof Triage!=='undefined')Triage.sync()
}
const LIVE_CACHE_KEY='ke-v1-live-cache'
function saveLiveCache(record){
 try{
  if(typeof sessionStorage==='undefined'||!record||VARIANT!=='private')return
  const raw=JSON.stringify(record)
  if(raw.length<350000)sessionStorage.setItem(LIVE_CACHE_KEY,raw)
 }catch{}
}
function loadLiveCache(){
 try{
  if(typeof sessionStorage==='undefined'||VARIANT!=='private')return null
  const raw=sessionStorage.getItem(LIVE_CACHE_KEY)
  if(!raw)return null
  const parsed=snapshot(JSON.parse(raw))
  return parsed?.tasks?.length?parsed:null
 }catch{return null}
}
function clearLiveCache(){try{if(typeof sessionStorage!=='undefined')sessionStorage.removeItem(LIVE_CACHE_KEY)}catch{}}
const gridThreeCol=typeof matchMedia==='function'?matchMedia('(min-width: 1200px)'):{matches:true}
function fitCollabViewport(){
 const host=$('#taskCollab'),vp=typeof window!=='undefined'?window.visualViewport:null
 if(!host||!state.collabOpen)return
 if(!vp||expanded.matches){
  host.style.removeProperty('--collab-vh');host.style.removeProperty('--collab-key')
  return
 }
 const scaled=Math.abs(vp.scale-1)>.02
 host.style.setProperty('--collab-vh',scaled?'100dvh':Math.round(vp.height)+'px')
 host.style.setProperty('--collab-key',scaled?'0px':Math.max(0,Math.round(innerHeight-vp.height-vp.offsetTop))+'px')
}
function syncCollabChrome(){
 const host=$('#taskCollab'),backdrop=$('#taskCollabBackdrop')
 if(!host)return
 const hasTarget=!!task()||(state.collabScope==='global'&&state.mode==='live'&&document.documentElement?.dataset?.luoChat==='on')
 const open=!!state.collabOpen&&hasTarget
 const emptyGlobal=open&&!task()&&state.collabScope==='global'
 const overlay=open&&(!gridThreeCol.matches||emptyGlobal)
 const mobile=open&&!expanded.matches
 host.hidden=!open
 if(backdrop)backdrop.hidden=!overlay
 document.body.classList[open?'add':'remove']('collab-open')
 document.body.classList[mobile?'add':'remove']('collab-modal')
 document.body.classList[overlay&&!mobile?'add':'remove']('collab-drawer-mid')
 document.body.classList[emptyGlobal?'add':'remove']('collab-global-empty')
 if(overlay){
  host.setAttribute?.('role','dialog');host.setAttribute?.('aria-modal','true');host.setAttribute?.('aria-labelledby','collabSheetTitle')
 }else{
  host.removeAttribute?.('role');host.removeAttribute?.('aria-modal');host.removeAttribute?.('aria-labelledby')
 }
 for(const btn of $$('[data-action="taskCollab"],.mast-chat-btn')){
  btn.classList.toggle('active',open)
  btn.setAttribute('aria-expanded',String(open))
 }
 fitCollabViewport()
}
function openCollab(focusDraft=false,scope=null){
 const host=$('#taskCollab')
 if(!host)return
 const chatOn=state.mode==='live'&&document.documentElement?.dataset?.luoChat==='on'
 if(scope==='global'&&chatOn)state.collabScope='global'
 else if(scope==='task'&&task())state.collabScope='task'
 else if(!task()&&chatOn)state.collabScope='global'
 const target=typeof Collab!=='undefined'?(Collab.activeTarget?.()||task()):task()
 if(!target)return
 Deck.cancel();stopReplay()
 if(popup.open)dismiss(false)
 if(typeof Studio!=='undefined'&&Studio.isOpen())Studio.close()
 if(!state.collabOpen){
  collabFocus=document.activeElement
  state.collabOpen=true
  if(typeof window!=='undefined'){
   window.visualViewport?.addEventListener('resize',fitCollabViewport)
   window.visualViewport?.addEventListener('scroll',fitCollabViewport)
  }
 }
 syncCollabChrome()
 if(typeof Collab!=='undefined')Collab.mountHost(target)
 paintGlass()
 if(focusDraft){
  const draft=host.querySelector('#collabDraft')
  if(draft&&!draft.disabled)draft.focus({preventScroll:true})
  else host.querySelector('[data-action="closeCollab"]')?.focus({preventScroll:true})
 }else{
  host.querySelector('[data-action="closeCollab"]')?.focus({preventScroll:true})
 }
}
function closeCollab(restoreFocus=true){
 const host=$('#taskCollab')
 if(!state.collabOpen&&(!host||host.hidden!==false))return
 state.collabOpen=false
 if(typeof window!=='undefined'){
  window.visualViewport?.removeEventListener('resize',fitCollabViewport)
  window.visualViewport?.removeEventListener('scroll',fitCollabViewport)
 }
 syncCollabChrome()
 if(host)host.innerHTML=''
 paintGlass()
 if(restoreFocus){
  const target=collabFocus?.isConnected?collabFocus:$(expanded.matches?'.task-collab-trigger':'.task-chat-fab')
  target?.focus({preventScroll:true})
 }
 collabFocus=null
 if(typeof Ambient!=='undefined')Ambient.wake?.()
}
function toggleCollab(scope='task'){
 if(state.collabOpen&&(!scope||state.collabScope===scope))closeCollab(true)
 else openCollab(false,scope)
}
function resetAll(){
 clearLiveCache()
 if(typeof clearLuoChat==='function')clearLuoChat()
 if(typeof closeCollab==='function')closeCollab(false)
 Deck.clear();if(typeof Triage!=='undefined')Triage.clear();if(typeof Collab!=='undefined')Collab.clear()
 state.unfolded.clear();pausePoll();importId++;dismiss(false);Glass.stopAll();Motion.stop();stopReplay()
 state.newIds.clear();state.cursor='';state.etag='';state.failures=0;state.filter=openingFilter;state.sort='default';state.collabScope='task'
 state.navigated=false;state.reading='made';state.staleNotice=false;composing=false;lastFocus=null;originAction='';prevFlags=''
 if(typeof observationWindow!=='undefined'){observationWindow.span='day';observationWindow.at=0;observationWindow.cursor=null;observationWindow.page=24;observationWindow.tape=null;observationWindow.back=null;observationWindow.alerts=false}
 state.data=null;state.pending=null;state.checkedAt=null;state.bytes=0;state.selected='';state.view='overview';state.search='';state.logs=blankLogs();state.pause=false
 $('#spoken').textContent='';$('#notify').textContent='';$('#notify').classList.remove('on')
 $('#file').value=''
}
function sample(){
 resetAll();state.mode='sample';state.link='static';state.checkedAt=new Date().toISOString();setData(snapshot(examples()))
}
function startLive(){
 const cached=loadLiveCache()
 resetAll();state.mode='live';state.link='loading'
 if(cached){
  saveLiveCache(cached)
  setData(cached,false)
 }else{
  render()
 }
 refresh(false)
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
// Reading is not a pause. Keep a composer mounted on same-attempt updates;
// only hold a new version during an actual conflict, gesture or selection.
function sameConversation(record){
 if(!(state.collabOpen||state.view==='collab')||!record)return false
 const prior=task(),next=prior&&record.tasks.find(t=>t.id===prior.id)
 return !!next&&next.attempt===prior.attempt&&next.actor.name===prior.actor.name&&terminal.has(prior.phase)===terminal.has(next.phase)
}
// A textarea owns its own selection. Chromium can project the selected
// text onto its wrapper after blur; only a selection in the page itself
// needs the old view. Don't treat the wrapper as a document highlight.
function readingSelection(s=window.getSelection()){
 if(!s?.toString())return false
 const owner=s.anchorNode
 return !((state.collabOpen||state.view==='collab')&&owner&&owner===s.focusNode&&owner.matches?.('.compose-input'))
}
function buffered(record=state.pending){
 if(!state.data)return false
 if(state.pause||document.hidden||Triage.engaged()||Deck.busy()||popup.open||!!replayTimer||
    typeof LuoPhotos!=='undefined'&&LuoPhotos.viewing())return true
 const el=document.activeElement
 if(el?.id==='collabDraft'&&sameConversation(record))return false
 return readingSelection()||composing||['INPUT','SELECT','TEXTAREA'].includes(el?.tagName)
}
function absorbPending(){
 if(!state.pending||state.mode!=='live'||state.link!=='ok'||buffered())return false
 mergeFeed(state.pending,true);return true
}
async function refresh(manual){
 if(state.mode!=='live'||aborter||(!manual&&(state.pause||document.hidden)))return
 clearTimeout(timer)
 const id=++requestIndex,controller=new AbortController();aborter=controller
 const clear=setTimeout(()=>controller.abort(),8000)
 const trigger=$('.target-refresh');trigger?.classList.add('busy')
 const progress=$('#spoken'),reading='正在检查更新',unavailable='读取未成功，请检查状态栏。'
 if(manual){progress.textContent=reading;Glass.light(trigger)}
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
   if(state.pending&&absorbPending())return
   if(before!=='ok'&&!buffered()&&task())paintGlass()
   if(typeof Collab!=='undefined')Collab.syncLive()
   if(manual)toast('已核对版本，没有新记录',false,'read')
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
   if(typeof saveLiveCache==='function')saveLiveCache(record)
   // A real first arrival should follow the same task link and opening
   // filter as a direct visit. There is no reading position to protect.
   const first=!state.data?.tasks.length&&record.tasks.length>0
   if(!first&&buffered(record)){state.pending=record;syncLine();if(typeof Collab!=='undefined'){Collab.refreshPanel();Collab.syncLive()}}
   else if(!first&&state.data)mergeFeed(record,true)
   else setData(record,false)
  }else{
   // The same empty revision may be the first valid response after a failure.
   if(before!==state.link&&!state.data?.tasks.length)render({same:true,actions:false})
   else syncLine()
   if(typeof Collab!=='undefined')Collab.syncLive()
   if(state.pending&&absorbPending())return
   if(before!=='ok'&&!buffered()&&task())paintGlass()
  }
  if(manual)toast(record===previous?'已读取，记录没有变化':state.pending?'已收到更新，当前阅读位置不变':'已读取最新记录',false,'read')
  else if(!state.modal&&!['loading','ok'].includes(before)&&state.link==='ok')toast('数据源已恢复，任务进度以记录为准',false,'read')
 }catch{
  if(id!==requestIndex)return
  state.failures=error==='none'?0:Math.min(5,(state.failures||0)+1);state.etag=''
  state.link=controller.signal.aborted?'slow':error;if(typeof Collab!=='undefined')Collab.refreshPanel()
  const blank=!state.data?.tasks.length
  if(blank&&before!==state.link)render({same:true,actions:false})
  else{syncLine();if(before!==state.link&&!buffered()&&task())paintGlass()}
  // A successful read can still be visible when the next one fails.
  // Never remove another action's receipt, e.g. a new note confirmation.
  for(const k of ['#notify','#dialogStatus']){
   const msg=$(k)
   if(msg?._noticeFrom!=='read')continue
   if(k==='#notify')msg.classList.remove('on');else msg.hidden=true
   msg.textContent='';msg._noticeFrom=''
  }
  if(manual||before!==state.link)progress.textContent=blank&&state.link==='none'?'已连接，暂无任务。':unavailable
 }finally{
  clearTimeout(clear)
  if(id===requestIndex){
   if(state.link==='ok'&&typeof Triage!=='undefined')Triage.sync()
   aborter=null;trigger?.classList.remove('busy')
   const ok=state.link==='ok'||(state.link==='none'&&!state.data?.tasks.length)
   if(progress&&(progress.textContent===reading||ok&&progress.textContent===unavailable))progress.textContent=''
   if(manual&&trigger?.isConnected)actionFeedback(trigger,ok)
   planPoll()
  }
 }
}
function pause(){
 stopReplay();state.pause=!state.pause
 if(state.pause)pausePoll()
 ops();syncLine();if(typeof Collab!=='undefined')Collab.refreshPanel();if(task()&&!buffered())hero(task());paintGlass()
 if(!state.pause){refresh(false);if(typeof visibleChat!=='undefined')visibleChat?.resume()}
 if(state.modal==='data')return
 $('[data-action=pause]')?.focus({preventScroll:true})
 toast(state.pause?'只暂停本页刷新，不会停止后台任务。':'已恢复自动刷新')
}
function pending(){
 if(state.pending)mergeFeed(state.pending,false)
}
function mergeFeed(record,automatic){
 const anchor=beforeRead()||pinReading()
 // advance() ensures no earlier task disappears within this stream.
 const arrivals=record.tasks.length-state.data.tasks.length
 if(anchor?.key&&(state.view==='overview'||state.view==='history')){
  const delta=record.events.filter(e=>e.taskId===state.selected).length-logsFor(task()).length
  state.logs.limit+=Math.max(0,delta)
 }
 setData(record,true,automatic&&sameConversation(record))
 const found=afterRead(anchor)
 if(automatic)return
 if(!found&&state.view==='history')$('#logSearch')?.focus({preventScroll:true})
 if(arrivals>0){toast('收到 '+arrivals+' 个新任务'+(found?'，原阅读位置已保留':'，当前选择不变'));return}
 toast(found?'已合并新记录，保留阅读位置':'已更新当前视图')
}
function syncEmptyStage(visible){
 const emptyHost=$('#focusEmpty'),book=$('#book'),sel=$('#selection')
 if(!emptyHost||!book)return
 const isEmpty=visible.length===0
 if(!isEmpty){
  emptyHost.hidden=true;emptyHost.innerHTML=''
  book.hidden=false;if(sel)sel.hidden=false
  return
 }
 book.hidden=true;if(sel)sel.hidden=true
 const names={watch:'需关注',active:'进行中',done:'已完成',all:'全部',inbox:'待处理',later:'稍后处理',handled:'已处理'}
 const q=state.search.trim(),total=all().length
 const title=q?'没有找到匹配的任务':'「'+(names[state.filter]||'当前')+'」分组暂无任务'
 const desc=q?'搜索关键词“'+q+'”在当前任务中无结果。':total?'全部共有 '+total+' 项任务，可切回「全部」查看或选择其他分组。':'当前还没有可展示的任务。'
 const chatOn=state.mode==='live'&&document.documentElement.dataset.luoChat==='on'
 const acts=(q?button('clearQuery','清除搜索','RotateCcw','secondary'):button('clearSearch','显示全部任务','List','secondary'))+
  (chatOn?button('homeChat','与洛对话','MessagesSquare','primary'):'')
 emptyHost.innerHTML='<section class="welcome focus-empty-card" data-lens="card"><span class="welcome-seal">'+icon(q?'SearchX':'Inbox',24)+'</span><h1>'+esc(title)+'</h1><p>'+esc(desc)+'</p><div class="dialog-actions">'+acts+'</div></section>'
 emptyHost.hidden=false
}
function rowsOnly(followGroup=false,typing=false){
 if(!typing)Triage.syncFilter()
 const visible=visibleTasks(),cur=task()
 if(!cur&&visible.length){state.selected=initialTask();render();return}
 // Text entry narrows only the list. Explicit desktop collection changes
 // can move the selection, using the same history as a direct card click.
 const follow=followGroup&&!popup.open&&!state.search&&visible.length&&!visible.includes(cur)
 if(!cur&&all().length){render();return}
 const sheet=popup.open&&state.modal==='drawer',list=$('#tasks')
 if(!list){if(!sheet&&typeof syncEmptyStage==='function')syncEmptyStage(visible);selection();paintGlass();return}
 // Only the foreground needs to follow keystrokes. Reveal the final
 // group once, on dismissal, even if the user goes on to another sheet.
 if(sheet)popup.dataset.refreshShelf='1'
 if(typing&&visible.length&&(sheet||expanded.matches)){
  const rows=list.querySelectorAll('.task-card')
  if(rows.length===visible.length&&visible.every((t,i)=>rows[i].dataset.value===t.id&&(rows[i].dataset.found||'')===searchCue(t)))return
 }
 if(!sheet&&!typing)renderPulseStrip()
 const tally=!sheet&&$('#rail .rail-head .count')
 if(tally&&tally.textContent!==String(visible.length))tally.textContent=String(visible.length)
 list.innerHTML=taskRows(visible);list.scrollTop=0
 if(!typing)$$('.filter').forEach(b=>{const selected=b.dataset.value===state.filter;b.setAttribute('aria-pressed',String(selected));if(selected)b.dataset.lens='pill';else b.removeAttribute('data-lens')})
 const st=!typing&&$('.sort-toggle')
 if(st&&st.getAttribute('aria-pressed')!==String(state.sort==='priority')){
  const {priority,content,hint}=orderChoice()
  st.setAttribute('aria-pressed',String(priority));st.title=hint;st.innerHTML=content
 }
 if(!sheet&&typeof syncEmptyStage==='function')syncEmptyStage(visible)
 if(follow)Deck.select(visible[0].id,{immediate:true})
 else if(!sheet)selection()
 paintGlass()
}
function clearQuery(){
 const field=$('#taskSearch')
 state.search=''
 if(field)field.value=''
 rowsOnly(true);field?.focus({preventScroll:true})
}
function view(v,focusTarget=false){
 if(!task())return
 if(v==='collab'){openCollab(focusTarget);return}
 const old=$('.views')?.getBoundingClientRect()
 const keys=['overview','history','evidence'],dir=Math.sign(keys.indexOf(v)-keys.indexOf(state.view))
 Deck.cancel();stopReplay()
 state.view=v
 if(facts(task()).stale||facts(task()).noMovement){syncLine();hero(task())}
 detail(task())
 if(dir)Motion.enter($('#viewPanel'),dir)
 if(focusTarget){
  const a=$('.view[aria-pressed=true]');a?.focus({preventScroll:true})
  const available=innerHeight-(expanded.matches?0:84)
  const reserve=v==='evidence'?225:140
  if(old&&(old.top<0||old.bottom>available-reserve))$('.views')?.scrollIntoView({block:'start',behavior:Glass.reduced()?'instant':'smooth'})
 }
}
function choose(id,opts){
 if(state.modal==='portfolio'||state.modal==='jump'){
  const group=boardCollection(state.modal==='jump'?'all':popup.querySelector('.ledger')?.dataset.scope,id)
  if(state.filter!==group){state.filter=group;rowsOnly()}
 }
 return Deck.select(id,opts)
}
function refreshLog(filterChanged=true){
 const list=$('#eventList'),t=task()
 if(!t||!list)return
 const rows=filteredLogs(t)
 if(filterChanged){
  stopReplay();state.cursor=''
  const badge=$('#logScope')
  if(badge)badge.innerHTML=scopeBadge(rows.length,logsFor(t).length)
  const old=$('.history .trace'),r=$('#reel')
  $('.history .incident')?.remove()
  if(rows.length<2)old?.remove()
  else if(old&&r){
   r.max=rows.length-1;r.value=r.max
   $('#eventPeek').hidden=!logFacets()
   const title=old.querySelector('.trace-label')
   if(title)title.textContent=logFacets()?'筛选回看':'按时间回看'
  }else list.insertAdjacentHTML('beforebegin',traceMarkup(t,rows))
  if(!logFacets())list.insertAdjacentHTML('beforebegin',recentIncident(t))
 }
 list.innerHTML=logResult(t,rows)
 if(filterChanged){
  if(rows.length>1)paintTrace(t,rows)
  paintGlass()
 }
}
let chatView=0,chatEpoch=0,visibleChat=null
const chatDrafts=new Map()
function clearLuoChat(){
 chatEpoch++;chatView++;chatDrafts.clear()
 if(typeof LuoPhotos!=='undefined')LuoPhotos.clear()
 visibleChat?.close();visibleChat=null
}
function openLuoChat(t=null){
 if(state.mode!=='live'||document.documentElement.dataset.luoChat!=='on')return
 const thread=t?.id||'luo',attempt=t?.attempt||0,title=t?'当前任务 · '+t.title:'与洛对话'
 const serial=++chatView,session=chatEpoch,key=thread+':'+attempt
 // Session only. Closing a sheet is not consent to discard a note. A change
 // of identity, file, data source or page always clears this map.
 if(!chatDrafts.has(key))chatDrafts.set(key,{text:'',busy:false,edit:0,receipts:new Map()})
 const draft=chatDrafts.get(key),photos=typeof LuoPhotos==='undefined'?null:LuoPhotos,photoKey='dialog:'+key
 visibleChat?.close()
 dialog(title,'<div class="luo-thread" role="log" aria-label="对话记录" tabindex="0"></div>'+
  '<form class="luo-form"><label class="sr" for="luo-input">对洛说</label><div class="compose-input"><textarea id="luo-input" rows="2" aria-describedby="luoSize" placeholder="'+(t?'围绕这个任务写点什么…':'对洛说…')+'"></textarea>'+(photos?.tools()||'')+'</div>'+(photos?.tray()||'')+
  '<div class="collab-issue" id="luoSize" role="status" data-luo-size hidden></div>'+
  '<div class="dialog-actions"><span class="luo-state" role="status">读取中</span>'+
  '<button type="button" data-luo-next hidden class="plain">看最新</button>'+
  '<button type="button" data-luo-refresh class="plain" hidden>重试</button>'+
  '<button type="submit" class="primary" aria-keyshortcuts="Control+Enter Meta+Enter">发送</button></div></form>','luo-chat')
 const form=popup.querySelector('.luo-form'),list=popup.querySelector('.luo-thread'),status=form.querySelector('.luo-state'),field=form.querySelector('textarea')
 const latest=form.querySelector('[data-luo-next]'),refresh=form.querySelector('[data-luo-refresh]'),submit=form.querySelector('[type=submit]')
 let seq=0,pollTimer=0,painted='',following=true
 const active=()=>serial===chatView&&form.isConnected&&popup.open
 const stop=()=>{if(pollTimer){clearTimeout(pollTimer);pollTimer=0}}
 const nowVisible=()=>list.scrollHeight-list.clientHeight-list.scrollTop<36
 const bottom=()=>{following=true;list.scrollTop=list.scrollHeight;if(latest)latest.hidden=true}
 // A quiet inbox can receive a new message from another device. Read it
 // on the page cadence even after the final reply, with a faster active lane.
 const scheduleChat=ms=>{
  stop()
  if(!active()||state.pause||document.hidden)return
  pollTimer=setTimeout(()=>{pollTimer=0;if(active()&&!state.pause&&!document.hidden)read(false,true)},ms)
 }
 const size=form.querySelector('[data-luo-size]')
 const buttons=()=>{
  const problem=field.value&&originalIssue(field.value),photo=photos?.get(photoKey)
  const off=!!(draft.busy||field.disabled||photo?.pending||photo?.error||!field.value.trim()&&!photo?.image||problem)
  photos?.paint(form,photoKey,!field.disabled,draft.busy||field.disabled)
  if(submit&&submit.disabled!==off)submit.disabled=off
  if(size&&size.textContent!==problem){size.textContent=problem;size.hidden=!problem;field.setAttribute?.('aria-invalid',String(!!problem))}
 }
 const stamp=s=>s&&Number.isFinite(Date.parse(s))?when(s,true):''
 const format=(name,msg,role,time,anchor,image='')=>'<div data-line="'+esc(anchor)+'" class="luo-message '+role+'"><div><b>'+name+'</b>'+stamp(time)+'</div>'+(msg?'<p>'+esc(msg)+'</p>':'')+image+'</div>'
 function wakeLabel(w){
  if(w?.status==='delivered')return '已通知洛 · 待回复'
  if(w?.status==='queued')return '已保存 · 唤醒待补发'
  if(w?.status==='inactive'||w?.status==='disabled')return '已保存 · 自动唤醒已停用'
  if(w?.status==='failed')return '已保存 · 唤醒未送达'
  return '待洛领取或回复'
 }
 function draw(items,follow){
  let run=0
  const pending=x=>x&&!x.luo&&!x.child?wakeLabel(x.wake||draft.receipts.get(x.id)):''
  const html=items.map((x,i)=>{
   // Quietly group equal consecutive receipts, not messages or replies.
   const same=pending(x)&&pending(x)===pending(items[i+1])
   if(same)run++
   const group=run&&!same?(run+1)+' 条 · ':''
   if(!same)run=0
   return format('我',x.body,'mine',x.createdAt,x.id,photos?.markup(x))+
    (x.luo?format('洛',x.luo,'luo',x.luoAt,x.id+':luo'):'<div class="quiet luo-wait'+(same?' sr':'')+'">'+group+esc(wakeLabel(x.wake||draft.receipts.get(x.id)))+'</div>')+
    (x.child?format('子代理 · 洛转发',x.child,'child',x.childAt,x.id+':child'):'')
  }).join('')||'<p class="quiet luo-empty">还没有消息</p>'
  if(visibleChat?.serial!==serial)return
  if(html===painted){if(follow)bottom();return}
  const pinned=!painted||nowVisible()||follow,y=list.scrollTop
  const anchor=pinned?null:Array.from(list.children).find(c=>c.dataset.line&&c.offsetTop+c.offsetHeight>y)
  const at=anchor?.dataset.line,dy=anchor?anchor.offsetTop-y:0
  list.innerHTML=painted=html
  photos?.observe(list,({id})=>request('image',{id}))
  if(pinned)bottom()
  else{
   const moved=at&&Array.from(list.children).find(c=>c.dataset.line===at)
   list.scrollTop=moved?moved.offsetTop-dy:y
   if(latest)latest.hidden=nowVisible()
  }
 }
 async function request(op,args){
  const r=await fetch('/api/v1/luo-chat',{method:'POST',credentials:'same-origin',mode:'same-origin',cache:'no-store',redirect:'manual',headers:{'content-type':'application/json'},body:JSON.stringify({op,args:{thread,attempt,...args}}),signal:AbortSignal.timeout(10000)})
  if(session!==chatEpoch)throw Error('IDENTITY')
  if([401,403,301,302,303,307,308].includes(r.status)||r.type==='opaqueredirect'||r.redirected||
     r.status===200&&/^text\/html(?:;|$)/i.test(r.headers?.get('content-type')||'')){
   resetAll();if(session===chatEpoch)clearLuoChat();state.link=r.status===403?'denied':'auth';render()
   throw Error('IDENTITY')
  }
  if(!r.ok)throw Error('UNCONFIRMED')
  return r.json()
 }
 async function read(force=false,silent=false){
  if(!active())return
  stop()
  const ticket=++seq
  refresh.disabled=true
  if(!silent&&!draft.busy)status.textContent='读取中'
  try{
   const q=await request('read',{})
   if(!active()||seq!==ticket)return
   if(q.thread!==thread||q.attempt!==attempt||!Array.isArray(q.items))throw Error('RECEIPT')
   draw(q.items,force)
   refresh.hidden=!state.pause;refresh.textContent='刷新'
   field.disabled=!!q.readOnly
   buttons()
   status.textContent=q.readOnly?'任务已结束':draft.busy?'保存中':draft.error||(state.pause?'已暂停自动刷新':q.items.length===20?'最近 20 条':'')
   const hasPending=q.items.some(x=>!x.luo)
   if(!q.readOnly)scheduleChat(hasPending?3000:5000)
  }catch(e){
   if(active()&&ticket===seq&&e.message!=='IDENTITY'){
    refresh.hidden=false;refresh.textContent='重试'
    status.textContent=force?'已保存 · 记录待刷新':state.pause?'未能读取，请刷新':'读取失败 · 正在重试'
    scheduleChat(5000)
   }
  }finally{if(active()&&ticket===seq)refresh.disabled=false}
 }
 const acknowledge=async(success,unchanged)=>{
  if(!active())return
  if(unchanged&&success)field.value=''
  buttons()
  if(success)await read(true)
  else status.textContent=draft.error
 }
 // The reader can close this sheet, return, or edit the next line before
 // a receipt arrives. Resolve only the send's own draft in the same session.
 async function send(e){
  e.preventDefault()
  const photo=photos?.get(photoKey),image=photo?.image
  if(!active()||draft.busy||field.disabled||photo?.pending||photo?.error||!field.value.trim()&&!image||originalIssue(field.value))return
  const body=image&&!field.value.trim()?'':field.value,edit=draft.edit
  if(body!==draft.sentText||draft.sentPhoto!==image?.sha256||!draft.key){draft.key=crypto.randomUUID();draft.sentText=body;draft.sentPhoto=image?.sha256}
  draft.text=body;draft.error='';draft.busy=true;buttons();status.textContent='保存中'
  let ok=false,unchanged=false
  try{
   const r=await request('send',{key:draft.key,body,...(image?{image}:{})})
   if(session!==chatEpoch)return
   if(r.item?.thread!==thread||r.item?.attempt!==attempt||r.item?.body!==body||r.item.image?.sha256!==image?.sha256)throw Error('RECEIPT')
   photos?.consume(photoKey,image,r.item.id)
   const wake=r.item.wake??r.wake
   if(wake&&r.item.id){
    draft.receipts.set(r.item.id,wake)
    if(draft.receipts.size>20)draft.receipts.delete(draft.receipts.keys().next().value)
   }
   unchanged=draft.edit===edit&&draft.text===body
   if(unchanged){draft.text='';draft.range=null;draft.top=0}
   draft.key=draft.sentText=null;ok=true
  }catch(e){
   if(e.message==='IDENTITY'||session!==chatEpoch)return
   draft.error='发送未确认，草稿已保留'
  }finally{draft.busy=false}
  await draft.ack?.(ok,unchanged)
 }
 function remember(position=false){
  if(position)draft.top=field.scrollTop||0
  draft.text=field.value
  draft.range=[field.selectionStart,field.selectionEnd,field.selectionDirection]
 }
 function stopChatPoll(){
  stop()
  if(draft.ack===acknowledge)draft.ack=null
  if(visibleChat?.serial===serial)visibleChat=null
  observer?.disconnect()
  viewport?.removeEventListener('resize',fit)
  viewport?.removeEventListener('scroll',fit)
 }
 const viewport=typeof window!=='undefined'?window.visualViewport:null
 function fit(){
  if(!viewport||!active())return
  const scaled=Math.abs(viewport.scale-1)>.02
  popup.style.setProperty('--chat-vh',scaled?'100dvh':Math.round(viewport.height)+'px')
  popup.style.setProperty('--chat-key',scaled?'0px':Math.max(0,Math.round(innerHeight-viewport.height-viewport.offsetTop))+'px')
 }
 draft.ack=acknowledge
 visibleChat={serial,close:stopChatPoll,resume:()=>read(false,true)}
 photos?.bind(form,photoKey,buttons)
 field.value=draft.text;buttons()
 if(draft.range)field.setSelectionRange?.(...draft.range)
 if(draft.top>0)field.scrollTop=draft.top
 if(draft.busy)status.textContent='保存中'
 form.addEventListener('input',e=>{
  if(e.target!==field)return
  followDraftTail(field,draft.text,e)
  remember();draft.edit++;buttons()
  if(draft.error){draft.error='';status.textContent=''}
 })
 field.addEventListener?.('select',remember)
 field.addEventListener?.('blur',()=>remember(true))
 form.addEventListener('keydown',e=>{
  if(e.target===field&&e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!e.isComposing){
   e.preventDefault();if(!e.repeat)form.requestSubmit()
  }
 })
 form.addEventListener('submit',send)
 if(latest)latest.onclick=bottom
 list.addEventListener?.('scroll',()=>{following=nowVisible();if(latest&&following)latest.hidden=true},{passive:true})
 const observer=typeof ResizeObserver==='function'?new ResizeObserver(()=>{
  if(active()&&following&&painted&&!nowVisible())bottom()
 }):null
 observer?.observe(list)
 refresh.onclick=()=>read()
 popup.addEventListener('close',stopChatPoll,{once:true})
 viewport?.addEventListener('resize',fit)
 viewport?.addEventListener('scroll',fit)
 fit();read()
}

document.addEventListener('click',e=>{
 const b=e.target.closest('button[data-action]')
 if(!b||b.disabled)return
 const a=b.dataset.action,v=b.dataset.value
 if(!popup.open&&['owner','resource','proof','ticket','traceOpen','alerts','portfolio','map','settings','about','data','drawer','changes','step','jump'].includes(a)&&document.activeElement!==b)b.focus({preventScroll:true})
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
 case 'studioTheme':if(theme(v)&&typeof Studio!=='undefined')Studio.syncLiveReadout();break
 case 'studioClarity':if(typeof Ambient!=='undefined'){Ambient.setConfig({glassClarity:v});Studio.syncLiveReadout()}break
 case 'studioPhysics':if(typeof Ambient!=='undefined'){Ambient.setConfig({glassPhysics:v});Studio.syncLiveReadout();Glass.nod(b,.24)}break
 case 'studioWallToggle':
  if(typeof Ambient!=='undefined'){
   const cur=Ambient.getConfig()
   if(cur.bgMode!=='mineral'){
    state.lastWallMode=cur.bgMode
    Ambient.setConfig({bgMode:'mineral'})
   }else{
    const target=state.lastWallMode&&state.lastWallMode!=='mineral'&&(state.lastWallMode!=='image'||cur.hasCustomImage)?state.lastWallMode:'art'
    if(target==='art'&&cur.bgPreset==='pixel_cosmos'&&!isDarkPalette(state.theme))theme(preferredDarkTheme())
    Ambient.setConfig({bgMode:target})
   }
   Studio.syncLiveReadout()
  }
  break
 case 'studioBgMode':
  if(typeof Ambient!=='undefined'){
   if(v==='image'&&!Ambient.getConfig().hasCustomImage){$('#bgFile')?.click()}
   else{
    const cur=Ambient.getConfig(),darkNow=isDarkPalette(state.theme),patch={bgMode:v}
    if(v!=='mineral')state.lastWallMode=v
    if(v==='solid'&&(Ambient.hexLuma(cur.bgSolid)<.42)!==darkNow){
     patch.bgSolid=darkNow?'#101011':'#eae5dc'
    }else if(v==='gradient'&&((Ambient.hexLuma(cur.bgColorA)+Ambient.hexLuma(cur.bgColorB))*.5<.42)!==darkNow){
     patch.bgColorA=darkNow?'#101114':'#ece7de'
     patch.bgColorB=darkNow?'#171a20':'#dbe4e0'
    }
    Ambient.setConfig(patch);Studio.syncLiveReadout()
   }
  }
  break
 case 'studioBgPreset':
  if(typeof Ambient!=='undefined'){
   const cur=Ambient.getConfig()
   if(cur.bgMode==='art'&&cur.bgPreset===v){
    state.lastWallMode='art'
    Ambient.setConfig({bgMode:'mineral'})
   }else{
    state.lastWallMode='art'
    if(v==='pixel_cosmos'&&!isDarkPalette(state.theme))theme(preferredDarkTheme())
    Ambient.setConfig({bgMode:'art',bgPreset:v})
   }
   Studio.syncLiveReadout()
  }
  break
 case 'studioBgMotion':if(typeof Ambient!=='undefined'){Ambient.setConfig({bgMotion:!Ambient.getConfig().bgMotion});Studio.syncLiveReadout()}break
 case 'studioSolidSwatch':
  if(typeof Ambient!=='undefined'){
   const darkWant=Ambient.hexLuma(v)<.42
   if(darkWant!==isDarkPalette(state.theme))theme(darkWant?preferredDarkTheme():preferredLightTheme())
   Ambient.setConfig({bgMode:'solid',bgSolid:v});Studio.syncLiveReadout()
  }
  break
 case 'studioSolidGlow':if(typeof Ambient!=='undefined'){Ambient.setConfig({bgSolidGlow:!Ambient.getConfig().bgSolidGlow});Studio.syncLiveReadout()}break
 case 'studioGradPreset':
  if(typeof Ambient!=='undefined'){
   const p=Ambient.GRADIENT_PRESETS[Number(v)]
   if(p){
    const darkWant=(Ambient.hexLuma(p[0])+Ambient.hexLuma(p[1]))*.5<.42
    if(darkWant!==isDarkPalette(state.theme))theme(darkWant?preferredDarkTheme():preferredLightTheme())
    Ambient.setConfig({bgMode:'gradient',bgColorA:p[0],bgColorB:p[1],bgAngle:p[2]})
    const angEl=$('#stBgAngle'),angVal=$('#stBgAngleVal')
    if(angEl)angEl.value=String(p[2]);if(angVal)angVal.textContent=p[2]+'°'
    Studio.syncLiveReadout()
   }
  }
  break
 case 'studioGradSwap':
  if(typeof Ambient!=='undefined'){
   const c=Ambient.getConfig()
   Ambient.setConfig({bgMode:'gradient',bgColorA:c.bgColorB,bgColorB:c.bgColorA})
   Studio.syncLiveReadout()
  }
  break
 case 'studioGradAngle':
  if(typeof Ambient!=='undefined'){
   const n=Number(v)
   if(Number.isFinite(n)){
    Ambient.setConfig({bgMode:'gradient',bgAngle:n})
    const angEl=$('#stBgAngle'),angVal=$('#stBgAngleVal')
    if(angEl)angEl.value=String(n);if(angVal)angVal.textContent=Math.round(n)+'°'
    Studio.syncLiveReadout()
   }
  }
  break
 case 'studioBgFit':if(typeof Ambient!=='undefined'){Ambient.setConfig({bgFit:v});Studio.syncLiveReadout()}break
 case 'studioPickImg':$('#bgFile')?.click();break
 case 'studioClearImg':
  if(typeof Ambient!=='undefined'){Ambient.clearImage();Studio.syncLiveReadout('studioPickImg');toast('已清除自定义背景图片')}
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
   toast('字符画已跟随壁纸')
  }
  break
 case 'studioDensity':if(typeof Ambient!=='undefined'){Ambient.setConfig({density:v});Studio.syncLiveReadout()}break
 case 'studioSpeed':if(typeof Ambient!=='undefined'){Ambient.setConfig({speed:Number(v)});Studio.syncLiveReadout()}break
 case 'studioReset':
  if(typeof Ambient!=='undefined'){
   theme('paper',true);Glass.applyPhysics('authentic')
   if(typeof Studio!=='undefined')Studio.syncLiveReadout('studioReset')
   toast('已还原默认外观')
  }
  break
 case 'backdrop':{
  if(typeof Ambient!=='undefined'){
   const cfg=Ambient.getConfig()
   if(!cfg.asciiEnabled||cfg.style!==v)Ambient.setStyle(v)
   syncPreferences()
   const lbl=$('.desk-art-cycle i');if(lbl)lbl.textContent=asciiBadgeText()
   if(typeof Studio!=='undefined'&&Studio.isOpen())Studio.syncLiveReadout()
   if(state.modal!=='settings')toast('ASCII 画境：'+styleLabel(v))
  }
  break
 }
 case 'collabLatest':Collab.latest();break
 case 'collabRetry':Collab.syncLive(true);break
 case 'policySave':if(task())Collab.savePolicy(task().id);break
 case 'collabPrompt':Collab.setPrompt(v);break
 case 'mergeLines':Collab.mergeLines();break
 case 'carryDraft':Collab.carryDraft();break
 case 'collabKind':Collab.setKind(v);break
 case 'collabScope':Collab.setScope?.(v);break
 case 'collabToggleMemo':Collab.toggleMemo?.();break
 case 'collabTogglePolicy':Collab.togglePolicyDrawer?.();break
 case 'collabSendRetry':Collab.retryFailedSend?.();break
 case 'collabCopy':{
  const txt=b.dataset.copy||''
  if(txt){navigator.clipboard?.writeText(txt).then(()=>toast('已复制原话')).catch(()=>toast('复制失败'))}
  b.closest('.msg-bubble')?.classList.remove('show-tools')
  break
 }
 case 'collabQuote':{
  Collab.quoteIntoDraft?.(b.dataset.quote||'')
  b.closest('.msg-bubble')?.classList.remove('show-tools')
  break
 }
 case 'collabSend':{const cur=Collab.activeTarget?.()||task();if(cur)Collab.send(cur.id);break}
 case 'logChip':{
  stopReplay();state.cursor=''
  state.logs={...blankLogs(),panel:false}
  if(v==='problems')state.logs.kind='problems'
  else if(v==='luo')state.logs.actor='洛'
  else if(v==='owner')state.logs.actor='我'
  refreshLog(true)
  break
 }
 case 'scrollLatest':{
  const list=$('#eventList')
  if(list)list.scrollIntoView({block:'start',behavior:Glass.reduced()?'instant':'smooth'})
  break
 }
 case 'policyToggle':Collab.togglePolicy();break
 case 'policyStale':Collab.toggleStale();break
 case 'policyInterval':Collab.setIntervalMin(v);break
 case 'nativeCadence':Collab.changeDaily(v);break
 case 'policyPingNow':Collab.pingNow();break
 case 'resource':peekResources();break
 case 'owner':{const current=task();if(current)dialog('执行信息',actorPanel(current),'owner');break}
 case 'map':openMap();break
 case 'scope':if(v!==observationWindow.span)openMap(v,true);else jumpSlot(null);break
 case 'mapBack':returnToBoard();break
 case 'mapAlerts':mapAlerts();break
 case 'allSlots':jumpSlot(null);$('#sweepTime').focus({preventScroll:true});break
 case 'mapMore':{const m=observationWindow,k=m.page;m.page+=24;mapEntries();document.querySelectorAll('.ribbon-row')[k]?.focus({preventScroll:true});break}
 case 'mapEvent':mapEvent(v);break
 case 'jump':jump();break
 case 'jumpTo':dismiss(false);if(['overview','history','evidence'].includes(v))view(v,true);else if(v==='collab')openCollab(true,'task');else if(v==='data')dataDialog();else if(v==='portfolio')showPortfolio();else if(v==='homeChat'||v==='luoChat')openCollab(true,'global');else settingsDialog();break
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
 case 'settingsBack':settingsBack();break
 case 'drawer':showDrawer();break
 case 'alerts':showAlerts();break
 case 'portfolio':showPortfolio(v||'all');break
 case 'incident':state.cursor='';state.logs=blankLogs();state.logs.kind='problems';view('history',true);$('.views')?.scrollIntoView({block:'start'});break
 case 'step':showStep(v);break
 case 'material':theme(v);syncPreferences();break
 case 'theme':theme(isDarkPalette(state.theme)?'paper':preferredDarkTheme());syncPreferences();break
 case 'motion':Deck.cancel();motion(!state.lowMotion);syncPreferences();break
 case 'sample':sample();break
 case 'file':$('#file').click();break
 case 'live':if(VARIANT!=='offline')startLive();break
 case 'export':download();break
 case 'refresh':refresh(true);break
 case 'pause':pause();break
 case 'pending':stopReplay();pending();break
 case 'task':choose(v);break
 case 'filter':{
  const lens=$('.filter[aria-pressed=true]')?.getBoundingClientRect()
  state.filter=v;rowsOnly(true)
  if($('#tasks')){Motion.lens(lens,'.filter[aria-pressed=true]');Motion.enter($('#tasks'))}
  if(b.classList.contains('queue-more'))($('#tasks .task-card')||$('#phoneNav .ribbon-pill')||$('#phoneNav .shelf-scope'))?.focus({preventScroll:true})
  break
 }
 case 'personalPick':{
  const pf=$('#personalFilter');if(pf)pf.open=false
  state.filter=v||'active';rowsOnly(true)
  break
 }
 case 'clearQuery':clearQuery();break
 case 'clearSearch':state.search='';state.filter='all';if($('#taskSearch'))$('#taskSearch').value='';rowsOnly(true);$('#taskSearch')?.focus();break
 case 'reading':{
  const summary=switchReading(task(),$('#hero .kpis'))
  if(!summary)break
  Motion.animate($('#hero .digit'),[{opacity:.58,transform:'translateY(4px)'},{opacity:1,transform:'translateY(0)'}],225)
  $('#spoken').textContent=summary;break
 }
 case 'luoChat':case 'homeChat':if($('#taskCollab')&&typeof Collab!=='undefined')openCollab(true,'global');else openLuoChat(null);break
 case 'taskCollab':toggleCollab('task');break
 case 'closeCollab':closeCollab(true);break
 case 'taskChat':if(task()?.id===v)openCollab(true,'task');break
 case 'view':view(v,true);break
 case 'forStep':case 'forActor':dismiss(false);state.cursor='';state.logs=blankLogs();state.logs.open=true;state.logs[a==='forStep'?'step':'actor']=v;view('history',true);$('.views')?.scrollIntoView({block:'start'});break
 case 'more':{const old=state.logs.limit;state.logs.limit+=30;refreshLog(false);const i=$$('#eventList li')[old];if(i){i.tabIndex=-1;i.focus({preventScroll:true})}break}
 case 'clearEvents':stopReplay();state.cursor='';state.logs={...blankLogs(),panel:true};detail(task());paintGlass();$('#logSearch')?.focus({preventScroll:true});break
 }
})
 $('#taskCollabBackdrop')?.addEventListener('click',()=>closeCollab(true))
 gridThreeCol?.addEventListener?.('change',()=>syncCollabChrome())
 document.addEventListener('click',e=>{
  const more=$('#mastMore')
  if(more?.open&&(!more.contains(e.target)||e.target.closest('button[data-action]')))more.open=false
  const pf=$('#personalFilter')
  if(pf?.open&&(!pf.contains(e.target)||e.target.closest('button[data-action]')))pf.open=false
 })
 // Left-swipe on a rail task row opens quick triage menu on touch devices
 {
  let swipeRow=null,sx=0,sy=0
  document.addEventListener('pointerdown',e=>{
   const entry=e.target.closest?.('.rail-entry')
   if(!entry||e.pointerType==='mouse')return
   swipeRow=entry;sx=e.clientX;sy=e.clientY
  },{passive:true})
  document.addEventListener('pointerup',e=>{
   if(!swipeRow)return
   const dx=e.clientX-sx,dy=e.clientY-sy,target=swipeRow
   swipeRow=null
   if(dx<-54&&Math.abs(dy)<34){
    const menuBtn=target.querySelector('.mark-kit [data-mark="menu"]')
    if(menuBtn)menuBtn.click()
   }
  },{passive:true})
 }
 let mastScrollRaf=0
 window.addEventListener('scroll',()=>{
  if(mastScrollRaf)return
  mastScrollRaf=requestAnimationFrame(()=>{mastScrollRaf=0;document.body.classList.toggle('scrolled',window.scrollY>12)})
 },{passive:true})
 popup.addEventListener('cancel',e=>{e.preventDefault();if(state.returnSettings)settingsBack();else dismiss()})
popup.addEventListener('click',e=>{const r=popup.getBoundingClientRect();if(e.target===popup&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))dismiss()})
function search(e){
 if(e.isComposing||composing)return
 if(e.target.id==='jumpSearch')renderJump()
 if(e.target.id==='sweepTime'){jumpSlot(Number(e.target.value));return}
 if(e.target.id==='reel'){stopReplay();updateTrace()}
 if(e.target.id==='taskSearch'){state.search=e.target.value;rowsOnly(false,true)}
 if(e.target.id==='logSearch'){state.logs.q=e.target.value;state.logs.limit=30;refreshLog()}
}
document.addEventListener('compositionstart',()=>{composing=true})
document.addEventListener('compositionend',e=>{composing=false;search(e);resumeClock()})
document.addEventListener('input',search)
matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change',syncPreferences)
document.addEventListener('toggle',e=>{
 if(e.target.id==='sourceStamp'&&e.target.open&&e.target.isConnected&&!e.target.dataset.started){
  e.target.dataset.started='1';fingerprint(state.data);return
 }
 if(e.target.matches?.('.quick-texture,.shortcut-guide')&&e.target.isConnected&&state.modal==='settings'){
  if(e.target.open){
   syncPreferences()
   Motion.animate(e.target.lastElementChild,[{opacity:.68,translate:'0 -4px'},{opacity:1,translate:'0 0'}],180)
  }
  return
 }
 if(e.target.matches?.('.run-origin')&&e.target.isConnected&&state.modal==='owner'){
  if(e.target.open)Motion.animate(e.target.lastElementChild,[{opacity:.72,translate:'0 -4px'},{opacity:1,translate:'0 0'}],170)
  return
 }
 if(!e.target.matches?.('.receipt-tools')||!e.target.isConnected)return
 state.logs.panel=e.target.open
 if(e.target.open)Motion.enter(e.target.querySelector('.log-filters'))
 paintGlass()
},true)
document.addEventListener('change',e=>{
 if(e.target.id==='personalFilter'){state.filter=e.target.value||'active';rowsOnly(true);return}
 if(e.target.id==='file'){importFile(e.target.files?.[0]);return}
 const key={logKind:'kind',logSource:'source',logActor:'actor',logStep:'step',logTry:'try'}[e.target.id]
 if(key){state.logs[key]=e.target.value;state.logs.limit=30;refreshLog();const b=$('.facets');if(b)b.innerHTML=icon('ListFilter')+facetLabel()}
})
// One sequential stop per queue, plus the current row's personal actions.
// Moving the keyboard cursor does not open a task or mark it as read.
function queueCard(el){
 if(!el?.closest?.('#tasks'))return null
 return el.matches('.task-card')?el:el.closest('.rail-entry')?.querySelector('.task-card')
}
function queueEntry(card){
 const list=card?.closest('#tasks')
 if(!list)return
 const prior=list.querySelector('.task-card[tabindex="0"]')
 if(prior===card)return
 for(const row of [prior,card]){
  if(!row)continue
  const tab=row===card?0:-1
  row.tabIndex=tab
  for(const action of row.closest('.rail-entry')?.querySelectorAll('.mark-act')||[])action.tabIndex=tab
 }
}
document.addEventListener('focusin',e=>queueEntry(queueCard(e.target)))
document.addEventListener('keydown',e=>{
 if(e.isComposing||composing||Triage.engaged())return
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!e.altKey&&!popup.open){e.preventDefault();jump();return}
 if(e.target.id==='taskSearch'){
  if(e.key==='Escape'&&state.search){e.preventDefault();clearQuery();return}
  if(e.key==='Enter'||e.key==='ArrowDown'){
   const head=$('#tasks .task-card')
   if(head){
    e.preventDefault()
    if(e.key==='Enter')head.click()
    else{head.focus({preventScroll:true});head.scrollIntoView({block:'nearest'})}
   }
   return
  }
 }
 if(e.target.id==='sweepTime'&&e.key==='Escape'&&observationWindow.cursor!==null){e.preventDefault();jumpSlot(null);return}
 if(e.target.id==='sweepTime'&&e.key==='Enter'){e.preventDefault();jumpSlot(Number(e.target.value));return}
 if(e.target.matches('.view,.filter,.scope-tab')&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey&&['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
  const options=Array.from(e.target.parentElement.querySelectorAll('.view,.filter,.scope-tab')).filter(b=>!b.disabled)
  const index=options.indexOf(e.target)
  const next=e.key==='Home'?0:e.key==='End'?options.length-1:(index+(e.key==='ArrowLeft'?-1:1)+options.length)%options.length
  e.preventDefault()
  if(index!==next){options[next]?.focus({preventScroll:true});options[next]?.click()}
  return
 }
 if(e.target.matches('.task-card')||e.target.matches('.mark-act')){
  if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey&&['ArrowDown','ArrowUp','Home','End'].includes(e.key)){
   const row=queueCard(e.target)
   if(!row)return
   const list=$$('.task-card'),i=list.indexOf(row)
   const next=e.key==='Home'?0:e.key==='End'?list.length-1:Math.min(list.length-1,Math.max(0,i+(e.key==='ArrowDown'?1:-1)))
   e.preventDefault();list[next]?.focus({preventScroll:true});list[next]?.scrollIntoView({block:'nearest'});return
  }
 }
 if(state.modal==='jump'){
  const rows=$$('.jump-row'),i=rows.indexOf(document.activeElement)
  if(e.key==='Enter'&&i===-1&&e.target.id==='jumpSearch'){e.preventDefault();rows[0]?.click()}
  if(i!==-1&&['Home','End'].includes(e.key)){e.preventDefault();rows[e.key==='Home'?0:rows.length-1].focus()}
  if(['ArrowDown','ArrowUp'].includes(e.key)){
   e.preventDefault()
   const n=i===-1&&e.key==='ArrowUp'?rows.length-1:i+(e.key==='ArrowDown'?1:-1)
   ;(rows[n]||$('#jumpSearch')).focus()
  }
 }
 if(state.modal==='ticket'&&['ArrowLeft','ArrowRight'].includes(e.key)){
  const k=e.key==='ArrowLeft'?0:1;e.preventDefault();$$('.ticket-actions button')[k]?.click()
 }
 if(e.key==='Escape'&&replayTimer)stopReplay()
 if(e.key==='Escape'&&!popup.open&&state.collabOpen){e.preventDefault();closeCollab(true);return}
 if(e.target.id==='reel'&&e.key==='Enter'){e.preventDefault();showTicket($('#eventPeek')?.dataset.value);return}
 if(e.isComposing||composing||e.ctrlKey||e.metaKey||e.altKey||popup.open||['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)||e.target.closest('#cutSlide,.collab-grid button,#taskCollab,[data-glass-switch]'))return
 if(e.target.matches('.ribbon-pill')&&!e.shiftKey&&['ArrowLeft','ArrowRight','Home','End'].includes(e.key)&&!window.getSelection()?.toString()){
  const b=e.target
  const next=e.key==='Home'?b.parentElement.firstElementChild:e.key==='End'?b.parentElement.lastElementChild:
   e.key==='ArrowLeft'?b.previousElementSibling:b.nextElementSibling
  e.preventDefault()
  if(next&&next!==b)Deck.select(next.dataset.value,{railKey:true,immediate:e.key==='Home'||e.key==='End'})
  return
 }
 if((e.key==='ArrowLeft'||e.key==='ArrowRight')&&!e.shiftKey&&task()&&!window.getSelection()?.toString()){
  e.preventDefault();Deck.go(e.key==='ArrowLeft'?-1:1);return
 }
 if(e.key==='/'){e.preventDefault();if(expanded.matches&&$('#taskSearch'))$('#taskSearch').focus();else showDrawer(true)}
 if(e.key==='g'||e.key==='G'){e.preventDefault();if(typeof Studio!=='undefined')Studio.toggle()}
 if(e.key==='?'){e.preventDefault();settingsDialog()}
 const pane={'1':'overview','2':'evidence','3':'collab','4':'collab'}[e.key]
 if(pane){e.preventDefault();view(pane,true)}
})
expanded.addEventListener?.('change',syncNavigation)
window.addEventListener('resize',syncNavigation,{passive:true})
function syncNavigation(){
 // In a sandboxed reader the resize may precede (or replace) the media
 // change. Only a mismatched surface owns a layout change, not the keyboard.
 const rail=$('#rail'),wide=expanded.matches
 if(wide===!!rail.firstElementChild&&wide!==!!$('#phoneNav').firstElementChild)return
 if(!task())return
 const group=document.activeElement?.matches('.ribbon-pill,.task-card')
 if(state.modal==='drawer')dismiss(false)
 if(state.collabOpen)syncCollabChrome()
 rail.innerHTML=wide?sidebar():''
 selection()
 if(wide)revealSelection()
 if(group){
  const anchor=$(wide?'.task-card.chosen':'.ribbon-pill.on')||$('.switcher')||$('#taskSearch')
  anchor?.focus({preventScroll:true})
 }
 paintGlass()
}
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){pausePoll();Glass.stopAll();stopReplay()}
 else if(state.mode==='live'&&!state.pause&&!['auth','denied'].includes(state.link)){refresh(false);visibleChat?.resume()}
})
window.addEventListener('pagehide',()=>{pausePoll();if(state.mode==='live'){resetAll();state.link='loading';render()}})
window.addEventListener('pageshow',e=>{if(e.persisted&&state.mode==='live')startLive()})
window.addEventListener('online',()=>{if(state.mode==='live'&&!state.pause&&!['auth','denied'].includes(state.link))refresh(false)})
window.addEventListener('offline',()=>{if(state.mode==='live'){pausePoll();state.link='offline';syncLine();if(typeof Collab!=='undefined')Collab.refreshPanel();planPoll()}})
let prevFlags='',clockDeferred=false
// Compare against the clock actually painted, not the last poll. A modal
// may defer a change, but observing that change doesn't consume it.
function clockFlags(){
 if(state.mode==='sample'||!state.data)return ''
 const at=now()
 return taskDay.format(at)+all().map(t=>{
  const f=stateOf(t,at)
  return (f.stale?'s':f.noMovement?'p':'-')+t.resources.map(r=>r.state!=='released'&&at-Date.parse(r.at)>t.staleAfter*1000?'1':'0').join('')
 }).join('|')
}
function checkClock(){
 if(state.mode==='sample'||document.hidden||!state.data)return
 const flags=clockFlags()
 const held=popup.open||Triage.engaged()||Deck.busy()||composing||document.activeElement?.id==='taskSearch'||readingSelection()
 if(held){
  clockDeferred=true
  if(flags!==prevFlags){state.staleNotice=!!(task()&&facts(task()).stale);syncLine()}
  return
 }
 clockDeferred=false
 if(task())syncStepAge(task())
 if(flags===prevFlags&&!state.staleNotice)return
 // Reading, typing and scrolling keep their own DOM, selection and
 // viewport. A clock only changes the surrounding chrome.
 const body=$('#body'),top=body.getBoundingClientRect().top
 const anchor=window.scrollY>0?beforeRead():null
 render({same:true,actions:false,clockOnly:true})
 if(!afterRead(anchor)&&top<0)window.scrollBy(0,body.getBoundingClientRect().top-top)
}
function resumeClock(){
 if(state.pending||clockDeferred)queueMicrotask(()=>{
  if(state.pending&&absorbPending())return
  if(clockDeferred)checkClock()
 })
}
popup.addEventListener('close',resumeClock)
$('#markDialog')?.addEventListener('close',resumeClock)
document.addEventListener('selectionchange',resumeClock)
document.addEventListener('focusout',resumeClock)
document.addEventListener('visibilitychange',checkClock)
setInterval(()=>{
 if(state.mode==='sample'||document.hidden||!state.data)return
 if(typeof Collab!=='undefined')Collab.pulseTime?.()
 $$('[data-age]').forEach(e=>{const t=e.closest?.('.task-card')?railDate(e.dataset.age):age(e.dataset.age);if(e.textContent!==t)e.textContent=t})
 checkClock()
},10000)

/* Personal marks are owner-scoped, separate from the immutable runtime stream. */
const Triage=(()=>{
 const url='/api/v1/task-triage',modal=$('#markDialog')
 let items=new Map(),ready=false,stale=false,editor=null,resumeId=''
 let epoch=0,reader,readFlight,writer,wake,repaint,notice,noticeTimer,channel,scope
 const day=86400000
 const beijing=ms=>new Date(ms+8*3600000).toISOString().slice(0,16)
 const fromLocal=input=>{
  const ms=Date.parse(input+':00+08:00')
  return Number.isFinite(ms)&&beijing(ms)===input?ms:NaN
 }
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
 function filter(compact=false){
  const opts=[['',compact?'我的':'我的标记'],['inbox','待处理'],['later',compact?'稍后':'稍后处理'],['handled','已处理']]
  const cur=personalView()?state.filter:''
  const curLabel=(opts.find(([k])=>k===cur)||opts[0])[1]
  return '<details class="personal-filter" id="personalFilter" data-compact="'+(compact?'1':'0')+'"'+(cur?' data-active="1"':'')+'>'+
   '<summary class="pf-trigger" aria-label="按个人标记查看，不影响任务运行">'+(compact?'':icon('ListTodo',15))+'<span class="pf-label">'+esc(curLabel)+'</span>'+icon('ChevronDown',13)+'</summary>'+
   '<div class="pf-menu" role="menu">'+opts.map(([k,v])=>button('personalPick','<span>'+esc(v)+'</span>'+(cur===k?icon('Check',14):''),'','pf-item',k,'role="menuitemradio" aria-checked="'+(cur===k)+'"')).join('')+'</div></details>'
 }
 function syncFilter(){
  const el=$('#personalFilter')
  if(!el)return
  const cur=personalView()?state.filter:''
  const compact=el.dataset.compact==='1'
  const labels={'':compact?'我的':'我的标记',inbox:'待处理',later:compact?'稍后':'稍后处理',handled:'已处理'}
  el.toggleAttribute('data-active',Boolean(cur))
  const lbl=el.querySelector('.pf-label');if(lbl)lbl.textContent=labels[cur]||labels['']
  el.querySelectorAll('.pf-item').forEach(b=>{
   const on=b.dataset.value===cur
   b.setAttribute('aria-checked',String(on))
   const text=labels[b.dataset.value]||b.textContent.trim()
   const html='<span>'+esc(text)+'</span>'+(on?icon('Check',14):'')
   if(b.innerHTML!==html)b.innerHTML=html
  })
 }
 function controls(t,entry=true){
  const action=(key,body,label,attrs='')=>choice(key,body,label,entry?attrs:'tabindex="-1" '+attrs)
  const m=current(t),done=m.state==='handled',later=m.state==='snoozed'
  const desc=done?'已处理':later?'稍后 · '+clock(m.until).slice(0,5):''
  const title=later?'稍后处理，'+short(m.until)+'（北京时间）':desc
  return '<div class="mark-kit" data-task="'+esc(t.id)+'" data-attempt="'+t.attempt+'" data-version="'+m.revision+'" data-flag="'+m.state+'" role="group" aria-label="'+esc(t.title+' · 个人标记')+'">'+
   '<span class="mark-tag" title="'+esc(title)+'">'+(desc?icon(done?'Check':'Clock3',13)+esc(desc):'')+'</span>'+
   '<div class="mark-actions">'+
   action('later',icon('Clock3',16),later?'修改稍后时间：'+title:'稍后处理','aria-haspopup="dialog"')+
   action(done?'none':'done',icon(done?'RotateCcw':'Check',16)+(done?'撤销':'我已处理'),done?'撤销已处理':'标记为我已处理（不影响任务运行）')+'</div>'+
   action('menu',icon(done?'Check':later?'Clock3':'Ellipsis',18),'处理任务：'+t.title+(title?'，'+title:''),'aria-haspopup="dialog"')+'</div>'
 }
 function dismissNotice(){
  // Removing a focused Undo synchronously fires focusout. Retire ownership
  // first so that listener cannot remove the same node and abort the save.
  const old=notice
  notice=null;clearTimeout(noticeTimer)
  old?.remove()
 }
 function hint(message,back){
  dismissNotice()
  const n=document.createElement('div')
  n.className='mark-notice';n.setAttribute('role','status')
  n.innerHTML='<span>'+esc(message)+'</span>'+(back?choice('undo','撤销','撤销本次个人标记'):'')
  if(back){
   const returnTo=document.activeElement
   n.querySelector('button').onclick=()=>{
    if(notice!==n)return
    dismissNotice()
    if(returnTo?.isConnected)returnTo.focus?.({preventScroll:true})
    save(back)
   }
  }
  ;(popup.open?popup:document.body).append(n)
  notice=n
  noticeTimer=setTimeout(()=>{if(notice===n&&!n.contains(document.activeElement))dismissNotice()},6500)
  n.addEventListener('focusout',()=>{if(notice===n)dismissNotice()})
 }
 function hide(){
  const open=modal.open
  editor=null;if(open)modal.close();modal.replaceChildren()
  if(open&&typeof paintGlass==='function')paintGlass()
  if(open&&typeof Ambient!=='undefined')Ambient.wake?.()
 }
 function returned(follow){
  // Do not dismiss an available undo just because the user left the board.
  if(notice?.parentNode===popup)document.body.append(notice)
  const id=resumeId;resumeId=''
  if(follow&&id&&id===state.selected&&!state.search&&!visibleTasks().some(t=>t.id===id))paint(id)
 }
 function clear(){
  epoch++;reader?.abort();writer?.abort();reader=writer=null;ready=stale=false;items.clear();scope=null;resumeId=''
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
 function paint(returnId=''){
  clearTimeout(repaint)
  if(state.mode!=='live'||!state.data)return
  if(Deck.busy()){repaint=setTimeout(()=>paint(returnId),140);return}
  const focused=document.activeElement,owner=focused?.closest('.mark-kit')
  const zone=owner?.closest('#tasks,#hero,.ledger'),op=focused?.dataset?.mark
  if(personalView()||['active','done','watch'].includes(state.filter)){
   const visible=typeof visibleTasks==='function'?visibleTasks():null
   const linked=typeof routeHint==='function'?routeHint('task'):''
   const cur=typeof task==='function'?task():null
   if(visible&&(!cur&&visible.length||cur&&!state.search&&!popup.open&&!visible.includes(cur)&&(cur.id!==linked||writer||cur.id===returnId))){
    const next=typeof initialTask==='function'?initialTask():(visible[0]?.id||'')
    if(cur&&next&&typeof Deck.select==='function')Deck.select(next,{immediate:true})
    else{
     state.selected=next;state.view='overview';state.reading='made';state.cursor=''
     if(typeof blankLogs==='function')state.logs=blankLogs()
     render();return
    }
   }
   if(!cur){render();return}
   const list=$('#tasks')
   if(list){
    // Personal marks arrive independently of the snapshot. The row,
    // the count and the keyboard anchor must share the same subset.
    const y=list.scrollTop||0,park=y>0?pinList(list):null,tally=$('#rail .rail-head .count')
    const follow=focused?.matches?.('.task-card')&&list.contains(focused)
    const entry=follow?visible?.find(t=>t.id===focused.dataset.value):undefined
    if(tally&&visible)tally.textContent=String(visible.length)
    list.innerHTML=taskRows(visible??undefined,entry)
    if(!park?.(list))list.scrollTop=y
    if(follow)list.querySelector('.task-card[tabindex="0"]')?.focus({preventScroll:true})
   }
   selection();paintGlass()
  }
  if(typeof renderPulseStrip==='function')renderPulseStrip()
  if(state.modal==='portfolio')refreshPortfolio()
  const aria={active:['进行',all().filter(listedAsActive).length],done:['完成',all().filter(listedAsDone).length]}
  if(typeof alertTasks==='function')aria.watch=['关注',alertTasks().length]
  for(const b of $$('.filter')){
   const a=aria[b.dataset.value]
   if(!a)continue
   b.setAttribute('aria-label',a[0]+'，'+a[1]+' 项')
   const count=b.querySelector('b')
   if(count){count.hidden=!a[1];count.textContent=String(a[1])}
  }
  const tasks=new Map(all().map(t=>[t.id,t]))
  for(const group of $$('.mark-kit')){
   const t=tasks.get(group.dataset.task)
   if(!t||Number(group.dataset.attempt)!==t.attempt)continue
   const m=current(t)
   if(group.dataset.flag!==m.state||Number(group.dataset.version)!==m.revision)group.outerHTML=controls(t,group.closest?.('.rail-entry')?.querySelector('.task-card')?.tabIndex!==-1)
  }
  if(owner&&zone&&!owner.isConnected&&!(state.modal==='portfolio'&&popup.contains(document.activeElement))){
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
  const later=m.state==='snoozed',handled=m.state==='handled'
  const custom=beijing(later?Date.parse(m.until):tomorrow())
  const plate='data-lens="tile" data-glass-item'
  const end=op==='menu'&&!handled?choice('done',icon('Check',18)+'<b>我已处理</b><small>移至已完成（仅个人归类）</small>','我已处理','data-lens="tile-focus" data-glass-item'):''
  const revert=m.state==='none'?'':choice('none',icon('RotateCcw',17)+'<b>'+(handled?'撤销已处理':'取消稍后')+'</b><small>'+(later?custom.slice(5).replace('-','/').replace('T',' '):'恢复待处理')+'</small>','恢复待处理',plate)
  const presets=choice('hour',icon('Clock3',17)+'<span>1 小时后</span>','1 小时后',plate)+
   choice('tomorrow',icon('CalendarClock',17)+'<span>明天 9:00</span>','明天上午 9 点',plate)
  const picker='<details class="mark-picker"'+(later&&op==='later'?' open':'')+'><summary>'+icon('CalendarClock',16)+'自选时间'+icon('ChevronDown',16)+'</summary>'+
   '<div class="mark-custom"><input type="datetime-local" id="markWhen" aria-label="自选时间" aria-describedby="markError" required min="'+beijing(Date.now()+60000)+'" max="'+beijing(Date.now()+366*day)+'" value="'+custom+'">'+choice('custom','确定','确定稍后时间')+'</div><p role="status" id="markError"></p></details>'
  modal.innerHTML='<div class="dialog-head"><h2 id="markTitle" class="sr">'+(op==='menu'?'处理任务':'稍后处理')+'</h2><strong id="markTask">'+esc(t.title)+'</strong>'+choice('close',icon('X',18),'关闭个人标记')+'</div>'+
   '<div class="mark-options">'+end+revert+'<h3>稍后处理 <span>北京时间</span></h3><div class="mark-presets">'+presets+'</div>'+picker+
   '<p id="markNote">只改个人归类，不影响运行或计费。</p></div>'
  modal.showModal();modal.scrollTop=0
  if(typeof paintGlass==='function')paintGlass()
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
   // Confirm the server's reply before scheduling a selection change.
   if(popup.open&&t.id===state.selected&&!state.search)resumeId=t.id
   items.set(m.taskId,m);paint();schedule()
   if(typeof Motion!=='undefined'&&!Deck.busy()){
    for(const kit of $$('.mark-kit'))if(kit.dataset.task===t.id){
     const glyph=kit.querySelector('.mark-tag svg')||kit.querySelector('.mark-act svg')
     if(glyph)Motion.animate(glyph,[{scale:.6,opacity:.6},{scale:1.18},{scale:1,opacity:1}],270)
    }
   }
   try{channel?.postMessage('changed')}catch{}
   const back={id:t.id,attempt:t.attempt,stream,rev:m.revision,state:old.state,until:old.until}
   hint(a.state==='handled'?'已移入「完成」，不影响任务运行。':a.state==='snoozed'?'将在 '+short(a.until)+' 回到待处理。':'已恢复待处理。',back)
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
  const time=taskState!=='snoozed'?null:op==='hour'?Date.now()+3600000:op==='tomorrow'?tomorrow():fromLocal($('#markWhen').value)
  if(taskState==='snoozed'&&(!Number.isFinite(time)||time<=Date.now()||time>Date.now()+366*day)){
   $('#markError').textContent='请选择未来 366 天内的时间。';$('#markWhen').focus();return
  }
  save({...editor,state:taskState,until:taskState==='snoozed'?new Date(time).toISOString():null})
 })
 return {controls,matches,filter,syncFilter,clear,sync,returned,engaged:()=>modal.open||!!writer,
  emptyText:()=>stale?'暂时无法核对个人标记，请刷新重试。':!ready?'正在读取个人标记…':'没有匹配的个人标记。'}
})()
