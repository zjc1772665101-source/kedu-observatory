/* Kedu · procedural type studies. All drawing, sampling and preferences stay local.
 * Art direction: https://www.ascii-magic.com/ (density ramps / ordered screens)
 * and https://devault.design/ascii-art-generator/ (rain, tiles, graded textures).
 * The five additional studies are original Canvas algorithms; no site code or assets. */
const Ambient=(()=>{
 const canvas=document.getElementById('ambient'),ctx=canvas?.getContext('2d')
 const glyphFont=getComputedStyle(document.documentElement).getPropertyValue('--font-serif').trim()||'serif'
 const tintCanvas=document.createElement('canvas'),tintCtx=tintCanvas.getContext('2d')
 const bgCache=document.createElement('canvas'),bgCtx=bgCache.getContext('2d')
 const sampleCanvas=document.createElement('canvas'),sampleCtx=sampleCanvas.getContext('2d',{willReadFrequently:true})
 const reduced=matchMedia('(prefers-reduced-motion: reduce)'),forced=matchMedia('(forced-colors: active)'),coarsePtr=matchMedia('(pointer: coarse)')
 const isReduced=()=>document.documentElement.dataset.motion==='off'||reduced.matches||forced.matches
 const notifyGlass=(full=false)=>{try{if(typeof Glass!=='undefined')(full?Glass.refresh():Glass.repaintLive())}catch{}}

 const STYLES=[
  ['auto','随任务随机'],
  ['particle','Particle · 流光星尘'],
  ['drift','Drift · 风蚀飘散'],
  ['dots','Round dots · 珍珠圆点'],
  ['braille','Braille · 微雕盲文'],
  ['classic','Classic · 轮廓字符'],
  ['etching','Etching · 铜版排线'],
  ['detailed','Detailed · 纤密字韵'],
  ['dither','Dither · 网版印迹'],
  ['rain','Rain · 数字微雨'],
  ['mosaic','Mosaic · 折光拼花'],
  ['signal','Signal · 潮汐谱线'],
  ['loom','Loom · 斜纹织锦']
 ]
 const CONCRETE_STYLES=STYLES.slice(1).map(([key])=>key)
 // Keep font shaping and per-dot resampling opt-in on constrained devices.
 const AUTO_STYLES=['particle','drift','dots','etching','dither','mosaic','signal','loom']
 const ORDER=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5]
 const QUADS=[0,3,1,2]
 const inkRGBA=(col,alpha)=>{const a=Math.round(Math.min(.95,Math.max(0,alpha))*100)/100;return 'rgba('+col[0]+','+col[1]+','+col[2]+','+a+')'}
 const normalizeInk=(v,prev)=>v==='auto'?'auto':typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)?v.toLowerCase():prev
 const normalizeScale=(v,prev)=>Number.isFinite(v)?Math.max(.95,Math.min(1.8,Math.round(v*20)/20)):prev
 const SUBJECT_GROUPS=[
  ['星野与山岚',[['flare','日冕'],['comet','彗尾'],['orbit','浑天仪'],['ridge','日照群山'],['requested','盈亏新月'],['blocked','引力星环']]],
  ['草木与生灵',[['leaf','银杏'],['wing','斑蝶'],['koi','锦鲤'],['shell','鹦鹉螺'],['running','发光水母'],['accepted','结晶光莲']]],
  ['构成与流线',[['sand','流沙时计'],['arch','拱廊'],['helix','双螺旋'],['sail','归帆'],['review','丝绸极光'],['wave','流云漫波']]]
 ]
 const SHAPES=SUBJECT_GROUPS.flatMap(([,list])=>list)
 const CONCRETE_SUBJECTS=SHAPES.map(([key])=>key)
 const SUBJECTS=[['auto','跟随任务'],['random','随机形态'],['photo','依壁纸'],...SHAPES]
 const THEMES=[['paper','霁纸柔彩'],['cedar','青釉润玉'],['peach','杏仁陶粉'],['night','夜墨松石'],['ember','乌木琥珀'],['starry','星空']]
 const DARK_THEMES=['night','ember','starry']
 const PHYSICS=['calm','authentic','jelly','starry']
 const ART_PRESETS=[
  ['mountains','云山墨染'],
  ['silk','秋渚光波'],
  ['grove','松林晨雾'],
  ['washi','星尘宣纸']
 ]
 const SOLID_SWATCHES=[
  ['#f4efe6','宣纸米'],
  ['#e5eee8','青瓷雾'],
  ['#f0e6e1','藕沙暖'],
  ['#f2ecd8','鹅黄宣'],
  ['#dde6e8','远山青'],
  ['#222423','黛石炭'],
  ['#161918','松烟墨'],
  ['#181513','暮褐黑']
 ]
 const GRADIENT_PRESETS=[
  ['#ece3d4','#cfe0d7',132,'晨雾青杏'],
  ['#efe3dc','#d8d2be',145,'暮沙暖玉'],
  ['#d8e5de','#e9dec8',118,'松石流金'],
  ['#1a2220','#261e19',138,'墨玉暗光']
 ]
 const RAMP_CLASSIC=" .'`^,:;~+-=*x%#@"
 const RAMP_DETAILED=" ·.'`\":;!i><~+_-?1tfjrxnuvczXYUCLQ0O#@"

 const DEFAULTS={
  bgMode:'mineral',      // mineral | solid | gradient | art | image
  bgSolid:'#efe9de',     // custom solid background colour
  bgSolidGlow:true,      // subtle organic mineral sheen over solid colour so glass bends softly
  bgPreset:'mountains',
  bgColorA:'#ece3d4',
  bgColorB:'#cfe0d7',
  bgAngle:132,
  bgFit:'cover',
  bgBlur:0,
  bgDim:14,
  bgTint:1.0,
  asciiEnabled:true,
  asciiColor:'auto',
  asciiScale:1.25,
  style:'auto',
  subject:'auto',
  seed:0,
  intensity:1.0,
  density:'medium',
  speed:1.0,
  reactive:true,
  glassClarity:'balanced',
  glassPhysics:'authentic'
 }

 const cfg={...DEFAULTS}
 let customImg=null,customImgName='',bgDirty=true
 let restoring=null,wallEpoch=0,savedWallName='',sessionWall=false
 let photoData=null,photoW=0,photoH=0
 let w=0,h=0,dpr=1,raf=0,last=0,simTime=0,lastGlassPaint=0,sceneDue=false,scrollHoldUntil=0,mineralKey='',mineralAt=-9,sceneVer=0
 let frameCost=0
 const modalOpen=()=>!!(document.getElementById?.('popup')?.open||document.getElementById?.('markDialog')?.open)
 let pointer={x:.74,y:.28,tx:.74,ty:.28,active:false,energy:0}
 let tone='running',taskKey='default',ripples=[],scrollFrac=0

 function taskHash(str,salt=0){
  let hVal=2166136261^salt
  for(let i=0;i<str.length;i++){hVal^=str.charCodeAt(i);hVal=Math.imul(hVal,16777619)}
  return (hVal>>>0)
 }
 function effective(){
  const style=cfg.style==='auto'?AUTO_STYLES[taskHash(taskKey+':s5',cfg.seed*37+13)%AUTO_STYLES.length]:cfg.style
  const baseKey=['blocked','failed','unknown'].includes(tone)?'blocked':tone==='review'?'review':tone==='accepted'?'accepted':['requested','starting','cancelled'].includes(tone)?'requested':'running'
  const subject=cfg.subject==='auto'?baseKey:cfg.subject==='random'?CONCRETE_SUBJECTS[taskHash(taskKey+':m5',cfg.seed*19+5)%CONCRETE_SUBJECTS.length]:cfg.subject
  return {style,subject}
 }
 function hexToRgb(hex){
  const m=/^#([0-9a-f]{6})$/i.exec(hex||'')
  if(!m)return [244,239,230]
  const n=parseInt(m[1],16)
  return [(n>>16)&255,(n>>8)&255,n&255]
 }
 function hexLuma(hex){
  const [r,g,b]=hexToRgb(hex)
  return (.2126*r+.7152*g+.0722*b)/255
 }

 function loadPrefs(){
  try{
   const raw=localStorage.getItem('ke-v1-studio')
   if(raw){
    const p=JSON.parse(raw)
    if(p&&typeof p==='object'){
     if(['mineral','solid','art','gradient','image'].includes(p.bgMode))cfg.bgMode=p.bgMode
     if(typeof p.bgSolid==='string'&&/^#[0-9a-f]{6}$/i.test(p.bgSolid))cfg.bgSolid=p.bgSolid
     if(typeof p.bgSolidGlow==='boolean')cfg.bgSolidGlow=p.bgSolidGlow
     if(ART_PRESETS.some(([k])=>k===p.bgPreset))cfg.bgPreset=p.bgPreset
     if(typeof p.bgColorA==='string'&&/^#[0-9a-f]{6}$/i.test(p.bgColorA))cfg.bgColorA=p.bgColorA
     if(typeof p.bgColorB==='string'&&/^#[0-9a-f]{6}$/i.test(p.bgColorB))cfg.bgColorB=p.bgColorB
     if(Number.isFinite(p.bgAngle))cfg.bgAngle=Math.max(0,Math.min(360,Math.round(p.bgAngle)))
     if(['cover','contain'].includes(p.bgFit))cfg.bgFit=p.bgFit
     if(Number.isFinite(p.bgBlur))cfg.bgBlur=Math.max(0,Math.min(24,Math.round(p.bgBlur)))
     if(Number.isFinite(p.bgDim))cfg.bgDim=Math.max(0,Math.min(70,Math.round(p.bgDim)))
     if(Number.isFinite(p.bgTint))cfg.bgTint=Math.max(.3,Math.min(1.6,Number(p.bgTint)))
     if(typeof p.asciiEnabled==='boolean')cfg.asciiEnabled=p.asciiEnabled
     cfg.asciiColor=normalizeInk(p.asciiColor,cfg.asciiColor)
     cfg.asciiScale=normalizeScale(p.asciiScale,cfg.asciiScale)
     if(STYLES.some(([k])=>k===p.style))cfg.style=p.style
     if(SUBJECTS.some(([k])=>k===p.subject))cfg.subject=p.subject
     if(Number.isFinite(p.seed))cfg.seed=Math.max(0,Math.floor(p.seed))
     if(Number.isFinite(p.intensity))cfg.intensity=Math.max(.25,Math.min(1.8,Number(p.intensity)))
     if(['sparse','medium','fine'].includes(p.density))cfg.density=p.density
     if([0,.5,1,2].includes(Number(p.speed)))cfg.speed=Number(p.speed)
     if(typeof p.reactive==='boolean')cfg.reactive=p.reactive
     if(['crystal','balanced','frosted'].includes(p.glassClarity))cfg.glassClarity=p.glassClarity
     if(PHYSICS.includes(p.glassPhysics))cfg.glassPhysics=p.glassPhysics
     if(typeof p.customImgName==='string')customImgName=p.customImgName.slice(0,60)
    }
   }
   const savedImg=localStorage.getItem('ke-v1-bg-img')
   if(savedImg&&/^data:image\/(png|jpeg|webp|gif|avif);base64,/i.test(savedImg)){
    savedWallName=customImgName
    const img=restoring=new Image()
    const finish=valid=>{
     if(restoring!==img)return
     restoring=null
     if(valid)customImg=img
     else{
      savedWallName=customImgName=''
      if(cfg.bgMode==='image')cfg.bgMode='mineral'
     }
     if(cfg.bgMode==='image'||!valid){bgDirty=true;draw(performance.now());notifyGlass(true)}
     if(typeof Studio!=='undefined'&&Studio.isOpen())Studio.syncLiveReadout('studioPickImg')
    }
    img.onload=()=>finish(true)
    img.onerror=()=>finish(false)
    img.src=savedImg
   }else{
    customImgName=''
    if(cfg.bgMode==='image')cfg.bgMode='mineral'
   }
  }catch{}
 }
 function savePrefs(){
  try{
   localStorage.setItem('ke-v1-studio',JSON.stringify({...cfg,customImgName:savedWallName,bgMode:sessionWall&&cfg.bgMode==='image'?'mineral':cfg.bgMode}))
   localStorage.setItem('ke-v1-backdrop',cfg.style)
  }catch{}
 }

 const palettes={
  paper:{
   base:'#f4efe6',
   running:[[116,174,158,.34],[220,176,124,.30],[206,150,136,.24],[176,186,130,.24]],
   blocked:[[206,124,110,.34],[220,170,122,.30],[186,154,132,.24],[134,174,158,.20]],
   review:[[218,168,110,.34],[194,154,130,.26],[128,176,158,.24],[206,148,134,.22]],
   accepted:[[118,176,144,.34],[212,178,124,.28],[172,184,138,.26],[198,154,140,.20]],
   requested:[[170,162,146,.28],[214,178,134,.28],[138,176,162,.24],[202,158,142,.22]],
   inkBase:[78,68,56],accent1:[54,116,98],accent2:[166,110,60],accent3:[162,82,68],accent4:[92,128,78],
   veil:'244,239,230'
  },
  cedar:{
   base:'#e8eee8',
   running:[[104,170,148,.34],[206,176,126,.28],[194,148,136,.22],[150,182,142,.26]],
   blocked:[[198,122,110,.32],[212,168,122,.28],[126,170,152,.24],[184,160,128,.22]],
   review:[[208,166,110,.32],[128,174,154,.28],[194,150,136,.22],[158,182,138,.22]],
   accepted:[[110,172,140,.34],[204,176,126,.28],[152,184,144,.26],[188,152,138,.20]],
   requested:[[140,172,158,.30],[202,174,132,.26],[164,180,146,.24],[188,156,142,.20]],
   inkBase:[46,66,56],accent1:[48,112,92],accent2:[154,106,62],accent3:[156,80,68],accent4:[84,124,82],
   veil:'232,238,232'
  },
  peach:{
   base:'#fae8df',
   running:[[224,147,129,.31],[243,190,113,.28],[217,128,142,.2],[190,172,129,.16]],
   blocked:[[210,110,98,.29],[239,165,100,.27],[201,132,122,.23],[216,169,139,.12]],
   review:[[230,153,98,.34],[212,124,133,.22],[233,171,105,.18],[191,148,114,.17]],
   accepted:[[160,171,127,.26],[238,169,113,.28],[226,137,145,.17],[216,172,138,.18]],
   requested:[[195,135,127,.2],[239,174,130,.24],[210,122,115,.19],[181,154,118,.15]],
   inkBase:[101,56,48],accent1:[150,53,69],accent2:[161,85,32],accent3:[171,55,37],accent4:[57,105,76],
   veil:'250,232,223'
  },
  ember:{
   base:'#1a1411',
   running:[[182,110,52,.22],[125,70,45,.17],[98,81,56,.14],[151,91,65,.1]],
   blocked:[[192,82,59,.22],[160,93,58,.17],[102,63,51,.14],[125,91,53,.1]],
   review:[[178,133,63,.22],[151,84,52,.16],[114,87,58,.13],[153,98,71,.12]],
   accepted:[[140,124,83,.21],[148,85,54,.18],[129,79,49,.13],[131,100,63,.1]],
   requested:[[149,90,58,.18],[140,87,58,.16],[97,74,49,.1],[169,111,72,.11]],
   inkBase:[228,204,173],accent1:[255,201,132],accent2:[236,153,108],accent3:[255,164,129],accent4:[209,211,145],
   veil:'26,20,17'
  },
  starry:{
   base:'#030303',
   running:[[39,39,39,.12],[30,29,27,.08],[44,44,42,.06],[31,31,31,.08]],
   inkBase:[202,201,196],accent1:[246,245,239],accent2:[220,204,170],accent3:[251,204,187],accent4:[216,232,219],
   veil:'3,3,3'
  },
  night:{
   base:'#121615',
   running:[[73,126,106,.24],[157,128,90,.14],[80,98,91,.11],[95,114,89,.12]],
   blocked:[[176,102,84,.24],[157,128,90,.13],[114,97,83,.10],[77,117,101,.12]],
   review:[[169,134,84,.24],[135,106,82,.12],[79,126,109,.13],[105,123,95,.10]],
   accepted:[[83,139,107,.24],[142,121,90,.12],[109,126,98,.11],[125,101,91,.09]],
   requested:[[113,123,111,.18],[162,131,93,.13],[76,119,108,.12],[128,104,92,.10]],
   inkBase:[215,229,218],accent1:[148,226,198],accent2:[239,194,130],accent3:[237,167,145],accent4:[181,218,163],
   veil:'18,22,21'
  }
 }

 const h2=(x,y)=>{const s=Math.sin(x*127.1+y*311.7)*43758.5453;return s-Math.floor(s)}
 const mix=(a,b,t)=>a+(b-a)*t
 const _rgb=[0,0,0]
 const mixRgb=(c1,c2,t)=>[Math.round(mix(c1[0],c2[0],t)),Math.round(mix(c1[1],c2[1],t)),Math.round(mix(c1[2],c2[2],t))]
 const mixRgbInto=(c1,c2,t)=>{_rgb[0]=(c1[0]+(c2[0]-c1[0])*t+.5)|0;_rgb[1]=(c1[1]+(c2[1]-c1[1])*t+.5)|0;_rgb[2]=(c1[2]+(c2[2]-c1[2])*t+.5)|0;return _rgb}

 function getPalette(toneOverride=tone){
  const th=document.documentElement.dataset.theme||'paper'
  const set=palettes[th]||palettes.paper
  const key=['blocked','failed','unknown'].includes(toneOverride)?'blocked':toneOverride==='review'?'review':toneOverride==='accepted'?'accepted':['requested','starting','cancelled'].includes(toneOverride)?'requested':'running'
  return {set,key,orbs:set[key]||set.running,dark:DARK_THEMES.includes(th)}
 }

 function paintArtPreset(g,tw,th,preset,dark){
  if(preset==='mountains'){
   const sky=g.createLinearGradient(0,0,0,th)
   if(dark){sky.addColorStop(0,'#171918');sky.addColorStop(.55,'#1d211f');sky.addColorStop(1,'#141312')}
   else{sky.addColorStop(0,'#efe8da');sky.addColorStop(.52,'#e8ece6');sky.addColorStop(1,'#f2ece1')}
   g.fillStyle=sky;g.fillRect(0,0,tw,th)
   const sun=g.createRadialGradient(tw*.76,th*.22,0,tw*.76,th*.22,Math.max(tw,th)*.36)
   sun.addColorStop(0,dark?'rgba(206,160,104,0.34)':'rgba(222,174,116,0.44)')
   sun.addColorStop(.45,dark?'rgba(182,126,96,0.14)':'rgba(212,158,136,0.22)')
   sun.addColorStop(1,'rgba(0,0,0,0)')
   g.fillStyle=sun;g.fillRect(0,0,tw,th)
   const layers=dark?[
    {y:.36,amp:62,f1:.0026,f2:.0062,p:1.1,c:'rgba(72,102,94,0.38)'},
    {y:.48,amp:76,f1:.0032,f2:.0075,p:2.4,c:'rgba(54,84,76,0.48)'},
    {y:.62,amp:68,f1:.0024,f2:.0058,p:4.0,c:'rgba(76,66,54,0.52)'},
    {y:.76,amp:54,f1:.0038,f2:.0084,p:5.5,c:'rgba(36,42,38,0.68)'}
   ]:[
    {y:.35,amp:62,f1:.0026,f2:.0062,p:1.1,c:'rgba(146,174,162,0.34)'},
    {y:.48,amp:76,f1:.0032,f2:.0075,p:2.4,c:'rgba(122,156,144,0.36)'},
    {y:.63,amp:66,f1:.0024,f2:.0058,p:4.0,c:'rgba(186,158,128,0.30)'},
    {y:.78,amp:52,f1:.0038,f2:.0084,p:5.5,c:'rgba(116,138,124,0.34)'}
   ]
   for(const l of layers){
    g.beginPath();g.moveTo(0,th)
    for(let x=0;x<=tw;x+=8){
     const yy=th*l.y+Math.sin(x*l.f1+l.p)*l.amp+Math.cos(x*l.f2-l.p*.7)*(l.amp*.42)
     g.lineTo(x,yy)
    }
    g.lineTo(tw,th);g.closePath()
    const lg=g.createLinearGradient(0,th*l.y-l.amp,0,th)
    lg.addColorStop(0,l.c);lg.addColorStop(1,'rgba(0,0,0,0)')
    g.fillStyle=lg;g.fill()
   }
   return
  }
  if(preset==='silk'){
   g.fillStyle=dark?'#141312':'#f3ede3';g.fillRect(0,0,tw,th)
   const ribbons=dark?[
    {y:.24,c1:'rgba(188,142,92,0.42)',c2:'rgba(168,104,88,0.18)',w:180,p:.4},
    {y:.46,c1:'rgba(92,156,138,0.40)',c2:'rgba(142,162,110,0.16)',w:210,p:2.0},
    {y:.70,c1:'rgba(176,116,102,0.34)',c2:'rgba(196,158,106,0.16)',w:190,p:3.8}
   ]:[
    {y:.22,c1:'rgba(218,172,122,0.46)',c2:'rgba(206,150,136,0.22)',w:190,p:.4},
    {y:.48,c1:'rgba(122,176,158,0.44)',c2:'rgba(176,188,136,0.20)',w:220,p:2.0},
    {y:.74,c1:'rgba(202,148,136,0.38)',c2:'rgba(216,178,128,0.20)',w:200,p:3.8}
   ]
   for(const rb of ribbons){
    g.save();g.beginPath()
    for(let x=-40;x<=tw+40;x+=12){
     const y=th*rb.y+Math.sin(x*.0032+rb.p)*72+Math.cos(x*.0019-rb.p)*42
     if(x===-40)g.moveTo(x,y-rb.w*.45);else g.lineTo(x,y-rb.w*.45)
    }
    for(let x=tw+40;x>=-40;x-=12){
     const y=th*rb.y+Math.sin(x*.0032+rb.p)*72+Math.cos(x*.0019-rb.p)*42
     g.lineTo(x,y+rb.w*.55)
    }
    g.closePath()
    const rg=g.createLinearGradient(0,th*rb.y-rb.w,tw,th*rb.y+rb.w)
    rg.addColorStop(0,rb.c1);rg.addColorStop(.6,rb.c2);rg.addColorStop(1,'rgba(0,0,0,0)')
    g.fillStyle=rg;g.fill();g.restore()
   }
   return
  }
  if(preset==='grove'){
   const base=g.createLinearGradient(0,0,tw,th)
   if(dark){base.addColorStop(0,'#131916');base.addColorStop(.5,'#191d19');base.addColorStop(1,'#181512')}
   else{base.addColorStop(0,'#e5ece6');base.addColorStop(.5,'#eef0e7');base.addColorStop(1,'#f2ebe0')}
   g.fillStyle=base;g.fillRect(0,0,tw,th)
   for(let i=0;i<5;i++){
    g.save()
    const x0=tw*(.15+i*.19)
    const bg=g.createLinearGradient(x0,0,x0-tw*.28,th)
    bg.addColorStop(0,dark?'rgba(208,176,122,0.16)':'rgba(226,190,132,0.28)')
    bg.addColorStop(.65,dark?'rgba(108,162,140,0.09)':'rgba(136,182,158,0.16)')
    bg.addColorStop(1,'rgba(0,0,0,0)')
    g.fillStyle=bg
    g.beginPath();g.moveTo(x0,0);g.lineTo(x0+tw*.11,0);g.lineTo(x0-tw*.18,th);g.lineTo(x0-tw*.32,th);g.closePath();g.fill()
    g.restore()
   }
   for(let k=0;k<18;k++){
    const bx=h2(k,1.7)*tw, by=h2(k,3.1)*th, br=44+h2(k,5.3)*110
    const col=k%3===0?(dark?[184,148,98]:[214,178,128]):k%3===1?(dark?[94,152,132]:[126,176,154]):(dark?[164,116,102]:[198,154,140])
    const bg=g.createRadialGradient(bx,by,0,bx,by,br)
    bg.addColorStop(0,`rgba(${col[0]},${col[1]},${col[2]},${dark?.16:.20})`)
    bg.addColorStop(1,'rgba(0,0,0,0)')
    g.fillStyle=bg;g.fillRect(bx-br,by-br,br*2,br*2)
   }
   return
  }
  g.fillStyle=dark?'#151412':'#f4eee3';g.fillRect(0,0,tw,th)
  const clouds=dark?[
   [.22,.26,[166,126,88,.24]],[.78,.30,[92,146,130,.24]],[.62,.76,[162,108,96,.20]],[.26,.78,[132,146,102,.18]]
  ]:[
   [.22,.26,[212,174,132,.26]],[.78,.30,[134,178,162,.24]],[.62,.76,[202,156,142,.20]],[.26,.78,[178,184,138,.20]]
  ]
  for(const [fx,fy,[R,G,B,A]] of clouds){
   const r=Math.max(tw,th)*.48
   const cg=g.createRadialGradient(tw*fx,th*fy,0,tw*fx,th*fy,r)
   cg.addColorStop(0,`rgba(${R},${G},${B},${A})`);cg.addColorStop(1,'rgba(0,0,0,0)')
   g.fillStyle=cg;g.fillRect(0,0,tw,th)
  }
  g.lineWidth=.8
  for(let i=0;i<60;i++){
   const x=h2(i,2.1)*tw, y=h2(i,4.3)*th, len=18+h2(i,6.7)*42, ang=h2(i,8.9)*Math.PI
   g.strokeStyle=dark?'rgba(246,236,220,0.045)':'rgba(96,80,62,0.055)'
   g.beginPath();g.moveTo(x,y);g.lineTo(x+Math.cos(ang)*len,y+Math.sin(ang)*len);g.stroke()
  }
  for(let i=0;i<36;i++){
   const x=h2(i+90,1.3)*tw, y=h2(i+90,5.1)*th, s=1.2+h2(i+90,9.2)*2.4
   g.fillStyle=dark?'rgba(214,174,114,0.22)':'rgba(182,134,68,0.24)'
   g.fillRect(x,y,s,s*.8)
  }
 }

 function rebuildBackground(){
  if(!bgCtx||w<2||h<2)return
  const bw=Math.round(w*dpr),bh=Math.round(h*dpr)
  if(bgCache.width!==bw||bgCache.height!==bh){bgCache.width=bw;bgCache.height=bh}
  bgCtx.save();bgCtx.setTransform(dpr,0,0,dpr,0,0)
  const {set,dark}=getPalette()
  bgCtx.fillStyle=set.base;bgCtx.fillRect(0,0,w,h)
  if(cfg.bgMode==='solid'){
   bgCtx.fillStyle=cfg.bgSolid;bgCtx.fillRect(0,0,w,h)
   if(cfg.bgSolidGlow){
    const isDarkSolid=hexLuma(cfg.bgSolid)<.42
    const g1=bgCtx.createRadialGradient(w*.78,h*.22,0,w*.78,h*.22,Math.max(w,h)*.58)
    g1.addColorStop(0,isDarkSolid?'rgba(255,244,226,0.08)':'rgba(255,255,255,0.34)')
    g1.addColorStop(1,'rgba(0,0,0,0)')
    bgCtx.fillStyle=g1;bgCtx.fillRect(0,0,w,h)
    const g2=bgCtx.createRadialGradient(w*.20,h*.82,0,w*.20,h*.82,Math.max(w,h)*.54)
    g2.addColorStop(0,isDarkSolid?'rgba(116,174,158,0.11)':'rgba(116,174,158,0.12)')
    g2.addColorStop(1,'rgba(0,0,0,0)')
    bgCtx.fillStyle=g2;bgCtx.fillRect(0,0,w,h)
   }
  }else if(cfg.bgMode==='image'&&customImg){
   const iw=customImg.naturalWidth||customImg.width, ih=customImg.naturalHeight||customImg.height
   const k=cfg.bgFit==='contain'?Math.min(w/iw,h/ih):Math.max(w/iw,h/ih)
   const dw=iw*k, dh=ih*k, dx=(w-dw)/2, dy=(h-dh)/2
   bgCtx.save()
   if(cfg.bgBlur>0)bgCtx.filter=`blur(${cfg.bgBlur}px)`
   const pad=cfg.bgBlur>0?cfg.bgBlur*2.2:0
   bgCtx.drawImage(customImg,dx-pad,dy-pad,dw+pad*2,dh+pad*2)
   bgCtx.restore()
  }else if(cfg.bgMode==='art'){
   bgCtx.save()
   if(cfg.bgBlur>0)bgCtx.filter=`blur(${cfg.bgBlur}px)`
   paintArtPreset(bgCtx,w,h,cfg.bgPreset,dark)
   bgCtx.restore()
  }else if(cfg.bgMode==='gradient'){
   const rad=(cfg.bgAngle-90)*Math.PI/180
   const cx=w/2,cy=h/2,len=Math.hypot(w,h)*.52
   const g=bgCtx.createLinearGradient(cx-Math.cos(rad)*len,cy-Math.sin(rad)*len,cx+Math.cos(rad)*len,cy+Math.sin(rad)*len)
   g.addColorStop(0,cfg.bgColorA);g.addColorStop(1,cfg.bgColorB)
   bgCtx.fillStyle=g;bgCtx.fillRect(0,0,w,h)
  }
  if(cfg.bgMode!=='mineral'&&cfg.bgMode!=='solid'&&cfg.bgDim>0){
   bgCtx.fillStyle=`rgba(${set.veil},${(cfg.bgDim/100).toFixed(3)})`
   bgCtx.fillRect(0,0,w,h)
  }
  bgCtx.restore()
  resetPhoto()
  bgDirty=false
 }

 // Only the wallpaper-dependent study needs a CPU readback. Give a
 // failed read the same lifetime as a successful one, not one per frame.
 let photoPlane=null
 function resetPhoto(){
  photoData=photoPlane=null;photoW=photoH=0
 }
 function preparePhoto(){
  if(photoW||!sampleCtx)return
  photoW=Math.min(160,Math.max(64,Math.round(w/8)))
  photoH=Math.min(110,Math.max(48,Math.round(h/8)))
  sampleCanvas.width=photoW;sampleCanvas.height=photoH
  try{
   sampleCtx.drawImage(bgCache,0,0,photoW,photoH)
   photoData=sampleCtx.getImageData(0,0,photoW,photoH).data
  }catch{photoData=null}
 }

 function resize(){
  if(!canvas||!ctx)return
  const width=Math.max(320,innerWidth),height=Math.max(480,innerHeight)
  const density=Math.min(coarsePtr.matches?1.2:1.5,window.devicePixelRatio||1)
  if(w===width&&h===height&&dpr===density)return
  w=width;h=height;dpr=density
  canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)
  bgDirty=true;mineralKey=''
  draw(performance.now())
 }

 // Hand-built scalar fields. A soft nib gives thin paths enough area to
 // survive a sparse type grid without depending on an SVG, font or GPU.
 const nib=(d,size)=>Math.max(0,1-Math.abs(d)/size)
 const _f={v:0,warm:0}
 const field=(v,warm)=>{_f.v=v<0?0:v>1?1:v;_f.warm=warm<0?0:warm>1?1:warm;return _f}
 // One set of world-space transforms per frame (or studio proof).
 // Nothing is stored per task, pixel or orientation. A changed timestamp
 // computes a fresh pose before the first sample, including a seek to 0.
 let pose=null
 function poseAt(t){
  if(pose?.t===t)return pose
  const bell=Math.sin(t*.22)*.14,ring=-.36+Math.sin(t*.18)*.06
  return pose={
   t,breath:Math.sin(t*.48)*.055,dx:Math.sin(t*.31)*.07,dy:Math.cos(t*.27)*.05,
   cb:Math.cos(bell),sb:Math.sin(bell),cr:Math.cos(ring),sr:Math.sin(ring),
   co:Math.cos(t*.15),so:Math.sin(t*.15),leaf:Math.sin(t*.42),wing:1+.085*Math.cos(t*.8),
   sand:.43+.15*Math.cos(t*.6),lx:Math.cos(t*.22+.75),lz:Math.sin(t*.22+.75)*.38+.52
  }
 }
 function study(kind,x,y,t,pivot){
  const ax=Math.abs(x),ay=Math.abs(y)
  if(kind==='wave'){
   // A continuous crest remains legible even with still motion and sparse dots.
   const crest=.37*Math.sin(x*3.8-t*.48)
   const echo=.29*Math.sin(x*3.8+.86-t*.44)+.27
   return field(.95*nib(y-crest,.205)+.61*nib(y-echo,.17),.5+.36*x)
  }
  if(kind==='flare'){
   const r=Math.hypot(x,y),a=Math.atan2(y,x)
   const reach=.63+.13*Math.sin(a*12+t*.53)+.12*Math.cos(a*7-t*.64)+.045*Math.sin(a*24)
   const coronal=nib(r-.49,.13)+.43*nib(r-.30,.07)
   const spokes=r>.48&&r<reach?.96*(1-(r-.48)/.58):0
   return field(coronal+spokes,.9-r*.56)
  }
  if(kind==='comet'){
   const u=x*.84-y*.54+.53,v=y*.84+x*.54
   const core=Math.hypot(u,v)
   const fade=Math.max(0,1-u/1.59),wobble=.065*Math.sin(4*u-t*.66)*u
   const tail=u>0?fade*(.65*nib(v-wobble,.13)+.82*nib(v-.25*u-wobble,.09)+.78*nib(v+.18*u-wobble,.10)):0
   return field(Math.max(1.4*nib(core,.29),tail),Math.max(0,1-core))
  }
  if(kind==='orbit'){
   const cs=pivot.co,sn=pivot.so
   const u=cs*x+sn*y,v=-sn*x+cs*y
   let line=nib(Math.hypot(u,v*2.7)-.85,.102)
   line=Math.max(line,nib(Math.hypot(.5*u-.866*v,(.866*u+.5*v)*2.7)-.85,.102))
   line=Math.max(line,nib(Math.hypot(.5*u+.866*v,(.866*u-.5*v)*2.7)-.85,.102))
   return field(line+nib(Math.hypot(x,y),.19),.5+u*.52)
  }
  if(kind==='ridge'){
   const h1=Math.abs(x+.14)*.76-.47+.075*Math.sin(13*x+t*.33)
   const h2=.25+.14*Math.sin(x*5.6-t*.21)-.19*Math.cos(x*2)
   const sun=Math.hypot(x-.43,y+.48)
   const sky=y<h1?1.34*nib(sun,.295):0
   const edge=Math.max(nib(y-h1,.095),nib(y-h2,.11))
   const shade=y>h1&&y<h2?.31+.23*Math.cos((x+y)*19):y>h2&&y<.6?.15+.13*Math.cos((x-y)*24):0
   return field(Math.max(sky,edge,shade)*Math.min(1,(1.06-ax)*5),sky+.16)
  }
  if(kind==='leaf'){
   const u=x+pivot.leaf*.1*y,v=.59-y
   const fan=Math.abs(Math.atan2(u,v)),r=Math.hypot(u,v)
   const edge=1.29-.34*nib(fan,.19)+.037*Math.cos(24*fan)
   const ribs=.25+.48*Math.pow(Math.cos(13*fan),4)
   const crown=fan<.86&&r>.37&&r<edge?ribs+.62*nib(r-edge,.14):0
   return field(crown+(v<.45&&v>-.28?nib(u,.075):0),.22+r*.55)
  }
  if(kind==='wing'){
   const u=ax*pivot.wing
   const top=Math.hypot((u-.49+y*.32)*2.35,(y+.29)*2.52)
   const low=Math.hypot((u-.34)*3.2,(y-.32)*2.76)
   const hollow=Math.hypot(u-.60,y+.32)
   const r=Math.min(top,low)
   const wing=r<1?.28+.45*nib(r-.83,.24)+.23*Math.cos((u+y)*15):0
   const body=ay<.43?nib(ax,.085):0
   return field(body+wing+nib(hollow-.13,.06),.52-y*.64)
  }
  if(kind==='koi'){
   const u=x*.92-y*.39,v=y*.92+x*.39-.11*Math.sin(x*3.4-t*.75)
   const r=Math.hypot((u+.18)*1.68,v*3.25)
   const fin=u>.28&&u<.85?nib(Math.abs(v)-(u-.25)*.44,.145):0
   const eye=Math.hypot(u+.55,v+.07)
   const scale=.66+.29*Math.cos(u*16+v*6)
   return field(eye<.057?0:Math.max(fin,r<1?scale:.65*nib(r-1,.12)),.42+.4*Math.sin(u*11))
  }
  if(kind==='shell'){
   const a=Math.atan2(y,x)+Math.PI,r=Math.hypot(x,y)
   const spiral=(r+.32*a/(Math.PI*2)+1.92+.04*pivot.leaf)%.32
   const bands=nib(spiral-.16,.08)
   const chambers=Math.pow(Math.abs(Math.cos(a*9+r*3)),6)
   return field(r<.86?Math.max(.9*nib(r-.78,.085),.16+bands*.75+chambers*.29):0,1-r)
  }
  if(kind==='sand'){
   const level=pivot.sand
   const funnel=ay<.82?nib(ax-.69*ay,.086):0
   const bed=ay<.8&&ax<.69*ay
   const sand=bed&&((y<0&&ay<level)||(y>0&&y>.8-level*.57+ax*.24))?.73:0
   const drip=y>0&&y<.74?nib(ax,.06)*(.56+.36*Math.sin(y*24-t*3)):0
   return field(Math.max(ax<.64?nib(ay-.82,.075):0,funnel,sand,drip),sand+drip)
  }
  if(kind==='arch'){
   const vault=Math.hypot(x,Math.min(0,y-.02))
   const arcs=Math.max(nib(vault-.83,.075),nib(vault-.58,.075),nib(vault-.35,.075))
   const floor=y>.48&&ax<.85?nib((y-.46)% .17-.085,.055):0
   return field(y<.48?arcs*(.8+.2*Math.cos(vault*5-t*.35)):floor,1-vault)
  }
  if(kind==='helix'){
   const p=y*5.6-t*.58,width=.51*Math.sin(p)
   const spine=Math.max(nib(x-width,.135),nib(x+width,.135))
   const bonds=ax<Math.abs(width)?.48*nib(Math.sin(y*14),.64):0
   return field((spine+bonds)*Math.min(1,(1-ay)*6),.5+x*.85)
  }
  // Twin sails and a gently displaced reflection.
  const water=.32+.04*Math.sin(x*7-t*.88)
  const sail=y<.17&&y>-.85&&((x<-.04&&-x<.61*(y+.89))||(x>.04&&x<.91*(y+.62)))
  const hull=y>.235&&y<.43&&ax<.72-(y-.24)*1.18
  const reflection=y>.45&&ax<.76?.68*nib((y-water)%.21-.1,.075):0
  return field(sail?.54+.42*nib(ax-.16,.18):hull?.94:reflection,x>.02?.95:.13)
 }

 /* Volumetric 3D sculpture scalar field */
 function scalarSculpture(specKey,nx,ny,tSec){
  const p=poseAt(tSec)
  const breath=p.breath,x=nx+p.dx,y=ny+p.dy
  if(specKey==='running'){
   const cs=p.cb,sn=p.sb
   const rx=x*cs-y*sn, ry=x*sn+y*cs
   const bx=rx*1.04, by=(ry+.28)*1.28
   const rBell=Math.hypot(bx,by*(1.12+breath))
   let lum=0,warm=0
   if(by<0.30&&rBell<0.86){
    const z=Math.sqrt(Math.max(0,0.86*0.86-rBell*rBell))
    const rim=Math.pow(1-z/.86,1.8)
    const spec=Math.max(0,1-Math.hypot(bx+.24,by+.34)*2.1)
    const domeCut=by>.08?Math.max(0,1-(by-.08)*4.6):1
    lum=Math.min(1,(rim*.90+spec*.62+z*.26)*domeCut)
    warm=Math.max(0,1-Math.hypot(bx-.05,by+.02)*2.4)*.85
   }
   if(ry>-0.16){
    const depth=(ry+0.16)/1.44
    const spread=0.48+depth*.34
    const waveX=rx-Math.sin(depth*4.2-tSec*1.12+rx*1.9)*.12
    if(Math.abs(waveX)<spread){
     const strands=Math.pow(Math.abs(Math.cos(waveX*13.5+depth*1.8-tSec*.62)),3.6)
     const env=Math.max(0,1-Math.abs(waveX)/spread)*Math.max(0,1-depth*.70)
     const tLum=strands*env*.88
     if(tLum>lum){lum=tLum;warm=Math.max(warm,Math.max(0,1-Math.abs(waveX)*2.5)*.65)}
    }
   }
   return {v:Math.min(1,lum),warm}
  }
  if(specKey==='blocked'){
   const cs=p.cr,sn=p.sr
   const rx=x*cs-y*sn, ry=x*sn+y*cs
   const rCore=Math.hypot(rx,ry)
   const core=rCore<.40?Math.pow(Math.max(0,1-rCore/.40),.65)*.82:0
   const rRing=Math.hypot(rx*.76,ry*2.35)
   const ring1=Math.exp(-Math.pow((rRing-.68)/.085,2))*.92
   const ring2=Math.exp(-Math.pow((rRing-.92)/.055,2))*.56
   const shimmer=.72+.28*Math.sin(Math.atan2(ry*2.35,rx*.76)*6-tSec*1.1)
   return {v:Math.min(1,core+(ring1+ring2)*shimmer),warm:Math.min(1,core*1.1+ring2*.6)}
  }
  if(specKey==='requested'){
   const r=Math.hypot(x,y)
   let lum=0
   if(r<.74){
    const z=Math.sqrt(Math.max(0,.74*.74-r*r))
    const lx=p.lx, ly=-.36, lz=p.lz
    const diff=Math.max(0,(x*lx+y*ly+z*lz)/.74)
    const limb=Math.pow(1-z/.74,2.2)*.42
    lum=Math.min(1,Math.pow(diff,1.6)*.92+limb*diff)
   }
   const orbit=Math.exp(-Math.pow((Math.hypot(x*.82,y*1.65)-.92)/.06,2))*.52
   return {v:Math.min(1,lum+orbit),warm:Math.max(0,Math.min(1,(y+.5)*.6))}
  }
  if(specKey==='review'){
   const w1=Math.sin(x*2.4-tSec*.55)*.16+Math.cos(x*4.1+tSec*.35)*.05
   const d1=Math.abs(y*.84+x*.38+w1)
   const d2=Math.abs(y*.84-x*.24+.22-w1*.75)
   const curtain=Math.exp(-d1*d1*10.5)*(.68+.32*Math.sin(x*16-tSec*1.2))
   const echo=Math.exp(-d2*d2*14.5)*.62
   return {v:Math.min(1,curtain+echo),warm:echo/(curtain+echo+.001)}
  }
  if(specKey!=='accepted'&&specKey!=='photo')return study(specKey,x,y,tSec,p)
  const r=Math.hypot(x,y), a=Math.atan2(y,x)+tSec*.10
  const petals=.54+.24*Math.cos(a*6)+.07*Math.cos(a*12)+breath*.45
  const edge=Math.exp(-Math.pow((r-petals)/.08,2))*.88
  const inside=r<petals?Math.pow(1-r/petals,.65)*(.48+.36*Math.cos(a*6)):0
  const core=Math.exp(-r*r*11)*.78
  return {v:Math.min(1,Math.max(edge,inside)+core*.5),warm:Math.min(1,core*1.2+edge*.4)}
 }

 // Cache at thumbnail resolution, never at the size of the original.
 // Horizontal and vertical taps share a one-cell halo; high precision
 // preserves exact threshold decisions for edges and Braille dots.
 const pixelAt=(q,dim,count)=>Math.min(count-1,Math.max(0,Math.floor(q/dim*count)))
 function photoGrid(tw,th,cols,rows,cell,dark){
  if(!photoPlane||photoPlane.dark!==dark){
   const value=new Float64Array(photoW*photoH)
   for(let i=0,k=0;i<value.length;i++,k+=4){
    const luma=(.2126*photoData[k]+.7152*photoData[k+1]+.0722*photoData[k+2])/255
    value[i]=dark?luma:1-luma
   }
   photoPlane={value,dark}
  }
  const p=photoPlane
  if(cell!==p.cell||tw!==p.tw||th!==p.th){
   p.cell=cell;p.tw=tw;p.th=th
   p.x=new Uint16Array(cols+2);p.y=new Uint16Array(rows+2)
   for(let i=-1;i<=cols;i++)p.x[i+1]=pixelAt(i*cell+cell/2,tw,photoW)
   for(let j=-1;j<=rows;j++)p.y[j+1]=pixelAt(j*cell+cell/2,th,photoH)*photoW
  }
  return p
 }

 function directionalChar(gx,gy,v,ramp){
  const mag=Math.hypot(gx,gy)
  if(mag>.22&&v>.16){
   const ang=((Math.atan2(gy,gx)+Math.PI/2)*180/Math.PI+180)%180
   if(ang<20||ang>=160)return '-'
   if(ang>=70&&ang<110)return '|'
   if(ang>=20&&ang<70)return '\\'
   return '/'
  }
  const idx=Math.min(ramp.length-1,Math.max(1,Math.floor(Math.min(1,v)*ramp.length)))
  return ramp[idx]
 }

 const BRAILLE_BITS=[[0x01,0x08],[0x02,0x10],[0x04,0x20],[0x40,0x80]]
 function brailleMask(sampleFn,cx,cy,cell,thresh){
  let mask=0
  const dx=cell*.26, dy=cell*.21
  for(let r=0;r<4;r++){
   const py=cy+(r-1.5)*dy
   for(let c=0;c<2;c++){
    const px=cx+(c-.5)*dx
    if(sampleFn(px,py)>thresh)mask|=BRAILLE_BITS[r][c]
   }
  }
  return mask
 }

 function primaryInk(set,subject){
  return subject==='blocked'?set.accent3:subject==='review'||subject==='requested'?set.accent2:subject==='accepted'?set.accent4:set.accent1
 }
 function inkColor(){
  if(cfg.asciiColor!=='auto')return cfg.asciiColor
  return '#'+primaryInk(getPalette().set,effective().subject).map(x=>x.toString(16).padStart(2,'0')).join('')
 }

 // One static contact sheet when the drawer opens. All proofs use the same
 // silk field to compare marks without touching user images, prefs or animation.
 function paintProof(tile,variant){
  if(!CONCRETE_STYLES.includes(variant))return
  const g=tile.getContext('2d')
  if(!g)return
  g.save();g.clearRect(0,0,tile.width,tile.height)
  paintField(g,tile.width,tile.height,1.45,variant)
  g.restore()
 }
 // The mineral layer contains only broad gradients. Sample it separately; all
 // type, linework, user photos and glass capture retain normal canvas resolution.
 // The black layer is not tinted by the active task. Stars stay put; only
 // their light breathes. The same field is used for the studio's miniature.
 const stars=Array.from({length:280},(_,i)=>[h2(i,7.1),h2(i,3.2),h2(i,9.7)])
 function paintStars(g,tw,th,t,small=false){
  const count=small?52:Math.round(Math.min(stars.length,Math.max(86,tw*th/4400)))
  const light=small?1:cfg.bgTint
  g.save()
  g.fillStyle='#fffdf4'
  for(let i=0;i<count;i++){
   const [u,v,k]=stars[i],x=u*tw,y=v*th
   const size=(.67+1.48*k*k*k)*(small?.95:1)
   const pulse=.92+.08*Math.sin(t*(.48+.32*k)+i)
   g.globalAlpha=Math.min(.95,(.26+k*.58)*pulse*light)
   g.fillRect(x-size*.5,y-size*.5,size,size)
   if(i%29===0){
    // A folded, tapered core with a fainter companion. Keep each pair at
    // the same sky coordinates across tasks. The scene stays true black.
    g.fillStyle=small?'#fffdf4':i%58===0?'#ffe8b5':'#fff8eb'
    g.globalAlpha=Math.min(.9,(.66+.26*k)*light*pulse)
    g.fillRect(x-.86,y-.86,1.72,1.72)
    g.globalAlpha*=.65
    g.fillRect(x-.47,y-2.4,.94,4.8);g.fillRect(x-2.4,y-.47,4.8,.94)
    if(!small){
     const len=3+2.4*k
     g.globalAlpha*=.52
     g.fillRect(x-.36,y-len,.72,2*len);g.fillRect(x-len,y-.36,2*len,.72)
     g.globalAlpha=Math.min(.62,.47*light*pulse)
     g.fillRect(x+4+3*k,y-4,1.17,1.17)
     g.fillStyle='#fffdf4'
    }
   }
  }
  g.restore()
 }
 function paintThemeProof(tile,key){
  if(!THEMES.some(([k])=>key===k))return
  const g=tile.getContext('2d'),p=palettes[key],tw=tile.width,th=tile.height
  if(!g)return
  g.save()
  paintMineral(g,tw,th,0,p,p.running,true)
  if(key==='starry')paintStars(g,tw,th,0,true)
  // A miniature using the same paper, screen ink and intaglio as the task face.
  if(typeof Imprint!=='undefined'&&Imprint.plate&&typeof Path2D==='function'){
   const idx=THEMES.findIndex(([k])=>k===key)
   const dark=DARK_THEMES.includes(key)
   const scale=th/222
   g.save()
   g.translate(.30*tw,.046*th)
   g.scale(scale,scale)
   const plate=Imprint.plate(idx)
   g.lineWidth=1.45
   for(const [i,line] of plate.entries()){
    g.strokeStyle=inkRGBA(i===3?p.accent2:p.accent1,[.32,.66,.9,.94][i])
    g.stroke(line)
   }
   g.restore()
   for(let i=0;i<3;i++){
    g.fillStyle=inkRGBA([p.accent1,p.accent2,p.accent4][i],dark?.95:.92)
    g.beginPath();g.arc(tw*.12,th*(.31+.19*i),th*.055,0,Math.PI*2);g.fill()
   }
  }
  g.restore()
 }
 function paintSubjectProof(tile,subject){
  if(!CONCRETE_SUBJECTS.includes(subject))return
  const g=tile.getContext('2d'),tw=tile.width,th=tile.height,{set}=getPalette()
  if(!g)return
  const size=3,radius=Math.min(tw,th)*.455
  g.save();g.clearRect(0,0,tw,th)
  const palette=Array.from({length:8},(_,i)=>inkRGBA(mixRgb(set.accent1,set.accent2,i/7),1))
  for(let cy=size*.5;cy<th;cy+=size)for(let cx=size*.5;cx<tw;cx+=size){
   const x=(cx-tw*.5)/radius,y=(cy-th*.5)/radius
   const s=scalarSculpture(subject,x,y,1.4)
   if(s.v<.07)continue
   g.fillStyle=palette[Math.round(s.warm*7)]
   g.globalAlpha=Math.sqrt(s.v)
   g.fillRect(cx-1.27,cy-1.27,2.54,2.54)
  }
  g.restore()
 }

 function paintMineral(targetCtx,tw,th,tSec,set,orbs,proof=false){
  const tracked=cfg.reactive&&!proof
  const px=tracked?(pointer.x-.5)*tw*.09:0, py=tracked?(pointer.y-.5)*th*.08:0
  const syOffset=proof?0:scrollFrac*th*.08

  targetCtx.fillStyle=set.base;targetCtx.fillRect(0,0,tw,th)
  const positions=[
   [tw*.80+Math.sin(tSec*.22)*tw*.05+px, th*.20+Math.cos(tSec*.19)*th*.05+py-syOffset, Math.max(tw,th)*.62],
   [tw*.18+Math.cos(tSec*.17)*tw*.05-px*.5, th*.78+Math.sin(tSec*.21)*th*.05-py*.5, Math.max(tw,th)*.58],
   [tw*.54+Math.sin(tSec*.25+1.4)*tw*.06+px*.3, th*.48+Math.cos(tSec*.20+1.1)*th*.06+py*.3, Math.max(tw,th)*.48],
   [tw*.26+Math.sin(tSec*.15+2.6)*tw*.05, th*.22+Math.cos(tSec*.18+2.1)*th*.05, Math.max(tw,th)*.44]
  ]
  for(let i=0;i<orbs.length;i++){
   const [x,y,r]=positions[i],[R,G,B,A0]=orbs[i]
   const A=Math.min(.64,A0*(proof?1:cfg.bgTint))
   const g=targetCtx.createRadialGradient(x,y,0,x,y,r)
   g.addColorStop(0,`rgba(${R},${G},${B},${A.toFixed(4)})`)
   g.addColorStop(.52,`rgba(${R},${G},${B},${(A*.42).toFixed(4)})`)
   g.addColorStop(1,`rgba(${R},${G},${B},0)`)
   targetCtx.fillStyle=g;targetCtx.fillRect(0,0,tw,th)
  }
 }
 // A quiet default print yields completely to a chosen wallpaper or study.
 const basePrint=()=>cfg.bgMode==='mineral'&&cfg.style==='auto'&&cfg.subject==='auto'&&cfg.asciiEnabled&&cfg.asciiColor==='auto'&&cfg.seed===0&&cfg.intensity===1&&cfg.asciiScale===1.25&&cfg.density==='medium'
 function studyFrame(subject,tw,th,proof=false){
  if(proof)return [tw*.5,th*.54,tw*.44]
  // Frame the figure, not the canvas. Orbit and tidal studies occupy more
  // than one radius sideways; leave room for their ends to turn in daylight.
  const reach=subject==='wave'||subject==='review'?1.32:subject==='blocked'?1.24:subject==='requested'?1.17:1.02
  const wide=tw>=901
  const r=Math.min(tw*(wide?.216:.45/reach),th*.34,wide?318:245)
  const x=Math.min(tw*.812,tw*.967-r*reach)
  const y=Math.max(r*1.09,Math.min(th*(wide?.363:.39),wide?371:403))
  return [x,y,r]
 }
 let crossPhase=new Float64Array(0),columnPhase=new Float64Array(0)
 function paintField(targetCtx,tw,th,tSec,proof=''){
  const {set,orbs,dark}=getPalette()
  if(!proof&&cfg.bgMode==='mineral'){
   if(tintCtx&&Math.max(tw,th)>480){
    const ratio=384/Math.max(tw,th)
    const mw=Math.max(1,Math.round(tw*ratio)),mh=Math.max(1,Math.round(th*ratio))
    const mKey=`${document.documentElement.dataset.theme||'paper'}:${tone}:${mw}x${mh}:${cfg.bgTint}:${Math.round(scrollFrac*100)}:${cfg.reactive?Math.round(pointer.x*40)+','+Math.round(pointer.y*40):'0'}`
    if(tintCanvas.width!==mw||tintCanvas.height!==mh){tintCanvas.width=mw;tintCanvas.height=mh;mineralKey=''}
    if(mKey!==mineralKey||Math.abs(tSec-mineralAt)>=.24){
     paintMineral(tintCtx,mw,mh,tSec,set,orbs)
     mineralKey=mKey;mineralAt=tSec
    }
    targetCtx.drawImage(tintCanvas,0,0,tw,th)
   }else paintMineral(targetCtx,tw,th,tSec,set,orbs)
   if(set===palettes.starry)paintStars(targetCtx,tw,th,tSec)
  }else if(!proof){
   if(bgDirty)rebuildBackground()
   targetCtx.drawImage(bgCache,0,0,tw,th)
  }

  if(!proof&&!cfg.asciiEnabled)return

  const {style,subject}=proof?{style:proof,subject:'review'}:effective()
  const ink=!proof&&cfg.asciiColor!=='auto'?hexToRgb(cfg.asciiColor):null
  const responsive=!proof&&cfg.reactive&&cfg.speed>0&&!isReduced()
  const boost=proof?1.3:cfg.intensity
  const scale=proof?1:cfg.asciiScale,printing=!proof&&basePrint()
  const [artCx,artCy,artRad]=studyFrame(subject,tw,th,proof)
  const baseCell=style==='detailed'?11:style==='particle'?11:style==='drift'?12:style==='dots'?12:style==='braille'?14:style==='etching'?14:12
  const cellMul=cfg.density==='fine'?.80:cfg.density==='sparse'?1.26:1.0
  const cell=proof?10:Math.max(8,Math.round(baseCell*cellMul*scale))
  const cols=Math.ceil(tw/cell), rows=Math.ceil(th/cell)
  const mx=pointer.x*tw, my=pointer.y*th
  const wantsPhoto=subject==='photo'&&cfg.bgMode!=='mineral'
  if(wantsPhoto)preparePhoto()
  const usePhoto=wantsPhoto&&photoData&&photoW>0&&photoH>0
  const photo=usePhoto?photoGrid(tw,th,cols,rows,cell,dark):null

  if(style==='classic'||style==='detailed'||style==='rain'){
   const fs=Math.max(8,Math.round(cell*(style==='detailed'?.93:.9)))
   targetCtx.font=style==='rain'?`600 ${fs}px ui-monospace,monospace`:`500 ${fs}px ${glyphFont}`
   targetCtx.textAlign='center';targetCtx.textBaseline='middle'
  }else if(style==='etching'||style==='loom'){
   targetCtx.lineCap='round'
  }

  const primaryCol=primaryInk(set,subject)
  const secondaryCol=primaryCol===set.accent2?set.accent1:set.accent2
  const invArtRad=1/artRad, eps=cell*invArtRad, invTw=1/tw, invTh=1/th, halfCell=cell*.5, twoPi=Math.PI*2
  const nearActive=responsive&&pointer.energy>0, hasRipples=responsive&&ripples.length>0
  const cutoff=Math.max(.31,.49-(boost-1)*.09), t040=tSec*.40, t032=tSec*.32, t024=tSec*.24, t020=tSec*.2
  // The non-focal current has two exact symmetries: one column and
  // one diagonal per phase, independent of the underlying sculpture.
  if(!usePhoto&&!proof){
   if(columnPhase.length<cols)columnPhase=new Float64Array(cols)
   if(crossPhase.length<cols+rows)crossPhase=new Float64Array(cols+rows)
   for(let i=0;i<cols;i++)columnPhase[i]=Math.sin((i*cell+halfCell)*.0072+t040)
   for(let i=1-rows;i<cols;i++)crossPhase[i+rows]=Math.sin(i*cell*.0052+t024)
  }
  let lastFill='', lastStroke=''
  const setFill=s=>{if(s!==lastFill){lastFill=s;targetCtx.fillStyle=s}}
  const setStroke=s=>{if(s!==lastStroke){lastStroke=s;targetCtx.strokeStyle=s}}

  for(let r=0;r<rows;r++){
   const cy=r*cell+halfCell
   const sy=(cy-artCy)*invArtRad, sy2=sy*sy, cyTh=(cy*invTh-.46)*1.2, cosCy=Math.cos(cy*.0088-t032)
   for(let c=0;c<cols;c++){
    const cx=c*cell+halfCell
    let near=0
    if(nearActive){
     const dxm=cx-mx, dym=cy-my
     if(dxm>-210&&dxm<210&&dym>-210&&dym<210){
      const d2=dxm*dxm+dym*dym
      if(d2<44100)near=pointer.energy*(1-Math.sqrt(d2)/210)
     }
    }
    let rip=0
    if(hasRipples){
     for(let i=0;i<ripples.length;i++){
      const rp=ripples[i],dx=cx-rp.x,dy=cy-rp.y,outer=rp.r+56
      if(dx>outer||dx< -outer||dy>outer||dy< -outer)continue
      const d=Math.abs(Math.hypot(dx,dy)-rp.r)
      if(d<56)rip+=Math.cos(d/56*Math.PI*.5)*rp.a
     }
    }

    let v=0, gx=0, gy=0, col=set.inkBase, isFocal=false

    if(usePhoto){
     const {x,y,value}=photo,px=x[c+1],py=y[r+1],at=px+py
     gx=(value[x[c+2]+py]-value[x[c]+py])*1.6
     gy=(value[px+y[r+2]]-value[px+y[r]])*1.6
     const edgeMag=Math.hypot(gx,gy)
     const wave=Math.sin(cx*.009+tSec*.5+cy*.007)*.05
     const val=Math.max(0,Math.min(1,edgeMag*1.35+Math.max(0,value[at]-.36)*.72+wave+near*.42+rip*.48))
     if(val>.18){
      v=val
      const off=at*4,R=photoData[off],G=photoData[off+1],B=photoData[off+2]
      col=ink||(dark?[Math.min(255,R+62),Math.min(255,G+58),Math.min(255,B+52)]:[Math.max(18,R-56),Math.max(18,G-52),Math.max(18,B-48)])
      isFocal=true
     }
    }else{
     const sx=(cx-artCx)*invArtRad
     const sr2=sx*sx+sy2
     if(sr2<2.0164){
      const sr=Math.sqrt(sr2)
      const s=scalarSculpture(subject,sx,sy,tSec)
      const sv0=s.v, sw0=s.warm
      const feather=sr<1.02?1:Math.max(0,1-(sr-1.02)/.40)
      const sv=sv0*feather
      if(sv>.07){
       v=Math.min(1,sv*.94+near*.35+rip*.45)
       col=ink||mixRgbInto(primaryCol,secondaryCol,sw0)
       isFocal=true
       if(style==='classic'||style==='etching'||style==='drift'){
        const sR=scalarSculpture(subject,sx+eps,sy,tSec).v
        const sD=scalarSculpture(subject,sx,sy+eps,tSec).v
        gx=(sR-sv0)*2.6; gy=(sD-sv0)*2.6
       }
      }
     }
    }

    if(!isFocal&&!usePhoto){
     if(proof)continue
     const cxTw=(cx*invTw-.46)*1.35
     const edgeWeight=subject==='wave'?.54:Math.max(0,Math.sqrt(cxTw*cxTw+cyTh*cyTh)-.22)
     const flow=(columnPhase[c]+cosCy+crossPhase[c-r+rows])*.33+.5
     const amb=flow*(.18+edgeWeight*.44)+near*.48+rip*.64
     if(amb<cutoff)continue
     v=Math.min(.75,(amb-(cutoff-.02))*1.05)
     const tintMix=Math.sin(cx*.004+cy*.003+t020)*.5+.5
     col=ink||((near+rip)>.18?set.accent1:mixRgbInto(set.inkBase,tintMix>.5?set.accent2:set.accent1,.44))
    }

    if(v<.08)continue
    const baseCap=proof?1:usePhoto?(dark?.57:.47):isFocal?printing?(dark?.4:.46):(dark?.79:.72):(dark?.34:.29)
    const alpha=Math.min(usePhoto?.6:.9,(v*.36+Math.sqrt(v)*.64)*baseCap*boost+near*.18+rip*.22)

    if(style==='dither'){
     // A clustered dot becomes four ordered screen cells, not four new field samples.
     const size=cell*.36, start=cell*.24
     const count=Math.max(1,Math.min(4,Math.ceil(v*4+(ORDER[(c&3)+(r&3)*4]/16-.5))))
     setFill(inkRGBA(col,alpha*.83))
     for(let i=0;i<count;i++){
      const index=QUADS[i]
      const x=(index&1)?start:-start,y=(index&2)?start:-start
      targetCtx.fillRect(cx+x-size/2,cy+y-size/2,size,size)
     }
    }else if(style==='rain'){
     // Fixed per-column drift; a luminous head runs through a quieter binary tail.
     const seed=h2(c,3.75), phase=tSec*(1.5+seed*1.6)+seed*19
     const tail=((phase-r)%13+13)%13
     const highlight=Math.exp(-.75*Math.min(tail,13-tail)**2)
     const digit=(Math.floor(phase*.75)+r*7+c*13) ^ ((c+r*3)<<1)
     setFill(inkRGBA(col,alpha*(.56+.28*(1-tail/13)+.54*highlight)))
     targetCtx.fillText(highlight>.83?'+':v<.26?'·':(digit&2?'1':'0'),cx,cy)
    }else if(style==='mosaic'){
     // Diagonal half-blocks fold into full tesserae as the light changes.
     const d=cell*(.23+.22*v), side=(c&1)?-d:d, up=(r&1)?-d:d
     setFill(inkRGBA(col,alpha*.81))
     targetCtx.beginPath()
     targetCtx.moveTo(cx-side,cy-up)
     targetCtx.lineTo(cx+side,cy-up)
     targetCtx.lineTo(cx+side,cy+up)
     targetCtx.fill()
     if(v>.42){
      setFill(inkRGBA(col,alpha*(v-.42)))
      targetCtx.beginPath()
      targetCtx.moveTo(cx-side,cy-up)
      targetCtx.lineTo(cx-side,cy+up)
      targetCtx.lineTo(cx+side,cy+up)
      targetCtx.fill()
     }
    }else if(style==='signal'){
     // Horizontal scan slits bend into equal-loudness ribbons.
     const half=cell*(.13+.35*v), thick=cell*(.08+.10*v)
     const yy=cy+Math.sin(c*.31+r*.27-tSec*.68)*cell*.28
     setFill(inkRGBA(col,alpha))
     targetCtx.fillRect(cx-half,yy-thick/2,half*2,thick)
     if(v>.42)targetCtx.fillRect(cx-half*.73,yy+cell*.24,half*1.46,thick*.60)
    }else if(style==='loom'){
     // Alternating warp and weft in a broken chevron twill.
     const left=((c+(r&3))&3)<2, offset=cell*(.17+v*.19)
     const rise=left?offset:-offset
     setStroke(inkRGBA(col,alpha))
     targetCtx.lineWidth=Math.max(1,cell*(.065+.077*v))
     targetCtx.beginPath()
     targetCtx.moveTo(cx-offset,cy-rise)
     targetCtx.lineTo(cx+offset,cy+rise)
     if(v>.50){
      targetCtx.moveTo(cx-offset,cy-rise+cell*.28)
      targetCtx.lineTo(cx+offset,cy+rise+cell*.28)
     }
     targetCtx.stroke()
    }else if(style==='particle'){
     // Devault-inspired Particle (● · : ●): layered swarm (pinpoint dots, paired colons ':', glowing cores + wind-blown streaming sparks!)
     const rnd=h2(c*1.37,r*1.91), rnd2=h2(r*2.13,c*1.17)
     const jx=(rnd-.5)*cell*.62+Math.cos(tSec*.65+r*.35)*1.8
     const jy=(rnd2-.5)*cell*.62+Math.sin(tSec*.55+c*.35)*1.8
     const px2=cx+jx, py2=cy+jy
     if(v>.56){
      // Bright glowing focal bead ● with soft halo
      const rad=scale*Math.max(1.2,v*(isFocal?2.35:1.6)*Math.min(1.25,Math.sqrt(boost)))
      setFill(inkRGBA(col,alpha*.22))
      targetCtx.beginPath();targetCtx.arc(px2,py2,rad*2.4,0,twoPi);targetCtx.fill()
      setFill(inkRGBA(col,alpha))
      targetCtx.beginPath();targetCtx.arc(px2,py2,rad,0,twoPi);targetCtx.fill()
      // Wind-blown spark streaming gently right-upward from bright nodes!
      if(isFocal&&rnd>.48){
       const phase=(tSec*.48+rnd*3.7)%1
       const sx2=px2+phase*54*(.6+rnd2*.8), sy2=py2-phase*22*(.4+rnd*.9)+Math.sin(phase*6+c)*4
       const sa=alpha*(1-phase)*.78
       if(sa>.04){
        setFill(inkRGBA(col,sa))
        targetCtx.beginPath();targetCtx.arc(sx2,sy2,Math.max(.65,rad*(1-phase*.65)*.78),0,twoPi);targetCtx.fill()
       }
      }
     }else if(v>.28&&rnd>.36){
      // Characteristic paired vertical micro-dots ':'
      const pr=scale*Math.max(.75,v*1.55)
      setFill(inkRGBA(col,alpha*.92))
      targetCtx.beginPath();targetCtx.arc(px2,py2-pr*1.6,pr,0,twoPi);targetCtx.arc(px2,py2+pr*1.6,pr,0,twoPi);targetCtx.fill()
     }else{
      // Delicate pinpoint star-dust '·'
      const pr=scale*Math.max(.65,v*1.45)
      setFill(inkRGBA(col,alpha*.85))
      targetCtx.beginPath();targetCtx.arc(px2,py2,pr,0,twoPi);targetCtx.fill()
     }
    }else if(style==='drift'){
     // Devault-inspired Drift (▌ ▖ ● ·): shimmering crisp micro-bars in bright body + edge pixels peeling off & drifting right-upward!
     const rnd=h2(c*1.71,r*2.29), rnd2=h2(r*1.43,c*2.07)
     const shimmer=.74+.26*Math.sin(tSec*3.2+c*1.7+r*2.3)
     const aS=Math.min(.92,alpha*shimmer)
     const edgeMag=Math.hypot(gx,gy)
     if(v>.52){
      // Crisp slender vertical shimmer micro-bar (▌/▖ staggered pair)
      const bw=Math.max(1.8,cell*.24), bh=Math.max(4.5,cell*(.46+v*.34))
      const ox=(rnd-.5)*cell*.28, oy=(rnd2-.5)*cell*.24
      setFill(inkRGBA(col,aS))
      targetCtx.fillRect(Math.round(cx+ox-bw*.5),Math.round(cy+oy-bh*.5),bw,bh)
      // Secondary staggered micro-bar for rich dither texture
      if(rnd>.45){
       setFill(inkRGBA(col,aS*.62))
       targetCtx.fillRect(Math.round(cx+ox+bw*.85),Math.round(cy+oy+bh*.14),bw*.85,bh*.62)
      }
     }else if(v>.24){
      // Mid-tone crisp drifting grain dot ●
      const rad=Math.max(.9,v*cell*.17)
      setFill(inkRGBA(col,aS))
      targetCtx.beginPath();targetCtx.arc(cx+(rnd-.5)*3,cy+(rnd2-.5)*3,rad,0,twoPi);targetCtx.fill()
     }else{
      const rad=Math.max(.65,v*cell*.14)
      setFill(inkRGBA(col,aS*.82))
      targetCtx.beginPath();targetCtx.arc(cx,cy,rad,0,twoPi);targetCtx.fill()
     }
     // Edge / highlight peel-off: pixels detach and drift away along wind vector fading from bar -> dot -> dust!
     if(isFocal&&(edgeMag>.18||v>.62)&&rnd>.34){
      const phase=(tSec*.42+rnd*4.3)%1
      const dist=(18+68*rnd2)*phase
      const dx=cx+dist*1.08, dy=cy-dist*.34+Math.sin(phase*5.2+r)*4.5
      const da=alpha*(1-phase)*(1-phase*.35)*.86
      if(da>.04){
       setFill(inkRGBA(col,da))
       if(phase<.28){
        const bw=Math.max(1.4,cell*.18*(1-phase)), bh=Math.max(3,cell*.42*(1-phase*.8))
        targetCtx.fillRect(dx,dy-bh*.5,bw,bh)
       }else{
        const dr=Math.max(.65,(1-phase)*2.1)
        targetCtx.beginPath();targetCtx.arc(dx,dy,dr,0,twoPi);targetCtx.fill()
       }
      }
     }
    }else if(style==='dots'){
     // Devault-inspired Round dots (● • ∙ ·): crisp nonlinear pearl scaling with generous breathing space
     const curve=Math.pow(Math.min(1,v*Math.min(1.18,boost)),1.45)
     if(curve<.07)continue
     const rad=Math.max(.65,curve*cell*(isFocal?.36:.24))
     if(isFocal&&curve>.68){
      setFill(inkRGBA(col,alpha*.18))
      targetCtx.beginPath();targetCtx.arc(cx,cy,rad*1.75,0,twoPi);targetCtx.fill()
     }
     setFill(inkRGBA(col,alpha))
     targetCtx.beginPath();targetCtx.arc(cx,cy,rad,0,twoPi);targetCtx.fill()
    }else if(style==='etching'){
     const len=cell*(.42+v*.34)
     const ang=Math.hypot(gx,gy)>.14?(Math.atan2(gy,gx)+Math.PI/2):(-.68+Math.sin(cx*.008+cy*.008)*.25)
     const dx=Math.cos(ang)*len*.5, dy=Math.sin(ang)*len*.5
     setStroke(inkRGBA(col,alpha))
     targetCtx.lineWidth=scale*Math.max(.65,v*1.15)
     targetCtx.beginPath();targetCtx.moveTo(cx-dx,cy-dy);targetCtx.lineTo(cx+dx,cy+dy);targetCtx.stroke()
     if(v>.54){
      setStroke(inkRGBA(col,alpha*.55))
      targetCtx.lineWidth=scale*.65
      targetCtx.beginPath();targetCtx.moveTo(cx+dy*.7,cy-dx*.7);targetCtx.lineTo(cx-dy*.7,cy+dx*.7);targetCtx.stroke()
     }
    }else if(style==='braille'){
     // Draw the real 2 x 4 Unicode bit layout even on devices without a Braille font.
     let mask
     if(isFocal&&!usePhoto){
      const thresh=Math.max(.12,.29/Math.max(.6,boost))
      mask=brailleMask((px2,py2)=>scalarSculpture(subject,(px2-artCx)*invArtRad,(py2-artCy)*invArtRad,tSec).v,cx,cy,cell,thresh)
     }else if(usePhoto){
      const thresh=Math.max(.18,.42/Math.max(.6,boost))
      mask=brailleMask((px2,py2)=>photo.value[pixelAt(py2,th,photoH)*photoW+pixelAt(px2,tw,photoW)],cx,cy,cell,thresh)
     }else{
      mask=[1,2,4,8,16,10,18,34][Math.min(7,Math.floor(v*8))]
     }
     if(!mask)continue
     setFill(inkRGBA(col,alpha))
     targetCtx.beginPath()
     const rad=cell*.074
     for(let j=0;j<4;j++)for(let i=0;i<2;i++){
      if(!(mask&BRAILLE_BITS[j][i]))continue
      const x=cx+(i-.5)*cell*.26,y=cy+(j-1.5)*cell*.21
      targetCtx.moveTo(x+rad,y)
      targetCtx.arc(x,y,rad,0,twoPi)
     }
     targetCtx.fill()
    }else if(style==='detailed'){
     const idx=Math.min(RAMP_DETAILED.length-1,Math.max(1,Math.floor(Math.min(1,v*Math.min(1.25,boost))*RAMP_DETAILED.length)))
     setFill(inkRGBA(col,alpha))
     targetCtx.fillText(RAMP_DETAILED[idx],cx,cy)
    }else{
     const ch=directionalChar(gx,gy,v*Math.min(1.25,boost),RAMP_CLASSIC)
     setFill(inkRGBA(col,alpha))
     targetCtx.fillText(ch,cx,cy)
    }
   }
  }
 }

 function draw(ts){
  if(!canvas||!ctx)return
  if(document.hidden){sceneDue=true;return}
  const root=document.documentElement
  if(root.dataset.wallpaper!==cfg.bgMode)root.dataset.wallpaper=cfg.bgMode
  const imprint=basePrint()?'on':'off'
  if(root.dataset.imprint!==imprint)root.dataset.imprint=imprint
  ctx.save();ctx.setTransform(dpr,0,0,dpr,0,0)
  const start=performance.now()
  paintField(ctx,w,h,simTime)
  ctx.restore()
  sceneVer++
  const elapsed=Math.max(0,performance.now()-start)
  // Fast attack, gentle release; one expensive frame cannot lock a scene forever.
  frameCost=Math.min(100,Math.max(elapsed,frameCost*.72))
 }

 // Wait for the next *paint* deadline rather than waking at the panel's
 // refresh rate just to discover that an idle frame is not due. A pointer
 // or a new task can bring the deadline forward. Keep one timer OR one rAF.
 let pendingWake=0,wakeAt=0
 function rest(){
  if(raf)cancelAnimationFrame(raf)
  if(pendingWake)clearTimeout(pendingWake)
  pendingWake=raf=0
 }
 const engaged=()=>cfg.speed>0&&cfg.reactive&&(pointer.energy>.04||ripples.length>0)
 const cadence=active=>Math.max(active?36:cfg.speed>=2?56:coarsePtr.matches?165:82,frameCost*8)
 function enqueue(at=0){
  if(raf||pendingWake&&at>=wakeAt)return
  if(pendingWake){clearTimeout(pendingWake);pendingWake=0}
  const delay=at?at-performance.now():0
  if(delay>25&&typeof setTimeout==='function'){
   wakeAt=at
   pendingWake=setTimeout(()=>{
    pendingWake=0
    if(!document.hidden&&!isReduced()&&!modalOpen())raf=requestAnimationFrame(tick)
   },delay-12)
  }else raf=requestAnimationFrame(tick)
 }
 function tick(ts){
  raf=0
  if(document.hidden||isReduced()||modalOpen())return
  if(typeof Deck!=='undefined'&&Deck.busy()){last=ts;enqueue();return}
  if(!sceneDue&&(ts<scrollHoldUntil||typeof Glass!=='undefined'&&Glass.reassembling?.())){
   last=ts;enqueue(scrollHoldUntil>ts?scrollHoldUntil:0);return
  }
  const elapsed=Math.max(0,ts-last)
  const activeMotion=engaged()
  const shouldAnimate=cfg.asciiEnabled&&cfg.speed>0||cfg.bgMode==='mineral'&&cfg.speed>0||activeMotion
  if(!shouldAnimate&&!sceneDue)return
  // Spend at most roughly one eighth of the measured CPU budget on idle motion.
  // User edits and task transitions still get an immediate paint via sceneDue.
  const interval=cadence(activeMotion)
  if(sceneDue||elapsed>=interval){
   const dt=Math.min(240,elapsed)
   const changedTask=sceneDue;sceneDue=false
   last=ts
   simTime+=dt*.001*cfg.speed
   pointer.x+=(pointer.tx-pointer.x)*.10
   pointer.y+=(pointer.ty-pointer.y)*.10
   pointer.energy=Math.max(0,pointer.energy-(pointer.active?.003:.024)*(dt/16))
   for(let i=ripples.length-1;i>=0;i--){
    ripples[i].r+=dt*.40;ripples[i].a*=.93
    if(ripples[i].a<.02||ripples[i].r>Math.max(w,h)*.72)ripples.splice(i,1)
   }
   draw(ts)
   if(changedTask||ts-lastGlassPaint>(activeMotion?180:950)){
    lastGlassPaint=ts
    notifyGlass(false)
   }
  }
  if(shouldAnimate)enqueue(last+cadence(engaged()))
 }

 function wake(){
  if(document.hidden||isReduced()||modalOpen()||(!sceneDue&&!cfg.speed)){rest();return}
  if(raf)return
  if(!pendingWake)last=performance.now()
  enqueue(!sceneDue&&pendingWake?last+cadence(engaged()):0)
 }
 function setTone(next){if(tone!==next){tone=next;draw(performance.now());notifyGlass(false);wake()}}
 function setTask(id,nextTone,coalesce=false){
  const tid=String(id||'default')
  let changed=false
  if(tid!==taskKey){taskKey=tid;changed=true}
  if(nextTone&&tone!==nextTone){tone=nextTone;changed=true}
  if(changed){
   const eff=effective()
   document.documentElement.dataset.backdrop=cfg.asciiEnabled?eff.style:'none'
   if(coalesce&&!document.hidden&&!isReduced()){
    // The still-running environment tick and the task change share one paint.
    sceneDue=true;wake()
   }else{sceneDue=false;draw(performance.now());notifyGlass(false);wake()}
  }
 }
 function reroll(){
  const prevStyle=effective().style
  for(let tries=0;tries<12;tries++){
   cfg.seed=(cfg.seed+1)%9973
   if(cfg.style!=='auto')cfg.style='auto'
   if(effective().style!==prevStyle)break
  }
  cfg.asciiEnabled=true
  document.documentElement.dataset.backdrop=effective().style
  savePrefs();draw(performance.now());notifyGlass(true);wake()
  return effective()
 }
 function setStyle(next){
  if(!STYLES.some(([k])=>k===next))next='auto'
  cfg.style=next;cfg.asciiEnabled=true
  document.documentElement.dataset.backdrop=effective().style
  savePrefs();draw(performance.now());notifyGlass(true);wake()
 }
 function setConfig(patch={}){
  if(Object.hasOwn(patch,'bgMode'))wallEpoch++
  let needBg=false,needFullGlass=false,physicsChanged=false,changed=false
  for(const [k,value] of Object.entries(patch)){
   if(!Object.hasOwn(cfg,k))continue
   if((k==='glassPhysics'&&!PHYSICS.includes(value))||(k==='subject'&&!SUBJECTS.some(([key])=>key===value)))continue
   const v=k==='asciiColor'?normalizeInk(value,cfg.asciiColor):k==='asciiScale'?normalizeScale(value,cfg.asciiScale):value
   if(cfg[k]===v)continue
   cfg[k]=v
   changed=true
   if(k==='glassPhysics')physicsChanged=true
   if(['bgMode','bgSolid','bgSolidGlow','bgPreset','bgColorA','bgColorB','bgAngle','bgFit','bgBlur','bgDim'].includes(k)){needBg=true;needFullGlass=true}
   if(['glassClarity','glassPhysics','asciiEnabled','style','subject','seed','intensity','density','bgTint'].includes(k))needFullGlass=true
  }
  if(!changed)return
  if(cfg.bgMode==='image'&&!customImg&&!restoring)cfg.bgMode='mineral'
  if(!cfg.speed||!cfg.reactive){pointer.energy=0;ripples.length=0}
  if(needBg)bgDirty=true
  document.documentElement.dataset.backdrop=cfg.asciiEnabled?effective().style:'none'
  document.documentElement.dataset.glass=cfg.glassClarity
  document.documentElement.dataset.physics=cfg.glassPhysics
  if(physicsChanged){
   try{if(typeof Glass!=='undefined'&&Glass.applyPhysics)Glass.applyPhysics(cfg.glassPhysics)}catch{}
  }
  savePrefs();draw(performance.now());notifyGlass(needFullGlass);wake()
 }
 async function setImageFile(file){
  if(!file)return {ok:false,reason:'未选择图片'}
  const token=++wallEpoch
  if(!/^image\//i.test(file.type||''))return {ok:false,reason:'请选择图片文件'}
  if(file.size>18*1024*1024)return {ok:false,reason:'请选择 18 MB 以内的图片'}
  return new Promise(resolve=>{
   const superseded=()=>{
    if(token===wallEpoch)return false
    resolve({ok:false,cancelled:true});return true
   }
   const fail=reason=>{if(!superseded())resolve({ok:false,reason})}
   const reader=new FileReader()
   reader.onerror=reader.onabort=()=>fail('未能读取本机图片')
   reader.onload=()=>{
    if(superseded())return
    const img=new Image()
    img.onerror=()=>fail('图片无法解码，请换一张')
    img.onload=()=>{
     if(superseded())return
     const width=img.naturalWidth,height=img.naturalHeight
     if(!width||!height)return fail('没有可绘制的图像')
     // Render the same bounded bitmap that we store. Do not pin a full
     // camera-image decode, its FileReader or the base64 string for the session.
     const k=Math.min(1,1920/Math.max(width,height))
     const bitmap=document.createElement('canvas')
     bitmap.width=Math.max(1,Math.round(width*k));bitmap.height=Math.max(1,Math.round(height*k))
     try{bitmap.getContext('2d').drawImage(img,0,0,bitmap.width,bitmap.height)}
     catch{return fail('图片绘制失败，请换一张')}
     let persisted=false
     for(const [mime,quality] of [['image/webp',.86],['image/jpeg',.72]]){
      try{
       const data=bitmap.toDataURL(mime,quality)
       if(!data.startsWith('data:image/'))continue
       localStorage.setItem('ke-v1-bg-img',data);persisted=true;break
      }catch{}
     }
     restoring=null;customImg=bitmap;customImgName=(file.name||'自定义壁纸').slice(0,60)
     sessionWall=!persisted
     if(persisted)savedWallName=customImgName
     cfg.bgMode='image';if(cfg.bgDim<24)cfg.bgDim=26
     bgDirty=true;savePrefs()
     draw(performance.now());notifyGlass(true);wake()
     resolve({ok:true,persisted,name:customImgName,width,height})
    }
    img.src=String(reader.result||'')
   }
   try{reader.readAsDataURL(file)}catch{reader.onerror()}
  })
 }
 function clearImage(){
  wallEpoch++;restoring=customImg=null;customImgName=savedWallName='';sessionWall=false
  resetPhoto()
  sampleCanvas.width=bgCache.width=1
  try{localStorage.removeItem('ke-v1-bg-img')}catch{}
  if(cfg.bgMode==='image')cfg.bgMode='mineral'
  bgDirty=true;savePrefs();draw(performance.now());notifyGlass(true);wake()
 }
 function resetStudio(){
  Object.assign(cfg,DEFAULTS)
  document.documentElement.dataset.backdrop=effective().style
  document.documentElement.dataset.glass=cfg.glassClarity
  document.documentElement.dataset.physics=cfg.glassPhysics
  clearImage()
 }
 function getConfig(){return {...cfg,hasCustomImage:!!customImg,customImgName,sessionWall}}
 function getStyle(){return cfg.style}
 function ping(x=innerWidth*.5,y=innerHeight*.35){
  if(!cfg.speed||!cfg.reactive||isReduced()||document.hidden)return
  ripples.push({x,y,r:16,a:.90})
  if(ripples.length>4)ripples.shift()
  wake()
 }
 function sample(targetCtx,rect,tw,th){
  if(!canvas||!canvas.width||!canvas.height)return false
  const sx=Math.max(0,rect.left*dpr),sy=Math.max(0,rect.top*dpr)
  const sw=Math.max(1,Math.min(canvas.width-sx,rect.width*dpr)),sh=Math.max(1,Math.min(canvas.height-sy,rect.height*dpr))
  if(sw<1||sh<1)return false
  targetCtx.drawImage(canvas,sx,sy,sw,sh,0,0,tw,th)
  return true
 }
 function sampleRect(targetCtx,left,top,rw,rh,dx,dy,dw,dh){
  if(!canvas||!canvas.width||!canvas.height)return false
  const sx=Math.max(0,left*dpr),sy=Math.max(0,top*dpr)
  const sw=Math.max(1,Math.min(canvas.width-sx,rw*dpr)),sh=Math.max(1,Math.min(canvas.height-sy,rh*dpr))
  if(sw<1||sh<1)return false
  targetCtx.drawImage(canvas,sx,sy,sw,sh,dx,dy,dw,dh)
  return true
 }

 loadPrefs()
 document.documentElement.dataset.backdrop=cfg.asciiEnabled?effective().style:'none'
 document.documentElement.dataset.glass=cfg.glassClarity
 document.documentElement.dataset.physics=cfg.glassPhysics
 window.addEventListener('pointermove',e=>{
  if(!w||!h||!cfg.speed||!cfg.reactive||isReduced()||document.hidden||e.pointerType==='touch'&&e.buttons)return
  pointer.tx=e.clientX/w;pointer.ty=e.clientY/h;pointer.active=true;pointer.energy=1
  wake()
 },{passive:true})
 window.addEventListener('pointerdown',e=>{
  if(!cfg.reactive||e.target.closest('button,input,textarea,select,aside.studio-drawer'))return
  ping(e.clientX,e.clientY)
 },{passive:true})
 window.addEventListener('pointerleave',()=>{pointer.active=false},{passive:true})
 window.addEventListener('scroll',()=>{
  const max=Math.max(1,document.documentElement.scrollHeight-innerHeight)
  scrollFrac=Math.max(0,Math.min(1,scrollY/max))
  scrollHoldUntil=performance.now()+180
 },{passive:true})
 window.addEventListener('resize',resize,{passive:true})
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden){rest();return}
  if(sceneDue){sceneDue=false;draw(performance.now());notifyGlass(false)}
  wake()
 })
 resize()
 wake()
 return {
  STYLES,SUBJECTS,SUBJECT_GROUPS,THEMES,DARK_THEMES,paintSubjectProof,paintThemeProof,ART_PRESETS,SOLID_SWATCHES,GRADIENT_PRESETS,CONCRETE_STYLES,hexLuma,resize,
  draw:()=>{bgDirty=true;draw(performance.now());wake()},
  setTone,setTask,reroll,effective,setStyle,getStyle,inkColor,paintProof,setConfig,getConfig,setImageFile,clearImage,resetStudio,ping,sample,sampleRect,wake,version:()=>sceneVer,
  get canvas(){return canvas}
 }
})()
