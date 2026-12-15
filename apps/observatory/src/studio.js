/* Live Non-Modal Glass Studio Drawer (v3):
 * - Floats beside (desktop) or half-height below (mobile) with zero dim backdrop so every slider,
 *   custom wallpaper upload, per-task random ASCII reroll, and physics change previews live on the page!
 * - Includes an interactive Cohesion & Pull twin-orb playground straight from bilalgursen/liquid-glass. */
const Studio=(()=>{
 const drawer=$('#studioDrawer'),wall=$('#wallPreview')
 let openState=false,orbCleanup=null,opener=null,currentPane='tone',examining=false
 const pages=[['tone','光境'],['glass','玻璃'],['wall','壁纸'],['ink','字符']]
 const positions=new Map()
 const painted=new WeakMap()
 function paintProofs(){
  const draw=(q,k,key,paint)=>{
   drawer.querySelectorAll(q).forEach(tile=>{
    if(painted.get(tile)===key)return
    paint(tile,tile.dataset[k]);painted.set(tile,key)
   })
  }
  if(currentPane==='tone')draw('[data-theme-proof]','themeProof','fixed',Ambient.paintThemeProof)
  if(currentPane==='wall'){
   paintBackdrop()
   if(Ambient.paintArtProof)draw('[data-art-wall-proof]','artWallProof',Ambient.DARK_THEMES.includes(state.theme)?'dark':'light',Ambient.paintArtProof)
  }
  if(currentPane!=='ink')return
  if(drawer.querySelector('[data-st-drop="subject"]')?.open)paintStudies()
  if(drawer.querySelector('[data-st-drop="style"]')?.open)draw('[data-art-proof]','artProof',state.theme,Ambient.paintProof)
 }
 // Same live background, before the task and its private text are composited.
 function paintBackdrop(){
  const tile=drawer.querySelector('.st-backdrop')
  if(!tile||Ambient.getConfig().bgMode!=='mineral')return
  const ambient=$('#ambient'),g=tile.getContext('2d')
  if(!g||!ambient?.width||!ambient.height)return
  const scale=Math.max(tile.width/ambient.width,tile.height/ambient.height)
  const w=ambient.width*scale,h=ambient.height*scale
  g.drawImage(ambient,(tile.width-w)*.65,(tile.height-h)*.26,w,h)
 }
 function showPane(key,focus=false){
  if(!pages.some(([v])=>v===key)||key===currentPane)return
  Glass.settleTune?.()
  const scroller=drawer.querySelector('.studio-body')
  const step=pages.findIndex(([v])=>v===key)-pages.findIndex(([v])=>v===currentPane)
  positions.set(currentPane,scroller?.scrollTop||0)
  currentPane=key
  let page
  drawer.querySelectorAll('[data-st-page]').forEach(p=>{
   p.hidden=p.dataset.stPage!==key
   if(!p.hidden)page=p
  })
  drawer.querySelectorAll('[data-st-pane]').forEach(tab=>{
   const on=tab.dataset.stPane===key
   tab.tabIndex=on?0:-1
   tab.setAttribute('aria-selected',String(on))
   if(on){tab.setAttribute('data-lens','pill');if(focus)tab.focus({preventScroll:true})}
   else tab.removeAttribute('data-lens')
  })
  paintProofs()
  if(scroller)scroller.scrollTop=positions.get(key)||0
  Motion.animate(page,[{opacity:.32,translate:(Math.sign(step)*9)+'px 0'},{opacity:1,translate:'0 0'}],188)
  paintGlass()
 }
 // A separate top layer preserves the control values, scroll and pointer
 // target while the entire screen is used as the paper proof.
 function preview(next,full=next){
  examining=!!next
  document.body.classList.toggle('st-examine',examining)
  const b=drawer.querySelector('[data-st-peek]')
  if(!b)return
  if(wall?.open&&(!full||!next)){
   wall.close();Glass.showWall?.(false)
   if(openState)b.focus({preventScroll:true})
  }else if(wall&&!wall.open&&next&&full){
   wall.showModal();Glass.showWall?.(true)
  }
  b.setAttribute('aria-pressed',String(examining))
  const label=b.querySelector('span')
  if(label)label.textContent=examining?'显示界面':'只看背景'
  paintGlass()
 }
 wall?.addEventListener('keydown',e=>e.stopPropagation())
 wall?.addEventListener('click',e=>preview(!!e.target.closest('[data-wall-adjust]'),false))
 wall?.addEventListener('cancel',e=>{e.preventDefault();preview(false)})
 drawer?.addEventListener('keydown',e=>{
  if(e.isComposing||e.metaKey||e.altKey||e.ctrlKey)return
  const tab=e.target.closest('[data-st-pane]')
  if(tab&&['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
   const i=pages.findIndex(([key])=>key===tab.dataset.stPane)
   const n=e.key==='Home'?0:e.key==='End'?pages.length-1:(i+(e.key==='ArrowLeft'?-1:1)+pages.length)%pages.length
   e.preventDefault();e.stopPropagation()
   showPane(pages[n][0],true)
  }else if(['ArrowLeft','ArrowRight','Home','End','1','2','3','4','/','?'].includes(e.key))e.stopPropagation()
 })
 drawer?.addEventListener('toggle',e=>{
  const drop=e.target
  if(!openState||!drop.matches?.('[data-st-drop]'))return
  if(drop.open){
   paintProofs()
   const body=drawer.querySelector('.studio-body')
   if(body){
    const top=drop.getBoundingClientRect().top-body.getBoundingClientRect().top
    if(top>body.clientHeight*.38)body.scrollTop+=top-9
   }
  }
  paintGlass()
 },true)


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
   const label=k==='auto'?'跟随任务':n.split(' · ').at(-1)
   const sample=k==='auto'?'':'<canvas data-art-proof="'+k+'" width="186" height="72" aria-hidden="true"></canvas>'
   return button('studioStyle',specimen(sample,label),'','st-art',k,'aria-pressed="'+(c.style===k)+'" title="'+esc(n)+'"')
  }).join('')+'</div>'
 }
 function toneMarkup(c){
  const card=([key,name])=>{
   const sample='<canvas data-theme-proof="'+key+'" width="296" height="130" aria-hidden="true"></canvas>'
   return button('studioTheme',specimen(sample,name),'','st-art st-tone',key,
    'data-lens="tile" aria-pressed="'+(state.theme===key)+'"')
  }
  const day=Ambient.THEMES.filter(([k])=>!Ambient.DARK_THEMES.includes(k))
  const night=Ambient.THEMES.filter(([k])=>Ambient.DARK_THEMES.includes(k))
  return '<div class="st-group-title">浅色光境</div><div class="st-art-grid" role="group" aria-label="浅色光境">'+day.map(card).join('')+'</div>'+
   '<div class="st-group-title">深色光境</div><div class="st-art-grid" role="group" aria-label="深色光境">'+night.map(card).join('')+'</div>'+
   '<button type="button" class="st-starlight" data-starlight '+(state.theme==='starry'&&c.bgMode!=='mineral'?'':'hidden')+'>显示星空，保留壁纸</button>'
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
  paintProofs()
  // Upstream observes [data-theme] throughout body. A private cache
  // key must not invalidate every optical surface on first open.
  if(row.dataset.inkScheme!==state.theme){
   row.dataset.inkScheme=state.theme
   row.querySelectorAll('button').forEach((b,i)=>{
    const [day,night,name]=inks[i],hex=Ambient.DARK_THEMES.includes(state.theme)?night:day
    b.dataset.markInk=hex
    b.title=name+' '+hex
    b.setAttribute('aria-label',b.title)
    b.querySelector('i').style.background=hex
   })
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
  const tab=e.target.closest('[data-st-pane]')
  if(tab){showPane(tab.dataset.stPane,true);return}
  if(e.target.closest('[data-st-peek]')){preview(!examining);return}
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

  const playground='<section class="st-sec st-toy-sec"><div class="st-sec-head"><h3>折射试片</h3><span class="st-hint">拖动左珠靠近右珠</span></div>'+
   '<div class="cohesion-stage" id="cohesionStage"><span class="stage-stripes" aria-hidden="true"></span>'+
   '<button type="button" class="studio-orb loose" id="looseOrb" data-lens="orb" data-no-pull="1" aria-label="拖动此液态玻璃珠靠近右侧玻璃珠体验融合">拖我靠近</button>'+
   '<button type="button" class="studio-orb anchor" data-lens="orb" data-tint="active" aria-label="按住可弹性拉扯的液态玻璃珠">按住拉扯</button></div></section>'

  const glass='<section class="st-sec">'+
   '<div class="st-label">通透度</div>'+segMarkup('studioClarity',clarities,c.glassClarity,'液态玻璃通透度')+
   '<div class="st-label">回弹与融合</div>'+segMarkup('studioPhysics',physics,c.glassPhysics,'液态玻璃物理弹性')+
   '<p class="st-physics-note" id="stStarPhysics" '+(c.glassPhysics==='starry'?'':'hidden')+'>轻按试片，看银光与星点。</p></section>'

  const bgPanel='<section class="st-sec"><h3 class="sr">壁纸</h3>'+
   '<div class="st-switch-row"><span>自定义壁纸</span>'+
    button('studioWallToggle','<span class="switch-bead" aria-hidden="true"></span>','','motion-toggle glass-sw','','data-glass-switch role="switch" aria-checked="'+(c.bgMode!=='mineral')+'" aria-label="开启或关闭自定义壁纸"')+'</div>'+
   segMarkup('studioBgMode',bgModes,c.bgMode,'背景模式')+
   '<div class="st-bg-pane" data-bg-pane="mineral" '+(c.bgMode==='mineral'?'':'hidden')+'>'+
    '<canvas class="st-backdrop" width="672" height="280" aria-hidden="true"></canvas>'+
    rangeRow('stBgTint','背景光感',0.3,1.6,0.05,c.bgTint,v=>Math.round(v*100)+'%')+
   '</div>'+
   '<div class="st-bg-pane" data-bg-pane="solid" '+(c.bgMode==='solid'?'':'hidden')+'>'+
    '<div class="st-solid-row"><label class="st-color-pick"><span>自选颜色</span><input id="stSolidColor" type="color" value="'+esc(c.bgSolid)+'" aria-label="自定义背景颜色"></label>'+
    '<input id="stSolidHex" type="text" class="st-hex-input" maxlength="7" spellcheck="false" value="'+esc(c.bgSolid)+'" aria-label="背景十六进制色值" aria-describedby="stSolidError"></div><p id="stSolidError" role="status" hidden>请填写 6 位色值，如 #DAC796</p>'+
    '<div class="st-swatches st-swatches-grid">'+Ambient.SOLID_SWATCHES.map(([hex,name])=>{
     const isDark=Ambient.hexLuma(hex)<.42
     return button('studioSolidSwatch','<span class="sw-name">'+esc(name)+'</span>','','st-swatch-card'+(isDark?' is-dark':' is-light'),hex,'style="background:'+esc(hex)+'" aria-pressed="'+(c.bgSolid.toLowerCase()===hex.toLowerCase())+'" title="'+esc(name+' '+hex)+'"')
    }).join('')+'</div>'+
    '<div class="st-switch-row"><span>叠加微光</span>'+
     button('studioSolidGlow','<span class="switch-bead" aria-hidden="true"></span>','','motion-toggle glass-sw','','data-glass-switch role="switch" aria-checked="'+c.bgSolidGlow+'" aria-label="纯色背景叠加柔和微光"')+'</div>'+
   '</div>'+
   '<div class="st-bg-pane" data-bg-pane="art" '+(c.bgMode==='art'?'':'hidden')+'>'+
    '<div class="st-art-grid st-wall-gallery">'+Ambient.ART_PRESETS.map(([k,n])=>button('studioBgPreset',specimen('<canvas data-art-wall-proof="'+esc(k)+'" width="280" height="160" aria-hidden="true"></canvas>',n),'','st-art st-wall-card',k,'data-lens="tile" aria-pressed="'+(c.bgMode==='art'&&c.bgPreset===k)+'" title="点击应用，再次点击可关闭"')).join('')+'</div>'+
    '<div class="st-switch-row" id="stPixelMotionRow" '+(c.bgPreset==='pixel_cosmos'?'':'hidden')+'><span>星宇动效</span>'+
     button('studioBgMotion','<span class="switch-bead" aria-hidden="true"></span>','','motion-toggle glass-sw','','data-glass-switch role="switch" aria-checked="'+c.bgMotion+'" aria-label="开启或关闭像素星宇动画"')+'</div>'+
   '</div>'+
   '<div class="st-bg-pane" data-bg-pane="gradient" '+(c.bgMode==='gradient'?'':'hidden')+'>'+
    '<div class="st-colors st-grad-bar"><label class="st-color-pick"><span>起色</span><input id="stColorA" type="color" value="'+esc(c.bgColorA)+'" aria-label="渐变起色"></label>'+
    button('studioGradSwap','','Repeat2','st-grad-swap','','title="互换起止色" aria-label="互换起止色"')+
    '<label class="st-color-pick"><span>止色</span><input id="stColorB" type="color" value="'+esc(c.bgColorB)+'" aria-label="渐变止色"></label></div>'+
    '<div class="st-grid-2 st-grad-gallery">'+Ambient.GRADIENT_PRESETS.map(([a,b,ang,name],idx)=>{
     const isDark=(Ambient.hexLuma(a)+Ambient.hexLuma(b))*.5<.42
     const on=c.bgColorA.toLowerCase()===a.toLowerCase()&&c.bgColorB.toLowerCase()===b.toLowerCase()
     return button('studioGradPreset','<span class="grad-title">'+esc(name)+'</span>','','st-grad-card'+(isDark?' is-dark':' is-light'),String(idx),'style="background:linear-gradient('+ang+'deg,'+a+','+b+')" aria-pressed="'+on+'"')
    }).join('')+'</div>'+
    '<div class="st-angle-quick" role="group" aria-label="快捷方向">'+[[135,'↘ 135°'],[90,'→ 90°'],[180,'↓ 180°'],[45,'↗ 45°']].map(([deg,lbl])=>button('studioGradAngle',lbl,'','st-angle-btn',String(deg),'aria-pressed="'+(Math.round(c.bgAngle)===deg)+'"')).join('')+'</div>'+
    rangeRow('stBgAngle','渐变角度',0,360,2,c.bgAngle,v=>Math.round(v)+'°')+
   '</div>'+
   '<div class="st-bg-pane" data-bg-pane="image" '+(c.bgMode==='image'?'':'hidden')+'>'+
    '<div class="st-dropzone" id="bgDropzone">'+
     '<div class="st-drop-info">'+(c.hasCustomImage?'<strong>'+esc(c.customImgName||'已载入自定义壁纸')+'</strong><small>'+(c.sessionWall?'仅本次打开':'仅在本机保存')+'</small>':'<strong>拖入或选择本机图片作为壁纸</strong><small>PNG、JPG、WebP、GIF 或 AVIF</small>')+'</div>'+
     '<div class="st-drop-actions">'+button('studioPickImg','选择本机图片','Upload','st-action-btn','','data-lens="btn"')+
     (c.hasCustomImage?button('studioClearImg','清除','X','st-action-btn','','data-lens="btn"'):'')+'</div></div>'+
    '<div class="st-fit-row"><span>铺排方式</span>'+segMarkup('studioBgFit',[['cover','铺满裁切'],['contain','完整留白']],c.bgFit,'壁纸铺排方式')+'</div>'+
   '</div>'+
   '<div class="st-bg-common" id="stBgCommon" '+(c.bgMode==='mineral'||c.bgMode==='solid'?'hidden':'')+'>'+
    rangeRow('stBgBlur','柔焦',0,24,1,c.bgBlur,v=>Math.round(v)+' px')+
    rangeRow('stBgDim','柔光',0,70,1,c.bgDim,v=>Math.round(v)+'%')+
   '</div></section>'

  const details=(key,label,body)=>'<details class="st-drop" data-st-drop="'+key+'"><summary><b>'+label+'</b><span data-pref="'+key+'">'+esc(preference(key,c))+'</span>'+icon('ChevronDown',16)+'</summary><section class="st-sec">'+body+'</section></details>'
  const subject=details('subject','图案',studyMarkup(c)+
   '<div class="st-reroll-bar">'+button('studioPhotoAscii','从壁纸提取','Sparkles','st-action-btn','','data-lens="btn"')+'</div>')
  const style=details('style','笔触',artMarkup(c))
  const fine=details('fine','动态与浓淡',
   '<div class="st-switch-row"><span>光标牵引与点击涟漪</span>'+
    button('studioReactiveToggle','<span class="switch-bead" aria-hidden="true"></span>','','motion-toggle glass-sw','','data-glass-switch role="switch" aria-checked="'+c.reactive+'" aria-label="光标与涟漪互动"')+'</div>'+
   rangeRow('stIntensity','字符浓度',0.25,1.8,0.05,c.intensity,v=>Math.round(v*100)+'%')+
   '<div class="st-label">字符密度</div>'+segMarkup('studioDensity',densities,c.density,'ASCII 字符密度')+
   '<div class="st-label">变化速度</div>'+segMarkup('studioSpeed',speeds,String(c.speed),'ASCII 动态速度'))
  const asciiPanel='<section class="st-sec st-ink-pane">'+
   '<div class="st-switch-row"><span>字符画</span><span class="st-live-tag" id="stAsciiLive">'+esc(asciiBadgeText())+'</span>'+
    button('studioAsciiToggle','<span class="switch-bead" aria-hidden="true"></span>','','motion-toggle glass-sw','','data-glass-switch role="switch" aria-checked="'+c.asciiEnabled+'" aria-label="启用 ASCII 画境"')+'</div>'+
   '<div class="st-reroll-bar">'+button('rerollAscii','换一幅','Repeat2','st-action-btn','','data-lens="btn"')+'</div>'+
   '<div class="st-drops">'+subject+style+fine+'</div>'+
   rangeRow('stAsciiScale','字符大小',0.95,1.8,0.05,c.asciiScale,v=>Math.round(v*100)+'%')+
   inkMarkup(c)+'</section>'

  const reset=c.hasCustomImage?'<details class="st-reset"><summary>还原默认外观</summary><p>也会移除这台设备上保存的壁纸。</p>'+button('studioReset','确认还原','RotateCcw','plain')+'</details>':button('studioReset','还原全部默认外观','RotateCcw','plain')
  const appearance='<section class="st-sec st-tones">'+toneMarkup(c)+'<div class="studio-foot">'+reset+'</div></section>'
  const contents={tone:appearance,glass:playground+glass,wall:bgPanel,ink:asciiPanel}
  const nav=pages.map(([key,label])=>{
   const active=currentPane===key
   return '<button type="button" id="stTab-'+key+'" data-st-pane="'+key+'" role="tab" aria-controls="stPanel-'+key+'" aria-selected="'+active+'" tabindex="'+(active?0:-1)+'" '+(active?'data-lens="pill"':'')+'>'+label+'</button>'
  }).join('')
  const body=pages.map(([key])=>'<div role="tabpanel" id="stPanel-'+key+'" data-st-page="'+key+'" aria-labelledby="stTab-'+key+'" '+(key===currentPane?'':'hidden')+'>'+contents[key]+'</div>').join('')
  return '<div class="studio-head"><h2>外观</h2><button type="button" class="st-peek" data-st-peek aria-pressed="'+examining+'"><span>'+(examining?'显示界面':'只看背景')+'</span></button>'+ib('studioClose','收起工坊','X')+'</div>'+
   '<div class="studio-seg st-pages" data-lens-track role="tablist" aria-label="外观设置">'+nav+'</div><div class="studio-body">'+body+'</div>'
 }
 function preference(key,c){
  const label=(items,v)=>items.find(([id])=>id===v)?.[1].split(' · ').at(-1)||''
  if(key==='subject')return label(Ambient.SUBJECTS,c.subject)
  if(key==='style')return c.style==='auto'?'跟随任务':label(Ambient.STYLES,c.style)
  return (c.speed?c.speed+'×':'静止')+' · '+Math.round(c.intensity*100)+'%'
 }
 function preferenceLabels(c){
  drawer.querySelectorAll('[data-pref]').forEach(el=>{el.textContent=preference(el.dataset.pref,c)})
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
  orbCleanup=()=>{
   if(raf)cancelAnimationFrame(raf)
   host.removeEventListener('pointerdown',down);host.removeEventListener('pointermove',move)
   host.removeEventListener('pointerup',up);host.removeEventListener('pointercancel',up)
  }
 }

 function syncLiveReadout(action){
  if(!openState||!drawer)return
  if(action==='studioReset'||action==='studioPickImg')refreshControls(action)
  const tag=$('#stAsciiLive');if(tag)tag.textContent=asciiBadgeText()
  const topLbl=$('.desk-art-cycle i');if(topLbl)topLbl.textContent=asciiBadgeText()
  const c=Ambient.getConfig()
  preferenceLabels(c)
  syncInk(c)
  // Avoid queuing mutation observers on an unchanged selection.
  const pick=(action,value,pill=false)=>{
   drawer.querySelectorAll('[data-action=studio'+action+']').forEach(b=>{
    const on=b.dataset.value===String(value)
    if(b.getAttribute('aria-pressed')===String(on))return
    b.setAttribute('aria-pressed',String(on))
    if(pill){if(on)b.dataset.lens='pill';else b.removeAttribute('data-lens')}
   })
  }
  const toggle=(action,v)=>{
   const b=drawer.querySelector('[data-action=studio'+action+']')
   if(b&&b.getAttribute('aria-checked')!==String(v))b.setAttribute('aria-checked',String(v))
  }
  pick('Theme',state.theme);pick('Clarity',c.glassClarity,true);pick('Physics',c.glassPhysics,true)
  pick('BgMode',c.bgMode,true);pick('BgPreset',c.bgMode==='art'?c.bgPreset:'');pick('BgFit',c.bgFit,true)
  pick('Style',c.style);pick('Subject',c.subject);pick('Density',c.density,true);pick('Speed',c.speed,true)
  toggle('AsciiToggle',c.asciiEnabled);toggle('ReactiveToggle',c.reactive);toggle('SolidGlow',c.bgSolidGlow);toggle('WallToggle',c.bgMode!=='mineral');toggle('BgMotion',c.bgMotion)
  const pmRow=$('#stPixelMotionRow');if(pmRow)pmRow.hidden=c.bgPreset!=='pixel_cosmos'
  drawer.querySelectorAll('[data-action=studioSolidSwatch]').forEach(b=>{
   const on=String(b.dataset.value.toLowerCase()===c.bgSolid.toLowerCase())
   if(b.getAttribute('aria-pressed')!==on)b.setAttribute('aria-pressed',on)
  })
  drawer.querySelectorAll('[data-action=studioGradPreset]').forEach(b=>{
   const p=Ambient.GRADIENT_PRESETS[Number(b.dataset.value)]
   const on=String(!!p&&c.bgColorA.toLowerCase()===p[0].toLowerCase()&&c.bgColorB.toLowerCase()===p[1].toLowerCase())
   if(b.getAttribute('aria-pressed')!==on)b.setAttribute('aria-pressed',on)
  })
  drawer.querySelectorAll('[data-action=studioGradAngle]').forEach(b=>{
   const on=String(Math.round(c.bgAngle)===Number(b.dataset.value))
   if(b.getAttribute('aria-pressed')!==on)b.setAttribute('aria-pressed',on)
  })
  const sc=$('#stSolidColor'),sh=$('#stSolidHex');if(sc&&sc.value.toLowerCase()!==c.bgSolid.toLowerCase())sc.value=c.bgSolid;if(sh&&document.activeElement!==sh)sh.value=c.bgSolid
  if(sh&&document.activeElement!==sh){sh.removeAttribute('aria-invalid');const err=$('#stSolidError');if(err)err.hidden=true}
  const ca=$('#stColorA'),cb=$('#stColorB');if(ca&&ca.value.toLowerCase()!==c.bgColorA.toLowerCase())ca.value=c.bgColorA;if(cb&&cb.value.toLowerCase()!==c.bgColorB.toLowerCase())cb.value=c.bgColorB
  drawer.querySelectorAll('[data-bg-pane]').forEach(p=>{p.hidden=p.dataset.bgPane!==c.bgMode})
  const common=$('#stBgCommon');if(common)common.hidden=c.bgMode==='mineral'||c.bgMode==='solid'
  paintGlass()
 }

 function open(){
  if(!drawer)return
  opener=document.activeElement
  if(popup.open)dismiss(false)
  openState=true
  drawer.hidden=false
  drawer.innerHTML=buildMarkup()
  syncInk(Ambient.getConfig())
  document.body.classList.add('studio-open')
  bindLooseOrb()
  const scroller=drawer.querySelector('.studio-body')
  if(scroller)scroller.scrollTop=positions.get(currentPane)||0
  Motion.animate(drawer,[{opacity:.4,transform:expanded.matches?'translateX(-18px)':'translateY(26px)'},{opacity:1,transform:'none'}],230)
  paintGlass()
  drawer.querySelector('[data-st-pane][aria-selected=true]')?.focus({preventScroll:true})
 }
 function close(){
  if(!drawer||!openState)return
  openState=false
  positions.clear()
  if(examining)preview(false)
  const restore=drawer.contains(document.activeElement)
  orbCleanup?.();orbCleanup=null
  Glass.stopAll()
  drawer.hidden=true
  drawer.innerHTML=''
  document.body.classList.remove('studio-open')
  if(restore&&!popup.open){
   const b=opener?.isConnected&&!drawer.contains(opener)&&opener!==document.body?opener:$('[data-action=studio]')?.offsetWidth?$('[data-action=studio]'):$('[data-action=settings]')
   b?.focus({preventScroll:true})
  }
  opener=null
  paintGlass()
 }
 function toggle(){if(openState)close();else open()}

 // Mutate only panels whose form controls depend on the file or reset.
 // Keep the drawer's live canvas, selected palette and opener intact.
 function refreshControls(action){
  const active=document.activeElement
  const body=drawer.querySelector('.studio-body'),top=body?.scrollTop||0
  const fragment=document.createElement('template')
  fragment.innerHTML=buildMarkup()
  const areas=['.studio-foot','#stPanel-wall','#stPanel-ink']
  if(action==='studioReset'){
   areas.push('#stPanel-glass');positions.clear()
  }
  for(const key of areas)drawer.querySelector(key)?.replaceWith(fragment.content.querySelector(key))
  if(action==='studioReset')bindLooseOrb()
  if(body)body.scrollTop=top
  if(!active?.isConnected||active===document.body){
   const target=drawer.querySelector('[data-action="'+action+'"]')
   const tab=drawer.querySelector('[data-st-pane][aria-selected=true]')
   ;(target?.offsetWidth?target:tab)?.focus({preventScroll:true})
  }
 }

 // The panel is replaced after every selection. Listen once on the stable
 // drawer so that the first drop and all later drops work equally well.
 const dropTarget=e=>openState&&currentPane==='wall'&&e.target.closest?.('#stPanel-wall')
 drawer?.addEventListener('dragover',e=>{
  const root=dropTarget(e)
  if(!root||!Array.from(e.dataTransfer?.types||[]).includes('Files'))return
  e.preventDefault()
  root.classList.add('drop-active')
 })
 drawer?.addEventListener('dragleave',e=>{
  const root=dropTarget(e)
  if(root&&!root.contains(e.relatedTarget))root.classList.remove('drop-active')
 })
 drawer?.addEventListener('drop',e=>{
  const root=dropTarget(e)
  if(!root)return
  e.preventDefault()
  root.classList.remove('drop-active')
  handleImageFile(e.dataTransfer?.files?.[0])
 })
 async function handleImageFile(file){
  if(!file)return
  const res=await Ambient.setImageFile(file)
  if(res.cancelled)return
  if(!res.ok){toast(res.reason||'壁纸加载失败',true);return}
  toast(res.persisted?'壁纸已存到本机':'壁纸只在本次打开时生效')
  syncLiveReadout('studioPickImg')
  const topLbl=$('.desk-art-cycle i');if(topLbl)topLbl.textContent=asciiBadgeText()
 }

 /* Live non-destructive slider & colour picker bindings */
 document.addEventListener('input',e=>{
  const id=e.target.id
  if(!id||!id.startsWith('st'))return
  if(openState&&(e.target.type==='range'||e.target.type==='color'))Glass.tune?.(e.target)
  const v=e.target.value
  if(id==='stBgTint'){const n=Number(v);const o=$('#stBgTintVal');if(o)o.textContent=Math.round(n*100)+'%';Ambient.setConfig({bgTint:n});paintBackdrop()}
  else if(id==='stBgAngle'){const n=Number(v);const o=$('#stBgAngleVal');if(o)o.textContent=Math.round(n)+'°';Ambient.setConfig({bgAngle:n})}
  else if(id==='stBgBlur'){const n=Number(v);const o=$('#stBgBlurVal');if(o)o.textContent=Math.round(n)+' px';Ambient.setConfig({bgBlur:n})}
  else if(id==='stBgDim'){const n=Number(v);const o=$('#stBgDimVal');if(o)o.textContent=Math.round(n)+'%';Ambient.setConfig({bgDim:n})}
  else if(id==='stIntensity'){const n=Number(v);const o=$('#stIntensityVal');if(o)o.textContent=Math.round(n*100)+'%';Ambient.setConfig({intensity:n});preferenceLabels(Ambient.getConfig())}
  else if(id==='stAsciiScale'){
   Ambient.setConfig({asciiScale:Number(v)})
   const o=$('#stAsciiScaleVal');if(o)o.textContent=Math.round(Ambient.getConfig().asciiScale*100)+'%'
  }
  else if(id==='stInkColor'||id==='stInkHex'){applyInk(v,id==='stInkHex')}
  else if(id==='stSolidColor'){
   const hex=v.toLowerCase();const sh=$('#stSolidHex');if(sh)sh.value=hex
   const darkWant=Ambient.hexLuma(hex)<.42
   if(darkWant&&!Ambient.DARK_THEMES.includes(state.theme))theme(typeof preferredDarkTheme==='function'?preferredDarkTheme():'starry')
   else if(!darkWant&&Ambient.DARK_THEMES.includes(state.theme))theme(typeof preferredLightTheme==='function'?preferredLightTheme():'paper')
   Ambient.setConfig({bgMode:'solid',bgSolid:hex});syncLiveReadout()
  }
  else if(id==='stSolidHex'){
   const raw=v.trim()
   const valid=/^#[0-9a-f]{6}$/i.test(raw)
   const msg=$('#stSolidError')
   if(msg)msg.hidden=valid
   e.target.setAttribute('aria-invalid',String(!valid))
   if(valid){
    const darkWant=Ambient.hexLuma(raw)<.42
    if(darkWant&&!Ambient.DARK_THEMES.includes(state.theme))theme(typeof preferredDarkTheme==='function'?preferredDarkTheme():'starry')
    else if(!darkWant&&Ambient.DARK_THEMES.includes(state.theme))theme(typeof preferredLightTheme==='function'?preferredLightTheme():'paper')
    Ambient.setConfig({bgMode:'solid',bgSolid:raw.toLowerCase()});syncLiveReadout()
   }
  }
  else if(id==='stColorA'||id==='stColorB'){
   const cur=Ambient.getConfig(),a=id==='stColorA'?v:cur.bgColorA,b=id==='stColorB'?v:cur.bgColorB
   const darkWant=(Ambient.hexLuma(a)+Ambient.hexLuma(b))*.5<.42
   if(darkWant&&!Ambient.DARK_THEMES.includes(state.theme))theme(typeof preferredDarkTheme==='function'?preferredDarkTheme():'starry')
   else if(!darkWant&&Ambient.DARK_THEMES.includes(state.theme))theme(typeof preferredLightTheme==='function'?preferredLightTheme():'paper')
   Ambient.setConfig({bgMode:'gradient',bgColorA:a,bgColorB:b});syncLiveReadout()
  }
 })
 document.addEventListener('change',e=>{
  if(openState&&(e.target.type==='range'||e.target.type==='color'))Glass.settleTune?.()
  if(e.target.id==='stInkHex'&&e.target.getAttribute('aria-invalid')==='false')e.target.value=Ambient.inkColor()
  if(e.target.id==='bgFile'){handleImageFile(e.target.files?.[0]);e.target.value=''}
 })
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&openState&&!popup.open&&!e.isComposing){e.preventDefault();if(examining)preview(false);else close()}
 })

 return {open,close,toggle,isOpen,syncLiveReadout,handleImageFile}
})()
