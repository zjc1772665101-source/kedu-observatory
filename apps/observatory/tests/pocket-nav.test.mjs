import {test} from 'node:test'
import a from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import * as model from '../src/contract.mjs'
const file=n=>readFileSync(new URL('../src/'+n+'.js',import.meta.url),'utf8')
const ui=file('views')+'\n'+file('overview')+'\n;({selection,reuse:typeof reuseRibbon==="function"?reuseRibbon:null})'
const at='2026-12-13T03:21:57.000Z'
function scene(){
 const labels=['借阅记录','借阅图集','会议录音']
 const state={mode:'sample',filter:'active',selected:'s0',search:'',sort:'default',data:model.snapshot({schema:1,stream:'press',revision:2,observedAt:at,events:[],tasks:labels.map((title,i)=>({
  id:'s'+i,title,group:'整理',updatedAt:at,actor:{name:'雁'},phase:i===2?'blocked':'running',source:'agent',confirmedAt:at,staleAfter:90
 }))})}
 const media={matches:false},note={innerHTML:'',replaceChildren(){this.innerHTML=''},get firstChild(){return !!this.innerHTML}}
 const bar={html:'',classList:{toggle(){}},querySelector(){return null},replaceChildren(fragment){this.html=fragment?.html||''},get firstChild(){return !!this.html}}
 let templates=0
 const document={querySelector:q=>q==='#selection'?note:q==='#phoneNav'?bar:null,createElement(name){
  if(name!=='template')throw Error('unexpected DOM')
  templates++;return {content:{querySelector(){return null}},set innerHTML(v){this.content.html=v}}
 }}
 const api=runInNewContext(ui,{...model,state,ICONS:{},matchMedia:()=>media,document,window:{addEventListener(){}},ResizeObserver:class{observe(){}}})
 const show=()=>{api.selection();return {shelf:bar.html,notice:note.innerHTML,n:templates}}
 return {state,api,media,show}
}
test('桌面不创建手机导航；跨过断点后清空旧导航，返回窄屏恢复',()=>{
 const {media,show}=scene();media.matches=true
 a.deepEqual(show(),{shelf:'',notice:'',n:0})
 media.matches=false;a.match(show().shelf,/切换任务，第 1 项，共 3 项/)
 media.matches=true;a.deepEqual(show(),{shelf:'',notice:'',n:1})
 media.matches=false;a.match(show().shelf,/切换任务，第 1 项，共 3 项/)
})
test('搜索命中当前任务后不再额外占一整行，仍可一键清除',()=>{
 const {state,show}=scene();state.search='借阅'
 const {shelf,notice}=show();a.equal(notice,'')
 a.match(shelf,/data-action="clearQuery"/);a.match(shelf,/借阅/)
 a.match(shelf,/切换任务，第 1 项，共 2 项/)
 a.equal((shelf.match(/data-action="task"/g)||[]).length,2)
})
test('只有一个符合时不重复摆同名按钮，列表选择器和上方提醒不省',()=>{
 const {state,show}=scene();state.filter='watch';state.selected='s2'
 const {shelf,notice}=show()
 a.equal(notice,'');a.doesNotMatch(shelf,/data-action="task"/)
 a.match(shelf,/data-action="drawer"/);a.match(shelf,/data-action="clearSearch"/);a.match(shelf,/data-action="alerts"/)
})
test('正文不在当前集合时保留可见提示、唯一结果的直达入口和退出路径',()=>{
 const {state,show}=scene();state.filter='watch'
 const {shelf,notice}=show()
 a.match(notice,/当前|不在/);a.match(notice,/显示全部/)
 a.match(shelf,/data-action="task"/);a.match(shelf,/data-action="drawer"/)
})
test('无匹配时搜索词不插入 HTML，恢复按钮可见',()=>{
 const {state,show}=scene();state.search='<img data-case>'
 const {shelf,notice}=show();a.doesNotMatch(shelf+notice,/<img data-case>/)
 a.match(notice,/清除搜索/)
})
const stub=(id,title,on=false)=>{
 const c=new Set(['ribbon-pill','p-running','live-canvas',...(on?['on']:[])])
 const attrs=new Map([['aria-label',title+'，运行中'],['aria-current',String(on)]])
 return {textContent:title,dataset:{lens:on?'tile-focus':'tile',value:id,statusTone:'running'},
  classList:{contains:k=>c.has(k),replace:(a,b)=>{c.delete(a);c.add(b)},toggle:(a,b)=>b?c.add(a):c.delete(a)},
  getAttribute:n=>attrs.get(n),setAttribute:(n,v)=>attrs.set(n,v)}
}
test('同组切换复用玻璃和按钮，仍更新动态异常、选择与焦点语义',()=>{
 const {api,state}=scene();const items=state.data.tasks
 const nodes=items.map((t,i)=>stub(t.id,t.title,!i)),host={children:nodes}
 state.selected='s1';a.equal(api.reuse(host,items,false),true)
 a.equal(nodes[0].dataset.lens,'tile');a.equal(nodes[1].dataset.lens,'tile-focus')
 a.equal(nodes[0].getAttribute('aria-current'),'false');a.equal(nodes[1].getAttribute('aria-current'),'true')
 a.equal(nodes[2].getAttribute('aria-label'),'会议录音，遇到问题')
 a.equal(nodes[2].classList.contains('p-blocked'),true);a.equal(nodes[2].classList.contains('live-canvas'),true)
})
test('改名、排序、删减后不得继续使用内容失真的老切换带',()=>{
 const {api,state}=scene();const items=state.data.tasks
 const host={children:items.map((t,i)=>stub(t.id,t.title,!i))}
 a.equal(api.reuse(host,items.slice(1),false),false)
 a.equal(api.reuse(host,items.slice().reverse(),true),false)
 a.equal(api.reuse(host,[{...items[0],title:'改名'},...items.slice(1)],false),false)
})


test('底栏箭头保留相邻标题和语义，不再挤进两份截断的正文',()=>{
 const {show,state}=scene(),first=show().shelf.split('<div class="page-control')[1]
 a.match(first,/aria-label="下一项：借阅图集" title="借阅图集"/)
 a.match(first,/aria-label="上一项"[^>]*disabled/)
 a.doesNotMatch(first,/首项|末项|>借阅图集</)
 state.selected='s2'
 const end=show().shelf.split('<div class="page-control')[1]
 a.match(end,/aria-label="下一项"[^>]*disabled/)
 a.match(end,/aria-label="上一项：借阅图集" title="借阅图集"/)
 a.doesNotMatch(end,/首项|末项|>借阅图集</)
})
test('底部刻尺保留问题刻度和当前项，切换后不丢失或泄露筛选原文',()=>{
 const {show,state}=scene(),first=show().shelf.split('<div class="page-control')[1]
 a.equal((first.match(/class="here"/g)||[]).length,1);a.equal((first.match(/class="issue"/g)||[]).length,1)
 state.selected='s1';state.search='借阅'
 const narrowed=show().shelf.split('<div class="page-control')[1]
 a.match(narrowed,/切换任务，第 2 项，共 2 项/)
 a.match(narrowed,/pager-group">搜索</);a.doesNotMatch(narrowed,/class="issue"/)
 a.match(narrowed,/title="借阅记录"/)
})
test('当前任务不在筛选时从下一项进入结果，页码不伪报选中',()=>{
 const {show,state}=scene();state.search='会议'
 const dock=show().shelf.split('<div class="page-control')[1]
 a.match(dock,/切换任务，已筛选 1 项/);a.match(dock,/aria-label="下一项：会议录音"/)
 a.doesNotMatch(dock,/class="here"/);a.match(dock,/pager-group">搜索</)
})


const pills=html=>(html.match(/<button [^>]*class="ribbon-pill [^>]*>/g)||[])
test('任务带只有一个 Tab 入口；选中项即入口，当前不在组内时进入第一项',()=>{
 const {state,show}=scene()
 for(const [id,value] of [['s0','s0'],['s1','s1'],['s2','s2'],['hidden','s0']]){
  state.selected=id==='hidden'?'s2':id;state.search=id==='hidden'?'借阅':''
  const html=show().shelf,nodes=pills(html)
  a.equal(nodes.length,id==='hidden'?2:3)
  a.equal(nodes.filter(k=>k.includes('tabindex="0"')).length,1);a.equal(nodes.filter(k=>k.includes('tabindex="-1"')).length,nodes.length-1)
  a.ok(nodes.find(k=>k.includes('tabindex="0"')).includes('data-value="'+value+'"'))
  if(id==='hidden')a.ok(nodes.every(k=>k.includes('aria-current="false"')))
 }
})
test('滑动和更新复用按钮时，键盘入口跟随所选任务；暂时失去当前项时仍可重返',()=>{
 const {api,state}=scene(),items=state.data.tasks
 const nodes=items.map((t,i)=>stub(t.id,t.title,!i)),host={children:nodes}
 for(const [id,touch] of [['s1',true],['s2',false],['hidden',false],['s0',true]]){
  state.selected=id;a.equal(api.reuse(host,items,touch),true)
  a.deepEqual(nodes.map(n=>n.tabIndex),items.map((t,i)=>t.id===id||!i&&id==='hidden'?0:-1))
 }
})
test('没有可读任务时收起旧切换带和页码，不再计算不存在的状态',()=>{
 const {show,state}=scene()
 a.ok(pills(show().shelf).length)
 state.selected='';state.data=null
 const {shelf,notice}=show()
 a.equal(shelf,'');a.equal(notice,'')
})
function keyScene(){
 const code=file('interaction')
 let handle,acted=[],current='s1'
 const row=n=>({dataset:{value:'s'+n},matches:k=>k.split(',').includes('.ribbon-pill'),closest:()=>null,tagName:'BUTTON'})
 const nodes=[row(0),row(1),row(2)],host={children:nodes}
 nodes.forEach((n,i)=>{n.parentElement=host;n.previousElementSibling=nodes[i-1];n.nextElementSibling=nodes[i+1]})
 host.firstElementChild=nodes.at(0);host.lastElementChild=nodes.at(-1)
 const ctx={
  document:{addEventListener:(k,f)=>{if(k==='keydown')handle=f}},Triage:{engaged:()=>false},composing:false,replayTimer:0,state:{modal:'',selected:current},task:()=>({id:current}),
  window:{getSelection:()=>null},popup:{open:false},Deck:{select:id=>acted.push(id),go:dir=>acted.push('global:'+dir)}
 }
 runInNewContext(code.slice(code.indexOf("document.addEventListener('keydown',e=>"),code.indexOf('expanded.addEventListener')),ctx)
 return (i,key,flags={})=>{
  let prevented=false;acted=[];handle({target:nodes[i],key,preventDefault:()=>{prevented=true},...flags});return [prevented,...acted]
 }
}
test('任务带用方向键、首尾键从聚焦位置切换，而不是从已离屏的详情推断',()=>{
 const key=keyScene()
 a.deepEqual(key(0,'ArrowRight'),[true,'s1'])
 a.deepEqual(key(2,'ArrowLeft'),[true,'s1'])
 a.deepEqual(key(1,'Home'),[true,'s0']);a.deepEqual(key(1,'End'),[true,'s2'])
 a.deepEqual(key(0,'ArrowLeft'),[true]);a.deepEqual(key(2,'ArrowRight'),[true])
})
test('任务带保留 Tab、修改键和输入法组合，不抢浏览器按键',()=>{
 const key=keyScene()
 for(const flag of ['ctrlKey','metaKey','altKey','shiftKey','isComposing'])a.deepEqual(key(0,'ArrowRight',{[flag]:true}),[false])
 a.deepEqual(key(1,'Tab'),[false])
})


function breakpoint(){
 const code=file('interaction'),stats={paint:0,restore:0,swap:0,closed:0,focus:0}
 const handles={},expanded={matches:false,addEventListener:(k,f)=>handles[k]=f}
 const phone={firstElementChild:{}},rail={firstElementChild:null,set innerHTML(html){stats.swap++;this.firstElementChild=html?{}:null}}
 const state={modal:''},doc={activeElement:{matches:()=>true}},focus={focus(){stats.focus++}}
 let live=true
 runInNewContext(code.slice(code.indexOf('expanded.addEventListener'),code.indexOf("document.addEventListener('visibilitychange'")),{
  expanded,state,window:{addEventListener:(k,f)=>handles[k]=f},document:doc,task:()=>live,
  $:q=>q==='#rail'?rail:q==='#phoneNav'?phone:focus,sidebar:()=>'<aside>列表</aside>',
  dismiss(){stats.closed++;state.modal=''},paintGlass(){stats.paint++},revealSelection(){stats.restore++},
  selection(){phone.firstElementChild=expanded.matches?null:{}}
 })
 return {stats,state,desk:()=>!!rail.firstElementChild,shelf:()=>!!phone.firstElementChild,
  fire:(key,wide)=>{expanded.matches=wide;handles[key]?.({matches:wide})},logout:()=>{live=false}}
}
test('内嵌视窗只发 resize 也能重接宽/窄导航，随后收到媒体 change 不重复创建',()=>{
 const x=breakpoint()
 x.fire('resize',true);a.equal(x.desk(),true);a.equal(x.shelf(),false)
 x.fire('change',true);x.fire('resize',true);a.equal(x.stats.swap,1)
 x.fire('resize',false);a.equal(x.desk(),false);a.equal(x.shelf(),true)
 x.fire('change',false);x.fire('resize',false);a.deepEqual(x.stats,{paint:2,restore:1,swap:2,closed:0,focus:2})
})
test('媒体事件先到、只改可用高度、弹出键盘及登录失效，均不把读者换到另一行',()=>{
 const x=breakpoint()
 x.state.modal='drawer';x.fire('resize',false);a.equal(x.stats.closed,0)
 x.fire('change',true);a.equal(x.stats.closed,1);a.equal(x.desk(),true)
 x.fire('resize',true);a.equal(x.stats.swap,1)
 x.logout();x.fire('resize',false);x.fire('change',false);a.equal(x.stats.swap,1)
})


test('手机正文空组保留一键跨组搜索和单独退出，不误选也不显示虚假命中',()=>{
 const {state,show}=scene()
 Object.assign(state,{filter:'watch',search:'借阅',selected:'s2'})
 const {notice,shelf}=show()
 a.match(notice,/其他组 2 项/);a.match(notice,/data-action="filter"/)
 a.match(shelf,/data-action="clearQuery"/);a.match(shelf,/借阅/)
 a.equal(state.selected,'s2')
 state.filter='all'
 const all=show()
 a.match(all.notice,/当前详情不在列表中/);a.match(all.shelf,/借阅记录/);a.match(all.shelf,/借阅图集/)
 state.filter='watch';state.search='无关'
 a.doesNotMatch(show().notice,/其他组/)
})
