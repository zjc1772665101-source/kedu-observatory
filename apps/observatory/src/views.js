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
const alertTasks=()=>all().filter(t=>facts(t).needsAttention&&!personallyHandled(t)).sort((a,b)=>flag(a)-flag(b)||a.updatedAt.localeCompare(b.updatedAt))
const normalized=s=>s.normalize('NFKC').toLocaleLowerCase().trim()
const expanded=matchMedia('(min-width: 901px)')
const anyTag=(t,v)=>normalized([t.title,t.group,t.id,t.actor.name,t.actor.role,...t.steps.flatMap(s=>[s.name,s.actor.name])].join(' ')).includes(normalized(v))
const personalView=()=>['inbox','later','handled'].includes(state.filter)
const triageOn=()=>state.mode==='live'&&typeof Triage!=='undefined'
const personallyHandled=t=>triageOn()&&Triage.matches(t,'handled')
const listedAsDone=t=>facts(t).finished||personallyHandled(t)
const listedAsActive=t=>!facts(t).ended&&t.phase!=='failed'&&!personallyHandled(t)
const triageRow=(t,html,kind)=>triageOn()?'<div class="mark-row '+kind+'">'+html+Triage.controls(t)+'</div>':html
const visibleTasks=()=>{
 const list=all().filter(t=>(state.filter==='all'||(personalView()&&triageOn()&&Triage.matches(t,state.filter))||(state.filter==='watch'&&facts(t).needsAttention&&!personallyHandled(t))||(state.filter==='done'&&listedAsDone(t))||(state.filter==='active'&&listedAsActive(t)))&&anyTag(t,state.search))
 return state.sort==='priority'?[...list].sort((a,b)=>flag(a)-flag(b)||b.updatedAt.localeCompare(a.updatedAt)):list
}
function keyValue(label,value){return '<div class="pair"><span>'+esc(label)+'</span><div>'+value+'</div></div>'}
function heading(caption,count='',tail=''){return '<div class="section-title"><h2>'+caption+'</h2>'+(count!==''?'<span class="count">'+count+'</span>':'')+tail+'</div>'}
function modeText(){return ({sample:'示例',file:'本地快照',live:VARIANT==='qa'?'测试':'私有'})[state.mode]}
const testing=()=>state.mode==='sample'||(state.mode==='live'&&VARIANT==='qa')

function renderPulseStrip(){
 const el=$('#pulseStrip');if(!el)return
 const tasks=all()
 if(!tasks.length){el.innerHTML='';return}
 const urgent=alertTasks().length
 const charging=tasks.filter(t=>t.resources.some(r=>r.state==='active'||r.state==='releasing'||r.state==='unknown')).length
 const done=tasks.filter(t=>facts(t).finished).length
 const parts=[
  button('filter','<i></i><span>全部 '+tasks.length+'</span>','','pulse-link','all','aria-pressed="'+(state.filter==='all')+'"'),
  urgent?button('filter','<i></i><span>关注 '+urgent+'</span>','','pulse-link danger','watch','aria-pressed="'+(state.filter==='watch')+'"'):'',
  charging?button('portfolio','<i></i><span>资源 '+charging+'</span>','','pulse-link warn','cost'):'',
  done?button('filter','<i></i><span>验收 '+done+'</span>','','pulse-link ok','done','aria-pressed="'+(state.filter==='done')+'"'):''
 ].filter(Boolean)
 el.innerHTML=parts.join('<span class="pulse-sep" aria-hidden="true">·</span>')
}
function ops(){
 const feed=state.mode==='live'
 renderPulseStrip()
 $('#command').innerHTML=button('jump','快速切换 <kbd>⌘K</kbd>','Search','quick-open','','aria-label="快速切换任务与操作"')+'<span class="mast-divider" aria-hidden="true"></span>'
 $('#ops').innerHTML=button('data','<i class="status-dot" aria-hidden="true"></i><span>'+esc(modeText())+'</span>'+icon('ChevronDown',14),'','source-lens','','aria-haspopup="dialog" title="数据来源与导入"')+
 (feed?ib('refresh','立即刷新','RefreshCw','target-refresh'):'')+
 (feed&&document.documentElement.dataset.luoChat==='on'?ib('luoChat','与洛对话','MessagesSquare','studio-open'):'')+
 ib('studio','光境、自定义壁纸、ASCII 与液态玻璃工坊','Sparkles','studio-open')+
 ib('settings','快捷键与系统设置','Settings2')
}
function syncLine(){
 const d=state.data,feed=state.mode==='live',x=state.link
 const healthy=x==='ok'||x==='static'
 const health=feed?(state.pause&&['ok','loading'].includes(x)?'已暂停刷新':x==='loading'?'正在读取':x==='ok'?'已连接':x==='auth'?'未登录':x==='denied'?'无权查看':x==='none'?'已连通 · 待首条任务':x==='slow'?'请求超时':x==='older'?'已拦截异常版本':x==='bad'?'数据无效':'数据源断连'):(state.mode==='file'?'已导入':'仅供体验')
 const historical=state.mode==='file'||feed&&(state.pause||x!=='ok'||!!state.pending)
 document.documentElement.dataset.historical=historical?'yes':'no'
 const current=$('#hero .live-history');if(current)current.hidden=!historical
 const badgeEl=$('.source-lens')
 if(badgeEl){
  badgeEl.classList.toggle('trouble',(!healthy||state.pause)&&x!=='loading'&&x!=='none')
  badgeEl.setAttribute('aria-label',modeText()+' · '+health+'，打开数据来源')
  badgeEl.title=health+(feed&&state.checkedAt?'，页面上次读取 '+clock(state.checkedAt):'')+' · 数据来源'
 }
 $('#sync').innerHTML='<div class="signal"><strong>'+health+'</strong></div>'
 const notes=[]
 if(task()&&facts(task()).noMovement)notes.push((task().confirmedAt?'已收到核对心跳，但':'')+'超过 '+duration(task().staleAfter)+' 未见新增实质产出。')
 if(state.pause)notes.push('已暂停自动刷新，不会停止后台任务。')
 if(feed&&d?.tasks.length&&!healthy&&x!=='loading')notes.push(health+'，当前展示上次读取记录。'+(!state.pause?'稍后自动重试。':''))
 if(state.mode==='file')notes.push('本地快照，不会自动更新。')
 if(d&&(d.tasks.length>=80||d.events.length>=2000||state.bytes>=960000))notes.push('接近容量上限（80%），请导出留档并联系维护者切窗。')
 if(state.staleNotice&&task()&&facts(task()).stale)notes.push('当前任务的最后确认时间已超过过期阈值。')
 const html=notes.length?'<div class="warnline" data-lens="tile" data-tint="danger">'+icon('CircleAlert',17)+'<div>'+notes.map(s=>'<span>'+esc(s)+'</span>').join(' ')+'</div>'+(state.pause?button('pause','恢复','','plain'):state.mode==='file'?button('file','换文件','','plain'):state.mode==='live'?button('refresh','重试','','plain'):'')+'</div>':''
 if($('#notices').innerHTML!==html)$('#notices').innerHTML=html
 renderPulseStrip()
 changeBar();$('#scope').textContent=(testing()?'示例与沙盒数据，不代表线上任务。 ':state.mode==='file'?'仅在本页读取。 ':'私有通道 · 北京时间。')
}
function filterTabs(n,alert){
 return '<div class="tabs" id="filters" data-lens-track aria-label="任务筛选">'+[['all','全部',n],['active','进行',all().filter(listedAsActive).length],['watch','关注',alert],['done','完成',all().filter(listedAsDone).length]].map(([k,v,count])=>button('filter','<span>'+v+'</span>'+(k==='watch'&&count?'<b>'+count+'</b>':''),'','filter',k,(state.filter===k?'data-lens="pill" ':'')+'aria-pressed="'+(state.filter===k)+'" aria-label="'+v+'，'+count+' 项"')).join('')+'</div>'
}
function sidebar(compact=false){
 const n=all().length,alert=alertTasks().length
 const chatOn=state.mode==='live'&&document.documentElement.dataset.luoChat==='on'
 return '<div class="rail-top"><div class="rail-head"><h2>'+(compact?'选择任务':'任务列表')+'</h2><span class="count">'+n+'</span><div class="rail-tools">'+(chatOn?button('homeChat','与洛对话','MessagesSquare','ledger-open'):'')+button('portfolio','总览','LayoutDashboard','ledger-open')+ib('map','跨任务活动图谱','ChartNoAxesCombined','micro-plot')+'</div></div>'+
 '<div class="inputbox">'+icon('Search',15)+'<input id="taskSearch" type="search" maxlength="100" placeholder="搜索任务、执行者或代号" aria-label="搜索任务或执行者" value="'+esc(state.search)+'"><kbd>/</kbd></div>'+
 filterTabs(n,alert)+
 '<div class="sort-bar">'+(triageOn()?Triage.filter():'<span>排序方式</span>')+''+button('sort',state.sort==='priority'?'需关注优先':'最近更新','','sort-toggle','','aria-pressed="'+(state.sort==='priority')+'"')+'</div></div>'+
 '<div id="tasks">'+taskRows()+'</div>'
}
function taskRows(){
 const rows=visibleTasks()
 return (rows.length?'<div class="sr" role="status">筛选后 '+rows.length+' 个任务</div>':'')+rows.map(t=>{
  const p=t.progress,f=facts(t),title=t.title,info=shortNote(t)
  const tail=f.blocked||t.phase==='failed'||t.phase==='blocked'?info:p?(numFmt(p.made)+(p.total?' / '+numFmt(p.total):'')+' '+p.unit+(p.needsSave?' · 存 '+numFmt(p.saved):'')):(f.stale?'上次：'+phases[t.phase]:info)
  const miniBar=p&&p.total&&p.made!=null?'<span class="task-mini-bar" aria-hidden="true"><i class="m-made" style="width:'+barWidth(percent(p.made,p.total))+'"></i>'+(p.needsSave&&p.saved!=null?'<i class="m-saved" style="width:'+barWidth(percent(p.saved,p.total))+'"></i>':'')+'</span>':''
  const staleTag=f.stale&&(f.blocked||['blocked','failed'].includes(t.phase))?'<span class="task-stale-dot">· 过期</span>':''
  const cost=f.unclosed?'待释放':resourceSignal(t,true,f)
  const costTag=cost?'<span class="task-cost-pill">'+esc(cost)+'</span>':''
  return triageRow(t,button('task','<span class="task-top"><strong>'+esc(title)+'</strong>'+(state.newIds?.has(t.id)?'<b class="new-item">新</b>':'')+'<time title="记录更新于 '+full(t.updatedAt)+'">更新 <span data-age="'+t.updatedAt+'">'+age(t.updatedAt)+'</span></time></span>'+
  '<span class="task-bot">'+phaseBadge(t,f)+staleTag+'<span class="task-value" data-daily-title="'+esc(t.id)+'" data-fallback="'+esc(tail||t.actor.name)+'">'+esc(tail||t.actor.name)+'</span>'+costTag+'</span>'+miniBar,
  '','task-card'+(t.id===state.selected?' chosen':'')+(f.stale?' dusty':''),t.id,'aria-current="'+(t.id===state.selected?'true':'false')+'" title="'+esc(t.group+' / '+title+'　'+t.actor.name)+'"'),'rail-entry')
 }).join('')+(rows.length?'':empty('FolderSearch',personalView()&&triageOn()?Triage.emptyText():'没有匹配任务','试试其他关键词或恢复全部。',button('clearSearch','清除筛选','','plain')))
}
function selectedSequence(){
 const list=visibleTasks()
 return {list,index:list.findIndex(t=>t.id===state.selected)}
}
function taskRibbonMarkup(list){
 if(!list.length)return ''
 return '<div class="task-ribbon" aria-label="快捷任务切换带">'+list.map(t=>{
  const {tone,label}=phaseStatus(t)
  return button('task','<i aria-hidden="true"></i><span>'+esc(t.title)+'</span>','','ribbon-pill p-'+tone+(t.id===state.selected?' on':''),t.id,'aria-label="'+esc(t.title+'，'+label)+'" data-lens="'+(t.id===state.selected?'tile-focus':'tile')+'" aria-current="'+(t.id===state.selected?'true':'false')+'"')
 }).join('')+'</div>'
}
function styleLabel(key){
 const found=(typeof Ambient!=='undefined'?Ambient.STYLES:[]).find(([k])=>k===key)
 return found?found[1].split(' · ')[0]:key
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
 return (c.style==='auto'?'随机 · ':'')+styleLabel(eff.style)+' · '+subjectLabel(eff.subject)
}
function selection(){
 const handoff=!expanded.matches&&typeof Deck!=='undefined'&&Deck.swiping()
 const {list,index}=selectedSequence(),hidden=index<0
 const back=hidden?null:list[index-1],front=list[index+1],count=list.length
 const filtered=!!state.search||!['all','active'].includes(state.filter),several=count>1||hidden&&count
 const bar=$('#phoneNav')
 $('#selection').innerHTML=hidden||filtered&&!expanded.matches?'<div class="aside-note" data-lens="tile" data-tint="accent">'+(hidden?'当前任务不在筛选结果中。':'已筛选 '+count+' / '+all().length+' 项任务。')+button('clearSearch','显示全部','','plain')+'</div>':''
 const part=(t,dir)=>button('turn','<span>'+icon('ChevronRight',18)+'<span class="neighbour">'+(t?'<b>'+esc(t.title)+'</b>':'<b>'+(dir>0?'末项':'首项')+'</b>')+'</span></span>','','turn '+(dir>0?'forward':'back'),String(dir),'aria-label="'+(dir>0?'下一项':'上一项')+(t?'：'+esc(t.title):'')+'" title="'+(t?esc(t.title):'')+'"'+(t?'':' disabled'))
 const top=Math.min(Math.max(0,index-3),Math.max(0,count-7))
 const dots=list.slice(top,top+7).map((t,j)=>'<i class="'+(j+top===index?'here':facts(t).blocked||['failed','blocked'].includes(t.phase)?'issue':'')+'"></i>').join('')
 const pager=button(expanded.matches?'jump':'drawer','<span class="pager-line">'+icon('List',15)+'<span>'+(count?(index>=0?(index+1)+' / '+count:'筛选 '+count):'列表')+'</span></span>'+(count>1&&!state.navigated?'<span class="swipe-tip">左右滑动</span>':count>1?'<span class="pips" aria-hidden="true">'+dots+'</span>':''),'','switcher','','aria-label="切换任务，'+(index>=0?'第 '+(index+1)+' 项，共 '+count+' 项':'已筛选 '+count+' 项')+'" title="打开任务列表"')
 const urgent=alertTasks().length
 const fold='<div class="page-control '+(!several?'solo':'')+'" aria-label="切换任务" role="group" data-lens="dock">'+(several?part(back,-1):'')+pager+(several?part(front,1):'')+'</div>'
 const mobIndex='<div class="mobile-index">'+button('portfolio',state.filter==='active'?'进行 '+list.length+' 项':'全部 '+all().length+' 项','LayoutDashboard','ledger-open')+(urgent?button('alerts',urgent+' 项需关注','CircleAlert','alert-mobile'):'')+'</div>'+taskRibbonMarkup(list)
 const bookmark=button('returnTop','<strong>'+esc(task()?.title)+'</strong>'+phaseBadge(task())+icon('ChevronDown',16),'','bookmark','','aria-label="回到顶部：'+esc(task()?.title)+'" hidden')
 bar.classList.toggle('no-neighbours',!several)
 const doc=document.createElement('template')
 doc.innerHTML=mobIndex+bookmark+fold
 const current=bar.querySelector('.page-control'),incoming=doc.content.querySelector('.page-control')
 const stable=current&&current.classList.contains('solo')===incoming.classList.contains('solo')
 if(!stable){bar.replaceChildren(doc.content);centerActiveRibbon();return}
 const priorIndex=bar.querySelector('.mobile-index'),freshIndex=doc.content.querySelector('.mobile-index')
 if(!handoff||priorIndex?.textContent!==freshIndex?.textContent)priorIndex?.replaceWith(freshIndex)
 const oldRib=bar.querySelector('.task-ribbon'),newRib=doc.content.querySelector('.task-ribbon')
 if(oldRib&&newRib){
  // Preserve mounted optical surfaces and horizontal position when only the active task changes.
  const prior=[...oldRib.children],next=[...newRib.children]
  if(prior.length===next.length&&prior.every((btn,i)=>btn.dataset.value===next[i].dataset.value&&btn.textContent===next[i].textContent)){
   prior.forEach((btn,i)=>{
    const fresh=next[i]
    if(btn.ariaLabel!==fresh.ariaLabel)btn.ariaLabel=fresh.ariaLabel
    if(btn.className===fresh.className)return
    btn.className=fresh.className
    btn.dataset.lens=fresh.dataset.lens
    btn.setAttribute('aria-current',fresh.getAttribute('aria-current'))
   })
  }else oldRib.replaceWith(newRib)
 }else if(newRib)bar.querySelector('.mobile-index')?.after(newRib)
 else oldRib?.remove()
 bar.querySelector('.bookmark')?.replaceWith(doc.content.querySelector('.bookmark'))
 const oldPin=handoff?null:current.querySelector('.pips .here')?.getBoundingClientRect()
 const nextBtns=incoming.querySelectorAll('button')
 for(const [i,btn] of current.querySelectorAll('button').entries()){
  const fresh=nextBtns[i],prior=btn.querySelector('.neighbour')?.textContent
  if(btn.outerHTML===fresh.outerHTML)continue
  for(const key of btn.getAttributeNames())if(!fresh.hasAttribute(key))btn.removeAttribute(key)
  for(const key of fresh.getAttributeNames())btn.setAttribute(key,fresh.getAttribute(key))
  btn.replaceChildren(...fresh.childNodes)
  const name=btn.querySelector('.neighbour b')
  if(name&&name.textContent!==prior)Motion.enter(name,btn.classList.contains('forward')?1:-1)
 }
 current.style.removeProperty('--drag');delete current.dataset.pull;Glass.mark(current)
 const pin=current.querySelector('.pips .here')
 if(oldPin?.width&&pin){
  const dx=oldPin.left-pin.getBoundingClientRect().left
  if(Math.abs(dx)>.2&&Math.abs(dx)<70)Motion.animate(pin,[{transform:'translateX('+dx+'px) scaleX(.5)'},{transform:'translateX(0) scaleX(1)'}],235)
 }
 if(!handoff){centerActiveRibbon();updateBookmark()}
}
function centerActiveRibbon(){
 const act=$('.task-ribbon .ribbon-pill.on')
 if(!act||expanded.matches)return
 const rail=act.parentElement
 if(!rail||rail.scrollWidth<=rail.clientWidth)return
 const slot=rail.getBoundingClientRect(),item=act.getBoundingClientRect()
 const left=item.left+item.width/2-slot.left-slot.width/2
 if(Math.abs(left)>.5)rail.scrollBy({left,behavior:Glass.reduced()?'instant':'smooth'})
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
 if(!bookmarkFrame)bookmarkFrame=requestAnimationFrame(()=>{bookmarkFrame=0;updateBookmark()})
}
window.addEventListener('scroll',requestBookmark,{passive:true})
window.addEventListener('resize',requestBookmark,{passive:true})

/* Never hide genuine blocked/failed cause behind stale text! */
function shortNote(t){
 const f=facts(t),x=t.note||''
 if(f.unclosed)return t.phase==='accepted'?'内容已通过独立验收，但仍有资源未确认释放。':'任务已取消，仍未确认关联资源是否释放。'
 if(['blocked','failed'].includes(t.phase)||f.blocked){
  return x||f.blocked?.note||f.blocked?.name||logsFor(t)[0]?.text||'已报告异常，详情请核对记录。'
 }
 if(f.stale)return x?(x+'（上次为「'+phases[t.phase]+'」，超 '+duration(t.staleAfter)+' 未收到新确认）'):'上次记录为「'+phases[t.phase]+'」，超过 '+duration(t.staleAfter)+' 未收到新确认。'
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
  return ({'等待下一条有依据的检查点。':'等待下一次实证检查点，或进入「协作」主动追问。','等执行者确认，未收到回执前不当作已启动。':'等待执行者确认接单，未确认前不重复分派。','等待有依据的新状态。':'等待来源核实最新状态。','解除阻塞后核对恢复结果。':'阻塞解除后核对任务恢复检查点。','等待独立验收或本人确认。':'等待独立复核或本人签署确认。'})[t.next]||t.next||'尚未收到下一步安排。'
 }
 return t.next||'尚未收到下一步安排。'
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
 if(x>0&&x<.1)return '&lt;0.1%'
 if(x>99.99&&x<100)return '&gt;99.99%'
 const scale=x>99.9?100:10
 return numFmt(Math.round(x*scale)/scale)+'%'
}
function progressLine(t){
 const p=t.progress
 if(!p)return ''
 const f=facts(t),toggle=p.needsSave&&p.saved!=null&&p.made!=null&&!!p.total
 const second=state.reading==='saved'&&toggle,value=second?p.saved:p.made,title=second?'已保存':'已产出'
 const madePct=percent(p.made,p.total),savedPct=percent(p.saved,p.total)
 const primary=p.needsSave?savedPct:madePct
 const proportion=second?savedPct:madePct
 const other=p.needsSave?'<span class="subcount">'+(second?'已产出 '+numFmt(p.made):'已保存 '+numFmt(p.saved))+' '+esc(p.unit)+'</span>':''
 const pct=proportion===null?'':('<span class="digit">'+percentText(proportion)+'</span>')
 const meter=madePct===null?'':'<span class="meter" aria-hidden="true"><i class="bar-made" style="width:'+barWidth(madePct)+'"></i>'+(primary===null?'':'<i class="bar-primary" style="width:'+barWidth(primary)+'"></i>')+'</span>'
 const info='<span class="bar-read"><span class="readout">'+title+' <strong>'+numFmt(value)+(p.total?' / '+numFmt(p.total):'')+'</strong> '+esc(p.unit)+'</span>'+pct+other+(toggle?'<span class="toggle-hint">按'+(second?'产出':'保存')+'看</span>':'')+'</span>'+meter
 const gap=f.needsSave?'尚有 '+numFmt(p.made-p.saved)+' '+esc(p.unit)+' 已产出待落盘保存':f.waitingForProof?'尚未确认保存数量':!p.total?'总量未提供（不估算百分比）':''
 return '<div class="kpis">'+(toggle?button('reading',info,'','gauge','','aria-label="按'+title+'查看，点击切换为'+(second?'产出':'保存')+'口径"'):'<div class="countbar">'+info+'</div>')+(gap?'<small>'+gap+'</small>':'')+'</div>'
}
const taskDay=new Intl.DateTimeFormat('zh-CN',{...dtZone,dateStyle:'short'})
const confirmation=t=>t.confirmedAt?when(t.confirmedAt,true):'尚未确认'
function taskTimes(t){
 const today=taskDay.format(now())
 const stamp=x=>when(x,taskDay.format(Date.parse(x))!==today)
 if(sourceCard(t)){
  // A grant has its own per-attempt clocks. A passive record date is never either one.
  const r=typeof Collab!=='undefined'&&Collab.signal?.(t)
  const read=x=>x?stamp(x):'暂无'
  return '<span>上次确认进展 '+read(r?r.progress:t.progressAt)+'</span><span>上次检查 '+read(r?r.check:t.confirmedAt)+'</span>'
 }
 const verified=t.confirmedAt?'确认于 '+stamp(t.confirmedAt):'尚未确认'
 const detail=t.confirmedAt===t.updatedAt?'<span data-age="'+t.confirmedAt+'">'+age(t.confirmedAt)+'</span>':'记录更新于 '+stamp(t.updatedAt)
 return '<span>'+verified+'</span> <span>· '+detail+'</span>'
}
function leadMarkup(t){
 const f=facts(t),inHistory=state.mode==='file'||(state.mode==='live'&&(state.link!=='ok'||state.pause||!!state.pending))
 const next=planText(t),note=shortNote(t)
 const important=['blocked','failed'].includes(t.phase)||f.blocked
 const issue=f.blocked&&t.note&&f.blocked.note!==t.note?'<small class="block-detail">'+esc(f.blocked.name+(f.blocked.note?' · '+f.blocked.note:''))+'</small>':''
 const stalePill=f.stale?'<span class="stale-pill">'+icon('Clock3',13)+'超 '+duration(t.staleAfter)+' 未确认</span>':''
 const meta='<div class="hero-meta">'+phaseBadge(t,f)+stalePill+'<span class="live-history" '+(inHistory?'':'hidden')+'>非实时快照</span><span class="confirmed"'+(sourceCard(t)?' data-live-times="'+esc(t.id)+'"':'')+'>'+taskTimes(t)+'</span>'+(triageOn()?Triage.controls(t):'')+'</div>'
 const title='<h1>'+esc(t.title)+'</h1>'
 const desc=note?'<p class="summary'+(important?' urgent':'')+'">'+esc(note)+'</p>':''
 const tone=nextTone(t)
 const action=next
  ?'<div class="next '+tone+'"><b>'+icon('Waypoints',15)+(inHistory||f.stale?'上次计划':'下一步')+'</b><span>'+esc(next)+'</span></div>'
  :!f.ended?'':'<div class="next finished"><b>'+icon(t.phase==='cancelled'?'Square':'CircleCheck',15)+(t.phase==='cancelled'?'已结束':'已验收')+'</b><span>'+esc(t.phase==='cancelled'?'本次尝试已取消。':t.acceptance.by+' 已确认'+(t.resources.some(r=>r.mustRelease)?'，所需资源已释放。':'。'))+'</span></div>'
 const opened=state.unfolded.has(t.id)
 const unfold=button('unfold',opened?'收起全文':'展开全文','ChevronDown','plain unfold','','aria-expanded="'+opened+'" aria-controls="briefBody" '+(opened?'':'hidden'))
 return '<article class="brief hero-glass" data-lens="card" data-phase="'+t.phase+'" data-unfolded="'+opened+'"><div class="hero-content" id="briefBody">'+meta+title+desc+issue+action+unfold+focusFacts(t)+progressLine(t)+questionAction(t)+'</div></article>'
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
 if(!reused){fitBrief();requestBookmark()}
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
function runnerBlock(a){
 return '<div class="who"><div class="mono-mark">'+esc([...a.name][0])+'</div><div><strong>'+esc(a.name)+'</strong><small>'+esc(a.role||'执行者')+'</small></div></div>'+
 keyValue('要求模型',esc(a.requested||'未指定'))+keyValue('实证模型',a.confirmed?'<b>'+esc(a.confirmed)+'</b>':'<span class="muted">未证实</span>')+
 (a.proof?keyValue('依据',esc(sources[a.proof.source])+' · '+when(a.proof.at,true)):'')
}
function chain(t){
 const map=new Map(t.steps.map(s=>[s.id,s.name]))
 const taskStale=facts(t).stale
 let steps=t.steps.map(s=>{
  const dependencies=s.depends.map(id=>map.get(id)).join('、')
  const long=(now()-Date.parse(s.updatedAt)>t.staleAfter*1000||taskStale)&&!['accepted','cancelled','requested'].includes(s.phase)
  return button('step','<span class="node '+s.phase+'">'+icon(phaseGlyph[s.phase],15)+'</span><span class="step-main"><span class="step-top"><strong>'+esc(s.name)+'</strong>'+badge(long?'review':s.phase,long?phases[s.phase]+' · 已过期':undefined)+'</span>'+
  '<span class="step-meta">'+esc(s.actor.name)+(s.attempt>1?' · 第 '+s.attempt+' 次':'')+' · '+clock(s.updatedAt)+'</span>'+
  (s.note?'<span class="step-note">'+esc(s.note)+'</span>':'')+(dependencies?'<span class="deps">'+icon('GitBranch',13)+'依赖 '+esc(dependencies)+'</span>':'')+'</span>'+icon('ChevronRight',15),'','step'+(long?' is-stale':''),s.id,'data-glass-item')
 }).join('')
 return '<section class="sheet chain" data-lens="sheet">'+heading('执行步骤',t.steps.length)+
 (steps?'<div class="steps">'+steps+'</div>':empty('GitGraph','没有分步记录','此任务仅有整体状态。'))+'</section>'
}
function resources(t){
 return '<section class="sheet resources" data-lens="sheet">'+heading('资源与费用',t.resources.length)+
 (t.resources.length?t.resources.map(r=>{
  const historic=now()-Date.parse(r.at)>t.staleAfter*1000&&r.state!=='released'
  return '<div class="resource"><div class="resource-name">'+icon('Cpu',15)+'<strong>'+esc(r.name)+'</strong><span class="'+(r.state==='active'?'occupied':'')+'">'+esc(resourceStates[r.state])+'</span></div>'+
  keyValue(r.state==='released'||historic?'历史费率':'记录费率',r.rate!==null?numFmt(r.rate)+' '+esc(r.unit)+'/时':'未知')+
  keyValue('累计用量',r.used===null?'未知，未估算':numFmt(r.used)+' '+esc(r.unit))+
  keyValue('状态依据',esc(sources[r.source])+' · '+when(r.at,true))+
  (historic?'<p class="footnote caution">资源状态已过期，当前是否仍在计费未确认。</p>':'')+
  (r.state==='released'?'<p class="footnote">释放回执不等于最终账单。</p>':r.mustRelease?'<p class="footnote caution">仍需确认释放，不视为已停费。</p>':'')+'</div>'
 }).join(''):'<p class="muted inset">未接入资源记录，不代表费用为零。</p>')+'</section>'
}
function notes(t){
 const f=facts(t),p=t.progress
 const calls=[['产出',p?p.total!==null?numFmt(p.made)+' / '+numFmt(p.total)+' '+esc(p.unit):numFmt(p.made)+' '+esc(p.unit)+' · 总量未知':'无计数'],
 ['保存',f.waitingForProof?'保存数未知':p?.needsSave?'已保存 '+numFmt(p.saved)+' '+esc(p.unit)+(f.needsSave?' · 尚差 '+numFmt(p.made-p.saved)+' '+esc(p.unit):''):'未声明保存要求'],
 ...(t.milestones??[]).map(m=>[m.name,numFmt(m.count)+' / '+numFmt(m.total)+' '+esc(m.unit)]),['独立验收',t.acceptance?'已核验 · '+esc(t.acceptance.by):'尚无独立回执'],
 ['资源回收',t.resources.length?f.outstanding.length?'仍有 '+f.outstanding.length+' 项待确认':t.resources.some(r=>r.mustRelease)?'已确认释放':'无回收要求':'未接入']]
 return '<section class="sheet receipts" data-lens="sheet">'+heading('交付核对')+calls.map(x=>keyValue(...x)).join('')+
 '<div class="receipt-foot '+(f.finished?'ok':'')+'">'+icon(f.finished?'CheckCheck':'CircleDashed',16)+(f.finished?(t.resources.some(r=>r.mustRelease)?'已验收，所需回收已确认':'内容已验收，无已声明的回收要求'):f.unclosed?(t.phase==='accepted'?'已验收，资源待释放':'已取消，资源待确认'):'尚未满足完整交付条件')+'</div></section>'+
 '<section class="sheet proofs" data-lens="sheet">'+heading('证据链',t.evidence.length)+(t.evidence.length?t.evidence.map(e=>'<div class="proof" data-glass-item>'+icon('FileCheck2',16)+'<div><strong>'+esc(e.label)+'</strong><p>'+esc(e.detail)+'</p><small>'+esc(sources[e.source])+' · '+when(e.at,true)+'</small></div>'+button('proof','','ScanLine','ib inspect',e.id,'aria-label="核对证据 '+esc(e.label)+'"')+'</div>').join(''):empty('FileClock','暂无可核对证据','未接入不代表任务已失败。'))+'</section>'+resources(t)
}
function actorPanel(t){return '<section class="sheet actor" data-lens="sheet">'+heading(t.source==='monitor'&&t.actor.name==='活动记录'?'记录来源':'执行者')+runnerBlock(t.actor)+
 keyValue('来自',esc(sources[t.source]))+keyValue('任务类别',esc(t.group))+keyValue('尝试次数','第 '+t.attempt+' 次')+keyValue('最近记录',when(t.updatedAt,true))+(t.progressAt?keyValue('最近实质进展',when(t.progressAt,true)):'')+keyValue('最近核对心跳',confirmation(t))+keyValue('过期判定阈值',duration(t.staleAfter))+(t.note?keyValue('原始说明',esc(t.note)):'')+(t.next?keyValue('原定计划',esc(t.next)):'')+keyValue('任务代号','<code>'+esc(t.id)+'</code>')+'</section>'}
function summaryView(t){
 const haveSteps=t.steps.length>0
 const first=haveSteps?chain(t):''
 const runner=t.source==='monitor'&&t.actor.name==='活动记录'
  ?'<p class="muted inset">活动来源只提供任务状态，尚未确认具体执行者。</p>'
  :'<div class="mini-owner"><b>'+esc(t.actor.name)+'</b><span>'+esc(t.actor.role)+(t.attempt>1?' · 第 '+t.attempt+' 次':'')+'</span></div>'+
   (t.actor.requested||t.actor.confirmed?keyValue('实际模型',esc(t.actor.confirmed||'待实证')):'')
 const pol=typeof Collab!=='undefined'?Collab.policyFor(t.id):null
 const actor='<section class="sheet actor" data-lens="sheet">'+heading('执行信息','',button('owner','详情'+icon('ChevronRight',14),'','plain tail'))+runner+
  keyValue('确认时刻',confirmation(t))+keyValue('记录更新',when(t.updatedAt,true))+
  (pol?keyValue('定时巡检',"<span data-policy-summary>"+esc(Collab.dailySummary(t))+"</span>"):'')+'</section>'
 return '<div class="grid"><div>'+first+logPanel(t)+'</div><div class="facts-rail">'+actor+'</div></div>'
}
function eventRows(rows){
 return rows.length?'<ol class="timeline">'+rows.map(e=>'<li data-event="'+esc(eventKey(e))+'" data-glass-item><span class="event-pin k-'+e.kind+'">'+icon(eventGlyph[e.kind],15)+'</span><div><div class="event-title"><b>'+esc(kinds[e.kind])+'</b><span>'+esc(e.actor)+' · '+esc(sources[e.source])+'</span>'+when(e.at,true)+'</div><p>'+esc(e.text)+'</p><span class="attempt">第 '+e.attempt+' 次尝试</span></div>'+button('ticket','','FileText','ib inspect',eventKey(e),'aria-label="查看 '+esc(clock(e.at))+' 的记录详情"')+'</li>').join('')+'</ol>':empty('History','没有匹配记录','仅显示采集到的事件，不是执行者的完整对话。',(state.view==='overview'||state.view==='history')?button('clearEvents','清除日志筛选','','plain'):'')
}
function logsFor(t){return state.data.events.filter(e=>e.taskId===t.id)}
function filteredLogs(t){
 const f=state.logs||{q:'',source:'',actor:'',kind:'',step:'',try:'',limit:30}
 return logsFor(t).filter(e=>(!f.source||e.source===f.source)&&(!f.kind||e.kind===f.kind||(f.kind==='problems'&&['error','warn','retry','recover'].includes(e.kind)))&&(!f.step||e.stepId===f.step)&&(!f.actor||e.actor===f.actor)&&(!f.try||e.attempt===Number(f.try))&&(!f.q||normalized([e.actor,e.text,kinds[e.kind]].join(' ')).includes(normalized(f.q))))
}
function logResult(t){
 const items=filteredLogs(t),f=state.logs||{q:'',source:'',actor:'',kind:'',step:'',try:'',limit:30}
 const hasFilter=Boolean(f.q||f.source||f.kind||f.step||f.actor||f.try)
 return '<div class="found"><span role="status">共 '+items.length+' 条 · 最新在前</span>'+(hasFilter?button('clearEvents','清除筛选','RotateCcw','plain'):'')+'</div>'+eventRows(items.slice(0,f.limit))+(items.length>f.limit?button('more','更早的记录','History','secondary more','','data-lens="btn"'):'')
}
function logPanel(t){
 const f=state.logs||{q:'',source:'',actor:'',kind:'',step:'',try:'',limit:30},rows=logsFor(t)
 const values=(key,labels,txt)=>[['',txt],...[...new Set(rows.map(r=>r[key]))].map(x=>[String(x),labels?labels[x]:String(x)])]
 const pickKind=values('kind',kinds,'全部类型');pickKind.splice(1,0,['problems','异常与恢复'])
 const trace=typeof traceMarkup==='function'?traceMarkup(t):''
 const incident=!f.source&&!f.kind&&!f.actor&&!f.step&&!f.q&&!f.try&&typeof recentIncident==='function'?recentIncident(t):''
 const facetsTxt=typeof facetLabel==='function'?facetLabel():'更多筛选'
 return '<section class="sheet history" data-lens="sheet">'+trace+incident+
 '<div class="log-filters"><label class="inputbox">'+icon('Search',15)+'<input id="logSearch" type="search" maxlength="140" aria-label="搜索当前任务记录" placeholder="搜索记录关键词" value="'+esc(f.q)+'"></label>'+
 pick('logKind','按事件类型筛选',pickKind,f.kind)+button('facets',facetsTxt,'ListFilter','secondary facets','','data-lens="btn" aria-expanded="'+Boolean(f.open)+'" aria-controls="facets"')+'<div id="facets" '+(f.open?'':'hidden')+'>'+pick('logSource','按来源筛选',values('source',sources,'全部来源'),f.source)+pick('logActor','按责任人筛选',values('actor',null,'全部责任人'),f.actor)+pick('logStep','按步骤筛选',[['','全部步骤'],...t.steps.map(s=>[s.id,s.name])],f.step)+
 pick('logTry','按尝试次数筛选',[['','全部尝试'],...[...new Set(rows.map(r=>r.attempt))].map(x=>[String(x),'第 '+x+' 次'])],f.try)+'</div></div><div id="eventList">'+logResult(t)+'</div></section>'
}
function panelMarkup(t){
 if(state.view==='collab'&&typeof Collab!=='undefined')return Collab.renderPanel(t)
 return state.view==='overview'?summaryView(t):state.view==='history'?logPanel(t):'<div class="evidence-grid">'+notes(t)+'</div>'
}
function bodyMarkup(t){
 const count=logsFor(t).length
 const mCount=typeof Collab!=='undefined'?Collab.messagesFor(t.id).length:0
 const polOn=typeof Collab!=='undefined'&&Collab.policyActive(t)
 return '<nav class="views" data-lens-track aria-label="详情视图">'+[
  ['overview','进展与记录'+(count?'<small>'+count+'</small>':'')],
  ['evidence','交付与资源'],
  ['collab','协作'+(mCount?'<small>'+mCount+'</small>':'')+(polOn?'<i class="dot-unread" aria-label="已配置核查 · 近期有轮询"></i>':'')]
 ].map(([k,n])=>{
  const on=state.view===k||(k==='overview'&&state.view==='history')
  return button('view',n,'','view',k,(on?'data-lens="pill" ':'')+'aria-pressed="'+on+'" data-label="'+esc(n)+'"')
 }).join('')+'</nav><div id="viewPanel" class="view-panel">'+panelMarkup(t)+'</div>'
}
function detail(t,reused=false){
 const nav=$('#body > .views'),panel=$('#viewPanel')
 if(!reused&&nav&&panel){
  const count=logsFor(t).length
  const mCount=typeof Collab!=='undefined'?Collab.messagesFor(t.id).length:0
  const polOn=typeof Collab!=='undefined'&&Collab.policyActive(t)
  const labels={
   overview:'进展与记录'+(count?'<small>'+count+'</small>':''),
   evidence:'交付与资源',
   collab:'协作'+(mCount?'<small>'+mCount+'</small>':'')+(polOn?'<i class="dot-unread" aria-label="已配置核查 · 近期有轮询"></i>':'')
  }
  nav.querySelectorAll('.view').forEach(btn=>{
   const k=btn.dataset.value,on=state.view===k||(k==='overview'&&state.view==='history')
   btn.setAttribute('aria-pressed',String(on))
   if(on)btn.dataset.lens='pill';else btn.removeAttribute('data-lens')
   if(labels[k]&&btn.dataset.label!==labels[k]){
    const lens=btn.querySelector(':scope > canvas[data-glass-skip]')
    btn.innerHTML=labels[k]
    if(lens)btn.prepend(lens)
    btn.dataset.label=labels[k]
   }
  })
  panel.innerHTML=panelMarkup(t)
 }else if(!reused){
  $('#body').innerHTML=bodyMarkup(t)
 }
 if(state.view==='overview'||state.view==='history')paintTrace(t)
 if(typeof Deck==='undefined'||!Deck.swiping())paintGlass()
}
function nil(){
 if(all().length&&state.filter!=='all'){
  const chatOn=state.mode==='live'&&document.documentElement.dataset.luoChat==='on'
  $('#nil').innerHTML='<section class="welcome" data-lens="card"><h1>'+(state.filter==='active'?'暂无进行中的任务':'暂无匹配任务')+'</h1>'+
   filterTabs(all().length,alertTasks().length)+(triageOn()?Triage.filter():'')+'<div class="dialog-actions">'+button('clearSearch','显示全部任务','List','secondary')+(chatOn?button('homeChat','与洛对话','MessagesSquare','primary'):'')+'</div></section>'
  return
 }
 const kind=state.link
 const messages={
  loading:['LoaderCircle','正在连接私有数据源','仅请求同源校验记录，不读取聊天或凭据。'],
  auth:['LockKeyhole','需要重新验证身份','已立即清除先前私有数据与草稿。请从原私有入口重新进入。'],
  denied:['ShieldCheck','此账号无权查看','已清除先前数据。请使用站点所有者身份重新打开。'],
  none:['Radio','已连通 · 等待首条任务检查点','私有数据源已就绪，尚无任务上报。新任务收到首条检查点后将自动出现。'],
  bad:['CircleAlert','记录格式校验未通过','已保护现有视图，未使用无效快照。'],
  slow:['ClockAlert','读取响应超时','本页会自动重试，不影响后台任务执行。'],
  offline:['CloudOff','暂时无法连接数据源','尚未取得可用快照。请检查网络后重试。']
 }
 const row=messages[kind]||['Inbox','没有可展示的任务','可以切换至示例体验，或导入已脱敏的本地快照。']
 const auth=['auth','denied'].includes(kind)
 $('#nil').innerHTML='<section class="welcome" data-lens="card"><span class="welcome-seal">'+icon(row[0],26)+'</span><h1>'+esc(row[1])+'</h1><p>'+esc(row[2])+'</p>'+
 (kind==='none'?'<div class="welcome-meta">已核对 '+(state.checkedAt?clock(state.checkedAt):'--:--:--')+' · 每 5 秒自动检查</div><ol><li>协调方提交首条已核对检查点后，任务自动出现在此工作台。</li><li>支持保存问询和核查规则。收到答复需要只读协调方接入。</li><li>想先体验液态玻璃折射与自然动态 ASCII？点击下方打开示例。</li></ol>':'')+
 (kind==='loading'?'<div class="loading-rail" aria-label="正在检查来源"></div>':
 '<div class="dialog-actions">'+(auth&&VARIANT==='private'?'<a class="primary login-link" target="_top" href="/signin-with-chatgpt?return_to=/">重新登录</a>':'')+
 (state.mode==='live'?button('refresh','重新读取','RefreshCw',auth?'secondary':'primary'):'')+button('data','选择数据 / 示例','Database','secondary')+'</div>')+'</section>'
}
