import { test } from 'node:test'
import a from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const css=readFileSync('src/pearl.css','utf8'),html=readFileSync('src/page.html','utf8'),js=readFileSync('src/studio.js','utf8')
function setup(){
 const code=js.slice(js.indexOf(' function preview('),js.indexOf(" drawer?.addEventListener('keydown'"))
 const signals=[],handlers={},s={open:false},classes={}
 const wall={open:false,showModal(){s.open=wall.open=true},close(){s.open=wall.open=false},
  addEventListener(k,f){handlers[k]=f}}
 const b={focus(arg){s.focus=arg},querySelector(){return s},setAttribute(k,v){s[k]=v}}
 const drawer={querySelector:k=>k==='[data-st-peek]'?b:null}
 const env={Glass:{showWall:v=>signals.push(v)},document:{body:{classList:{toggle:(k,v)=>classes[k]=v}}},drawer,wall,
  $:k=>k==='#wallPreview'?wall:null,paintGlass(){},openState:true,examining:false}
 const preview=runInNewContext(code+';preview',env)
 return {s,signals,env,classes,wall,handlers,preview}
}
test('只看背景：移走工坊及任务正文，只保留返回和调节；关闭后焦点回到原按钮',()=>{
 const {preview,s,classes,signals,wall,handlers}=setup()
 preview(true)
 a.equal(classes['st-examine'],true)
 a.equal(wall.open,true)
 a.equal(s['aria-pressed'],'true')
 let handled=false
 handlers.cancel({preventDefault(){handled=true}})
 a.equal(handled,true)
 a.equal(wall.open,false)
 a.equal(classes['st-examine'],false)
 a.equal(s.focus.preventScroll,true)
 a.deepEqual(signals,[true,false])
})
test('看图时可回到调节模式而不显示任务，按显示界面才能恢复；隐藏的任务快捷键不能截走按键',()=>{
 const {preview,classes,wall,handlers,signals}=setup()
 preview(true)
 let blocked=false
 handlers.keydown({stopPropagation(){blocked=true}})
 a.ok(blocked)
 const button={closest(q){return q==='[data-wall-adjust]'?button:null}}
 handlers.click({target:button})
 a.equal(classes['st-examine'],true)
 a.equal(wall.open,false)
 preview(false)
 a.equal(classes['st-examine'],false)
 a.deepEqual(signals,[true,false])
})
test('预览采用原生对话框隔离焦点和语义，回到外观后原色板及面板留在原位',()=>{
 a.match(html,/<dialog id="wallPreview" aria-label="背景预览"/)
 a.match(html,/data-wall-adjust/)
 a.match(css,/body:has\(#wallPreview\[open\]\) #studioDrawer\{[^}]*visibility:hidden/)
 a.match(css,/#wallPreview::backdrop\{[^}]*background:transparent/)
})

test('只看背景期间只绘制前台按钮，切回后原本离屏的任务仍保持离屏',()=>{
 const glass=readFileSync('src/glass.js','utf8')
 const src=glass.slice(glass.indexOf(' let deckHeld='),glass.indexOf(' function updateBadge('))
 const {showWall,addOptic}=runInNewContext(src+';({showWall,addOptic})',{document:{},reduced:()=>false,webgl:{add(){},wake(){}}})
 const views=[0,1,2].map((i)=>({canvas:{closest:q=>i===2&&q==='#wallPreview'},visible:i!==0,step(){return true}}))
 views.forEach(addOptic)
 showWall(true);a.deepEqual(views.map(v=>v.visible),[false,false,true])
 showWall(false);a.deepEqual(views.map(v=>v.visible),[false,true,true])
})
