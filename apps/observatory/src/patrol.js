/* Observation map: event count, not task completion, money or wall time.
 * Short hourly windows are relative to a fixed visible instant, not a clock
 * silently moving the band beneath the reader's finger. */
const observationWindow={span:'day',at:0,cursor:null,page:24,tape:null,alerts:false,back:null}
function windowClock(){
 return Math.min(now(),state.mode==='file'&&state.data?Date.parse(state.data.observedAt):Infinity)
}
function cluster(span='day',at=windowClock()){
 const history=state.data?.events||[]
 const width=24,label=span==='hour'?'近 1 小时':span==='day'?'近 24 小时':span==='week'?'近 7 天':'全部记录'
 const amount=span==='hour'?3600000:span==='day'?86400000:span==='week'?604800000:
  Math.max(1000,at-history.reduce((x,e)=>Math.min(x,Date.parse(e.at)),at))
 const begin=at-amount,step=amount/width
 const bins=Array.from({length:width},(_,i)=>({start:Math.ceil(begin+step*i),end:Math.ceil(begin+step*(i+1))-(i===width-1?0:1),events:[],problem:0}))
 let count=0,problem=0
 for(const e of history){
  const time=Date.parse(e.at);if(time<begin||time>at)continue
  const bucket=bins[Math.min(width-1,Math.floor((time-begin)/step))]
  bucket.events.push(e);count++
  if(mapIssue(e)){bucket.problem++;problem++}
 }
 return {at,label,begin,bins,history,step,count,problem,rows:bins.slice().reverse().flatMap(b=>b.events),peak:Math.max(1,...bins.map(x=>x.events.length))}
}
function mapIssue(e){return e.kind==='warn'||e.kind==='error'}
function indexArt(tape){
 return tape.bins.map(({events,problem},i)=>{
  const k=events.length,amount=k?Math.max(.112,k/tape.peak):0
  const style='--level:'+amount.toFixed(4)+';--warning:'+(k?problem/k:0).toFixed(4)+';--i:'+i
  return '<span class="hour-bar'+(problem?' issue':k?'':' gap')+'" style="'+style+'"><i></i></span>'
 }).join('')
}
function defaultCluster(at=windowClock()){
 const tape=cluster('day',at)
 if(tape.count>1&&tape.bins.at(-1).events.length===tape.count)return {span:'hour',tape:cluster('hour',at)}
 if(tape.count===0&&tape.history.length)return {span:'all',tape:cluster('all',at)}
 return {span:'day',tape}
}
function mapByline(){
 if(state.mode==='sample')return '示例'
 if(state.mode==='file')return '本地快照'
 if(state.link!=='ok')return state.link==='offline'?'已断连':state.link==='slow'?'请求超时':'上次记录'
 return state.pause?'暂停刷新':state.pending?'有更新':modeText()
}
function syncMapByline(){
 const n=popup.querySelector('.map-source')
 if(!n)return
 const text=mapByline()
 if(n.textContent!==text)n.textContent=text
}
function openMap(scope,change=false){
 if(!state.data?.tasks.length)return
 const m=observationWindow
 if(!change){
  const ledger=state.modal==='portfolio'?popup.querySelector('.ledger'):null
  m.back=ledger?{scope:ledger.dataset.scope,top:ledger.scrollTop}:null
  m.at=windowClock();m.alerts=false
 }
 const {span,tape}=change?{span:scope,tape:cluster(scope,m.at)}:defaultCluster(m.at)
 m.span=span;m.cursor=null;m.page=24
 const tabs=[['hour','1 小时'],['day','24 小时'],['week','7 天'],['all','全部']].map(([k,v])=>button('scope',v.replace('小时','<span>小时</span>'),'','scope-tab',k,'aria-pressed="'+(k===span)+'"'+(k===span?' data-lens="pill"':''))).join('')
 const tools='<span class="map-source" role="status">'+esc(mapByline())+'</span>'+button('mapBack','总览','LayoutDashboard','board-map','','aria-label="返回任务总览"')
 const flag=button('mapAlerts','<span>'+numFmt(tape.problem)+' 条异常或提醒</span><i aria-hidden="true">×</i>','CircleAlert','atlas-flag','','id="mapAlerts" aria-pressed="'+m.alerts+'" aria-controls="mapList"'+(tape.problem||m.alerts?'':' hidden'))
 const bars='<div class="beat-chart" aria-hidden="true">'+indexArt(tape)+'</div>'
 const label='左右选时段，回车选中当前格，Esc 返回全部。柱高为记录数，菱形标出异常或提醒。'
 dialog('活动图谱','<div class="scope-row"><div class="scope-tabs" data-lens-track>'+tabs+'</div></div>'+
 '<section class="atlas"><div class="atlas-top"><span><strong>'+numFmt(tape.count)+'</strong> 条记录</span>'+flag+'</div>'+
 '<div class="atlas-tray">'+bars+'<div id="bead" aria-hidden="true" hidden></div><input id="sweepTime" type="range" min="0" max="23" step="1" value="23" aria-label="选择记录时间段" aria-describedby="mapHint" aria-controls="mapList"></div>'+
 '<div class="edge"><span>'+short(tape.begin)+'</span><span>'+(state.mode==='file'?'文件截至 ':'截至 ')+short(tape.at)+'</span></div><span id="mapHint" class="sr">'+label+'</span></section>'+
 '<div class="atlas-caption"><span id="mapLabel" role="status" aria-live="polite" aria-atomic="true"></span>'+button('allSlots','全部时段','RotateCcw','plain','','hidden id="allSlots"')+'</div>'+
 '<div id="mapList"></div>','map',false,tools)
 popup.classList.add('atlas-pop')
 mapEntries(tape)
 if(change)popup.querySelector('.scope-tab[aria-pressed=true]')?.focus({preventScroll:true})
}
function returnToBoard(){
 const back=observationWindow.back
 showPortfolio(back?.scope||'all')
 const ledger=popup.querySelector('.ledger')
 if(ledger&&back)ledger.scrollTop=back.top
}
function mapAlerts(){
 const m=observationWindow
 m.alerts=!m.alerts;m.page=24
 mapEntries()
}
function mapRow(e,table){
 const issue=mapIssue(e)?'<b class="k-'+e.kind+'">'+(e.kind==='warn'?'提醒':'异常')+'</b> · ':''
 const actor='<small>'+issue+esc(e.actor)+' · '+when(e.at,true)+'</small>'
 return button('mapEvent','<span class="event-pin k-'+e.kind+'">'+icon(eventGlyph[e.kind],15)+'</span><span class="ribbon-data"><strong>'+esc(table.get(e.taskId)?.title)+'</strong><span>'+esc(e.text)+'</span>'+actor+'</span>'+icon('ChevronRight',15),'','ribbon-row',eventKey(e))
}
function selectedPeriod(b,tape){
 const first=short(b.start),end=short(b.end),day=short(tape.at).slice(0,6)
 if(first.slice(0,6)!==end.slice(0,6))return first+' – '+end
 return (first.slice(0,6)===day?first.slice(6):first)+' – '+end.slice(6)
}
function mapEntries(tape=observationWindow.tape){
 const m=observationWindow,sel=m.cursor
 // All seeks use one opened interval. New source identity invalidates the old bins.
 if(!tape||tape.history!==state.data?.events)tape=cluster(m.span,m.at)
 m.tape=tape
 const b=sel==null?null:tape.bins[sel]
 const matches=b?b.events:tape.rows
 const rows=m.alerts?matches.filter(mapIssue):matches
 const caption=b?selectedPeriod(b,tape):new Set(rows.map(e=>e.taskId)).size+' 项任务'
 const count=rows.length+' 条'+(m.alerts?'异常或提醒':'')
 const title=b?caption+' · '+rows.length+' 条':rows.length?caption+' · 拖动选时段':tape.label
 $('#mapLabel').textContent=title
 $('#sweepTime').setAttribute('aria-valuetext',(b?short(b.start)+' 至 '+short(b.end):tape.label)+'，'+count)
 $('#mapAlerts').setAttribute('aria-pressed',String(m.alerts))
 $('#allSlots').hidden=!b
 $('#bead').hidden=!b
 if(b)$('#bead').style.left=((sel+.5)/24*100)+'%'
 $$('.hour-bar').forEach((el,i)=>{el.classList.toggle('chosen',sel===i);el.classList.toggle('idle',sel!=null&&sel!==i)})
 const table=new Map(all().map(t=>[t.id,t]))
 const list=rows.slice(0,m.page).map(e=>mapRow(e,table)).join('')
 const content=$('#mapList')
 content.innerHTML=(list||empty(m.alerts?'CircleAlert':'Clock3',m.alerts?'这段时间没有异常或提醒':'这段时间没有记录',b?'拖动查看其他时段。':''))+
  (rows.length>m.page?button('mapMore','再看 '+Math.min(24,rows.length-m.page)+' 条','ChevronDown','secondary ribbon-more'):'')
 if(m.page===24)content.scrollTop=0
 if(typeof paintGlass==='function')paintGlass()
}
function jumpSlot(i){
 const input=$('#sweepTime')
 if(!input)return
 const m=observationWindow
 if(m.cursor===i&&m.tape&&m.tape.history===state.data?.events)return
 m.cursor=i;m.page=24
 input.value=i??23
 mapEntries()
 if(i!==null)Motion.animate($('#bead'),[{transform:'translateX(-50%) scale(.78,.97)'},{transform:'translateX(-50%) scale(1)'}],135)
}
function mapEvent(id){
 const event=state.data?.events.find(e=>eventKey(e)===id)
 if(!event)return
 choose(event.taskId,{immediate:true})
 // Selecting a task restores its own saved query and ruler. A receipt outside
 // that query is a peek, not permission to silently move the reading head.
 const rows=filteredLogs(task()),index=rows.findIndex(e=>eventKey(e)===id)
 if(index>=0)state.cursor=index?id:''
 view('history')
 showTicket(id)
 lastFocus=$('#eventPeek')||$('.view[aria-pressed=true]');originAction='traceOpen'
}
let dragSlip=null,drawerSettle=null,ignoreDrawerClick=false
function clearSlip(animate=false){
 if(drawerSettle){const old=drawerSettle;drawerSettle=null;old.cancel()}
 if(!dragSlip)return
 const {id,dist,axis,sign,drawer}=dragSlip
 dragSlip=null
 try{if(popup.hasPointerCapture(id))popup.releasePointerCapture(id)}catch{}
 if(drawer){
  popup.style.removeProperty('translate')
  if(animate&&dist>1)drawerSettle=Motion.animate(popup,[{translate:-dist+'px'},{translate:'0px'}],175)
  return
 }
 popup.style.removeProperty('transform')
 if(animate&&dist>1)Motion.animate(popup,[{transform:'translate'+axis+'('+(dist*sign)+'px)'},{transform:'translate'+axis+'(0)'}],235)
}
// A tap still belongs to the task row. Don't capture before a directional
// decision: both the long queue and the short-screen sheet scroll vertically.
popup.addEventListener('pointerdown',e=>{
 if(dragSlip?.drawer&&dragSlip.id!==e.pointerId){ignoreDrawerClick=true;clearSlip(true);return}
 ignoreDrawerClick=false
 if(e.button!==0||e.isPrimary===false||!popup.matches('.slip,.drawer'))return
 if(popup.matches('.drawer')){
  if(!popup.open||e.target===popup||e.target.closest('input,select,textarea,a,[contenteditable],.inputbox,[data-lens-track],button:not(.task-card)'))return
  clearSlip()
  dragSlip={drawer:true,id:e.pointerId,x:e.clientX,y:e.clientY,time:e.timeStamp,width:popup.clientWidth,dist:0}
  return
 }
 if(!e.target.closest('.dialog-head')||e.target.closest('button,a,input,select'))return
 const axis=innerWidth>520?'X':'Y'
 clearSlip();dragSlip={axis,sign:1,id:e.pointerId,c:axis==='Y'?e.clientY:e.clientX,dist:0}
 try{popup.setPointerCapture(e.pointerId)}catch{}
})
function followDrawer(e,d){
 const x=d.x-e.clientX,y=Math.abs(e.clientY-d.y)
 if(!d.locked){
  if(Math.max(Math.abs(x),y)<9)return
  ignoreDrawerClick=true
  if(x<y*1.22||x<=0){clearSlip();return}
  d.locked=true
  // Wait for the lock to avoid stealing an ordinary tap or focusing a
  // different row when the finger finishes over its neighbour.
  if(e.type==='pointermove')try{popup.setPointerCapture(d.id)}catch{}
 }
 d.dist=Math.min(d.width,Math.max(0,x))
 if(!Glass.reduced())popup.style.translate=-d.dist+'px'
}
popup.addEventListener('pointermove',e=>{
 if(e.pointerId!==dragSlip?.id)return
 const d=dragSlip
 if(d.drawer){followDrawer(e,d);return}
 const k=(d.axis==='Y'?e.clientY:e.clientX)-d.c
 d.dist=Math.max(0,k*d.sign)
 if(!Glass.reduced())popup.style.transform='translate'+d.axis+'('+(d.sign*Math.min(d.dist,160))+'px)'
})
for(const kind of ['pointercancel','lostpointercapture','pointerup'])popup.addEventListener(kind,e=>{
 if(e.pointerId!==dragSlip?.id||kind==='lostpointercapture'&&e.target!==popup)return
 const d=dragSlip
 if(d.drawer){
  if(kind==='pointerup')followDrawer(e,d)
  if(!dragSlip)return
  const flick=d.dist>=30&&d.dist>=.42*Math.max(1,e.timeStamp-d.time)
  const close=kind==='pointerup'&&d.locked&&(flick||d.dist>=Math.min(74,Math.max(44,d.width*.18)))
  clearSlip(!close)
  if(!close)return
  const exit=Motion.animate(popup,[{translate:-d.dist+'px'},{translate:-d.width+'px'}],165,{fill:'forwards',easing:'cubic-bezier(.25,.7,.3,1)'})
  if(!exit){dismiss();return}
  drawerSettle=exit
  const done=()=>{if(drawerSettle===exit&&popup.open&&state.modal==='drawer')dismiss()}
  exit.finished.then(done,done)
  return
 }
 const commit=kind==='pointerup'&&d.dist>=72
 clearSlip(!commit)
 if(commit)dismiss()
})
popup.addEventListener('click',e=>{
 if(!ignoreDrawerClick||!e.detail||!popup.matches('.drawer'))return
 e.preventDefault();e.stopImmediatePropagation()
},true)
$('#popup').addEventListener('pointerdown',e=>{
 if(e.target.id==='sweepTime'){
  const r=e.target.getBoundingClientRect()
  if(r.width)jumpSlot(Math.max(0,Math.min(23,Math.floor((e.clientX-r.left)*24/r.width))))
 }
})
const savedTheme=safePrefs.get('theme')
theme(savedTheme)
if(typeof Ambient!=='undefined'&&typeof Glass!=='undefined')Glass.applyPhysics(Ambient.getConfig().glassPhysics)
motion(safePrefs.get('motion')==='1')
if(VARIANT==='offline')sample();else startLive()
Glass.sync()
requestAnimationFrame(()=>{if(!document.hidden){Glass.sync();Glass.refresh()}})
