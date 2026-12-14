// Independent, portable R5 (frozen baseline) vs R6 (new candidate) comparator.
// Never overwrites kedu-r5-proof or kedu-r4-persist.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

const r5Path=process.argv[2]||'../../kedu-r5-persist/dist/index.html'
const r6Path=process.argv[3]||'dist/index.html'
const outDir=process.argv[4]||'../../kedu-r6-proof'
const htmls=[r5Path,r6Path].map(p=>readFileSync(p))
const hashes=htmls.map(b=>createHash('sha256').update(b).digest('hex'))
assert.equal(hashes[0],'0a11bbbcdc091f6f99b10e0da618fc7a5e0c87c2ff4c9435017084750b6c0230','Left pane must be frozen R5 baseline')

const head=`<!doctype html><html lang=zh-CN><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>刻度 · R5 原版 vs R6 新版同屏对照</title><style>
*{box-sizing:border-box}body{margin:0;color:#efe9df;font:14px/1.5 "Lora","Source Han Serif SC VF","Noto Serif SC","Songti SC",Georgia,serif;background:#131211}
header{position:sticky;top:0;z-index:10;display:flex;align-items:center;gap:8px;padding:10px 18px;flex-wrap:wrap;background:rgba(20,19,18,.92);backdrop-filter:blur(12px);border-bottom:1px solid rgba(246,238,224,.12)}
header strong{font-size:15px;margin-right:4px}header span{color:#a89f92;font-size:12.5px}
button{cursor:pointer;font:inherit;font-size:12.5px;border:1px solid rgba(246,238,224,.16);padding:5px 11px;border-radius:999px;background:rgba(246,238,224,.06);color:#efe9df}
button[aria-pressed=true]{background:#efe9df;color:#131211;border-color:transparent;font-weight:600}
main{display:flex;gap:16px;justify-content:center;padding:16px}
section{padding:10px;border-radius:16px;background:#1b1917;border:1px solid rgba(246,238,224,.1);min-width:0;overflow:hidden}
small{display:flex;justify-content:space-between;gap:10px;padding:4px 4px 10px;font-size:12px;color:#b8afa3}
small b{color:#c89d68}iframe{border:none;transform-origin:top left;display:block;border-radius:12px}div{overflow:hidden}
@media(max-width:700px){main{display:grid;grid-template-columns:100%;padding:8px}}
</style><header><strong>刻度 · R5 ⇄ R6 同屏对照</strong><span>同一份合成数据，独立沙盒运行</span>
<button data-width="320">320</button><button data-width="390">390</button><button data-width="768">768</button><button data-width="1280">1280</button>
<button data-mode="audio">合成中</button><button data-mode="build">受阻</button><button data-mode="research">待接单</button><button data-mode="meeting">状态过期</button><button data-mode="demo">已验收</button>
<button data-theme="paper">霁纸柔彩</button><button data-theme="cedar">青釉润玉</button><button data-theme="night">暮霭暗彩</button><button id="evidence">交付与证据</button><button id="collab">R6 协作面板</button></header>`

const labels=['R5 冻结原版','R6 接手新版']
const frames='<main>'+htmls.map((b,i)=>'<section><small title="'+hashes[i]+'"><b>'+labels[i]+'</b><span>SHA-256 '+hashes[i].slice(0,14)+'…</span></small><div><iframe title="'+labels[i]+'"></iframe></div></section>').join('')+'</main>'

const code='const pages='+JSON.stringify(htmls.map(b=>b.toString('base64')))+';'+String.raw`
const frames=[...document.querySelectorAll("iframe")]
let width=390
function fit(){
 const max=Math.floor((innerWidth-(innerWidth<=700?32:78))/(innerWidth<=700?1:2))
 const ratio=Math.min(max/width,1)
 for(const f of frames){
  f.width=width;f.height=844;f.style.transform='scale('+ratio+')'
  const parent=f.parentElement;parent.style.width=Math.round(width*ratio)+'px';parent.style.height=Math.round(f.height*ratio)+'px'
 }
 document.querySelectorAll('[data-width]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.width===width)))
}
function setTheme(d,th){
 if(!d||d.documentElement.dataset.theme===th)return
 d.querySelector('[data-action=settings]')?.click()
 const b=d.querySelector('.material.'+th)||d.querySelector('[data-action=theme]')
 b?.click();d.querySelector('#popup [data-action=close]')?.click()
}
function both(cb){for(const f of frames){const d=f.contentDocument;if(d?.querySelector('#board'))cb(d)}}
for(let i=0;i<2;i++){
 frames[i].srcdoc=new TextDecoder().decode(Uint8Array.from(atob(pages[i]),c=>c.charCodeAt(0)))
}
document.addEventListener('click',e=>{
 const q=e.target.dataset
 if(q.width){width=+q.width;fit()}
 if(q.mode)both(d=>{
  const rib=d.querySelector('.ribbon-pill[data-value='+q.mode+']')
  if(rib){rib.click()}
  else{
   if(!d.querySelector('#tasks'))d.querySelector('[data-action=drawer]')?.click()
   d.querySelector('.task-card[data-value='+q.mode+']')?.click()
  }
  d.querySelector('.view[data-value=overview]')?.click();d.documentElement.scrollTop=0
 })
 if(q.theme)both(d=>setTheme(d,q.theme))
 if(e.target.id==='evidence')both(d=>{d.querySelector('.view[data-value=evidence]')?.click()})
 if(e.target.id==='collab'){const d=frames[1].contentDocument;d?.querySelector('.view[data-value=collab]')?.click()}
})
window.addEventListener('resize',fit);fit()
`
mkdirSync(outDir,{recursive:true})
writeFileSync(outDir+'/Compare-R5-vs-R6.html',head+frames+'<script>'+code+'</script></html>')
console.log('Compare R5 vs R6:',hashes.map(h=>h.slice(0,12)).join(' / '), '->', outDir+'/Compare-R5-vs-R6.html')
