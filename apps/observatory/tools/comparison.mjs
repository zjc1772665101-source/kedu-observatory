// Private, portable, side-by-side comparison with identical synthetic tasks.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const htmls=[process.argv[2]||'../kedu-r4-persist/dist/index.html','dist/index.html'].map(path=>readFileSync(path))
const hashes=htmls.map(b=>createHash('sha256').update(b).digest('hex'))
assert.equal(hashes[0],'9d77c1db4105b8f0b07dfa8502be3f1161f57c66e3034c2617d055ea24808315')
const head='<!doctype html><html lang=zh-CN><meta charset=utf-8><meta name=viewport content="width=device-width, initial-scale=1"><title>刻度 · 前后对照</title><style>body{margin:0;color:#1e2628;font:15px/1.4 system-ui,sans-serif;background:#e5ebeb}header{display:flex;align-items:center;gap:9px;padding:12px 20px;flex-wrap:wrap;background:#fbfcfc}button{cursor:pointer;font:inherit;border:1px solid #becab6;padding:8px 12px;border-radius:14px;background:#fff;color:inherit}button[aria-pressed=true]{background:#006e61;color:white}main{display:flex;gap:14px;justify-content:center;padding:14px}section{padding:8px;border-radius:15px;background:#fff;min-width:0;overflow:hidden}small{display:block;overflow:hidden;padding:6px 4px 10px;white-space:nowrap;text-overflow:ellipsis}iframe{border:none;transform-origin:top left;display:block}div{overflow:hidden}span{color:#516164} @media(max-width:700px){main{display:grid;grid-template-columns:100%;padding:8px}}</style><header><strong>刻度 · 同屏对照</strong><span>合成任务，独立运行</span><button data-width="320">320</button><button data-width="390">390</button><button data-width="768">768</button><button data-width="1280">1280</button><button data-mode="count">合成中</button><button data-mode="plain">受阻</button><button data-mode="plan">待接单</button><button data-mode="gone">未确认</button><button id="dark">日 / 夜</button><button id="flow">证据</button></header>'
const frames='<main>'+htmls.map((b,i)=>'<section><small title="'+hashes[i]+'"><b>R'+(i+4)+'</b>　SHA-256 '+hashes[i].slice(0,14)+'…</small><div><iframe title="R'+(i+4)+' 交互候选"></iframe></div></section>').join('')+'</main>'
const code='const pages='+JSON.stringify(htmls.map(b=>b.toString('base64')))+';'+String.raw`
const frames=[...document.querySelectorAll("iframe")]
let width=390,night=false
function fit(){
 const max=Math.floor((innerWidth-(innerWidth<=700?32:78))/(innerWidth<=700?1:2))
 const ratio=Math.min(max/width,1)
 for(const f of frames){
  f.width=width;f.height=838;f.style.transform='scale('+ratio+')'
  const parent=f.parentElement;parent.style.width=width*ratio+'px';parent.style.height=f.height*ratio+'px'
 }
 document.querySelectorAll('[data-width]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.width===width)))
}
function toggle(d,theme){
 if(d.documentElement.dataset.theme===theme)return
 d.querySelector('[data-action=settings]')?.click()
 const b=d.querySelector('.material.'+theme)||d.querySelector('[data-action=theme]')
 b?.click();d.querySelector('[data-action=close]')?.click()
}
function both(callback){for(const f of frames){const d=f.contentDocument;if(d?.querySelector('#board'))callback(d)}}
for(let i=0;i<2;i++){frames[i].onload=()=>toggle(frames[i].contentDocument,'paper');frames[i].srcdoc=new TextDecoder().decode(Uint8Array.from(atob(pages[i]),c=>c.charCodeAt(0)))}
document.addEventListener('click',e=>{
 const q=e.target.dataset
 if(q.width){width=+q.width;fit()}
 if(q.mode)both(d=>{
  if(!d.querySelector('#tasks'))d.querySelector('[data-action=drawer]')?.click()
  const target={plain:'build',count:'audio',plan:'research',gone:'meeting'}[q.mode]||'audio'
  d.querySelector('[data-action=task][data-value='+target+']')?.click()
  d.querySelector('.view[data-value=overview]')?.click();d.documentElement.scrollTop=0
 })
 if(e.target.id==='dark'){night=!night;both(d=>toggle(d,night?'night':'paper'))}
 if(e.target.id==='flow')both(d=>{d.querySelector('.view[data-value=evidence]')?.click();d.documentElement.scrollTop=Math.max(0,d.querySelector('.views').getBoundingClientRect().top+d.documentElement.scrollTop-91)})
})
window.addEventListener('resize',fit);fit()
`
mkdirSync('../kedu-r5-proof',{recursive:true})
writeFileSync('../kedu-r5-proof/Compare.html',head+frames+'<script>'+code+'</script></html>')
console.log('Compare',hashes.map(h=>h.slice(0,12)).join(' / '))
