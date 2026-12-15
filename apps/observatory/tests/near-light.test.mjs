import test from 'node:test'
import {strict as a} from 'node:assert'
import {runInNewContext} from 'node:vm'
import {readFileSync} from 'node:fs'
const raw=readFileSync('src/glass.js','utf8')
function make(params={}){
 const env={webgl:{add(v){}},document:{},muted:false}
 const api=runInNewContext(raw.slice(raw.indexOf(' let deckHeld='),raw.indexOf(' function armDeck('))+'\n;({addOptic,move:typeof followMouse==="function"?followMouse:()=>{}})',env)
 const point=(x,y,type='mouse')=>api.move({pointerType:type,clientX:x,clientY:y})
 const view={step:()=>false,visible:true,lens:dirty=>params===null?null:({cursorLight:true,pointerLight:true,hx:70,hy:25,bodyX:0,screenX:160,screenY:50,dirty,...params})}
 api.addOptic(view)
 return {view,point}
}
test('光场：阅读区的鼠标不令远处工具条转向，近处仍跟，按压光和镜片中心不变',()=>{
 const {view:v,point}=make()
 point(500,450)
 const m=v.lens(true)
 a.equal(m.cursorLight,false)
 a.equal(m.pointerLight,true);a.equal(m.dirty,true)
 a.deepEqual([m.hx,m.hy,m.screenX,m.screenY],[70,25,160,50])
 a.ok(v.visible);point(160,60);a.equal(v.lens().cursorLight,true)
})
test('光场：靠近后手部抖动不反复开关，离开才归静',()=>{
 const {view:v,point}=make()
 point(160,149);a.equal(v.lens().cursorLight,false)
 point(160,125);a.equal(v.lens().cursorLight,true)
 point(160,149);a.equal(v.lens().cursorLight,true)
 point(160,210);a.equal(v.lens().cursorLight,false)
})
test('光场：保留触控与按住拉伸；按住不因越界丢掉方向，缩放玻璃按屏幕位置判断',()=>{
 const {view:v,point}=make({scale:2})
 point(345,50);a.ok(v.lens().cursorLight)
 point(799,850,'touch');a.ok(v.lens().cursorLight)
 point(799,850,'pen');a.ok(v.lens().cursorLight)
 point(799,850);v.held=true;a.ok(v.lens().cursorLight)
 v.held=false;a.equal(v.lens().cursorLight,false)
})
test('光场：不启用原本静止的面板，滑片空镜头仍为空',()=>{
 const {view:v,point}=make({cursorLight:false})
 point(160,50);a.equal(v.lens().cursorLight,false)
 const off=make(null);off.point(160,50);a.equal(off.view.lens(),null)
 a.match(raw,/pointermove['"],followMouse,\{passive:true\}/)
})
