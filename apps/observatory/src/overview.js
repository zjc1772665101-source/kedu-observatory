/* A charge is a single source observation, not an estimate. Freshness is
   per resource: a new heartbeat on A cannot confirm stale or paused B. */
const historicalSource=()=>state.mode==='file'||state.mode==='live'&&(state.link!=='ok'||state.pause||!!state.pending)
const historicResource=(r,t,f)=>r.state!=='released'&&
 (historicalSource()||(f??facts(t)).stale||now()-Date.parse(r.at)>t.staleAfter*1000)
function resourceSignal(t,compact=false,f=facts(t)){
 if(!t.resources.length)return compact?'':'无资源记录'
 const active=t.resources.filter(r=>r.state==='active')
 const activeNow=active.filter(r=>!historicResource(r,t,f))
 const pending=t.resources.filter(r=>r.state==='unknown'||r.state==='releasing').length+active.length-activeNow.length
 if(compact)return activeNow.length?'占用中':pending?'待核对':''
 if(activeNow.length){
  const open=activeNow[0]
  const rate=open.rate==null?' · 费率未知':' '+numFmt(open.rate)+' '+open.unit+'/时'
  const label=activeNow.length===1?'占用中'+rate:activeNow.length+' 项占用中'
  return label+(pending?' · '+pending+' 项待核对':'')
 }
 if(active.length)return '曾占用 · 待核对'
 if(pending)return '资源待核对'
 if(t.resources.some(r=>r.state==='pending'))return '资源待分配'
 return '资源已释放'
}

const compactCharge=(t,f=facts(t))=>f.unclosed?'待释放':resourceSignal(t,true,f)
function focusFacts(t){
 const owner=t.source==='monitor'&&t.actor.name==='活动记录'?'执行者待确认':t.actor.name,f=facts(t),s=resourceSignal(t,false,f)
 const charging=t.resources.some(r=>r.state==='active'||r.state==='releasing'||r.state==='unknown')
 const resCls='fact-link resource-signal'+(f.unclosed?' outstanding':charging?' charging':'')
 const modelTag=t.actor.confirmed?' · '+t.actor.confirmed:''
 return '<div class="owner-line">'+
  button('owner',esc(owner+modelTag)+icon('ChevronRight',13),'UserRound','fact-link byline','','aria-label="查看执行信息：'+esc(owner)+'"'+(modelTag?' aria-description="已确认模型：'+esc(t.actor.confirmed)+'"':''))+
  (t.resources.length?'<span class="fact-sep" aria-hidden="true">·</span>'+button('resource','<span data-charge-label="'+esc(t.id)+'">'+esc(s)+'</span>'+icon('ChevronRight',13),'Cpu',resCls,'','aria-label="查看资源证据：'+esc(s)+'"'):'')+
  '</div>'
}
// A personal disposition moves a row; it never supplies an acceptance
// receipt and it never releases a resource. Keep the source badge visible.
function boardPlan(mode){
 const tasks=all(),watch=alertTasks(),done=tasks.filter(listedAsDone)
 const cost=tasks.filter(t=>t.resources.some(r=>r.state==='active'||r.state==='releasing'||r.state==='unknown'))
 const groups=[['all','全部',tasks],['watch','关注',watch],['cost','资源',cost],['done','完成',done]]
 const [scope,,rows]=groups.find(x=>x[0]===mode)||groups[0]
 const ordered=rows.map(t=>{
  const f=facts(t),handled=personallyHandled(t)
  const rank=scope==='done'||scope==='watch'?(state.sort==='priority'?flag(t):0):f.unclosed?0:handled?11:f.finished?10:flag(t)
  return {t,f,handled,rank,charge:t.resources.length?resourceSignal(t,false,f):'',label:phaseFor(t)}
 }).sort((a,b)=>a.rank-b.rank||b.t.updatedAt.localeCompare(a.t.updatedAt))
 const byline=state.mode==='live'&&historicalSource()?'上次记录':modeText()
 const sig=JSON.stringify([scope,byline,...ordered.map(x=>[x.t.id,x.handled,x.charge,x.label,x.f.stale])])
 return {groups,ordered,scope,byline,sig}
}
function boardRows({scope,ordered}){
 if(!ordered.length){
  const tracked=all().some(t=>t.resources.length)
  const title=scope==='cost'?(tracked?'没有占用或待核对的资源':'暂无资源记录'):scope==='watch'?'暂无关注项':scope==='done'?'还没有完成或已处理的任务':'没有任务记录'
  return empty(scope==='cost'?'Cpu':'Inbox',title,'')
 }
 return ordered.map(({t,f,handled,charge,label})=>{
  const p=t.progress
  const issue=f.needsAttention?issueOf(t):''
  const showIssue=issue&&issue!==label&&!label.endsWith(issue)
  const main=esc(t.actor.name==='活动记录'&&t.source==='monitor'?'执行者待确认':t.actor.name)
  const mark=handled?'<span class="board-mark">已处理</span>':''
  const issued=showIssue?'<span class="board-issue">'+esc(issue)+'</span>':''
  const amount=p?'<span class="board-amount">产出 '+numFmt(p.made)+(p.total?' / '+numFmt(p.total):'')+' '+esc(p.unit)+(p.needsSave?' · 保存 '+numFmt(p.saved):'')+'</span>':''
  const resource=charge?'<span class="board-resource'+(t.resources.every(r=>r.state==='released')?' closed':'')+'">'+icon('Cpu',13)+esc(charge)+'</span>':''
  const next=t.next&&t.next!==issue&&t.next!==label&&!handled&&!/^(?:无|暂无|没有)待处理事项[。.]?$/.test(t.next)?'<span class="board-then">'+esc(t.next)+'</span>':''
  const day=full(t.updatedAt).slice(0,10)===full(now()).slice(0,10)
  const timing='<time class="board-clock" datetime="'+esc(t.updatedAt)+'" title="更新于 '+full(t.updatedAt)+' 北京时间"><span class="sr">更新于 '+full(t.updatedAt)+'</span><span aria-hidden="true">'+(day?clock(t.updatedAt):short(t.updatedAt).slice(0,-3))+'</span></time>'
  return triageRow(t,button('task',
   '<span class="board-title"><strong>'+esc(t.title)+'</strong>'+phaseBadge(t,f)+'</span>'+
   '<span class="board-who">'+mark+'<span>'+main+'</span>'+timing+'</span>'+
   (amount||resource?'<span class="board-counts">'+amount+resource+'</span>':'')+
   (issued||next?'<span class="board-follow">'+issued+next+'</span>':''),
   '','ledger-item',t.id,'title="'+esc(t.group+' / '+t.title)+'"'),'ledger-entry')
 }).join('')
}
function refreshPortfolio(mode){
 if(state.modal!=='portfolio'||!popup.open)return false
 const panel=popup.querySelector('.ledger')
 if(!panel)return false
 const plan=boardPlan(mode||panel.dataset.scope)
 const controls=[...popup.querySelectorAll('.total')]
 const change=plan.scope!==panel.dataset.scope
 for(const b of controls){
  const key=b.dataset.value,pressed=key===plan.scope
  const total=b.querySelector('b')
  const size=String(plan.groups.find(([k])=>k===key)[2].length)
  if(total.textContent!==size)total.textContent=size
  if(b.getAttribute('aria-pressed')!==String(pressed))b.setAttribute('aria-pressed',String(pressed))
 }
 const byline=popup.querySelector('.board-source')
 if(byline.textContent!==plan.byline)byline.textContent=plan.byline
 if(panel._stamp===plan.sig)return true
 // Don't disturb a focused trigger (or the reader's vertical anchor) on
 // a background response. Empty filtered groups return focus to the tab.
 const rows=[...panel.querySelectorAll('.ledger-item')]
 const held=document.activeElement
 const anchor=rows.find(b=>b===held||b.closest('.ledger-entry')?.contains(held))
 const limit=panel.getBoundingClientRect().top
 const line=anchor||rows.find(b=>b.getBoundingClientRect().bottom>=limit)
 const index=rows.indexOf(line),top=line?.getBoundingClientRect().top
 const y=panel.scrollTop
 panel.dataset.scope=plan.scope;panel._stamp=plan.sig
 panel.innerHTML=boardRows(plan)
 const tab=controls.find(b=>b.dataset.value===plan.scope)
 if(change){
  panel.scrollTop=0;tab?.focus({preventScroll:true})
  Motion.animate(panel,[{opacity:.70,transform:'translateY(3px)'},{opacity:1,transform:'none'}],160)
 }else{
  const after=[...panel.querySelectorAll('.ledger-item')]
  const keep=after.find(b=>b.dataset.value===line?.dataset.value)||after[Math.min(index,after.length-1)]
  panel.scrollTop=y
  if(y&&keep&&line)panel.scrollTop+=keep.getBoundingClientRect().top-top
  if(anchor){
   const op=held.dataset.mark
   const focus=op&&keep?.closest('.ledger-entry')?.querySelector('[data-mark="'+op+'"]')
   ;(focus||keep||tab)?.focus({preventScroll:true})
  }
 }
 paintGlass()
 return true
}
function boardCollection(scope,id){
 if(state.search)return state.filter
 if(scope==='watch'||scope==='done')return scope
 return visibleTasks().some(t=>t.id===id)?state.filter:'all'
}
function showPortfolio(mode='all'){
 if(refreshPortfolio(mode))return
 const plan=boardPlan(mode)
 const summary='<div class="totals">'+plan.groups.map(([k,v,list])=>button('portfolio','<b>'+list.length+'</b><span>'+v+'</span>','','total',k,'aria-pressed="'+(k===plan.scope)+'"')).join('')+'</div>'
 const tool='<span class="board-source">'+esc(plan.byline)+'</span>'+button('map','图谱','ChartNoAxesCombined','board-map','','aria-label="查看所有任务的时间线图谱"')
 dialog('任务总览',summary+'<div class="ledger" data-scope="'+plan.scope+'">'+boardRows(plan)+'</div>','portfolio',false,tool)
 popup.classList.add('wide','portfolio')
 if(all().length<4)popup.classList.add('short-board')
 const panel=popup.querySelector('.ledger')
 if(panel)panel._stamp=plan.sig
 popup.querySelector('button[data-action=portfolio][aria-pressed=true]')?.focus({preventScroll:true})
}


function recentIncident(t){
 const rows=logsFor(t).filter(e=>['error','retry','warn','recover'].includes(e.kind))
 if(!rows.length||rows[0]===logsFor(t)[0])return ''
 const e=rows[0],name={error:'异常',retry:'重试',warn:'提醒',recover:'恢复'}[e.kind]
 return button('incident','<span>最近'+name+' · '+clock(e.at)+'</span><strong>'+esc(e.text)+'</strong>'+icon('ChevronRight',15),eventGlyph[e.kind],'incident k-'+e.kind,'','data-lens="tile" data-tint="'+(e.kind==='recover'?'active':'danger')+'"')
}
