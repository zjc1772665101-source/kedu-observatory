/* The physical ruler shows ordinal receipts, never inferred percentages.
   Controls use native range/click/keyboard semantics, with an expanding Liquid Glass crystal loupe on top. */
function eventInk(kind){
 const n=isDarkPalette(document.documentElement.dataset.theme)
 return ['error','warn','retry'].includes(kind)?(n?'#cd7f6f':'#a54d3e'):['recover','verify','release','persist','progress'].includes(kind)?(n?'#7bb5a2':'#3d7a6a'):(n?'#c89d68':'#9a6b38')
}
function traceMarkup(t){
 const rows=logsFor(t)
 if(rows.length<2)return ''
 const select=rows.findIndex(e=>eventKey(e)===state.cursor)
 const idx=select<0?rows.length-1:rows.length-1-select
 return '<div class="trace'+(rows.length===1?' single':'')+'" data-lens="tile"><div class="trace-head"><b>'+icon('AudioLines',16)+' 按时间回看</b><span id="traceIndex"></span>'+
 button('latest','最新','RotateCcw','trace-new','','id="traceNew" aria-label="回到最新"')+(rows.length>1?button('playhead','逐条看','Play','trace-play','','aria-pressed="false" title="按记录顺序，每两秒一条"'):'')+'</div>'+
 '<div class="ruler"><canvas class="ruler-art" aria-hidden="true"></canvas><div class="ruler-thumb" data-lens="trace" data-active="0" aria-hidden="true"></div>'+
 '<input type="range" id="reel" aria-label="按记录顺序回放，左右键切换，回车查看详情" min="0" max="'+(rows.length-1)+'" value="'+idx+'" step="1" '+(rows.length===1?'disabled':'')+'></div>'+
 '<button type="button" data-action="traceOpen" class="read-head" id="eventPeek" aria-label="展开所选记录"></button></div>'
}
function paintTrace(t){
 const rows=logsFor(t).reverse(),track=$('.ruler-art');if(!track)return
 const cx=track.getContext('2d'),w=Math.round(track.clientWidth),h=Math.round(track.clientHeight)
 if(cx&&w&&h){
  const scale=Math.min(2,window.devicePixelRatio||1);track.width=w*scale;track.height=h*scale;cx.scale(scale,scale)
  const dark=isDarkPalette(document.documentElement.dataset.theme)
  const count=Math.max(12,Math.round(w/5.5))
  for(let i=0;i<=count;i++){
   cx.fillStyle=i%5===0?(dark?'rgba(200,157,104,0.42)':'rgba(154,107,56,0.44)'):(dark?'rgba(246,238,224,0.16)':'rgba(68,58,46,0.16)')
   cx.fillRect(i*w/count,h/2-(i%5===0?7:3),1,i%5===0?14:6)
  }
  const n=rows.length
  cx.fillStyle=dark?'rgba(246,238,224,0.22)':'rgba(68,58,46,0.20)';cx.fillRect(0,h/2,w,1)
  rows.forEach((e,i)=>{
   const x=n===1?w*.5:3+(w-6)*i/(n-1)
   const k=['error','warn','recover','retry','verify','release'].includes(e.kind)?13:e.kind==='persist'?8:10
   cx.fillStyle=eventInk(e.kind);cx.fillRect(x-1.35,h/2-k,2.7,k*2)
  })
 }
 updateTrace(false)
}
function updateTrace(interact=true){
 const r=$('#reel');if(!r||!task())return
 const rows=logsFor(task()),i=Number(r.value),rev=rows.length-i-1,e=rows[rev]
 if(!e)return
 const pos=rows.length===1?.5:i/(rows.length-1)
 if(interact)state.cursor=rev?eventKey(e):''
 const thumb=$('.ruler-thumb');if(!thumb)return
 thumb.style.left=pos*100+'%'
 const peek=$('#eventPeek')
 r.setAttribute('aria-valuetext',(i+1)+' / '+rows.length+' · '+full(e.at)+' · '+kinds[e.kind]+'，'+e.text)
 $('#traceIndex').textContent=(i+1)+' / '+rows.length+' · '+(rev?'历史':'最新')
 $('#traceNew').hidden=!rev
 peek.innerHTML='<span class="peek-stamp" style="color:'+eventInk(e.kind)+'">'+when(e.at)+' <b>'+esc(kinds[e.kind])+'</b></span><span class="peek-text">'+esc(e.text)+'</span>'+icon('ScanLine',15)
 peek.dataset.value=eventKey(e)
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
function showTicket(key){
 const t=task();if(!t)return
 const rows=logsFor(t),index=rows.findIndex(e=>eventKey(e)===key),e=rows[index];if(!e)return
 const step=t.steps.find(s=>s.id===e.stepId)
 const issue=['warn','error','retry'].includes(e.kind)
 const badgeColor=issue?'warn':''
 const prior=rows.slice(index+1).find(x=>!['error','warn','retry'].includes(x.kind))
 const after=rows.slice(0,index).reverse().find(x=>x.kind==='recover'||x.kind==='verify')
 const context=issue?'<div class="note-context">'+keyValue('此前记录',prior?esc(prior.text):'未观察到')+keyValue('此后恢复或验收',after?esc(after.text):'暂无此类回执')+'</div>':''
 const adjacent=(n,label)=>button('ticket',label,'','secondary',rows[n]?eventKey(rows[n]):'',rows[n]?'':'disabled')
 dialog('记录详情','<div data-lens="tile" class="ticket '+badgeColor+'"><div><span>'+icon(eventGlyph[e.kind],17)+esc(kinds[e.kind])+'</span><b>'+String(rows.length-index).padStart(2,'0')+' / '+rows.length+'</b></div><p>'+esc(e.text)+'</p><time>'+full(e.at)+' 北京时间</time></div>'+
 '<h3>'+esc(t.title)+'</h3>'+keyValue('来源',esc(sources[e.source]))+keyValue('当时执行者',esc(e.actor))+keyValue('尝试次数','第 '+e.attempt+' 次')+
 (step?keyValue('所属步骤',esc(step.name)):'')+context+
 '<div class="ticket-actions">'+adjacent(index+1,'上一条')+adjacent(index-1,'下一条')+'</div>'+
 '<div class="dialog-actions">'+button('locate','在记录中定位','ScanLine','primary',key)+button('forActor','此执行者的记录','UserRound','secondary',e.actor)+'</div>','ticket')
 popup.classList.add('slip');popup.dataset.receipt=key
}
function locate(key){
 const t=task(),index=logsFor(t).findIndex(x=>eventKey(x)===key)
 if(index<0)return
 dismiss(false);state.logs=blankLogs();state.logs.limit=Math.ceil((index+1)/30)*30;view('history',false)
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
 dialog('快速切换','<label class="inputbox">'+icon('Search',15)+'<input type="search" maxlength="100" autocomplete="off" aria-label="输入任务、执行者或操作" placeholder="输入任务、执行者或操作" id="jumpSearch"></label><div id="jumpList"></div>','jump')
 popup.classList.add('palette');renderJump();$('#jumpSearch').focus({preventScroll:true})
}
function renderJump(){
 const input=$('#jumpSearch');if(!input)return
 const q=normalized(input.value)
 const tasks=all().filter(t=>anyTag(t,q)).slice(0,7)
 const chatOn=state.mode==='live'&&document.documentElement.dataset.luoChat==='on'
 const actions=[...(task()?[['overview','进展与记录','LayoutDashboard'],['evidence','交付与资源','ShieldCheck'],['collab','任务协作与对话','Waypoints'],['portfolio','任务总览','Layers']]:[]),
  ...(chatOn?[['homeChat','与洛对话（全局）','MessagesSquare']]:[]),
  ['settings','光境主题、ASCII 画境与设置','Settings2'],['data','数据来源与导出','Database']]
 const rows=tasks.map(t=>button('task','<span>'+esc(t.title)+'</span>'+phaseBadge(t),'CircleDot','jump-row',t.id)).join('')+
 actions.filter(([,title])=>normalized(title).includes(q)).map(([v,title,i])=>button('jumpTo',title,i,'jump-row',v)).join('')
 $('#jumpList').innerHTML=rows||empty('Search','没有匹配项','可按任务名、执行者或操作名查找。')
 if(typeof paintGlass==='function')paintGlass()
}
function changeBar(){
 const target=$('#changes');if(!target)return
 const items=all().filter(t=>state.newIds?.has(t.id)&&t.id!==state.selected)
 target.innerHTML=items.length&&!state.pending?button('changes',items.length===1?'新任务 · '+esc(items[0].title):items.length+' 个新任务','ListTree','arrivals'):''
}
function showChanges(){
 dialog('新任务',all().filter(t=>state.newIds.has(t.id)).map(t=>button('task','<span>'+esc(t.title)+'</span>'+phaseBadge(t),'CircleDot','jump-row',t.id)).join('')+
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
function afterRead(where){
 if(!where)return false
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
 clearTimeout(replayTimer);replayTimer=null
 const btn=$('.trace-play')
 if(btn){btn.innerHTML=icon('Play',14)+'逐条看';btn.setAttribute('aria-pressed','false')}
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
 btn.innerHTML=icon('Pause',14)+'暂停';btn.setAttribute('aria-pressed','true')
 step()
}
