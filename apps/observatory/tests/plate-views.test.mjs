import test from 'node:test'
import {strict as assert} from 'node:assert'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const raw=name=>readFileSync('src/'+name,'utf8')
const glass=raw('glass.js')
const slice=(s,a,z)=>{const start=s.indexOf(a),end=s.indexOf(z,start+1);assert.ok(start>=0&&end>start,a);return s.slice(start,end)}

test('plate: requested cards inherit the optical surface without an extra interactive layer',()=>{
 const view=raw('views.js')
 const button=runInNewContext(slice(view,'const plateAttr=', 'const ib=')+';button',{esc:String,icon:()=>''})
 for(const kind of ['task-card chosen','task-card dusty','total','ledger-item','jump-row','ribbon-row','attention-item']){
  const html=button('task','参考资料','',kind,'one','aria-current="true"')
  assert.equal(html.match(/<button/g).length,1)
  assert.equal(html.match(/data-lens="tile"/g).length,1)
  assert.match(html,/data-glass-item/)
 }
 assert.doesNotMatch(button('step','内容','','step'),/data-lens=/)
 assert.match(view,/class="brief hero-glass" data-lens="card"/)
 assert.match(view,/class="sheet chain" data-lens="sheet"/)
})
test('plate: short sides, very long history and high-DPI textures are bounded before allocation',()=>{
 const calc=runInNewContext(slice(glass,'function textureScale','function plateProfile')+';textureScale')
 for(const [w,h] of [[256,82],[882,340],[414,6400],[414,29000],[1650,85000]]){
  for(const dpr of [1,1.25,2,3]){
   const q=calc(w,h,dpr)*Math.min(2,dpr)
   assert.ok(q>0&&Math.max(w,h)*q<=3072.01&&w*h*q*q<380001)
  }
 }
})
test('plate: press and starry glass change optical shape; no RGB edge, halo, outline or shadow',()=>{
 const profile=runInNewContext(slice(glass,'function plateProfile','function paintsStars')+';plateProfile')
 for(const dark of [true,false])for(const tile of [true,false]){
  const base={dark,tile,hover:0,press:0,clarity:{bendMul:1},mode:'authentic'}
  const idle=profile(base),active=profile({...base,press:1}),star=profile({...base,mode:'starry'})
  assert.ok(idle.zoom>1&&idle.bend>0&&active.zoom>idle.zoom&&active.bend>idle.bend)
  assert.ok(star.bend>idle.bend&&star.relax<idle.relax)
  assert.ok(profile({...base,focus:true}).frostFloor>idle.frostFloor)
 }
 const optics=slice(glass,'     if(asPlate){','     if(isTrace){')
 for(const word of ['shadow:0','borderAlpha:0','outline:undefined','dispersion:plateStudio?.18:0','rim:0,fresnel:0,inner:0','caustic:0'])assert.ok(optics.includes(word))
})
test('plate: six themes pass startup and reset; darkness is consistent for the chart and chrome',()=>{
 const interaction=raw('interaction.js'),prefs=[],meta={},state={},root={dataset:{}}
 const ss=runInNewContext(slice(glass,'const isDarkPalette=', 'const Glass=')+slice(interaction,'const paletteTable=','function motion(')+';({isDarkPalette,theme})',{state,document:{documentElement:root},Motion:{stop(){}},Glass:{discardMaterials(){}},safePrefs:{set:(_,v)=>prefs.push(v)},$:()=>meta,task:()=>false,paintGlass:()=>{}})
 for(const [name,dark,color] of [['paper',false,'#eae5dc'],['cedar',false,'#e1e8e4'],['mist',false,'#e5e9ef'],['peach',false,'#ede4e1'],['ivory',false,'#efeeec'],['starry',true,'#0a0a0b'],['night',true,'#0b0e0d'],['slate',true,'#0b0d10'],['plum',true,'#0e0c0e'],['ember',true,'#0e0d0c']]){
  ss.theme(name);assert.equal(prefs.at(-1),name);assert.equal(root.dataset.theme,name)
  assert.equal(ss.isDarkPalette(name),dark);assert.equal(meta.content,color)
 }
 for(const key of ['__proto__','constructor','stale',null]){ss.theme(key);assert.equal(root.dataset.theme,'paper')}
 assert.match(raw('patrol.js'),/theme\(savedTheme\)/)
})
test('plate: invisible or dormant surfaces skip global cursor relighting, dirty and interaction restart them',()=>{
 const views=[],o=runInNewContext(slice(glass,' let deckHeld=', ' function updateBadge(')+';({addOptic,armDeck})',{mountQueue:[],mountRaf:0,webgl:{add:v=>views.push(v),wake(){}}})
 let ticks=0
 const tile={visible:true,dormant:true,step:()=>{ticks++;return false}}
 o.addOptic(tile);assert.ok(!tile.visible)
 tile.dirty=true;assert.ok(tile.visible)
 o.armDeck(true);tile.step();assert.ok(!tile.visible);assert.equal(ticks,0)
 o.armDeck(false);tile.step();assert.equal(ticks,1)
 tile.visible=false;tile.step();assert.equal(ticks,1)
 tile.visible=true;assert.ok(tile.visible)
})

test('plate: optical canvas ownership excludes artwork thumbnails and already-bound studio choices',()=>{
 const view=raw('views.js'),style=raw('folio.css')
 const button=runInNewContext(slice(view,'const plateAttr=', 'const ib=')+';button',{esc:String,icon:()=>''})
 for(const part of [button('studioTheme','星空','','st-art st-tone','starry','data-lens="tile"'),button('studioSubject','山川','','st-art st-study','mountain')]){
  assert.equal(part.match(/data-lens="tile"/g).length,1)
 }
 assert.ok(!style.includes('>canvas:not(.tide)'))
 assert.ok(style.includes('[data-lens]>canvas[data-glass-skip]'))
})