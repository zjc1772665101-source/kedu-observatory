/* The physical ruler shows ordinal receipts, never inferred percentages.
   Controls use native range/click/keyboard semantics, with an expanding Liquid Glass crystal loupe on top. */
function eventInk(kind){
 const n=isDarkPalette(document.documentElement.dataset.theme)
 return ['error','warn','retry'].includes(kind)?(n?'#cd7f6f':'#a54d3e'):['recover','verify','release','persist','progress'].includes(kind)?(n?'#7bb5a2':'#3d7a6a'):(n?'#c89d68':'#9a6b38')
}
function peekCaption(e){
 return '<span class="peek-stamp k-'+e.kind+'">'+when(e.at)+' <b>'+esc(kinds[e.kind])+'</b></span><span class="peek-text">'+esc(e.text)+'</span>'+icon('ScanLine',15)
}
const traceRecords=new WeakMap()
function traceFrac(rows,revIndex){
 const n=rows.length
 if(n<=1)return .5
 const tMin=Date.parse(rows[n-1].at),tMax=Date.parse(rows[0].at),span=tMax-tMin
 if(Number.isFinite(span)&&span>0){
  const cur=Date.parse(rows[revIndex].at)
  if(Number.isFinite(cur))return Math.max(0,Math.min(1,(cur-tMin)/span))
 }
 return (n-revIndex-1)/(n-1)
}
function traceMarkup(t,rows=filteredLogs(t)){
 if(rows.length<2)return ''
 const select=rows.findIndex(e=>eventKey(e)===state.cursor)
 const idx=select<0?rows.length-1:rows.length-1-select
 const rev=rows.length-1-idx
 const e=rows[rev],latest=idx===rows.length-1
 const pos=traceFrac(rows,rev)
 return '<div class="trace" data-lens="tile"><div class="trace-head"><b>'+icon('AudioLines',15)+'<span class="trace-label">'+(logFacets()?'筛选时间轴':'时间轴回看')+'</span></b><span class="trace-pos"><span id="traceIndex">'+(idx+1)+' / '+rows.length+'</span><span id="tracePhase"> · '+(latest?'最新':'历史')+'</span></span>'+
 button('latest','<span>最新</span>','RotateCcw','trace-new','','id="traceNew" aria-label="回到最新"'+(latest?' hidden':''))+'</div>'+
 '<div class="ruler"><canvas class="ruler-art" aria-hidden="true"></canvas><div class="ruler-thumb" style="left:'+(pos*100)+'%" data-lens="trace" data-active="0" aria-hidden="true"></div>'+
 '<input type="range" id="reel" aria-label="按时间回放记录，左右键切换，回车查看详情" min="0" max="'+(rows.length-1)+'" value="'+idx+'" step="1"></div>'+
 '<div class="trace-span" aria-hidden="true"><span>'+esc(short(rows[rows.length-1].at))+'</span><span>'+esc(short(rows[0].at))+'</span></div>'+
 '<button type="button" data-action="traceOpen" class="read-head" id="eventPeek" data-value="'+esc(eventKey(e))+'" aria-label="展开所选记录"'+(latest&&!logFacets()?' hidden':'')+'>'+peekCaption(e)+'</button></div>'
}
function paintTrace(t,items){
 const track=$('.ruler-art'),r=$('#reel')
 if(!track||!r)return
 const rows=items||filteredLogs(t)
 traceRecords.set(r,rows)
 const cx=track.getContext('2d'),w=Math.round(track.clientWidth),h=Math.round(track.clientHeight)
 if(cx&&w&&h){
  const scale=Math.min(2,window.devicePixelRatio||1);track.width=w*scale;track.height=h*scale;cx.scale(scale,scale)
  const dark=isDarkPalette(document.documentElement.dataset.theme)
  const count=Math.max(12,Math.round(w/8))
  for(let i=0;i<=count;i++){
   cx.fillStyle=i%5===0?(dark?'rgba(200,157,104,0.34)':'rgba(154,107,56,0.34)'):(dark?'rgba(246,238,224,0.12)':'rgba(68,58,46,0.12)')
   cx.fillRect(i*w/count,h/2-(i%5===0?6:3),1,i%5===0?12:6)
  }
  cx.fillStyle=dark?'rgba(246,238,224,0.20)':'rgba(68,58,46,0.18)';cx.fillRect(0,h/2,w,1)
  rows.forEach((e,i)=>{
   const x=3+(w-6)*traceFrac(rows,i)
   const k=['error','warn','recover','retry','verify','release'].includes(e.kind)?12:e.kind==='persist'?7:9
   cx.fillStyle=eventInk(e.kind);cx.fillRect(x-1.4,h/2-k,2.8,k*2)
  })
 }
 updateTrace(false)
}
function updateTrace(interact=true){
 const r=$('#reel');if(!r||!task())return
 const rows=traceRecords.get(r)||filteredLogs(task()),i=Number(r.value),rev=rows.length-i-1,e=rows[rev]
 if(!e)return
 const pos=traceFrac(rows,rev)
 if(interact)state.cursor=rev?eventKey(e):''
 const thumb=$('.ruler-thumb');if(!thumb)return
 thumb.style.left=pos*100+'%'
 const peek=$('#eventPeek')
 r.setAttribute('aria-valuetext',(i+1)+' / '+rows.length+' · '+full(e.at)+' · '+kinds[e.kind]+'，'+e.text)
 $('#traceIndex').textContent=(i+1)+' / '+rows.length
 $('#tracePhase').textContent=rev?' · 历史':' · 最新'
 // The list itself already opens with the latest report. Once scrubbing,
 // keep the chosen receipt visible for the whole run, including its end.
 if(interact||rev)peek.hidden=false
 $('#traceNew').hidden=!rev
 if(peek.dataset.value!==eventKey(e)){
  peek.innerHTML=peekCaption(e);peek.dataset.value=eventKey(e)
 }
 if(interact){Glass.mark(thumb);if(!Glass.reduced())Motion.animate(peek.querySelector('.peek-stamp'),[{opacity:.48,transform:'translateY(4px)'},{opacity:1,transform:'none'}],150)}
}
// Expand liquid glass loupe while holding/dragging the trace scrubber
document.addEventListener('pointerdown',e=>{
 if(e.target.id==='reel'){const th=$('.ruler-thumb');if(th){th.dataset.active='1';Glass.mark(th)}}
},{passive:true})
for(const ev of ['pointerup','pointercancel']){
 document.addEventListener(ev,()=>{const th=$('.ruler-thumb[data-active="1"]');if(th){th.dataset.active='0';Glass.mark(th)}},{passive:true})
}
function receiptPath(t,rowsOverride){
 const events=rowsOverride||logsFor(t)
 const rows=events.slice(0,4).map(e=>button('ticket','<span class="node k-'+e.kind+'">'+icon(eventGlyph[e.kind],15)+'</span><span class="step-main"><span class="step-top"><strong>'+esc(e.text)+'</strong></span><span class="step-meta">'+esc(e.actor)+' · '+when(e.at,true)+'</span></span>'+icon('ScanLine',15),'','step',eventKey(e),'data-glass-item')).join('')
 return '<section class="sheet chain checkpoints" data-lens="sheet">'+heading('检查点轨迹','',button('view','全部记录'+icon('ChevronRight',14),'','plain tail','history'))+
  (rows?'<div class="steps">'+rows+'</div>':empty('GitGraph','未收到步骤','记录到达时会出现在这里。'))+'</section>'
}
// An individual receipt may be reached from a proof or a step, not just
// the list. Preserve the active scope only when the requested receipt fits.
function eventContext(t,key){
 const whole=logsFor(t),absolute=whole.findIndex(e=>eventKey(e)===key)
 if(absolute<0)return null
 if(logFacets()&&(state.view==='overview'||state.view==='history')){
  const matches=filteredLogs(t),i=matches.findIndex(e=>eventKey(e)===key)
  if(i>=0)return {whole,absolute,rows:matches,index:i,scoped:true}
 }
 return {whole,absolute,rows:whole,index:absolute,scoped:false}
}
function showTicket(key){
 const t=task();if(!t)return
 const set=eventContext(t,key);if(!set)return
 const {whole,absolute,rows,index,scoped}=set,e=rows[index]
 const step=t.steps.find(s=>s.id===e.stepId)
 const issue=['warn','error','retry'].includes(e.kind)
 let context=''
 if(issue){
  const prior=whole.slice(absolute+1).find(x=>!['error','warn','retry'].includes(x.kind))
  const after=whole.slice(0,absolute).reverse().find(x=>x.kind==='recover'||x.kind==='verify')
  context='<div class="note-context">'+keyValue('此前记录',prior?esc(prior.text):'未观察到')+keyValue('此后恢复或验收',after?esc(after.text):'暂无此类回执')+'</div>'
 }
 const adjacent=(n,label)=>button('ticket',label,'','secondary',rows[n]?eventKey(rows[n]):'',rows[n]?'':'disabled')
 const position=rows.length>1||scoped?'<b>'+(scoped?'筛选内 · ':'')+(rows.length-index)+' / '+rows.length+'</b>':''
 const canFilter=whole.some(row=>row.actor!==e.actor)||scoped&&rows.length<whole.length
 const actions=whole.length>1||state.view!=='overview'
  ?'<div class="dialog-actions">'+button('locate','在记录中定位','ScanLine','primary',key)+
   (canFilter?button('forActor','此执行者的记录','UserRound','secondary',e.actor):'')+'</div>':''
 dialog('记录详情','<div data-lens="tile" class="ticket '+(issue?'warn':'')+'"><div><span>'+icon(eventGlyph[e.kind],17)+esc(kinds[e.kind])+'</span>'+position+'</div><p>'+esc(e.text)+'</p><time>'+full(e.at)+' 北京时间</time></div>'+
 '<h3>'+esc(t.title)+'</h3>'+keyValue('来源',esc(sources[e.source]))+keyValue('当时执行者',esc(e.actor))+keyValue('尝试次数','第 '+e.attempt+' 次')+
 (step?keyValue('所属步骤',esc(step.name)):'')+context+
 (rows.length>1?'<div class="ticket-actions">'+adjacent(index+1,'上一条')+adjacent(index-1,'下一条')+'</div>':'')+
 actions,'ticket')
 popup.classList.add('slip');popup.dataset.receipt=key
}
function locate(key){
 const t=task(),set=t&&eventContext(t,key)
 if(!set)return
 dismiss(false)
 if(!set.scoped)state.logs=blankLogs()
 state.cursor=set.index?key:''
 state.logs.limit=Math.max(state.logs.limit,Math.ceil((set.index+1)/30)*30)
 view('history',false)
 const node=$$('[data-event]').find(e=>e.dataset.event===key)
 if(node){node.classList.add('target-event');node.scrollIntoView({block:'center'});node.querySelector('button').focus({preventScroll:true})}
}
function showProof(id){
 const t=task(),proof=t?.evidence.find(e=>e.id===id)
 if(!proof)return
 const exact=logsFor(t).filter(e=>e.at===proof.at&&e.source===proof.source)
 const records=exact.slice(0,10).map(e=>button('ticket','<span>'+esc(e.text)+'</span>','FileText','attention-item',eventKey(e))).join('')
 dialog('核对证据','<div data-lens="tile" class="ticket"><div><span>'+icon('FileCheck2',17)+esc(sources[proof.source])+'</span></div><p>'+esc(proof.label)+'</p><time>'+full(proof.at)+' 北京时间</time></div><p>'+esc(proof.detail||'未提供补充说明')+'</p>'+
 keyValue('所属任务',esc(t.title))+keyValue('关联验收',t.acceptance?.proofId===id?esc(t.acceptance.by):'未用于独立验收')+
 '<h3>同一时刻、相同来源</h3>'+(records||'<p>没有相符的事件，不自动推断关联。</p>')+
 (exact.length>10?'<p>仅展示前 10 条。</p>':''),'proof')
 popup.classList.add('slip')
}
function facetLabel(){
 const f=state.logs,n=[f.try,f.actor,f.step,f.source].filter(Boolean).length
 return '更多筛选'+(n?' · '+n:'')
}
function jump(){
 const box='<label class="inputbox">'+icon('Search',17)+'<input type="search" maxlength="100" autocomplete="off" enterkeyhint="go" aria-label="输入任务、成员、模型或操作" placeholder="任务 / 模型 / 操作" id="jumpSearch"></label>'
 dialog('快速切换','<div id="jumpList"></div>','jump',false,box)
 renderJump()
}
function renderJump(){
 const input=$('#jumpSearch');if(!input)return
 const q=normalized(input.value),list=$('#jumpList')
 // Seven suggestions before typing. After a query, no hidden eighth match.
 // Keep source order inside each group, with title hits ahead of metadata.
 const titles=[],other=[]
 for(const t of all()){
  const cue=findTag(t,q)
  if(cue===null)continue
  ;(cue?other:titles).push({t,cue})
  if(!q&&titles.length===7)break
 }
 const tasks=titles.concat(other)
 const chatOn=state.mode==='live'&&document.documentElement.dataset.luoChat==='on'
 const actions=[...(task()?[['overview','进展与记录','LayoutDashboard'],['evidence','交付与资源','ShieldCheck'],['collab','任务协作与对话','Waypoints'],['portfolio','任务总览','Layers']]:[]),
  ...(chatOn?[['homeChat','与洛对话（全局）','MessagesSquare']]:[]),
  ['settings','光境主题、ASCII 画境与设置','Settings2'],['data','数据来源与导出','Database']]
 const commands=actions.filter(([,title])=>normalized(title).includes(q))
 const rows=tasks.map(({t,cue})=>button('task','<span class="jump-title">'+esc(t.title)+'</span>'+phaseBadge(t)+findHint(cue),'','jump-row jump-task',t.id)).join('')+
 commands.map(([v,title,i])=>button('jumpTo',title,i,'jump-row',v)).join('')
 const info=q?'<span class="sr" role="status">'+tasks.length+' 个任务，'+commands.length+' 个操作</span>':''
 const markup=info+(rows||empty('Search','没有匹配项',''))
 if(list._results===markup)return
 list.innerHTML=markup;list._results=markup
 list.scrollTop=0
 if(typeof paintGlass==='function')paintGlass()
}
// A single place for the version waiting on the reader, then new tasks.
// The record count is for the entire source, never for the selected job.
function changeBar(){
 const slot=$('#changes');if(!slot)return
 const previous=slot.querySelector('button'),pending=state.pending
 let label='',caption='',compact='',kind='',glyph=''
 if(pending){
  const n=pending.events.length-(state.data?.events.length||0)
  kind='pending';glyph='Inbox'
  label=n>0?'查看 '+n+' 条新记录':'查看新版本'
  caption=n>0?n+' 条更新':'有更新'
  compact='更新'
 }else if(state.newIds?.size){
  const rows=unseenArrivals()
  if(rows.length){
   kind='changes';glyph='ListTree'
   label=rows.length===1?'新任务 · '+rows[0].title:rows.length+' 个新任务'
   caption=rows.length+' 个新任务'
   compact='新任务'
  }
 }
 const held=previous&&previous===document.activeElement
 if(!kind){
  if(previous)slot.replaceChildren()
  if(held&&task())$('#focus')?.focus({preventScroll:true})
  return
 }
 if(previous?.dataset.action===kind&&previous.title===label)return
 // Keep focus, capture and the tab stop when another batch arrives.
 if(previous?.dataset.action===kind){
  previous.title=label;previous.setAttribute('aria-label',label)
  previous.querySelector('.delivery-copy').textContent=caption
  return
 }
 const content='<span class="delivery-copy">'+caption+'</span><span class="delivery-mini">'+compact+'</span>'
 const btn=button(kind,content,glyph,'delivery','','title="'+esc(label)+'" aria-label="'+esc(label)+'"'+(kind==='changes'?' aria-haspopup="dialog"':''))
 slot.innerHTML=pending?'<div id="pending">'+btn+'</div>':btn
 if(held)slot.querySelector('button')?.focus({preventScroll:true})
}

function unseenArrivals(){
 return all().filter(t=>t.id!==state.selected&&state.newIds.has(t.id))
}
function showChanges(){
 dialog('新任务',unseenArrivals().map(t=>button('task','<span>'+esc(t.title)+'</span>'+phaseBadge(t),'CircleDot','jump-row',t.id)).join('')+
 '<div class="dialog-actions">'+button('markAll','全部标为已看','CheckCheck','secondary')+'</div>','changes')
}
function beforeRead(){
 const nodes=$$('[data-event]')
 // Timeline rows are in document order. Read only log2(n) layout boxes.
 let left=0,right=nodes.length
 while(left<right){
  const mid=(left+right)>>>1
  if(nodes[mid].getBoundingClientRect().bottom>0)right=mid
  else left=mid+1
 }
 const anchor=nodes[left],offset=anchor?.getBoundingClientRect().top
 if(!anchor||offset>=innerHeight)return null
 return {key:anchor.dataset.event,offset}
}
// Source notices and historical labels can change the height above a
// paragraph. Anchor what is being read, not the old scrollTop.
function pinReading(){
 if(!(document.documentElement.scrollTop>70)||!task()||$('#book.turning'))return null
 const base=$('#body')?.getBoundingClientRect().top
 if(!(base<innerHeight))return null
 const mark={base,owner:state.selected,view:state.view}
 if(state.view==='evidence'){
  for(const row of $$('#viewPanel [data-read-key]')){
   const r=row.getBoundingClientRect()
   if(r.bottom<=56)continue
   if(r.top<innerHeight*.5){mark.target=row.dataset.readKey;mark.offset=r.top}
   break
  }
 }
 return mark
}
function afterRead(where){
 if(!where)return false
 if('base' in where){
  if(where.owner!==state.selected||where.view!==state.view||$('#book.turning'))return false
  const pin=where.target&&$$('#viewPanel [data-read-key]').find(el=>el.dataset.readKey===where.target)
  const section=pin||$('#body')
  if(!section)return false
  const desired=pin?where.offset:where.base
  const drift=section.getBoundingClientRect().top-desired
  if(Math.abs(drift)<=.5)return true
  const y=window.scrollY
  window.scrollBy(0,drift)
  // The end of a shorter document may clamp the restore.
  return Math.abs(window.scrollY-y-drift)<1
 }
 const row=$$('[data-event]').find(n=>n.dataset.event===where.key)
 if(!row)return false
 window.scrollBy(0,row.getBoundingClientRect().top-where.offset)
 return true
}
function actionFeedback(btn,ok){
 const svg=btn.querySelector('svg')
 if(!svg)return
 const next=icon(ok?'Check':'CircleAlert',16)
 svg.outerHTML=next;btn.classList.toggle('error',!ok)
 Motion.animate(btn.querySelector('svg'),[{transform:'scale(.5)',opacity:.3},{transform:'scale(1.12)',opacity:1},{transform:'scale(1)'}],320)
 clearTimeout(btn.feedbackTimer)
 btn.feedbackTimer=setTimeout(()=>{if(btn.isConnected){btn.innerHTML=icon('RefreshCw');btn.classList.remove('error')}},1700)
}
let traceResize
window.addEventListener('resize',()=>{if(traceResize)cancelAnimationFrame(traceResize);traceResize=requestAnimationFrame(()=>{traceResize=0;if(task())paintTrace(task())})})

let replayTimer=null
function stopReplay(){
 if(replayTimer===null&&$('.trace-play')?.getAttribute('aria-pressed')!=='true')return
 clearTimeout(replayTimer);replayTimer=null
 const btn=$('.trace-play')
 if(btn){btn.innerHTML=icon('Play',16)+'<span>逐条看</span>';btn.setAttribute('aria-label','逐条看');btn.setAttribute('aria-pressed','false')}
}
function replay(){
 if(replayTimer){stopReplay();return}
 const r=$('#reel'),btn=$('.trace-play')
 if(!r||!btn)return
 const step=()=>{
  if(!r.isConnected||document.hidden||popup.open){stopReplay();return}
  const i=+r.value,n=+r.max
  if(i===n&&replayTimer){stopReplay();return}
  r.value=i===n?0:i+1
  updateTrace()
  if(Number(r.value)===n){stopReplay();return}
  replayTimer=setTimeout(step,2000)
 }
 btn.innerHTML=icon('Pause',16)+'<span>暂停</span>';btn.setAttribute('aria-label','暂停');btn.setAttribute('aria-pressed','true')
 step()
}
