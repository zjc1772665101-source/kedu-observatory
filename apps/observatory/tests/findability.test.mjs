import {test} from 'node:test'
import a from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import * as model from '../src/contract.mjs'
import {examples} from '../src/examples.mjs'
const code=name=>readFileSync(new URL('../src/'+name+'.js',import.meta.url),'utf8')
const text=html=>html.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim()
const bundle=[code('views'),code('overview'),code('bench').slice(code('bench').indexOf('function renderJump('),code('bench').indexOf('// A single place for the version')),
 '({leadMarkup,taskRows,eventRows,visibleTasks,summaryView,anyTag,filteredLogs,logResult,actorPanel,logsFor,renderJump})'].join('\n')
function fixture(change=()=>{}){
 const raw=examples();change(raw)
 const data=model.snapshot(raw),t=data.tasks.find(t=>t.id==='research'),e=data.events.find(v=>v.taskId===t.id)
 const state={mode:'sample',data,filter:'active',search:'',selected:t.id,view:'overview',sort:'default',logs:{q:'',limit:30},newIds:new Set(),unfolded:new Set(),reading:'made'}
 const toolbar={'#jumpSearch':{value:''},'#jumpList':{}}
 const pane=runInNewContext(bundle,{...model,state,window:{addEventListener(){}},document:{querySelector:q=>toolbar[q],documentElement:{dataset:{}}},
  matchMedia:()=>({matches:false}),ICONS:{},VARIANT:'offline',ResizeObserver:class{observe(){}}})
 return {t,e,pane,state,toolbar}
}
test('单行列表：仅折叠重复的机械前缀，不修改原始回报、标题和处置描述',()=>{
 const {t,pane}=fixture()
 const row=text(pane.taskRows([t]))
 a.match(row,/已发起 尚未收到启动回执/)
 a.doesNotMatch(row,/已发起 已发起/)
 a.match(text(pane.leadMarkup(t)),/已发起委派，尚未收到启动回执。/)
 const warning={...t,phase:'failed',note:'失败，重试次数已用尽。'}
 a.match(text(pane.taskRows([warning])),/失败，重试次数已用尽。/)
})
test('署名和来源名称相同才合并；不同来源、重试、原始记录仍保留',()=>{
 const {t,e,pane}=fixture()
 const row=x=>text(pane.eventRows([x]))
 a.doesNotMatch(row(e),/任务协调 · 任务协调/)
 a.match(row(e),/任务协调/)
 a.match(row({...e,actor:'洛'}),/洛 · 任务协调/)
 a.match(row({...e,attempt:2}),/第 2 次尝试/)
 a.match(row(e),/已发起，未收到启动或实际模型证明/)
 a.equal(t.note,'已发起委派，尚未收到启动回执。')
})

test('侧栏、抽屉、快速切换共用一份模型匹配，标注回执而不把要求当实证',()=>{
 const {pane,state,toolbar}=fixture(),ids=()=>Array.from(pane.visibleTasks(),t=>t.id)
 for(const q of ['Astra Max','ＡＳＴＲＡ−ｍａｘ','astra · max','asTrAMax']){
  state.search=q
  a.deepEqual(ids(),['audio'])
  a.match(text(pane.taskRows()),/实证 · 栗子 · Astra · Max/)
  toolbar['#jumpSearch'].value=q;pane.renderJump()
  const result=text(toolbar['#jumpList'].innerHTML)
  a.match(result,/实证 · 栗子 · Astra · Max/);a.match(result,/代码样例回归检查/)
 }
 state.search='xhigh'
 a.ok(ids().includes('research'))
 const paneText=text(pane.taskRows([state.data.tasks.find(t=>t.id==='research')]))
 a.match(paneText,/要求 · 青禾 · Astra · xhigh/);a.doesNotMatch(paneText,/实证/)
 a.match(text(pane.taskRows()),/实证 · 松针 · Astra · xhigh/)
 a.equal(pane.anyTag(state.data.tasks.find(t=>t.id==='research'),'---'),false)
})
test('列表只补一处隐含线索；无检索、标题命中与切换清空后不加行',()=>{
 const {pane,state,t}=fixture(),cue=()=>text(pane.taskRows())
 state.search='青禾';a.match(cue(),/青禾 · 检索/);a.doesNotMatch(cue(),/要求 · 青禾/)
 state.search='南风';a.match(cue(),/南风 · 音频验收/);a.match(cue(),/南风 · 回归检查/)
 state.search='拆分章节';a.match(cue(),/松针 · 拆分章节/)
 state.search='图形计算实例';a.match(cue(),/资源 · 图形计算实例/)
 state.search='资料整理';a.match(cue(),/松针 · 资料整理/)
 state.search='语音制作';a.match(cue(),/分组 · 语音制作/)
 state.search=t.id;a.match(cue(),/标识 · research/)
 for(const q of ['晨间','  ','']){state.search=q;a.doesNotMatch(pane.taskRows(),/task-find/)}
})
test('更新同一任务编号时不复用旧模型实证；新要求和原实证分开匹配',()=>{
 const {pane,state}=fixture(raw=>{raw.tasks[0].actor={...raw.tasks[0].actor,requested:'Astra Pro'}})
 const t=state.data.tasks[0]
 state.search='Astra Pro';a.match(text(pane.taskRows([t])),/要求 · 栗子 · Astra Pro/)
 state.search='Astra Max';a.match(text(pane.taskRows([t])),/实证 · 栗子 · Astra · Max/)
 const fresh={...t,steps:[],actor:{...t.actor,confirmed:'',proof:null}}
 a.equal(pane.anyTag(fresh,'Max'),false)
 a.equal(pane.anyTag(fresh,'Astra Pro'),true)
 state.search='Astra';a.doesNotMatch(text(pane.taskRows([fresh])),/实证/)
})

test('快捷查找：默认保留七条起点，键入时不把其余十条藏起来',()=>{
 const {pane,toolbar}=fixture(raw=>{
  for(let i=1;i<=17;i++)raw.tasks.push({...raw.tasks[2],id:'sample-'+i,title:'周刊合订本 · 第 '+i+' 期'})
 })
 const list=toolbar['#jumpList'],query=s=>{toolbar['#jumpSearch'].value=s;pane.renderJump();return list.innerHTML}
 a.equal((query('').match(/data-action="task"/g)||[]).length,7)
 list.scrollTop=610
 a.equal((query('周刊').match(/data-action="task"/g)||[]).length,17)
 a.equal(list.scrollTop,0)
 a.match(text(list.innerHTML),/第 17 期/)
 a.match(text(query('第 16 期')),/第 16 期/)
 a.match(text(query('不存在的期号')),/没有匹配/)
})
test('快捷查找：先找题名，再找角色；若是步骤的模型，不冒充负责人',()=>{
 const {pane,toolbar,state}=fixture(raw=>{raw.tasks.push({...raw.tasks[2],id:'m',title:'XHIGH 速度回归'})})
 const list=toolbar['#jumpList'],query=s=>{toolbar['#jumpSearch'].value=s;pane.renderJump();return text(list.innerHTML)}
 const matches=query('xhigh')
 a.ok(matches.indexOf('XHIGH 速度回归')<matches.indexOf('晨间听读'))
 a.match(matches,/子任务实证 · 松针 · Astra · xhigh/)
 a.match(matches,/子任务要求 · 南风 · Astra · xhigh/)
 state.search='xhigh'
 a.match(text(pane.taskRows()),/子任务实证 · 松针 · Astra · xhigh/)
 a.match(text(pane.taskRows()),/子任务要求 · 南风 · Astra · xhigh/)
})

test('快捷查找：不为同一批、同一线索的结果重新布局；命中原因或任务变化立即刷新',()=>{
 const {pane,toolbar}=fixture(),list=toolbar['#jumpList']
 let writes=0
 Object.defineProperty(list,'innerHTML',{set(){writes++}})
 const run=s=>{toolbar['#jumpSearch'].value=s;pane.renderJump()}
 run('Astra Pers');list.scrollTop=18;run('Astra Persistent')
 a.equal(writes,1);a.equal(list.scrollTop,18)
 run('移动');a.equal(writes,2);a.equal(list.scrollTop,0)
 run('移动端');a.equal(writes,2)
 run('晨间');a.equal(writes,3)
})
