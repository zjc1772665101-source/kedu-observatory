/* Observation map: event count, not task completion, money or wall time.
 * Short hourly windows are relative to a fixed visible instant, not a clock
 * silently moving the band beneath the reader's finger. */
const observationWindow={span:'day',at:0,cursor:null,page:24,tape:null}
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
  if(['warn','error'].includes(e.kind)){bucket.problem++;problem++}
 }
 return {at,label,begin,bins,history,step,count,problem,peak:Math.max(1,...bins.map(x=>x.events.length))}
}
function indexArt(tape,mini=false){
 return tape.bins.map(({events,problem},i)=>{
  const k=events.length,amount=k?Math.max(.085,k/tape.peak):0
  const style='--level:'+amount.toFixed(4)+';--warning:'+(k?problem/k:0).toFixed(4)+';--i:'+i
  if(mini)return '<i'+(k?' class="'+(problem?'warn':'set')+'"':'')+' style="'+style+'"></i>'
  const caption=short(tape.bins[i].start)+' 至 '+short(tape.bins[i].end)+'，'+k+' 条记录，'+problem+' 条提醒或错误'
  return '<button class="hour-bar" type="button" tabindex="-1" aria-hidden="true" data-action="slot" data-value="'+i+'" style="'+style+'" title="'+esc(caption)+'"><i></i></button>'
 }).join('')
}
function defaultCluster(at=windowClock()){
 const tape=cluster('day',at)
 if(tape.count>1&&tape.bins.at(-1).events.length===tape.count)return {span:'hour',tape:cluster('hour',at)}
 if(tape.count===0&&tape.history.length)return {span:'all',tape:cluster('all',at)}
 return {span:'day',tape}
}
function openMap(scope,change=false){
 if(!state.data?.tasks.length)return
 const m=observationWindow
 if(!change)m.at=windowClock()
 const {span,tape}=change?{span:scope,tape:cluster(scope,m.at)}:defaultCluster(m.at)
 m.span=span;m.cursor=null;m.page=24
 const bars='<div class="beat-chart" aria-hidden="true">'+indexArt(tape)+'</div>'
 const tabs=[['hour','1 小时'],['day','24 小时'],['week','7 天'],['all','全部']].map(([k,v])=>button('scope',v,'','scope-tab',k,'aria-pressed="'+(k===span)+'"'+(k===span?' data-lens="pill"':''))).join('')
 const emptyLabel=tape.count?'按时间查看跨任务记录':'这段时间没有记录'
 dialog('活动图谱','<div class="scope-row"><div class="scope-tabs" data-lens-track>'+tabs+'</div>'+button('portfolio','全景','LayoutDashboard','plain')+'</div>'+
 '<section class="atlas"><div class="atlas-top"><span>'+tape.label+'</span><strong>'+numFmt(tape.count)+'<small> 条</small></strong><span class="atlas-flag">'+icon('CircleAlert',15)+' '+tape.problem+' 次异常或提醒</span></div>'+
 '<div class="atlas-tray">'+bars+'<div id="bead" aria-hidden="true" hidden></div><input id="sweepTime" type="range" min="0" max="23" step="1" value="23" aria-label="选择记录时间段，按左右箭头调整，Esc 返回全部"></div>'+
 '<div class="edge"><span>'+short(tape.begin)+'</span><span>'+short(tape.at)+'</span></div></section>'+
 '<div class="atlas-caption"><span id="mapLabel" aria-live="polite">'+emptyLabel+'</span>'+button('allSlots','取消时段','RotateCcw','plain','','hidden id="allSlots"')+'</div>'+
 '<div id="mapList"></div><div class="atlas-fineprint">每格为等长时段。高度按记录总数，赤红色为异常和提醒。图谱冻结在打开时刻，不代表工作量。'+(state.mode==='file'?'仅为导入时的历史。':'')+'</div>','map')
 popup.classList.add('atlas-pop')
 mapEntries(tape)
 if(change)popup.querySelector('.scope-tab[aria-pressed=true]')?.focus({preventScroll:true})
}
function mapEntries(tape=observationWindow.tape){
 const m=observationWindow,sel=m.cursor
 // Dialog and data changes drop this reference. Moving the cursor only reads its bins.
 if(!tape||tape.history!==state.data?.events)tape=cluster(m.span,m.at)
 m.tape=tape
 const b=sel==null?null:tape.bins[sel]
 const rows=b?b.events:tape.bins.slice().reverse().flatMap(bin=>bin.events)
 const title=b?short(b.start)+' 至 '+short(b.end)+' · '+rows.length+' 条':tape.label+' · '+new Set(rows.map(e=>e.taskId)).size+' 个任务'
 $('#mapLabel').textContent=title
 $('#sweepTime').setAttribute('aria-valuetext',title)
 $('#allSlots').hidden=!b
 $('#bead').hidden=!b
 if(b)$('#bead').style.left=((sel+.5)/24*100)+'%'
 $$('.hour-bar').forEach((el,i)=>{el.classList.toggle('chosen',sel===i);el.classList.toggle('idle',sel!=null&&sel!==i)})
 const table=new Map(all().map(t=>[t.id,t]))
 const list=rows.slice(0,m.page).map(e=>button('mapEvent','<span class="event-pin k-'+e.kind+'">'+icon(eventGlyph[e.kind],15)+'</span><span><strong>'+esc(table.get(e.taskId)?.title)+'</strong><span>'+esc(e.text)+'</span><small>'+esc(e.actor)+' · '+when(e.at,true)+'</small></span>'+icon('ScanLine',15),'','ribbon-row',eventKey(e))).join('')
 $('#mapList').innerHTML=(list||empty('Clock3','这段时间没有记录','拖动时间窗或切换范围。没有记录不代表任务停下。'))+
  (rows.length>m.page?button('mapMore','再看 '+Math.min(24,rows.length-m.page)+' 条','ChevronDown','secondary ribbon-more'):'')
 if(typeof paintGlass==='function')paintGlass()
}
function jumpSlot(i){
 if(!$('#sweepTime'))return
 const m=observationWindow
 m.cursor=i;m.page=24
 if(i!==null)$('#sweepTime').value=i
 mapEntries()
 if(i!==null)Motion.animate($('#bead'),[{transform:'translateX(-50%) scale(.75,1.03)'},{transform:'translateX(-50%) scale(1.06,.97)'},{transform:'translateX(-50%) scale(1)'}],210)
}
function mapEvent(id){
 const event=state.data?.events.find(e=>eventKey(e)===id)
 if(!event)return
 choose(event.taskId,{immediate:true});view('history');state.cursor=id
 const r=$('#reel')
 if(r){const rows=logsFor(task());r.value=rows.length-1-rows.findIndex(e=>eventKey(e)===id);updateTrace()}
 showTicket(id)
 lastFocus=$('#eventPeek');originAction='traceOpen'
}
let dragSlip=null
function clearSlip(animate=false){
 if(!dragSlip)return
 const {id,dist,axis,sign}=dragSlip
 dragSlip=null
 try{if(popup.hasPointerCapture(id))popup.releasePointerCapture(id)}catch{}
 popup.style.removeProperty('transform')
 if(animate&&dist>1)Motion.animate(popup,[{transform:'translate'+axis+'('+(dist*sign)+'px)'},{transform:'translate'+axis+'(0)'}],235)
}
popup.addEventListener('pointerdown',e=>{
 if(e.button!==0||e.isPrimary===false||!e.target.closest('.dialog-head')||e.target.closest('button,a,input,select'))return
 if(!popup.matches('.slip,.drawer'))return
 const axis=popup.matches('.drawer')||innerWidth>520?'X':'Y'
 clearSlip();dragSlip={axis,sign:popup.matches('.drawer')?-1:1,id:e.pointerId,c:axis==='Y'?e.clientY:e.clientX,dist:0}
 try{popup.setPointerCapture(e.pointerId)}catch{}
})
popup.addEventListener('pointermove',e=>{
 if(e.pointerId!==dragSlip?.id)return
 const d=dragSlip,k=(d.axis==='Y'?e.clientY:e.clientX)-d.c
 d.dist=Math.max(0,k*d.sign)
 if(!Glass.reduced())popup.style.transform='translate'+d.axis+'('+(d.sign*Math.min(d.dist,160))+'px)'
})
for(const kind of ['pointercancel','lostpointercapture','pointerup'])popup.addEventListener(kind,e=>{
 if(e.pointerId!==dragSlip?.id)return
 const commit=kind==='pointerup'&&dragSlip.dist>=72
 clearSlip(!commit)
 if(commit)dismiss()
})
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
