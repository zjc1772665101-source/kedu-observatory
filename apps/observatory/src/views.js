/* Text from records always enters escaped slots; never use event handlers or user-supplied URLs. */
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)]
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const icon=(name,n=16)=>'<svg viewBox="0 0 24 24" width="'+n+'" height="'+n+'" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">'+(ICONS[name]||ICONS.Circle)+'</svg>'
// A single button owns the glass, never a second click layer over its text.
const plateAttr=(cls,attrs)=>!attrs.includes('data-lens=')&&/^(?:task-card|ledger-item|total|attention-item|jump-row|ribbon-row|st-art)(?: |$)/.test(cls)?' data-lens="tile" data-glass-item':''
const button=(action,caption,i='',cls='',val='',attrs='')=>'<button type="button" class="'+cls+'" data-action="'+action+'" data-value="'+esc(val)+'" '+attrs+plateAttr(cls,attrs)+'>'+(i?icon(i):'')+caption+'</button>'
const ib=(action,label,i,cls='',val='')=>button(action,'',i,'ib '+cls,val,'aria-label="'+esc(label)+'" title="'+esc(label)+'"')
const option=(v,sel,t)=>'<option value="'+esc(v)+'" '+(v===sel?'selected':'')+'>'+esc(t)+'</option>'
const pick=(id,text,list,selected)=>'<label class="pick"><span class="sr">'+text+'</span><select id="'+id+'">'+list.map(([k,v])=>option(k,selected,v)).join('')+'</select>'+icon('ChevronDown',14)+'</label>'
const empty=(i,a,b,actions='')=>'<div class="empty">'+icon(i,24)+'<strong>'+esc(a)+'</strong><p>'+esc(b)+'</p>'+actions+'</div>'
const phaseGlyph={requested:'CircleDashed',starting:'LoaderCircle',running:'Activity',review:'FileCheck2',blocked:'OctagonAlert',failed:'TriangleAlert',cancelled:'Square',accepted:'CircleCheck',unknown:'CircleAlert'}
const eventGlyph={request:'CircleDashed',start:'Play',progress:'Activity',persist:'HardDrive',retry:'RotateCcw',warn:'CircleAlert',error:'TriangleAlert',recover:'CheckCheck',verify:'BadgeCheck',release:'Power',cancel:'Square',note:'FileText'}
const numberFormat=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:6})
const numFmt=n=>n==null?'未知':numberFormat.format(n)
const dtZone={timeZone:'Asia/Shanghai',hourCycle:'h23'}
const tf=new Intl.DateTimeFormat('zh-CN',{...dtZone,hour:'2-digit',minute:'2-digit',second:'2-digit'})
const df=new Intl.DateTimeFormat('zh-CN',{...dtZone,month:'2-digit',day:'2-digit'})
const fullFormatter=new Intl.DateTimeFormat('zh-CN',{...dtZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'})
const clock=x=>tf.format(new Date(x)), full=x=>fullFormatter.format(new Date(x)), short=x=>df.format(new Date(x))+' '+clock(x)
const now=()=>state.mode==='sample'&&state.data?Date.parse(state.data.observedAt):Date.now()
const age=(x,time=now())=>{const n=Math.floor((time-Date.parse(x))/1000);return n<0?'时间待校准':n<60?n+' 秒前':n<3600?Math.floor(n/60)+' 分钟前':n<86400?Math.floor(n/3600)+' 小时前':Math.floor(n/86400)+' 天前'}
const railDate=(x,time=now())=>{
 const ms=Date.parse(x),n=Math.floor((time-ms)/1000)
 if(!Number.isFinite(ms))return ''
 if(n<0)return '待校准'
 if(n<60)return '刚刚'
 if(n<3600)return Math.floor(n/60)+' 分钟前'
 if(n<86400)return Math.floor(n/3600)+' 小时前'
 if(n<7*86400)return Math.floor(n/86400)+' 天前'
 const d=new Date(ms),nowD=new Date(time)
 return d.getFullYear()===nowD.getFullYear()?df.format(d):d.getFullYear()+'/'+df.format(d)
}
const when=(x,withDay=false)=>'<time datetime="'+esc(x)+'" title="'+full(x)+' 北京时间">'+(withDay?short(x):clock(x))+'</time>'
const badge=(phase,words,watch='')=>'<span class="tag '+phase+'"'+(watch?' data-live-badge="'+esc(watch)+'"':'')+'>'+icon(phaseGlyph[phase],15)+esc(words||(phase==='blocked'?'遇到问题':phases[phase]))+'</span>'
const task=()=>state.data?.tasks.find(t=>t.id===state.selected)
const all=()=>state.data?.tasks??[]
const facts=t=>stateOf(t,now())
const sourceCard=t=>state.mode==='live'&&t.group==='协作任务'&&t.id.startsWith('dot-')
// Parent phase is source data. Attention changes its presentation, never its outcome.
function phaseStatus(t,f=facts(t)){
 const label=phases[t.phase]
 if(t.phase==='blocked')return {tone:t.phase,label:'遇到问题'}
 if(t.phase==='failed')return {tone:t.phase,label}
 if(f.unclosed)return {tone:'review',label:'待释放'}
 if(t.phase==='cancelled')return {tone:t.phase,label}
 if(f.blocked)return {tone:f.blocked.phase,label:(f.stale?'上次':label)+' · 步骤'+phases[f.blocked.phase]}
 if(sourceCard(t)&&['requested','starting','running','unknown'].includes(t.phase)){
  const live=typeof Collab!=='undefined'&&Collab.signal?.(t)
  if(live?.badge)return live.badge
  if(f.stale||f.noMovement||t.source==='monitor'||!t.progressAt||['requested','starting','unknown'].includes(t.phase)||
     state.pause||state.link!=='ok'||state.pending)return {tone:'review',label:'待核实'}
 }
 if(f.stale)return {tone:'review',label:'状态过期'}
 if(t.progress?.made===null)return {tone:'review',label:label+' · 产出未知'}
 if(f.waitingForProof)return {tone:'review',label:label+' · 保存未知'}
 if(f.noMovement)return {tone:'review',label:'待核对'}
 if(f.needsSave&&t.progress.made===t.progress.total)return {tone:'review',label:'待保存'}
 return {tone:f.needsAttention?'review':t.phase,label}
}
const phaseFor=t=>phaseStatus(t).label
const phaseBadge=(t,f)=>{const {tone,label}=phaseStatus(t,f);return badge(tone,label,sourceCard(t)?t.id:'')}
const issueOf=t=>{const f=facts(t);if(f.unclosed)return phases[t.phase]+' · 资源待释放';if(f.blocked)return f.blocked.name+' · '+f.blocked.actor.name;if(t.phase==='failed')return '失败'+(f.stale?' · 证据过旧':'');if(t.phase==='blocked')return '遇到问题'+(f.stale?' · 证据过旧':'');if(f.stale)return '超 '+duration(t.staleAfter)+' 未确认';if(t.progress?.made===null)return '产出数量未知';if(f.waitingForProof)return '保存回执未知';if(f.noMovement)return t.confirmedAt?'有核对 · 无新增产出':'未确认 · 无新增产出';if(f.needsSave&&t.progress.made===t.progress.total)return '待保存 '+(t.progress.made-t.progress.saved)+' '+t.progress.unit;return phaseFor(t)}
const flag=t=>{const f=facts(t);return f.unclosed?0:f.blocked||['failed','blocked'].includes(t.phase)?1:f.stale?2:f.needsAttention?3:9}
const attentionNeeded=t=>facts(t).needsAttention&&!personallyHandled(t)
const alertCount=()=>{let n=0;for(const t of all())if(attentionNeeded(t))n++;return n}
const alertTasks=()=>all().filter(attentionNeeded).sort((a,b)=>flag(a)-flag(b)||a.updatedAt.localeCompare(b.updatedAt))
const normalized=s=>s.normalize('NFKC').toLocaleLowerCase().trim()
const expanded=matchMedia('(min-width: 901px)')
// Use object identity, not a task id: a replacement snapshot may confirm a
// different model. Never fold the requested model into the verified one.
const findCache=new WeakMap()
const modelKey=v=>v.replace(/[\s·_−–—-]+/g,'')
function taskFields(t){
 if(findCache.has(t))return findCache.get(t)
 const fields=[]
 const add=(text,cue,model=false)=>{
  if(!text)return
  const key=normalized(text)
  fields.push({key,cue,code:model?modelKey(key):''})
 }
 const author=(a,step='')=>{
  const role=[a.name,a.role].filter(Boolean).join(' · ')
  add(step||a.name,step?a.name+' · '+step:role)
  if(step)add(a.name,a.name+' · '+step)
  add(a.role,role)
  const scope=step?'子任务':''
  if(a.confirmed&&a.proof)add(a.confirmed,scope+'实证 · '+a.name+' · '+a.confirmed,true)
  if(a.requested&&(!a.proof||a.requested!==a.confirmed))add(a.requested,scope+'要求 · '+a.name+' · '+a.requested,true)
 }
 add(t.title,'');author(t.actor)
 add(t.group,'分组 · '+t.group);add(t.id,'标识 · '+t.id)
 for(const step of t.steps)author(step.actor,step.name)
 for(const r of t.resources||[])add(r.name,'资源 · '+r.name)
 // Retain older, space-delimited multi-field lookups.
 const old=[t.title,t.group,t.id,t.actor.name,t.actor.role,...t.steps.flatMap(s=>[s.name,s.actor.name])]
 add(old.join(' '),t.actor.name+' · '+t.group)
 findCache.set(t,fields);return fields
}
function findTag(t,q){
 if(!q)return ''
 const code=modelKey(q)
 for(const f of taskFields(t))if(f.key.includes(q)||(f.code&&code&&f.code.includes(code)))return f.cue
 return null
}
const anyTag=(t,v)=>!v||findTag(t,normalized(v))!==null
const searchCue=(t,q=normalized(state.search||''))=>findTag(t,q)||''
const findHint=cue=>cue?'<span class="task-find" title="'+esc(cue)+'">'+esc(cue)+'</span>':''
const personalView=()=>['inbox','later','handled'].includes(state.filter)
const triageOn=()=>state.mode==='live'&&typeof Triage!=='undefined'
const personallyHandled=t=>triageOn()&&Triage.matches(t,'handled')
const listedAsDone=t=>facts(t).finished||personallyHandled(t)
const listedAsActive=t=>!facts(t).ended&&t.phase!=='failed'&&!personallyHandled(t)
const triageRow=(t,html,kind,entry=true)=>triageOn()?'<div class="mark-row '+kind+'">'+html+Triage.controls(t,entry)+'</div>':html
const visibleTasks=()=>{
 const query=normalized(state.search||'')
 const list=all().filter(t=>(state.filter==='all'||(personalView()&&triageOn()&&Triage.matches(t,state.filter))||(state.filter==='watch'&&attentionNeeded(t))||(state.filter==='done'&&listedAsDone(t))||(state.filter==='active'&&listedAsActive(t)))&&(!query||findTag(t,query)!==null))
 // filter already made a copy. Equal ISO instants keep the provider's stable order.
 const recent=(a,b)=>a.updatedAt===b.updatedAt?0:a.updatedAt>b.updatedAt?-1:1
 if(state.sort!=='priority'||list.length<2)return list.sort(recent)
 const rank=new Map()
 for(const t of list)rank.set(t,flag(t))
 return list.sort((a,b)=>rank.get(a)-rank.get(b)||recent(a,b))
}
function keyValue(label,value){return '<div class="pair"><span>'+esc(label)+'</span><div>'+value+'</div></div>'}
function heading(caption,count='',tail=''){return '<div class="section-title"><h2>'+caption+'</h2>'+(count!==''?'<span class="count">'+count+'</span>':'')+tail+'</div>'}
function modeText(){return ({sample:'示例',file:'本地快照',live:VARIANT==='qa'?'测试':'私有'})[state.mode]}
const testing=()=>state.mode==='sample'||(state.mode==='live'&&VARIANT==='qa')

function decisionTasks(){
 return all().filter(t=>{
  if(personallyHandled(t))return false
  const f=facts(t)
  return f.unclosed||f.blocked||['blocked','failed','review'].includes(t.phase)
 }).sort((a,b)=>flag(a)-flag(b)||b.updatedAt.localeCompare(a.updatedAt))
}
function renderActionBanner(){
 const slot=$('#actionBanner');if(!slot)return
 const list=decisionTasks()
 if(!list.length){
  if(slot._sig){slot.innerHTML='';slot._sig=''}
  return
 }
 const first=list[0],f=facts(first)
 const kind=f.unclosed?'待释放':(f.blocked||['blocked','failed'].includes(first.phase))?'待拍板':'待验收'
 const sig=list.length+'|'+first.id+'|'+kind+'|'+first.title
 if(slot._sig===sig)return
 slot._sig=sig
 slot.innerHTML='<div class="action-banner" role="region" aria-label="待我决策与验收">'+
  button('task','<span class="ab-dot" aria-hidden="true"></span><b>'+list.length+' 项'+kind+'</b><span class="ab-title">'+esc(first.title)+'</span><span class="ab-go">直达'+icon('ChevronRight',14)+'</span>','','ab-main',first.id)+
  (list.length>1?button('alerts','全部 '+list.length+' 项','','ab-all'):'')+'</div>'
}
function renderPulseStrip(){
 const el=$('#pulseStrip');if(!el)return
 const tasks=all()
 const urgent=alertCount()
 if(!tasks.length){el.innerHTML='';el._summary='';return}
 const {list,index}=selectedSequence()
 const filterName=({all:'全部',active:'进行',watch:'关注',done:'完成',later:'稍后',handled:'已处理',inbox:'待处理'})[state.filter]||'进行'
 const mobileRank=button('drawer','<span>'+esc(filterName)+' · '+(index>=0?(index+1)+'/'+list.length:list.length)+'</span>'+icon('ChevronDown',14),'','mast-mobile-pick','','aria-label="切换任务列表"')
 const mobileMenu=ib('drawer','打开任务列表','List','mast-mobile-menu')
 const deskAlert=urgent?button('alerts','<i></i><span>'+urgent+' 需关注</span>','','pulse-link danger'):''
 const markup=mobileMenu+mobileRank+deskAlert
 if(el._summary!==markup){el.innerHTML=markup;el._summary=markup}
}
function ops(){
 const feed=state.mode==='live'
 const chatOn=feed&&document.documentElement.dataset.luoChat==='on'
 const unread=typeof Collab!=='undefined'?(Collab.totalUnread?.()??0):0
 const unreadDot=unread?'<span class="collab-unread-badge">'+(unread>99?'99+':unread)+'</span>':''
 renderPulseStrip()
 $('#command').innerHTML=button('jump','<span class="quick-hint">搜索任务…</span><kbd>'+(/Mac|iPhone|iPad/.test(typeof navigator==='undefined'?'':navigator.platform)?'⌘K':'Ctrl K')+'</kbd>','Search','quick-open','','aria-label="快速切换任务与操作"')
 const moreItems=button('data','<i class="status-dot" aria-hidden="true"></i><span>数据来源 · '+esc(modeText())+'</span>','','source-lens mast-more-item','','aria-haspopup="dialog" title="数据来源与导入"')+
  (feed?button('refresh','立即刷新','RefreshCw','mast-more-item target-refresh'):'')+
  button('studio','光境与壁纸工坊','Sparkles','mast-more-item studio-open')+
  button('settings','快捷键与系统设置','Settings2','mast-more-item')+
  button('portfolio','任务总览','LayoutDashboard','mast-more-item')+
  button('map','跨任务活动图谱','ChartNoAxesCombined','mast-more-item')+
  button('about','关于刻度','Info','mast-more-item')
 $('#ops').innerHTML=(chatOn?button('luoChat','<span class="luo-avatar-dot" aria-hidden="true">洛</span><span class="luo-btn-label">洛 · 全局</span>'+unreadDot,'','mast-chat-btn','','aria-label="打开与洛对话（全局）" title="与洛对话（全局 / 协作双页签）"'):'')+
  '<details class="mast-more" id="mastMore"><summary class="ib mast-more-btn" aria-label="更多操作与设置" title="数据来源、刷新、外观与设置">'+icon('Ellipsis',18)+'<i class="mast-more-dot" aria-hidden="true" hidden></i></summary><div class="mast-more-menu" role="menu">'+moreItems+'</div></details>'
}
function connectionHealth(){
 const feed=state.mode==='live',x=state.link
 return feed?(state.pause&&['ok','loading','none'].includes(x)?'已暂停刷新':x==='loading'?'正在读取':x==='ok'?'已连接':x==='auth'?'未登录':x==='denied'?'无权查看':x==='none'?(state.data?.tasks.length?'本次未收到任务':'已连通 · 待首条任务'):x==='slow'?'请求超时':x==='older'?'已拦截异常版本':x==='bad'?'数据无效':'数据源断连'):(state.mode==='file'?'已导入':'仅供体验')}
// The reader can be hundreds of lines below the connection banner.
// Give the bookmark its own live context without changing its action.
function bookmarkContext(){
 if(state.mode==='file')return '本地记录'
 if(state.mode!=='live')return '示例'
 if(state.link==='slow')return '读取超时'
 if(['older','bad'].includes(state.link))return '版本异常'
 if(!['ok','loading'].includes(state.link))return '已断连'
 if(state.pause)return '暂停刷新'
 if(state.pending)return '上次记录'
 return ''
}
function syncLine(taskOnly=false,painting=false){
 const d=state.data,feed=state.mode==='live',x=state.link
 const healthy=x==='ok'||x==='static'
 const health=connectionHealth()
 if(state.modal==='data')syncDataDialog()
 if(feed&&!d?.tasks.length){
  const stamp=$('#emptyRead'),cadence=$('#emptyCadence')
  if(stamp&&state.checkedAt)stamp.textContent=clock(state.checkedAt)
  if(cadence)cadence.hidden=!!state.pause
 }
 const historical=state.mode==='file'||feed&&(state.pause||x!=='ok'||!!state.pending)
 const root=document.documentElement,mode=historical?'yes':'no'
 const pin=!painting&&!taskOnly&&root.scrollTop>70&&(root.dataset.historical!==mode||$('#sync strong')?.textContent!==health)?pinReading():null
 if(root.dataset.historical!==mode)root.dataset.historical=mode
 if(state.modal==='map')syncMapByline()
 const origin=$('#bookmarkOrigin')
 if(origin){const label=bookmarkContext();if(origin.textContent!==label)origin.textContent=label}
 const current=$('#hero .live-history');if(current)current.hidden=!historical
 const plan=$('#hero .next:not(.finished) b')?.lastChild
 if(plan?.nodeType===3&&task()){
  const label=historical||facts(task()).stale?'上次计划':'下一步'
  if(plan.nodeValue!==label)plan.nodeValue=label
 }
 const badgeEl=$('.source-lens'),moreDot=$('.mast-more-dot')
 const hasTrouble=(!healthy||state.pause)&&x!=='loading'&&(x!=='none'||!!d?.tasks.length)
 if(!taskOnly&&badgeEl){
  badgeEl.classList.toggle('trouble',hasTrouble)
  badgeEl.setAttribute('aria-label',modeText()+' · '+health+'，打开数据来源')
  badgeEl.title=health+(feed&&state.checkedAt?'，页面上次读取 '+clock(state.checkedAt):'')+' · 数据来源'
 }
 if(!taskOnly&&moreDot)moreDot.hidden=!hasTrouble
 if(!taskOnly&&$('#sync strong')?.textContent!==health)$('#sync').innerHTML='<div class="signal"><strong>'+health+'</strong></div>'
 const notes=[]
 if(task()&&facts(task()).noMovement)notes.push((task().confirmedAt?'已收到状态回报，但':'')+'超过 '+duration(task().staleAfter)+' 未见新进展。')
 if(state.pause)notes.push('仅暂停页面刷新，不影响任务。')
 if(feed&&d?.tasks.length&&!healthy&&x!=='loading')notes.push(health,'上次记录'+(!state.pause?' · 自动重试':''))
 if(state.mode==='file')notes.push('本地快照，不会自动更新。')
 if(d&&(d.tasks.length>=80||d.events.length>=2000||state.bytes>=960000))notes.push('记录已接近上限，请导出留档。')
 if(state.staleNotice&&task()&&facts(task()).stale)notes.push('超 '+duration(task().staleAfter)+' 未确认。')
 const html=notes.length?'<div class="warnline" data-lens="tile" data-tint="danger">'+icon('CircleAlert',17)+'<div>'+notes.map(s=>'<span>'+esc(s)+'</span>').join(' ')+'</div>'+(state.pause?button('pause','恢复','','plain'):state.mode==='file'?button('file','换文件','','plain'):feed&&!healthy?button('refresh','重试','','plain'):'')+'</div>':''
 // HTML/SVG serialization isn't a stable string identity. Preserve a
 // live Retry (and its focus) when a second attempt gets the same reply.
 const tray=$('#notices')
 if((tray._notice??'')!==html){
  const restore=tray.contains(document.activeElement)
  tray._notice=html;tray.innerHTML=html
  if(restore)(tray.querySelector('button')||$('.target-refresh'))?.focus({preventScroll:true})
 }
 if(!taskOnly){renderPulseStrip();if(typeof renderActionBanner==='function')renderActionBanner();syncResources()}
 changeBar()
 if(!taskOnly){
  const scope=$('#scope'),message=testing()?'示例与沙盒数据，不代表线上任务。':state.mode==='file'?'仅在本页读取。':'私有通道 · 北京时间。'
  if(scope.textContent!==message)scope.textContent=message
 }
 if(pin)afterRead(pin)
}
const taskCounts=(n,alert)=>[['watch','需关注',alert],['active','进行中',all().filter(listedAsActive).length],['done','已完成',all().filter(listedAsDone).length],['all','全部',n]]
function filterTabs(n,alert){
 return '<div class="tabs" id="filters" data-lens-track aria-label="任务筛选">'+taskCounts(n,alert).map(([k,v,count])=>button('filter','<span>'+v+'</span>'+(k==='watch'?'<b'+(count?'':' hidden')+'>'+count+'</b>':''),'','filter',k,(state.filter===k?'data-lens="pill" ':'')+'aria-pressed="'+(state.filter===k)+'" aria-label="'+v+'，'+count+' 项"')).join('')+'</div>'
}
function orderChoice(){
 const priority=state.sort==='priority'
 return {priority,content:icon('ListFilter',15)+'<span>'+(priority?'需关注优先':'最近更新')+'</span>',hint:'切换为'+(priority?'最近更新':'需关注优先')}
}
function drawerTools(){
 const chatOn=state.mode==='live'&&document.documentElement.dataset.luoChat==='on'
 return '<div class="queue-tools">'+(chatOn?ib('homeChat','与洛对话','MessagesSquare'):'')+
  ib('portfolio','总览','LayoutDashboard')+ib('map','跨任务活动图谱','ChartNoAxesCombined')+'</div>'
}
function sidebar(compact=false){
 const n=all().length,alert=alertCount(),rows=visibleTasks()
 const {content,hint,priority}=orderChoice(),personal=triageOn(),inline=!personal
 const sort=button('sort',content,'','sort-toggle','','aria-pressed="'+priority+'" title="'+hint+'"')
 const input='<div class="inputbox">'+icon('Search',16)+'<input id="taskSearch" type="search" maxlength="100" placeholder="任务、成员或模型" aria-label="搜索任务、执行者或模型" enterkeyhint="search" value="'+esc(state.search)+'">'+(compact?'':'<kbd>/</kbd>')+'</div>'
 const tabs=filterTabs(n,alert),mine=personal?Triage.filter(compact):''
 const top=compact?'<div class="queue-field">'+input+sort+'</div><div class="queue-groups">'+tabs+mine+'</div>':
  '<div class="rail-head"><h2>任务列表</h2><span class="count">'+rows.length+'</span><div class="rail-tools">'+(inline?sort:'')+ib('map','跨任务活动图谱','ChartNoAxesCombined','micro-plot')+'</div></div>'+
  input+tabs+(inline?'':'<div class="sort-bar">'+mine+sort+'</div>')
 return '<div class="rail-top">'+top+'</div><div id="tasks" role="group" aria-label="任务，上下键定位，回车打开">'+taskRows(rows)+'</div>'
}
function otherGroups(q){
 return q&&state.filter!=='all'?all().filter(t=>findTag(t,q)!==null).length:0
}
function noTaskRow(){
 const q=normalized(state.search||''),found=otherGroups(q)
 if(found)return empty('FolderSearch','当前分组无匹配','',button('filter','在全部中查看 '+found+' 项'+icon('ChevronRight',16),'','plain queue-more','all'))
 return empty('FolderSearch',!q&&personalView()&&triageOn()?Triage.emptyText():q?'没找到匹配的任务':'这组还没有任务','',state.search?button('clearQuery','清除搜索','RotateCcw','plain'):button('clearSearch','显示全部','List','plain'))
}
function rowPreview(t,f){
 const text=shortNote(t)
 // The line starts with a state chip. Only remove a complete introductory
 // clause that repeats that chip, never a cause, condition or quotation.
 if(!text||f.stale||f.blocked||!['requested','starting','running'].includes(t.phase))return text
 const tag=phaseStatus(t,f).label,label=t.phase==='requested'&&tag===phases.requested&&text.startsWith(tag+'委派')?tag+'委派':tag
 return text.startsWith(label)&&['，','：'].includes(text[label.length])?text.slice(label.length+1).trim()||text:text
}
const queueSummary=rows=>'筛选后 '+rows.length+' 个任务'
function taskRows(rows=visibleTasks(),entry=rows.find(t=>t.id===state.selected)||rows[0]){
 if(!rows.length)return noTaskRow()
 const query=normalized(state.search||'')
 return '<div class="sr" role="status">'+queueSummary(rows)+'</div>'+rows.map(t=>{
  const cue=searchCue(t,query),p=t.progress,f=facts(t),title=t.title,info=t.progress&&!f.blocked&&!['blocked','failed'].includes(t.phase)?'':rowPreview(t,f)
  const tail=f.blocked||t.phase==='failed'||t.phase==='blocked'?info:p?(numFmt(p.made)+(p.total?' / '+numFmt(p.total):'')+' '+p.unit+(p.needsSave?' · 存 '+numFmt(p.saved):'')):(f.stale?'上次：'+phases[t.phase]:info)
  const miniBar=p&&p.total&&p.made!=null?'<span class="task-mini-bar" aria-hidden="true"><i class="m-made" style="width:'+barWidth(percent(p.made,p.total))+'"></i>'+(p.needsSave&&p.saved!=null?'<i class="m-saved" style="width:'+barWidth(percent(p.saved,p.total))+'"></i>':'')+'</span>':''
  const staleTag=f.stale&&(f.blocked||['blocked','failed'].includes(t.phase))?'<span class="task-stale-dot">· 过期</span>':''
  const cost=compactCharge(t,f)
  const costTag=cost?'<span class="task-cost-pill" data-cost-for="'+esc(t.id)+'">'+esc(cost)+'</span>':''
  return triageRow(t,button('task','<span class="task-top"><strong>'+esc(title)+'</strong>'+(state.newIds?.has(t.id)?'<b class="new-item">新</b>':'')+'<time title="记录更新于 '+full(t.updatedAt)+'"><span data-age="'+t.updatedAt+'">'+railDate(t.updatedAt)+'</span></time></span>'+
  '<span class="task-bot">'+phaseBadge(t,f)+staleTag+'<span class="task-value" data-daily-title="'+esc(t.id)+'" data-fallback="'+esc(tail||t.actor.name)+'">'+esc(tail||t.actor.name)+'</span>'+costTag+'</span>'+findHint(cue)+miniBar,
  '','task-card'+(t.id===state.selected?' chosen':'')+(f.stale?' dusty':''),t.id,(f.stale?'data-stale="1" ':'')+(cue?'data-found="'+esc(cue)+'" ':'')+'tabindex="'+(t===entry?'0':'-1')+'" aria-current="'+(t.id===state.selected?'true':'false')+'" title="'+esc(t.group+' / '+title+'　'+t.actor.name)+'"'),'rail-entry',t===entry)
 }).join('')
}
function selectedSequence(){
 const list=visibleTasks()
 return {list,index:list.findIndex(t=>t.id===state.selected)}
}
function taskRibbonMarkup(list){
 if(!list.length)return ''
 const entry=Math.max(0,list.findIndex(t=>t.id===state.selected))
 return '<div class="task-ribbon" role="toolbar" aria-label="快捷任务切换带">'+list.map((t,i)=>{
  const {tone,label}=phaseStatus(t)
  return button('task','<i aria-hidden="true"></i><span>'+esc(t.title)+'</span>','','ribbon-pill p-'+tone+(t.id===state.selected?' on':''),t.id,'tabindex="'+(i===entry?'0':'-1')+'" '+(sourceCard(t)?'data-ribbon-signal="'+esc(t.id)+'" ':'')+'data-status-tone="'+tone+'" aria-label="'+esc(t.title+'，'+label)+'" data-lens="'+(t.id===state.selected?'tile-focus':'tile')+'" aria-current="'+(t.id===state.selected?'true':'false')+'"')
 }).join('')+'</div>'
}
// The live ribbon and the swipe target share task ids. Reuse surfaces
// only while the order and labels agree; never carry a signal across sources.
function reuseRibbon(root,list,handoff){
 const nodes=root?.children
 if(!nodes||nodes.length!==list.length)return false
 for(let i=0;i<list.length;i++){
  const t=list[i],node=nodes[i]
  if(node.dataset.value!==t.id||!handoff&&
   (node.textContent!==t.title||!!node.dataset.ribbonSignal!==sourceCard(t)))return false
 }
 const entry=Math.max(0,list.findIndex(t=>t.id===state.selected))
 for(let i=0;i<list.length;i++){
  const t=list[i],node=nodes[i],selected=t.id===state.selected
  const tab=i===entry?0:-1
  if(node.tabIndex!==tab)node.tabIndex=tab
  if(node.classList.contains('on')!==selected){
   node.classList.toggle('on',selected)
   node.dataset.lens=selected?'tile-focus':'tile'
   node.setAttribute('aria-current',String(selected))
  }
  if(handoff)continue
  const {tone,label}=phaseStatus(t),title=t.title+'，'+label
  if(node.dataset.statusTone!==tone){
   node.classList.replace('p-'+node.dataset.statusTone,'p-'+tone)
   node.dataset.statusTone=tone
  }
  if(node.getAttribute('aria-label')!==title)node.setAttribute('aria-label',title)
 }
 return true
}
// Keep the scroll container as well as its button identities when some
// other task moves. Recheck titles and source ownership, not just the id.
function patchRibbon(root,list){
 if(!root?.children.length||!list.length)return false
 const before=new Map(Array.from(root.children,n=>[n.dataset.value,n]))
 const keep=new Map(),fresh=[]
 for(const t of list){
  const n=before.get(t.id)
  if(n&&n.textContent===t.title&&!!n.dataset.ribbonSignal===sourceCard(t))keep.set(t.id,n)
  else fresh.push(t)
 }
 if(!keep.size)return false
 if(fresh.length){
  const doc=document.createElement('template')
  doc.innerHTML=taskRibbonMarkup(fresh)
  for(const n of doc.content.querySelectorAll('.ribbon-pill'))keep.set(n.dataset.value,n)
 }
 for(const [id,node] of before)if(keep.get(id)!==node)node.remove()
 placeRows(root,root.firstElementChild,list,t=>keep.get(t.id))
 return reuseRibbon(root,list,false)
}
function scopeButton(name,count){
 const query=state.search?.trim(),action=query?'clearQuery':'clearSearch'
 const label=query?'清除搜索':'显示全部',caption=query||name
 const detail=(query?'搜索：':'')+caption+'，'+count+' / '+all().length+' 项'
 return button(action,'<span>'+esc(caption)+'</span>'+icon('X',14),query?'Search':'','shelf-scope','','data-lens="tile" aria-label="'+label+'" title="'+esc(detail+' · '+label)+'"')
}
function styleLabel(key){
 const found=(typeof Ambient!=='undefined'?Ambient.STYLES:[]).find(([k])=>k===key)
 return found?found[1].split(' · ').at(-1):key
}
function subjectLabel(key){
 const found=(typeof Ambient!=='undefined'?Ambient.SUBJECTS:[]).find(([k])=>k===key)
 return found?found[1]:key
}
function asciiBadgeText(){
 if(typeof Ambient==='undefined')return 'Classic'
 const c=Ambient.getConfig()
 if(!c.asciiEnabled)return 'ASCII 已隐藏'
 const eff=Ambient.effective()
 return styleLabel(eff.style)+' · '+subjectLabel(eff.subject)
}
function collabEntryMarkup(t,mobile=false){
 if(!t)return ''
 const total=typeof Collab!=='undefined'?(Collab.entryCount?.(t)??Collab.messagesFor(t.id).length):0
 const unread=typeof Collab!=='undefined'?(Collab.unreadFor?.(t)??0):0
 const polOn=typeof Collab!=='undefined'&&Collab.policyActive(t)
 const open=!!state.collabOpen
 const badgeNum=unread?'<span class="collab-entry-count">'+(unread>99?'99+':unread)+'</span>':''
 const totalSub=!mobile&&total?'<small class="collab-entry-total">'+total+'</small>':''
 const dot=polOn&&!unread?'<i class="dot-unread" aria-label="已配置核查 · 近期有轮询"></i>':''
 if(mobile){
  return button('taskCollab',icon('MessagesSquare',19)+badgeNum+dot,'','task-chat-fab'+(open?' active':''),t.id,'data-lens="dock" aria-expanded="'+open+'" aria-controls="taskCollab" aria-label="当前任务协作对话'+(unread?'，'+unread+' 条未读':total?'，共 '+total+' 条记录':'')+'" title="当前任务协作对话"')
 }
 return button('taskCollab',icon('MessagesSquare',16)+'<span>任务协作</span>'+totalSub+badgeNum+dot,'','task-collab-trigger'+(open?' active':''),t.id,'data-lens="btn" aria-expanded="'+open+'" aria-controls="taskCollab" aria-label="打开当前任务协作侧面板'+(unread?'，'+unread+' 条未读':total?'，共 '+total+' 条记录':'')+'" title="当前任务协作对话（快捷键 3）"')
}
function selection(quiet=false){
 const bar=$('#phoneNav'),note=$('#selection')
 if(expanded.matches||!task()){
  if(bar.firstChild)bar.replaceChildren()
  if(note.firstChild)note.replaceChildren()
  return
 }
 renderPulseStrip()
 const handoff=typeof Deck!=='undefined'&&Deck.swiping()
 const {list,index}=selectedSequence(),hidden=index<0
 const back=hidden?null:list[index-1],front=list[index+1],count=list.length
 const filtered=!!state.search?.trim()||!['all','active'].includes(state.filter)
 const several=count>1||hidden&&count>0
 const elsewhere=hidden&&!count?otherGroups(normalized(state.search||'')):0
 if(hidden){
  const action=elsewhere?button('filter','查看其他组 '+elsewhere+' 项'+icon('ChevronRight',14),'','plain queue-more','all'):
   state.search?button('clearQuery','清除搜索','','plain'):button('clearSearch','显示全部','','plain')
  note.innerHTML='<div class="aside-note" data-lens="tile" data-tint="accent">'+(count?'当前详情不在列表中':'本组无匹配')+action+'</div>'
 }else if(note.firstChild)note.replaceChildren()
 const part=(t,dir)=>button('turn',icon('ChevronRight',21),'','turn '+(dir>0?'forward':'back'),String(dir),'aria-label="'+(dir>0?'下一项':'上一项')+(t?'：'+esc(t.title):'')+'" title="'+(t?esc(t.title):'')+'"'+(t?'':' disabled'))
 const filterName=({all:'全部',active:'进行',watch:'关注',done:'完成',later:'稍后',handled:'已处理',inbox:'待处理'})[state.filter]||'列表'
 const groupName=state.search?.trim()?'搜索':filterName
 const hasIssue=list.some(t=>facts(t).blocked||['failed','blocked'].includes(t.phase))
 const issueDot=hasIssue?'<i class="pager-issue-dot" aria-hidden="true"></i>':''
 const rank=count?'<span class="pager-group">'+groupName+'</span><span class="pager-rank">'+(index>=0?(index+1)+'<i>/</i>'+count:'筛选 '+count)+'</span>'+issueDot:'<span>列表</span>'
 const pager=button('drawer','<span class="pager-line">'+icon('List',17)+rank+'</span>','','switcher','','aria-label="切换任务，'+(index>=0?'第 '+(index+1)+' 项，共 '+count+' 项':'已筛选 '+count+' 项')+'" title="打开任务列表"')
 const fab=collabEntryMarkup(task(),true)
 const fold='<div class="page-control '+(!several?'solo':'')+'" aria-label="切换任务" role="group" data-lens="dock">'+(several?part(back,-1):'')+pager+(several?part(front,1):'')+'</div>'+fab
 const reset=filtered&&(!hidden||elsewhere)?scopeButton(filterName,count):''
 const mobIndex=reset?'<div class="mobile-index">'+reset+'</div>':''
 const bookmark=button('returnTop','<strong>'+esc(task()?.title)+'</strong><span id="bookmarkOrigin">'+bookmarkContext()+'</span>'+phaseBadge(task())+icon('ChevronDown',16),'','bookmark','','aria-describedby="bookmarkOrigin" aria-label="回到顶部：'+esc(task()?.title)+'" hidden')
 bar.classList.toggle('no-neighbours',!several)
 const doc=document.createElement('template')
 doc.innerHTML=mobIndex+bookmark+fold
 const current=bar.querySelector('.page-control'),incoming=doc.content.querySelector('.page-control')
 const stable=current&&current.classList.contains('solo')===incoming.classList.contains('solo')
 if(!stable){
  bar.replaceChildren(doc.content);updateBookmark();return
 }
 const priorIndex=bar.querySelector('.mobile-index'),freshIndex=doc.content.querySelector('.mobile-index')
 if(priorIndex&&freshIndex){if(!handoff||priorIndex.textContent!==freshIndex.textContent)priorIndex.replaceWith(freshIndex)}
 else if(priorIndex)priorIndex.remove()
 else if(freshIndex)bar.prepend(freshIndex)
 bar.querySelector('.bookmark')?.replaceWith(doc.content.querySelector('.bookmark'))
 const oldFab=bar.querySelector('.task-chat-fab'),nextFab=doc.content.querySelector('.task-chat-fab')
 if(oldFab&&nextFab){
  const lens=oldFab.querySelector(':scope > canvas[data-glass-skip]')
  for(const key of oldFab.getAttributeNames())if(!nextFab.hasAttribute(key)&&!['data-optics','style'].includes(key))oldFab.removeAttribute(key)
  for(const key of nextFab.getAttributeNames())oldFab.setAttribute(key,nextFab.getAttribute(key))
  oldFab.replaceChildren(...nextFab.childNodes)
  if(lens)oldFab.prepend(lens)
 }else if(nextFab)current.after(nextFab)
 const nextBtns=incoming.querySelectorAll('button')
 for(const [i,btn] of current.querySelectorAll('button').entries()){
  const fresh=nextBtns[i]
  if(btn.outerHTML===fresh.outerHTML)continue
  for(const key of btn.getAttributeNames())if(!fresh.hasAttribute(key))btn.removeAttribute(key)
  for(const key of fresh.getAttributeNames())btn.setAttribute(key,fresh.getAttribute(key))
  btn.replaceChildren(...fresh.childNodes)
 }
 current.style.removeProperty('--drag');delete current.dataset.pull;Glass.mark(current)
 if(!handoff)updateBookmark()
}
function centerActiveRibbon(snap=false,resizeOnly=false,park=null){
 const rail=$('.task-ribbon')
 if(!rail||expanded.matches)return
 const width=rail.clientWidth,max=rail.scrollWidth-width,changed=rail._span!==width
 if(resizeOnly&&!changed)return
 if(rail._span===undefined)rail.addEventListener('scroll',ribbonEdge,{passive:true})
 rail._span=width
 ribbonEdge({target:rail})
 const act=rail.querySelector('.ribbon-pill.on')
 const same=rail._current===act
 rail._current=act
 if(park?.(rail)){ribbonEdge({target:rail});return}
 // A new report does not own the user's manually scrolled strip.
 if(!act||max<=0||same&&!changed&&!snap)return
 const goal=ribbonGoal(rail.getBoundingClientRect(),act,rail.scrollLeft,max)
 if(Math.abs(goal-rail.scrollLeft)>.75)rail.scrollTo({left:goal,behavior:snap||Glass.reduced()?'instant':'smooth'})
}
function ribbonEdge({target:r}){
 const left=r.scrollLeft,max=r.scrollWidth-r.clientWidth
 const leading=max>1&&left>1,trailing=max>1&&max-left>1
 const fade=leading?(trailing?'both':'start'):(trailing?'end':'none')
 if(r.dataset.fade!==fade)r.dataset.fade=fade
}
function ribbonGoal(slot,button,base,max){
 const b=button.getBoundingClientRect()
 return Math.max(0,Math.min(max,base+b.left-slot.left+(b.width-slot.width)/2))
}
function beginRibbonTrack(carry=false,landing=null){
 const on=$('.task-ribbon .ribbon-pill.on')
 const active=landing?[on?.previousElementSibling,on?.nextElementSibling].find(b=>b?.dataset.value===landing):on
 const rail=active?.parentElement
 if(!rail||expanded.matches)return null
 const width=rail.clientWidth,max=rail.scrollWidth-width
 if(max<=0)return null
 // Take the three measurements once at horizontal lock. The body spring
 // supplies a continuous position, including cancellation and a re-grab.
 const base=rail.scrollLeft,slot=rail.getBoundingClientRect()
 const prev=active.previousElementSibling,next=active.nextElementSibling
 const middle=carry?ribbonGoal(slot,active,base,max):base
 const before=prev?ribbonGoal(slot,prev,base,max):middle
 const after=next?ribbonGoal(slot,next,base,max):middle
 let last=Math.round(base)
 return (offset,current=state.selected)=>{
  if(!rail.isConnected)return
  const origin=current===active.dataset.value?0:current===prev?.dataset.value?-1:current===next?.dataset.value?1:null
  if(origin==null)return
  const p=origin+offset
  const value=Math.round(middle+Math.min(1,Math.abs(p))*((p<0?before:after)-middle))
  if(last!==value)rail.scrollLeft=last=value
 }
}
function updateBookmark(){
 const ribbon=$('.bookmark'),title=$('#hero h1')
 if(!ribbon)return
 const show=!!title&&!expanded.matches&&innerHeight>550&&title.getBoundingClientRect().bottom<0
 if(show===!ribbon.hidden)return
 ribbon.hidden=!show
 if(show)Motion.animate(ribbon,[{opacity:.6},{opacity:1}],150)
}
let bookmarkFrame=0
function requestBookmark(){
 if(!expanded.matches&&!bookmarkFrame)bookmarkFrame=requestAnimationFrame(()=>{bookmarkFrame=0;updateBookmark()})
}
window.addEventListener('scroll',requestBookmark,{passive:true})
window.addEventListener('resize',()=>{
 requestBookmark()
 if(!expanded.matches)requestAnimationFrame(()=>centerActiveRibbon(true,true))
},{passive:true})

/* Never hide genuine blocked/failed cause behind stale text! */
function shortNote(t,brief=false){
 const f=facts(t),x=t.note||''
 if(f.unclosed)return t.phase==='accepted'?'内容已通过独立验收，但仍有资源未确认释放。':'任务已取消，仍未确认关联资源是否释放。'
 if(['blocked','failed'].includes(t.phase)||f.blocked){
  return x||f.blocked?.note||f.blocked?.name||logsFor(t)[0]?.text||'已报告异常，详情请核对记录。'
 }
 if(f.stale&&!brief)return x?(x+'（上次为「'+phases[t.phase]+'」，超 '+duration(t.staleAfter)+' 未收到新确认）'):'上次记录为「'+phases[t.phase]+'」，超过 '+duration(t.staleAfter)+' 未收到新确认。'
 if(t.source==='monitor'&&t.actor.name==='活动记录'&&(!x||x.startsWith('来源标记'))){
  return ({running:'活动来源标记为进行中，尚未单独核实执行者状态。',unknown:'活动来源标记需要关注，实际卡点尚未核实。',review:'活动来源标记为已完成，尚未收到独立验收回执。'})[t.phase]||x
 }
 if(t.group==='协作任务'&&t.id.startsWith('dot-')){
  const separator=' · '+phases[t.phase]
  if(x.endsWith(separator)&&x.length>separator.length)return '最近阶段：'+x.slice(0,-separator.length)
  if(x.includes(separator+'：'))return x.split(separator+'：').join('时：')
 }
 return x||logsFor(t)[0]?.text||''
}
function planText(t){
 const f=facts(t)
 if(f.unclosed)return '立即核对 '+f.outstanding.length+' 项资源的释放回执，未确认前不视为停费。'
 if(f.finished||t.phase==='cancelled')return t.next&&!['已记录验收回执。','无待处理事项。','已记录取消，不再追踪本次尝试。'].includes(t.next)?t.next:''
 if(t.group==='协作任务'&&t.id.startsWith('dot-')){
  return ({'等待下一条有依据的检查点。':'等待下一次进展回报。','等执行者确认，未收到回执前不当作已启动。':'等待接单确认。','等待有依据的新状态。':'等待来源核实最新状态。','解除阻塞后核对恢复结果。':'核对恢复情况。','等待独立验收或本人确认。':'等待复核或本人确认。'})[t.next]||t.next||''
 }
 return t.next||''
}
function nextTone(t){
 const f=facts(t)
 if(['blocked','failed'].includes(t.phase)||f.blocked||f.unclosed)return 'tone-danger'
 if(f.needsAttention)return 'tone-warn'
 if(['requested','starting','cancelled'].includes(t.phase))return 'tone-idle'
 if(f.finished)return 'tone-ok'
 return ''
}
// The contract caps counts at 10^10. Reserve both endpoints for exact counts,
// including after the width's decimal serialization.
const percent=(n,total)=>n==null||!total?null:100*n/total
const barWidth=x=>(x===0||x===100?x:Math.min(99.9999,Math.max(.0001,x)).toFixed(4))+'%'
function percentText(x){
 if(x>0&&x<.1)return '<0.1%'
 if(x>99.99&&x<100)return '>99.99%'
 const scale=x>99.9?100:10
 return numFmt(Math.round(x*scale)/scale)+'%'
}
// The selected percentage belongs to one quantity only. Both lengths
// remain anchored and the pending tail never becomes a save receipt.
function progressFigures(t,reading){
 const p=t.progress,f=facts(t),toggle=p.needsSave&&p.saved!=null&&p.made!=null&&!!p.total
 const saved=reading==='saved'&&toggle,value=saved?p.saved:p.made,title=saved?'已保存':'已产出'
 const count=numFmt(value)+(p.total?' / '+numFmt(p.total):'')
 const share=percent(value,p.total),ratio=share==null?'':percentText(share)
 const other=!p.needsSave?'':f.waitingForProof?'保存数量待确认':
  (saved?'已产出 '+numFmt(p.made):'已保存 '+numFmt(p.saved))+' '+p.unit
 const delta=f.needsSave?numFmt(p.made-p.saved)+' '+p.unit+'待保存':''
 const gap=p.total?delta:'总量未知'+(delta?' · '+delta:'')
 const text=toggle?[title+' '+count+' '+p.unit,ratio,other,gap].filter(Boolean).join('，'):''
 const label=toggle?text+'，切换为'+(saved?'产出':'保存')+'口径':''
 return {title,count,other,gap,ratio,toggle,text,label,mode:saved?'saved':'made',
  tail:f.needsSave?p.made===p.total?'full':'open':f.waitingForProof?'unknown':''}
}
function progressLine(t){
 const p=t.progress
 if(!p)return ''
 const f=facts(t)
 const {title,count,other,gap,ratio,toggle,label,mode,tail}=progressFigures(t,state.reading)
 const made=percent(p.made,p.total),primary=p.needsSave?percent(p.saved,p.total):made
 const hint=toggle?'<span class="toggle-hint">切换口径</span>':''
 const sub=other?'<span class="subcount">'+esc(other)+hint+'</span>':''
 const note=sub||gap?'<span class="measure-caption">'+sub+(gap?'<small>'+esc(gap)+'</small>':'')+'</span>':''
 const pct=ratio?'<span class="digit">'+esc(ratio)+'</span>':''
 const divisions=p.total>=6&&p.total<=24?p.total:0
 const meter=made===null?'':'<span class="meter'+(divisions?' segmented':' continuous')+'" '+(divisions?'style="--units:'+divisions+'" ':'')+'aria-hidden="true"><i class="bar-made" style="width:'+barWidth(made)+'"></i>'+(primary===null?'':'<i class="bar-primary" style="width:'+barWidth(primary)+'"></i>')+'</span>'
 const reading=p.made===null?'产出未知'+(p.total?' · 共 '+numFmt(p.total)+' '+esc(p.unit):''):title+' <strong>'+count+'</strong> '+esc(p.unit)
 const info='<span class="bar-read"><span class="readout">'+reading+'</span>'+pct+'</span>'+meter+note
 return '<div class="kpis" data-reading="'+mode+'" data-tail="'+tail+'"'+(f.stale?' data-stale-read="1"':'')+'>'+(toggle?button('reading',info,'','gauge','','aria-label="'+esc(label)+'"'):'<div class="countbar">'+info+'</div>')+'</div>'
}
function switchReading(t,block){
 if(!t?.progress||!block)return ''
 const f=progressFigures(t,block.dataset.reading==='made'?'saved':'made')
 if(!f.toggle)return ''
 const gauge=block.querySelector('.gauge')
 if(!gauge)return ''
 // Changing the reading should not replace the button the user is on,
 // restart an in-flight count transition, or move the screen reader.
 block.dataset.reading=state.reading=f.mode
 block.querySelector('.readout').firstChild.data=f.title+' '
 block.querySelector('.readout strong').textContent=f.count
 block.querySelector('.subcount').firstChild.data=f.other
 block.querySelector('.digit').textContent=f.ratio
 gauge.setAttribute('aria-label',f.label)
 return f.text
}
const taskDay=new Intl.DateTimeFormat('zh-CN',{...dtZone,dateStyle:'short'})
function recordSignals(t){
 const daily=sourceCard(t)&&typeof Collab!=='undefined'&&Collab.signal?.(t)
 return {progress:daily?daily.progress:t.progressAt,check:daily?daily.check:t.confirmedAt}
}
const confirmation=t=>{
 const at=sourceCard(t)?recordSignals(t).check:t.confirmedAt
 return at?when(at,true):'尚未确认'
}
function taskTimes(t,aged=false){
 const today=taskDay.format(now())
 const stamp=x=>when(x,taskDay.format(Date.parse(x))!==today)
 if(sourceCard(t)){
  // A grant has its own per-attempt clocks. A passive record date is never either one.
  const {progress,check}=recordSignals(t)
  const read=x=>x?stamp(x):'暂无'
  return '<span>上次确认进展 '+read(progress)+'</span><span>上次检查 '+read(check)+'</span>'
 }
 const proof=t.phase==='accepted'&&t.acceptance&&t.evidence?.find(e=>e.id===t.acceptance.proofId)
 const verified=t.confirmedAt?'确认于 '+stamp(t.confirmedAt):proof?.at?'验收于 '+stamp(proof.at):aged?'':'状态未确认'
 const detail=t.confirmedAt===t.updatedAt?'<span data-age="'+t.confirmedAt+'">'+age(t.confirmedAt)+'</span>':'记录更新于 '+stamp(t.updatedAt)
 return (verified?'<span>'+verified+'</span> ':'')+'<span>'+detail+'</span>'
}
function leadMarkup(t){
 const f=facts(t),inHistory=state.mode==='file'||(state.mode==='live'&&(state.link!=='ok'||state.pause||!!state.pending))
 const next=planText(t),note=shortNote(t,true)
 const important=['blocked','failed'].includes(t.phase)||f.blocked
 const issue=f.blocked&&t.note&&f.blocked.note!==t.note?'<small class="block-detail">'+esc(f.blocked.name+(f.blocked.note?' · '+f.blocked.note:''))+'</small>':''
 const previous=sourceCard(t)?'任务记录 · ':important?'':'上次'+phases[t.phase]+' · '
 const staleNote=f.stale?previous+'超 '+duration(t.staleAfter)+(sourceCard(t)?' 未收到新确认':' 未确认'):''
 const warnExtras=[]
 if(f.stale)warnExtras.push(staleNote)
 if(f.needsSave&&t.progress)warnExtras.push(numFmt(t.progress.made-t.progress.saved)+' '+t.progress.unit+'待保存')
 if(t.resources.some(r=>r.state!=='released'&&(historicResource(r,t,f)||r.state==='releasing'||r.state==='unknown')))warnExtras.push('资源状态待核对')
 const stalePill=warnExtras.length>1
  ?'<details class="hero-checks"><summary class="stale-pill">'+icon('Clock3',13)+'<span>'+warnExtras.length+' 项待核对</span>'+icon('ChevronRight',12)+'</summary><ul>'+warnExtras.map(w=>'<li>'+esc(w)+'</li>').join('')+'</ul></details>'
  :staleNote?'<span class="stale-pill">'+icon('Clock3',13)+'<span>'+esc(staleNote)+'</span></span>':''
 const clocks=stalePill+'<span class="confirmed"'+(sourceCard(t)?' data-live-times="'+esc(t.id)+'"':'')+'>'+taskTimes(t,f.stale)+'</span>'
 const meta='<div class="hero-meta">'+phaseBadge(t,f)+'<span class="live-history" '+(inHistory?'':'hidden')+'>历史快照</span>'+(triageOn()?Triage.controls(t):'')+'</div>'
 const label=esc(t.title).replace(/第 ?(?:[0-9０-９]{1,3}|[一二三四五六七八九十百两]{1,2}) ?[卷册期部集篇章段节课页组项批天周轮次季版]/gu,'<span class="ordinal">$&</span>')
 const title='<h1>'+label+'</h1>'
 const signature=typeof Imprint==='undefined'?'':Imprint(t)
 const desc=note?'<p class="summary'+(important?' urgent':'')+'">'+esc(note)+'</p>':''
 const tone=nextTone(t)
 const action=next
  ?'<div class="next '+tone+'"><b>'+icon('Waypoints',15)+(inHistory||f.stale?'上次计划':'下一步')+'</b><span>'+esc(next)+'</span></div>'
  :!f.ended?'':'<div class="next finished"><b>'+icon(t.phase==='cancelled'?'Square':'CircleCheck',15)+(t.phase==='cancelled'?'已结束':'已验收')+'</b><span>'+esc(t.phase==='cancelled'?'本次尝试已取消。':t.acceptance.by+' 已确认'+(t.resources.some(r=>r.mustRelease)?'，所需资源已释放。':'。'))+'</span></div>'
 const opened=state.unfolded.has(t.id)
 const unfold=button('unfold',opened?'收起全文':'展开全文','ChevronDown','plain unfold','','aria-expanded="'+opened+'" aria-controls="briefBody" '+(opened?'':'hidden'))
 return '<article class="brief hero-glass" data-lens="card" data-phase="'+t.phase+'"'+(f.stale?' data-stale="1"':'')+' data-unfolded="'+opened+'">'+signature+'<div class="hero-content" id="briefBody">'+meta+title+desc+issue+progressLine(t)+action+unfold+'<div class="colophon">'+focusFacts(t)+clocks+'</div></div></article>'
}
function fitBrief(){
 const control=$('#hero .unfold')
 if(!control||control.getAttribute('aria-expanded')==='true')return
 control.hidden=!$$('#hero h1,#hero .summary,#hero .next,#hero .next span,#hero .block-detail').some(n=>n.clientHeight>0&&n.scrollHeight-n.clientHeight>Math.max(4,parseFloat(getComputedStyle(n).lineHeight)*.35))
}
function hero(t,reused=false){
 if(!reused)$('#hero').innerHTML=leadMarkup(t)
 if(typeof Ambient!=='undefined'&&(typeof Deck==='undefined'||!Deck.swiping())){
  Ambient.setTask(t.id,facts(t).unclosed?'blocked':facts(t).stale?'review':t.phase)
 }
 const lbl=$('.desk-art-cycle i');if(lbl)lbl.textContent=asciiBadgeText()
 if(typeof Studio!=='undefined'&&Studio.isOpen())Studio.syncLiveReadout()
 if(!reused&&(typeof Deck==='undefined'||!Deck.swiping())){fitBrief();requestBookmark()}
}
let fitRaf=0
const fitObserver=new ResizeObserver(()=>{if(!fitRaf)fitRaf=requestAnimationFrame(()=>{fitRaf=0;fitBrief()})})
fitObserver.observe($('#hero'))

function resourceLine(r,t){
 const stale=now()-Date.parse(r.at)>t.staleAfter*1000&&r.state!=='released'
 const rate=r.rate!=null?numFmt(r.rate)+' '+esc(r.unit)+'/时':'费率未知'
 return '<div class="res-line">'+icon('Server',15)+'<span>'+esc(r.name)+'</span><b>'+esc(resourceStates[r.state])+(stale?' · 过旧':'')+'</b><span class="price">'+(r.state==='released'?'曾为 ':'')+rate+'</span></div>'
}
function duration(seconds){return seconds%3600===0?seconds/3600+' 小时':seconds%60===0?seconds/60+' 分钟':seconds+' 秒'}
function runnerBlock(a,attempt=0,unassigned=false){
 const same=!!a.confirmed&&a.requested===a.confirmed
 const role=[unassigned?a.name:'',a.role,attempt?'第 '+attempt+' 次':''].filter(Boolean).map(esc).join(' · ')
 const who=unassigned?'执行者待确认':a.name
 const title='<div class="run-id"><span class="run-sign" aria-hidden="true">'+(unassigned?icon('UserRound',20):esc([...who][0]))+'</span>'+
  '<div><strong>'+esc(who)+'</strong>'+(role?'<small>'+role+'</small>':'')+'</div></div>'
 const line=(label,text)=>'<div><dt>'+label+'</dt><dd>'+text+'</dd></div>'
 const actual=a.confirmed?'<b>'+esc(a.confirmed)+'</b>':'<span class="muted">未证实</span>'
 const proof=a.proof?'<div class="run-proof">'+icon('BadgeCheck',16)+'<span>'+esc(sources[a.proof.source])+'</span>'+when(a.proof.at,true)+'</div>':''
 const desired=same?'':line('要求模型',esc(a.requested||'未指定'))
 const observed=line('实证模型'+(same?'<span>与要求一致</span>':''),actual)
 return title+'<div class="run-model" data-lens="tile"><dl>'+observed+desired+'</dl>'+proof+'</div>'
}
const staleStep=(t,s,taskStale)=>(now()-Date.parse(s.updatedAt)>t.staleAfter*1000||taskStale)&&!['accepted','cancelled','requested'].includes(s.phase)
const stepBadge=(s,long)=>badge(long?'review':s.phase,long?phases[s.phase]+' · 已过期':undefined)
function syncStepAge(t){
 if(!t.steps.length)return
 const byId=new Map(t.steps.map(s=>[s.id,s])),aged=facts(t).stale
 for(const el of $$('#viewPanel .chain .step')){
  const s=byId.get(el.dataset.value);if(!s)continue
  const long=staleStep(t,s,aged)
  if(long===el.classList.contains('is-stale'))continue
  el.classList.toggle('is-stale',long)
  const tag=el.querySelector('.step-top .tag');if(tag)tag.outerHTML=stepBadge(s,long)
 }
}
function chain(t){
 const map=new Map(t.steps.map(s=>[s.id,s.name]))
 const taskStale=facts(t).stale
 const renderStep=s=>{
  const dependencies=s.depends.map(id=>map.get(id)).join('、')
  const long=staleStep(t,s,taskStale)
  return button('step','<span class="node '+s.phase+'">'+icon(phaseGlyph[s.phase],14)+'</span><span class="step-main"><span class="step-top"><strong>'+esc(s.name)+'</strong>'+stepBadge(s,long)+'</span>'+
  '<span class="step-meta">'+esc(s.actor.name)+(s.attempt>1?' · 第 '+s.attempt+' 次':'')+' · '+clock(s.updatedAt)+'</span>'+
  (s.note?'<span class="step-note">'+esc(s.note)+'</span>':'')+(dependencies?'<span class="deps">'+icon('GitBranch',13)+'依赖 '+esc(dependencies)+'</span>':'')+'</span>'+icon('ChevronRight',14),'','step'+(long?' is-stale':'')+(s.phase==='accepted'?' is-done':''),s.id,'data-glass-item')
 }
 const doneSteps=t.steps.filter(s=>s.phase==='accepted')
 const activeSteps=t.steps.filter(s=>s.phase!=='accepted')
 let body=''
 if(!t.steps.length){
  body=empty('GitGraph','没有分步记录','此任务仅有整体状态。')
 }else if(doneSteps.length>=2&&activeSteps.length>0){
  body='<div class="steps stepper"><details class="steps-done-fold"><summary>'+icon('CircleCheck',14)+'<span>已完成 '+doneSteps.length+' 步</span>'+icon('ChevronDown',14)+'</summary><div class="steps-done-list">'+doneSteps.map(renderStep).join('')+'</div></details>'+activeSteps.map(renderStep).join('')+'</div>'
 }else{
  body='<div class="steps stepper">'+t.steps.map(renderStep).join('')+'</div>'
 }
 return '<section class="sheet chain" data-lens="sheet">'+heading('执行步骤',t.steps.length)+body+'</section>'
}
function resourceRows(t,f=facts(t)){
 if(!t.resources.length)return '<p class="muted inset">暂无资源记录</p>'
 const meter=(title,value,unit='')=>'<div><dt>'+title+'</dt><dd>'+value+(unit?'<small>'+unit+'</small>':'')+'</dd></div>'
 const chunks=t.resources.map(r=>{
  const historic=historicResource(r,t,f),closed=r.state==='released'
  const status=historic?(r.state==='active'?'曾占用 · 待核对':'状态待核对'):resourceStates[r.state]
  const alert=r.mustRelease&&!closed
  const caption=historic?'当前占用与费用待核实。':closed?'释放时间以回执为准，费用以账单为准。':
   alert&&r.state==='releasing'?'尚未收到释放回执。':alert&&r.state!=='pending'?'仍需核实释放回执。':''
  return '<article class="resource" data-read-key="r:'+esc(r.id)+'" data-res-tone="'+(closed?'closed':historic?'previous':r.state)+'">'+
   '<div class="resource-name">'+icon('Cpu',17)+'<strong>'+esc(r.name)+'</strong><span>'+esc(status)+'</span></div>'+
   '<dl class="charge-amounts">'+meter(closed||historic?'历史费率':'记录费率',numFmt(r.rate),r.rate==null?'':esc(r.unit)+'/时')+
   meter('累计用量',numFmt(r.used),r.used==null?'':esc(r.unit))+'</dl>'+
   '<div class="charge-at">'+esc(sources[r.source])+' · '+when(r.at,true)+'</div>'+
   (caption?'<p class="footnote'+(closed?'':' caution')+'">'+caption+'</p>':'')+'</article>'
 })
 return chunks.join('')
}
const resourceSafety=(t,f)=>t.resources.map(r=>Number(historicResource(r,t,f))).join('')
function chargeBox(t){
 const f=facts(t)
 return '<div class="charge-box" data-charge-key="'+esc(t.id)+'" data-res-reading="'+resourceSafety(t,f)+'">'+resourceRows(t,f)+'</div>'
}
function resources(t){
 return '<section class="sheet resources" data-lens="sheet">'+heading('资源与费用',t.resources.length)+chargeBox(t)+'</section>'
}
function peekResources(){
 const t=task();if(!t?.resources.length)return
 dialog('资源与费用','<p class="charge-task">'+esc(t.title)+'</p>'+chargeBox(t),'resource')
 popup.classList.add('slip')
}
function syncResources(){
 if(state.modal==='portfolio')refreshPortfolio()
 // The separate shelf can show many paid jobs while the selected
 // task is local. Update only existing labels, never replace a row.
 const costs=$$('#tasks [data-cost-for]')
 if(costs.length){
  const byId=new Map(all().map(t=>[t.id,t]))
  for(const label of costs){
   const row=byId.get(label.dataset.costFor)
   if(!row)continue
   const caption=compactCharge(row)
   if(label.textContent!==caption)label.textContent=caption
  }
 }
 const t=task()
 if(!t?.resources?.length)return
 const f=facts(t),stamp=resourceSafety(t,f)
 const label=$('#hero [data-charge-label]')
 if(label&&label.dataset.chargeLabel===t.id){
  const s=resourceSignal(t,false,f)
  if(s!==label.textContent){label.textContent=s;label.closest('button')?.setAttribute('aria-label','查看资源证据：'+s)}
 }
 if(state.view!=='evidence'&&state.modal!=='resource')return
 for(const box of $$('#viewPanel .charge-box,#popup .charge-box')){
  if(box.dataset.chargeKey!==t.id||box.dataset.resReading===stamp)continue
  box.dataset.resReading=stamp
  box.innerHTML=resourceRows(t,f)
 }
}

function deliveryItems(t){
 const f=facts(t),p=t.progress
 const out=[]
 out.push({
  label:'产出进度',
  val:p?p.total!==null?numFmt(p.made)+' / '+numFmt(p.total)+' '+esc(p.unit):numFmt(p.made)+' '+esc(p.unit)+' · 总量未知':'无计数',
  ok:!!p&&p.total!=null&&p.made!=null&&p.made>=p.total
 })
 out.push({
  label:'持久化保存',
  val:f.waitingForProof?'保存数未知':p?.needsSave?'已保存 '+numFmt(p.saved)+' '+esc(p.unit)+(f.needsSave?' · 尚差 '+numFmt(p.made-p.saved)+' '+esc(p.unit):''):'未声明保存要求',
  ok:!f.waitingForProof&&(!p?.needsSave||!f.needsSave)
 })
 for(const m of (t.milestones??[])){
  out.push({label:m.name,val:numFmt(m.count)+' / '+numFmt(m.total)+' '+esc(m.unit),ok:m.total>0&&m.count>=m.total})
 }
 out.push({label:'独立验收',val:t.acceptance?'已核验 · '+esc(t.acceptance.by):'尚无独立回执',ok:!!t.acceptance})
 out.push({
  label:'资源回收',
  val:t.resources.length?f.outstanding.length?'仍有 '+f.outstanding.length+' 项待确认':t.resources.some(r=>r.mustRelease)?'已确认释放':'无回收要求':'未接入',
  ok:!f.outstanding.length
 })
 return out
}
function deliveryRatio(t){
 const items=deliveryItems(t),ok=items.filter(x=>x.ok).length
 return ok+'/'+items.length
}
function notes(t){
 const f=facts(t),items=deliveryItems(t),ok=items.filter(x=>x.ok).length
 const checklist='<ul class="check-list">'+items.map(it=>'<li class="check-item '+(it.ok?'is-ok':'is-pending')+'"><span class="check-box" aria-hidden="true">'+icon(it.ok?'CircleCheck':'CircleDashed',16)+'</span><span class="check-label">'+esc(it.label)+'</span><span class="check-val">'+it.val+'</span></li>').join('')+'</ul>'
 return '<section class="sheet receipts" data-lens="sheet">'+heading('交付核对',ok+'/'+items.length)+checklist+
 '<div class="receipt-foot '+(f.finished?'ok':'')+'">'+icon(f.finished?'CheckCheck':'CircleDashed',16)+(f.finished?(t.resources.some(r=>r.mustRelease)?'已验收，所需回收已确认':'内容已验收，无已声明的回收要求'):f.unclosed?(t.phase==='accepted'?'已验收，资源待释放':'已取消，资源待确认'):'尚未满足完整交付条件')+'</div></section>'+
 '<section class="sheet proofs" data-lens="sheet">'+heading('证据链',t.evidence.length)+(t.evidence.length?t.evidence.map(e=>'<div class="proof" data-read-key="e:'+esc(e.id)+'" data-glass-item>'+icon('FileCheck2',16)+'<div><strong>'+esc(e.label)+'</strong><p>'+esc(e.detail)+'</p><small>'+esc(sources[e.source])+' · '+when(e.at,true)+'</small></div>'+button('proof','','ScanLine','ib inspect',e.id,'aria-label="核对证据 '+esc(e.label)+'"')+'</div>').join(''):empty('FileClock','暂无可核对证据','未接入不代表任务已失败。'))+'</section>'+resources(t)
}
function actorPanel(t){
 const live=sourceCard(t),{progress,check}=recordSignals(t),source=t.source==='monitor'&&t.actor.name==='活动记录'
 const separate=live||!!progress
 const movement=separate?keyValue('上次确认进展',progress?when(progress,true):'暂无'):keyValue('最近记录',when(t.updatedAt,true))
 const checked=keyValue(live?'上次检查':'上次状态确认',check?when(check,true):'尚未确认')
 const more=keyValue('任务类别',esc(t.group))+(separate?keyValue('最近记录',when(t.updatedAt,true)):'')+
  keyValue('过期阈值',duration(t.staleAfter))+
  (t.note||t.next?'<div class="run-copy">'+(t.note?keyValue('原始说明',esc(t.note)):'')+(t.next?keyValue('原定计划',esc(t.next)):'')+'</div>':'')+
  keyValue('任务代号','<code>'+esc(t.id)+'</code>')
 return '<section class="run-profile" aria-label="执行者与模型">'+runnerBlock(t.actor,t.attempt,source)+
  '<div class="run-times">'+movement+checked+'</div><details class="run-origin">'+
  '<summary><b>'+(t.note||t.next?'来源与原文':'来源与代号')+'</b><span>'+esc(sources[t.source])+'</span>'+icon('ChevronDown',16)+'</summary>'+
  '<div class="run-text">'+more+'</div></details></section>'
}
// Many delegated jobs begin with one receipt identical to the lead. Keep the
// action, poll status and provenance; the byline already opens the full actor.
function logFacets(f=state.logs){
 return !!(f&&(f.q?.trim()||f.source||f.kind||f.step||f.actor||f.try))
}
function isLeadReceipt(t,rows){
 if(state.view!=='overview'||rows.length!==1||rows[0].attempt!==t.attempt||logFacets()||state.logs?.panel||state.logs?.open)return false
 const label=shortNote(t),raw=rows[0].text
 return raw===label||(raw===t.note&&label.startsWith(raw))
}
function recordByline(e){
 const source=sources[e.source]
 return esc(e.actor===source?source:e.actor+' · '+source)
}
function briefReceipt(t,e,pol){
 const stamp=when(e.at,taskDay.format(Date.parse(e.at))!==taskDay.format(now()))
 const raw=button('ticket','<b>原始回报</b><span>'+esc(kinds[e.kind])+' · '+stamp+'</span>'+icon('ChevronRight',15),
  eventGlyph[e.kind],'receipt-line',eventKey(e),'data-event-kind="'+esc(e.kind)+'" aria-label="查看 '+esc(clock(e.at))+' 的记录详情"')
 const who=e.actor!==t.actor.name||e.source!==t.source?keyValue('回报来自',recordByline(e)):''
 const model=t.actor.requested&&t.actor.requested!==t.actor.confirmed
  ?keyValue('要求模型',esc(t.actor.requested)+' · 实际'+(t.actor.confirmed?' '+esc(t.actor.confirmed):'待核实')):''
 const attempt=t.attempt>1?keyValue('本次执行','第 '+t.attempt+' 次'):''
 const update=t.updatedAt!==e.at?keyValue('记录更新',when(t.updatedAt,true)):''
 const poll=pol?'<div class="receipt-line">'+icon('Clock3',16)+'<b>定时巡检</b><span data-policy-summary>'+esc(Collab.dailySummary(t))+'</span></div>':''
 return '<section class="sheet receipt-brief" data-lens="sheet" aria-label="回报与核查">'+
  '<div id="eventList"><div data-event="'+esc(eventKey(e))+'">'+raw+'</div></div>'+
  who+model+attempt+update+poll+'</section>'
}
function summaryView(t){
 const haveSteps=t.steps.length>0,pol=typeof Collab!=='undefined'?Collab.policyFor(t.id):null
 if(!haveSteps){
  const rows=logsFor(t)
  if(isLeadReceipt(t,rows))return briefReceipt(t,rows[0],pol)
 }
 const first=haveSteps?chain(t):''
 const runner=t.source==='monitor'&&t.actor.name==='活动记录'
  ?'<p class="muted inset">活动来源只提供任务状态，尚未确认具体执行者。</p>'
  :'<div class="mini-owner"><b>'+esc(t.actor.name)+'</b><span>'+esc(t.actor.role)+(t.attempt>1?' · 第 '+t.attempt+' 次':'')+'</span></div>'+
   (t.actor.requested&&t.actor.requested!==t.actor.confirmed?keyValue('要求模型',esc(t.actor.requested)):'')+
   (t.actor.requested||t.actor.confirmed?keyValue('实际模型',esc(t.actor.confirmed||'待实证')):'')
 const actor='<section class="sheet actor" data-lens="sheet">'+heading('执行信息','',button('owner','详情'+icon('ChevronRight',14),'','plain tail'))+runner+
  (sourceCard(t)?'':keyValue('确认时刻',confirmation(t)))+keyValue('记录更新',when(t.updatedAt,true))+
  (pol?keyValue('定时巡检',"<span data-policy-summary>"+esc(Collab.dailySummary(t))+"</span>"):'')+'</section>'
 return '<div class="grid dispatch-grid"><div class="facts-rail">'+first+actor+'</div>'+logPanel(t)+'</div>'
}
const receiptDate=new Intl.DateTimeFormat('zh-CN',{...dtZone,year:'numeric',month:'short',day:'numeric'})
function eventRows(rows){
 if(!rows.length)return ''
 // Group adjacent records, not all records of one attempt: a delayed receipt
 // may sit between retries. Repeat the stamp after a long screen of entries.
 let previous='',run=0
 const firstAttemptOnly=!(task()?.attempt>1)&&rows.every(e=>e.attempt===1)
 return '<ol class="timeline" aria-label="记录，最新在前">'+rows.map(e=>{
  const day=receiptDate.format(new Date(e.at)),group=day+' / '+e.attempt
  const starts=group!==previous||run===8
  if(starts){previous=group;run=0}
  run++
  const head=starts?'<div class="record-date"><time datetime="'+esc(e.at)+'">'+esc(day)+'</time>'+
   (firstAttemptOnly?'':'<span>第 '+e.attempt+' 次尝试</span>')+'</div>':''
  const detail=recordByline(e)
  const title=esc(kinds[e.kind]),key=eventKey(e)
  const line='<span class="event-pin k-'+e.kind+'">'+icon(eventGlyph[e.kind],15)+'</span>'+
   '<b>'+title+'</b><span class="record-origin">'+detail+'</span>'+when(e.at)+icon('ChevronRight',14)
  const attrs='aria-label="查看 '+esc(clock(e.at))+' 的记录详情" aria-description="'+esc(day)+'，第 '+e.attempt+' 次尝试，'+title+'，'+detail+'"'
  return '<li data-glass-item>'+head+'<div class="record-body" data-event="'+esc(key)+'">'+
   button('ticket',line,'','record-open',key,attrs)+'<p>'+esc(e.text)+'</p></div></li>'
 }).join('')+'</ol>'
}
// Snapshots arrive as immutable arrays. Cache only by identity, never retain an old session.
const receiptIndex=new WeakMap()
function logsFor(t){
 const events=state.data.events
 let index=receiptIndex.get(events)
 if(!index||index.length!==events.length){
  index={length:events.length,groups:new Map()}
  for(const e of events){
   let group=index.groups.get(e.taskId)
   if(!group)index.groups.set(e.taskId,group=[])
   group.push(e)
  }
  receiptIndex.set(events,index)
 }
 // The replay ruler reverses its own copy, not the shared sequence.
 return index.groups.get(t.id)?.slice()||[]
}
// Event objects are immutable for the lifetime of their source snapshot.
// The weak keys never keep an old user's messages, task IDs or query alive.
const receiptWords=new WeakMap()
function filteredLogs(t){
 const f=state.logs
 if(!logFacets(f))return logsFor(t)
 const query=f.q?normalized(f.q):'',attempt=f.try?Number(f.try):0
 return logsFor(t).filter(e=>{
  if(f.source&&e.source!==f.source||f.step&&e.stepId!==f.step||
    f.actor&&e.actor!==f.actor||attempt&&e.attempt!==attempt)return false
  if(f.kind&&e.kind!==f.kind&&!(f.kind==='problems'&&['error','warn','retry','recover'].includes(e.kind)))return false
  if(!query)return true
  let text=receiptWords.get(e)
  if(text===undefined){
   text=normalized(e.actor+' '+e.text+' '+kinds[e.kind])
   receiptWords.set(e,text)
  }
  return text.includes(query)
 })
}
function logResult(t,items=filteredLogs(t)){
 const f=state.logs||{limit:30}
 const hasFilter=logFacets(f)
 if(!hasFilter&&!items.length)return empty('History','尚无记录','')
 if(hasFilter&&!items.length)return '<div role="status">'+empty('Search','没有匹配记录','')+'</div>'
 if(isLeadReceipt(t,items)){
  // The summary already quotes the only update. Keep the original one tap
  // away, including attribution and source, rather than printing it twice.
  const e=items[0]
  return '<div class="single-record" data-event="'+esc(eventKey(e))+'">'+button('ticket',
   '<span><b>'+esc(kinds[e.kind])+'</b><span>'+recordByline(e)+'</span></span>'+
   '<span>'+when(e.at,true)+'<span>原始回报'+icon('ChevronRight',14)+'</span></span>',eventGlyph[e.kind],'open-record',eventKey(e),'data-event-kind="'+esc(e.kind)+'" aria-label="查看 '+esc(clock(e.at))+' 的记录详情"')+'</div>'
 }
 return eventRows(items.slice(0,f.limit))+(items.length>f.limit?button('more','更早的记录','History','secondary more','','data-lens="btn"'):'')
}
function scopeBadge(matches,total){
 if(!logFacets())return total>1?'':'<small title="最新在前">'+total+'</small>'
 return '<small title="匹配 / 全部">'+matches+' / '+total+'</small>'+
  button('clearEvents','清除','RotateCcw','plain scope-clear','','aria-label="清除筛选"')
}
function logPanel(t){
 const f=state.logs||{q:'',source:'',actor:'',kind:'',step:'',try:'',limit:30},rows=logsFor(t)
 const values=(key,labels,txt)=>[['',txt],...[...new Set(rows.map(r=>r[key]))].map(x=>[String(x),labels?labels[x]:String(x)])]
 const pickKind=values('kind',kinds,'全部类型');pickKind.splice(1,0,['problems','异常与恢复'])
 const visible=filteredLogs(t),trace=typeof traceMarkup==='function'?traceMarkup(t,visible):''
 const incident=!logFacets(f)&&typeof recentIncident==='function'?recentIncident(t):''
 const facetsTxt=typeof facetLabel==='function'?facetLabel():'更多筛选'
 const open=f.q||f.source||f.actor||f.kind||f.step||f.try||f.open||f.panel
 const quickChips=rows.length>1?'<div class="log-chips" role="group" aria-label="快捷筛选记录">'+
  [['all','全部',!f.kind&&!f.actor],['problems','异常',f.kind==='problems'],['luo','洛',f.actor==='洛'],['owner','我',f.actor==='我']].map(([k,lbl,on])=>
   button('logChip',lbl,'','log-chip'+(on?' on':''),k,'aria-pressed="'+on+'"')).join('')+'</div>':''
 const search=rows.length>1||open||state.view==='history'
  ?'<details class="receipt-tools"'+(open?' open':'')+'><summary>'+icon('ListFilter',15)+'<span>筛选</span>'+icon('ChevronDown',14)+'</summary>'+
 '<div class="log-filters"><label class="inputbox">'+icon('Search',15)+'<input id="logSearch" type="search" maxlength="140" aria-label="搜索当前任务记录" placeholder="搜索记录关键词" value="'+esc(f.q)+'"></label>'+
 pick('logKind','按事件类型筛选',pickKind,f.kind)+button('facets',facetsTxt,'ListFilter','secondary facets','','data-lens="btn" aria-expanded="'+Boolean(f.open)+'" aria-controls="facets"')+'<div id="facets" '+(f.open?'':'hidden')+'>'+pick('logSource','按来源筛选',values('source',sources,'全部来源'),f.source)+pick('logActor','按责任人筛选',values('actor',null,'全部责任人'),f.actor)+pick('logStep','按步骤筛选',[['','全部步骤'],...t.steps.map(s=>[s.id,s.name])],f.step)+
 pick('logTry','按尝试次数筛选',[['','全部尝试'],...[...new Set(rows.map(r=>r.attempt))].map(x=>[String(x),'第 '+x+' 次'])],f.try)+ '</div></div></details>':''
 const jumpLatest=visible.length>6?button('scrollLatest','跳到最新','RotateCcw','log-jump-latest','','title="回到最新一条记录"'):''
 return '<section class="sheet history" data-lens="sheet">'+
  '<div class="chronicle-heading"><h2>记录</h2><span id="logScope" role="status">'+scopeBadge(visible.length,rows.length)+'</span>'+search+'</div>'+
  quickChips+trace+incident+'<div id="eventList">'+logResult(t,visible)+'</div>'+jumpLatest+'</section>'
}
function panelMarkup(t){
 return state.view==='evidence'?'<div class="evidence-grid">'+notes(t)+'</div>':state.view==='history'?logPanel(t):summaryView(t)
}
const viewName=name=>'<span class="long-label">'+name+'</span><span class="short-label" aria-hidden="true">'+name.slice(0,2)+'</span>'
function bodyMarkup(t){
 const count=logsFor(t).length,deliv=deliveryRatio(t)
 return '<div class="view-bar"><nav class="views" data-lens-track aria-label="详情视图">'+[
  ['overview',viewName('进展与记录')+(count?'<small>'+count+'</small>':'')],
  ['evidence',viewName('交付与资源')+'<small>'+deliv+'</small>']
 ].map(([k,n])=>{
  const on=state.view===k||(k==='overview'&&state.view!=='evidence')
  return button('view',n,'','view',k,(on?'data-lens="pill" ':'')+'aria-pressed="'+on+'" data-label="'+esc(n)+'"')
 }).join('')+'</nav>'+collabEntryMarkup(t,false)+'</div><div id="viewPanel" class="view-panel">'+panelMarkup(t)+'</div>'
}
function detail(t,reused=false,thread=false){
 const nav=$('#body .views'),panel=$('#viewPanel')
 if(!reused&&nav&&panel){
  const count=logsFor(t).length,deliv=deliveryRatio(t)
  const labels={
   overview:viewName('进展与记录')+(count?'<small>'+count+'</small>':''),
   evidence:viewName('交付与资源')+'<small>'+deliv+'</small>'
  }
  nav.querySelectorAll('.view').forEach(btn=>{
   const k=btn.dataset.value,on=state.view===k||(k==='overview'&&state.view!=='evidence')
   btn.setAttribute('aria-pressed',String(on))
   if(on)btn.dataset.lens='pill';else btn.removeAttribute('data-lens')
   if(labels[k]&&btn.dataset.label!==labels[k]){
    const lens=btn.querySelector(':scope > canvas[data-glass-skip]')
    btn.innerHTML=labels[k]
    if(lens)btn.prepend(lens)
    btn.dataset.label=labels[k]
   }
  })
  const trigger=$('#body .task-collab-trigger')
  if(trigger){
   const doc=document.createElement('template');doc.innerHTML=collabEntryMarkup(t,false)
   const fresh=doc.content.firstElementChild
   if(fresh){
    const lens=trigger.querySelector(':scope > canvas[data-glass-skip]')
    for(const key of trigger.getAttributeNames())if(!fresh.hasAttribute(key)&&!['data-optics','style'].includes(key))trigger.removeAttribute(key)
    for(const key of fresh.getAttributeNames())trigger.setAttribute(key,fresh.getAttribute(key))
    trigger.replaceChildren(...fresh.childNodes)
    if(lens)trigger.prepend(lens)
   }
  }
  if(!thread)panel.innerHTML=panelMarkup(t)
 }else if(!reused){
  $('#body').innerHTML=bodyMarkup(t)
 }
 if(state.collabOpen&&typeof Collab!=='undefined'){
  if(reused)Collab.resume?.(t)
  else if(thread&&$('#taskCollab #collabDraft'))Collab.refreshPanel()
  else Collab.mountHost?.(t)
 }
 // Painting the ruler reads layout. A swipe keeps the previous optical
 // surfaces intact until the destination is at rest; do this read there.
 if(typeof Deck==='undefined'||!Deck.swiping()){
  if(state.view==='overview'||state.view==='history')paintTrace(t)
  paintGlass()
 }
}
function nil(){
 if(all().length&&state.filter!=='all'){
  const chatOn=state.mode==='live'&&document.documentElement.dataset.luoChat==='on'
  $('#nil').innerHTML='<section class="welcome" data-lens="card"><h1>'+(state.filter==='active'?'暂无进行中的任务':'暂无匹配任务')+'</h1>'+
   filterTabs(all().length,alertCount())+(triageOn()?Triage.filter():'')+'<div class="dialog-actions">'+button('clearSearch','显示全部任务','List','secondary')+(chatOn?button('homeChat','与洛对话','MessagesSquare','primary'):'')+'</div></section>'
  return
 }
 const kind=state.link
 const messages={
  loading:['LoaderCircle','正在连接','正在读取任务…'],
  auth:['LockKeyhole','需要重新验证身份','请重新登录后查看任务。'],
  denied:['ShieldCheck','此账号无权查看','请使用站点所有者账号登录。'],
  none:['Radio','等待第一条任务','数据源已连接。'],
  older:['CircleAlert','已拦截异常版本','请稍后重试或核对数据来源。'],
  bad:['CircleAlert','记录格式校验未通过','请核对数据来源。'],
  slow:['ClockAlert','读取超时','页面会自动重试。'],
  offline:['CloudOff','暂时无法连接数据源','页面会自动重试。']
 }
 const row=messages[kind]||['Inbox','没有可展示的任务','可导入脱敏快照或查看示例。']
 const auth=['auth','denied'].includes(kind)
 const cadence=' id="emptyCadence"'+(state.pause?' hidden':'')
 $('#nil').innerHTML='<section class="welcome" data-lens="card"><span class="welcome-seal">'+icon(row[0],26)+'</span><h1>'+esc(row[1])+'</h1><p'+(['slow','offline'].includes(kind)?cadence:'')+'>'+esc(row[2])+'</p>'+
 (kind==='none'?'<div class="welcome-meta">页面读取 <span id="emptyRead">'+(state.checkedAt?clock(state.checkedAt):'--:--:--')+'</span><span'+cadence+'> · 每 5 秒刷新</span></div>':'')+
 (kind==='loading'?'<div class="loading-rail" aria-label="正在检查来源"></div>':
 '<div class="dialog-actions">'+(auth&&VARIANT==='private'?'<a class="primary login-link" target="_top" href="/signin-with-chatgpt?return_to=/">重新登录</a>':'')+
 (state.mode==='live'&&kind!=='none'?button('refresh','重新读取','RefreshCw',auth?'secondary':'primary'):'')+(auth||kind==='offline'||kind==='slow'?'':button('data','数据来源','Database','secondary'))+'</div>')+'</section>'
}
