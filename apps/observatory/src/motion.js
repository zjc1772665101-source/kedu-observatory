/* Liquid Glass 492a1cb optics, damped springs, and muted mineral-pastel Distortion Waves.
   Triggers only on real user actions or genuine data transitions. Never fake heartbeats. */
const Motion=(()=>{
 const active=new Set(),travels=new Map()
 let glassCanvas=null,renderer=null,frame=0,queued=0,budget=false,loss=false
 function off(){return Glass.reduced()||document.hidden}
 function animate(el,frames,duration=255,extra={}){
  if(!el?.animate||off())return
  const anim=el.animate(frames,{duration,easing:'cubic-bezier(.22,1,.36,1)',...extra})
  active.add(anim)
  anim.oncancel=anim.onfinish=()=>active.delete(anim)
  return anim
 }
 function haltWave(){
  if(frame)cancelAnimationFrame(frame);frame=0
  if(queued)cancelAnimationFrame(queued);queued=0
  if(renderer?.ok&&!renderer.lost){renderer.clearScreen('content');renderer.clear()}
  glassCanvas?.remove()
 }
 function stop(){
  haltWave()
  for(const a of active)a.cancel()
  active.clear()
  for(const [el,s] of travels)s()
  travels.clear()
 }
 function drop(){
  stop();renderer?.dispose();renderer=null;glassCanvas=null
 }
 // The menu grows from its real control. Sample the bundled spring once per
 // opening and let WAAPI composite only transform/opacity; no extra GL loop.
 function reveal(panel,source){
  if(!panel?.animate||!source?.isConnected||off()||typeof GL==='undefined')return
  const a=source.getBoundingClientRect(),b=panel.getBoundingClientRect()
  if(!a.width||!a.height||!b.width||!b.height)return
  for(const anim of active)if(anim.effect?.target===panel)anim.cancel()
  const dx=GL.clamp(a.left+a.width/2-b.left-b.width/2,-100,100)
  const dy=GL.clamp(a.top+a.height/2-b.top-b.height/2,-96,96)
  const reach={x:1,v:0},size={x:1,v:0},frames=[]
  for(let i=0;i<=26;i++){
   const p=i===26?0:reach.x,s=i===26?0:size.x
   frames.push({transform:'translate('+dx*p+'px,'+dy*p+'px) scale('+(1-.27*s)+','+(1-.34*s)+')',opacity:Math.min(1,i/5)})
   GL.stepSpring(reach,0,GL.SPRINGS.slide,1/60)
   GL.stepSpring(size,0,GL.SPRINGS.press,1/60)
  }
  animate(panel,frames,365,{easing:'linear'})
  const rows=Array.from(panel.querySelectorAll('.mark-options>.mark-act,.mark-custom'))
  if(rows.length)stagger(rows,17)
 }
 function wavePalette(tone='amber'){
  // Low-saturation mineral watercolour palettes — refined, zero harsh neon, zero blue-purple
  if(tone==='danger')return {
   colors:[[186,118,104],[206,162,126],[164,96,84],[196,144,116],[218,188,162]],
   ahead:[232,208,188],behind:[148,88,76]
  }
  if(tone==='jade')return {
   colors:[[108,162,146],[168,198,186],[198,172,128],[84,138,122],[212,224,212]],
   ahead:[224,236,228],behind:[76,124,110]
  }
  return {
   colors:[[192,158,112],[218,194,154],[124,168,152],[178,136,96],[228,216,194]],
   ahead:[236,224,202],behind:[152,118,78]
  }
 }
 function wave(shape='horizontal',tone='amber'){
  haltWave()
  if(off()||budget||loss||navigator.connection?.saveData||(navigator.deviceMemory&&navigator.deviceMemory<3))return
  queued=requestAnimationFrame(()=>{
   queued=0
   const art=$('.page-control')||$('.hero-glass'),plate=art?.querySelector('canvas:not(.tide)')
   if(!art||!plate||off())return
   const rect=art.getBoundingClientRect(),w=Math.round(rect.width),h=Math.round(rect.height)
   if(!w||!h||rect.bottom<0||rect.top>innerHeight||h>1100)return
   try{
    if(!glassCanvas){
     glassCanvas=document.createElement('canvas');glassCanvas.className='tide';glassCanvas.setAttribute('data-glass-skip','')
     glassCanvas.addEventListener('webglcontextlost',()=>{loss=true;haltWave()})
     renderer=new PRISM.WaveRenderer(glassCanvas,{alpha:true})
    }
    if(!renderer?.ok||renderer.lost)return
    const ratio=Math.min(1,Math.sqrt(380000/(w*h)))
    glassCanvas.width=Math.round(w*ratio);glassCanvas.height=Math.round(h*ratio);art.append(glassCanvas)
    const style={...WAVE.defaultStyle(shape),amplitude:6.0,aberration:.06,blur:3,lead:36,tail:68,rimWidth:2.0,cornerRadius:22,particleCount:0,particleSize:1.2,particleReach:12,
     palette:wavePalette(tone)}
    const source={x:shape==='center'?w*.65:0,y:h*.48,w:36,h:36},front=WAVE.newFront()
    renderer.setScreen(plate,w,h,style.blur)
    let start=0,prev=0,slow=0
    const particles=WAVE.makeParticles(style),dots={data:new Float32Array(particles.length*3),count:0}
    function step(ts){
     if(off()||!art.isConnected||loss){haltWave();return}
     start||=ts
     if(prev&&ts-prev>95)slow++
     if(slow>=3){budget=true;haltWave();return}
     prev=ts
     const pos=Math.min(1,(ts-start)/540)
     const p=pos*.94
     WAVE.waveFront(p,source,w,h,style,null,front);dots.count=0
     try{renderer.render(front,style,WAVE.rimLumps(front.time,w,h,22,style.rimPulse),dots,{same:true,round:true,release:90})}
     catch{budget=true;haltWave();return}
     glassCanvas.style.opacity=String(Math.min(1,(1-pos)*3.6)*.28)
     if(pos<1)frame=requestAnimationFrame(step);else haltWave()
    }
    frame=requestAnimationFrame(step)
   }catch{budget=true;haltWave()}
  })
 }
 function travel(before,el){
  if(!before||!el||off())return
  const after=el.getBoundingClientRect(),dx=before.left-after.left,dy=before.top-after.top
  const lens=el.querySelector('canvas')
  if(!lens||!after.width||Math.abs(dy)>50||Math.abs(dx)>Math.max(760,innerWidth))return
  if(Math.abs(dx)<1&&Math.abs(dy)<1)return
  travels.get(lens)?.()
  let prev=performance.now(),raf=0
  const f={x:1,v:0}
  const clear=()=>{cancelAnimationFrame(raf);lens.style.transform='';travels.delete(lens)}
  const move=now=>{
   if(!lens.isConnected||off()){clear();return}
   const more=GL.stepSpring(f,0,{omega:24,zeta:.74},Math.min(.06,Math.max(0,(now-prev)/1000)))
   prev=now
   const stretch=Math.min(1,Math.abs(f.v)/11)
   lens.style.transform='translate3d('+(dx*f.x)+'px,'+(dy*f.x)+'px,0) scale('+((1+f.x*(before.width/after.width-1))*(1+.16*stretch))+','+(1-.09*stretch)+')'
   if(more)raf=requestAnimationFrame(move);else clear()
  }
  travels.set(lens,clear);move(prev)
 }
 function lens(before,target){
  if(off())return
  Glass.sync()
  const el=$(target)
  if(!el?.closest?.('[data-lens-track]'))travel(before,el)
  Glass.light(el)
 }
 function enter(el,direction=1){
  if(!el||off())return
  for(const a of active)if(a.effect?.target===el||!a.effect?.target?.isConnected)a.cancel()
  animate(el,[{translate:(direction||1)*10+'px 0',opacity:.72},{translate:'0 0',opacity:1}],220)
 }
 function stagger(nodes,stepMs=26){
  if(off()||!nodes?.length)return
  nodes.slice(0,8).forEach((el,i)=>{
   animate(el,[{opacity:.5,translate:'0 7px'},{opacity:1,translate:'0 0'}],220,{delay:i*stepMs})
  })
 }
 function update(before,previous,unchanged){
  const t=task();if(!t||off())return
  if(before?.id!==t.id){
   if(!unchanged)animate($('.brief'),[{opacity:.82,translate:'0 4px'},{opacity:1,translate:'0 0'}],210)
   return
  }
  const tick=el=>animate(el,[{translate:'0 4px',opacity:.64},{translate:'0 0',opacity:1}],220)
  if(previous!==t.phase){
   tick($('#hero .hero-meta .tag'))
   wave('center',['blocked','failed'].includes(t.phase)?'danger':t.phase==='accepted'?'jade':'amber')
  }
  // A new report may have no measurable units at all. Let the engraved
  // seal settle once, but never on page reads, heartbeats or unchanged copy.
  if(unchanged&&state.mode==='live'&&state.view==='overview'&&state.link==='ok'&&!state.pause&&!state.pending&&
   previous===t.phase&&before.attempt===t.attempt&&t.progressAt&&t.progressAt>(before.progressAt||'')){
   const note=t.note&&before.note!==t.note&&shortNote(t,true)!==shortNote(before,true)
   const plan=t.next&&before.next!==t.next&&planText(t)!==planText(before)
   const line=note?$('#hero .summary'):plan?$('#hero .next span'):null
   const f=facts(t)
   if(line&&!f.stale&&!f.noMovement&&!f.ended){
    const r=line.getBoundingClientRect()
    if(r.width&&r.bottom>0&&r.top<innerHeight){
     animate(line,[{translate:'0 3px'},{translate:'0 0'}],216)
     const seal=$('#hero .imprint')
     if(seal?.getClientRects().length)animate(seal,[
      {transform:'rotate(-9deg) scale(.96,.82)'},{transform:'rotate(3deg) scale(1.025,1.04)',offset:.48},
      {transform:'rotate(-1deg) scale(1,.99)',offset:.78},{transform:'none'}
     ],460,{easing:'cubic-bezier(.25,.68,.35,1)'})
    }
   }
  }
  const p=before.progress,q=t.progress
  if(!p||!q||before.attempt!==t.attempt||p.unit!==q.unit)return
  const primary=state.reading==='saved'&&q.needsSave&&q.made!=null&&q.saved!=null&&q.total?'saved':'made'
  const secondary=primary==='saved'?'made':'saved'
  if(p[primary]!==q[primary])tick($('#hero .kpis strong'))
  if(q.needsSave&&p[secondary]!==q[secondary])tick($('#hero .kpis .subcount'))
  if(!p.total||p.total!==q.total||p.needsSave!==q.needsSave||q.made==null)return
  // The pale and solid lengths have different clocks. A new generated
  // unit must never make the acknowledged length jump or run backwards.
  const sweep=(layer,field)=>{
   const from=p[field],to=q[field]
   if(from==null||to==null||to<=from)return
   const el=$('#hero .meter .bar-'+layer)
   if(el)animate(el,[{transform:'scaleX('+(from/to)+')'},{transform:'scaleX(1)'}],280)
  }
  sweep('made','made')
  sweep('primary',q.needsSave?'saved':'made')
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()})
 window.addEventListener('pagehide',drop)
 matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change',e=>{if(e.matches)stop()})
 return {animate,stop,drop,wave,enter,stagger,update,lens,reveal}
})()
