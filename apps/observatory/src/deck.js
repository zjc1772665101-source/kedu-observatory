/* One reading place per task, never written to storage or reported upstream.
   Upgraded with depth parallax, spring settling, and race-free pending merge after gesture settle. */
const Deck=(()=>{
 const memory=new Map(),book=$('#book'),leaf=$('#leaf'),peek=$('#peek')
 const layer=peek.attachShadow({mode:'open'})
 let css=null
 try{
  if('adoptedStyleSheets' in layer&&typeof CSSStyleSheet==='function'){
   const sh=new CSSStyleSheet()
   sh.replaceSync(document.querySelector('style')?.textContent||'')
   layer.adoptedStyleSheets=[sh]
  }
 }catch{}
 if(!layer.adoptedStyleSheets?.length){
  css=document.querySelector('style').cloneNode(true)
  layer.append(css)
 }
 const resetLayer=node=>{if(css)layer.replaceChildren(...(node?[css,node]:[css]));else layer.replaceChildren(...(node?[node]:[]))}
 let destination=null,turnId=0,trackRibbon=null,transfer=null,glide=null,drag=null,frame=0,blockedClick=0,moving=false,swipingNow=false
 const idle=()=>({view:'overview',logs:blankLogs(),cursor:'',reading:'made',y:0,anchor:null})
 const save=(gesture,y=scrollY,width=innerWidth)=>{
  if(!task())return
  memory.set(state.selected,{view:state.view,logs:{...state.logs},cursor:state.cursor,
   reading:state.reading,y:Math.max(0,y),anchor:state.view==='history'?(gesture?.anchor??beforeRead()):null,
   width,revision:state.data?.revision,stream:state.data?.stream,
   total:logsFor(task()).length})
 }
 const read=(t,width=innerWidth)=>{
  const page=memory.get(t.id)||idle()
  const add=page.view==='history'?Math.max(0,logsFor(t).length-(page.total||0)):0
  const same=page.width===width&&page.revision===state.data?.revision&&page.stream===state.data?.stream
  return {...page,anchor:same?null:page.anchor,logs:{...page.logs,limit:page.logs.limit+add}}
 }
 const draw=(x,jump=0,y=0)=>{
  trackRibbon?.(-x/Math.max(1,Math.abs(jump)))
  placeLeaves(x,jump,y)
 }
 function placeLeaves(x,jump,y){
  const prog=Math.min(1,Math.abs(x)/Math.max(1,Math.abs(jump)))
  leaf.style.transform='translate3d('+x.toFixed(2)+'px,0,0)'
  if(!peek.hidden)peek.style.transform='translate3d('+(x+jump).toFixed(2)+'px,'+y+'px,0)'
  if(destination&&typeof Ambient!=='undefined')Ambient.travel?.(destination.id,destination.tone,state.selected===destination.id?1-prog:prog)
  Glass.followDeck?.(leaf,peek.hidden?null:layer.lastChild)
 }
 function flush(){
  trackRibbon?.(0);trackRibbon=null
  if(frame)cancelAnimationFrame(frame)
  moving=false;swipingNow=false;frame=0;glide=null
  leaf.style.removeProperty('transform-origin');peek.style.removeProperty('transform-origin')
  leaf.style.removeProperty('transform');book.classList.remove('turning')
  peek.hidden=true;peek.style.removeProperty('transform')
  if(css?layer.lastChild!==css:layer.childNodes.length)resetLayer()
  if(typeof Ambient!=='undefined')Ambient.finishTravel?.(state.selected)
  destination=null
  Glass.holdDeck?.(false)
  delete book.dataset.arriving
  const p=$('.page-control')
  if(p){p.style.removeProperty('--drag');const was=p.dataset.pull;delete p.dataset.pull;if(was)Glass.mark(p)}
 }
 function cancel(restore=true){
  transfer?.(true)
  Glass.armDeck?.(false)
  const done=restore!==false&&swipingNow&&(glide?.onDone||drag?.resume)
  const d=drag;drag=null
  if(d?.swapFrame)cancelAnimationFrame(d.swapFrame)
  if(d)try{if(d.capture.hasPointerCapture(d.id))d.capture.releasePointerCapture(d.id)}catch{}
  flush()
  // An interruption must not leave an already committed page half-painted.
  // Never merge a pending edition or celebrate an interrupted transition.
  if(done)done(false)
 }
 function clear(){turnId++;transfer=null;delete book.dataset.landing;cancel(false);memory.clear();blockedClick=0}
 function setGhost(node,clean=true){
  if(clean){
   node.removeAttribute('style')
   // Cloned canvases have no pixels. Let the inert copy use its paper surface.
   for(const c of node.querySelectorAll('canvas'))if(c.hasAttribute('data-glass-skip'))c.remove()
   for(const el of node.querySelectorAll('[data-optics]'))el.removeAttribute('data-optics')
  }
  resetLayer(node);peek.hidden=false;book.classList.add('turning')
 }
 function prepare(t,d){
  const prior=d.previews.get(t.id)
  if(prior){if(layer.lastChild!==prior.node)resetLayer(prior.node);peek.hidden=false;return prior.y}
  const cached=read(t,d.width)
  const node=document.createElement('div')
  node.id='leaf'
  const saved={view:state.view,logs:state.logs,reading:state.reading,cursor:state.cursor}
  try{
   state.view=cached.view;state.logs=cached.logs;state.reading=cached.reading;state.cursor=cached.cursor
   node.innerHTML='<div id="hero">'+leadMarkup(t)+'</div><div id="body">'+bodyMarkup(t)+'</div>'
  }finally{Object.assign(state,saved)}
  d.previews.set(t.id,{node,y:cached.y,mode:cached.view,data:state.data})
  // Hand-built neighbours never contain a live canvas. Only clones need scrubbing.
  setGhost(node,false)
  return cached.y
 }
 // Keep the two original visual trees through commit. The live #hero/#body
 // wrappers stay connected for observation; the preview is promoted only if
 // it still belongs to the same revision and is not an interactive composer.
 function promote(snapshot,retire=false){
  if(!snapshot||snapshot.data!==state.data||snapshot.mode==='collab'||state.view==='collab')return false
  const inHero=snapshot.node.querySelector('#hero'),inBody=snapshot.node.querySelector('#body')
  const liveHero=$('#hero'),liveBody=$('#body')
  if(!inHero||!inBody||!liveHero||!liveBody)return false
  if(retire){
   // Already at rest: never connect the outgoing tree a second time.
   liveHero.replaceChildren(...inHero.childNodes)
   liveBody.replaceChildren(...inBody.childNodes)
   return true
  }
  const out=document.createElement('div');out.id='leaf'
  for(const [a,b] of [[liveHero,inHero],[liveBody,inBody]]){
   const prev=document.createElement('div');prev.id=a.id
   prev.append(...a.childNodes);out.append(prev)
   a.append(...b.childNodes)
  }
  resetLayer(out);peek.hidden=false;book.classList.add('turning')
  return true
 }
 function settle(offset,v,jump,dy,snap=false,onDone=null,join=null){
  // During a swipe both panels are already painted. Keep those
  // layers alive until the last frame, or atomically promote on re-grab.
  if(join&&(Glass.reduced()||document.hidden||Math.abs(offset)<.4)){join(0,0);return}
  if(Glass.reduced()||document.hidden||Math.abs(offset)<.4){flush();onDone?.();return}
  moving=true;book.classList.add('turning')
  const spring={x:offset,v:Math.max(-2600,Math.min(v,2600))}
  const start=performance.now(),physics=snap?{omega:34,zeta:1}:{omega:34,zeta:1}
  glide={spring,jump,dy,onDone,physics,width:innerWidth}
  let prev=start
  const paint=x=>join?draw(x+jump,-jump,-dy):draw(x,jump,dy)
  if(join){
   glide.landing=book.dataset.arriving
   book.dataset.landing='true'
   transfer=finish=>{
    transfer=null
    if(frame)cancelAnimationFrame(frame)
    frame=0
    join(finish?0:spring.x,finish?0:spring.v)
    delete book.dataset.landing
   }
  }
  const done=()=>{if(join){transfer?.(true);return}flush();onDone?.()}
  paint(offset)
  const advance=stamp=>{
   if(Glass.reduced()||document.hidden){done();return}
   const more=GL.stepSpring(spring,0,physics,Math.min(.055,Math.max(0,(stamp-prev)/1000)))
   prev=stamp;paint(spring.x)
   if(!more||Math.abs(spring.x)<.35&&Math.abs(spring.v)<20||stamp-start>440){done();return}
   frame=requestAnimationFrame(advance)
  }
  frame=requestAnimationFrame(advance)
 }
 function refocus(target,wasDialog,before,railKey){
  if(before?.matches('.turn')){
   const hint=$('.turn.'+(before.classList.contains('back')?'back':'forward'))
   const btn=!hint||hint.disabled?$('.switcher'):hint
   btn?.focus({preventScroll:true})
  }else if(railKey&&!expanded.matches){
   // Keep keyboard travel on the strip without losing a restored scroll
   // position. Off-screen pills yield to the persistent page switcher.
   const current=$('.ribbon-pill.on')
   const shown=current&&(!scrollY||current.getBoundingClientRect().top>=0)
   const dest=shown?current:innerHeight>550?$('.switcher'):$('#focus')
   if(shown&&!swipingNow)centerActiveRibbon(true)
   dest?.focus({preventScroll:true})
  }else if(!wasDialog&&before?.matches('.task-card')){
   $('[data-action=task][aria-current=true]')?.focus({preventScroll:true})
  }else if(wasDialog||before&&!before.isConnected||!expanded.matches)$('#focus').focus({preventScroll:true})
  $('#spoken').textContent=target.title+' · '+phaseFor(target)+' · '+shortNote(target)
 }
 function select(id,opts={}){
  const t=all().find(x=>x.id===id);if(!t)return false
  stopReplay()
  const before=document.activeElement,wasDialog=popup.open
  if(state.selected===id){
   cancel();if(wasDialog){dismiss(false);$('#focus').focus({preventScroll:true})}
   state.newIds.delete(id);changeBar()
   return true
  }
  if(!opts.swipe)cancel(false)
  const token=++turnId
  const from=state.selected,fromMode=state.view
  const oldY=scrollY,width=opts.gesture?.width??innerWidth
  save(opts.gesture,oldY,width)
  const page=read(t,width)
  const order=selectedSequence(),next=order.list.findIndex(i=>i.id===id)
  const dir=opts.dir||Math.sign(next-order.index)
  const slide=!opts.immediate&&!Glass.reduced()&&!document.hidden&&!wasDialog&&dir&&order.index>=0&&next>=0&&(opts.swipe||(opts.nav&&!expanded.matches))
  const stride=opts.span||book.clientWidth+12
  // A neighbour tap and a drag share the same spring and optical budget.
  // Do not rasterize the new backdrop or its log against a moving page.
  const linked=slide&&!opts.swipe&&!expanded.matches
  const staged=opts.swipe||linked
  let reused=false
  if(slide){
   moving=true;swipingNow=!!staged
   if(linked){
    destination=backdropFor(t)
    if(typeof beginRibbonTrack==='function')trackRibbon=beginRibbonTrack()
    Glass.holdDeck?.(true)
   }
   if(opts.swipe)reused=promote(opts.preview,Math.abs((opts.x||0)+dir*stride)<.4)
   if(!reused)setGhost(leaf.cloneNode(true))
   if(opts.swipe)book.dataset.arriving=id
  }else flush()
  if(wasDialog)dismiss(false)
  state.navigated=true;state.selected=id;state.newIds.delete(id)
  Object.assign(state,{cursor:page.cursor,reading:page.reading,logs:page.logs,view:page.view})
  // Apply target view cleanly first; defer pending data merge until AFTER swipe settles so neighbours never jump mid-landing!
  const applyTargetDom=()=>{
   if(expanded.matches){
    for(const btn of $$('.task-card')){
     const chosen=btn.dataset.value===id
     const changed=btn.getAttribute('aria-current')!==String(chosen)
     btn.setAttribute('aria-current',String(chosen));btn.classList.toggle('chosen',chosen)
     if(changed)Glass.mark?.(btn)
     if(chosen)btn.querySelector('.new-item')?.remove()
    }
   }
   selection();syncLine(true);hero(task(),reused);detail(task(),reused)
  }
  const deferPending=slide&&state.pending&&!state.pause
  if(!deferPending&&state.pending&&!state.pause){
   setData(state.pending,true)
  }else{
   applyTargetDom()
  }
  const selected=expanded.matches&&$('.task-card.chosen'),scroll=selected&&$('#tasks')
  if(selected&&scroll){
   queueEntry(selected)
   const row=selected.getBoundingClientRect(),box=scroll.getBoundingClientRect()
   if(row.bottom>box.bottom)scroll.scrollTop+=row.bottom-box.bottom+4
   else if(row.top<box.top)scroll.scrollTop+=row.top-box.top-4
  }
  const steady=slide&&staged&&oldY===page.y&&!page.anchor
  if(!steady)window.scrollTo(0,page.y)
  if(page.anchor){leaf.style.removeProperty('transform');afterRead(page.anchor)}
  if(!staged)updateBookmark()
  const dy=steady?0:scrollY-oldY
  if(slide&&opts.swipe){
   leaf.style.transformOrigin='50% '+(opts.pivot+dy)+'px'
   peek.style.transformOrigin='50% '+opts.pivot+'px'
  }
  const afterLand=(complete=true)=>{
   if(token!==turnId)return
   if(complete&&deferPending&&state.pending&&!state.pause&&state.selected===id){
    const cur=state.pending;setData(cur,true)
   }
   const stage=staged&&typeof Ambient!=='undefined'&&state.selected===id&&task()
   const finish=()=>{
    if(token!==turnId||!task()||state.selected!==id||document.hidden)return
    if(moving||drag){requestAnimationFrame(finish);return}
    if(staged){
     centerActiveRibbon(true);updateBookmark();fitBrief()
     if(typeof paintTrace==='function'&&(state.view==='overview'||state.view==='history'))paintTrace(task())
    }
    if(typeof Ambient!=='undefined'){
     if(stage)Ambient.setTask(stage.id,facts(stage).unclosed?'blocked':facts(stage).stale?'review':stage.phase,true)
     else Ambient.setTask(task().id,facts(task()).unclosed?'blocked':facts(task()).stale?'review':task().phase)
     const lbl=$('.desk-art-cycle i');if(lbl)lbl.textContent=asciiBadgeText()
    }
    if(staged&&Glass.sync)Glass.sync(false,true)
    else paintGlass()
    if(complete&&linked&&!popup.open)accent()
   }
   requestAnimationFrame(finish)
  }
  if(slide){
   settle((opts.x||0)+dir*stride,(opts.speed||0)*1000,-dir*stride,dy,false,afterLand)
   // A direct re-grab can keep the very same painted trailing page until
   // it leaves the screen. Never replace it with an unlit look-alike.
   if(glide&&reused&&layer.lastChild?.id==='leaf'){
    glide.trail={id:from,mode:fromMode,node:layer.lastChild,y:oldY,data:state.data}
   }
  }
  else{if(!opts.immediate)Motion.enter($('#leaf'),dir||1);afterLand()}
  if(!opts.swipe||before&&before!==document.body)refocus(task(),wasDialog,before,opts.railKey)
  else $('#spoken').textContent=t.title+' · '+phaseFor(t)+' · '+shortNote(t)
  function accent(){
   Glass.light($('.page-control'))
   if(opts.nav&&dir>0)Motion.wave('horizontal',['blocked','failed'].includes(t.phase)?'danger':'amber')
  }
  if(!staged&&!opts.immediate&&!Glass.reduced())requestAnimationFrame(()=>{if(token===turnId&&!popup.open)accent()})
  return true
 }
 function go(dir,opts={}){
  const {list,index}=selectedSequence(),t=index<0?(dir===1?list[0]:null):list[index+dir]
  if(!t)return false
  return select(t.id,{dir,nav:true,...opts})
 }
 function start(e){
  blockedClick=0
  if(drag){if(e.pointerId!==drag.id)cancel();return}
  if(!task()||popup.open||(state.collabOpen&&!expanded.matches)||e.button!==0||e.isPrimary===false||e.ctrlKey||e.shiftKey||e.metaKey||e.altKey)return
  const group=e.target.closest('#book,.page-control')
  // The whole correspondence sheet is a reading surface. Only the control
  // under the finger owns its own gesture, not its card, row or descendants.
  if(!group||e.target.closest('#taskCollab,.task-chat-fab,input,textarea,select,a,[contenteditable],.ruler,.views,.trace,.inputbox,.pick,.log-filters,summary,pre,.slide-track,.task-ribbon,.mark-kit,.collab-grid button:not(.q-chip),[data-lens-track],[data-glass-switch],[role="slider"]'))return
  const mouse=e.pointerType==='mouse'
  if(mouse&&expanded.matches&&!e.target.closest('.page-control,.hero-meta,.brief,.hero-content,#book')||mouse&&expanded.matches&&e.target.closest('h1,p,.next,button:not(.turn,.switcher)'))return
  const edge=Math.max(25,Math.min(38,innerWidth*.07))
  const selected=mouse?null:getSelection()
  if(e.clientX<edge||e.clientX>innerWidth-edge||selected&&readingSelection(selected))return
  const {list,index}=selectedSequence()
  if(index<0||list.length<2)return
  // Don't snap the previous page to its destination on a mere pointerdown.
  // On horizontal lock the previous spring is inherited, including velocity.
  // Glass must respond to contact before direction is known. On horizontal
  // lock only the visible pair and the switcher refresh as they move.
  if(!e.target.closest('[data-lens]'))Glass.armDeck?.(true)
  drag={previews:new Map(),width:innerWidth,id:e.pointerId,origin:state.selected,x:e.clientX,y:e.clientY,span:book.clientWidth+12,
   time:e.timeStamp,prevX:e.clientX,prevT:e.timeStamp,v:0,locked:false,offset:0,dir:0,
   next:list[index+1],prev:list[index-1],capture:group,from:e.target,peekY:0}
 }
 function movingPointer(e){
  const d=drag;if(!d||e.pointerId!==d.id)return
  const dx=e.clientX-d.x,dy=e.clientY-d.y,ax=Math.abs(dx),ay=Math.abs(dy)
  if(!d.locked){
   if(Math.max(ax,ay)<8)return
   if(ay>ax*.78||e.pointerType!=='mouse'&&e.timeStamp-d.time>460){drag=null;Glass.armDeck?.(false);return}
   if(ax<9||ax<ay*1.3)return
   if(!Glass.reduced()){
    d.yAtLock=scrollY
    d.pivot=d.y-(book.getBoundingClientRect?.().top??0)
   }
   const changingScroll=transfer&&glide?.dy
   // A re-grab lands the preview before starting a new turn. Measure its
   // tab while the old page is still painted; promote() invalidates layout.
   const landing=transfer&&!changingScroll&&!Glass.reduced()&&glide?.landing
   const primed=landing&&trackRibbon&&beginRibbonTrack(true,landing)
   if(primed){
    const limit=d.span-5
    primed(-Math.max(-limit,Math.min(limit,dx+glide.spring.x))/d.span,landing)
    trackRibbon=null
   }
   transfer?.(false)
   if(changingScroll&&!Glass.reduced()){
    const y=scrollY
    d.pivot+=y-d.yAtLock;d.yAtLock=y
   }
   if(d.origin!==state.selected){
    const {list,index}=selectedSequence()
    if(index<0){drag=null;Glass.armDeck?.(false);return}
    d.origin=state.selected;d.next=list[index+1];d.prev=list[index-1]
   }
   d.locked=true;stopReplay()
   if(state.view==='history')d.anchor=beforeRead()
   if(!Glass.reduced()){
    if(moving&&glide){
     if(frame)cancelAnimationFrame(frame)
     d.carry=glide;d.carryAt=e.timeStamp;d.resume=glide.onDone
     if(glide.trail&&glide.trail.data===state.data)d.previews.set(glide.trail.id,glide.trail)
     glide=null;frame=0;moving=false
    }
    if(typeof beginRibbonTrack==='function')trackRibbon=primed&&landing===d.origin?primed:beginRibbonTrack(!!d.carry)
    Glass.holdDeck?.(true)
   }
   try{d.capture.setPointerCapture(d.id)}catch{}
  }
  if(e.cancelable)e.preventDefault()
  const dt=e.timeStamp-d.prevT
  if(dt>0){
   const velocity=(e.clientX-d.prevX)/Math.max(7,dt)
   d.v=dt>=110?velocity:(d.v*.25+velocity*.75)
   d.prevT=e.timeStamp;d.prevX=e.clientX
  }
  d.distance=dx
  let visual=dx
  if(d.carry){
   const c=d.carry,seconds=Math.max(0,(e.timeStamp-d.carryAt)/1000)
   if(!GL.stepSpring(c.spring,0,c.physics,seconds))d.carry=null
   else {d.carryAt=e.timeStamp;visual+=c.spring.x}
  }
  const dir=visual>0?-1:1,target=dir>0?d.next:d.prev
  d.dir=dir
  d.offset=target?Math.sign(visual)*Math.min(Math.abs(visual),d.span-5):GL.rubberBand(visual,Math.min(76,d.span*.2),.52)
  // A scrollLeft write can force layout. Do it before attaching the
  // neighbour to the shadow tree, not after creating its full layout.
  const animate=!Glass.reduced()
  if(animate)trackRibbon?.(-d.offset/d.span)
  if(!d.paintedDir){
   // A long log is not a viewport. Scale around the grabbed point.
   if(animate)leaf.style.transformOrigin='50% '+d.pivot+'px'
   book.classList.add('turning')
  }
  if(!d.paintedDir||!animate)syncSide(d)
  else if(dir!==d.paintedDir&&!d.swapFrame){
   // A burst of sub-frame reversals paints only the final neighbour.
   // Translate the live leaf immediately; never let a stale neighbour show.
   d.swapFrame=requestAnimationFrame(()=>{
    d.swapFrame=0
    if(drag!==d)return
    syncSide(d);placeLeaves(d.offset,d.dir*d.span,d.peekY)
   })
  }
  if(animate){
   placeLeaves(d.offset,d.paintedDir*d.span,d.peekY)
   $('.page-control')?.style.setProperty('--drag',Math.max(-1,Math.min(1,dx/(d.span*.25))).toFixed(3))
  }
 }
 function backdropFor(t){
  if(!t||typeof Ambient==='undefined'||!Ambient.travel)return null
  const f=facts(t)
  return {id:t.id,tone:f.unclosed?'blocked':f.stale?'review':t.phase}
 }
 function syncSide(d){
  const dir=d.dir,target=dir>0?d.next:d.prev
  if(dir!==d.paintedDir){
   d.paintedDir=dir
   destination=backdropFor(target)
   if(!Glass.reduced()&&target){
    d.peekY=d.yAtLock-prepare(target,d)
    peek.style.transformOrigin='50% '+(d.pivot-d.peekY)+'px'
   }
   else {peek.hidden=true;resetLayer()}
   book.dataset.arriving=target?.id||'edge'
   const pager=$('.page-control')
   if(pager){pager.dataset.pull=target?dir>0?'next':'previous':'edge';Glass.mark(pager)}
  }
 }
 function release(e){
  const d=drag;if(!d||e.pointerId!==d.id)return
  // A touch starting on a child implicitly captures it. The old child loses
  // capture before the new deck owner receives gotpointercapture.
  if(e.type==='lostpointercapture'&&e.target!==d.capture&&d.capture.hasPointerCapture(d.id))return
  // Touch hardware can coalesce a run of pointermoves before lift. The last
  // coordinate can be the difference between a turn and a deliberate return.
  if(d.locked&&e.type==='pointerup'&&Number.isFinite(e.clientX)&&e.clientX!==d.x+d.distance) movingPointer(e)
  drag=null
  Glass.armDeck?.(false)
  if(!d.locked)return
  if(d.swapFrame)cancelAnimationFrame(d.swapFrame)
  syncSide(d)
  blockedClick=performance.now()+380
  const up=e.type==='pointerup'&&state.selected===d.origin&&!popup.open
  const intended=d.distance>0?-1:1
  const target=intended>0?d.next:d.prev
  const speed=e.timeStamp-d.prevT>95?0:d.v
  const toward=-intended*speed
  const dist=Math.abs(d.distance),threshold=Math.min(144,Math.max(60,d.span*.23))
  const commit=up&&target&&((dist>=threshold&&toward>-.78)||(dist>=26&&toward>.56))
  try{if(d.capture.hasPointerCapture(d.id))d.capture.releasePointerCapture(d.id)}catch{}
  const land=(x,v=speed)=>select(target.id,{dir:intended,swipe:true,span:d.span,x,speed:v,pivot:d.pivot,preview:d.previews.get(target.id),gesture:{width:d.width,anchor:d.anchor}})
  const coast=x=>{
   const preview=d.previews.get(target.id)
   if(!preview||peek.hidden||preview.data!==state.data||preview.mode==='collab'||state.view==='collab'||
    expanded.matches||Glass.reduced()||document.hidden||document.activeElement&&document.activeElement!==document.body)return land(x)
   swipingNow=true
   const step=intended*d.span
   settle(x+step,speed*1000,-step,-d.peekY,false,null,(residual,velocity)=>{
    if(state.selected!==d.origin||popup.open||!land(residual-step,velocity/1000))flush()
   })
   return true
  }
  // A second flick may commit while the preceding page is still on screen.
  // Keep both existing planes until the join crosses the viewport boundary;
  // replacing the trailing page sooner exposes a full-height gap.
  if(commit&&d.carry&&intended*d.offset>0&&!Glass.reduced()){
   const speedPx=Math.max(.9,Math.abs(speed),Math.abs(d.offset)/85)
   const start=performance.now(),spring={x:d.offset,v:-intended*speedPx*1000}
   moving=true;swipingNow=true
   glide={spring,width:d.width,jump:d.dir*d.span,dy:d.peekY,onDone:d.resume,physics:d.carry.physics}
   // A third flick can arrive before either old plane has left the stage.
   // Keep the committed target in the same transfer slot as a normal coast:
   // cancelling an animation frame must not throw away a confirmed turn.
   book.dataset.landing='true'
   const handoff=transfer=finish=>{
    if(transfer!==handoff)return
    transfer=null;delete book.dataset.landing
    if(frame)cancelAnimationFrame(frame)
    frame=0;glide=null
    if(state.selected!==d.origin||popup.open){flush();return}
    if(!d.previews.has(target.id))prepare(target,d)
    if(!land(finish?-intended*d.span:0))flush()
   }
   const cross=stamp=>{
    const x=d.offset-intended*Math.max(0,stamp-start)*speedPx
    if(x*intended>0&&!document.hidden&&!Glass.reduced()){
     spring.x=x;draw(x,d.dir*d.span,d.peekY);frame=requestAnimationFrame(cross);return
    }
    handoff(false)
   }
   frame=requestAnimationFrame(cross);return
  }
  if(commit&&coast(d.offset))return
  settle(d.offset,up?speed*1000:0,d.dir*d.span,d.peekY,true,d.resume)
 }
 // A keyboard or toolbar command must address the newly committed panel.
 document.addEventListener('keydown',()=>transfer?.(true),true)
 document.addEventListener('pointerdown',e=>{
  if(transfer&&!e.target.closest('#book,.page-control'))transfer(true)
  start(e)
 },{passive:true})
 document.addEventListener('pointermove',movingPointer,{passive:false})
 for(const type of ['pointerup','pointercancel','lostpointercapture'])document.addEventListener(type,release)
 document.addEventListener('click',e=>{
  if(e.detail>0&&(performance.now()<blockedClick||transfer&&e.target.closest('#book,.page-control'))){e.preventDefault();e.stopImmediatePropagation();blockedClick=0}
 },true)
 // Collapsing browser chrome changes height, not the distance being tracked.
 // Rotate or resize the reading column and we really do need a new capture.
 window.addEventListener('resize',()=>{if((drag?.width??glide?.width??innerWidth)!==innerWidth)cancel()})
 window.addEventListener('blur',cancel)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel()})
 matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change',cancel)
 return {select,go,cancel,clear,busy:()=>!!drag||moving,swiping:()=>!!drag||swipingNow}
})()
