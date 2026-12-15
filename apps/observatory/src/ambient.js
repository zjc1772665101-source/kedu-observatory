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
 const notifyGlass=(full=false,point)=>{try{if(typeof Glass!=='undefined')(full?Glass.refresh():Glass.repaintLive(point))}catch{}}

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
 const THEMES=[
  ['paper','霁纸柔彩'],['cedar','青釉润玉'],['mist','岚雾冰川'],['peach','杏烟素粉'],['ivory','皎月霜白'],
  ['starry','素墨星河'],['night','苍松黛墨'],['slate','沧溟幽蓝'],['plum','紫檀暮霭'],['ember','沉香玄墨']
 ]
 const DARK_THEMES=['starry','night','slate','plum','ember']
 const PHYSICS=['calm','authentic','jelly','starry']
 const ART_PRESETS=[
  ['pixel_cosmos','像素星宇'],
  ['pixel_cloud','像素云岛'],
  ['mountains','烟岚叠嶂'],
  ['silk','素绢流光'],
  ['horizon','沧海月晕'],
  ['zen','枯山砂纹'],
  ['prism','棱镜晨曦'],
  ['washi','洒金宣墨']
 ]
 const PIXEL_ORBIT_URI="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 320 180' preserveAspectRatio='xMidYMid slice' shape-rendering='crispEdges'%3E%3Cstyle%3E.s1{animation:d1 150s steps(64) infinite}@keyframes d1{to{transform:translateX(-64px)}}.s2{animation:d2 90s steps(96) infinite}@keyframes d2{to{transform:translateX(-96px)}}.tw{animation:tw 3.2s steps(1) infinite}@keyframes tw{0%25,to{opacity:1}40%25{opacity:.2}55%25{opacity:.65}}.bob{animation:bob 7s steps(3) infinite alternate}@keyframes bob{to{transform:translateY(3px)}}.rk{offset-path:path('M-30 150C40 150 70 96 130 100S230 150 270 96S250 20 350 -10');offset-rotate:auto;animation:fly 44s linear infinite}@keyframes fly{0%25{offset-distance:0%25}70%25,to{offset-distance:100%25}}.fl{animation:fl .3s steps(1) infinite}@keyframes fl{50%25{opacity:0}}.ufo{animation:ux 70s linear infinite;animation-delay:-20s}@keyframes ux{0%25{transform:translateX(340px)}60%25,to{transform:translateX(-40px)}}.uy{animation:uy 2.4s steps(2) infinite alternate}@keyframes uy{to{transform:translate(0,22px)}}.li{animation:li 1.5s steps(1) infinite}@keyframes li{0%25,to{opacity:1}35%25{opacity:.15}}.sh{opacity:0;animation:sh 13s linear infinite}@keyframes sh{0%25,92%25{opacity:0;transform:translate(0,0)}93%25{opacity:1}to{opacity:0;transform:translate(-84px,42px)}}@media (prefers-reduced-motion:reduce){*{animation-play-state:paused!important}}%3C/style%3E%3Cdefs%3E%3Cpattern id='p1' width='64' height='60' patternUnits='userSpaceOnUse'%3E%3Cpath stroke='%2355564e' d='M3 1.5h1M26 6.5h1M27 27.5h1M63 35.5h1M55 38.5h1M60 41.5h1M3 57.5h1'/%3E%3Cpath stroke='%233a3b35' d='M8 16.5h1M57 17.5h1M28 48.5h1M63 48.5h1M1 56.5h1M13 57.5h1'/%3E%3C/pattern%3E%3Cpattern id='p2' width='96' height='90' patternUnits='userSpaceOnUse'%3E%3Cpath stroke='%23c9cabd' d='M4 3.5h1M59 40.5h1M81 50.5h1M54 67.5h1M32 77.5h1M21 85.5h1'/%3E%3Cpath stroke='%238f908a' d='M77 4.5h1M11 10.5h1'/%3E%3Cpath stroke='%236f8f96' d='M87 20.5h1M65 47.5h1M56 64.5h1'/%3E%3C/pattern%3E%3CradialGradient id='dim' cx='50%25' cy='50%25' r='60%25'%3E%3Cstop offset='0%25' stop-color='%230a0a0b' stop-opacity='.5'/%3E%3Cstop offset='60%25' stop-color='%230a0a0b' stop-opacity='.25'/%3E%3Cstop offset='100%25' stop-color='%230a0a0b' stop-opacity='0'/%3E%3C/radialGradient%3E%3C/defs%3E%3Cpath fill='%230a0a0b' d='M0 0h320v180H0z'/%3E%3Crect class='s1' fill='url(%23p1)' width='384' height='180'/%3E%3Crect class='s2' fill='url(%23p2)' width='416' height='180'/%3E%3Cg class='tw' style='animation-delay:-0.0s'%3E%3Cpath stroke='%23e6db74' d='M98 20.5h1M96 22.5h5M98 24.5h1M98 21.5h1M98 23.5h1'/%3E%3Cpath stroke='%23ffffff' d='M98 22.5h1'/%3E%3C/g%3E%3Cg class='tw' style='animation-delay:-0.7s'%3E%3Cpath stroke='%2366d9ef' d='M236 28.5h1M234 30.5h5M236 32.5h1M236 29.5h1M236 31.5h1'/%3E%3Cpath stroke='%23ffffff' d='M236 30.5h1'/%3E%3C/g%3E%3Cg class='tw' style='animation-delay:-1.4s'%3E%3Cpath stroke='%23f92672' d='M18 94.5h1M16 96.5h5M18 98.5h1M18 95.5h1M18 97.5h1'/%3E%3Cpath stroke='%23ffffff' d='M18 96.5h1'/%3E%3C/g%3E%3Cg class='tw' style='animation-delay:-2.1s'%3E%3Cpath stroke='%23e6db74' d='M300 82.5h1M298 84.5h5M300 86.5h1M300 83.5h1M300 85.5h1'/%3E%3Cpath stroke='%23ffffff' d='M300 84.5h1'/%3E%3C/g%3E%3Cg class='tw' style='animation-delay:-2.8s'%3E%3Cpath stroke='%2366d9ef' d='M150 158.5h1M148 160.5h5M150 162.5h1M150 159.5h1M150 161.5h1'/%3E%3Cpath stroke='%23ffffff' d='M150 160.5h1'/%3E%3C/g%3E%3Cg class='tw' style='animation-delay:-3.5s'%3E%3Cpath stroke='%23ae81ff' d='M206 10.5h1M204 12.5h5M206 14.5h1M206 11.5h1M206 13.5h1'/%3E%3Cpath stroke='%23ffffff' d='M206 12.5h1'/%3E%3C/g%3E%3Cg class='tw' style='animation-delay:-4.2s'%3E%3Cpath stroke='%23a6e22e' d='M120 72.5h1M118 74.5h5M120 76.5h1M120 73.5h1M120 75.5h1'/%3E%3Cpath stroke='%23ffffff' d='M120 74.5h1'/%3E%3C/g%3E%3Cpath class='tw' style='animation-delay:-0.1s' stroke='%23f92672' d='M134 95.5h1'/%3E%3Cpath class='tw' style='animation-delay:-2.9s' stroke='%23f8f8f2' d='M242 67.5h1'/%3E%3Cpath class='tw' style='animation-delay:-2.8s' stroke='%23f8f8f2' d='M61 99.5h1'/%3E%3Cpath class='tw' style='animation-delay:-1.8s' stroke='%23f8f8f2' d='M198 143.5h1'/%3E%3Cpath class='tw' style='animation-delay:-0.9s' stroke='%23f8f8f2' d='M10 59.5h1'/%3E%3Cpath class='tw' style='animation-delay:-0.4s' stroke='%23f8f8f2' d='M203 44.5h1'/%3E%3Cpath class='tw' style='animation-delay:-0.0s' stroke='%23e6db74' d='M231 36.5h1'/%3E%3Cpath class='tw' style='animation-delay:-3.1s' stroke='%23e6db74' d='M6 57.5h1'/%3E%3Cpath class='tw' style='animation-delay:-1.0s' stroke='%2366d9ef' d='M88 46.5h1'/%3E%3Cpath class='tw' style='animation-delay:-0.6s' stroke='%23e6db74' d='M105 142.5h1'/%3E%3Cpath class='tw' style='animation-delay:-0.1s' stroke='%2366d9ef' d='M104 102.5h1'/%3E%3Cpath class='tw' style='animation-delay:-0.8s' stroke='%23e6db74' d='M216 46.5h1'/%3E%3Cpath class='tw' style='animation-delay:-1.9s' stroke='%23f92672' d='M173 81.5h1'/%3E%3Cpath class='tw' style='animation-delay:-1.0s' stroke='%23f8f8f2' d='M309 90.5h1'/%3E%3Cpath class='tw' style='animation-delay:-0.6s' stroke='%2366d9ef' d='M160 127.5h1'/%3E%3Cpath class='tw' style='animation-delay:-0.8s' stroke='%23f8f8f2' d='M245 49.5h1'/%3E%3Cpath stroke='%23fd971f' d='M225 54.5h1M227 54.5h1M228 55.5h1M227 56.5h2M222 57.5h1M224 57.5h1M226 57.5h2M225 58.5h1M227 58.5h2M222 59.5h1M224 59.5h1M226 59.5h2M223 60.5h4'/%3E%3Cpath stroke='%23ffc477' d='M226 54.5h1M223 55.5h5M223 56.5h4M223 57.5h1M225 57.5h1M222 58.5h3M226 58.5h1M223 59.5h1M225 59.5h1'/%3E%3Cpath stroke='%23d07a16' d='M229 55.5h1M229 56.5h1M228 57.5h2M229 58.5h1M228 59.5h2M227 60.5h2M223 61.5h3'/%3E%3Cpath stroke='%233a1d05' d='M230 57.5h1M230 59.5h1M228 61.5h2M227 62.5h1'/%3E%3Cpath stroke='%238a4d0c' d='M230 58.5h1M229 60.5h1M226 61.5h2M225 62.5h2'/%3E%3Cg class='bob'%3E%3Cpath stroke='%23f92672' d='M68 37.5h8M76 38.5h4M78 39.5h3M38 42.5h1M35 43.5h2M33 44.5h2M31 45.5h2M29 46.5h3M28 47.5h3M28 48.5h1'/%3E%3Cpath stroke='%23fd6a9a' d='M76 37.5h4M80 38.5h2M81 39.5h2M36 42.5h2M34 43.5h1M31 44.5h2M29 45.5h2M28 46.5h1M27 47.5h1M26 48.5h2'/%3E%3Cpath stroke='%237a1a3e' d='M69 38.5h7M74 39.5h4M76 40.5h3M37 43.5h2M35 44.5h2M33 45.5h2M32 46.5h2M31 47.5h2'/%3E%3Cpath stroke='%23ae81ff' d='M51 29.5h7M48 30.5h2M51 30.5h1M53 30.5h1M55 30.5h1M57 30.5h4M46 31.5h1M60 31.5h2M45 32.5h1M57 32.5h1M59 32.5h2M58 33.5h4M53 34.5h1M55 34.5h4M60 34.5h1M52 35.5h1M54 35.5h10M65 35.5h1M47 36.5h1M49 36.5h1M51 36.5h12M64 36.5h1M50 37.5h1M58 37.5h1M60 37.5h1M62 37.5h4M40 38.5h2M43 38.5h1M45 38.5h1M49 38.5h1M57 38.5h1M59 38.5h4M40 39.5h1M58 39.5h4M41 40.5h1M55 40.5h4M54 41.5h4M59 41.5h1M39 42.5h1M49 42.5h1M51 42.5h4M56 42.5h1M58 42.5h1M60 42.5h1M46 43.5h1M48 43.5h1M50 43.5h10M61 43.5h1M63 43.5h1M39 44.5h1M41 44.5h1M43 44.5h16M60 44.5h1M62 44.5h1M39 45.5h4M44 45.5h3M48 45.5h1M50 45.5h1M52 45.5h1M54 45.5h1M56 45.5h6M40 46.5h6M47 46.5h1M49 46.5h1M51 46.5h1M53 46.5h4M58 46.5h1M39 47.5h2M42 47.5h1M44 47.5h1M48 47.5h1M50 47.5h1M52 47.5h1M54 47.5h2M57 47.5h1M40 48.5h2M43 48.5h1M45 48.5h1M47 48.5h6M54 48.5h1M40 49.5h1M42 49.5h1M44 49.5h1M46 49.5h1M48 49.5h2M51 49.5h1M40 50.5h5M46 50.5h1M48 50.5h1M41 51.5h1M43 51.5h1M45 51.5h1M53 51.5h1M57 51.5h1M54 52.5h1M45 53.5h1M47 53.5h1M49 53.5h1M51 53.5h1M53 53.5h1M55 53.5h1M46 54.5h1M48 54.5h1M45 55.5h1M47 55.5h1'/%3E%3Cpath stroke='%23d7c2ff' d='M50 30.5h1M52 30.5h1M54 30.5h1M56 30.5h1M47 31.5h13M46 32.5h11M58 32.5h1M44 33.5h14M43 34.5h10M54 34.5h1M42 35.5h10M53 35.5h1M41 36.5h6M48 36.5h1M50 36.5h1M41 37.5h9M51 37.5h7M59 37.5h1M61 37.5h1M42 38.5h1M44 38.5h1M46 38.5h3M50 38.5h7M58 38.5h1M41 39.5h17M40 40.5h1M42 40.5h13M39 41.5h15M40 42.5h9M50 42.5h1M39 43.5h7M47 43.5h1M49 43.5h1M40 44.5h1M42 44.5h1M43 45.5h1M47 45.5h1M49 45.5h1M51 45.5h1M53 45.5h1M55 45.5h1M46 46.5h1M48 46.5h1M50 46.5h1M52 46.5h1M41 47.5h1M43 47.5h1M45 47.5h3M49 47.5h1M51 47.5h1M53 47.5h1M42 48.5h1M44 48.5h1M46 48.5h1M41 49.5h1M43 49.5h1M45 49.5h1M47 49.5h1'/%3E%3Cpath stroke='%238a67d6' d='M62 31.5h1M61 32.5h2M62 33.5h2M59 34.5h1M61 34.5h4M64 35.5h1M66 35.5h1M63 36.5h1M65 36.5h2M66 37.5h2M63 38.5h2M66 38.5h1M62 39.5h2M65 39.5h1M59 40.5h4M64 40.5h1M58 41.5h1M60 41.5h6M67 41.5h1M55 42.5h1M57 42.5h1M59 42.5h1M61 42.5h6M68 42.5h1M60 43.5h1M62 43.5h1M64 43.5h4M59 44.5h1M61 44.5h1M63 44.5h2M66 44.5h1M62 45.5h4M39 46.5h1M57 46.5h1M59 46.5h2M62 46.5h1M56 47.5h1M58 47.5h2M61 47.5h1M53 48.5h1M55 48.5h2M58 48.5h1M50 49.5h1M52 49.5h6M59 49.5h1M61 49.5h1M63 49.5h1M45 50.5h1M47 50.5h1M49 50.5h8M58 50.5h3M62 50.5h1M64 50.5h1M42 51.5h1M44 51.5h1M46 51.5h7M54 51.5h3M58 51.5h4M63 51.5h1M42 52.5h1M44 52.5h10M55 52.5h4M60 52.5h1M43 53.5h2M46 53.5h1M48 53.5h1M50 53.5h1M52 53.5h1M54 53.5h1M56 53.5h2M59 53.5h1M43 54.5h3M47 54.5h1M49 54.5h6M56 54.5h1M44 55.5h1M46 55.5h1M48 55.5h4M53 55.5h1M46 56.5h1M48 56.5h1'/%3E%3Cpath stroke='%235e45a3' d='M63 32.5h1M64 33.5h1M65 34.5h1M67 36.5h1M65 38.5h1M67 38.5h2M64 39.5h1M66 39.5h2M63 40.5h1M65 40.5h4M66 41.5h1M68 41.5h2M67 42.5h1M68 43.5h2M65 44.5h1M67 44.5h2M66 45.5h2M61 46.5h1M63 46.5h2M66 46.5h1M60 47.5h1M62 47.5h4M67 47.5h1M57 48.5h1M59 48.5h8M58 49.5h1M60 49.5h1M62 49.5h1M64 49.5h4M57 50.5h1M61 50.5h1M63 50.5h1M65 50.5h2M62 51.5h1M64 51.5h2M41 52.5h1M43 52.5h1M59 52.5h1M61 52.5h2M42 53.5h1M58 53.5h1M60 53.5h2M63 53.5h1M55 54.5h1M57 54.5h2M60 54.5h1M52 55.5h1M54 55.5h4M59 55.5h1M45 56.5h1M47 56.5h1M49 56.5h4M54 56.5h1M47 57.5h3M51 57.5h3M55 57.5h1M57 57.5h1M59 57.5h1M52 58.5h1M54 58.5h1M56 58.5h1M51 59.5h1M53 59.5h1'/%3E%3Cpath stroke='%233a2a66' d='M68 39.5h1M69 42.5h1M69 44.5h1M68 45.5h2M65 46.5h1M67 46.5h2M66 47.5h1M68 47.5h2M67 48.5h2M68 49.5h1M67 50.5h2M66 51.5h2M63 52.5h4M62 53.5h1M64 53.5h2M59 54.5h1M61 54.5h2M64 54.5h1M58 55.5h1M60 55.5h4M53 56.5h1M55 56.5h8M46 57.5h1M50 57.5h1M54 57.5h1M56 57.5h1M58 57.5h1M60 57.5h3M48 58.5h4M53 58.5h1M55 58.5h1M57 58.5h4M52 59.5h1M54 59.5h4'/%3E%3Cpath stroke='%231d1433' d='M69 46.5h1M67 52.5h1M66 53.5h1M63 54.5h1M65 54.5h1M64 55.5h1M63 56.5h1'/%3E%3Cpath stroke='%23f92672' d='M79 40.5h2M78 41.5h3M77 42.5h3M76 43.5h2M74 44.5h2M72 45.5h2M69 46.5h2M66 47.5h2M29 48.5h1M62 48.5h2M28 49.5h3M57 49.5h3M29 50.5h4M50 50.5h4M33 51.5h13'/%3E%3Cpath stroke='%23fd6a9a' d='M81 40.5h2M81 41.5h1M80 42.5h1M78 43.5h2M76 44.5h2M74 45.5h1M71 46.5h2M68 47.5h2M64 48.5h2M26 49.5h2M60 49.5h2M27 50.5h2M54 50.5h3M29 51.5h4M46 51.5h4'/%3E%3Cpath stroke='%237a1a3e' d='M76 41.5h2M75 42.5h2M74 43.5h2M72 44.5h2M69 45.5h3M66 46.5h3M63 47.5h3M30 48.5h3M59 48.5h3M31 49.5h4M53 49.5h4M33 50.5h17'/%3E%3C/g%3E%3Cg class='bob' style='animation-delay:-3s'%3E%3Cpath stroke='%2366d9ef' d='M273 122.5h4M270 123.5h1M274 123.5h1M276 123.5h2M277 124.5h2M274 125.5h1M276 125.5h4M275 126.5h6M274 127.5h2M278 127.5h2M271 128.5h1M275 128.5h1M277 128.5h4M270 129.5h2M274 129.5h1M276 129.5h2M279 129.5h1M269 130.5h4M275 130.5h1M277 130.5h2M280 130.5h1M264 131.5h1M266 131.5h1M271 131.5h1M274 131.5h4M264 132.5h2M269 132.5h1M275 132.5h2M278 132.5h1M265 133.5h2M268 133.5h3M272 133.5h4M264 134.5h2M267 134.5h1M269 134.5h1M271 134.5h4M280 134.5h1M265 135.5h4M270 135.5h4M266 136.5h2M271 136.5h2M274 136.5h1M267 137.5h1M270 137.5h2M268 138.5h3M272 138.5h1M276 138.5h1'/%3E%3Cpath stroke='%23c3f3fb' d='M272 122.5h1M269 123.5h1M271 123.5h3M275 123.5h1M268 124.5h9M267 125.5h7M275 125.5h1M266 126.5h9M265 127.5h9M265 128.5h6M272 128.5h3M265 129.5h5M273 129.5h1M275 129.5h1M264 130.5h5M274 130.5h1M276 130.5h1M265 131.5h1M267 131.5h3M273 131.5h1M266 132.5h3M270 132.5h1M272 132.5h3M267 133.5h1M271 133.5h1M266 134.5h1M268 134.5h1M270 134.5h1'/%3E%3Cpath stroke='%2348bdd4' d='M278 123.5h2M279 124.5h2M280 125.5h2M281 126.5h2M276 127.5h2M280 127.5h2M276 128.5h1M281 128.5h2M272 129.5h1M278 129.5h1M280 129.5h2M273 130.5h1M279 130.5h1M281 130.5h2M270 131.5h1M272 131.5h1M278 131.5h4M271 132.5h1M277 132.5h1M279 132.5h2M282 132.5h1M264 133.5h1M279 133.5h1M276 134.5h1M269 135.5h1M274 135.5h1M280 135.5h1M265 136.5h1M268 136.5h3M273 136.5h1M280 136.5h1M265 137.5h2M268 137.5h1M272 137.5h4M279 137.5h1M266 138.5h2M271 138.5h1M273 138.5h2M277 138.5h2M267 139.5h3M271 139.5h1M273 139.5h1M270 140.5h1M272 140.5h1M274 140.5h1'/%3E%3Cpath stroke='%232a8fa3' d='M282 127.5h2M283 128.5h1M282 129.5h2M283 130.5h2M282 131.5h2M281 132.5h1M283 132.5h1M276 133.5h3M280 133.5h4M275 134.5h1M277 134.5h3M281 134.5h2M275 135.5h3M279 135.5h1M281 135.5h1M275 136.5h2M278 136.5h1M281 136.5h2M269 137.5h1M275 138.5h1M279 138.5h2M270 139.5h1M272 139.5h1M274 139.5h4M268 140.5h2M271 140.5h1M273 140.5h1M275 140.5h2M278 140.5h1M269 141.5h3M273 141.5h1M275 141.5h1M272 142.5h1'/%3E%3Cpath stroke='%23165561' d='M284 131.5h1M284 132.5h1M283 134.5h2M278 135.5h1M282 135.5h2M277 136.5h1M279 136.5h1M283 136.5h1M276 137.5h3M280 137.5h3M281 138.5h2M278 139.5h4M277 140.5h1M279 140.5h2M272 141.5h1M274 141.5h1M276 141.5h2M273 142.5h4'/%3E%3Cpath stroke='%230c2a30' d='M284 133.5h1M283 137.5h1M278 141.5h2'/%3E%3C/g%3E%3Cg class='sh' style='animation-delay:-0s'%3E%3Cpath stroke='%23ffffff' d='M250 20.5h2'/%3E%3Cpath stroke='%23f8f8f2' d='M252 19.5h2'/%3E%3Cpath stroke='%23e6db74' d='M254 18.5h2'/%3E%3Cpath stroke='%23e6db74' d='M256 17.5h2'/%3E%3Cpath stroke='%2375715e' d='M258 16.5h2'/%3E%3Cpath stroke='%2375715e' d='M260 15.5h2'/%3E%3Cpath stroke='%233a3b35' d='M262 14.5h2'/%3E%3Cpath stroke='%233a3b35' d='M264 13.5h2'/%3E%3C/g%3E%3Cg transform='translate(-120 60)'%3E%3Cg class='sh' style='animation-delay:-6.5s'%3E%3Cpath stroke='%23ffffff' d='M250 20.5h2'/%3E%3Cpath stroke='%23f8f8f2' d='M252 19.5h2'/%3E%3Cpath stroke='%23e6db74' d='M254 18.5h2'/%3E%3Cpath stroke='%23e6db74' d='M256 17.5h2'/%3E%3Cpath stroke='%2375715e' d='M258 16.5h2'/%3E%3Cpath stroke='%2375715e' d='M260 15.5h2'/%3E%3Cpath stroke='%233a3b35' d='M262 14.5h2'/%3E%3Cpath stroke='%233a3b35' d='M264 13.5h2'/%3E%3C/g%3E%3C/g%3E%3Cg class='ufo'%3E%3Cg class='uy' transform='translate(0 20)'%3E%3Cpath stroke='%232a8fa3' d='M5 0.5h5M4 1.5h1M10 1.5h1'/%3E%3Cpath stroke='%2366d9ef' d='M5 1.5h1M7 1.5h3'/%3E%3Cpath stroke='%23c3f3fb' d='M6 1.5h1'/%3E%3Cpath stroke='%238f908a' d='M2 2.5h11M1 3.5h1M13 3.5h1M2 4.5h1M4 4.5h1M6 4.5h1M8 4.5h1M10 4.5h1M12 4.5h1'/%3E%3Cpath stroke='%23c9cabd' d='M2 3.5h11'/%3E%3Cpath stroke='%2355564e' d='M3 4.5h1M5 4.5h1M7 4.5h1M9 4.5h1M11 4.5h1M4 5.5h2M9 5.5h2'/%3E%3Cpath class='li' style='animation-delay:-0.0s' stroke='%23a6e22e' d='M3 4.5h1'/%3E%3Cpath class='li' style='animation-delay:-0.3s' stroke='%23e6db74' d='M5 4.5h1'/%3E%3Cpath class='li' style='animation-delay:-0.6s' stroke='%23f92672' d='M7 4.5h1'/%3E%3Cpath class='li' style='animation-delay:-0.9s' stroke='%23a6e22e' d='M9 4.5h1'/%3E%3Cpath class='li' style='animation-delay:-1.2s' stroke='%23e6db74' d='M11 4.5h1'/%3E%3C/g%3E%3C/g%3E%3Cg class='rk'%3E%3Cg class='fl'%3E%3Cpath stroke='%23e6db74' d='M-8 -1.5h2M-9 0.5h2M-8 1.5h2'/%3E%3Cpath stroke='%23ffffff' d='M-7 0.5h1'/%3E%3Cpath stroke='%23fd971f' d='M-10 0.5h1'/%3E%3C/g%3E%3Cg class='fl' style='animation-delay:-.15s'%3E%3Cpath stroke='%23fd971f' d='M-9 -1.5h1M-8 0.5h1M-9 1.5h1'/%3E%3Cpath stroke='%23e6db74' d='M-8 -1.5h1M-7 0.5h1M-8 1.5h1'/%3E%3C/g%3E%3Cpath stroke='%23f92672' d='M-5 -3.5h2M-5 -2.5h1M-5 2.5h1M-5 3.5h2'/%3E%3Cpath stroke='%23f8f8f2' d='M-4 -2.5h5M-5 -1.5h3M0 -1.5h3M-5 0.5h3M0 0.5h4M-5 1.5h3M0 1.5h3M-4 2.5h5'/%3E%3Cpath stroke='%23b9baaf' d='M1 -2.5h1M3 -1.5h1M4 0.5h1M3 1.5h1M1 2.5h1'/%3E%3Cpath stroke='%2366d9ef' d='M-2 -1.5h2M-2 0.5h2M-2 1.5h2'/%3E%3Cpath stroke='%2375715e' d='M-6 -1.5h1M-6 0.5h1M-6 1.5h1'/%3E%3C/g%3E%3Crect fill='url(%23dim)' width='320' height='180'/%3E%3Cstyle%3E.astro{offset-path:path('M345 35C260 15 215 95 150 78S40 120 -40 95');offset-rotate:0deg;animation:astro 140s linear infinite;animation-delay:-45s}@keyframes astro{0%25{offset-distance:0%25}80%25,100%25{offset-distance:100%25}}.tumble{transform-box:fill-box;transform-origin:center;animation:tumble 11s ease-in-out infinite alternate}@keyframes tumble{0%25{transform:rotate(-12deg) translateY(-2px)}100%25{transform:rotate(14deg) translateY(3px)}}.eyes{transform-box:fill-box;transform-origin:center;animation:eyes 140s step-end infinite;animation-delay:-45s}@keyframes eyes{0%25{transform:none}12%25{transform:scaleY(.34)}12.2%25{transform:none}22%25{transform:translateX(-1px)}24.2%25{transform:none}36%25{transform:scaleY(.34)}36.2%25{transform:none}50%25{transform:translateX(1px)}52.2%25{transform:none}62%25{transform:scaleY(.34)}62.2%25{transform:none}}%3C/style%3E%3Cg class='astro'%3E%3Cg transform='scale(.8) translate(-11 -13)'%3E%3Cg class='tumble' shape-rendering='crispEdges'%3E%3Cpath stroke='%231c1d1a' d='M7 2.5h1M8 2.5h1M9 2.5h1M10 2.5h1M11 2.5h1M12 2.5h1M13 2.5h1M14 2.5h1M5 3.5h1M6 3.5h1M15 3.5h1M16 3.5h1M4 4.5h1M17 4.5h1M3 5.5h1M18 5.5h1M3 6.5h1M18 6.5h1M2 7.5h1M19 7.5h1M2 8.5h1M19 8.5h1M2 9.5h1M19 9.5h1M2 10.5h1M19 10.5h1M3 11.5h1M18 11.5h1M3 12.5h1M18 12.5h1M4 13.5h1M17 13.5h1M5 14.5h1M6 14.5h1M15 14.5h1M16 14.5h1M5 15.5h1M6 15.5h1M7 15.5h1M8 15.5h1M9 15.5h1M10 15.5h1M11 15.5h1M12 15.5h1M13 15.5h1M14 15.5h1M15 15.5h1M16 15.5h1M20 15.5h1M4 16.5h1M17 16.5h1M19 16.5h1M21 16.5h1M3 17.5h1M18 17.5h1M20 17.5h1M22 17.5h1M3 18.5h1M18 18.5h1M19 18.5h1M20 18.5h1M22 18.5h1M2 19.5h1M3 19.5h1M21 19.5h1M1 20.5h1M18 20.5h1M19 20.5h1M20 20.5h1M1 21.5h1M18 21.5h1M2 22.5h1M3 22.5h1M18 22.5h1M4 23.5h1M17 23.5h1M5 24.5h1M8 24.5h1M9 24.5h1M10 24.5h1M11 24.5h1M12 24.5h1M13 24.5h1M16 24.5h1M5 25.5h1M8 25.5h1M13 25.5h1M16 25.5h1M6 26.5h1M7 26.5h1M14 26.5h1M15 26.5h1'/%3E%3Cpath stroke='%23d9dbd2' d='M7 3.5h1M8 3.5h1M9 3.5h1M10 3.5h1M11 3.5h1M12 3.5h1M13 3.5h1M14 3.5h1M5 4.5h1M6 4.5h1M15 4.5h1M16 4.5h1M4 5.5h1M5 5.5h1M16 5.5h1M17 5.5h1M4 6.5h1M17 6.5h1M3 7.5h1M18 7.5h1M3 8.5h1M18 8.5h1M3 9.5h1M18 9.5h1M3 10.5h1M18 10.5h1M4 11.5h1M17 11.5h1M4 12.5h1M5 12.5h1M16 12.5h1M17 12.5h1M5 13.5h1M6 13.5h1M15 13.5h1M16 13.5h1M7 14.5h1M8 14.5h1M9 14.5h1M10 14.5h1M11 14.5h1M12 14.5h1M13 14.5h1M14 14.5h1'/%3E%3Cpath stroke='%23ffffff' d='M8 4.5h1M7 5.5h1M6 6.5h1'/%3E%3Cpath stroke='%23d97757' d='M6 9.5h1M7 9.5h1M8 9.5h1M9 9.5h1M10 9.5h1M11 9.5h1M12 9.5h1M13 9.5h1M14 9.5h1M15 9.5h1M4 10.5h1M5 10.5h1M6 10.5h1M7 10.5h1M9 10.5h1M10 10.5h1M11 10.5h1M12 10.5h1M14 10.5h1M15 10.5h1M16 10.5h1M17 10.5h1M5 11.5h1M6 11.5h1M7 11.5h1M9 11.5h1M10 11.5h1M11 11.5h1M12 11.5h1M14 11.5h1M15 11.5h1M16 11.5h1M6 12.5h1M7 12.5h1M9 12.5h1M10 12.5h1M11 12.5h1M12 12.5h1M14 12.5h1M15 12.5h1M7 13.5h1M8 13.5h1M9 13.5h1M10 13.5h1M11 13.5h1M12 13.5h1M13 13.5h1M14 13.5h1M19 19.5h1M8 10.5h1M13 10.5h1M8 11.5h1M13 11.5h1M8 12.5h1M13 12.5h1'/%3E%3Cpath class='eyes' stroke='%232a140b' d='M8 10.5h1M13 10.5h1M8 11.5h1M13 11.5h1M8 12.5h1M13 12.5h1'/%3E%3Cpath stroke='%23eceee6' d='M5 16.5h1M16 16.5h1M20 16.5h1M4 17.5h1M5 17.5h1M6 17.5h1M7 17.5h1M8 17.5h1M9 17.5h1M10 17.5h1M11 17.5h1M12 17.5h1M13 17.5h1M14 17.5h1M15 17.5h1M16 17.5h1M21 17.5h1M4 18.5h1M5 18.5h1M6 18.5h1M14 18.5h1M15 18.5h1M16 18.5h1M21 18.5h1M4 19.5h1M5 19.5h1M6 19.5h1M14 19.5h1M15 19.5h1M16 19.5h1M18 19.5h1M20 19.5h1M3 20.5h1M4 20.5h1M5 20.5h1M6 20.5h1M7 20.5h1M8 20.5h1M9 20.5h1M10 20.5h1M11 20.5h1M12 20.5h1M13 20.5h1M14 20.5h1M15 20.5h1M16 20.5h1M4 22.5h1M5 22.5h1M6 22.5h1M7 22.5h1M8 22.5h1M9 22.5h1M10 22.5h1M11 22.5h1M12 22.5h1M13 22.5h1M14 22.5h1M15 22.5h1M16 22.5h1'/%3E%3Cpath stroke='%237b7d75' d='M6 16.5h1M7 16.5h1M8 16.5h1M9 16.5h1M10 16.5h1M11 16.5h1M12 16.5h1M13 16.5h1M14 16.5h1M15 16.5h1M2 20.5h1M2 21.5h1M4 21.5h1M5 21.5h1M6 21.5h1M7 21.5h1M8 21.5h1M9 21.5h1M12 21.5h1M13 21.5h1M14 21.5h1M15 21.5h1M16 21.5h1M17 21.5h1M6 25.5h1M7 25.5h1M14 25.5h1M15 25.5h1'/%3E%3Cpath stroke='%23a6a89e' d='M17 17.5h1M17 18.5h1M8 19.5h1M9 19.5h1M10 19.5h1M11 19.5h1M12 19.5h1M17 19.5h1M17 20.5h1M3 21.5h1M17 22.5h1M5 23.5h1M6 23.5h1M7 23.5h1M8 23.5h1M9 23.5h1M10 23.5h1M11 23.5h1M12 23.5h1M13 23.5h1M14 23.5h1M15 23.5h1M16 23.5h1M6 24.5h1M7 24.5h1M14 24.5h1M15 24.5h1'/%3E%3Cpath stroke='%232b2f36' d='M7 18.5h1M9 18.5h1M11 18.5h1M13 18.5h1M7 19.5h1M13 19.5h1'/%3E%3Cpath stroke='%23f04848' d='M8 18.5h1'/%3E%3Cpath stroke='%234a90e2' d='M10 18.5h1'/%3E%3Cpath stroke='%23f2c14e' d='M12 18.5h1M10 21.5h1M11 21.5h1'/%3E%3C/g%3E%3C/g%3E%3C/g%3E%3C/svg%3E"
 let pixelOrbitImg=null,pixelOrbitReady=false,pixelOrbitStage=null
 function ensurePixelOrbitImage(){
  if(pixelOrbitImg||typeof Image!=='function')return pixelOrbitImg
  const img=new Image()
  img.decoding='async'
  img.onload=()=>{
   pixelOrbitReady=true
   if(cfg.bgMode==='art'&&cfg.bgPreset==='pixel_cosmos'){
    bgDirty=true;draw(performance.now());notifyGlass(true)
   }
   try{
    document.querySelectorAll('[data-art-wall-proof="pixel_cosmos"]').forEach(t=>paintArtProof(t,'pixel_cosmos'))
   }catch{}
  }
  img.src=PIXEL_ORBIT_URI
  pixelOrbitImg=img
  return img
 }
 function ensurePixelOrbitStage(){
  if(pixelOrbitStage)return pixelOrbitStage
  if(typeof document==='undefined'||!canvas?.parentNode||typeof document.createElement!=='function')return null
  const existing=document.getElementById('pixelOrbitStage')
  if(existing){pixelOrbitStage=existing;return existing}
  const el=document.createElement('div')
  el.id='pixelOrbitStage'
  el.setAttribute('aria-hidden','true')
  el.style.backgroundImage=`url("${PIXEL_ORBIT_URI}")`
  canvas.parentNode.insertBefore(el,canvas)
  pixelOrbitStage=el
  return el
 }
 const isLivePixelOrbit=()=>cfg.bgMode==='art'&&cfg.bgPreset==='pixel_cosmos'&&cfg.bgMotion&&cfg.speed>0&&!isReduced()&&!!ensurePixelOrbitStage()
 function syncPixelOrbitStage(){
  const live=isLivePixelOrbit()
  const el=pixelOrbitStage
  if(!el)return
  el.style.display=live?'block':'none'
  if(live){
   el.style.filter=cfg.bgBlur>0?`blur(${cfg.bgBlur}px)`:''
   el.style.transform=cfg.bgBlur>0?'scale(1.04)':''
  }
 }
 const SOLID_SWATCHES=[
  ['#eae5dc','宣纸素'],
  ['#e1e8e4','天青釉'],
  ['#e5e9ef','冰川雾'],
  ['#ede4e1','藕灰粉'],
  ['#efeeec','皎月霜'],
  ['#e7e4d8','古藤宣'],
  ['#111112','素石墨'],
  ['#121514','苍松墨'],
  ['#121417','沧溟灰'],
  ['#151315','紫檀霭'],
  ['#151413','沉香玄'],
  ['#161617','寒岩灰']
 ]
 const GRADIENT_PRESETS=[
  ['#ece7de','#dbe4e0',135,'松雾宣纸'],
  ['#e6ebf2','#ece6e3',135,'冰岚浅藕'],
  ['#f0eee9','#e1e6e8',150,'霜白远岫'],
  ['#eee4e0','#dfe5e6',125,'暮绢清灰'],
  ['#111214','#17181b',135,'深海石墨'],
  ['#111413','#171817',140,'雨夜苍松'],
  ['#151316','#121417',135,'暮紫沧溟'],
  ['#161514','#121213',145,'沉香墨影']
 ]
 const RAMP_CLASSIC=" .'`^,:;~+-=*x%#@"
 const RAMP_DETAILED=" ·.'`\":;!i><~+_-?1tfjrxnuvczXYUCLQ0O#@"

 const DEFAULTS={
  bgMode:'mineral',      // mineral | solid | gradient | art | image
  bgSolid:'#efe9de',     // custom solid background colour
  bgSolidGlow:true,      // subtle organic mineral sheen over solid colour so glass bends softly
  bgPreset:'pixel_cosmos',
  bgMotion:true,         // animated SVG wallpaper toggle (e.g. pixel_cosmos)
  bgColorA:'#ece3d4',
  bgColorB:'#cfe0d7',
  bgAngle:132,
  bgFit:'cover',
  bgBlur:0,
  bgDim:0,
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
 let w=0,h=0,dpr=1,raf=0,last=0,simTime=0,lastGlassPaint=0,sceneDue=false,scrollGoal=0,mineralKey='',mineralAt=-9,sceneVer=0
 let frameCost=0
 const modalOpen=()=>!!(document.getElementById?.('popup')?.open||document.getElementById?.('markDialog')?.open)
 let pointer={x:.74,y:.28,tx:.74,ty:.28,active:false,energy:0,until:0}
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
    if(typeof p.bgMotion==='boolean')cfg.bgMotion=p.bgMotion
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
   base:'#eae5dc',
   running:[[122,150,140,.08],[172,158,138,.07],[162,150,140,.05],[144,156,142,.06]],
   blocked:[[172,128,120,.08],[170,154,136,.06],[158,148,138,.05],[130,150,142,.05]],
   review:[[176,154,128,.08],[166,150,136,.06],[126,152,142,.06],[168,146,136,.05]],
   accepted:[[124,154,138,.08],[172,158,136,.06],[150,160,138,.06],[164,148,138,.05]],
   requested:[[154,150,142,.06],[172,156,138,.06],[134,152,146,.06],[164,150,140,.05]],
   inkBase:[76,70,62],accent1:[68,100,90],accent2:[124,104,82],accent3:[134,86,78],accent4:[82,106,88],
   veil:'234,229,220'
  },
  cedar:{
   base:'#e1e8e4',
   running:[[104,156,140,.14],[164,174,156,.10],[136,164,156,.09],[174,166,146,.07]],
   blocked:[[168,124,116,.13],[164,156,136,.09],[118,154,142,.09],[158,146,134,.07]],
   review:[[172,154,124,.13],[118,158,144,.10],[162,144,134,.08],[144,162,138,.08]],
   accepted:[[108,156,136,.14],[168,164,142,.09],[140,164,144,.09],[156,144,136,.07]],
   requested:[[132,158,148,.12],[168,160,142,.09],[146,162,146,.09],[156,146,138,.07]],
   inkBase:[50,66,58],accent1:[58,100,86],accent2:[128,106,78],accent3:[136,84,76],accent4:[76,108,84],
   veil:'225,232,228'
  },
  mist:{
   base:'#e5e9ef',
   running:[[112,138,168,.13],[156,168,184,.10],[134,154,168,.09],[166,164,172,.07]],
   blocked:[[166,124,128,.12],[146,154,168,.09],[116,138,162,.09],[158,144,148,.07]],
   review:[[166,154,134,.12],[118,142,166,.10],[150,154,168,.08],[136,154,162,.08]],
   accepted:[[114,150,148,.12],[138,156,174,.10],[146,160,168,.08],[156,150,158,.07]],
   requested:[[132,148,166,.11],[156,164,176,.09],[140,154,168,.09],[154,152,162,.07]],
   inkBase:[54,64,78],accent1:[68,92,118],accent2:[114,104,96],accent3:[136,84,88],accent4:[74,104,102],
   veil:'229,233,239'
  },
  peach:{
   base:'#ede4e1',
   running:[[176,138,136,.12],[184,164,148,.09],[166,136,144,.08],[162,158,148,.07]],
   blocked:[[172,118,116,.13],[178,152,138,.09],[158,128,134,.09],[164,150,142,.07]],
   review:[[178,148,128,.12],[166,134,140,.09],[176,158,140,.08],[158,144,136,.07]],
   accepted:[[138,156,144,.11],[178,154,140,.09],[168,136,144,.08],[166,152,142,.07]],
   requested:[[164,138,136,.10],[178,158,144,.09],[162,136,142,.08],[158,148,140,.07]],
   inkBase:[76,58,56],accent1:[132,82,90],accent2:[134,102,80],accent3:[142,82,78],accent4:[76,104,88],
   veil:'237,228,225'
  },
  ivory:{
   base:'#efeeec',
   running:[[168,168,166,.10],[188,186,182,.08],[156,158,160,.07],[178,176,172,.07]],
   blocked:[[172,138,136,.09],[168,166,164,.07],[158,156,156,.07],[172,170,168,.06]],
   review:[[176,164,146,.09],[166,166,164,.07],[158,160,162,.07],[172,170,168,.06]],
   accepted:[[146,162,152,.09],[168,168,166,.07],[158,160,158,.07],[174,172,170,.06]],
   requested:[[164,164,162,.08],[174,174,172,.07],[158,158,160,.07],[172,170,168,.06]],
   inkBase:[66,66,68],accent1:[76,78,82],accent2:[116,108,98],accent3:[132,86,82],accent4:[78,98,86],
   veil:'239,238,236'
  },
  ember:{
   base:'#0e0d0c',
   running:[[58,54,50,.07],[44,42,40,.05],[50,48,44,.04],[42,40,38,.04]],
   blocked:[[70,52,50,.07],[54,50,46,.05],[46,42,40,.04],[50,48,44,.04]],
   review:[[66,60,50,.07],[52,48,44,.05],[48,46,42,.04],[52,48,44,.04]],
   accepted:[[52,58,52,.07],[54,50,46,.05],[46,44,42,.04],[48,46,42,.04]],
   requested:[[56,52,48,.06],[50,48,44,.05],[44,42,40,.04],[50,48,44,.04]],
   inkBase:[194,190,184],accent1:[182,176,164],accent2:[170,162,152],accent3:[178,150,146],accent4:[156,168,156],
   veil:'10,10,11'
  },
  starry:{
   base:'#0a0a0b',
   running:[[36,36,38,.07],[28,28,30,.05],[40,40,42,.04],[30,30,32,.04]],
   inkBase:[194,194,190],accent1:[208,208,204],accent2:[178,182,180],accent3:[182,156,152],accent4:[164,174,166],
   veil:'10,10,11'
  },
  night:{
   base:'#0b0e0d',
   running:[[44,56,52,.08],[48,54,52,.05],[40,48,46,.05],[44,52,48,.05]],
   blocked:[[68,50,48,.07],[50,54,50,.05],[42,48,46,.04],[44,54,50,.05]],
   review:[[64,58,50,.07],[48,52,48,.05],[42,54,50,.05],[46,52,48,.04]],
   accepted:[[46,60,52,.08],[50,54,50,.05],[44,52,48,.05],[44,50,48,.04]],
   requested:[[48,54,52,.06],[52,54,50,.05],[42,52,50,.05],[46,50,48,.04]],
   inkBase:[190,196,193],accent1:[160,176,168],accent2:[174,168,156],accent3:[178,150,146],accent4:[156,172,160],
   veil:'10,12,11'
  },
  slate:{
   base:'#0b0d10',
   running:[[46,54,66,.08],[50,54,62,.05],[40,48,58,.05],[46,52,60,.05]],
   blocked:[[68,50,54,.07],[50,54,62,.05],[42,48,56,.04],[46,50,58,.04]],
   review:[[62,58,52,.07],[46,54,64,.05],[44,50,58,.05],[48,52,58,.04]],
   accepted:[[46,58,60,.07],[48,54,64,.05],[44,50,60,.05],[48,52,58,.04]],
   requested:[[48,56,64,.06],[50,54,60,.05],[42,48,58,.05],[46,50,58,.04]],
   inkBase:[190,194,200],accent1:[164,174,186],accent2:[174,170,162],accent3:[180,152,154],accent4:[156,172,172],
   veil:'10,11,14'
  },
  plum:{
   base:'#0e0c0e',
   running:[[60,50,62,.08],[52,48,56,.05],[56,50,56,.05],[48,44,52,.04]],
   blocked:[[70,50,54,.07],[56,50,58,.05],[50,46,54,.04],[52,48,52,.04]],
   review:[[66,58,52,.07],[58,50,60,.05],[52,48,56,.05],[54,50,54,.04]],
   accepted:[[52,60,56,.07],[56,50,58,.05],[50,48,56,.05],[52,48,52,.04]],
   requested:[[56,50,58,.06],[52,48,56,.05],[48,44,52,.04],[50,46,52,.04]],
   inkBase:[196,192,195],accent1:[178,168,177],accent2:[178,170,162],accent3:[182,152,154],accent4:[160,172,164],
   veil:'12,10,12'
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
  const minDim=Math.min(tw,th),maxDim=Math.max(tw,th)
  if(preset==='pixel_cosmos'){
   // 像素星宇 — Authentic animated pixel-orbit space SVG (from T3 Pixel Orbit Glass)
   const img=ensurePixelOrbitImage()
   if(img&&pixelOrbitReady&&img.naturalWidth>0&&img.naturalHeight>0){
    g.fillStyle='#0a0a0b';g.fillRect(0,0,tw,th)
    const iw=img.naturalWidth||320,ih=img.naturalHeight||180
    const k=Math.max(tw/iw,th/ih)
    const dw=iw*k,dh=ih*k,dx=(tw-dw)/2,dy=(th-dh)/2
    g.save()
    g.imageSmoothingEnabled=false
    g.drawImage(img,dx,dy,dw,dh)
    g.restore()
    return
   }
   // Fallback crisp retro 8-bit pixel cosmos (instant before SVG image decode / headless Node tests)
   g.fillStyle=dark?'#0c0c0e':'#eae7e0';g.fillRect(0,0,tw,th)
   const px=Math.max(2,Math.round(Math.min(tw,th*1.45)/148))
   const snap=v=>Math.round(v/px)*px
   const dot=(x,y,c,w1=1,h1=1)=>{g.fillStyle=c;g.fillRect(snap(x),snap(y),w1*px,h1*px)}
   const sprite=(ox,oy,rows,pal,s=1)=>{
    const sx=snap(ox),sy=snap(oy),u=px*s
    for(let r=0;r<rows.length;r++){
     const line=rows[r]
     for(let c=0;c<line.length;c++){
      const col=pal[line[c]]
      if(col){g.fillStyle=col;g.fillRect(sx+c*u,sy+r*u,u,u)}
     }
    }
   }
   // Subtle pixel starfield & sparse 4-point plus stars
   const starCols=dark
    ?['rgba(220,218,210,.32)','rgba(176,184,196,.28)','rgba(196,178,186,.26)','rgba(206,198,166,.30)']
    :['rgba(92,96,104,.24)','rgba(116,102,118,.22)','rgba(112,102,84,.24)','rgba(84,104,116,.24)']
   for(let i=0;i<84;i++){
    const sx=h2(i+3,1.9)*tw, sy=h2(i+3,5.3)*th
    dot(sx,sy,starCols[i%starCols.length],1,1)
   }
   const plusCols=dark?['#c4ba92','#88a4b8','#b896a4','#b6b6b2']:['#8d7c54','#567388','#8c6374','#6e6e6a']
   const plusPos=[[.28,.12],[.74,.17],[.47,.88],[.92,.58],[.34,.66],[.62,.24],[.09,.82],[.82,.42]]
   for(let i=0;i<plusPos.length;i++){
    const [fx,fy]=plusPos[i], col=plusCols[i%plusCols.length], cx=snap(tw*fx), cy=snap(th*fy)
    const arm=i<3?2:1
    g.fillStyle=col
    g.fillRect(cx,cy-arm*px,px,(arm*2+1)*px)
    g.fillRect(cx-arm*px,cy,(arm*2+1)*px,px)
   }
   // 1) Pixel Ringed Saturn (upper-left)
   const satX=tw*.14, satY=th*.24, satR=Math.max(7,Math.round(minDim*.068/px))
   const satBands=dark?['#9a89b8','#7d6e9a','#655a7e','#4e4664']:['#9e8eb8','#8778a3','#72658d','#5e5375']
   const ringBack=dark?'#8e7898':'#9c85a6', ringFront=dark?'#c48e86':'#b87c74', ringHi=dark?'#d4b29a':'#c9a084'
   // Back ring half
   for(let dx=-satR*2;dx<=satR*2;dx++){
    const dy=Math.round(-dx*.34-Math.sqrt(Math.max(0,1-(dx/(satR*2))**2))*satR*.32)
    if(Math.abs(dx)>satR*.72){
     dot(satX+dx*px,satY+dy*px,ringBack,1,1)
     dot(satX+dx*px,satY+(dy+1)*px,ringBack,1,1)
    }
   }
   // Planet body with banded shading
   for(let dy=-satR;dy<=satR;dy++)for(let dx=-satR;dx<=satR;dx++){
    if(dx*dx+dy*dy>satR*satR)continue
    const light=(dx*.55+dy*.45)/satR
    const band=Math.floor((dy+satR)/(satR*2)*4+Math.sin(dx*.22)*.25)
    const ci=Math.max(0,Math.min(3,Math.round(band*.45+(light+.6)*1.4)))
    dot(satX+dx*px,satY+dy*px,satBands[ci],1,1)
   }
   // Front ring half crossing Saturn
   for(let dx=-satR*2;dx<=satR*2;dx++){
    const dy=Math.round(-dx*.34+Math.sqrt(Math.max(0,1-(dx/(satR*2))**2))*satR*.34)
    dot(satX+dx*px,satY+dy*px,Math.abs(dx)<satR*.9?ringHi:ringFront,1,1)
    dot(satX+dx*px,satY+(dy+1)*px,ringFront,1,1)
   }
   // 2) Pixel Moon with craters (lower-right)
   const mX=tw*.84, mY=th*.74, mR=Math.max(6,Math.round(minDim*.052/px))
   const mCols=dark?['#9ab0be','#7d94a3','#627786','#4b5d6b']:['#8fa5b5','#778e9e','#627786','#4e606e']
   for(let dy=-mR;dy<=mR;dy++)for(let dx=-mR;dx<=mR;dx++){
    if(dx*dx+dy*dy>mR*mR)continue
    const shade=(dx*.55+dy*.5)/mR
    const crater=((dx+mR*.3)**2+(dy+mR*.2)**2<mR*mR*.08)||((dx-mR*.22)**2+(dy-mR*.28)**2<mR*mR*.055)
    const ci=crater?3:Math.max(0,Math.min(3,Math.floor((shade+1)*1.7)))
    dot(mX+dx*px,mY+dy*px,mCols[ci],1,1)
   }
   // 3) Pixel Asteroid (upper-right)
   const aRows=[
    '..111..',
    '.12211.',
    '1232110',
    '1221100',
    '.11100.',
    '..000..'
   ]
   sprite(tw*.68,th*.28,aRows,dark?{'0':'#4b3d33','1':'#6e5948','2':'#8c725a','3':'#a48970'}:{'0':'#6a584a','1':'#88725e','2':'#a28a74','3':'#b8a18a'},1)
   // 4) Pixel Rocket (top-right)
   const rRows=[
    '...1...',
    '..111..',
    '..121..',
    '.11211.',
    '.11111.',
    '3111113',
    '3311133',
    '3.454.3',
    '...4...'
   ]
   sprite(tw*.87,th*.19,rRows,dark?{'1':'#cfd4da','2':'#7c9cb2','3':'#9c6464','4':'#c48e62','5':'#d8c28a'}:{'1':'#646c76','2':'#567890','3':'#965a5a','4':'#b87c4e','5':'#c9ae6e'},1)
   // 5) Pixel Astronaut (mid-left)
   const uRows=[
    '..1111..',
    '.122221.',
    '.123321.',
    '..1111..',
    '4111111.',
    '4115511.',
    '.111111.',
    '..11.11.',
    '..1...1.'
   ]
   sprite(tw*.14,th*.49,uRows,dark?{'1':'#d2d4d0','2':'#282a30','3':'#4b5260','4':'#a87058','5':'#8c96a4'}:{'1':'#60646c','2':'#2c3038','3':'#626c7c','4':'#a66c52','5':'#8a929e'},1)
   return
  }
  if(preset==='pixel_cloud'){
   // 像素云岛 — Quiet retro pixel clouds & floating horizon island
   const sky=g.createLinearGradient(0,0,0,th)
   if(dark){sky.addColorStop(0,'#0e1014');sky.addColorStop(.62,'#15181e');sky.addColorStop(1,'#181b20')}
   else{sky.addColorStop(0,'#e2e8ee');sky.addColorStop(.62,'#eaece9');sky.addColorStop(1,'#eeeae2')}
   g.fillStyle=sky;g.fillRect(0,0,tw,th)
   const px=Math.max(2,Math.round(Math.min(tw,th*1.45)/140))
   const snap=v=>Math.round(v/px)*px
   const box=(x,y,w1,h1,c)=>{g.fillStyle=c;g.fillRect(snap(x),snap(y),w1*px,h1*px)}
   // Pixel moon / sun
   const sunX=tw*.74, sunY=th*.23, sunR=Math.max(5,Math.round(minDim*.046/px))
   for(let dy=-sunR;dy<=sunR;dy++)for(let dx=-sunR;dx<=sunR;dx++){
    if(dx*dx+dy*dy>sunR*sunR)continue
    box(sunX+dx*px,sunY+dy*px,1,1,dark?'rgba(218,220,214,.42)':'rgba(255,252,244,.82)')
   }
   // Layered pixel clouds
   const cloudDefs=[
    [.14,.32,16,dark?'rgba(148,158,172,.14)':'rgba(255,255,255,.52)'],
    [.56,.26,12,dark?'rgba(148,158,172,.12)':'rgba(255,255,255,.46)'],
    [.78,.48,18,dark?'rgba(140,150,164,.16)':'rgba(255,255,255,.56)'],
    [.24,.72,22,dark?'rgba(130,142,156,.18)':'rgba(255,255,255,.60)'],
    [.62,.78,20,dark?'rgba(126,136,150,.15)':'rgba(255,255,255,.50)']
   ]
   for(const [fx,fy,w0,col] of cloudDefs){
    const cx=tw*fx, cy=th*fy
    box(cx-w0*.5*px,cy,w0,3,col)
    box(cx-w0*.35*px,cy-2*px,Math.round(w0*.65),2,col)
    box(cx-w0*.15*px,cy-4*px,Math.round(w0*.34),2,col)
   }
   // Minimalist pixel floating island silhouette
   const ix=tw*.74, iy=th*.64
   box(ix-9*px,iy,18,2,dark?'#56665e':'#7a8e82')
   box(ix-7*px,iy+2*px,14,2,dark?'#3d4448':'#8c8478')
   box(ix-4*px,iy+4*px,8,2,dark?'#2c3236':'#787066')
   box(ix-2*px,iy+6*px,4,2,dark?'#22262a':'#686058')
   // Tiny pixel tree / spire
   box(ix+2*px,iy-4*px,2,4,dark?'#6e7c74':'#687c70')
   box(ix+1*px,iy-6*px,4,2,dark?'#7e8e84':'#788c7e')
   return
  }
  if(preset==='mountains'){
   // 烟岚叠嶂 — Song-dynasty misty ink mountain scroll (zero jagged triangles)
   const sky=g.createLinearGradient(0,0,0,th)
   if(dark){sky.addColorStop(0,'#0e1114');sky.addColorStop(.52,'#14191e');sky.addColorStop(1,'#0d0f12')}
   else{sky.addColorStop(0,'#ede9e0');sky.addColorStop(.48,'#e4e8e6');sky.addColorStop(1,'#e9e5dc')}
   g.fillStyle=sky;g.fillRect(0,0,tw,th)
   const halo=g.createRadialGradient(tw*.74,th*.22,0,tw*.74,th*.22,maxDim*.42)
   halo.addColorStop(0,dark?'rgba(218,222,228,.12)':'rgba(255,252,244,.68)')
   halo.addColorStop(.45,dark?'rgba(148,172,188,.05)':'rgba(216,226,224,.24)')
   halo.addColorStop(1,'rgba(0,0,0,0)')
   g.fillStyle=halo;g.fillRect(0,0,tw,th)
   const ridges=dark?[
    {y:.42,amp:.09,s:.8,ph:1.1,top:'rgba(92,114,126,.22)',bot:'rgba(14,17,20,0)'},
    {y:.53,amp:.11,s:1.2,ph:2.7,top:'rgba(64,86,96,.30)',bot:'rgba(14,17,20,0)'},
    {y:.65,amp:.085,s:1.5,ph:4.4,top:'rgba(44,58,66,.46)',bot:'rgba(12,14,17,.08)'},
    {y:.78,amp:.065,s:1.9,ph:6.1,top:'rgba(24,30,35,.72)',bot:'rgba(12,14,17,.42)'}
   ]:[
    {y:.42,amp:.09,s:.8,ph:1.1,top:'rgba(138,156,154,.24)',bot:'rgba(234,230,222,0)'},
    {y:.53,amp:.11,s:1.2,ph:2.7,top:'rgba(110,132,128,.28)',bot:'rgba(234,230,222,0)'},
    {y:.65,amp:.085,s:1.5,ph:4.4,top:'rgba(86,106,102,.32)',bot:'rgba(234,230,222,0)'},
    {y:.78,amp:.065,s:1.9,ph:6.1,top:'rgba(66,82,78,.36)',bot:'rgba(234,230,222,.06)'}
   ]
   const step=Math.max(4,Math.round(tw/120))
   for(const r of ridges){
    g.beginPath();g.moveTo(0,th)
    for(let x=0;x<=tw+step;x+=step){
     const u=x/Math.max(1,tw)
     const bell=Math.sin(u*Math.PI)*.45+.55
     const h=(Math.sin(u*4.2*r.s+r.ph)*.56+Math.sin(u*8.6*r.s-r.ph*.7)*.28+Math.cos(u*15.2*r.s+r.ph*1.3)*.16)*th*r.amp*bell
     g.lineTo(x,th*r.y-h)
    }
    g.lineTo(tw,th);g.closePath()
    const lg=g.createLinearGradient(0,th*(r.y-r.amp),0,th*Math.min(1,r.y+.34))
    lg.addColorStop(0,r.top);lg.addColorStop(.72,r.bot);lg.addColorStop(1,r.bot)
    g.fillStyle=lg;g.fill()
    // Valley mist veil between layers
    const mist=g.createLinearGradient(0,th*(r.y+.03),0,th*(r.y+.18))
    mist.addColorStop(0,'rgba(0,0,0,0)')
    mist.addColorStop(.5,dark?'rgba(18,22,26,.22)':'rgba(242,239,232,.46)')
    mist.addColorStop(1,'rgba(0,0,0,0)')
    g.fillStyle=mist;g.fillRect(0,th*(r.y+.03),tw,th*.15)
   }
   return
  }
  if(preset==='silk'){
   // 素绢流光 — Layered gossamer silk lightfolds with fine specular edges
   const bg=g.createLinearGradient(0,0,tw,th)
   if(dark){bg.addColorStop(0,'#111216');bg.addColorStop(.5,'#151419');bg.addColorStop(1,'#0f1113')}
   else{bg.addColorStop(0,'#efece6');bg.addColorStop(.5,'#e8eae9');bg.addColorStop(1,'#ece6e3')}
   g.fillStyle=bg;g.fillRect(0,0,tw,th)
   const bands=dark?[
    {y:.26,a:.12,c:[168,184,204],edge:.16,p:.3},
    {y:.48,a:.14,c:[186,176,192],edge:.14,p:1.8},
    {y:.68,a:.11,c:[146,174,166],edge:.13,p:3.4}
   ]:[
    {y:.26,a:.13,c:[120,146,162],edge:.22,p:.3},
    {y:.48,a:.15,c:[152,134,142],edge:.20,p:1.8},
    {y:.68,a:.12,c:[118,148,138],edge:.18,p:3.4}
   ]
   const step=Math.max(4,Math.round(tw/96))
   for(const b of bands){
    for(let k=0;k<7;k++){
     const spread=(k-3)*.024, alpha=(1-Math.abs(k-3)/4.2)*b.a
     g.beginPath()
     for(let x=0;x<=tw+step;x+=step){
      const u=x/Math.max(1,tw)
      const y=th*(b.y+spread)+Math.sin(u*Math.PI*1.8+b.p+k*.12)*th*.09+Math.cos(u*Math.PI*3.1-b.p)*th*.035
      if(x===0)g.moveTo(x,y);else g.lineTo(x,y)
     }
     g.lineWidth=Math.max(8,th*.055*(1-Math.abs(k-3)*.12))
     g.strokeStyle=`rgba(${b.c[0]},${b.c[1]},${b.c[2]},${(alpha*.48).toFixed(3)})`
     g.stroke()
    }
    // Gossamer edge highlight
    g.beginPath()
    for(let x=0;x<=tw+step;x+=step){
     const u=x/Math.max(1,tw)
     const y=th*b.y+Math.sin(u*Math.PI*1.8+b.p)*th*.09+Math.cos(u*Math.PI*3.1-b.p)*th*.035
     if(x===0)g.moveTo(x,y);else g.lineTo(x,y)
    }
    g.lineWidth=1.1
    g.strokeStyle=dark?`rgba(238,240,244,${b.edge})`:`rgba(255,255,255,${b.edge*2.1})`
    g.stroke()
   }
   return
  }
  if(preset==='horizon'){
   // 沧海月晕 — Minimalist lunar/dawn horizon over calm water
   const hy=th*.56
   const sky=g.createLinearGradient(0,0,0,hy)
   if(dark){sky.addColorStop(0,'#0d1016');sky.addColorStop(.68,'#141922');sky.addColorStop(1,'#1c232d')}
   else{sky.addColorStop(0,'#e2e8ee');sky.addColorStop(.65,'#eaece9');sky.addColorStop(1,'#f1ece2')}
   g.fillStyle=sky;g.fillRect(0,0,tw,hy+1)
   const sea=g.createLinearGradient(0,hy,0,th)
   if(dark){sea.addColorStop(0,'#171e26');sea.addColorStop(.45,'#11151b');sea.addColorStop(1,'#0c0e12')}
   else{sea.addColorStop(0,'#dde4e8');sea.addColorStop(.45,'#e3e7e6');sea.addColorStop(1,'#ebe7df')}
   g.fillStyle=sea;g.fillRect(0,hy,tw,th-hy)
   // Soft lunar halo & orb
   const mx=tw*.64, my=hy-th*.17, mr=minDim*.068
   const glow=g.createRadialGradient(mx,my,mr*.3,mx,my,maxDim*.34)
   glow.addColorStop(0,dark?'rgba(232,236,242,.26)':'rgba(255,253,246,.82)')
   glow.addColorStop(.35,dark?'rgba(164,186,208,.09)':'rgba(232,226,214,.32)')
   glow.addColorStop(1,'rgba(0,0,0,0)')
   g.fillStyle=glow;g.fillRect(0,0,tw,hy)
   const orb=g.createRadialGradient(mx-mr*.2,my-mr*.2,0,mx,my,mr)
   orb.addColorStop(0,dark?'rgba(244,245,242,.72)':'rgba(255,254,250,.96)')
   orb.addColorStop(.82,dark?'rgba(218,224,230,.46)':'rgba(248,244,234,.68)')
   orb.addColorStop(1,'rgba(255,255,255,0)')
   g.fillStyle=orb;g.beginPath();g.arc(mx,my,mr,0,Math.PI*2);g.fill()
   // Quiet horizon seam
   const seam=g.createLinearGradient(0,hy,tw,hy)
   seam.addColorStop(0,'rgba(255,255,255,0)')
   seam.addColorStop(.64,dark?'rgba(220,228,238,.20)':'rgba(255,255,255,.72)')
   seam.addColorStop(1,'rgba(255,255,255,0)')
   g.fillStyle=seam;g.fillRect(0,hy-.5,tw,1.2)
   // Soft shimmering reflection on water
   for(let i=0;i<26;i++){
    const f=i/26, ry=hy+4+f*f*(th-hy-8)
    const rw=mr*(1.1+f*2.8)*(.55+.45*Math.sin(i*2.3))
    const rx=mx+Math.sin(i*4.1)*mr*.35*f
    g.fillStyle=dark?`rgba(216,226,238,${(.18*(1-f*.82)).toFixed(3)})`:`rgba(255,253,248,${(.56*(1-f*.78)).toFixed(3)})`
    g.fillRect(rx-rw*.5,ry,rw,Math.max(1,1.5-f*.6))
   }
   return
  }
  if(preset==='zen'){
   // 枯山砂纹 — Kyoto Karesansui raked mineral sand ripples
   g.fillStyle=dark?'#121213':'#ebe7df';g.fillRect(0,0,tw,th)
   const cx=tw*.68, cy=th*.44
   const wash=g.createRadialGradient(cx,cy,0,cx,cy,maxDim*.72)
   wash.addColorStop(0,dark?'rgba(255,255,255,.045)':'rgba(255,255,255,.55)')
   wash.addColorStop(1,'rgba(0,0,0,0)')
   g.fillStyle=wash;g.fillRect(0,0,tw,th)
   const pitch=Math.max(8,minDim*.026)
   const maxR=Math.hypot(tw,th)*1.05
   for(let r=pitch*1.6;r<maxR;r+=pitch){
    g.beginPath();g.arc(cx,cy,r,0,Math.PI*2)
    g.lineWidth=1.1
    g.strokeStyle=dark?'rgba(255,255,255,.048)':'rgba(84,78,68,.075)'
    g.stroke()
    g.beginPath();g.arc(cx,cy,r+1.3,0,Math.PI*2)
    g.lineWidth=.8
    g.strokeStyle=dark?'rgba(0,0,0,.22)':'rgba(255,255,255,.45)'
    g.stroke()
   }
   // Quiet stone focal silhouette
   const sr=minDim*.065
   const stone=g.createRadialGradient(cx-sr*.25,cy-sr*.25,sr*.1,cx,cy,sr*1.15)
   stone.addColorStop(0,dark?'rgba(56,56,58,.9)':'rgba(154,148,138,.42)')
   stone.addColorStop(1,dark?'rgba(18,18,19,0)':'rgba(235,231,223,0)')
   g.fillStyle=stone;g.beginPath();g.arc(cx,cy,sr*1.15,0,Math.PI*2);g.fill()
   return
  }
  if(preset==='prism'){
   // 棱镜晨曦 — Soft optical caustic dispersion beams (native Liquid Glass harmony)
   const bg=g.createLinearGradient(0,0,tw,th)
   if(dark){bg.addColorStop(0,'#0f1013');bg.addColorStop(.5,'#131418');bg.addColorStop(1,'#101114')}
   else{bg.addColorStop(0,'#ecebe8');bg.addColorStop(.5,'#eaedf0');bg.addColorStop(1,'#eeeae5')}
   g.fillStyle=bg;g.fillRect(0,0,tw,th)
   const rays=dark?[
    [.18,.12,[166,188,214,.14]],[.44,.22,[198,186,210,.11]],[.68,.30,[162,194,184,.12]],[.82,.56,[210,192,168,.10]]
   ]:[
    [.18,.12,[140,170,202,.18]],[.44,.22,[188,164,186,.15]],[.68,.30,[138,176,164,.16]],[.82,.56,[198,176,144,.15]]
   ]
   for(const [fx,wFrac,[R,G,B,A]] of rays){
    const x0=tw*fx, bw=tw*wFrac
    const rg=g.createLinearGradient(x0,0,x0+tw*.26,th)
    rg.addColorStop(0,'rgba(0,0,0,0)')
    rg.addColorStop(.32,`rgba(${R},${G},${B},${A})`)
    rg.addColorStop(.68,`rgba(${R},${G},${B},${(A*.55).toFixed(3)})`)
    rg.addColorStop(1,'rgba(0,0,0,0)')
    g.fillStyle=rg
    g.beginPath()
    g.moveTo(x0-bw*.4,0);g.lineTo(x0+bw*.6,0)
    g.lineTo(x0+tw*.28+bw*.7,th);g.lineTo(x0+tw*.28-bw*.3,th)
    g.closePath();g.fill()
   }
   const caustic=g.createRadialGradient(tw*.56,th*.44,0,tw*.56,th*.44,maxDim*.42)
   caustic.addColorStop(0,dark?'rgba(236,240,246,.075)':'rgba(255,255,255,.52)')
   caustic.addColorStop(1,'rgba(0,0,0,0)')
   g.fillStyle=caustic;g.fillRect(0,0,tw,th)
   return
  }
  // 洒金宣墨 (washi) — Fine handmade washi fibers, muted sumi cloud & subtle gold/silver leaf specks
  g.fillStyle=dark?'#121213':'#ece7de';g.fillRect(0,0,tw,th)
  const clouds=dark?[
   [.24,.28,[74,78,82,.22]],[.76,.32,[88,82,74,.18]],[.58,.74,[66,76,74,.18]]
  ]:[
   [.24,.28,[196,188,174,.22]],[.76,.32,[174,186,182,.18]],[.58,.74,[194,182,172,.18]]
  ]
  for(const [fx,fy,[R,G,B,A]] of clouds){
   const r=maxDim*.48
   const cg=g.createRadialGradient(tw*fx,th*fy,0,tw*fx,th*fy,r)
   cg.addColorStop(0,`rgba(${R},${G},${B},${A})`);cg.addColorStop(1,'rgba(0,0,0,0)')
   g.fillStyle=cg;g.fillRect(0,0,tw,th)
  }
  g.lineWidth=.7
  for(let i=0;i<72;i++){
   const x=h2(i,2.1)*tw, y=h2(i,4.3)*th, len=14+h2(i,6.7)*34, ang=h2(i,8.9)*Math.PI
   g.strokeStyle=dark?'rgba(232,228,220,.032)':'rgba(92,84,74,.045)'
   g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(x+Math.cos(ang)*len*.5+4,y+Math.sin(ang)*len*.5-3,x+Math.cos(ang)*len,y+Math.sin(ang)*len);g.stroke()
  }
  for(let i=0;i<28;i++){
   const x=h2(i+90,1.3)*tw, y=h2(i+90,5.1)*th, s=1+h2(i+90,9.2)*2.1
   g.fillStyle=dark?'rgba(218,204,174,.20)':'rgba(166,142,102,.22)'
   g.save();g.translate(x,y);g.rotate(h2(i,7.7)*Math.PI);g.fillRect(-s*.5,-s*.35,s,s*.7);g.restore()
  }
 }
 function paintArtProof(tile,preset){
  const g=tile?.getContext?.('2d')
  if(!g)return
  const dark=DARK_THEMES.includes(document.documentElement.dataset.theme||'paper')
  g.save()
  paintArtPreset(g,tile.width,tile.height,preset,dark)
  g.restore()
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
  if(cfg.bgMode!=='mineral'&&cfg.bgMode!=='solid'&&cfg.bgDim>0&&!isLivePixelOrbit()){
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
  }else if(!proof&&isLivePixelOrbit()){
   if(bgDirty)rebuildBackground()
   targetCtx.clearRect(0,0,tw,th)
   if(cfg.bgDim>0){
    targetCtx.fillStyle=`rgba(${set.veil},${(cfg.bgDim/100).toFixed(3)})`
    targetCtx.fillRect(0,0,tw,th)
   }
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
  const [artCx,anchorY,artRad]=studyFrame(subject,tw,th,proof)
  const artCy=anchorY-(responsive?scrollFrac*Math.min(32,th*.047):0)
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
  syncPixelOrbitStage()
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
 // Input runs on display time; ambient drift can sleep between paints.
 // Use measured work, not the display refresh rate, to back off on CPU.
 const cadence=active=>active?Math.max(16,frameCost*4):Math.max(cfg.speed>=2?56:coarsePtr.matches?165:82,frameCost*8)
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
  if(!sceneDue&&typeof Glass!=='undefined'&&Glass.reassembling?.()){
   last=ts;enqueue();return
  }
  const tracking=cfg.reactive&&cfg.speed>0&&Math.abs(scrollGoal-scrollFrac)>.001
  const elapsed=Math.max(0,ts-last)
  if(pointer.active&&ts>=pointer.until)pointer.active=false
  const activeMotion=engaged()
  const live=tracking||activeMotion&&(pointer.active||pointer.energy>.50||ripples.some(r=>r.a>.50))
  const shouldAnimate=tracking||cfg.asciiEnabled&&cfg.speed>0||cfg.bgMode==='mineral'&&cfg.speed>0||activeMotion
  if(!shouldAnimate&&!sceneDue)return
  // Spend at most roughly one eighth of the measured CPU budget on idle motion.
  // User edits and task transitions still get an immediate paint via sceneDue.
  const interval=live?cadence(true):activeMotion?Math.max(38,frameCost*6):cadence(false)
  if(sceneDue||elapsed>=interval){
   const dt=Math.min(240,elapsed)
   const changedTask=sceneDue;sceneDue=false
   last=ts
   simTime+=dt*.001*cfg.speed
   scrollFrac=tracking?scrollFrac+(scrollGoal-scrollFrac)*(1-Math.exp(-dt/58)):scrollGoal
   const pursuit=1-Math.pow(.9,dt/44)
   pointer.x+=(pointer.tx-pointer.x)*pursuit
   pointer.y+=(pointer.ty-pointer.y)*pursuit
   pointer.energy=Math.max(0,pointer.energy-(pointer.active?.003:.024)*(dt/16))
   for(let i=ripples.length-1;i>=0;i--){
    ripples[i].r+=dt*.40;ripples[i].a*=Math.pow(.93,dt/44)
    if(ripples[i].a<.02||ripples[i].r>Math.max(w,h)*.72)ripples.splice(i,1)
   }
   draw(ts)
   const idleGlass=Math.max(coarsePtr.matches?220:140,frameCost*10)
   if(changedTask||ts-lastGlassPaint>(live?71:activeMotion?158:idleGlass)){
    lastGlassPaint=ts
    notifyGlass(false,activeMotion&&!changedTask?{x:pointer.tx*w,y:pointer.ty*h,pointer:pointer.energy>.04,ripples}:null)
   }
  }
  if(shouldAnimate)enqueue(last+(tracking||activeMotion?interval:cadence(false)))
 }

 function wake(){
  if(document.hidden||isReduced()||modalOpen()||(!sceneDue&&!cfg.speed)){rest();return}
  if(raf)return
  if(!pendingWake)last=performance.now()
  enqueue(!sceneDue&&pendingWake?last+cadence(engaged()):0)
 }
 // The backdrop is the same canvas the glass samples. Blend two poses
 // by travel, not by a timer on release. Only generated artwork is copied;
 // no DOM, text or message images enter these temporary surfaces.
 let crossing=null,blendFrame=0
 function travel(id,phase,amount){
  if(!id||!ctx||!canvas.width||document.hidden||isReduced()||!cfg.speed||!cfg.reactive)return
  if(crossing?.id!==id){
   const prior=crossing?.prior||document.createElement('canvas')
   if(!crossing){
    prior.width=canvas.width;prior.height=canvas.height
    prior.getContext('2d').drawImage(canvas,0,0)
   }
   const next=document.createElement('canvas')
   next.width=canvas.width;next.height=canvas.height
   const g=next.getContext('2d'),origin=taskKey,oldTone=tone
   try{
    taskKey=id;tone=phase
    g.setTransform(dpr,0,0,dpr,0,0)
    paintField(g,w,h,simTime)
   }finally{taskKey=origin;tone=oldTone}
   crossing={id,phase,prior,next}
  }
  crossing.amount=Math.max(0,Math.min(1,amount))
  if(!blendFrame)blendFrame=requestAnimationFrame(()=>{
   blendFrame=0
   if(!crossing||document.hidden||isReduced())return
   const {amount:a,prior,next}=crossing
   ctx.save();ctx.setTransform(1,0,0,1,0,0)
   ctx.drawImage(prior,0,0)
   ctx.globalAlpha=a*a*(3-2*a)
   ctx.drawImage(next,0,0)
   ctx.restore();sceneVer++
  })
 }
 function finishTravel(id){
  if(blendFrame)cancelAnimationFrame(blendFrame)
  blendFrame=0
  if(!crossing)return
  const {prior,next,phase,id:target}=crossing
  crossing=null
  if(prior.width!==canvas.width||prior.height!==canvas.height||document.hidden||isReduced())return
  ctx.drawImage(id===target?next:prior,0,0)
  sceneVer++
  if(id===target)setTask(id,phase,true)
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
   if(['bgMode','bgSolid','bgSolidGlow','bgPreset','bgMotion','bgColorA','bgColorB','bgAngle','bgFit','bgBlur','bgDim'].includes(k)){needBg=true;needFullGlass=true}
   if(k==='speed'&&cfg.bgMode==='art'&&cfg.bgPreset==='pixel_cosmos'){needBg=true;needFullGlass=true}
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
  return sampleRect(targetCtx,rect.left,rect.top,rect.width,rect.height,0,0,tw,th)
 }
 function sampleRect(targetCtx,left,top,rw,rh,dx,dy,dw,dh){
  if(!canvas||!canvas.width||!canvas.height||!(rw>0&&rh>0&&dw>0&&dh>0))return false
  const x=left*dpr,y=top*dpr,sw=rw*dpr,sh=rh*dpr
  if(x>=canvas.width||y>=canvas.height||x+sw<=0||y+sh<=0)return false
  // Canvas clips a signed source and its destination proportionally. Do
  // not stretch the visible half across the entire lens as it scrolls off.
  const liveOrbit=typeof isLivePixelOrbit==='function'&&isLivePixelOrbit()
  if(x<0||y<0||x+sw>canvas.width||y+sh>canvas.height){
   targetCtx.save()
   targetCtx.fillStyle=liveOrbit?'#0a0a0b':getPalette().set.base
   targetCtx.fillRect(dx,dy,dw,dh)
   targetCtx.restore()
  }
  if(liveOrbit&&typeof bgCache!=='undefined'&&bgCache.width===canvas.width&&bgCache.height===canvas.height){
   targetCtx.drawImage(bgCache,x,y,sw,sh,dx,dy,dw,dh)
  }
  targetCtx.drawImage(canvas,x,y,sw,sh,dx,dy,dw,dh)
  return true
 }

 loadPrefs()
 document.documentElement.dataset.backdrop=cfg.asciiEnabled?effective().style:'none'
 document.documentElement.dataset.glass=cfg.glassClarity
 document.documentElement.dataset.physics=cfg.glassPhysics
 window.addEventListener('pointermove',e=>{
  if(!w||!h||!cfg.speed||!cfg.reactive||isReduced()||document.hidden||e.pointerType==='touch'&&e.buttons)return
  pointer.tx=e.clientX/w;pointer.ty=e.clientY/h;pointer.active=true;pointer.until=performance.now()+92;pointer.energy=1
  wake()
 },{passive:true})
 window.addEventListener('pointerdown',e=>{
  if(!cfg.reactive||e.target.closest('button,input,textarea,select,aside.studio-drawer'))return
  ping(e.clientX,e.clientY)
 },{passive:true})
 window.addEventListener('pointerleave',()=>{pointer.active=false},{passive:true})
 window.addEventListener('scroll',()=>{
  const max=Math.max(1,document.documentElement.scrollHeight-innerHeight)
  scrollGoal=Math.max(0,Math.min(1,scrollY/max))
  if(cfg.reactive&&cfg.speed&&!isReduced()&&!document.hidden&&!modalOpen())enqueue()
  else scrollFrac=scrollGoal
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
  STYLES,SUBJECTS,SUBJECT_GROUPS,THEMES,DARK_THEMES,paintSubjectProof,paintThemeProof,paintArtProof,ART_PRESETS,SOLID_SWATCHES,GRADIENT_PRESETS,CONCRETE_STYLES,hexLuma,resize,
  draw:()=>{bgDirty=true;draw(performance.now());wake()},
  setTone,setTask,travel,finishTravel,reroll,effective,setStyle,getStyle,inkColor,paintProof,setConfig,getConfig,setImageFile,clearImage,resetStudio,ping,sample,sampleRect,wake,version:()=>sceneVer,
  get canvas(){return canvas}
 }
})()
