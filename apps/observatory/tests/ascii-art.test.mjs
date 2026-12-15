import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const ambient=readFileSync(new URL('../src/ambient.js',import.meta.url),'utf8')
const studio=readFileSync(new URL('../src/studio.js',import.meta.url),'utf8')
const prefKey='ke-v1-studio'
const original=['particle','drift','dots','braille','classic','etching','detailed']
const newStyles=['dither','rain','mosaic','signal','loom']
const noop=()=>{}

// Record the actual draw path, including alpha, without a browser or a native font.
function recorder(){
 const events=[]
 const context={
  save:noop,restore:noop,setTransform:noop,clearRect:noop,drawImage:noop,
  createRadialGradient:()=>({addColorStop:noop}),
  getImageData:(x,y,w,h)=>({data:new Uint8ClampedArray(w*h*4).fill(210)})
 }
 for(const key of ['fillRect','fillText','moveTo','lineTo','arc','beginPath','fill','stroke']){
  context[key]=(...args)=>events.push([key,key==='stroke'?context.strokeStyle:context.fillStyle,...args])
 }
 return {events,context,width:186,height:72,getContext:()=>context}
}

function scene(prefs={},theme='night',reduced=true,paintMs=0){
 let time=5
 const store=new Map([[prefKey,JSON.stringify(prefs)]])
 const canvas=recorder(),root={dataset:{theme}},listeners={},frames=[]
 const view={
  window:{addEventListener:(key,fn)=>{listeners[key]=fn}},
  document:{getElementById:()=>canvas,createElement:recorder,documentElement:root,addEventListener:(key,fn)=>{listeners[key]=fn}},
  getComputedStyle:()=>({getPropertyValue:()=>''}),matchMedia:()=>({matches:reduced}),
  innerWidth:390,innerHeight:844,performance:{now:()=>time+=paintMs},
  requestAnimationFrame:fn=>frames.push(fn),cancelAnimationFrame:noop,
  localStorage:{getItem:key=>store.get(key),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}
 }
 const api=runInNewContext(ambient+'\n;Ambient',view)
 const prefsNow=()=>JSON.parse(store.get(prefKey))
 const paint=()=>{
  canvas.events.length=0
  api.draw()
  return canvas.events.filter(([k,ink])=>typeof ink==='string'&&ink.startsWith('rgba(')&&['fillRect','fillText','fill','stroke'].includes(k))
 }
 return {api,prefsNow,paint,canvas,root,frames,listeners,doc:view.document,now:()=>time}
}

test('ASCII: migrate v10, validate ink/scale on read + live change, restore only a complete valid color',()=>{
 const {api,prefsNow,root}=scene({style:'etching',bgMode:'solid',bgSolid:'#222233',seed:71,asciiColor:'#ff0',asciiScale:'5'})
 const cfg=()=>api.getConfig()
 assert.equal(cfg().asciiColor,'auto')
 assert.equal(cfg().asciiScale,1.25)
 assert.equal(cfg().style,'etching')
 api.setConfig({asciiColor:'#Ab234F',asciiScale:2})
 assert.equal(cfg().asciiColor,'#ab234f')
 assert.equal(cfg().asciiScale,1.8)
 api.setConfig({asciiColor:'transparent',asciiScale:-20})
 assert.equal(cfg().asciiColor,'#ab234f')
 assert.equal(cfg().asciiScale,.95)
 api.setConfig({asciiColor:['#123456'],asciiScale:1.324})
 assert.equal(cfg().asciiScale,1.3)
 const reloaded=scene(prefsNow()).api.getConfig()
 assert.equal(reloaded.asciiColor,'#ab234f')
 assert.equal(reloaded.asciiScale,1.3)
 assert.equal(reloaded.seed,71)
 assert.equal(reloaded.bgSolid,'#222233')
 api.setConfig({asciiColor:'auto',asciiEnabled:false})
 assert.equal(root.dataset.backdrop,'none')
 api.resetStudio()
 assert.equal(prefsNow().asciiColor,'auto')
 assert.equal(prefsNow().asciiScale,1.25)
 assert.equal(root.dataset.backdrop,api.effective().style)
})

test('ASCII: all twelve paint paths honor the exact ink, including photo sampling; disable clears the field',()=>{
 for(const theme of ['night','paper','cedar']){
  const {api,paint}=scene({asciiColor:'#12abef',subject:'review'},theme)
  assert.deepEqual(Array.from(api.CONCRETE_STYLES),[...original,...newStyles])
  for(const style of api.CONCRETE_STYLES){
   api.setStyle(style)
   const marks=paint()
   assert.ok(marks.length>5,theme+' '+style)
   assert.ok(marks.every(([,rgb])=>rgb.startsWith('rgba(18,171,239,')),theme+' '+style)
   assert.ok(marks.flat().filter(v=>typeof v==='number').every(Number.isFinite))
  }
  api.setConfig({asciiEnabled:false})
  assert.equal(paint().length,0)
 }
 const {api,paint}=scene({bgMode:'solid',subject:'photo',asciiColor:'#12abef'})
 for(const style of api.CONCRETE_STYLES){
  api.setStyle(style)
  const marks=paint()
  assert.ok(marks.length>0&&marks.every(([,rgb])=>rgb.startsWith('rgba(18,171,239,')),style)
 }
})

test('ASCII: proof sheet uses 12 unique geometries, not 12 colorways, and never enables a disabled scene',()=>{
 const {api,prefsNow,frames}=scene({asciiEnabled:false})
 const before=prefsNow(),n=frames.length,geometry=new Set()
 for(const style of api.CONCRETE_STYLES){
  const tile=recorder()
  api.paintProof(tile,style)
  assert.ok(tile.events.length>5,style)
  if(style==='braille')assert.ok(tile.events.some(([op])=>op==='arc'))
  if(style==='rain')assert.ok(tile.events.some(([op,,ch])=>op==='fillText'&&/[01]/.test(ch)))
  geometry.add(JSON.stringify(tile.events.map(([op,,...args])=>[op,...args])))
 }
 assert.equal(geometry.size,12)
 assert.equal(frames.length,n)
 assert.equal(api.getConfig().asciiEnabled,false)
 assert.deepEqual(prefsNow(),before)
})

test('ASCII: size changes geometry, static mode blocks pointer churn, animation changes marks, auto varies by task',()=>{
 const {api,canvas,paint,listeners,frames}=scene({style:'classic'})
 api.setConfig({asciiScale:.95});paint()
 const small=Number(canvas.context.font.split(' ')[1].replace('px',''))
 api.setConfig({asciiScale:1.8});paint()
 assert.ok(Number(canvas.context.font.split(' ')[1].replace('px',''))>small)
 const count=canvas.events.length,n=frames.length
 listeners.pointermove({clientX:8,clientY:8})
 assert.equal(frames.length,n)
 assert.equal(canvas.events.length,count)
 const animated=scene({style:'rain',subject:'review'},'night',false)
 const initial=animated.paint()
 animated.frames.shift()(10)
 animated.frames.shift()(120)
 assert.notDeepEqual(initial,animated.paint())
 const prior=api.effective().style
 assert.notEqual(api.reroll().style,prior)
 assert.equal(api.getStyle(),'auto')
 const styles=new Set()
 for(let i=0;i<60;i++){
  api.setTask('sample-'+i,'running')
  styles.add(api.effective().style)
 }
 assert.equal(styles.size,8)
 for(const heavy of ['rain','braille','classic','detailed'])assert.equal(styles.has(heavy),false)
})

test('ASCII: Studio input, bad hex, color reset and scale feedback go through the real listeners',()=>{
 const {api}=scene()
 const listeners={},fields={}
 const make=id=>fields['#'+id]={id,value:'',setAttribute(k,v){this[k]=v},getAttribute(k){return this[k]}}
 const picker=make('stInkColor'),hex=make('stInkHex'),err=make('stInkError'),output=make('stAsciiScaleVal')
 const drawer=make('studioDrawer')
 drawer.addEventListener=(k,fn)=>{listeners[k]=fn}
 drawer.querySelector=()=>null
 const doc={addEventListener:(k,fn)=>{listeners[k]=fn}}
 const state={theme:'night'}
 const ui=runInNewContext(studio+'\n;Studio',{document:doc,Ambient:api,state,$:sel=>fields[sel]})
 assert.equal(ui.isOpen(),false)
 const input=(target,value)=>{target.value=value;listeners.input({target})}
 input(hex,'#ABZ')
 assert.equal(err.hidden,false)
 assert.equal(hex['aria-invalid'],'true')
 assert.equal(api.getConfig().asciiColor,'auto')
 input(hex,'aabbCC')
 assert.equal(err.hidden,true)
 assert.equal(picker.value,'#aabbcc')
 input(picker,'#8899aa')
 assert.equal(hex.value,'#8899aa')
 listeners.click({target:{closest:()=>({dataset:{markInk:'auto'}})}})
 assert.equal(api.getConfig().asciiColor,'auto')
 assert.equal(picker.value,api.inkColor())
 input(make('stAsciiScale'),'1.55')
 assert.equal(output.textContent,'155%')
})

test('ASCII: zero speed, reduced motion and hidden documents do no idle painting; resume presents latest state',()=>{
 for(const [speed,reduced] of [[1,true],[0,false]]){
  const {api,frames,canvas,listeners}=scene({style:'rain',speed},'night',reduced)
  const n=canvas.events.length
  listeners.pointermove({clientX:8,clientY:8})
  api.ping(40,40)
  assert.equal(frames.length,0)
  assert.equal(canvas.events.length,n)
 }
 const s=scene({style:'loom'},'night',false)
 s.doc.hidden=true;s.listeners.visibilitychange()
 const before=s.canvas.events.length
 s.api.setTask('another','review',true)
 s.api.setStyle('dither')
 assert.equal(s.canvas.events.length,before)
 s.doc.hidden=false;s.listeners.visibilitychange()
 assert.ok(s.canvas.events.length>before)
 assert.equal(s.api.effective().style,'dither')
})

test('ASCII: slow frames are throttled independently without delaying a coalesced task update',()=>{
 const s=scene({style:'rain'},'night',false,50)
 const before=s.canvas.events.length
 // The setup frame took 50ms. No idle repaint before 400ms, then exactly on budget.
 const start=s.now()
 for(const elapsed of [16,82,120,240,399])s.frames.shift()(start+elapsed)
 assert.equal(s.canvas.events.length,before)
 s.frames.shift()(start+400)
 const painted=s.canvas.events.length
 assert.ok(painted>before)
 s.api.setTask('new-id','review',true)
 s.frames.shift()(start+416)
 assert.ok(s.canvas.events.length>painted)
})

test('Studio: 18 distinct fields, six palette sheets, live custom ink and local storage migration',()=>{
 const {api,paint,prefsNow}=scene({asciiColor:'#cc5501',asciiScale:1.45,subject:'leaf'},'starry')
 const all=Array.from(api.SUBJECT_GROUPS).flatMap(([,items])=>Array.from(items,([key])=>key))
 assert.equal(all.length,18)
 assert.equal(new Set(all).size,18)
 const proofs=new Set(),fields=new Set()
 for(const key of all){
  const tile=recorder()
  api.paintSubjectProof(tile,key)
  const matrix=tile.events.filter(([op])=>op==='fillRect').map(([,ink,...args])=>args)
  assert.ok(matrix.length>10,key+' should have visible coverage')
  proofs.add(JSON.stringify(matrix))
  api.setConfig({style:'mosaic',subject:key})
  assert.equal(api.effective().subject,key)
  const pixels=paint()
  assert.ok(pixels.length>3,key+' should reach main renderer')
  assert.ok(pixels.every(([,ink])=>ink.startsWith('rgba(204,85,1,')),key+' honors custom ink')
  fields.add(JSON.stringify(pixels))
 }
 assert.equal(proofs.size,18)
 assert.equal(fields.size,18)
 const palettes=new Set()
 for(const [key] of api.THEMES){
  const tile=recorder()
  api.paintThemeProof(tile,key)
  palettes.add(tile.events[0][1])
  if(key==='starry'){
   assert.equal(tile.events[0][1],'#0a0a0b')
   assert.ok(tile.events.filter(([op,ink])=>op==='fillRect'&&ink==='#fffdf4').length>=50)
  }
 }
 assert.equal(palettes.size,10)
 assert.deepEqual(Array.from(api.DARK_THEMES),['starry','night','slate','plum','ember'])
 assert.equal(prefsNow().asciiScale,1.45)
 assert.equal(prefsNow().asciiColor,'#cc5501')
})

test('Studio: starry material and physics can be mixed; corrupt preferences fail closed; reset restores v10 defaults',()=>{
 const s=scene({glassPhysics:'starry',subject:'wing',style:'dither'},'paper')
 assert.equal(s.root.dataset.physics,'starry')
 assert.equal(s.root.dataset.theme,'paper')
 assert.equal(s.api.effective().subject,'wing')
 s.api.setConfig({glassPhysics:'jelly'})
 s.root.dataset.theme='starry'
 s.api.draw()
 assert.equal(s.root.dataset.physics,'jelly')
 s.api.setConfig({glassPhysics:'starry',subject:'sand'})
 s.api.setConfig({glassPhysics:'invalid',subject:'bad'})
 const reloaded=scene(s.prefsNow(),'starry')
 assert.equal(reloaded.root.dataset.physics,'starry')
 assert.equal(reloaded.api.effective().subject,'sand')
 reloaded.api.resetStudio()
 assert.equal(reloaded.api.getConfig().glassPhysics,'authentic')
 assert.equal(reloaded.api.getConfig().subject,'auto')
 assert.equal(reloaded.root.dataset.physics,'authentic')
 const invalid=scene({glassPhysics:'galaxy',subject:'bad-shape'})
 assert.equal(invalid.root.dataset.physics,'authentic')
 assert.equal(invalid.api.getConfig().subject,'auto')
})

function studioMarkup(){
 const {api}=scene({subject:'sail',glassPhysics:'starry'},'starry')
 const drawer={addEventListener:noop}
 const doc={addEventListener:noop,body:{classList:{add:noop}}}
 const markup=runInNewContext(studio.replace(' return {open,close,toggle,isOpen,syncLiveReadout,handleImageFile}', ' return {buildMarkup}')+'\n;Studio.buildMarkup()',{
  document:doc,Ambient:api,state:{theme:'starry'},$:sel=>sel==='#studioDrawer'?drawer:null,
  esc:String,asciiBadgeText:()=>'试验',ib:()=>'',icon:()=>'',button:(action,txt,i,cls,value,attrs)=>'<button data-action="'+action+'" data-value="'+value+'" '+attrs+'>'+txt+'</button>'
 })
 return markup
}

test('Studio: optical canvases stay separate from all 48 studio specimens with and without WebGL',()=>{
 const markup=studioMarkup()
 const tiles=Array.from(markup.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g),m=>m[1]).filter(html=>html.includes('<canvas '))
 assert.equal(tiles.length,48)
 // [data-lens] > canvas:not(.tide) is positioned absolutely, and hidden in fallback.
 for(const html of tiles){
  assert.doesNotMatch(html,/^<canvas /,'a preview is being treated as an optical layer')
  assert.match(html,/^<span class="st-sample"[^>]*><canvas [^>]*><\/canvas><\/span><span class="st-caption">[^<]+<\/span>$/)
 }
 const css=readFileSync(new URL('../src/sheets.css',import.meta.url),'utf8')
 assert.match(css,/\.st-art>\.st-sample\{[^}]*grid-area:1\/1/)
 assert.match(css,/\.st-art>\.st-sample\+\.st-caption\{grid-row:2\}/)
 assert.doesNotMatch(css,/\.st-(?:art|tone|study)(?::hover)?\s+canvas\{/)
})

test('Studio: ten studio materials, four physics levels, current family opens first, collapsed previews stay lazy',()=>{
 const markup=studioMarkup()
 assert.equal((markup.match(/data-theme-proof=/g)||[]).length,10)
 assert.equal((markup.match(/data-art-wall-proof=/g)||[]).length,8)
 assert.equal((markup.match(/data-subject-proof=/g)||[]).length,18)
 assert.equal((markup.match(/data-action="studioPhysics"/g)||[]).length,4)
 assert.match(markup,/data-action="studioTheme" data-value="starry"[^>]+aria-pressed="true"/)
 assert.match(markup,/data-action="studioPhysics" data-value="starry"[^>]+aria-pressed="true"/)
 assert.match(markup,/id="stStudies0"[^>]+ hidden>/)
 assert.match(markup,/id="stStudies1"[^>]+ hidden>/)
 assert.doesNotMatch(markup,/id="stStudies2"[^>]+ hidden>/)
 assert.match(markup,/data-action="studioSubject" data-value="sail"[^>]+aria-pressed="true"/)
})

test('Studio: 390 x 844 wave + dots stays visible when stationary; no animation is required to find the crest',()=>{
 const s=scene({style:'dots',subject:'wave',speed:0},'starry',true)
 assert.equal(s.frames.length,0)
 assert.ok(s.paint().length>10,'the old ambient-only wave produced an empty dotted field')
})
