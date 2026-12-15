/* Faithful Vanilla-JS port of bilalgursen/liquid-glass (492a1cb) full optics & physics:
 * - Zero artificial white borders (borderAlpha: 0, outline: undefined, no bezel.shine stroke).
 * - Outset canvas (padX/padTop/padBottom) so native WebGL2 shadows, PULL stretch & COHESION bridges never clip.
 * - Full GlassLayer physics:
 *     * Out-of-phase hover drop wobble (SPRINGS.hoverX 17/0.42 & SPRINGS.hoverY 12/0.34)
 *     * Press swell + view.grow handed to engine.ts alongside PULL rubber-band drag stretch & gel release bounce
 *     * COHESION automatic WebGL2 SDF melting bridges between neighbouring buttons/tiles + cross-bridge light
 *     * GlassActionButton gooey droplet separation/merge with anti-bulge dip bridge, merge nod & pulse bend
 *     * Surface choice glow (pointerLight: true on cards/sheets/studio with data-glass-item children)
 * - Full GlassLens travelling clear refractive lens for segmented controls ([data-lens-track])
 * - Full GlassSwitch press-to-clear inflating lens toggle with bounce & drag/flick ([data-glass-switch])
 * - Full GlassRange velocity squash-and-stretch refractive thumb slider ([data-glass-range]) */
const isDarkPalette=key=>key==='night'||key==='ember'||key==='starry'||key==='slate'||key==='plum'
const Glass=(()=>{
 const satin={rim:0,fresnel:0,mirror:0,inner:0,caustic:0,reflection:0}
 const mq=matchMedia('(prefers-reduced-motion: reduce)')
 const DH=GL.DESIGN_HEIGHT||120
 const PULL_BASE={...GL.PULL}
 const COHESION_BASE={...GL.COHESION}
 const splitDrop=state=>state==='rest'||state==='idle'
 const PRESS_SCALE=1.08,HOVER_SCALE=1.04,HOVER_GROW=.08,MAX_GROW_PX=6,DROPLET_GAP=.25
 const PULSE_TIME=.16,NOD_AT=.15,PULSE_KICK={x:24,y:20},PULSE_BEND={amount:.5,in:30,out:5,even:4,back:12}
 let physicsMode='authentic',muted=false,webgl=null,cancel=null,stop=null,webglReady=false,scrollLockUntil=0,wobbleMul=1.0
 const active=new Map()
 const tracks=new Map()
 const switches=new Map()
 const ranges=new Map()

 const highContrast=matchMedia('(forced-colors: active)')
 const coarsePtr=matchMedia('(pointer: coarse)')
 function reduced(){return muted||mq.matches||highContrast.matches}
 // The engine listens on window capture: merely suppressing paintGlass() still
 // relights every visible view on each held-pointer event. Freeze its inputs,
 // not its canvases. IO keeps reporting the real visibility through the setter.
 let deckHeld=false,armed=false,restoring=null,interrupted=false,refreshGen=0,wallOnly=false
 // The native top layer keeps the page mounted, but it cannot be
 // interacted with under a backdrop. Stop its spring/render passes while
 // covered. Keep the actual intersection sensor and dirty flags intact.
 const sheetById=id=>typeof document!=='undefined'&&document.getElementById?.(id)
 const mainSheet=sheetById('popup'),markSheet=sheetById('markDialog')
 const ownsLight=sheet=>markSheet?.open?sheet===markSheet:mainSheet?.open?sheet===mainSheet:!sheet||sheet.open
 markSheet?.addEventListener?.('close',()=>{if(!reduced()&&!document.hidden)webgl?.wake()})
 const paperViews=new WeakSet()
 function showWall(on){
  wallOnly=!!on
  if(!document.hidden&&!reduced())webgl?.wake()
 }
 const onscreen=new WeakMap()
 let tuning=null,glazeFrame=0,glazeTimer=0
 // During a turn only the moving leaves and the live dock need new samples.
 const travelling=new Set()
 let leafPair=null
 const canDraw=(view,sheet)=>(!armed&&!deckHeld||travelling.has(view))&&(wallOnly?paperViews.has(view):ownsLight(sheet)&&(tuning?view===tuning.view:!restoring||restoring.ready.has(view)))
 // A continuous edit changes one physical handle, not every glass pane.
 // The real scene and form values remain live. Park the other optical
 // layers until key-up / change / a quiet moment, then re-sample once.
 function tune(input){
  if(!webgl||reduced()||document.hidden||armed||deckHeld)return
  const touched=!!(tuning?.changed||glazeFrame)
  if(glazeFrame){cancelAnimationFrame(glazeFrame);glazeFrame=0}
  const wrap=input.closest('.glass-range')
  tuning={view:wrap?ranges.get(wrap)?.view:null,changed:touched}
  clearTimeout(glazeTimer);glazeTimer=setTimeout(settleTune,180)
 }
 function deferArt(){
  if(!tuning)return false
  tuning.changed=true
  return true
 }
 function stopTuning(){
  const changed=!!(tuning?.changed||glazeFrame)
  if(glazeFrame)cancelAnimationFrame(glazeFrame)
  clearTimeout(glazeTimer)
  glazeFrame=glazeTimer=0;tuning=null
  return changed
 }
 function settleTune(){
  if(!tuning)return
  const changed=stopTuning()
  if(!webgl||reduced()||document.hidden)return
  webgl.wake()
  if(!changed)return
  const plates=[]
  for(const [el,q] of active){
   if(el.isConnected&&onscreen.get(q.view)?.()&&!el.closest('#studioDrawer'))plates.push([el,q])
  }
  const advance=()=>{
   glazeFrame=0
   if(tuning||reduced()||document.hidden)return
   if(armed||deckHeld||restoring){glazeFrame=requestAnimationFrame(advance);return}
   while(plates.length){
    const [el,q]=plates.shift()
    if(!el.isConnected||active.get(el)!==q||!onscreen.get(q.view)?.())continue
    q.view.repaint=true;webgl?.wake()
    break
   }
   if(plates.length)glazeFrame=requestAnimationFrame(advance)
  }
  if(plates.length)glazeFrame=requestAnimationFrame(advance)
 }
 // Keep pointer-directed rim light near the hand. Only the lamp's aim
 // changes: no layout reads or shadow event target, no change to PRESS,
 // spring, backdrop, melt or the actual resting reflection. The engine
 // already keeps its sent uniforms and can skip an unchanged far rim.
 let cursorX,cursorY
 function followMouse(e){
  if(e.pointerType!=='mouse')return
  cursorX=e.clientX;cursorY=e.clientY
 }
 function addOptic(view){
  let inView=view.visible
  const step=view.step,sheet=view.canvas?.closest?.('dialog')
  if(view.canvas?.closest?.('#wallPreview'))paperViews.add(view)
  const lens=view.lens
  let near=false
  // Hysteresis keeps a slowly moving pointer from flickering at the rim.
  if(lens)view.lens=refresh=>{
   const m=lens(refresh)
   if(m?.cursorLight){view.cx=m.screenX;view.cy=m.screenY;view.rx=m.hx*(m.scale||1);view.ry=m.hy*(m.scale||1)}
   if(!m?.cursorLight||cursorX===undefined||view.held)return m
   // Compact buttons share the light they actually touch via COHESION.
   // Do not rotate an entire row's mirrors for a pointer over one key.
   const s=m.scale>0?m.scale:1,reach=view.button?(near?24:12):(near?92:64)
   near=Math.abs(cursorX-m.screenX-m.bodyX*s)<=m.hx*s+reach&&Math.abs(cursorY-m.screenY)<=m.hy*s+reach
   m.cursorLight=near
   return m
  }
  onscreen.set(view,()=>inView)
  Object.defineProperty(view,'visible',{enumerable:true,get:()=>inView&&canDraw(view,sheet)&&(!view.dormant||view.dirty||view.repaint),set:v=>{if(v&&!inView)view.dirty=true;inView=v}})
  view.step=(dt,still)=>inView&&canDraw(view,sheet)&&step(dt,still)
  webgl.add(view)
 }
 // Pause pending GPU work on the *first* eligible touch, without claiming
 // capture or suppressing a vertical pan. Key presses and controls stay native.
 function armDeck(next){
  if(next===armed)return
  armed=next
  if(!next&&!deckHeld&&!restoring){
   if(typeof releaseHidden==='function')releaseHidden()
   if(mountQueue.length&&!mountRaf)mountRaf=requestAnimationFrame(flushMountQueue)
   webgl?.wake()
  }
 }
 function followDeck(front,back){
  if(!deckHeld||reduced()||document.hidden||!front)return
  // The shadow neighbour is already measured for the page turn. Mount
  // its actual lenses now; they move into the live document on promotion.
  const face=front.firstElementChild?.firstElementChild
  if(!leafPair||leafPair.face!==face||leafPair.other!==back){
   for(const el of leafPair?.nodes||[])if(!el.isConnected)detach(el)
   travelling.clear()
   const nodes=new Set()
   for(const page of [front,back])if(page){
    const selected=page.querySelectorAll('[data-lens="card"],[data-lens="sheet"],[data-lens="pill"],[data-lens="action"],.quick-prompts [data-lens],.brief [data-lens="btn"]')
    for(const el of selected){
     const r=el.getBoundingClientRect()
     if(r.bottom<=-12||r.top>innerHeight+12||r.width<2||r.height<2)continue
     nodes.add(el)
    }
   }
   const bar=document.querySelector('.page-control')
   if(bar?.dataset.lens)nodes.add(bar)
   for(const el of nodes){
    if(!active.has(el))mount(el)
    const q=active.get(el)
    if(q){travelling.add(q.view);q.view.visible=true}
   }
   leafPair={face,other:back,nodes}
  }
  // No DOM resnapshot, theme switch or CSS surrogate while the glass moves.
  for(const view of travelling){view.exposure=undefined;view.repaint=true}
  webgl?.wake()
 }
 function endTravel(){
  if(!leafPair)return
  for(const el of leafPair.nodes){
   if(!el.isConnected){detach(el);continue}
   const q=active.get(el)
   if(q){q.view.exposure=undefined;q.view.repaint=true}
  }
  travelling.clear();leafPair=null
 }
 function holdDeck(next){
  if(deckHeld===next)return
  deckHeld=next
  if(next){
   if(restoring){cancelAnimationFrame(restoring.raf);restoring=null;interrupted=true}
   if(mountRaf)cancelAnimationFrame(mountRaf)
   mountRaf=0
   return
  }
  if(typeof releaseHidden==='function')releaseHidden()
  if(mountQueue.length&&!mountRaf)mountRaf=requestAnimationFrame(flushMountQueue)
  const continuous=!!leafPair&&!interrupted
  endTravel()
  const changed=interrupted||[...active.keys()].some(el=>!el.isConnected)
  interrupted=false
  if(continuous||!changed||!webgl||document.hidden||reduced()){webgl?.wake();return}
  reassemble(false)
 }
 function retint(){
  if(!webgl||reduced())return
  stopTuning()
  // Two fast choices can land back on the previous theme before a paint.
  // Invalidate the saved signature so drawn() still restores the live lens.
  refreshGen++
  // Color is sampled from the current palette in lens(), not at mount.
  // Withhold only the old ink until drawn() presents the new colors.
  // The element, its texture and pointer springs survive.
  for(const [el,q] of active){
   if(el.dataset.optics==='webgl2')el.dataset.optics='adjusting'
   q.domCache.dirty=q.view.dirty=q.view.repaint=true
  }
  for(const m of [switches,ranges])for(const q of m.values())q.view.dirty=q.view.repaint=true
  if(document.hidden||!active.size)return
  reassemble(true)
 }
 function reassemble(palette){
  if(restoring)cancelAnimationFrame(restoring.raf)
  // One visible optical group per frame, interruptible by the next pointer.
  // Keep the frozen canvases until their turn; leave live DOM text alone.
  const batch=restoring={ready:new Set(),raf:0,groups:null}
  if(palette)for(const m of [tracks,switches,ranges])for(const q of m.values())batch.ready.add(q.view)
  const advance=()=>{
   if(batch!==restoring)return
   if(document.hidden||reduced()){restoring=null;return}
   if(armed||deckHeld){batch.raf=requestAnimationFrame(advance);return}
   if(!batch.groups){
    const cards=[],head=[],dock=[],controls=[],others=[],front=[]
    for(const [el,q] of active){
     if(!el.isConnected||!onscreen.get(q.view)?.())continue
     const k=el.dataset.lens
     if(palette&&q.inStudio)front.push(q.view)
     else if(k==='card'||k==='sheet')cards.push([q.view])
     else if(k==='mast')head.push(q.view)
     else if(k==='dock')dock.push(q.view)
     else if(el.closest('.task-ribbon'))controls.push(q.view)
     else others.push([q.view])
    }
    const panels=[]
    if(front.length&&typeof plateBudget==='function'&&plateBudget()<180000){
     // A tray full of previews should not monopolise the first input frame.
     panels.push(front.splice(0,1))
     while(front.length)panels.push(front.splice(0,2))
    }else if(front.length)panels.push(front)
    batch.groups=[...panels,...cards,head,controls,dock,...others].filter(g=>g.length)
   }
   const group=batch.groups.shift()
   if(group){
    for(const view of group){batch.ready.add(view);view.repaint=true}
    webgl?.wake()
    batch.raf=requestAnimationFrame(advance)
   }else{restoring=null;webgl?.wake()}
  }
  batch.raf=requestAnimationFrame(()=>{batch.raf=requestAnimationFrame(advance)})
 }
 function updateBadge(){
  const el=document.getElementById('opticsState')
  if(!el)return
  if(reduced())el.textContent='光学折射 · 减动效'
  else if(webglReady)el.textContent='贴片与控件折射 · WebGL2'
  else el.textContent='光学折射 · 降级'
 }
 function applyPhysics(mode='authentic'){
  physicsMode=mode
  if(mode==='starry'){
   Object.assign(GL.PULL,PULL_BASE,{smallUntil:168,stretch:.58,smallStretchMax:.23,stretchMax:.15,releaseBounce:.51,smallReach:5,reachMax:12})
   Object.assign(GL.COHESION,COHESION_BASE,{on:true,reach:.96,reachMin:2,reachMax:9,light:.16})
   wobbleMul=1.07
  }else if(mode==='calm'){
   Object.assign(GL.PULL,PULL_BASE,{smallUntil:96,stretch:.30,smallStretchMax:.14,stretchMax:.09,releaseBounce:.26,smallReach:3.5,reachMax:8})
   Object.assign(GL.COHESION,COHESION_BASE,{on:true,reach:1.0,reachMin:2,reachMax:7,light:.10})
   wobbleMul=.60
  }else if(mode==='jelly'){
   Object.assign(GL.PULL,PULL_BASE,{smallUntil:260,stretch:.98,smallStretchMax:.34,stretchMax:.22,releaseBounce:.64,smallReach:9,reach:6,reachMax:19,follow:.14,stretchPerSpeed:12e-5})
   Object.assign(GL.COHESION,COHESION_BASE,{on:true,reach:1.2,reachMin:6,reachMax:22,light:.32,lightFade:1.4})
   wobbleMul=1.45
  }else{
   // Match the upstream 492a1cb spring, pull and cohesion constants exactly.
   Object.assign(GL.PULL,PULL_BASE)
   Object.assign(GL.COHESION,COHESION_BASE)
   wobbleMul=1
  }
  if(webgl){for(const q of active.values()){q.view.dirty=true;q.view.repaint=true}webgl.wake()}
 }
 // The preset is written to the root once, on a material change. Looking
 // it up here must not copy the entire wallpaper configuration per lens.
 function clarityProfile(){
  const mode=document.documentElement.dataset.glass||'balanced'
  if(mode==='crystal')return {frostMul:.49,blurMul:.44,edgeClear:.28,satBoost:1.10,bendMul:1.19,light:1.12}
  if(mode==='frosted')return {frostMul:1.28,blurMul:1.45,edgeClear:.14,satBoost:.96,bendMul:.85,light:.58}
  return {frostMul:.83,blurMul:.81,edgeClear:.24,satBoost:1.04,bendMul:1.05,light:1}
 }
 let palette,themeKey
 function themeTokens(){
  const th=document.documentElement.dataset.theme||'paper'
  if(!palette||themeKey!==th){palette=tokensFor(th);themeKey=th}
  return palette
 }
 function tokensFor(th){
  if(th==='starry'||th==='ember'||th==='slate'||th==='plum'){
   const space=th==='starry',sl=th==='slate',pl=th==='plum'
   return {
    dark:true,
    surface:space?[.032,.032,.036]:sl?[.034,.040,.048]:pl?[.044,.036,.044]:[.044,.040,.038],
    tintCard:space?[.044,.044,.048]:sl?[.042,.048,.058]:pl?[.054,.046,.054]:[.052,.049,.046],
    tintSheet:space?[.038,.038,.042]:sl?[.036,.042,.050]:pl?[.048,.040,.048]:[.046,.043,.040],
    tintTile:space?[.035,.035,.038]:sl?[.034,.039,.046]:pl?[.044,.038,.044]:[.042,.040,.038],
    tintFocus:space?[.066,.066,.070]:sl?[.060,.068,.078]:pl?[.072,.064,.072]:[.070,.066,.062],
    tintStudio:space?[.032,.032,.036]:sl?[.034,.038,.046]:pl?[.042,.036,.042]:[.040,.038,.036],
    tintClear:space?[.042,.042,.046]:sl?[.040,.046,.054]:pl?[.050,.044,.050]:[.048,.046,.044],
    accentHex:space?'#c6c6c3':sl?'#9ba5b0':pl?'#a89ea7':'#aea79b',trackHex:'rgba(235,235,232,.16)',
    cardFrost:.22,sheetFrost:.19,tileFrost:.15,focusFrost:.28,studioFrost:.56,clearFrost:.08,floatingFrost:.15,pillFrost:.16
   }
  }
  if(th==='peach')return {
   dark:false,surface:[.929,.894,.882],tintCard:[.98,.96,.954],tintSheet:[.972,.954,.950],
   tintTile:[.975,.956,.952],tintFocus:[.936,.886,.876],tintStudio:[.968,.948,.944],tintClear:[.954,.928,.922],
   accentHex:'#84525a',trackHex:'rgba(86,58,56,.18)',
   cardFrost:.20,sheetFrost:.16,tileFrost:.14,focusFrost:.26,studioFrost:.72,clearFrost:.08,floatingFrost:.16,pillFrost:.13
  }
  if(th==='mist')return {
   dark:false,surface:[.898,.914,.937],tintCard:[.968,.976,.988],tintSheet:[.960,.970,.984],
   tintTile:[.964,.972,.984],tintFocus:[.892,.918,.948],tintStudio:[.956,.966,.980],tintClear:[.942,.954,.972],
   accentHex:'#445c76',trackHex:'rgba(48,66,86,.18)',
   cardFrost:.19,sheetFrost:.15,tileFrost:.13,focusFrost:.25,studioFrost:.72,clearFrost:.08,floatingFrost:.15,pillFrost:.12
  }
  if(th==='ivory')return {
   dark:false,surface:[.937,.933,.925],tintCard:[.992,.992,.990],tintSheet:[.988,.988,.986],
   tintTile:[.990,.990,.988],tintFocus:[.956,.956,.954],tintStudio:[.982,.982,.980],tintClear:[.972,.972,.970],
   accentHex:'#363638',trackHex:'rgba(44,44,46,.16)',
   cardFrost:.18,sheetFrost:.14,tileFrost:.12,focusFrost:.23,studioFrost:.70,clearFrost:.07,floatingFrost:.14,pillFrost:.11
  }
  if(th==='night')return {
   dark:true,
   surface:[.034,.044,.040],tintCard:[.044,.054,.050],
   tintSheet:[.038,.046,.044],tintTile:[.036,.042,.040],
   tintFocus:[.064,.076,.070],tintStudio:[.034,.042,.040],tintClear:[.042,.050,.048],
   accentHex:'#92a39b',trackHex:'rgba(218,236,228,0.16)',
   cardFrost:.22,sheetFrost:.19,tileFrost:.15,focusFrost:.28,studioFrost:.56,clearFrost:.08,floatingFrost:.15,pillFrost:.15
  }
  if(th==='cedar')return {
   dark:false,
   surface:[.882,.910,.894],
   tintCard:[.98,.992,.986],
   tintSheet:[.974,.988,.982],
   tintTile:[.978,.990,.984],
   tintFocus:[.902,.936,.918],
   tintStudio:[.968,.982,.974],
   tintClear:[.956,.972,.964],
   accentHex:'#3b6456',
   trackHex:'rgba(34,58,48,0.18)',
   cardFrost:.19,sheetFrost:.15,tileFrost:.13,focusFrost:.25,studioFrost:.72,clearFrost:.08,floatingFrost:.15,pillFrost:.11
  }
  return {
   dark:false,
   surface:[.918,.898,.863],
   tintCard:[1,1,1],
   tintSheet:[1,1,1],
   tintTile:[1,1,1],
   tintFocus:[1,1,1],
   tintStudio:[.992,.984,.972],
   tintClear:[1,1,1],
   accentHex:'#446a5e',
   trackHex:'rgba(68,58,46,0.20)',
   cardFrost:.19,sheetFrost:.15,tileFrost:.13,focusFrost:.25,studioFrost:.72,clearFrost:.08,floatingFrost:.15,pillFrost:.11
  }
 }
 function tintedColor(base,tintKey,dark){
  if(!tintKey)return base
  if(document.documentElement.dataset.theme==='starry'){
   const starMap={active:[.162,.166,.164],accent:[.170,.170,.168],warn:[.194,.182,.158],danger:[.206,.148,.144]}
   return starMap[tintKey]||[.126,.126,.128]
  }
  const map=dark?{
   active:[.095,.184,.15],accent:[.126,.175,.162],warn:[.215,.169,.113],danger:[.239,.124,.110]
  }:{
   active:[.88,.955,.925],accent:[.975,.935,.875],warn:[.982,.942,.868],danger:[.982,.908,.888]
  }
  return map[tintKey]||base
 }

 /* ==================== 1. GlassLayer (All-Surface + Wobble + Pull + Cohesion + Droplet) ==================== */
 function detach(el){
  const q=active.get(el);if(!q)return
  q.cleanup?.()
  q.resize.disconnect();q.io?.disconnect();webgl?.remove(q.view);q.view.canvas?.remove()
  el.style.removeProperty('--glass-bend')
  el.style.scale='';el.style.translate='';el.removeAttribute('data-optics')
  active.delete(el)
 }
 function shouldSkip(el,kind,view){
  return node=>{
   if(!node||node===el||el.contains(node))return true
   if(node.hasAttribute?.('data-glass-skip'))return true
   if(view.near?.includes(node))return true
   if(node.tagName==='DIALOG')return true
   if(node.id==='studioDrawer'||node.closest?.('#studioDrawer'))return kind!=='studio'
   if(kind==='mast'&&node.closest?.('#mast'))return true
   if(kind==='dock'&&node.closest?.('.page-control'))return true
   if(kind==='pill'&&node.hasAttribute?.('data-lens'))return true
   if((kind==='card'||kind==='sheet'||kind==='tile'||kind==='tile-focus'||kind==='btn'||kind==='orb')&&node.closest?.('#hero,.sheet,#rail'))return true
   return false
  }
 }
 // The original Engine handles projection, frost, press lighting and refraction.
 // Scale only the texture, never text or hit targets. A very long history is
 // bounded both by pixel count and maximum texture side before any allocation.
 function textureScale(w,h,dpr,budget=180000){
  const pixel=Math.min(2,Math.max(1,dpr||1))
  return Math.min(1,1.05/pixel,Math.sqrt(budget/(w*h))/pixel,3072/(pixel*Math.max(w,h)))
 }
 // Time the actual lens → copied bitmap interval, not network, idle gaps,
 // dropped rAFs or unrelated input. Two consecutive long, large paints cap
 // only soft plate textures for this page. Small optics, type, the artwork,
 // CSS geometry and the user's choice of material stay at native detail.
 let longPlates=0
 function plateBudget(){return longPlates>=2?76800:180000}
 function recordPlate(area,ms){
  if(longPlates>=2||area<64000||!(ms>0&&ms<1000))return
  longPlates=ms>56?longPlates+1:0
 }
 function plateProfile({tile,focus,dialog,press,hover,dark,clarity,mode}){
  const space=mode==='starry',clarityGain=space?1.17:1
  const lift=Math.min(1,Math.max(0,press+.32*hover))
  const bend=(tile?11:8)*(1+lift*.65)*clarity.bendMul*clarityGain
  const focusFloor=focus?(dark?.42:.32):0
  const minFrost=dialog?dark?.52:.46:dark?.14:.08
  return {
   bend,zoom:1+(tile?.020:.014)*(1+lift*1.7)*clarityGain,
   frostFloor:Math.max(focusFloor,minFrost),
   relax:Math.max(.78,1-lift*.15-(space?.06:0)),
   reflection:dark?.10+lift*.12:.44+lift*.24,
   hue:dark?.90:1.04
  }
 }
 // Same projected half-extents and contact bias as the shader. For
 // expensive plates, animate the *actual* baked WebGL texture from its
 // padded origin instead of blocking presentation on another full copy.
 // Layout, pointer coordinates, outlines and the text layer never scale.
 function projectOnContact(box,pressed,alive,warm,slow){
  // A slow shader frame is evidence for the next contact. Changing
  // projection halfway through this one would stretch an already bent
  // texture a second time and could leave it enlarged after release.
  return !!box&&pressed&&!alive&&warm&&slow&&box.w*box.h>=36000
 }
 function platePose(box,point,force){
  if(Math.abs(force)<.001)return null
  const {w,h,padX,padTop}=box
  const sx=3.10*force/w,sy=2.60*force/h
  const dx=Math.max(-.5,Math.min(.5,point.x/w-.5))*force*2.6-sx*(padX+w/2)
  const dy=Math.max(-.5,Math.min(.5,point.y/h-.5))*force*2.6-sy*(padTop+h/2)
  return {scale:(1+sx).toFixed(6)+' '+(1+sy).toFixed(6),translate:dx.toFixed(3)+'px '+dy.toFixed(3)+'px'}
 }
 // A fixed, sparse constellation is part of the optical texture, not a timer.
 // It brightens near the press and bends on release with the same spring.
 function paintsStars(b,w,h,p,point,dark){
  b.save()
  b.fillStyle=dark?'#fffdf6':'#655745'
  const total=Math.max(5,Math.min(74,Math.round(w*h/4050)))
  for(let i=0;i<total;i++){
   const x=((i+.31)*.61803398875%1)*w,y=((i+.71)*.41421356237%1)*h
   const light=Math.max(0,1-Math.hypot(x-point.x,y-point.y)/152)*p
   b.globalAlpha=(dark?.34:.21)*(i%3?.75:1)+.48*light
   const r=(i%7===0?1.15:.72)+.77*light
   b.beginPath();b.arc(x,y,r,0,Math.PI*2);b.fill()
  }
  if(p>.007){
   const g=b.createRadialGradient(point.x,point.y,0,point.x,point.y,Math.min(w,h,200)*.8)
   g.addColorStop(0,'rgba(247,244,234,.34)');g.addColorStop(1,'rgba(247,244,234,0)')
   b.globalAlpha=p;b.fillStyle=g;b.fillRect(0,0,w,h)
  }
  b.restore()
 }
 // One observer for list cards, including the virtual drawer, filtered rows
 // and secondary views. Don't allocate 2D surfaces for a hidden rail.
 const observed=new Set(),seen=new WeakSet()
 // While a native list is moving, its DOM, selection and click targets
 // stay live. Do not upload textures for rows that leave in the next frame.
 let movingList=null
 const deferredTiles=new Set()
 function parkTile(el){
  if(!movingList?.contains(el))return false
  deferredTiles.add(el);return true
 }
 function changeList(next){
  if(next===movingList)return
  movingList=next
  if(!deferredTiles.size)return
  const saved=[...deferredTiles];deferredTiles.clear()
  for(const el of saved)if(el.isConnected&&seen.has(el)&&!active.has(el)&&observed.has(el))queuePlate(el)
 }
 const plateIO=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
  for(const e of entries){
   const el=e.target
   if(!observed.has(el)||!el.isConnected)continue
   // Keep frozen pixels attached while a slide is still reversible.
   if(!e.isIntersecting){
    seen.delete(el);deferredTiles.delete(el)
    if(!armed&&!deckHeld)detach(el)
    continue
   }
   seen.add(el)
   if(!active.has(el)&&!reduced())queuePlate(el)
  }
 }):null
 const queued=new Set()
 function queuePlate(el){
  if(queued.has(el)||parkTile(el))return
  queued.add(el);mountQueue.push({type:'plate',el})
  if(!mountRaf&&!deckHeld&&!armed)mountRaf=requestAnimationFrame(flushMountQueue)
 }
 function watchPlate(el){
  if(!plateIO)return false
  if(!observed.has(el)){observed.add(el);plateIO.observe(el)}
  if(seen.has(el))queuePlate(el)
  return true
 }
 function releaseHidden(){
  for(const el of active.keys())if(observed.has(el)&&!seen.has(el))detach(el)
 }
 function forgetPlates(all=false){
  for(const el of observed){
   if(!all&&el.isConnected&&el.hasAttribute('data-lens'))continue
   plateIO.unobserve(el);seen.delete(el);observed.delete(el);deferredTiles.delete(el)
  }
 }
 // A WebGL2-less browser still gets an actual changing silhouette, using
 // the original droplet integrator. This is not a substitute for refraction.
 const flatSprings=new WeakMap()
 function contour(w,h,t){
  const r=h/2,b=w-r,a=b-1.25*h*GL.clamp(t)
  const start='M'+r+' 0 H'+a,cap=' A'+r+' '+r+' 0 0 1 ',end=' H'+r+cap+'0 '+r+cap+r+' 0Z'
  if(t<=.001)return start+cap+w+' '+r+cap+b+' '+h+end
  if(t>=.965)return start+cap+(a+r)+' '+r+cap+a+' '+h+end+' M'+b+' 0'+cap+w+' '+r+cap+b+' '+h+cap+(b-r)+' '+r+cap+b+' 0Z'
  const m=(a+b)/2,x=Math.min(.91*r,(m-a)*.77),y=Math.sqrt(r*r-x*x)
  const neck=r*(1-GL.smooth(.08,.965,t)),k=Math.min((m-a-x)*.7,6)
  const l=a+x,u=b-x
  return start+cap+l+' '+(r-y)+' Q'+(l+k)+' '+(r-neck)+' '+m+' '+(r-neck)+
   ' Q'+(u-k)+' '+(r-neck)+' '+u+' '+(r-y)+' A'+r+' '+r+' 0 1 1 '+u+' '+(r+y)+
   ' Q'+(u-k)+' '+(r+neck)+' '+m+' '+(r+neck)+' Q'+(l+k)+' '+(r+neck)+' '+l+' '+(r+y)+cap+a+' '+h+end
 }
 function flatDrop(el){
  if(reduced()||document.hidden||!el.isConnected)return
  let s=flatSprings.get(el)
  if(!s){
   const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path')
   svg.setAttribute('aria-hidden','true');svg.setAttribute('class','drop-shell')
   svg.append(path);el.prepend(svg)
   s={path,svg,x:splitDrop(el.dataset.state)?1:0,v:0,frame:0,down:false,at:0}
   flatSprings.set(el,s)
   el.addEventListener('pointerdown',e=>{
    if(el.disabled||e.button!==0||el.dataset.optics!=='flat')return
    s.down=true;flatDrop(el)
   })
   for(const event of ['pointerup','pointerleave','pointercancel'])el.addEventListener(event,()=>{if(s.down){s.down=false;flatDrop(el)}})
  }
  if(s.frame)return
  s.at=performance.now()
  const run=ts=>{
   s.frame=0
   if(reduced()||document.hidden||!el.isConnected||el.dataset.optics!=='flat')return
   const dt=GL.clamp((ts-s.at)/1000,.004,.045);s.at=ts
   const apart=!s.down&&splitDrop(el.dataset.state)
   const alive=GL.stepSpring(s,apart?1:0,apart?GL.SPRINGS.dropletOut:GL.SPRINGS.dropletIn,dt)
   const w=el.clientWidth,h=el.clientHeight
   if(!w||!h)return
   s.svg.setAttribute('viewBox','0 0 '+w+' '+h)
   s.path.setAttribute('d',contour(w,h,s.x))
   if(alive)s.frame=requestAnimationFrame(run)
  }
  s.frame=requestAnimationFrame(run)
 }
 function mount(el){
  if(!el.isConnected||reduced()||active.has(el))return
  if(el.clientWidth<2||el.clientHeight<2||getComputedStyle(el).display==='none')return
  try{
   webgl=GL.getGlassEngine();if(!webgl){el.dataset.optics='flat';webglReady=false;updateBadge();if(el.dataset.lens==='action')flatDrop(el);return}
   const canvas=document.createElement('canvas')
   canvas.setAttribute('aria-hidden','true');canvas.setAttribute('data-glass-skip','')
   canvas.style.width='0px';canvas.style.height='0px'
   el.prepend(canvas)
   const ctx=canvas.getContext('2d');if(!ctx){canvas.remove();return}
   const kind=el.dataset.lens
   const isCard=kind==='card',isSheet=kind==='sheet',isStudio=kind==='studio'
   const isTile=kind==='tile',isFocusTile=kind==='tile-focus'
   const isBigSurface=isCard||isSheet||isStudio
   const isDock=kind==='dock',isMast=kind==='mast',isTrace=kind==='trace',isPill=kind==='pill',isBtn=kind==='btn',isAction=kind==='action',isSlide=kind==='slide',isOrb=kind==='orb'
   // Surfaces (card/sheet/studio) hold still & light up around pressed data-glass-item children.
   // Tiles & buttons swell with out-of-phase drop wobble, pull like gel & melt via COHESION!
   // Tiles are a texture budget, not an interaction model. Small, tappable
   // swatches participate in the same contact solver as any other button.
   // A scrolling list or a full reading surface keeps its text stationary.
   const gelTile=(isTile||isFocusTile)&&el.matches('button.st-chip,button.st-art,button.material,button.shelf-scope,[data-mark]')&&el.clientWidth<=240&&el.clientHeight<=142
   const isPlate=isCard||isSheet||(isTile||isFocusTile)&&!gelTile
   const swell=!isBigSurface&&!isTrace&&!isSlide&&!isPlate
   const isDialog=!!el.closest('dialog')
   const point={x:el.clientWidth/2,y:el.clientHeight/2}
   let keyboard=false,alive=false,arrival,plateStart=0
   const canPull=(isBtn||isAction||isOrb||isDock||isTile||isFocusTile)&&!el.hasAttribute('data-no-pull')
   const inStudio=!!el.closest('#studioDrawer')
   const inCard=!inStudio&&(isBtn||isAction)&&!!el.closest('#hero,.sheet,.collab-panel')
   const needsDom=!inStudio&&(isSlide||isPill||isAction||(!coarsePtr.matches&&(isDock||isMast)))
   const needsStageDom=inStudio&&isOrb
   let hovered=false,pressed=false,settle=0,nod=0,nodDue=false,closing=0,bend=0,bendFrom=0,bent=''
   let lastActionState=el.dataset.state||'idle'
   const press={x:0,v:0},growX={x:0,v:0},growY={x:0,v:0},scale={x:1,v:0}
   const drop={x:isAction&&splitDrop(lastActionState)?1:0,v:0}
   const open={x:0,v:0}
   const domCache={canvas:(needsDom||needsStageDom)?document.createElement('canvas'):null,ctx:null,key:'',dirty:true,at:0,near:undefined}
   let unstretched='',unstretchedAt='',cachedCssR=-1,cachedCssRTheme='',backdropSig=''
   const setBend=next=>{if(bent===next)return;bent=next;if(next)el.style.setProperty('--glass-bend',next);else el.style.removeProperty('--glass-bend')}
   const playNod=()=>{
    nodDue=false
    if(hovered){growX.v+=PULSE_KICK.x*wobbleMul;growY.v+=PULSE_KICK.y*wobbleMul}
    else nod=PULSE_TIME
   }
   let projection=null,projecting=false,plateBox,slowCopies=0
   function resetProjection(){
    if(!projecting)return
    project(0);pressed=alive=projecting=false
    press.x=press.v=growX.x=growX.v=growY.x=growY.v=0
    view.dormant=true
   }
   function project(force){
    if(!force&&!projection)return
    const p=force&&plateBox?platePose(plateBox,point,force):null
    if(projection?.scale===p?.scale&&projection?.translate===p?.translate)return
    canvas.style.translate=p?.translate||''
    canvas.style.scale=p?.scale||''
    projection=p
   }
   const view={
    canvas,ctx,dirty:true,visible:true,
    // Fixed navigation floats above the scroll plane. Keep its wobble and
    // pull, but don't form SDF bridges with buttons passing underneath.
    button:swell&&!isMast&&!isDock,
    pull:canPull&&swell,
    grow:1,
    step:(dt,still)=>{
     if(still){
      if(projecting){project(0);projecting=false}
      press.x=growX.x=growY.x=press.v=growX.v=growY.v=0
      drop.x=isAction&&splitDrop(el.dataset.state)?1:0;drop.v=0
      closing=drop.x?0:1;bendFrom=hovered?1:0;settle=nod=bend=0;nodDue=false;setBend('')
      scale.x=1;view.grow=1;return false
     }
     let moving=false
     if(isAction){
      const curState=el.dataset.state||'idle'
      if(curState!==lastActionState){
       const prev=lastActionState;lastActionState=curState
       // A receipt may arrive in the same frame as a local tap. Keep the
       // merge visible even if pending was shorter than a single frame.
       if(curState==='success'){triggerPulse(.20);if(drop.x>=NOD_AT)nodDue=true;else playNod()}
       else if(!splitDrop(curState)){if(drop.x>=NOD_AT)nodDue=true;triggerPulse(.12)}
       else if(!splitDrop(prev)||curState==='idle')playNod()
      }
     }
     // The stationary outer drawer has no physics of its own. Keep the
     // cached refracted plate while its swatches and knobs are moving.
     if(isStudio){view.dormant=true;return false}
     if(isPlate){
      // Resting glass doesn't join global cursor-only relighting. A dirty
      // texture or input reopens the view; one exact settled frame is drawn.
      view.dormant=!alive
      if(!alive)return false
      const a=GL.stepSpring(press,pressed?1:0,GL.SPRINGS.press,dt)
      const b=GL.stepSpring(growX,hovered||keyboard?1:0,GL.SPRINGS.hoverX,dt)
      const c=GL.stepSpring(growY,hovered||keyboard?1:0,GL.SPRINGS.hoverY,dt)
      if(projecting){
       view.dormant=true
       project(GL.clamp(press.x,-.48,1.25)*wobbleMul)
       if(!a&&!b&&!c){
        alive=false
        if(!pressed){project(0);projecting=false}
       }
      }else if(!a&&!b&&!c){alive=false;view.repaint=true}
      return alive
     }
     if(swell){
      const greeting=settle>0;settle=Math.max(0,settle-dt)
      const nodding=nod>0;nod=Math.max(0,nod-dt)
      const hov=hovered||pressed||view.held||greeting||nodding?1:0
      const down=pressed||view.held===true||greeting
      const wNow=down||hov||bend>0?Math.max(el.offsetWidth,1):1
      const tileLim=isTile||isFocusTile
      const maxG=tileLim?3.2:MAX_GROW_PX
      const maxS=1+(2*maxG)/wNow
      const pScale=tileLim?1.028:PRESS_SCALE
      const hScale=tileLim?1.016:HOVER_SCALE
      const target=down?Math.min(pScale,maxS):hov?Math.min(hScale,maxS):1
      const a=GL.stepSpring(press,down?1:0,GL.SPRINGS.press,dt)
      const b=GL.stepSpring(growX,hov,GL.SPRINGS.hoverX,dt)
      const c=GL.stepSpring(growY,hov,GL.SPRINGS.hoverY,dt)
      const d=GL.stepSpring(scale,target,GL.SPRINGS.press,dt)
      view.grow=scale.x
      bend=GL.clamp(bend+((greeting?1:0)-bend)*Math.min(1,dt*(greeting?PULSE_BEND.in:PULSE_BEND.out)))
      if(!greeting&&bend<.004)bend=0
      bendFrom=GL.clamp(bendFrom+(hov-bendFrom)*Math.min(1,dt*(hov>bendFrom?PULSE_BEND.even:PULSE_BEND.back)))
      if(bend>0){
       const by=bend*PULSE_BEND.amount*2*HOVER_GROW*wobbleMul
       const hNow=Math.max(el.offsetHeight,1)
       setBend(`${(1+(by*(growX.x-bendFrom)*hNow)/wNow).toFixed(4)} ${(1+by*(growY.x-bendFrom)).toFixed(4)}`)
      }else setBend('')
      if(a||b||c||d||greeting||nodding||nodDue||bend>0)moving=true
     }
     if(isAction){
      const apart=splitDrop(el.dataset.state||'idle')&&view.visible&&!pressed
      const e=GL.stepSpring(drop,apart?1:0,apart?GL.SPRINGS.dropletOut:GL.SPRINGS.dropletIn,dt)
      closing=GL.clamp(closing+(apart?-1:1)*dt*12)
      if(nodDue&&(apart||drop.x<NOD_AT))playNod()
      if(e)moving=true
     }
     if(isTrace){
      const target=el.dataset.active==='1'?1:0
      if(GL.stepSpring(open,target,GL.SPRINGS.press,dt))moving=true
     }
     return moving
    },
    drawn:()=>{
     if(!el.isConnected||canvas.parentNode!==el)return
     if(plateStart&&!document.hidden){
      const ms=performance.now()-plateStart
      if(plateBox&&plateBox.w*plateBox.h>=36000&&ms>0&&ms<1000)slowCopies=ms>22?Math.min(2,slowCopies+1):0
      recordPlate(canvas.width*canvas.height,ms)
     }
     plateStart=0
     if(el.dataset.optics!=='webgl2'){
      el.dataset.optics='webgl2'
      if(isPlate&&!restoring&&!deckHeld&&!armed&&!reduced()&&canvas.animate){
       // Crossfade the texture, never animate the hit surface or its text.
       arrival=canvas.animate([{opacity:.79},{opacity:1}],{duration:isBigSurface?275:185,easing:'ease-out'})
      }
     }
     if(!webglReady){webglReady=true;updateBadge()}
    },
    lost:()=>{resetProjection();el.dataset.optics='flat';canvas.hidden=true;view.grow=1;backdropSig='';webglReady=false;updateBadge();if(isAction)flatDrop(el)},
    lens:refresh=>{
     if(refresh)view.exposure=undefined
     const r=el.getBoundingClientRect(),w=el.offsetWidth,h=el.offsetHeight
     if(!(r.width>1&&r.height>1&&w>1&&h>1))return null
     const liveKind=el.dataset.lens||kind
     const plateCard=liveKind==='card',plateSheet=liveKind==='sheet',plateTile=liveKind==='tile',plateFocus=liveKind==='tile-focus'||isTile&&(el.getAttribute('aria-current')==='true'||el.getAttribute('aria-pressed')==='true'),plateStudio=liveKind==='studio'
     const asPlate=plateCard||plateSheet||(plateTile||plateFocus)&&!gelTile||plateStudio
     const tk=themeTokens(),cl=clarityProfile()
     const thKey=document.documentElement.dataset.theme||'paper'
     if(cachedCssR<0||cachedCssRTheme!==thKey){
      cachedCssR=parseFloat(getComputedStyle(el).borderTopLeftRadius)||0
      cachedCssRTheme=thKey
     }
     const cssR=cachedCssR
     const isPillShape=cssR>=Math.min(w,h)/2-1
     const s=Math.max(.5,scale.x)
     const p=GL.clamp(press.x,-.12,1.15),pc=projecting?0:GL.clamp(press.x)
     const tileLim=plateTile||plateFocus
     const maxG=tileLim?3.2:MAX_GROW_PX
     const maxS=1+(2*maxG)/Math.max(w,1)
     const k=swell?GL.lerp(1,Math.min(tileLim?1.028:PRESS_SCALE,maxS),p)/s:1
     const growAmt=swell?((h*(tileLim?.036:HOVER_GROW)*wobbleMul)/s):0
     const hyBase=(h/2)*k+growAmt*growY.x
     const radius=isPillShape?999:Math.min(w/2,h/2,cssR*(hyBase/(h/2)))
     const onStale=()=>{domCache.dirty=true;view.repaint=true;webgl?.wake()}

     const px=view.pulled?.sx??1, py=view.pulled?.sy??1
     const most=px===1&&py===1?0:Math.max(w,h)<=GL.PULL.smallUntil?GL.PULL.smallStretchMax:GL.PULL.stretchMax
     const melt=swell?Math.ceil(GL.cohesionSoftness(h)/4)+4:0
     const tDrop=isAction?GL.clamp(drop.x,0,1.06):0
     const pullDrop=isAction?h*(1+DROPLET_GAP)*tDrop:0
     const dropX=isAction?(w/2-h/2)*k+growAmt*GL.lerp(growX.x-growY.x,growX.x*.5,GL.smooth(0,.15,tDrop)):0
     const reach=Math.max((w/2)*k+growAmt*growX.x,isAction&&tDrop>.001?dropX+hyBase:0)

     const sh=Math.max(1,h)
     const besideFor=st=>Math.max(asPlate&&!swell?6:8,Math.ceil(reach*(1+st)-w/2+3),melt,isAction?22:0)
     const aboveFor=st=>Math.max(asPlate&&!swell?6:10,Math.ceil(hyBase*(1+st)-h/2+3),melt)
     const padX=besideFor(most)
     const padTop=aboveFor(most)
     const padBottom=padTop
     const pullRoom=most?{x:padX-besideFor(0),top:padTop-aboveFor(0)}:undefined
     const cw=w+2*padX, ch=h+padTop+padBottom

     const origin=`${padX+w/2}px ${padTop+h/2}px`
     const undo=px===1&&py===1?'':`${(1/px).toFixed(6)} ${(1/py).toFixed(6)}`
     if(!projecting&&(undo!==unstretched||(undo&&origin!==unstretchedAt))){
      canvas.style.transformOrigin=unstretchedAt=origin
      canvas.style.scale=unstretched=undo
     }

     const lx=r.left+(r.width-w)/2, ly=r.top+(r.height-h)/2
     const region={left:lx-padX,top:ly-padTop,right:lx+w+padX,bottom:ly+h+padBottom}
     const skipFn=shouldSkip(el,liveKind,view)

     const paintBackdrop=(b)=>{
      // The optical spring and the artwork have different clocks. A
      // distant cursored view is often asked for its lens, but may reuse
      // its sealed picture. Direct contact always sees the current field.
      if(view.exposure===undefined||pressed||hovered||view.held||isSlide||isTrace||isPlate)
       view.exposure=!inStudio&&typeof Ambient!=='undefined'&&Ambient.version?Ambient.version():0
      const ambVer=view.exposure
      const target=b.canvas
      const nowMs=performance.now()
      const scrolling=deckHeld||nowMs<scrollLockUntil
      let needDomDraw=false,domKey=''
      if((needsDom||needsStageDom)&&domCache.canvas){
       if(domCache.near!==view.near){domCache.near=view.near;domCache.dirty=true}
       domKey=`${thKey}:${target.width}:${target.height}:${Math.round(lx)}:${Math.round(ly)}:${Math.round(scrollX/24)}:${Math.round(scrollY/24)}`
       const moved=domKey!==domCache.key
       needDomDraw=scrolling?(!domCache.key||isSlide||needsStageDom):(domCache.dirty||(moved&&(isSlide||needsStageDom||nowMs-domCache.at>450)))
      }
      const wallpaper=document.documentElement.dataset.wallpaper||''
      const starSig=isPlate&&physicsMode==='starry'&&thKey!=='starry'?`${pc.toFixed(3)}:${Math.round(point.x+growX.x*5)},${Math.round(point.y+growY.x*4)}`:isAction?(el.dataset.state||'idle'):''
      const sig=`${refreshGen}:${target.width}x${target.height}:${thKey}:${ambVer}:${wallpaper}:${inStudio&&!isOrb?'S':needsStageDom?'G':inCard?'C':'N'}:${Math.round(region.left)},${Math.round(region.top)},${Math.round(cw)},${Math.round(ch)}:${starSig}:${domCache.at}:${domCache.key}`
      if(!needDomDraw&&backdropSig===sig)return false
      b.translate(padX,padTop)
      if(inStudio&&!isOrb){
       // Controls inside the opaque-frosted Studio drawer sit on the drawer's own clean luminous backing,
       // never bleeding through to behind-the-drawer page art or main card text!
       const gr=b.createLinearGradient(-padX,-padTop,cw,ch)
       if(tk.dark){gr.addColorStop(0,GL.rgbCss(tk.tintTile));gr.addColorStop(1,GL.rgbCss(tk.surface))}
       else{gr.addColorStop(0,'#fbf8f3');gr.addColorStop(1,'#f2ede4')}
       b.fillStyle=gr;b.fillRect(-padX,-padTop,cw,ch)
      }else if(needsStageDom){
       const gr=b.createLinearGradient(-padX,-padTop,cw,ch)
       if(tk.dark){gr.addColorStop(0,GL.rgbCss(tk.surface));gr.addColorStop(1,GL.rgbCss(tk.tintFocus))}
       else{gr.addColorStop(0,'#e2ece7');gr.addColorStop(1,'#efe4d5')}
       b.fillStyle=gr;b.fillRect(-padX,-padTop,cw,ch)
      }else{
       let sampled=false
       if(typeof Ambient!=='undefined'){
        sampled=Ambient.sampleRect(b,region.left,region.top,cw,ch,-padX,-padTop,cw,ch)
       }
       if(!sampled){
        b.fillStyle=GL.rgbCss(tk.surface)
        b.fillRect(-padX,-padTop,cw,ch)
       }
       // Balance text against mixed-light photographs before the optical pass.
       if(asPlate&&(wallpaper==='image'||wallpaper==='gradient'||wallpaper==='art')){
        b.save()
        b.globalAlpha=tk.dark?.58:wallpaper==='art'?.19:.44
        b.fillStyle=GL.rgbCss(tk.surface)
        b.fillRect(-padX,-padTop,cw,ch)
        b.restore()
       }
       if(isPlate&&physicsMode==='starry'&&thKey!=='starry'){
        const at={x:point.x+growX.x*5,y:point.y+growY.x*4}
        paintsStars(b,w,h,pc,at,tk.dark)
       }
       if(inCard){
        // Keep nested buttons luminous without washing dark action droplets into flat grey.
        if(isAction&&tk.dark){
         const st=el.dataset.state||'idle'
         b.fillStyle=st==='rest'?'rgba(34,37,36,0.28)':st==='success'?'rgba(42,68,60,0.44)':'rgba(46,56,52,0.38)'
        }else{
         b.fillStyle=tk.dark?'rgba(52,55,53,0.42)':'rgba(255,253,249,0.34)'
        }
        b.fillRect(-padX,-padTop,cw,ch)
       }
      }
      if((needsDom||needsStageDom)&&domCache.canvas){
       if(needDomDraw){
        if(!domCache.ctx)domCache.ctx=domCache.canvas.getContext('2d')
        if(domCache.canvas.width!==target.width||domCache.canvas.height!==target.height){
         domCache.canvas.width=target.width;domCache.canvas.height=target.height
        }
        const dc=domCache.ctx
        if(dc){
         const m=b.getTransform()
         dc.setTransform(1,0,0,1,0,0)
         dc.clearRect(0,0,domCache.canvas.width,domCache.canvas.height)
         dc.setTransform(m.a,m.b,m.c,m.d,m.e,m.f)
         try{
          const domRoot=needsStageDom?(el.closest('.cohesion-stage')||el.parentElement):isSlide?(el.closest('.slide-track')||document.body):isAction?(el.closest('.composer-bar,.composer,.reply-dock,.composer-foot,.sheet,.collab-panel')||el.parentElement):isPill?(el.closest('.views,.tabs,.scope-tabs,.seg-mini,.studio-seg')||document.body):document.body
          DOMPaint.drawDom(dc,domRoot,{origin:{left:lx,top:ly},region,pinnedIn:region,skip:skipFn,onStale,cacheKey:thKey})
         }catch{}
         domCache.key=domKey;domCache.dirty=false;domCache.at=nowMs
        }
       }
       if(domCache.canvas.width>0&&domCache.canvas.height>0){
        b.save();b.setTransform(1,0,0,1,0,0)
        if(isDock||isMast)b.globalAlpha=isDock?.05:.09
        b.drawImage(domCache.canvas,0,0);b.restore()
       }
      }
      backdropSig=`${refreshGen}:${target.width}x${target.height}:${thKey}:${ambVer}:${wallpaper}:${inStudio&&!isOrb?'S':needsStageDom?'G':inCard?'C':'N'}:${Math.round(region.left)},${Math.round(region.top)},${Math.round(cw)},${Math.round(ch)}:${starSig}:${domCache.at}:${domCache.key}`
     }

     const paintAround=(around,reachPx)=>{
      const box={left:lx-padX,top:ly-padTop,width:cw,height:ch}
      if(inStudio&&!isOrb){
       around.fillStyle=tk.dark?'#1c1b19':'#f7f3ec'
       around.fillRect(-reachPx,-reachPx,box.width+reachPx*2,box.height+reachPx*2)
       return
      }
      if(typeof Ambient!=='undefined'){
       Ambient.sampleRect(around,box.left-reachPx,box.top-reachPx,box.width+reachPx*2,box.height+reachPx*2,-reachPx,-reachPx,box.width+reachPx*2,box.height+reachPx*2)
      }
      // A soft window just above the surface. It lives only in the
      // reflected environment, not in the backdrop or the DOM. The native
      // curved mirror gathers it into a moving crescent at glancing angles.
      if(!tk.dark&&!asPlate&&!inStudio&&!isSlide&&!isTrace){
       const angle=GL.clamp((box.left+cw/2)/Math.max(innerWidth,1))
       const x=cw*(.34-.22*angle),y=-reachPx*.52
       const key=around.createRadialGradient(x,y,0,x,y,reachPx*2.12)
       const beam=GL.lerp(.54,.66,pc)*cl.light
       key.addColorStop(0,'rgba(255,252,246,'+beam+')')
       key.addColorStop(.45,'rgba(255,252,246,'+beam*.66+')')
       key.addColorStop(1,'rgba(255,252,246,0)')
       around.fillStyle=key
       around.fillRect(-reachPx,-reachPx,box.width+reachPx*2,box.height+reachPx*2)
      }
      if((isDock||isMast)&&!asPlate&&!coarsePtr.matches&&!deckHeld&&performance.now()>=scrollLockUntil){
       // dom-snapshot keeps a single SVG entry per node. Use the same theme
       // key for refraction and reflection; otherwise each invalidates the other.
       try{DOMPaint.drawAround(around,document.body,box,reachPx,{skip:skipFn,onStale,cacheKey:thKey})}catch{}
      }
     }
     const mirrorRef={paint:paintAround,height:Math.min(sh,asPlate?56:sh),live:isSlide||isTrace||!tk.dark&&deckHeld&&!isDock&&!isMast}

     if(asPlate){
      // The studio has its own bezel. Reading plates use BAND refraction:
      // original inward normal, a deeper rounded field and no RGB separation.
      const tkTile=plateTile||plateFocus
      const profile=plateProfile({tile:tkTile,focus:plateFocus,dialog:isDialog,press:pc,hover:GL.clamp((growX.x+growY.x)/2),dark:tk.dark,clarity:cl,mode:physicsMode})
      if(isBigSurface){plateBox={w,h,padX,padTop};plateStart=performance.now()}
      const quality=textureScale(cw,ch,window.devicePixelRatio,plateBudget())
      const scaleBack=quality===1?'':'scale('+(1/quality).toFixed(7)+')'
      if(canvas.style.transform!==scaleBack||canvas.style.transformOrigin!=='0px 0px'){
       canvas.style.transformOrigin='0 0'
       canvas.style.transform=scaleBack
      }
      const shortSide=Math.min(w,h),unit=shortSide*quality/DH
      const rawBevel=DH*(tkTile?.38:.42)
      const bevel=Math.min(rawBevel,radius*quality/Math.max(unit,1e-3)*1.2)
      const baseFrost=plateStudio?tk.studioFrost:plateCard?tk.cardFrost:plateFocus?tk.focusFrost:plateSheet?tk.sheetFrost:tk.tileFrost
      const frost=plateStudio?Math.max(.76,Math.min(.90,baseFrost)):Math.max(profile.frostFloor,Math.min(.86,baseFrost*cl.frostMul*profile.relax))
      const baseBlur=plateStudio?4.8:plateCard?2.3:plateSheet?2:1.45
      const blur=Math.max(.75,baseBlur*cl.blurMul*quality)
      const bezDepth=plateStudio?Math.min(24,shortSide*.34)*quality:0
      const baseTint=plateStudio?tk.tintStudio:plateCard?tk.tintCard:plateFocus?tk.tintFocus:plateSheet?tk.tintSheet:tk.tintTile
      const color=tintedColor(baseTint,el.dataset.tint,tk.dark)
      // Let the actual refractive edge yield towards the contact. The body
      // stays a stable scroll/selection target; its text is never scaled.
      const flex=plateStudio||projecting?0:GL.clamp(press.x,-.48,1.25)*wobbleMul
      const dx=GL.clamp(point.x/w-.5,-.5,.5)*flex*2.6
      const dy=GL.clamp(point.y/h-.5,-.5,.5)*flex*2.6
      return {
       left:-padX-el.clientLeft,top:-padTop-el.clientTop,width:cw*quality,height:ch*quality,
       unit,cx:(padX+w/2+dx)*quality,cy:(padTop+h/2+dy)*quality,
       hx:(w/2+flex*1.55)*quality,hy:(h/2+flex*1.3)*quality,radius:radius*quality,bodyX:0,
       bevel,band:plateStudio?rawBevel*.35*.75:Math.min(32,Math.max(8,20*quality/unit)),
       shadow:0,shadowSoftness:0,shadowOffset:0,
       strength:plateStudio?.28:tkTile?.52:tk.dark?.81:.74,
       color,surface:tk.surface,edgeClear:plateStudio?cl.edgeClear:0,
       border:undefined,borderAlpha:0,outline:undefined,
       refraction:{
        paint:b=>{b.save();b.scale(quality,quality);const ok=paintBackdrop(b);b.restore();return ok},
        refract:plateStudio?46:Math.min(32,profile.bend*quality/unit),magnify:plateStudio?0:profile.zoom-1,dispersion:plateStudio?.18:0,
        blurCenter:.18,blurEdge:plateStudio?1.6:.58,frost,blur,blurMix:plateStudio?.84:cl.light<1?.92:cl.light>1?.37:.57,
        bezel:plateStudio?{depth:bezDepth,bend:bezDepth*1.15*cl.bendMul,zoom:1,split:.20,shine:0}:undefined
       },
       reflection:plateStudio?mirrorRef:undefined,
       tune:tk.dark?{...satin,saturation:profile.hue*cl.satBoost,frostEdge:1,reflection:profile.reflection}
        :plateStudio?{saturation:1.60*cl.satBoost,frostEdge:.50,mirror:1.12,rim:0,fresnel:.48,inner:.04,reflection:.68,caustic:.58}
        :tkTile?{saturation:profile.hue,frostEdge:.73,mirror:0,rim:0,fresnel:0,inner:0,reflection:profile.reflection,caustic:0}
        :{saturation:profile.hue*cl.satBoost,frostEdge:.42,mirror:0,rim:GL.lerp(.48,.58,pc)*cl.light,rimWidth:.75,fresnel:GL.lerp(.85,.98,pc),inner:.10,reflection:profile.reflection,caustic:.35*cl.light},
       cursorLight:false,pointerLight:!tk.dark&&!projecting,screenX:r.left+r.width/2,screenY:r.top+r.height/2,
       scale:r.width/Math.max(w*quality,1e-3)
      }
     }

     if(isTrace){
      const extra=open.x*14
      const hx=Math.min(w/2,(w*.46)+extra*.5)
      const unit=sh/DH
      const bevel=GL.lerp(DH*.42,62,GL.clamp(open.x))
      return {
       left:-padX-el.clientLeft,top:-padTop-el.clientTop,width:cw,height:ch,
       unit,cx:padX+w/2,cy:padTop+h/2,hx,hy:(h/2)*(1+GL.clamp(open.x)*.16),radius:999,bodyX:0,
       bevel,shadow:0,shadowSoftness:34*GL.lerp(.6,1,GL.clamp(open.x)),shadowOffset:22*GL.lerp(.5,1,GL.clamp(open.x)),
       strength:1,color:tk.tintClear,surface:tk.surface,edgeClear:tk.dark?0:cl.edgeClear,
       border:undefined,borderAlpha:0,outline:undefined,
       refraction:{paint:(b)=>{
        b.translate(padX,padTop)
        if(typeof Ambient!=='undefined')Ambient.sampleRect(b,region.left,region.top,cw,ch,-padX,-padTop,cw,ch)
        const pEl=el.closest('.ruler'),cEl=pEl?.querySelector('.ruler-art')
        if(cEl&&cEl.width&&cEl.height){
         const box=cEl.getBoundingClientRect()
         if(box.width&&box.height){
          const kx=cEl.width/box.width,ky=cEl.height/box.height
          b.drawImage(cEl,(region.left-box.left)*kx,(region.top-box.top)*ky,cw*kx,ch*ky,-padX,-padTop,cw,ch)
         }
        }
       },refract:GL.lerp(30,44,GL.clamp(open.x)),magnify:.16+GL.clamp(open.x)*.18,dispersion:.14,blurCenter:.2,blurEdge:1.8,frost:.04},
       reflection:mirrorRef,
       tune:{rim:.24,fresnel:.65,inner:.75,reflection:.85,caustic:.8,mirror:1.1,saturation:1.28},
       cursorLight:true,pointerLight:true,screenX:r.left+r.width/2,screenY:r.top+r.height/2
      }
     }

     if(isSlide){
      const unit=sh/DH
      const sx=parseFloat(el.dataset.sx||'1')||1
      const sy=parseFloat(el.dataset.sy||'1')||1
      const livePc=Math.min(1,Math.max(pc,parseFloat(el.dataset.live||'0')||0))
      const doneTint=el.dataset.done==='1'
      const frostSlide=doneTint?.22:GL.lerp(.24,.06,livePc)
      return {
       left:-padX-el.clientLeft,top:-padTop-el.clientTop,width:cw,height:ch,
       unit,cx:padX+w/2,cy:padTop+h/2,hx:(w/2)*sx,hy:(h/2)*sy,radius:999,bodyX:0,
       bevel:GL.lerp(DH*.42,62,livePc),
       shadow:0,shadowSoftness:34*GL.lerp(.6,1,livePc),shadowOffset:22*GL.lerp(.5,1,livePc),
       strength:1,color:doneTint?tintedColor(tk.tintClear,'active',tk.dark):tk.tintClear,surface:tk.surface,edgeClear:tk.dark?0:cl.edgeClear,
       border:undefined,borderAlpha:0,outline:undefined,
       refraction:{paint:paintBackdrop,refract:GL.lerp(36,44,livePc),magnify:.16,dispersion:.12,blurCenter:.35,blurEdge:2.2,frost:frostSlide},
       reflection:mirrorRef,
       tune:{rim:.24,fresnel:.65,inner:.78,reflection:.88,caustic:.85,mirror:1.1,saturation:1.28},
       cursorLight:true,pointerLight:true,screenX:r.left+r.width/2,screenY:r.top+r.height/2,
       scale:r.width/Math.max(w,1e-3)
      }
     }

     if(isAction){
      const unit=sh/DH
      const hy=hyBase*py
      const bridge=h*.34*py*GL.smooth(0,.15,tDrop)*(1-GL.smooth(.8,1,tDrop))
      const dip=Math.hypot(hy,(pullDrop*k*px)/2)-hy
      const droplet=tDrop>.001?{x:dropX*px,r:hy,k:GL.lerp(bridge,Math.min(bridge,4*dip),closing)}:undefined
      const curState=el.dataset.state||'idle'
      const isRest=curState==='rest',merge=1-GL.clamp(tDrop),energy=Math.max(pc,merge*.65)
      const actionColor=isRest?tk.tintClear:tintedColor(tk.tintClear,curState==='success'?'active':curState==='pending'?'active':'active',tk.dark)
      const actionFrost=isRest?Math.max(.14,(tk.clearFrost+.08)*cl.frostMul):Math.max(.06,(tk.dark?tk.clearFrost*.72:tk.clearFrost)*cl.frostMul)
      return {
       left:-padX-el.clientLeft,top:-padTop-el.clientTop,width:cw,height:ch,room:pullRoom,
       unit,cx:padX+w/2,cy:padTop+h/2,
       hx:((w/2-pullDrop/2)*k+growAmt*growX.x)*px,hy,radius:999,bodyX:(-pullDrop/2)*k*px,droplet,
       bevel:GL.lerp(DH*.42,62,Math.max(pc,merge*.35)),
       shadow:0,shadowSoftness:34*GL.lerp(.6,1,pc),shadowOffset:20*GL.lerp(.5,1,pc),
       strength:isRest?.78:1,color:actionColor,surface:tk.surface,edgeClear:tk.dark?(isRest?.04:.12):cl.edgeClear,
       border:undefined,borderAlpha:0,outline:undefined,
       refraction:{paint:paintBackdrop,refract:GL.lerp(48,40,pc),magnify:isRest?.05:.085,dispersion:isRest?.08:.16,blurCenter:(isRest?.42:.24)*cl.blurMul,blurEdge:1.95,frost:actionFrost},
       reflection:mirrorRef,
       tune:tk.dark?(isRest
         ?{rim:.14*cl.light,rimWidth:.66,fresnel:.26,inner:.04,reflection:.12,caustic:.10,mirror:.36,saturation:1.12*cl.satBoost,frostEdge:.64}
         :{rim:GL.lerp(.26,.44,energy)*cl.light,rimWidth:.74,fresnel:GL.lerp(.46,.70,energy),inner:.09,reflection:GL.lerp(.28,.48,energy),caustic:GL.lerp(.24,.46,energy),mirror:.72,saturation:1.24*cl.satBoost,frostEdge:.32})
        :(isRest
         ?{rim:.42*cl.light,rimWidth:.76,fresnel:.66,inner:.11,reflection:.52,caustic:.48,mirror:.74,saturation:1.18*cl.satBoost,frostEdge:.44}
         :{rim:GL.lerp(.69,.86,pc)*cl.light,rimWidth:.87,fresnel:GL.lerp(.99,1.18,pc),inner:.19,reflection:.94,caustic:.96,mirror:1.15,saturation:1.45*cl.satBoost,frostEdge:.22}),
       cursorLight:!tk.dark||!isRest,pointerLight:!tk.dark||!isRest||pc>.04,screenX:r.left+r.width/2,screenY:r.top+r.height/2,
       scale:r.width/Math.max(w*px,1e-3)
      }
     }

     // Navigation and send keep the original lens and spring. At rest
     // separation comes from tone, not a permanent metallic rim.
     const unit=sh/DH
     const rawBevel=GL.lerp(DH*.42,62,pc)
     const bevel=isPillShape?rawBevel:Math.min(rawBevel,(radius/Math.max(unit,1e-3))*1.2)
     const isFloating=isDock||isMast
     const baseF=isFloating?tk.floatingFrost:isPill?tk.pillFrost:isOrb?.10:tk.clearFrost
     // A resting segmented selection still needs to read on a near-black backdrop.
     const color=el.dataset.tint?tintedColor(tk.tintClear,el.dataset.tint,tk.dark):isPill&&tk.dark?tk.tintFocus:tk.tintClear
     return {
      left:-padX-el.clientLeft,top:-padTop-el.clientTop,width:cw,height:ch,room:pullRoom,
      unit,cx:padX+w/2,cy:padTop+h/2,
      hx:((w/2)*k+growAmt*growX.x)*px,hy:hyBase*py,radius,bodyX:0,
      bevel,band:isPillShape?undefined:rawBevel*.35,
      shadow:0,
      shadowSoftness:34*GL.lerp(.6,1,pc),
      shadowOffset:20*GL.lerp(.5,1,pc),
      strength:1,
      color,surface:tk.surface,edgeClear:tk.dark||isPill?0:cl.edgeClear,
      border:undefined,borderAlpha:0,outline:undefined,
      refraction:{
       paint:paintBackdrop,
       refract:GL.lerp(48,40,pc),
       magnify:isPill?.12:isOrb?.15:isFloating?.08:.09,
       dispersion:.08+.05*pc,
       blurCenter:(isFloating?1.05:isPill?.48:isOrb?.15:.22)*cl.blurMul,
       blurEdge:1.64,
       frost:Math.max(.05,Math.min(.46,baseF*cl.frostMul))
      },
      reflection:mirrorRef,
      tune:tk.dark?{...satin,saturation:1.1*cl.satBoost,frostEdge:1,reflection:(isFloating||isPill)?pc*.045:0}
        :{rim:(isFloating?.86:isPill?.61:.82)*cl.light*GL.lerp(.82,1,pc)+.18*pc,rimWidth:.83,fresnel:GL.lerp(.96,1.16,pc),inner:.085,reflection:.72,caustic:.86,mirror:1.06,saturation:1.32*cl.satBoost,frostEdge:.42},
      cursorLight:!tk.dark,pointerLight:!tk.dark||(isFloating||isPill)&&pc>.04,screenX:r.left+r.width/2,screenY:r.top+r.height/2,
      scale:r.width/Math.max(w*px,1e-3)
     }
    }
   }
   const isDisabled=()=>el.matches(':disabled,[aria-disabled="true"]')
   const mark=(invalidateDom=true)=>{if(invalidateDom)domCache.dirty=true;view.dirty=true;if(!document.hidden)webgl?.wake()}
   const triggerPulse=(hold=PULSE_TIME)=>{
    if(!swell||isDisabled()&&!(isAction&&el.dataset.state==='success')||reduced())return
    if(hovered){growX.v+=PULSE_KICK.x*wobbleMul;growY.v+=PULSE_KICK.y*wobbleMul}
    settle=Math.max(settle,hold)
    webgl?.light(view)
    mark(false)
   }
   const activate=()=>{
    if(isPlate){
     const projectNow=projecting||projectOnContact(plateBox,pressed,alive,el.dataset.optics==='webgl2',longPlates>=2||slowCopies>=2)
     alive=true
     if(projectNow){projecting=true;view.dormant=true;webgl?.wake();return}
     view.dormant=false
    }
    mark(false)
   }
   const onEnter=e=>{if(isBigSurface||e.pointerType!=='mouse'||isDisabled())return;if(isMast&&(e.target.closest?.('.mast-more,.mast-more-menu,[role="menu"]')||el.querySelector('#mastMore[open]')))return;hovered=true;activate()}
   const onLeave=()=>{if(!hovered&&!pressed)return;pressed=false;hovered=false;activate()}
   const onDown=e=>{
    if(isDisabled()||e.button!==0)return
    if(isMast&&(e.target.closest?.('.mast-more,.mast-more-menu,[role="menu"]')||el.querySelector('#mastMore[open]')))return
    if(isPlate){
     if(e.target.closest('[data-lens]')!==el)return
     const box=el.getBoundingClientRect()
     point.x=e.clientX-box.left;point.y=e.clientY-box.top
    }
    pressed=true;activate()
   }
   const onUp=e=>{
    if(!pressed)return
    if(e.type==='pointerup'&&!deckHeld){
     // Touch has no hover phase. Inject a finite, anisotropic release into
     // the real spring rather than relying on a synthetic hover animation.
     if(swell){
      growX.v+=14*wobbleMul;growY.v+=9*wobbleMul
      scale.v+=.95*wobbleMul
     }else if(isPlate)press.v+=9
    }
    if(isPlate&&physicsMode==='starry'){
     // Kick the refractive shoulder on release, biased to the pressed side.
     growX.v+=(point.x/Math.max(1,el.clientWidth)-.5)*7
     growY.v+=(point.y/Math.max(1,el.clientHeight)-.5)*7
    }
    pressed=false;activate()
   }
   const onFocus=()=>{keyboard=el.matches(':focus-visible');if(keyboard)activate()}
   const onBlur=()=>{if(keyboard){keyboard=false;activate()}}
   if(isPlate){
    el.addEventListener('focus',onFocus);el.addEventListener('blur',onBlur)
   }
   if(swell||isPlate){
    el.addEventListener('pointerenter',onEnter)
    el.addEventListener('pointerleave',onLeave)
    el.addEventListener('pointerdown',onDown)
    el.addEventListener('pointerup',onUp)
    el.addEventListener('pointercancel',onUp)
    el.addEventListener('lostpointercapture',onUp)
   }
   const cleanup=()=>{
    resetProjection();arrival?.cancel()
    if(isPlate){el.removeEventListener('focus',onFocus);el.removeEventListener('blur',onBlur)}
    if(swell||isPlate){
     el.removeEventListener('pointerenter',onEnter)
     el.removeEventListener('pointerleave',onLeave)
     el.removeEventListener('pointerdown',onDown)
     el.removeEventListener('pointerup',onUp)
     el.removeEventListener('pointercancel',onUp)
     el.removeEventListener('lostpointercapture',onUp)
    }
   }
   const resize=new ResizeObserver(()=>{cachedCssR=-1;mark(true)});resize.observe(el)
   const io=!observed.has(el)&&typeof IntersectionObserver==='function'?new IntersectionObserver(([e])=>{view.visible=e.isIntersecting;if(view.visible)mark(true)}):null
   if(io&&(isPlate||restoring))view.visible=false
   io?.observe(el);active.set(el,{view,resize,io,domCache,kind,cleanup,triggerPulse,isPlate,inStudio,resetProjection});addOptic(view);mark(true)
  }catch{detach(el);el.dataset.optics='flat';updateBadge()}
 }

 /* ==================== 2. GlassLens Travelling Segmented Lens ([data-lens-track]) ==================== */
 const OPTION_UNITS=80,LENS_OPTICS=(OPTION_UNITS*1.35)/120,TRAVEL_W=.12,TRAVEL_H=.35
 function detachTrack(root){
  const t=tracks.get(root);if(!t)return
  t.cleanup();tracks.delete(root)
 }
 function mountTrack(root){
  if(!root.isConnected||reduced()||tracks.has(root))return
  if(root.clientWidth<2||root.clientHeight<2||getComputedStyle(root).display==='none')return
  webgl=GL.getGlassEngine();if(!webgl)return
  const canvas=document.createElement('canvas')
  canvas.setAttribute('aria-hidden','true');canvas.setAttribute('data-glass-skip','')
  canvas.style.cssText='position:absolute;z-index:30;max-width:none;pointer-events:none;width:0;height:0'
  root.prepend(canvas)
  const ctx=canvas.getContext('2d');if(!ctx){canvas.remove();return}
  let target=null,activeLens=false,pressed=false,finger=-1,dragX=null,dragY=0,wasTraveling=false,downX=0,moved=false
  const mx={x:0,v:0},my={x:0,v:0},mw={x:0,v:0},mh={x:0,v:0},press={x:0,v:0}
  const opts=()=>[...root.querySelectorAll('button,[role="tab"],[role="radio"]')].map(el=>{
   const a=root.getBoundingClientRect(),b=el.getBoundingClientRect()
   return {el,x:b.left-a.left+b.width/2,y:b.top-a.top+b.height/2,w:b.width,h:b.height}
  })
  const currentOpt=()=>{
   const list=opts()
   return list.find(o=>o.el.getAttribute('aria-pressed')==='true'||o.el.getAttribute('aria-selected')==='true'||o.el.getAttribute('aria-checked')==='true')||list[0]||null
  }
  const nearest=(x,y,list=opts())=>{
   let best=null,d=Infinity
   for(const o of list){const dd=Math.hypot(o.x-x,o.y-y);if(dd<d){d=dd;best=o}}
   return best
  }
  const place=b=>{mx.x=b.x;my.x=b.y;mw.x=b.w;mh.x=b.h;mx.v=my.v=mw.v=mh.v=0}
  const paintTrack=(back,front,padX,padTop)=>{
   const tk=themeTokens()
   const rootRect=root.getBoundingClientRect()
   const cw=root.offsetWidth+2*padX,ch=root.offsetHeight+padTop+Math.round((target?.h||36)*1.1+8)
   if(typeof Ambient!=='undefined'){
    Ambient.sampleRect(back,rootRect.left-padX,rootRect.top-padTop,cw,ch,-padX,-padTop,cw,ch)
   }
   const stRoot=getComputedStyle(root)
   const rad=parseFloat(stRoot.borderTopLeftRadius)||999
   back.beginPath();back.roundRect(0,0,root.offsetWidth,root.offsetHeight,Math.min(rad,root.offsetHeight/2))
   back.fillStyle=tk.dark?'rgba(26,36,33,0.74)':'rgba(250,246,238,0.55)';back.fill()
   const inkMain=tk.dark?'#f5f5ee':'#221e1a',inkMute=tk.dark?'#c3d0ca':'#5a5248'
   for(const o of opts()){
    const el=o.el,st=getComputedStyle(el)
    const text=(el.innerText||el.textContent||'').trim().replace(/\s+/g,' ')
    if(!text)continue
    for(const [c2,col] of [[back,inkMute],[front,inkMain]]){
     c2.font=`${st.fontStyle} 600 ${st.fontSize} ${st.fontFamily}`
     c2.textAlign='center';c2.textBaseline='middle';c2.fillStyle=col
     c2.fillText(text,o.x,o.y,Math.max(1,o.w-6))
    }
   }
  }
  const stopLens=()=>{
   activeLens=false;press.x=press.v=0;wasTraveling=false
   if(target)place(target)
   delete root.dataset.glassMoving;delete root.dataset.glassTraveling
   view.dirty=true
  }
  const view={
   canvas,ctx,dirty:false,visible:true,
   step:(dt,still)=>{
    if(!activeLens||!target)return false
    if(still){stopLens();return false}
    let goal=target
    const dragging=dragX!==null
    if(dragging){
     const list=opts(),near=nearest(dragX,dragY,list)
     if(near&&list.length){
      const xs=list.map(o=>o.x)
      goal={x:GL.clamp(dragX,Math.min(...xs),Math.max(...xs)),y:near.y,w:near.w,h:near.h}
     }
    }
    const sp=dragging?GL.SPRINGS.drag:GL.SPRINGS.slide
    const a=GL.stepSpring(mx,goal.x,sp,dt)
    const b=GL.stepSpring(my,goal.y,sp,dt)
    const c=GL.stepSpring(mw,goal.w,sp,dt)
    const d=GL.stepSpring(mh,goal.h,sp,dt)
    const traveling=!dragging&&Math.hypot(mx.x-goal.x,my.x-goal.y)>target.w*.05
    if(wasTraveling&&!traveling&&!pressed)webgl?.light(view,{brief:true})
    wasTraveling=traveling
    const open=pressed||traveling
    if(open)root.dataset.glassTraveling='';else delete root.dataset.glassTraveling
    const e=GL.stepSpring(press,open?1:0,GL.SPRINGS.press,dt)
    const moving=a||b||c||d||e
    if(!moving&&!pressed&&!webgl?.lit(view))stopLens()
    return moving
   },
   lens:()=>{
    if(!activeLens||!target)return null
    const tk=themeTokens()
    const p=GL.clamp(press.x,-.12,1.15),pc=GL.clamp(press.x),frost=1-pc
    const padX=16,tall=Math.max(target.h,mh.x)
    const padTop=Math.round(tall*.32+6),padBottom=Math.round(tall*1.1+8)
    const box=root.getBoundingClientRect()
    const unit=mh.x/OPTION_UNITS
    const hx=(mw.x/2)*(1+TRAVEL_W*p*wobbleMul),hy=(mh.x/2)*(1+TRAVEL_H*p*wobbleMul)
    const bevel=GL.lerp(OPTION_UNITS*.42,62*LENS_OPTICS,pc)
    return {
     left:-padX,top:-padTop,width:root.offsetWidth+2*padX,height:root.offsetHeight+padTop+padBottom,
     unit,cx:padX+mx.x,cy:padTop+my.x,hx,hy,radius:999,bodyX:0,
     bevel,shadow:0,shadowSoftness:34*LENS_OPTICS*GL.lerp(.6,1,pc),shadowOffset:22*LENS_OPTICS*GL.lerp(.5,1,pc),
     strength:Math.max(1e-4,pc),color:tk.tintCard,surface:tk.surface,edgeClear:0,
     border:undefined,borderAlpha:0,outline:undefined,
     refraction:{
      paint:(back,front)=>{back.translate(padX,padTop);front.translate(padX,padTop);paintTrack(back,front,padX,padTop)},
      refract:GL.lerp(6,37,pc)*LENS_OPTICS*GL.lerp(.06,1,pc),
      magnify:.14*pc,dispersion:.12*pc,blurCenter:GL.lerp(.35,3.2,frost),blurEdge:GL.lerp(2.2,3.2,frost),frost:frost*.65
     },
     cursorLight:true,pointerLight:true,screenX:box.left+mx.x,screenY:box.top+my.x
    }
   },
   drawn:()=>{if(activeLens)root.dataset.glassMoving=''},
   lost:()=>{pressed=false;finger=-1;dragX=null;stopLens()}
  }
  const syncTarget=(slide=true)=>{
   const next=currentOpt()
   if(!next)return
   const same=target&&['x','y','w','h'].every(k=>Math.abs(next[k]-target[k])<.5)
   if(same)return
   if(!slide||!target||reduced()){target=next;place(next);return}
   if(!activeLens){place(target);activeLens=true}
   target=next;webgl?.wake()
  }
  const localX=e=>e.clientX-root.getBoundingClientRect().left
  const onMove=e=>{
   if(e.pointerId!==finger)return
   const x=localX(e)
   if(!moved&&Math.abs(x-downX)<4)return
   moved=true;dragX=x;dragY=e.clientY-root.getBoundingClientRect().top
   if(!activeLens&&target){place(target);activeLens=true}
   webgl?.wake()
  }
  const onUp=e=>{
   if(e.pointerId!==finger)return
   finger=-1;pressed=false
   removeEventListener('pointermove',onMove);removeEventListener('pointerup',onUp);removeEventListener('pointercancel',onUp)
   if(moved&&dragX!==null&&e.type==='pointerup'){
    const near=nearest(dragX,dragY)
    if(near&&near.el.getAttribute('aria-pressed')!=='true'){near.el.click()}
   }
   dragX=null;webgl?.wake()
  }
  const onDown=e=>{
   if(e.button!==0||finger!==-1||reduced()||!target)return
   if(!e.target.closest('button,[role="tab"],[role="radio"]'))return
   pressed=true;finger=e.pointerId;moved=false;downX=localX(e)
   if(!activeLens){place(target);activeLens=true}
   addEventListener('pointermove',onMove);addEventListener('pointerup',onUp);addEventListener('pointercancel',onUp)
   webgl?.wake()
  }
  root.addEventListener('pointerdown',onDown)
  const mo=new MutationObserver(()=>syncTarget(true))
  mo.observe(root,{subtree:true,attributes:true,attributeFilter:['aria-pressed','aria-selected','aria-checked']})
  const ro=new ResizeObserver(()=>{if(!activeLens)syncTarget(false)})
  ro.observe(root)
  const io=typeof IntersectionObserver==='function'?new IntersectionObserver(([e])=>{view.visible=e.isIntersecting}):null
  io?.observe(root)
  syncTarget(false);addOptic(view)
  tracks.set(root,{
   view,syncTarget,
   cleanup:()=>{
    webgl?.remove(view);canvas.remove();mo.disconnect();ro.disconnect();io?.disconnect()
    root.removeEventListener('pointerdown',onDown)
    removeEventListener('pointermove',onMove);removeEventListener('pointerup',onUp);removeEventListener('pointercancel',onUp)
    delete root.dataset.glassMoving;delete root.dataset.glassTraveling
   }
  })
 }

 /* ==================== 3. GlassSwitch Press-to-Clear Lens Toggle ([data-glass-switch]) ==================== */
 function detachSwitch(btn){const s=switches.get(btn);if(!s)return;s.cleanup();switches.delete(btn)}
 function mountSwitch(btn){
  if(!btn.isConnected||reduced()||switches.has(btn))return
  if(btn.clientWidth<2||btn.clientHeight<2||getComputedStyle(btn).display==='none')return
  webgl=GL.getGlassEngine();if(!webgl)return
  const canvas=document.createElement('canvas')
  canvas.setAttribute('aria-hidden','true');canvas.setAttribute('data-glass-skip','')
  canvas.style.cssText='position:absolute;z-index:4;max-width:none;pointer-events:none;width:0;height:0'
  btn.prepend(canvas)
  const ctx=canvas.getContext('2d');if(!ctx){canvas.remove();return}
  const isOn=()=>btn.getAttribute('aria-checked')==='true'
  const pos={x:isOn()?1:0,v:0},press={x:0,v:0}
  let pressed=false,dragPos=null,drag=null
  const view={
   canvas,ctx,dirty:true,visible:true,
   step:(dt,still)=>{
    const tgt=dragPos??(isOn()?1:0)
    if(still){pos.x=tgt;pos.v=0;press.x=pressed?1:0;press.v=0;return false}
    const travelling=dragPos===null&&Math.abs(pos.x-tgt)>.06
    const a=dragPos!==null?GL.stepSpring(pos,tgt,{omega:40,zeta:1},dt):GL.stepSpring(pos,tgt,{omega:15,zeta:.68},dt)
    const b=GL.stepSpring(press,pressed||travelling?1:0,GL.SPRINGS.press,dt)
    return a||b
   },
   lens:()=>{
    const r=btn.getBoundingClientRect(),w=btn.offsetWidth,h=btn.offsetHeight
    if(w<2||h<2)return null
    const tk=themeTokens()
    const padX=Math.round(h*.85),padTop=Math.round(h*.7),padBottom=Math.round(h*1.1)
    const cw=w+2*padX,ch=h+padTop+padBottom
    const p=GL.clamp(press.x,-.12,1.15),pc=GL.clamp(press.x)
    const restW=h*1.22,restH=h*.80,pad=(h-restH)/2,travel=Math.max(1,w-restW-pad*2)
    const scaleL=1.48
    const hx=GL.lerp(restW/2,(restW*scaleL)/2,p),hy=GL.lerp(restH/2,(restH*scaleL)/2,p)
    const frost=1-pc,clear=1-frost
    const cx=padX+pad+restW/2+GL.clamp(pos.x,-.08,1.08)*travel,cy=padTop+h/2
    const unit=(restH*scaleL)/DH
    return {
     left:-padX,top:-padTop,width:cw,height:ch,unit,cx,cy,hx,hy,radius:999,bodyX:0,
     bevel:GL.lerp(restH*.42/unit,62,pc),
     shadow:0,shadowSoftness:34*GL.lerp(.6,1,pc),shadowOffset:20*GL.lerp(.5,1,pc),
     strength:Math.max(1e-4,clear),color:tk.dark?[.92,.90,.87]:[1,1,1],surface:tk.surface,edgeClear:0,
     border:undefined,borderAlpha:0,outline:undefined,
     refraction:{
      paint:(b)=>{
       b.translate(padX,padTop)
       if(typeof Ambient!=='undefined')Ambient.sampleRect(b,r.left-padX,r.top-padTop,cw,ch,-padX,-padTop,cw,ch)
       b.beginPath();b.roundRect(0,0,w,h,h/2);b.fillStyle=tk.trackHex;b.fill()
       const op=GL.clamp(pos.x)
       if(op>.01){b.save();b.globalAlpha=op;b.beginPath();b.roundRect(0,0,w,h,h/2);b.fillStyle=tk.accentHex;b.fill();b.restore()}
      },
      refract:GL.lerp(6,32,pc)*GL.lerp(.06,1,clear),magnify:.10*pc,dispersion:.12*clear,
      blurCenter:GL.lerp(.3,3.5,frost),blurEdge:GL.lerp(2.0,3.5,frost),frost:frost*.94
     },
     cursorLight:true,pointerLight:true,screenX:r.left+w/2,screenY:r.top+h/2
    }
   },
   drawn:()=>{btn.dataset.switchOptics='webgl2'},
   lost:()=>{btn.removeAttribute('data-switch-optics');canvas.hidden=true}
  }
  const onDown=e=>{
   if(btn.disabled||e.button!==0)return
   pressed=true;drag={id:e.pointerId,x0:e.clientX,p0:isOn()?1:0,moved:false}
   try{btn.setPointerCapture(e.pointerId)}catch{}
   webgl?.wake()
  }
  const onMove=e=>{
   if(!drag||e.pointerId!==drag.id)return
   const dx=e.clientX-drag.x0
   if(!drag.moved&&Math.abs(dx)<3)return
   drag.moved=true;dragPos=GL.clamp(drag.p0+dx/Math.max(1,btn.offsetWidth-btn.offsetHeight))
   webgl?.wake()
  }
  const onUp=e=>{
   if(!drag||e.pointerId!==drag.id)return
   const d=drag;drag=null;pressed=false
   if(d.moved&&e.type==='pointerup'){
    const want=(dragPos??0)>.5
    dragPos=null
    if(want!==isOn())btn.click()
   }else dragPos=null
   webgl?.wake()
  }
  btn.addEventListener('pointerdown',onDown);btn.addEventListener('pointermove',onMove)
  btn.addEventListener('pointerup',onUp);btn.addEventListener('pointercancel',onUp)
  const mo=new MutationObserver(()=>{view.dirty=true;webgl?.wake()})
  mo.observe(btn,{attributes:true,attributeFilter:['aria-checked','disabled']})
  // Prepaint the next switch as its row approaches the scrolling drawer edge.
  const scrollRoot=btn.closest('.studio-body')
  const io=typeof IntersectionObserver==='function'?new IntersectionObserver(([e])=>{
   view.visible=e.isIntersecting
   if(view.visible){view.dirty=true;webgl?.wake()}
  },scrollRoot?{root:scrollRoot,rootMargin:'96px 0px'}:undefined):null
  io?.observe(btn);addOptic(view)
  switches.set(btn,{
   view,cleanup:()=>{
    webgl?.remove(view);canvas.remove();mo.disconnect();io?.disconnect()
    btn.removeEventListener('pointerdown',onDown);btn.removeEventListener('pointermove',onMove)
    btn.removeEventListener('pointerup',onUp);btn.removeEventListener('pointercancel',onUp)
    btn.removeAttribute('data-switch-optics')
   }
  })
 }

 /* ==================== 4. GlassRange Velocity Squash-and-Stretch Slider ([data-glass-range]) ==================== */
 function detachRange(wrap){const r=ranges.get(wrap);if(!r)return;r.cleanup();ranges.delete(wrap)}
 function mountRange(wrap){
  if(!wrap.isConnected||reduced()||ranges.has(wrap))return
  const input=wrap.querySelector('input[type=range]');if(!input)return
  if(wrap.clientWidth<2||wrap.clientHeight<2||getComputedStyle(wrap).display==='none')return
  webgl=GL.getGlassEngine();if(!webgl)return
  const canvas=document.createElement('canvas')
  canvas.setAttribute('aria-hidden','true');canvas.setAttribute('data-glass-skip','')
  canvas.style.cssText='position:absolute;z-index:2;max-width:none;pointer-events:none;width:0;height:0'
  wrap.prepend(canvas)
  const ctx=canvas.getContext('2d');if(!ctx){canvas.remove();return}
  const frac=()=>{const mn=+input.min||0,mx=+input.max||100;return mx>mn?GL.clamp((+input.value-mn)/(mx-mn)):0}
  const val={x:frac(),v:0},press={x:0,v:0}
  wrap.style.setProperty('--range-v',val.x.toFixed(4))
  let stretch=0,pressed=false
  const view={
   canvas,ctx,dirty:true,visible:true,
   step:(dt,still)=>{
    const f=frac()
    if(still){val.x=f;val.v=0;press.x=pressed?1:0;press.v=0;stretch=0;wrap.style.setProperty('--range-v',f.toFixed(4));return false}
    const a=GL.stepSpring(val,f,{omega:32,zeta:1},dt)
    wrap.style.setProperty('--range-v',GL.clamp(val.x).toFixed(4))
    const targetStretch=GL.clamp(val.v*wrap.offsetWidth*.00024*wobbleMul,-.14,.14)
    stretch+=(targetStretch-stretch)*Math.min(1,dt*18)
    const b=GL.stepSpring(press,pressed?1:0,GL.SPRINGS.press,dt)
    return a||b||Math.abs(stretch)>1e-3
   },
   lens:()=>{
    const r=wrap.getBoundingClientRect(),w=wrap.offsetWidth,h=wrap.offsetHeight
    if(w<2||h<2)return null
    const tk=themeTokens()
    const padX=22,padTop=18,padBottom=26,cw=w+2*padX,ch=h+padTop+padBottom
    const p=GL.clamp(press.x,-.12,1.15),pc=GL.clamp(press.x),frost=1-pc,clear=1-frost
    const restW=28,restH=16,heldW=44,heldH=25
    const sx=1+Math.abs(stretch)*1.2, sy=1-Math.abs(stretch)*.52
    const hx=GL.lerp(restW/2,heldW/2,p)*sx,hy=GL.lerp(restH/2,heldH/2,p)*sy
    const inset=hx*(1-.42*pc)
    const gx=GL.clamp(val.x*w-stretch*26,inset,Math.max(inset,w-inset))
    const trackH=7
    const unit=heldH/DH
    return {
     left:-padX,top:-padTop,width:cw,height:ch,unit,cx:padX+gx,cy:padTop+h/2,hx,hy,radius:999,bodyX:0,
     bevel:GL.lerp(restH*.42/unit,62,pc),
     shadow:0,shadowSoftness:30*GL.lerp(.6,1,pc),shadowOffset:18*GL.lerp(.5,1,pc),
     strength:Math.max(1e-4,clear),color:tk.dark?[.92,.90,.87]:[1,1,1],surface:tk.surface,edgeClear:0,
     border:undefined,borderAlpha:0,outline:undefined,
     refraction:{
      paint:(b)=>{
       b.translate(padX,padTop)
       if(typeof Ambient!=='undefined')Ambient.sampleRect(b,r.left-padX,r.top-padTop,cw,ch,-padX,-padTop,cw,ch)
       const ty=(h-trackH)/2
       b.beginPath();b.roundRect(0,ty,w,trackH,trackH/2);b.fillStyle=tk.trackHex;b.fill()
       const fw=Math.max(trackH,val.x*w)
       b.beginPath();b.roundRect(0,ty,fw,trackH,trackH/2);b.fillStyle=tk.accentHex;b.fill()
      },
      refract:GL.lerp(6,37,pc)*GL.lerp(.06,1,clear),magnify:.12*pc,dispersion:.12*clear,
      blurCenter:GL.lerp(.35,3.4,frost),blurEdge:GL.lerp(2.2,3.4,frost),frost:frost*.92
     },
     cursorLight:true,pointerLight:true,screenX:r.left+gx,screenY:r.top+h/2
    }
   },
   drawn:()=>{wrap.dataset.rangeOptics='webgl2'},
   lost:()=>{wrap.removeAttribute('data-range-optics');canvas.hidden=true}
  }
  const onIn=()=>{view.dirty=true;webgl?.wake()}
  const onDown=()=>{pressed=true;webgl?.wake()}
  const onUp=()=>{pressed=false;webgl?.wake()}
  input.addEventListener('input',onIn);input.addEventListener('pointerdown',onDown)
  input.addEventListener('pointerup',onUp);input.addEventListener('pointercancel',onUp);input.addEventListener('blur',onUp)
  const io=typeof IntersectionObserver==='function'?new IntersectionObserver(([e])=>{view.visible=e.isIntersecting;if(view.visible){view.dirty=true;webgl?.wake()}}):null
  io?.observe(wrap);addOptic(view)
  ranges.set(wrap,{
   view,cleanup:()=>{
    webgl?.remove(view);canvas.remove();io?.disconnect()
    input.removeEventListener('input',onIn);input.removeEventListener('pointerdown',onDown)
    input.removeEventListener('pointerup',onUp);input.removeEventListener('pointercancel',onUp);input.removeEventListener('blur',onUp)
    wrap.removeAttribute('data-range-optics')
   }
  })
 }

 /* ==================== Lifecycle & Global Sync (Frame-budgeted Progressive Mounting) ==================== */
 let mountQueue=[],mountRaf=0
 function flushMountQueue(){
  mountRaf=0
  if(deckHeld)return
  if(armed)return
  if(reduced()||document.hidden){mountQueue.length=0;queued.clear();return}
  let count=0
  const budgetStart=performance.now()
  while(mountQueue.length&&count<2&&(count===0||performance.now()-budgetStart<5)){
   const item=mountQueue.shift()
   if(item?.type==='plate')queued.delete(item.el)
   if(!item||!item.el.isConnected)continue
   if(item.type==='plate'&&seen.has(item.el)&&!active.has(item.el)&&!parkTile(item.el)){mount(item.el);count++;continue}
   if(item.type==='lens'){if(!active.has(item.el)){mount(item.el);count++}}
   else if(item.type==='track'){if(!tracks.has(item.el)){mountTrack(item.el);count++}}
   else if(item.type==='switch'){if(!switches.has(item.el)){mountSwitch(item.el);count++}}
   else if(item.type==='range'){if(!ranges.has(item.el)){mountRange(item.el);count++}}
  }
  if(mountQueue.length)mountRaf=requestAnimationFrame(flushMountQueue)
  else if(webgl){for(const t of tracks.values())t.syncTarget(false);webgl.wake()}
 }
 function sync(immediate=false,landing=false){
  if(mountRaf){cancelAnimationFrame(mountRaf);mountRaf=0}
  mountQueue.length=0;queued.clear();forgetPlates(reduced())
  // Reopening a panel or replacing its content can preserve the host
  // while removing the source canvas. The previous view owns that exact
  // node, not just the element; retire it before mounting the replacement.
  const skip=reduced()
  const stale=(el,q)=>!el.isConnected||skip||q.view.canvas.parentNode!==el||el.clientWidth<2
  for(const [el,q] of active){
   if(!el.hasAttribute('data-lens')||stale(el,q)){detach(el);continue}
   if(q.kind!==el.dataset.lens){q.kind=el.dataset.lens;q.view.dirty=true;q.view.repaint=true}
  }
  for(const [el,q] of tracks)if(stale(el,q))detachTrack(el)
  for(const [el,q] of switches)if(stale(el,q))detachSwitch(el)
  for(const [el,q] of ranges)if(stale(el,q))detachRange(el)
  updateBadge()
  if(reduced()||document.hidden)return
  const eager=!!immediate
  const high=[],rest=[]
  // The drawer keeps form state in place between tabs. Hidden specimens
  // must not enter either the eager optical pass or the deferred queue.
  const rule=document.body?.classList?.contains?.('studio-open')?':not([data-st-page][hidden] *, .st-studies[hidden] *, details[data-st-drop]:not([open]) *, .st-bg-pane[hidden] *, .st-bg-common[hidden] *)':''
  for(const el of document.querySelectorAll('[data-lens]'+rule)){
   if(active.has(el))continue
   const k=el.dataset.lens
   if((k==='tile'||k==='tile-focus'||k==='sheet')&&watchPlate(el))continue
   if(eager||k==='mast'||k==='dock'||k==='card'||k==='studio'||k==='orb'||k==='pill'||k==='action'||landing&&k==='sheet')high.push({type:'lens',el})
   else rest.push({type:'lens',el})
  }
  for(const el of document.querySelectorAll('[data-lens-track]'+rule))if(!tracks.has(el))high.push({type:'track',el})
  for(const el of document.querySelectorAll('[data-glass-switch]'+rule))if(!switches.has(el))rest.push({type:'switch',el})
  for(const el of document.querySelectorAll('[data-glass-range]'+rule))if(!ranges.has(el))rest.push({type:'range',el})
  for(const item of high){
   if(item.type==='lens')mount(item.el)
   else if(item.type==='track')mountTrack(item.el)
  }
  if(eager){
   for(const item of rest){
    if(item.type==='lens')mount(item.el)
    else if(item.type==='switch')mountSwitch(item.el)
    else if(item.type==='range')mountRange(item.el)
   }
  }else if(rest.length){
   mountQueue.push(...rest)
   if(!mountRaf&&!deckHeld)mountRaf=requestAnimationFrame(flushMountQueue)
  }
  if(webgl){
   for(const t of tracks.values())t.syncTarget(false)
   webgl.wake()
  }
 }
 const modalOpen=()=>!!(mainSheet?.open||markSheet?.open)
 function nearPaint(v,point){
  if(!point||v.cx===undefined||v.held)return true
  const overlaps=(x,y,r)=>Math.abs(v.cx-x)<v.rx+r&&Math.abs(v.cy-y)<v.ry+r
  return point.pointer&&overlaps(point.x,point.y,48)||point.ripples.some(r=>overlaps(r.x,r.y,Math.min(90,r.r+28)))
 }
 function repaintLive(point){
  if(deferArt())return
  if(reduced()||document.hidden||!webgl||!active.size||modalOpen())return
  if(typeof Deck!=='undefined'&&Deck.busy())return
  if(performance.now()<scrollLockUntil)return
  let touched=false
  for(const [el,q] of active){
   // Keep the primary hero card in phase with the live ambient sky/field while
   // preserving the low-overhead cache for secondary sheets and list tiles.
   if(q.inStudio)continue
   if(q.kind==='card'&&onscreen.get(q.view)?.()&&longPlates<2){
    q.view.exposure=undefined
    q.view.repaint=true;touched=true
    continue
   }
   if(!q.isPlate&&q.view.visible){
    if(!nearPaint(q.view,point))continue
    q.view.exposure=undefined
    q.view.repaint=true;touched=true
   }
  }
  for(const s of switches.values())if(s.view.visible){s.view.repaint=true;touched=true}
  for(const rg of ranges.values())if(rg.view.visible){rg.view.repaint=true;touched=true}
  if(touched)webgl.wake()
 }
 function pulse(el,hold=PULSE_TIME){
  if(reduced()||!el||!el.isConnected||document.hidden)return
  const {left,top,width,height}=el.getBoundingClientRect()
  if(width<2||height<2||top>innerHeight||top+height<0)return
  try{
   stop?.();stop=GG.gatherPage({x:left+width/2,y:top+height/2},{keep:el,span:Math.max(104,Math.min(176,innerWidth*.28)),haze:4})
   const a=active.get(el)
   if(a){a.triggerPulse?.(hold);webgl?.light(a.view,{press:true,brief:true})}
   if(typeof Ambient!=='undefined')Ambient.ping(left+width/2,top+height/2)
  }catch{stop?.();stop=null}
 }
 // Scroll events coalesce in the engine's rAF. Sample the moving surfaces
 // now, and defer only the expensive DOM lettering pass to the trailing edge.
 function followScroll(rail){
  if(!webgl||deckHeld||armed||document.hidden||reduced())return
  const page=rail===document
  let n=0
  for(const [el,q] of active){
   if(!el.isConnected||!onscreen.get(q.view)?.()||q.inStudio||(!page&&!rail?.contains?.(el)))continue
   if(page&&el.closest?.('dialog,#rail'))continue
   if(!q.isPlate&&!['dock','mast','action','pill','btn'].includes(q.kind))continue
   q.view.repaint=true;q.view.exposure=undefined
   n++
  }
  if(n)webgl.wake()
 }
 let settledScroll,ribbonRaf=0
 function stopAll(){
  for(const q of active.values())q.resetProjection?.()
  if(stopTuning()){
   for(const q of active.values())q.view.repaint=true
   if(!document.hidden&&!reduced())webgl?.wake()
  }
  endTravel();movingList=null;deferredTiles.clear()
  clearTimeout(settledScroll);stop?.();stop=null;if(cancel)cancelAnimationFrame(cancel);cancel=0;if(ribbonRaf)cancelAnimationFrame(ribbonRaf);ribbonRaf=0}
 function set(v){muted=!!v;document.documentElement.dataset.motion=reduced()?'off':'on';if(reduced())stopAll();sync();if(typeof Ambient!=='undefined')Ambient.draw()}
 mq.addEventListener?.('change',()=>set(muted))
 highContrast.addEventListener?.('change',()=>set(muted))
 window.addEventListener('pointermove',followMouse,{passive:true})
 window.addEventListener('pagehide',stopAll)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stopAll();else sync()})
 const onAnyScroll=e=>{
  // Keep scrolling native-smooth: defer full DOM backdrop snapshots until
  // momentum settles rather than walking document.body on every scroll frame.
  const rail=e.target
  clearTimeout(settledScroll)
  const ready=!deckHeld&&!armed&&!reduced()&&!document.hidden
  changeList(ready&&rail?.matches?.('#mapList, .ledger, #tasks')?rail:null)
  if(ready)settledScroll=setTimeout(()=>{
   changeList(null)
   if(deckHeld||armed||reduced()||document.hidden||!webgl)return
   let changed=false
   for(const [el,q] of active){
    if(!el.isConnected)continue
    if(q.isPlate){
     if(onscreen.get(q.view)?.()&&(rail===document||rail?.contains?.(el))){q.view.repaint=true;changed=true}
    }else if(q.view.visible&&(q.kind==='mast'||q.kind==='dock'||rail===document||rail?.contains?.(el))){
     q.domCache.dirty=true;q.view.dirty=true;q.view.repaint=true;changed=true
    }
   }
   for(const [el,s] of switches)if(s.view.visible&&(rail===document||rail?.contains?.(el))){s.view.dirty=true;s.view.repaint=true;changed=true}
   for(const [el,rg] of ranges)if(rg.view.visible&&(rail===document||rail?.contains?.(el))){rg.view.dirty=true;rg.view.repaint=true;changed=true}
   if(changed)webgl.wake()
  },movingList?114:160)
  if(rail?.classList?.contains('task-ribbon')){
   if(!deckHeld&&!reduced()&&!document.hidden&&webgl&&!ribbonRaf){
    ribbonRaf=requestAnimationFrame(()=>{
     ribbonRaf=0
     for(const [el,q] of active)if(q.view.visible&&rail.contains(el)){q.view.dirty=true;q.view.repaint=true}
     webgl?.wake()
    })
   }
   return
  }
  scrollLockUntil=performance.now()+90
  if(ready&&typeof followScroll==='function')followScroll(rail)
 }
 document.addEventListener('scroll',onAnyScroll,{capture:true,passive:true})
 // Apply persisted physics profile at boot
 try{if(typeof Ambient!=='undefined')applyPhysics(Ambient.getConfig().glassPhysics)}catch{}
 function nod(el,hold=PULSE_TIME){
  if(reduced()||!el||!el.isConnected||document.hidden)return
  const a=active.get(el)
  if(a){a.triggerPulse?.(hold);webgl?.light(a.view,{press:true,brief:true})}
 }
 return {
  sync,pulse,nod,reduced,set,tune,settleTune,holdDeck,armDeck,followDeck,reassembling:()=>!!restoring,stopAll,retint,showWall,repaintLive,applyPhysics,
  mark:el=>{const q=active.get(el);if(el?.dataset?.lens==='action'&&el.dataset.optics==='flat')flatDrop(el);if(q&&!document.hidden){q.domCache.dirty=true;q.view.dirty=true;q.view.repaint=true;webgl?.wake()}},
  light:el=>{const q=active.get(el);if(q)webgl?.light(q.view,{brief:true,press:true})},
  refresh:()=>{
   if(deferArt())return
   refreshGen++
   for(const q of active.values()){q.domCache.dirty=true;q.view.dirty=true;q.view.repaint=true}
   for(const s of switches.values()){s.view.dirty=true;s.view.repaint=true}
   for(const rg of ranges.values()){rg.view.dirty=true;rg.view.repaint=true}
   webgl?.wake()
  }
 }
})()
