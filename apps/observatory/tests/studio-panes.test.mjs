import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import test from 'node:test'
import assert from 'node:assert/strict'

const studio=readFileSync(new URL('../src/studio.js',import.meta.url),'utf8')
const glass=readFileSync(new URL('../src/glass.js',import.meta.url),'utf8')
const css=readFileSync(new URL('../src/pearl.css',import.meta.url),'utf8')
const source=studio.replace('return {open,close,toggle,isOpen,syncLiveReadout,handleImageFile}', 'return {open,buildMarkup,showPane,paintProofs,preview,close}')
function fixtures(){
 const f={}
 const attrs=new Map()
 const map=(k)=>({
  id:k,dataset:{},isConnected:true,hidden:false,focus(){f.focus=this.id},
  getAttribute(id){return attrs.get(k+id)},
  setAttribute(id,v){attrs.set(k+id,v)},
  removeAttribute(id){attrs.delete(k+id)},addEventListener(){},querySelector(){return null},querySelectorAll(){return []}
 })
 const keys=['tone','glass','wall','ink']
 const panels=keys.map(k=>{const e=map('stPanel-'+k);e.dataset.stPage=k;e.hidden=k!=='tone';return e})
 const choices=keys.map(k=>{const e=map('stTab-'+k);e.dataset.stPane=k;return e})
 const scroll={scrollTop:97}
 const drawer=map('studioDrawer'),themeProof=map('theme'),study=map('study'),art=map('art'),tone=map('tone')
 const openMenus={}
 drawer.querySelectorAll=(q)=>({
  '[data-st-page]':panels,'[data-st-pane]':choices,'[data-theme-proof]':[themeProof],'[data-art-proof]':[art]
 }[q]||[])
 drawer.querySelector=(q)=>({
  '.studio-body':scroll, '.st-studies:not([hidden])':study,
  '[data-st-drop="style"]':openMenus.style,'[data-st-drop="subject"]':openMenus.subject
 }[q]||null)
 let calls={themes:0,art:0,study:0,glass:0}
 study.querySelectorAll=()=>[study]
 const body={classList:{toggle(k,v){body[k]=v},add(){},remove(){}},dataset:{}}
 const doc={addEventListener(){},body,querySelector(q){return drawer.querySelector(q)}}
 const config={glassPhysics:'calm',bgMode:'mineral',style:'auto',subject:'auto',asciiEnabled:true,asciiColor:'auto',speed:1}
 const Ambient={THEMES:[['paper','纸'],['starry','星']],SOLID_SWATCHES:[],ART_PRESETS:[],GRADIENT_PRESETS:[],
  STYLES:[['auto','自动'],['ink','食墨']],SUBJECT_GROUPS:[['星野与山岚',[['ridge','山']]]],SUBJECTS:[['auto','自动']],DARK_THEMES:['starry'],
  getConfig:()=>config,inkColor:()=>'#abcdef',paintSubjectProof(){calls.study++},paintProof(){calls.art++},paintThemeProof(){calls.themes++}}
 const state={theme:'paper'}
 const ui=runInNewContext(source+'\n;Studio',{
  document:doc,Ambient,state,window:{},Glass:{sync:()=>calls.glass++,stopAll(){}},Motion:{animate(){}},paintGlass(){calls.glass++},esc:String,asciiBadgeText:()=>'印花',icon:()=>'',ib:()=>'',button:(a,t,i,c,k,attrs)=>'<button data-action="'+a+'" '+attrs+'>'+t+'</button>',
  $:k=>k==='#studioDrawer'?drawer:null,
 })
 return {ui,panels,choices,f,scroll,calls,body,config,state,openMenus}
}
test('工作台：光境、玻璃、壁纸、字符四页可直接访问，所有控件只挂一次；有壁纸时重置不再一触即删',()=>{
 const {ui,config}=fixtures()
 const first=ui.buildMarkup()
 assert.equal((first.match(/role="tabpanel"/g)||[]).length,4)
 assert.equal((first.match(/role="tab"/g)||[]).length,4)
 assert.equal((first.match(/aria-selected="true"/g)||[]).length,1)
 for(const id of ['stInkHex','stColorA','stAsciiScale','looseOrb','stSolidColor','bgDropzone','stIntensity','stBgDim']){
  assert.equal(first.split('id="'+id+'"').length,2,id)
 }
 config.hasCustomImage=true
 assert.match(ui.buildMarkup(),/<details[^>]*class="st-reset"[\s\S]*?壁纸[\s\S]*?data-action="studioReset"/)
})
test('工作台：切页只展示所选页；焦点、滚动位置和同页再次点按保持',()=>{
 const {ui,panels,choices,f,scroll}=fixtures()
 ui.showPane('ink',true)
 assert.deepEqual(panels.map(p=>p.hidden),[true,true,true,false])
 assert.equal(f.focus,'stTab-ink')
 assert.equal(scroll.scrollTop,0)
 assert.equal(choices[3].getAttribute('aria-selected'),'true')
 scroll.scrollTop=256
 ui.showPane('ink')
 assert.equal(scroll.scrollTop,256)
 ui.showPane('tone')
 assert.equal(scroll.scrollTop,97)
 ui.showPane('!bad')
 assert.equal(panels[0].hidden,false)
 ui.showPane('ink')
 assert.equal(scroll.scrollTop,256)
})
test('工作台：默认只绘光境色样；折叠的 12 笔触与 18 图案不画，切页复用，色系变化再更新',()=>{
 const {ui,calls,openMenus,state}=fixtures()
 ui.paintProofs()
 ui.paintProofs()
 assert.deepEqual([calls.themes,calls.art,calls.study],[1,0,0])
 ui.showPane('ink')
 assert.deepEqual([calls.themes,calls.art,calls.study],[1,0,0])
 openMenus.style={open:true}
 ui.paintProofs();ui.paintProofs()
 assert.deepEqual([calls.themes,calls.art,calls.study],[1,1,0])
 openMenus.subject={open:true}
 ui.paintProofs();ui.paintProofs()
 assert.deepEqual([calls.themes,calls.art,calls.study],[1,1,1])
 ui.showPane('wall')
 state.theme='starry'
 ui.paintProofs()
 assert.deepEqual([calls.themes,calls.art,calls.study],[1,1,1])
 ui.showPane('ink')
 assert.deepEqual([calls.themes,calls.art,calls.study],[1,2,2])
})
test('工作台：键盘切页不触发主界面翻页，未展开的预览不占玻璃队列',()=>{
 assert.match(studio,/e\.stopPropagation\(\)/)
 assert.match(glass,/details\[data-st-drop\]:not\(\[open\]\)/)
 assert.match(css,/--imprint-width:70%/)
 assert.match(css,/max-width:var\(--imprint-width,/)
})

