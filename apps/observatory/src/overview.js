/* A short, sortable overview for users checking several independent workstreams. */
function resourceSignal(t,compact=false,f){
 if(compact&&!t.resources.length)return ''
 const stale=state.mode==='file'||(state.mode==='live'&&(state.link!=='ok'||state.pause||!!state.pending))||(f??facts(t)).stale
 const active=t.resources.filter(r=>r.state==='active'),pending=t.resources.filter(r=>r.state==='unknown'||r.state==='releasing')
 const open=active[0]
 if(open){
  const old=stale||now()-Date.parse(open.at)>t.staleAfter*1000
  if(compact)return old?'待核对':'占用中'
  if(old)return '资源曾占用 · 待核对'
  if(active.length>1)return active.length+' 项占用中'+(pending.length?' · '+pending.length+' 项待核对':'')
  return '占用中'+(open.rate==null?' · 费率未知':' '+numFmt(open.rate)+' '+open.unit+'/时')+(pending.length?' · 另有待核对':'')
 }
 if(compact)return pending.length?'待核对':''
 if(pending.length)return '资源待核对'
 if(!t.resources.length)return '无资源记录'
 if(t.resources.some(r=>r.state==='pending'))return '资源待分配'
 return '资源已释放'
}
function focusFacts(t){
 const owner=t.source==='monitor'&&t.actor.name==='活动记录'?'执行者待确认':t.actor.name,f=facts(t),s=resourceSignal(t,false,f)
 const charging=t.resources.some(r=>r.state==='active'||r.state==='releasing'||r.state==='unknown')
 const resCls='fact-link resource-signal'+(f.unclosed?' outstanding':charging?' charging':'')
 const modelTag=t.actor.confirmed?' · '+t.actor.confirmed:''
 return '<div class="owner-line">'+
  button('owner',esc(owner+modelTag),'UserRound','fact-link byline','','aria-label="查看执行信息：'+esc(owner)+'"')+
  (t.resources.length?'<span class="fact-sep" aria-hidden="true">·</span>'+button('view',esc(s),'Cpu',resCls,'evidence','aria-label="查看资源证据：'+esc(s)+'"'):'')+
  '</div>'
}
const questionAction=t=>t.phase==='cancelled'?'':'<div class="hero-actions">'+button('view','协作与追问','Waypoints','ask-quick','collab','aria-label="进入任务协作与快捷追问"')+'</div>'
function showPortfolio(mode='all'){
 const tasks=all(),signals=alertTasks()
 const active=tasks.filter(t=>t.resources.some(r=>r.state==='active'||r.state==='releasing'||r.state==='unknown'))
 const done=tasks.filter(listedAsDone)
 const filters=[['all','全部',tasks],['watch','待关注',signals],['cost','资源待查',active],['done','已完成',done]]
 const rows=filters.find(row=>row[0]===mode)?.[2]??tasks
 const list=[...rows].sort((a,b)=>flag(a)-flag(b)||b.updatedAt.localeCompare(a.updatedAt)).map(t=>{
  const p=t.progress
  const context=p?'产出 '+numFmt(p.made)+(p.total?' / '+numFmt(p.total):'')+' '+esc(p.unit)+(p.needsSave?' · 保存 '+numFmt(p.saved):''):esc(t.group)
  const fact=facts(t),flagged=fact.needsAttention?'<span class="board-issue">'+esc(issueOf(t))+'</span>':''
  return triageRow(t,button('task','<span class="ledger-main"><span><strong>'+esc(t.title)+'</strong>'+phaseBadge(t,fact)+'</span><span>'+esc(t.actor.name)+' · '+context+'</span></span>'+
  '<span class="ledger-next"><span>'+esc(resourceSignal(t,false,fact))+'</span><span>更新 '+short(t.updatedAt)+'</span></span>'+
  '<span class="ledger-last">'+flagged+esc(t.next||'未提供下一步')+'</span>'+icon('ChevronRight',16),'','ledger-item',t.id),'ledger-entry')
 }).join('')
 const summary='<div class="totals">'+filters.map(([k,v,list])=>button('portfolio','<b>'+list.length+'</b><span>'+v+'</span>','','total',k,'aria-pressed="'+(k===mode)+'"')).join('')+'</div>'
 const intro=button('map','查看所有任务的时间线图谱','ChartNoAxesCombined','atlas-launch')+'<div class="ledger-tip">'+esc(modeText())+' · 状态按需关注程度排序。资源待查包含占用中、释放中和未知，不能当作实时账单。</div>'
 dialog('任务总览',summary+intro+'<div class="ledger">'+(list||empty('Inbox','这一组暂无任务','切换分组查看其他记录。'))+'</div>','portfolio')
 popup.classList.add('wide')
 popup.querySelector('button[data-action=portfolio][aria-pressed=true]')?.focus({preventScroll:true})
}
function recentIncident(t){
 const rows=logsFor(t).filter(e=>['error','retry','warn','recover'].includes(e.kind))
 if(!rows.length||rows[0]===logsFor(t)[0])return ''
 const e=rows[0],name={error:'异常',retry:'重试',warn:'提醒',recover:'恢复'}[e.kind]
 return button('incident','<span>最近'+name+' · '+clock(e.at)+'</span><strong>'+esc(e.text)+'</strong>'+icon('ChevronRight',15),eventGlyph[e.kind],'incident k-'+e.kind,'','data-lens="tile" data-tint="'+(e.kind==='recover'?'active':'danger')+'"')
}
