import {test} from 'node:test'
import a from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const source=readFileSync('src/motion.js','utf8')
const update=source.slice(source.indexOf(' function update('),source.indexOf(" document.addEventListener('visibilitychange'"))
const sample={id:'book',phase:'running',attempt:1,progress:{made:46,saved:43,needsSave:true,total:64,unit:'段'}}
function changed(delta,opts={}){
 const current={...sample,progress:{...sample.progress,...delta},...opts.current}
 const before=opts.prev||sample, calls=[]
 const el=q=>({q,style:{width:(100*(q.includes('primary')?current.progress.saved:current.progress.made)/current.progress.total)+'%'}})
 const move=runInNewContext(update+';update',{state:{reading:opts.reading||'made'},task:()=>current,off:()=>!!opts.off,
   animate:(target,frames)=>calls.push([target.q,frames]),wave:()=>calls.push(['wave']),
   $:el,$$:query=>query.split(',').map(el)})
 move(before,before.phase,true)
 const bar=name=>calls.find(([q])=>q.includes(name))?.[1]?.[0]
 return {calls,bar}
}
test('生成前进一段而保存未更新时，不能让保存进度先冲到生成数再倒退',()=>{
 const f=changed({made:47})
 a.equal(f.bar('bar-primary'),undefined)
 a.equal(f.bar('bar-made').transform,'scaleX('+(46/47)+')')
 a.ok(!f.calls.some(([s])=>s.includes('.tag')))
})
test('两层按各自起点分别过渡，读数选择不更改原始计量条，也不按帧触发布局',()=>{
 for(const reading of ['made','saved']){
  const f=changed({made:49,saved:44},{reading})
  a.equal(f.bar('bar-primary').transform,'scaleX('+(43/44)+')')
  a.equal(f.bar('bar-made').transform,'scaleX('+(46/49)+')')
  a.ok(!f.calls.flat(2).some(x=>x&&x.width))
 }
})
test('只收到存储回报时，生成条和状态徽章静止，只更新对应数字和存储条',()=>{
 const f=changed({saved:46})
 a.equal(f.bar('bar-primary')?.transform,'scaleX('+(43/46)+')')
 a.equal(f.bar('bar-made'),undefined)
 a.ok(!f.calls.some(([s])=>s.includes('.tag')))
 a.ok(f.calls.some(([s])=>s.includes('.subcount')))
})
test('减动效、换任务、换批次、分母变动、未知生成数不做跨口径补帧',()=>{
 for(const [delta,opts] of [[{made:47},{off:true}],[{made:47},{current:{id:'other'}}],[{made:47},{current:{attempt:2}}],
   [{made:47,total:82},{}],[{made:null,saved:47},{}]]){
  const f=changed(delta,opts)
  a.equal(f.bar('bar-primary'),undefined);a.equal(f.bar('bar-made'),undefined)
 }
})
test('首次确认保存 0→1 可从零起动；从未知到有凭证不能补一个零',()=>{
 for(const x of [null,0]){
  const f=changed({saved:1},{prev:{...sample,progress:{...sample.progress,saved:x}}})
  a.equal(f.bar('bar-primary')?.transform,x===0?'scaleX(0)':undefined)
 }
})
