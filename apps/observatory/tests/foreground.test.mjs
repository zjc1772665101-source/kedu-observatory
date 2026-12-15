import test from 'node:test'
import {strict as a} from 'node:assert'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const src=readFileSync('src/glass.js','utf8')
function setup(){
 let calls=0
 const box=id=>({id,open:false,handlers:{},addEventListener(k,fn){this.handlers[k]=fn},
  close(){this.open=false;this.handlers.close?.()}})
 const layers={popup:box('popup'),markDialog:box('markDialog'),wallPreview:box('wallPreview')}
 const env={document:{getElementById:k=>layers[k],hidden:false},webgl:{add(){},wake(){calls++}},reduced:()=>false}
 const {addOptic,showWall}=runInNewContext(src.slice(src.indexOf(' let deckHeld='),src.indexOf(' function updateBadge('))+';({addOptic,showWall})',env)
 const collection=[],item=(layer,shown=true)=>{
  const view={visible:shown,ticks:0,canvas:{closest:q=>q==='dialog'?layer||null:q==='#wallPreview'&&layer===layers.wallPreview?layer:null},step:()=>view.ticks++}
  addOptic(view);collection.push(view);return view
 }
 const outer=item(null),invisible=item(null,false),atlas=item(layers.popup),menu=item(layers.markDialog),wall=item(layers.wallPreview)
 const tick=()=>{for(const v of collection)v.step(.016,false);return collection.map(v=>!!v.visible)}
 return {...layers,showWall,outer,invisible,atlas,menu,wall,tick,calls:()=>calls,env}
}
test('a map or board never relights the page behind its backdrop',()=>{
 const f=setup()
 f.popup.open=true
 f.tick();f.tick()
 a.equal(f.outer.ticks,0)
 a.equal(f.outer.visible,false);a.equal(f.atlas.ticks,2)
 f.popup.close();f.tick()
 a.equal(f.outer.ticks,1);a.equal(f.invisible.ticks,0)
})
test('a nested mark sheet suspends the board; backing out resumes the board only',()=>{
 const f=setup();f.popup.open=true;f.markDialog.open=true;f.tick()
 a.equal(f.menu.ticks,1);a.equal(f.atlas.ticks,0);a.equal(f.outer.ticks,0)
 f.markDialog.close();f.tick()
 a.equal(f.outer.ticks,0);a.equal(f.atlas.ticks,1)
 a.ok(f.calls()>=1)
})
test('visibility and pending work written while covered survive a rapid close',()=>{
 const f=setup();f.popup.open=true;f.outer.repaint=true;f.outer.visible=false;f.invisible.visible=true
 f.tick()
 a.equal(f.invisible.ticks,0);a.equal(f.outer.ticks,0)
 f.popup.close();f.tick()
 a.equal(f.invisible.ticks,1);a.equal(f.outer.visible,false)
 f.outer.visible=true;f.tick()
 a.equal(f.outer.repaint,true);a.equal(f.outer.ticks,1)
})
test('wall preview keeps exclusive optics and can hand back to an open dialog',()=>{
 const f=setup();f.popup.open=true;f.wallPreview.open=true;f.showWall(true);f.tick()
 a.equal(f.atlas.ticks,0);a.equal(f.wall.ticks,1)
 f.wallPreview.close();f.showWall(false);f.tick()
 a.equal(f.atlas.ticks,1);a.equal(f.outer.ticks,0)
})
