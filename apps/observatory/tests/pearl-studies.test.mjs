import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

// Exercise the actual shader functions, without exposing a debug API to the page.
const src=readFileSync(new URL('../src/ambient.js',import.meta.url),'utf8')
const defs=src.slice(src.indexOf(' const STYLES='),src.indexOf(' loadPrefs()\n document.documentElement.dataset.backdrop'))
const plate=runInNewContext(defs+'\n;({scalarSculpture,studyFrame,paintStars,SUBJECT_GROUPS})',{Math})
test('Ambient: full-screen subjects keep their light inside the frame in portrait and landscape',()=>{
 const keys=plate.SUBJECT_GROUPS.flatMap(g=>g[1].map(row=>row[0]))
 for(const key of keys){
  const boxes=[[320,780],[390,844],[768,1024],[844,480],[1024,740],[1363,852],[1920,1080]]
  const frames=boxes.map(([w,h])=>[w,h,...plate.studyFrame(key,w,h)])
  let ink=0,miss=0
  for(const t of [0,4.7,13.1])for(let i=-22;i<=22;i++)for(let j=-22;j<=22;j++){
   const x=i/16,y=j/16
   const d=Math.hypot(x,y)
   if(d>1.42)continue
   const v=plate.scalarSculpture(key,x,y,t).v*Math.min(1,(1.42-d)/.4)
   if(v<.08)continue
   ink+=v
   for(const [w,h,cx,cy,r] of frames)if(cx+r*x<0||cx+r*x>w||cy+r*y<0||cy+r*y>h)miss+=v
  }
  assert.ok(ink>0,key)
  assert.ok(miss/ink<.01,key+' loses light beyond the viewport')
  assert.ok(frames[1][4]>126,key+' keeps a generous screen on a phone')
  assert.deepEqual([...plate.studyFrame(key,192,100,true)],[96,54,192*.44])
 }
})
test('Ambient: star positions and color remain stable; only luminance depends on time',()=>{
 const stars=t=>{
  const marks=[]
  plate.paintStars({save(){},restore(){},fillRect(...rect){marks.push([this.globalAlpha,this.fillStyle,...rect])}},390,844,t)
  return marks
 }
 const first=stars(0),later=stars(4)
 assert.equal(first.length,later.length)
 assert.deepEqual(first.map(a=>a.slice(1)),later.map(a=>a.slice(1)))
 assert.notDeepEqual(first,later)
 assert.ok(first.some(a=>a[1]==='#ffe8b5'))
 assert.ok(first.every(a=>a[0]>=0&&a[0]<=1))
})
