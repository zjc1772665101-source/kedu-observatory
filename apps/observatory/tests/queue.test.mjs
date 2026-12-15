import {test} from 'node:test'
import a from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import * as model from '../src/contract.mjs'
const code=name=>readFileSync(new URL('../src/'+name+'.js',import.meta.url),'utf8')
const event=code('interaction')
const labels=['校对图集','借阅记录','会议录音']
function scene(){
 const at='2026-12-13T11:04:02.000Z'
 const data=model.snapshot({schema:1,stream:'read',revision:7,observedAt:at,events:[],
  tasks:labels.map((title,i)=>({title,id:'test-'+i,updatedAt:at,source:'agent',staleAfter:720,group:'目录',
   phase:i===2?'failed':'running',actor:{name:i===1?'桔子':'松果'},confirmedAt:at}))})
 const state={mode:'sample',data,filter:'active',search:'',selected:'test-0',sort:'default'}
 let checks=0
 const api=runInNewContext(code('views')+code('overview')+'\n;({sidebar,taskRows,visibleTasks})',
  {...model,state,stateOf(t,now){checks++;return model.stateOf(t,now)},
   window:{addEventListener(){}},document:{querySelector(){return null},documentElement:{dataset:{}}},matchMedia:()=>({matches:false}),ICONS:{},VARIANT:'offline',ResizeObserver:class{observe(){}}})
 return {state,api,checks:()=>checks}
}
const openDrawer=({compact=false,search=false,found=true,target=1302,top=70}={})=>{
 const sheet={scrollHeight:2360,clientHeight:300,scrollTop:0,getBoundingClientRect:()=>({top})}
 const list={scrollHeight:2112,clientHeight:compact?2112:576,scrollTop:0,getBoundingClientRect:()=>({top:164})}
 const card={getBoundingClientRect:()=>({top:target,height:82})},field={focus(){this.active=true}}
 const map={'.task-card.chosen':found?card:null,'#tasks':list,'.dialog-inner':sheet,'#taskSearch':field}
 const args=[]
 const run=runInNewContext(event.slice(event.indexOf('function showDrawer('),event.indexOf('function restoreAnchor('))+'\nshowDrawer',
  {$:q=>map[q],popup:{querySelector:q=>map[q]},all:()=>[{}],dialog:(...x)=>args.push(x),
   sidebar:()=>'',drawerTools:()=>'<nav>快捷</nav>'})
 run(search)
 return {sheet,list,field,args}
}
test('矮屏重开任务列表，把选中项带回实际滚动的外层',()=>{
 const {sheet,list}=openDrawer({compact:true})
 a.equal(list.scrollTop,0)
 a.ok(1302-sheet.scrollTop>=70&&1302-sheet.scrollTop+82<=370)
})
test('标准视窗仍只调整列表，不拖动底下正文；首项与缺选项不做空滚动',()=>{
 const {sheet,list}=openDrawer()
 a.equal(sheet.scrollTop,0)
 a.ok(1302-list.scrollTop>=164&&1302-list.scrollTop+82<=740)
 a.equal(openDrawer({target:166}).list.scrollTop,0)
 a.equal(openDrawer({compact:true,target:215}).sheet.scrollTop,0)
 a.equal(openDrawer({target:520}).list.scrollTop,0)
 a.equal(openDrawer({found:false}).list.scrollTop,0)
})
test('从键盘搜索进入时直接留在输入行，不先跳过数十条结果',()=>{
 const {field,sheet,list}=openDrawer({search:true})
 a.equal(field.active,true)
 a.equal(sheet.scrollTop+list.scrollTop,0)
})
test('抽屉只保留一份检索、排序与分组，工具进入同一标题行',()=>{
 const {api}=scene(),mark=api.sidebar(true)
 a.equal(openDrawer().args[0][4],'<nav>快捷</nav>')
 for(const x of ['id="taskSearch"','data-action="sort"','id="filters"'])a.equal(mark.split(x).length,2)
 a.doesNotMatch(mark,/<kbd>|class="rail-head"/)
 a.match(api.sidebar(false),/<kbd>\/<\/kbd>/)
})
test('检索词在当前组没有结果却命中其他组时，显式提供跨组入口，保留查询和当前任务',()=>{
 const {state,api}=scene();state.filter='watch';state.search='桔子'
 a.equal(api.visibleTasks().length,0)
 a.match(api.taskRows(),/在全部中查看 1 项/)
 a.equal(state.selected,'test-0');a.equal(state.filter,'watch')
 state.filter='all';a.equal(api.visibleTasks()[0].title,'借阅记录')
 a.equal(state.search,'桔子')
})
test('确实无匹配时可清除，空白、大小写与全角不干扰结果；不把搜索词当 HTML',()=>{
 const {state,api}=scene();state.search=' </input><b> '
 const html=api.sidebar(true)
 a.doesNotMatch(html,/<\/input><b>|在全部中/)
 a.match(html,/清除搜索/)
 state.search=' ＴＥＳＴ-１ ';a.equal(api.visibleTasks()[0].id,'test-1')
 state.search='   ';a.equal(api.visibleTasks().length,2)
})
test('按关注排序一次只取一遍每项权重，不变动输入顺序',()=>{
 const {state,api,checks}=scene();state.filter='all';state.sort='priority'
 const snapshot=state.data.tasks.slice()
 a.equal(api.visibleTasks()[0].phase,'failed')
 a.ok(checks()<=snapshot.length)
 a.deepEqual(snapshot,state.data.tasks)
})


const stops=html=>Array.from(html.matchAll(/<button [^>]+data-action="task"[^>]+>/g),m=>m[0]).map(b=>b.includes('tabindex="-1"')?-1:b.includes('tabindex="0"')?0:null)
test('侧栏按当前任务而不是第一个结果给出单个 Tab 入口，无匹配则无空入口',()=>{
 const {state,api}=scene();state.selected='test-1'
 a.deepEqual(stops(api.sidebar()),[-1,0])
 a.deepEqual(stops(api.sidebar(true)),[-1,0])
 state.filter='all';a.deepEqual(stops(api.sidebar()),[-1,0,-1])
 state.search='校对';a.deepEqual(stops(api.sidebar()),[0])
 state.search='拼写错误';a.deepEqual(stops(api.sidebar()),[])
})
function controls(){
 const a=event.indexOf(' function controls(t'),b=event.indexOf(' function dismissNotice(',a)
 return runInNewContext(event.slice(a,b)+'\ncontrols',{
  current:t=>({state:t.done?'handled':'none',revision:2}),icon:()=>'',esc:x=>x,
  choice:(op,content,label,attrs='')=>'<button data-mark="'+op+'" '+attrs+'>'+content+'</button>'
 })
}
test('非焦点行的稍后/搞定/更多不再制造 3 倍 Tab 停点；主卡的标记保留',()=>{
 const render=controls()
 for(const done of [true,false]){
  const task={done,title:'调试',attempt:1,id:'a'}
  a.equal((render(task,false).match(/tabindex="-1"/g)||[]).length,3)
  a.doesNotMatch(render(task),/tabindex="-1"/)
  a.doesNotMatch(render(task,true),/tabindex="-1"/)
  a.match(render(task,false),done?/data-mark="none"/:/data-mark="done"/)
 }
})
function buildRail(){
 const current=0,rows=[0,1,2].map(i=>{
  const card={tabIndex:i===current?0:-1,dataset:{value:'r'+i},tagName:'BUTTON',matches:k=>k.split(',').includes('.task-card')}
  const actions=[0,1].map(()=>({tagName:'BUTTON',tabIndex:card.tabIndex,matches:k=>k.split(',').includes('.mark-act')}))
  const wrap={querySelector:k=>k==='.task-card'?card:null,querySelectorAll:k=>k==='.mark-act'?actions:[]}
  const el=k=>k==='#tasks'?list:k==='.rail-entry'?wrap:null
  for(const b of [card,...actions])b.closest=el
  card.focus=()=>{focus=card;handles.focusin?.({target:card})}
  card.scrollIntoView=()=>{seen=card}
  return {card,actions}
 })
 const cards=rows.map(r=>r.card),list={querySelector:()=>cards.find(c=>c.tabIndex===0),querySelectorAll:()=>cards}
 let focus,seen
 const handles={},from=event.indexOf('function queueCard('),to=event.indexOf('expanded.addEventListener')
 const ctx={document:{addEventListener:(k,f)=>{handles[k]=f}},Triage:{engaged:()=>false},composing:false,replayTimer:0,state:{modal:''},
  popup:{open:false},window:{getSelection:()=>null},$$:()=>cards,task:()=>({})}
 runInNewContext(event.slice(from<0?event.indexOf("document.addEventListener('keydown',e=>"):from,to),ctx)
 const key=(target,k,flags={})=>{focus=seen=undefined;let blocked=false
  handles.keydown({target,key:k,preventDefault(){blocked=true},...flags})
  return [blocked,cards.indexOf(focus),cards.indexOf(seen)]}
 return {rows,cards,key,enter:target=>handles.focusin?.({target}),tabs:()=>rows.map(({card,actions})=>[card,...actions].map(c=>c.tabIndex))}
}
test('上下 / 首尾键在侧栏移动聚焦和标记位，但不打开无关的详情',()=>{
 const {rows,cards,key,tabs,enter}=buildRail()
 a.deepEqual(key(cards[0],'End'),[true,2,2]);a.deepEqual(tabs(),[[-1,-1,-1],[-1,-1,-1],[0,0,0]])
 a.deepEqual(key(rows[2].actions[0],'ArrowUp'),[true,1,1]);a.deepEqual(tabs(),[[-1,-1,-1],[0,0,0],[-1,-1,-1]])
 a.deepEqual(key(cards[1],'Home'),[true,0,0]);a.deepEqual(key(cards[0],'ArrowDown'),[true,1,1])
 enter(rows[2].actions[1]);a.deepEqual(tabs(),[[-1,-1,-1],[-1,-1,-1],[0,0,0]])
})
test('修饰键和输入法不切换侧栏入口，Tab 可正常离开',()=>{
 const {cards,key}=buildRail()
 for(const flag of ['ctrlKey','metaKey','altKey','shiftKey','isComposing'])a.deepEqual(key(cards[0],'ArrowDown',{[flag]:true}),[false,-1,-1])
 a.deepEqual(key(cards[0],'Tab'),[false,-1,-1])
})


test('桌面任务列表标题只数看得见的行，总数留在全部页签',()=>{
 const {state,api}=scene()
 for(const [filter,search,n] of [['all','',3],['active','',2],['watch','',1],['watch','桔子',0],['all','桔子',1],['done','',0]]) {
  Object.assign(state,{filter,search})
  const html=api.sidebar()
  a.equal(html.match(/<h2>任务列表<\/h2><span class="count">(\d+)<\/span>/)[1],String(n))
  a.equal((html.match(/data-action="task"/g)||[]).length,n)
  a.ok(html.includes('aria-label="全部，3 项"'))
 }
})
