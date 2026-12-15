import {test} from 'node:test'
import {strict as a} from 'node:assert'
import {runInNewContext} from 'node:vm'
import {readFileSync} from 'node:fs'
import {stateOf} from '../src/contract.mjs'
const source=readFileSync('src/interaction.js','utf8'),views=readFileSync('src/views.js','utf8')
const slice=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)))
const noop=()=>{}
function stage(){
 const t={id:'a',title:'图集',phase:'running',resources:[],steps:[],progressAt:new Date(0).toISOString(),updatedAt:new Date(0).toISOString(),staleAfter:90,source:'agent'}
 const state={data:{tasks:[t]},mode:'live',view:'overview',selected:'a'}
 let at=1000,shown=0,detailViews=0,tick,drafts='',prevent=false,screen=''
 const hooks=new Map(),listen=(evt,fn)=>hooks.set(evt,fn)
 const popup={open:false,addEventListener:listen}
 const nodes=new Map(),node=q=>{if(!nodes.has(q))nodes.set(q,{addEventListener:listen,scrollTop:0,getBoundingClientRect:()=>({top:200}),contains:()=>false});return nodes.get(q)}
 const view={document:{addEventListener:listen,activeElement:null,hidden:false},window:{addEventListener:listen,scrollY:0,getSelection:()=>({toString:()=>drafts}),scrollBy:noop},state,all:()=>[t],task:()=>t,
  now:()=>at,facts:x=>stateOf(x,at),stateOf,phaseFor:x=>stateOf(x,at).stale?'状态过期':'运行中',age:noop,taskDay:{format:x=>Math.floor(x/86400000)},expanded:{matches:false},$:node,$$:()=>[],syncLine(){},syncResources(){},updateRead:noop,restoreAnchor:()=>noop,sidebar:()=>'',selection:noop,paintGlass:noop,
  detail(){detailViews++},syncStepAge(){},hero(){shown++;screen=stateOf(t,at).stale?'过期':'可用'},
  Triage:{engaged:()=>prevent},Deck:{busy:()=>false},popup,beforeRead:()=>null,afterRead:()=>false,composing:false,buffered:()=>popup.open||prevent||drafts||state.view!=='overview',
  setInterval:fn=>{tick=fn},queueMicrotask:f=>f(),requestAnimationFrame:f=>f(),setTimeout:f=>f()}
 const code=slice(source,'function readingSelection(','function buffered(')+slice(source,'function render({','function initialTask(')+slice(source,"let prevFlags=''","/* Personal marks")
 runInNewContext(code+'\n;render({actions:false})',view)
 return {t,state,stats:()=>[shown,detailViews,screen],popup,tick:x=>{at=x;tick()},resume:n=>hooks.get(n)?.(),select:x=>drafts=x,protect:x=>prevent=x}
}
test('同一快照第一次与连续十秒刻度都不重建主卡、详情和草稿',()=>{
 const h=stage()
 h.tick(10000);h.tick(20000);a.deepEqual(h.stats(),[1,1,'可用'])
})
test('负责人面板保护原位：在里面过期，关闭即呈现过期，不要等下一次写入',()=>{
 const h=stage()
 h.tick(20000);h.popup.open=true
 const before=h.stats()
 h.tick(92000);a.deepEqual(h.stats(),before)
 h.popup.open=false;h.resume('close')
 a.deepEqual(h.stats(),[before[0]+1,before[1],'过期'])
 h.tick(100000);a.equal(h.stats()[0],before[0]+1)
})
test('停在历史或协作时可以独立更新时效，不碰阅读面板',()=>{
 for(const page of ['history','collab','evidence']){
  const h=stage();h.state.view=page;h.tick(92000)
  a.deepEqual(h.stats(),[2,1,'过期'])
 }
})
test('保留文字选区，解除后补一次过期状态；资源在整项时效前单独过期',()=>{
 const h=stage();h.select('选中')
 h.tick(92000);a.equal(h.stats()[2],'可用')
 h.select('');h.resume('selectionchange');a.equal(h.stats()[2],'过期')
 const r=stage();r.t.resources=[{at:new Date(-30000).toISOString(),state:'active'}];r.tick(50000)
 const before=r.stats();r.tick(62000)
 a.deepEqual(r.stats(),[before[0]+1,before[1],'可用'])
})
test('重复 503 的提示保留重试按钮；恢复后把原焦点送回工具栏刷新',()=>{
 const state={mode:'live',data:{tasks:[{}],events:[]},link:'offline',modal:''}
 let writes=0,next='下一步',ret=0
 const button={dataset:{action:'refresh'}},document={documentElement:{dataset:{}},activeElement:null}
 const notice={value:'',set innerHTML(v){this.value=v;writes++},get innerHTML(){return this.value.replace('X />','X></path>')},contains:n=>n===button,querySelector:()=>null}
 const focus={focus:()=>ret++},heading={lastChild:{nodeType:3,get nodeValue(){return next},set nodeValue(v){next=v}}}
 const data={'#notices':notice,'#sync strong':{textContent:''},'#sync':{},'#scope':{},'.target-refresh':focus,'#hero .next:not(.finished) b':heading}
 const run=runInNewContext(slice(views,'function connectionHealth()', 'function filterTabs(')+';syncLine',{state,document,$:s=>data[s]||null,task:()=>({}),facts:()=>({}),button:()=>'<button>',esc:String,renderPulseStrip:noop,syncResources:noop,testing:()=>false,changeBar:noop,icon:()=>'<path X />'})
 run();document.activeElement=button;run();a.equal(writes,1);a.equal(next,'上次计划')
 state.link='ok';run();a.equal(writes,2);a.equal(ret,1);a.equal(next,'下一步')
})

function quietBoard(link='none',count=0){
 const state={mode:'live',data:{tasks:Array.from({length:count},()=>({})),events:[],revision:5},link,modal:'',pause:false,checkedAt:'08:30:00'}
 const doc={documentElement:{dataset:{}},activeElement:null,hidden:false}
 const nil={innerHTML:''},notice={contains:()=>false},stamp={textContent:''},alert={textContent:''}
 const nodes={'#nil':nil,'#notices':notice,'#sync strong':{textContent:''},'#sync':{},'#scope':{},'#emptyRead':stamp,'#spoken':alert}
 const line=slice(views,'function connectionHealth()', 'function filterTabs(')
 const empty=views.slice(views.indexOf('function nil()'),views.indexOf('\n}',views.indexOf('function nil()'))+2)
 let next=204,frames=0,feedback=[]
 const ctx={state,document:doc,requestIndex:0,aborter:null,timer:null,AbortController,
  fetch:async()=>new Response(next===200?'{}':null,{status:next,headers:{'content-type':'application/json'}}),limitedBody:async()=> '{}',snapshot:()=>state.data,advance:previous=>previous,
  $:s=>nodes[s]||null,task:()=>null,all:()=>state.data.tasks,facts:()=>({}),button:(_,l)=>'<button>'+l+'</button>',esc:String,clock:x=>x,
  renderPulseStrip:noop,syncResources:noop,testing:()=>false,changeBar:noop,icon:()=>'',VARIANT:'private',
  setTimeout:()=>1,clearTimeout:noop,planPoll:noop,buffered:()=>false,Glass:{light:noop},toast:noop}
 const api=runInNewContext([line,empty,slice(source,'async function refresh(manual)','function pause(){'),
  '({nil,syncLine,connectionHealth,refresh})'].join('\n'),ctx)
 ctx.render=()=>{frames++;api.nil();api.syncLine()}
 nodes['.target-refresh']={classList:{add:noop,remove:noop},isConnected:true}
 ctx.actionFeedback=(_,v)=>feedback.push(v)
 return {state,api,get html(){return nil.innerHTML},get notice(){return notice.innerHTML},get frames(){return frames},
  get at(){return stamp.textContent},get spoken(){return alert.textContent},feedback,read:async(code,manual=false)=>{next=code;await api.refresh(manual)}}
}
test('空列表拦截回退版本不再叫用户去看示例；本机空快照仍可换文件',()=>{
 const q=quietBoard('older');q.api.nil()
 a.match(q.html,/版本/);a.doesNotMatch(q.html,/示例|脱敏|没有可展示/)
 q.state.mode='file';q.state.link='static';q.api.nil();a.match(q.html,/数据来源/)
})
test('页面读取和任务核查有别；暂停时不承诺每五秒刷新，恢复后只动时标',()=>{
 const q=quietBoard();q.api.nil();q.api.syncLine()
 a.match(q.html,/页面读取/);a.doesNotMatch(q.html,/自动检查|已核对/)
 a.equal((q.html.match(/<button>/g)||[]).length,1)
 a.equal(q.at,'08:30:00')
 q.state.checkedAt='08:30:05';q.api.syncLine();a.equal(q.at,'08:30:05')
 q.state.pause=true;q.api.syncLine();a.match(q.api.connectionHealth(),/暂停/)
})
test('空队列 → 中断 → 原空队列 200：恢复说明，不用刷新浏览器',async()=>{
 const q=quietBoard('none');q.api.nil()
 await q.read(503);a.match(q.html,/无法连接/)
 await q.read(200);a.equal(q.state.link,'none');a.doesNotMatch(q.html,/无法连接/);a.match(q.html,/等待/)
})
test('204 不是网络故障；重复等待和重复断连不重建整张卡片，焦点留在原处',async()=>{
 const q=quietBoard('loading');await q.read(204,true);a.equal(q.state.link,'none')
 a.doesNotMatch(q.spoken,/未成功/);a.equal(q.feedback.at(-1),true);a.equal(q.frames,1)
 await q.read(204);a.equal(q.frames,1)
 await q.read(503);await q.read(503);a.equal(q.frames,2)
})
test('已有任务收到空记录，不退回“等第一条”，仍标明历史记录',async()=>{
 const q=quietBoard('ok',1);await q.read(204,true)
 a.equal(q.state.data.tasks.length,1);a.match(q.notice,/上次记录/);a.doesNotMatch(q.notice,/首条任务/)
 a.equal(q.feedback.at(-1),false)
})

test('手动刷新成功后不会继续报“正在检查更新”；断连时保留完整的历史字样',async()=>{
 const q=quietBoard('none');await q.read(200,true)
 a.doesNotMatch(q.spoken,/正在检查/)
 const known=quietBoard('ok',1);await known.read(503)
 a.match(known.notice,/>上次记录 · 自动重试</)
})

function receiptTest(){
 const timers=new Map(),noop=()=>{},status=()=>{const marks=new Set();return {textContent:'',hidden:true,classList:{add:x=>marks.add(x),remove:x=>marks.delete(x)},visible:()=>marks.has('on')}}
 const panel=status(),spoken=status(),dialog=status(),popup={open:false}
 const nodes={'#notify':panel,'#spoken':spoken,'#dialogStatus':dialog}
 const state={mode:'live',data:{tasks:[{id:'a'}]},link:'ok',etag:'valid'}
 let next=304,n=0
 const ctx={state,popup,notifyTimer:null,requestIndex:0,timer:null,aborter:null,AbortController,document:{hidden:false},
  $:s=>nodes[s]||null,task:()=>null,setTimeout:(fn,wait)=>{const id=++n;timers.set(id,{fn,wait});return id},clearTimeout:k=>timers.delete(k),
  fetch:async()=>new Response(null,{status:next,headers:{etag:'valid'}}),syncLine:noop,Glass:{light:noop},buffered:()=>true,planPoll:noop}
 const api=runInNewContext([slice(source,'function toast(','let pendingGlassFull'),slice(source,'async function refresh(manual)','function pause(){'),';({toast,refresh})'].join('\n'),ctx)
 return {panel,spoken,popup,dialog,toast:api.toast,refresh:(code,manual=true)=>{next=code;return api.refresh(manual)},
  expire:()=>{const t=[...timers.entries()].sort((a,b)=>a[1].wait-b[1].wait)[0];if(t){timers.delete(t[0]);t[1].fn()}},
  reconnect:()=>{state.etag='valid'}}
}
test('刷新断连后撤下自己的旧成功提示，恢复后不保留过期的读屏错误',async()=>{
 const h=receiptTest();await h.refresh(304);a.equal(h.panel.visible(),true)
 await h.refresh(503);a.equal(h.panel.visible(),false);a.equal(h.panel.textContent,'');a.match(h.spoken.textContent,/未成功/)
 h.reconnect();await h.refresh(304,false);a.equal(h.spoken.textContent,'')
})
test('旧的读取结果不会滞留在来源弹层，也不抹掉后来保存的反馈',async()=>{
 const h=receiptTest();h.popup.open=true;await h.refresh(304);a.equal(h.dialog.hidden,false)
 await h.refresh(503);a.equal(h.dialog.hidden,true);a.equal(h.dialog.textContent,'')
 h.reconnect();await h.refresh(304);h.toast('备忘已保存');await h.refresh(503)
 a.equal(h.dialog.textContent,'备忘已保存');a.equal(h.dialog.hidden,false)
})
test('消息淡出后不留给屏幕阅读器；中途换成下一条时原动画不能提前清掉它',()=>{
 const h=receiptTest();h.toast('第一条');h.expire()
 a.equal(h.panel.visible(),false);a.equal(h.panel.textContent,'第一条')
 h.toast('第二条');a.equal(h.panel.visible(),true);a.equal(h.panel.textContent,'第二条')
 h.expire();a.equal(h.panel.visible(),false);a.equal(h.panel.textContent,'第二条')
 h.expire();a.equal(h.panel.textContent,'')
})
