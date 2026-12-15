import {test} from 'node:test'
import a from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const read=name=>readFileSync(new URL('../src/'+name+'.js',import.meta.url),'utf8')
const events=read('interaction'),section=(from,to)=>events.slice(events.indexOf(from),events.indexOf(to,events.indexOf(from)))
const raw=read('ambient'),styles=runInNewContext(raw.slice(raw.indexOf(' const STYLES='),raw.indexOf(' const CONCRETE_STYLES='))+'\nSTYLES')
const piece=[section('const paletteTable=','function theme('),section('function settingsDialog(','function about('),
'function act(a,v){switch(a){',section("case 'material':","case 'sample':"),section("case 'backdrop':{","case 'collabLatest':"),'}}',
';({open:settingsDialog,act,update:typeof syncPreferences==="function"?syncPreferences:null})'].join('\n')
function scene({system=false,hidden=false}={}){
 let opens=0,html='',paints=0,stamps=0
 const node=data=>{const attrs={};return {dataset:data||{},textContent:'',focus(){},setAttribute(k,v){attrs[k]=String(v)},getAttribute(k){return attrs[k]}}}
 const names=['paper','cedar','peach','night','ember','starry'],caps=names.map(value=>node({value})),marks=styles.map(([value])=>node({value}))
 const choice=node(),reduce=node(),systemNote=node(),detail={...node(),open:false}
 const state={mode:'sample',theme:'paper',lowMotion:false,modal:'settings'}
 const sampleTiles=styles.slice(1).map(([key])=>node({quickProof:key}))
 const themeTiles=names.map(key=>node({materialProof:key}))
 const find=q=>q.includes('motion')?reduce:q.includes('quick-texture')?detail:q.includes('selectedTexture')?choice:q.includes('systemMotion')?systemNote:null
 const all=q=>q.includes('quick-proof')?sampleTiles:q.includes('material-proof')?themeTiles:q.includes('backdrop-btn')?marks:q.includes('material')?caps:[]
 const popup={open:true,scrollTop:315,dataset:{},querySelector:find,querySelectorAll:all,classList:{add(){}}}
 const cfg={style:'auto',asciiEnabled:!hidden}
 const ctx={state,popup,matchMedia:()=>({matches:system}),dialog:(_,inner,k,_d,tools='')=>{opens++;html=tools+inner;popup.scrollTop=0;detail.open=false;state.modal=k},
  Ambient:{STYLES:styles,getStyle:()=>cfg.style,getConfig:()=>cfg,setStyle(v){cfg.style=v;cfg.asciiEnabled=true},paintProof(){paints++},paintThemeProof(){stamps++}},
  Motion:{animate(){}},Deck:{cancel(){}},theme:k=>state.theme=k,motion:m=>state.lowMotion=m,
  $$:all,$:find,styleLabel:k=>styles.find(([key])=>key===k)?.[1].split(' · ').at(-1),toast(){},modeText:()=>'示例',
  esc:v=>String(v),icon:k=>'<i>'+k+'</i>',keyValue:(k,v)=>k+v,
  button:(a,t,i='',c='',v='',attrs='')=>'<button data-action="'+a+'" data-value="'+v+'" '+attrs+'>'+t+'</button>'}
 const api=runInNewContext(piece,ctx)
 api.open()
 popup.scrollTop=315
 return {api,caps,detail,popup,choice,marks,reduce,state,get opens(){return opens},get html(){return html},get paints(){return paints},get stamps(){return stamps}}
}
test('选择任何材质都不重建设置，不收起二级栏，也不重新生成六个主题底片',()=>{
 const s=scene();s.detail.open=true;s.api.act('material','starry')
 a.equal(s.opens,1);a.equal(s.detail.open,true);a.equal(s.popup.scrollTop,315);a.equal(s.stamps,6)
 a.equal(s.state.theme,'starry');a.equal(s.caps[5].getAttribute('aria-pressed'),'true');a.equal(s.caps[0].getAttribute('aria-pressed'),'false')
})
test('减少动效同地切换，系统已限制时尊重系统且不覆写用户偏好',()=>{
 const s=scene();s.detail.open=true;s.api.act('motion')
 a.equal(s.opens,1);a.equal(s.reduce.getAttribute('aria-checked'),'true');a.equal(s.popup.scrollTop,315)
 const locked=scene({system:true});locked.api.update()
 a.equal(locked.reduce.disabled,true);a.equal(locked.reduce.getAttribute('aria-checked'),'true')
 a.equal(locked.state.lowMotion,false)
})
test('13 种纹理保留原始标签；12 张真实效果缩样按需绘制，每种色调只重画一次',()=>{
 const s=scene()
 a.equal((s.html.match(/data-action="backdrop"/g)||[]).length,13)
 a.equal((s.html.match(/data-quick-proof=/g)||[]).length,12)
 a.match(s.html,/aria-label="Rain · 数字微雨"/)
 a.equal(s.paints,0)
 s.detail.open=true;s.api.update();a.equal(s.paints,12)
 s.api.act('backdrop','rain');s.api.update();a.equal(s.paints,12);a.equal(s.choice.textContent,'数字微雨')
 s.api.act('material','cedar');a.equal(s.paints,24)
})
test('工坊已隐藏纹理时不能声称正在展示随机；点击当前样式可恢复显示',()=>{
 const s=scene({hidden:true});s.api.update()
 a.equal(s.choice.textContent,'已隐藏')
 a.equal(s.marks.filter(n=>n.getAttribute('aria-pressed')==='true').length,0)
 s.api.act('backdrop','auto');a.equal(s.choice.textContent,'随任务随机')
 a.equal(s.marks[0].getAttribute('aria-pressed'),'true')
})

