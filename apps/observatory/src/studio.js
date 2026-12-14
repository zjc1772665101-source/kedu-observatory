/* Live Non-Modal Glass Studio Drawer (v3):
 * - Floats beside (desktop) or half-height below (mobile) with zero dim backdrop so every slider,
 *   custom wallpaper upload, per-task random ASCII reroll, and physics change previews live on the page!
 * - Includes an interactive Cohesion & Pull twin-orb playground straight from bilalgursen/liquid-glass. */
const Studio=(()=>{
 const drawer=$('#studioDrawer')
 let openState=false,orbCleanup=null

 const isOpen=()=>openState
 function rangeRow(id,label,min,max,step,val,fmt){
  return '<div class="st-slider-row"><div class="st-slider-head"><span>'+esc(label)+'</span><output id="'+id+'Val">'+esc(fmt(val))+'</output></div>'+
   '<div class="glass-range" data-glass-range><input id="'+id+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'" value="'+val+'" aria-label="'+esc(label)+'"></div></div>'
 }
 function segMarkup(action,list,cur,label){
  return '<div class="studio-seg" data-lens-track role="group" aria-label="'+esc(label)+'">'+
   list.map(([k,txt])=>button(action,txt,'','st-seg-btn',String(k),(String(cur)===String(k)?'data-lens="pill" ':'')+'aria-pressed="'+(String(cur)===String(k))+'"')).join('')+'</div>'
 }
 // Miniatures are the actual drawing paths at one fixed instant, never images from a CDN.
 const inks=[['#487961','#9be2c7','松石'],['#9f632e','#f4c27b','麦芽'],['#ad5844','#f09d87','赤陶'],['#596436','#c5d996','新芽'],['#393a34','#f3ecd8','纸墨']]
 function inkMarkup(c){
  const hex=Ambient.inkColor()
  return '<div class="st-sec-head st-ink-head"><h4>字符颜色</h4>'+
   '<button type="button" data-mark-ink="auto" aria-pressed="'+(c.asciiColor==='auto')+'">跟随主题</button></div>'+
   '<div class="st-solid-row st-ink-controls"><label class="st-color-pick"><span>取色</span><input id="stInkColor" type="color" value="'+hex+'" aria-label="自定义 ASCII 颜色"></label>'+
    '<input id="stInkHex" type="text" class="st-hex-input" value="'+hex+'" autocomplete="off" spellcheck="false" autocapitalize="off" aria-label="ASCII 十六进制色值" aria-describedby="stInkError" aria-invalid="false"></div>'+
   '<p role="status" id="stInkError" hidden></p>'+
   '<div class="st-inks" role="group" aria-label="字符配色">'+inks.map(([day,night,name])=>{
    const swatch=Ambient.DARK_THEMES.includes(state.theme)?night:day
    return '<button type="button" data-mark-ink="'+swatch+'" aria-pressed="'+(c.asciiColor===swatch)+'" aria-label="'+name+' '+swatch+'" title="'+name+' '+swatch+'"><i aria-hidden="true" style="background:'+swatch+'"></i></button>'
   }).join('')+'</div>'
 }
 // The glass engine owns direct child canvases of a lens. Keep proof
 // canvases in their own grid row, including when WebGL is disabled.
 function specimen(sample,label){
  return (sample?'<span class="st-sample" aria-hidden="true">'+sample+'</span>':'')+
   '<span class="st-caption">'+esc(label)+'</span>'
 }
 function artMarkup(c){
  return '<div class="st-art-grid" role="group" aria-label="字符风格">'+Ambient.STYLES.map(([k,n])=>{
   const label=k==='auto'?'随任务随机 · 轻量':n.split(' · ').at(-1)
   const sample=k==='auto'?'':'<canvas data-art-proof="'+k+'" width="186" height="72" aria-hidden="true"></canvas>'
   return button('studioStyle',specimen(sample,label),'','st-art',k,'aria-pressed="'+(c.style===k)+'" title="'+esc(n)+'"')
  }).join('')+'</div>'
 }
 function toneMarkup(c){
  const swatches=Ambient.THEMES.map(([key,name])=>{
   const sample='<canvas data-theme-proof="'+key+'" width="150" height="62" aria-hidden="true"></canvas>'
   return button('studioTheme',specimen(sample,name),'','st-art st-tone',key,
    'data-lens="tile" aria-pressed="'+(state.theme===key)+'"')
  })
  return '<div class="st-art-grid" role="group" aria-label="光境色系">'+swatches.join('')+'</div>'+
   '<button type="button" class="st-starlight" data-starlight '+(state.theme==='starry'&&c.bgMode!=='mineral'?'':'hidden')+'>保留自定壁纸，改为显示星空背景</button>'
 }
 function studyMarkup(c){
  const groups=Ambient.SUBJECT_GROUPS
  const active=Math.max(0,groups.findIndex(([,items])=>items.some(([k])=>k===c.subject)))
  const tabs=groups.map(([name],i)=>'<button type="button" data-study-family="'+i+'" aria-label="'+esc(name)+'" aria-controls="stStudies'+i+'" aria-pressed="'+(i===active)+'">'+['星野','生灵','流线'][i]+'</button>')
  const grids=groups.map(([name,items],i)=>{
   const options=items.map(([key,label])=>{
    const sample='<canvas data-subject-proof="'+key+'" width="140" height="112" aria-hidden="true"></canvas>'
    return button('studioSubject',specimen(sample,label),'','st-art st-study',key,'aria-pressed="'+(c.subject===key)+'"')
   })
   return '<div id="stStudies'+i+'" class="st-art-grid st-studies" role="group" aria-label="'+esc(name)+'" '+(active===i?'':'hidden')+'>'+options.join('')+'</div>'
  })
  return '<div class="st-art-grid" role="group" aria-label="形态来源">'+
   Ambient.SUBJECTS.slice(0,3).map(([key,label])=>button('studioSubject',esc(label),'','st-chip st-origin',key,'aria-pressed="'+(c.subject===key)+'"')).join('')+'</div>'+
   '<div class="st-families" role="group" aria-label="浏览画面主题">'+tabs.join('')+'</div>'+grids.join('')
 }
 function paintStudies(){
  const active=drawer.querySelector('.st-studies:not([hidden])')
  if(!active||active.dataset.proofTheme===state.theme)return
  active.querySelectorAll('[data-subject-proof]').forEach(tile=>Ambient.paintSubjectProof(tile,tile.dataset.subjectProof))
  active.dataset.proofTheme=state.theme
 }
 function showFamily(target){
  drawer.querySelectorAll('[data-study-family]').forEach(b=>b.setAttribute('aria-pressed',String(target===b)))
  drawer.querySelectorAll('.st-studies').forEach(g=>{g.hidden=g.id!==target.getAttribute('aria-controls')})
  paintStudies()
 }

 function syncInk(c){
  const field=$('#stInkHex'),picker=$('#stInkColor')
  if(!field||!picker)return
  const color=Ambient.inkColor()
  if(field!==document.activeElement&&field.getAttribute('aria-invalid')!=='true')field.value=color
  if(picker.value!==color)picker.value=color
  const auto=drawer.querySelector('[data-mark-ink=auto]')
  auto?.setAttribute('aria-pressed',String(c.asciiColor==='auto'))
  const row=drawer.querySelector('.st-inks')
  if(!row)return
  const note=$('#stStarPhysics')
  if(note)note.hidden=c.glassPhysics!=='starry'
  const starlight=drawer.querySelector('[data-starlight]')
  if(starlight)starlight.hidden=state.theme!=='starry'||c.bgMode==='mineral'
  if(!row.dataset.theme)drawer.querySelectorAll('[data-theme-proof]').forEach(tile=>Ambient.paintThemeProof(tile,tile.dataset.themeProof))
  if(row.dataset.theme!==state.theme){
   paintStudies()
   row.dataset.theme=state.theme
   row.querySelectorAll('button').forEach((b,i)=>{
    const [day,night,name]=inks[i],hex=Ambient.DARK_THEMES.includes(state.theme)?night:day
    b.dataset.markInk=hex
    b.title=name+' '+hex
    b.setAttribute('aria-label',b.title)
    b.querySelector('i').style.background=hex
   })
   drawer.querySelectorAll('[data-art-proof]').forEach(tile=>Ambient.paintProof(tile,tile.dataset.artProof))
  }
  row.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(c.asciiColor===b.dataset.markInk)))
 }
 function applyInk(value,fromField=false){
  const field=$('#stInkHex'),error=$('#stInkError')
  if(!field||!error)return
  const raw=value.trim()
  const valid=/^#?[0-9a-f]{6}$/i.test(raw)||(!fromField&&raw==='auto')
  field.setAttribute('aria-invalid',String(!valid))
  error.hidden=valid
  error.textContent=valid?'':'请输入 6 位十六进制色值，例如 #79A68C。'
  if(!valid)return
  const asciiColor=raw==='auto'?'auto':'#'+raw.replace(/^#/,'').toLowerCase()
  Ambient.setConfig({asciiColor})
  if(!fromField)field.value=Ambient.inkColor()
  syncInk(Ambient.getConfig())
 }
 drawer?.addEventListener('click',e=>{
  const b=e.target.closest('button[data-mark-ink]')
  if(b){applyInk(b.dataset.markInk);return}
  const family=e.target.closest('[data-study-family]')
  if(family)showFamily(family)
  if(e.target.closest('[data-starlight]'))drawer.querySelector('[data-action=studioBgMode][data-value=mineral]')?.click()
 })

 function buildMarkup(){
  const c=Ambient.getConfig()
  const clarities=[['crystal','晶透'],['balanced','均衡'],['frosted','柔霜']]
  const physics=[['calm','柔和'],['authentic','原版 Q 弹'],['jelly','强融合'],['starry','星空']]
  const bgModes=[['mineral','柔彩'],['solid','纯色'],['gradient','渐变'],['art','艺术'],['image','图片']]
  const densities=[['sparse','疏朗'],['medium','适中'],['fine','精细']]
  const speeds=[['0','静止'],['0.5','缓'],['1','常规'],['2','疾']]

  const playground='<section class="st-sec st-toy-sec"><div class="st-sec-head"><h3>液态玻璃变形 · 融合体验</h3><span class="st-hint">拖动左珠靠近右珠</span></div>'+
   '<div class="cohesion-stage" id="cohesionStage"><span class="stage-stripes" aria-hidden="true"></span>'+
   '<button type="button" class="studio-orb loose" id="looseOrb" data-lens="orb" data-no-pull="1" aria-label="拖动此液态玻璃珠靠近右侧玻璃珠体验融合">拖我靠近</button>'+
   '<button type="button" class="studio-orb anchor" data-lens="orb" data-tint="active" aria-label="按住可弹性拉扯的液态玻璃珠">按住拉扯</button></div></section>'

  const appearance='<section class="st-sec"><h3>光境色系与玻璃物理</h3>'+
   toneMarkup(c)+
   '<div class="st-label">玻璃通透度</div>'+segMarkup('studioClarity',clarities,c.glassClarity,'液态玻璃通透度')+
   '<div class="st-label">形变弹性与融合度</div>'+segMarkup('studioPhysics',physics,c.glassPhysics,'液态玻璃物理弹性')+
   '<p class="st-physics-note" id="stStarPhysics" '+(c.glassPhysics==='starry'?'':'hidden')+'>短牵引、定向回弹。轻按浮出银光与星点，正文保持稳定。</p></section>'

  const bgPanel='<section class="st-sec"><h3>自定义背景（本地离线 · 实时折射）</h3>'+
   segMarkup('studioBgMode',bgModes,c.bgMode,'背景模式')+
   '<div class="st-bg-pane" data-bg-pane="mineral" '+(c.bgMode==='mineral'?'':'hidden')+'>'+
    rangeRow('stBgTint','背景光感',0.3,1.6,0.05,c.bgTint,v=>Math.round(v*100)+'%')+
   '</div>'+
   '<div class="st-bg-pane" data-bg-pane="solid" '+(c.bgMode==='solid'?'':'hidden')+'>'+
    '<div class="st-solid-row"><label class="st-color-pick"><span>自选颜色</span><input id="stSolidColor" type="color" value="'+esc(c.bgSolid)+'" aria-label="自定义背景颜色"></label>'+
    '<input id="stSolidHex" type="text" class="st-hex-input" maxlength="7" spellcheck="false" value="'+esc(c.bgSolid)+'" aria-label="背景十六进制色值"></div>'+
    '<div class="st-swatches">'+Ambient.SOLID_SWATCHES.map(([hex,name])=>button('studioSolidSwatch','<i style="background:'+esc(hex)+'"></i><span>'+esc(name)+'</span>','','st-swatch',hex,'aria-pressed="'+(c.bgSolid.toLowerCase()===hex.toLowerCase())+'" title="'+esc(name+' '+hex)+'"')).join('')+'</div>'+
    '<div class="st-switch-row"><span>叠加微光折射层次</span>'+
     button('studioSolidGlow','<span class="switch-bead" aria-hidden="true"></span>','','motion-toggle glass-sw','','data-glass-switch role="switch" aria-checked="'+c.bgSolidGlow+'" aria-label="纯色背景叠加柔和微光"')+'</div>'+
   '</div>'+
   '<div class="st-bg-pane" data-bg-pane="art" '+(c.bgMode==='art'?'':'hidden')+'>'+
    '<div class="st-grid-2">'+Ambient.ART_PRESETS.map(([k,n])=>button('studioBgPreset',n,'','st-chip art-'+k,k,'data-lens="tile" aria-pressed="'+(c.bgPreset===k)+'"')).join('')+'</div>'+
   '</div>'+
   '<div class="st-bg-pane" data-bg-pane="gradient" '+(c.bgMode==='gradient'?'':'hidden')+'>'+
    '<div class="st-colors"><label class="st-color-pick"><span>起色</span><input id="stColorA" type="color" value="'+esc(c.bgColorA)+'" aria-label="渐变起色"></label>'+
    '<label class="st-color-pick"><span>止色</span><input id="stColorB" type="color" value="'+esc(c.bgColorB)+'" aria-label="渐变止色"></label></div>'+
    '<div class="st-grid-2">'+Ambient.GRADIENT_PRESETS.map(([a,b,ang,name],idx)=>button('studioGradPreset','<i class="grad-dot" style="background:linear-gradient('+ang+'deg,'+a+','+b+')"></i>'+esc(name),'','st-chip',String(idx),'data-lens="tile"')).join('')+'</div>'+
    rangeRow('stBgAngle','渐变角度',0,360,2,c.bgAngle,v=>Math.round(v)+'°')+
   '</div>'+
   '<div class="st-bg-pane" data-bg-pane="image" '+(c.bgMode==='image'?'':'hidden')+'>'+
    '<div class="st-dropzone" id="bgDropzone">'+
     '<div class="st-drop-info">'+(c.hasCustomImage?'<strong>'+esc(c.customImgName||'已载入自定义壁纸')+'</strong><small>纯本机存储，零外链上传</small>':'<strong>拖入或选择本机图片作为壁纸</strong><small>支持 PNG / JPG / WebP / GIF，实时喂给全站玻璃折射</small>')+'</div>'+
     '<div class="st-drop-actions">'+button('studioPickImg','选择本机图片','Upload','st-action-btn','','data-lens="btn"')+
     (c.hasCustomImage?button('studioClearImg','清除','X','st-action-btn','','data-lens="btn"'):'')+'</div></div>'+
    '<div class="st-fit-row"><span>铺排方式</span>'+segMarkup('studioBgFit',[['cover','铺满裁切'],['contain','完整留白']],c.bgFit,'壁纸铺排方式')+'</div>'+
   '</div>'+
   '<div class="st-bg-common" id="stBgCommon" '+(c.bgMode==='mineral'||c.bgMode==='solid'?'hidden':'')+'>'+
    rangeRow('stBgBlur','壁纸柔焦',0,24,1,c.bgBlur,v=>Math.round(v)+' px')+
    rangeRow('stBgDim','护读柔光幕',0,70,1,c.bgDim,v=>Math.round(v)+'%')+
   '</div></section>'

  const asciiPanel='<section class="st-sec"><div class="st-sec-head"><h3>ASCII 艺术工坊</h3><span class="st-live-tag" id="stAsciiLive">'+esc(asciiBadgeText())+'</span></div>'+
   '<div class="st-switch-row"><span>显示字符画</span>'+
    button('studioAsciiToggle','<span class="switch-bead" aria-hidden="true"></span>','','motion-toggle glass-sw','','data-glass-switch role="switch" aria-checked="'+c.asciiEnabled+'" aria-label="启用 ASCII 画境"')+'</div>'+
   '<div class="st-switch-row"><span>光标牵引与点击涟漪</span>'+
    button('studioReactiveToggle','<span class="switch-bead" aria-hidden="true"></span>','','motion-toggle glass-sw','','data-glass-switch role="switch" aria-checked="'+c.reactive+'" aria-label="光标与涟漪互动"')+'</div>'+
   '<div class="st-reroll-bar">'+
    button('rerollAscii','换一组','Repeat2','st-action-btn','','data-lens="btn"')+
    button('studioPhotoAscii','用壁纸生成','Sparkles','st-action-btn','','data-lens="btn"')+
   '</div>'+
   '<div class="st-label">字符风格</div>'+artMarkup(c)+
   inkMarkup(c)+
   rangeRow('stAsciiScale','字符大小',0.95,1.8,0.05,c.asciiScale,v=>Math.round(v*100)+'%')+
   '<div class="st-label">画面主题</div>'+
   studyMarkup(c)+
   rangeRow('stIntensity','字符浓度',0.25,1.8,0.05,c.intensity,v=>Math.round(v*100)+'%')+
   '<div class="st-label">字符密度</div>'+segMarkup('studioDensity',densities,c.density,'ASCII 字符密度')+
   '<div class="st-label">演化速度</div>'+segMarkup('studioSpeed',speeds,String(c.speed),'ASCII 动态速度')+
   '</section>'

  return '<div class="studio-head"><div><h2>光境 · 壁纸 · ASCII 工坊</h2><small>实时透视预览，无需关闭</small></div>'+ib('studioClose','收起工坊','X')+'</div>'+
   '<div class="studio-body">'+playground+appearance+bgPanel+asciiPanel+
   '<div class="studio-foot">'+button('studioReset','还原全部默认外观','RotateCcw','plain')+'</div></div>'
 }

 /* Spring-trailed loose orb inside playground (ported from cohesion-lab.tsx Loose component) */
 function bindLooseOrb(){
  orbCleanup?.();orbCleanup=null
  const host=$('#looseOrb'),stage=$('#cohesionStage')
  if(!host||!stage)return
  const at={x:0,y:0,vx:0,vy:0},goal={x:0,y:0}
  let grab=null,raf=0,last=0
  const clampGoal=(gx,gy)=>{
   const limX=Math.max(40,stage.clientWidth*.44),limY=Math.max(18,stage.clientHeight*.26)
   return [GL.clamp(gx,-limX,limX),GL.clamp(gy,-limY,limY)]
  }
  const tick=nowMs=>{
   raf=0
   if(!host.isConnected)return
   const dt=last?Math.min((nowMs-last)/1000,1/30):1/60;last=nowMs
   const omega=17
   for(const [ax,vx] of [['x','vx'],['y','vy']]){
    const a=-omega*omega*(at[ax]-goal[ax])-2*omega*.85*at[vx]
    at[vx]+=a*dt;at[ax]+=at[vx]*dt
   }
   host.style.translate=`${at.x.toFixed(2)}px ${at.y.toFixed(2)}px`
   Glass.mark(host)
   const anchor=stage.querySelector('.anchor');if(anchor)Glass.mark(anchor)
   const moving=Math.abs(at.x-goal.x)>.08||Math.abs(at.y-goal.y)>.08||Math.hypot(at.vx,at.vy)>.6
   if(moving||grab)raf=requestAnimationFrame(tick);else last=0
  }
  const wake=()=>{if(!raf)raf=requestAnimationFrame(tick)}
  const down=e=>{
   if(e.button!==0)return
   try{host.setPointerCapture(e.pointerId)}catch{}
   grab={id:e.pointerId,dx:e.clientX-goal.x,dy:e.clientY-goal.y}
   wake()
  }
  const move=e=>{
   if(!grab||e.pointerId!==grab.id)return
   const [nx,ny]=clampGoal(e.clientX-grab.dx,e.clientY-grab.dy)
   goal.x=nx;goal.y=ny;wake()
  }
  const up=e=>{
   if(!grab||e.pointerId!==grab.id)return
   grab=null;goal.x=0;goal.y=0;wake()
  }
  host.addEventListener('pointerdown',down);host.addEventListener('pointermove',move)
  host.addEventListener('pointerup',up);host.addEventListener('pointercancel',up)
  // Also allow drag-and-drop wallpaper directly onto dropzone
  const dz=$('#bgDropzone')
  const onOver=e=>{e.preventDefault();dz?.classList.add('over')}
  const onLeave=()=>dz?.classList.remove('over')
  const onDrop=e=>{
   e.preventDefault();dz?.classList.remove('over')
   const f=e.dataTransfer?.files?.[0]
   if(f)handleImageFile(f)
  }
  dz?.addEventListener('dragover',onOver);dz?.addEventListener('dragleave',onLeave);dz?.addEventListener('drop',onDrop)
  orbCleanup=()=>{
   if(raf)cancelAnimationFrame(raf)
   host.removeEventListener('pointerdown',down);host.removeEventListener('pointermove',move)
   host.removeEventListener('pointerup',up);host.removeEventListener('pointercancel',up)
   dz?.removeEventListener('dragover',onOver);dz?.removeEventListener('dragleave',onLeave);dz?.removeEventListener('drop',onDrop)
  }
 }

 function syncLiveReadout(){
  if(!openState||!drawer)return
  const tag=$('#stAsciiLive');if(tag)tag.textContent=asciiBadgeText()
  const topLbl=$('.desk-art-cycle i');if(topLbl)topLbl.textContent=asciiBadgeText()
  const c=Ambient.getConfig()
  syncInk(c)
  drawer.querySelectorAll('[data-action=studioTheme]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.value===state.theme)))
  drawer.querySelectorAll('[data-action=studioClarity]').forEach(b=>{const on=b.dataset.value===c.glassClarity;b.setAttribute('aria-pressed',String(on));if(on)b.dataset.lens='pill';else b.removeAttribute('data-lens')})
  drawer.querySelectorAll('[data-action=studioPhysics]').forEach(b=>{const on=b.dataset.value===c.glassPhysics;b.setAttribute('aria-pressed',String(on));if(on)b.dataset.lens='pill';else b.removeAttribute('data-lens')})
  drawer.querySelectorAll('[data-action=studioBgMode]').forEach(b=>{const on=b.dataset.value===c.bgMode;b.setAttribute('aria-pressed',String(on));if(on)b.dataset.lens='pill';else b.removeAttribute('data-lens')})
  drawer.querySelectorAll('[data-action=studioBgPreset]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.value===c.bgPreset)))
  drawer.querySelectorAll('[data-action=studioBgFit]').forEach(b=>{const on=b.dataset.value===c.bgFit;b.setAttribute('aria-pressed',String(on));if(on)b.dataset.lens='pill';else b.removeAttribute('data-lens')})
  drawer.querySelectorAll('[data-action=studioStyle]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.value===c.style)))
  drawer.querySelectorAll('[data-action=studioSubject]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.value===c.subject)))
  drawer.querySelectorAll('[data-action=studioDensity]').forEach(b=>{const on=b.dataset.value===c.density;b.setAttribute('aria-pressed',String(on));if(on)b.dataset.lens='pill';else b.removeAttribute('data-lens')})
  drawer.querySelectorAll('[data-action=studioSpeed]').forEach(b=>{const on=b.dataset.value===String(c.speed);b.setAttribute('aria-pressed',String(on));if(on)b.dataset.lens='pill';else b.removeAttribute('data-lens')})
  drawer.querySelector('[data-action=studioAsciiToggle]')?.setAttribute('aria-checked',String(c.asciiEnabled))
  drawer.querySelector('[data-action=studioReactiveToggle]')?.setAttribute('aria-checked',String(c.reactive))
  drawer.querySelector('[data-action=studioSolidGlow]')?.setAttribute('aria-checked',String(c.bgSolidGlow))
  drawer.querySelectorAll('[data-action=studioSolidSwatch]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.value.toLowerCase()===c.bgSolid.toLowerCase())))
  const sc=$('#stSolidColor'),sh=$('#stSolidHex');if(sc&&sc.value.toLowerCase()!==c.bgSolid.toLowerCase())sc.value=c.bgSolid;if(sh&&document.activeElement!==sh)sh.value=c.bgSolid
  const ca=$('#stColorA'),cb=$('#stColorB');if(ca&&ca.value.toLowerCase()!==c.bgColorA.toLowerCase())ca.value=c.bgColorA;if(cb&&cb.value.toLowerCase()!==c.bgColorB.toLowerCase())cb.value=c.bgColorB
  drawer.querySelectorAll('[data-bg-pane]').forEach(p=>{p.hidden=p.dataset.bgPane!==c.bgMode})
  const common=$('#stBgCommon');if(common)common.hidden=c.bgMode==='mineral'||c.bgMode==='solid'
  Glass.sync()
 }

 function open(){
  if(!drawer)return
  if(popup.open)dismiss(false)
  openState=true
  drawer.hidden=false
  drawer.innerHTML=buildMarkup()
  syncInk(Ambient.getConfig())
  document.body.classList.add('studio-open')
  bindLooseOrb()
  Motion.animate(drawer,[{opacity:.4,transform:expanded.matches?'translateX(26px)':'translateY(26px)'},{opacity:1,transform:'none'}],230)
  paintGlass()
  drawer.querySelector('[data-action=studioClose]')?.focus({preventScroll:true})
 }
 function close(){
  if(!drawer||!openState)return
  openState=false
  orbCleanup?.();orbCleanup=null
  Glass.stopAll()
  drawer.hidden=true
  drawer.innerHTML=''
  document.body.classList.remove('studio-open')
  paintGlass()
 }
 function toggle(){if(openState)close();else open()}

 async function handleImageFile(file){
  if(!file)return
  const res=await Ambient.setImageFile(file)
  if(!res.ok){toast(res.reason||'壁纸加载失败',true);return}
  toast(`已设为壁纸「${res.name}」`+(res.persisted?'（已离线持久化）':'（本会话生效，体积较大未写入本地缓存）'))
  if(openState){
   const scrollYBefore=drawer.querySelector('.studio-body')?.scrollTop||0
   drawer.innerHTML=buildMarkup()
   syncInk(Ambient.getConfig())
   const body=drawer.querySelector('.studio-body');if(body)body.scrollTop=scrollYBefore
   bindLooseOrb();paintGlass()
  }
  const topLbl=$('.desk-art-cycle i');if(topLbl)topLbl.textContent=asciiBadgeText()
 }

 /* Live non-destructive slider & colour picker bindings */
 document.addEventListener('input',e=>{
  const id=e.target.id
  if(!id||!id.startsWith('st'))return
  const v=e.target.value
  if(id==='stBgTint'){const n=Number(v);const o=$('#stBgTintVal');if(o)o.textContent=Math.round(n*100)+'%';Ambient.setConfig({bgTint:n})}
  else if(id==='stBgAngle'){const n=Number(v);const o=$('#stBgAngleVal');if(o)o.textContent=Math.round(n)+'°';Ambient.setConfig({bgAngle:n})}
  else if(id==='stBgBlur'){const n=Number(v);const o=$('#stBgBlurVal');if(o)o.textContent=Math.round(n)+' px';Ambient.setConfig({bgBlur:n})}
  else if(id==='stBgDim'){const n=Number(v);const o=$('#stBgDimVal');if(o)o.textContent=Math.round(n)+'%';Ambient.setConfig({bgDim:n})}
  else if(id==='stIntensity'){const n=Number(v);const o=$('#stIntensityVal');if(o)o.textContent=Math.round(n*100)+'%';Ambient.setConfig({intensity:n})}
  else if(id==='stAsciiScale'){
   Ambient.setConfig({asciiScale:Number(v)})
   const o=$('#stAsciiScaleVal');if(o)o.textContent=Math.round(Ambient.getConfig().asciiScale*100)+'%'
  }
  else if(id==='stInkColor'||id==='stInkHex'){applyInk(v,id==='stInkHex')}
  else if(id==='stSolidColor'){
   const hex=v.toLowerCase();const sh=$('#stSolidHex');if(sh)sh.value=hex
   const darkWant=Ambient.hexLuma(hex)<.42
   if(darkWant&&!Ambient.DARK_THEMES.includes(state.theme))theme('night');else if(!darkWant&&Ambient.DARK_THEMES.includes(state.theme))theme('paper')
   Ambient.setConfig({bgMode:'solid',bgSolid:hex});syncLiveReadout()
  }
  else if(id==='stSolidHex'){
   const raw=v.trim()
   if(/^#[0-9a-f]{6}$/i.test(raw)){
    const darkWant=Ambient.hexLuma(raw)<.42
    if(darkWant&&!Ambient.DARK_THEMES.includes(state.theme))theme('night');else if(!darkWant&&Ambient.DARK_THEMES.includes(state.theme))theme('paper')
    Ambient.setConfig({bgMode:'solid',bgSolid:raw.toLowerCase()});syncLiveReadout()
   }
  }
  else if(id==='stColorA'){Ambient.setConfig({bgMode:'gradient',bgColorA:v})}
  else if(id==='stColorB'){Ambient.setConfig({bgMode:'gradient',bgColorB:v})}
 })
 document.addEventListener('change',e=>{
  if(e.target.id==='stInkHex'&&e.target.getAttribute('aria-invalid')==='false')e.target.value=Ambient.inkColor()
  if(e.target.id==='bgFile'){handleImageFile(e.target.files?.[0]);e.target.value=''}
 })
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&openState&&!popup.open){e.preventDefault();close()}
 })

 return {open,close,toggle,isOpen,syncLiveReadout,handleImageFile}
})()
