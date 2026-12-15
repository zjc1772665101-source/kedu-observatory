import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const js=name=>readFileSync(new URL('../src/'+name+'.js',import.meta.url),'utf8')
const code=js('interaction')
const pick=(a,b)=>code.slice(code.indexOf(a),code.indexOf(b,code.indexOf(a)))
function harness(){
 const a={id:'a'},b={id:'b'},c={id:'c'},state={selected:'a',filter:'active',view:'overview',logs:{q:'独立验收'},search:'',sort:'recent'}
 const list=[a,b,c],history=[],tasks={innerHTML:'',scrollTop:20}
 const visibleTasks=()=>state.search?list.filter(x=>x.id===state.search):state.filter==='active'?[a,b]:[c]
 const noop=()=>{}
 const ctx={state,all:()=>list,task:()=>list.find(t=>t.id===state.selected),visibleTasks,searchCue:()=>'',Triage:{syncFilter:noop},popup:{open:false},expanded:{matches:true},
   initialTask:()=>visibleTasks()[0]?.id||'',render:()=>history.push('replaced'),renderPulseStrip:noop,paintGlass:noop,selection:()=>history.push('scope'),
   Deck:{select(id){history.push('choose:'+id);state.selected=id;state.logs={q:''};return true}},
   taskRows:()=>visibleTasks().map(t=>t.id).join(','),$:s=>s==='#tasks'?tasks:null,$$:()=>[]}
 const update=runInNewContext(pick('function rowsOnly(', 'function view(')+'\nrowsOnly',ctx)
 return {ctx,state,history,update,tasks}
}
test('typing a query with no matches never discards the field or claims active work vanished',()=>{
 const x=harness()
 x.state.search='not-a-task';x.update()
 assert.equal(x.state.selected,'a')
 assert.ok(!x.history.includes('replaced'))
 assert.equal(x.state.logs.q,'独立验收')
 x.state.search='b';x.update()
 assert.equal(x.state.selected,'a')
 assert.equal(x.tasks.innerHTML,'b')
})
test('an explicit category change follows the result using normal per-task reading memory',()=>{
 const x=harness()
 x.state.filter='done';x.update(true)
 assert.equal(x.state.selected,'c')
 assert.ok(x.history.includes('choose:c'))
 assert.equal(x.state.logs.q,'')
})
test('a picker filters its own list without dismissing or moving the page before the reader chooses',()=>{
 const x=harness()
 x.ctx.popup.open=true;x.ctx.expanded.matches=false
 x.state.filter='done';x.update(true)
 assert.equal(x.state.selected,'a')
 assert.equal(x.tasks.innerHTML,'c')
 assert.ok(!x.history.includes('replaced'))
})
test('an empty explicit group keeps the row controls instead of destroying the filter bar',()=>{
 const x=harness()
 x.ctx.visibleTasks=()=>[];x.state.filter='watch';x.update(true)
 assert.equal(x.state.selected,'a')
 assert.ok(!x.history.includes('replaced'))
})
test('visible and announced attention counts converge on a personal-mark receipt including zero',()=>{
 let label='',counter={textContent:'18',hidden:false}
 const b={dataset:{value:'watch'},setAttribute(k,v){if(k==='aria-label')label=v},querySelector:()=>counter}
 const apply=runInNewContext('(n)=>{const all=()=>[],listedAsActive=()=>false,listedAsDone=()=>false,alertTasks=()=>Array(n),$$=()=>[b];\n'+pick('const aria={active:','const tasks=new Map(all().map(t=>[t.id,t]))\n  for(const group')+'\n}',{b})
 apply(2);assert.equal(label,'关注，2 项');assert.equal(counter.textContent,'2');assert.equal(counter.hidden,false)
 apply(0);assert.equal(counter.hidden,true);assert.equal(label,'关注，0 项')
})


function typingFixture(){
 const x=harness(),c=x.ctx
 Object.assign(c.popup,{open:true,dataset:{},close(){this.open=false},innerHTML:'选择任务'})
 x.state.modal='drawer';c.expanded.matches=false
 let set=0,body='',signals=0
 Object.defineProperty(x.tasks,'innerHTML',{get(){return body},set(v){set++;body=v}})
 x.tasks.querySelectorAll=()=>body?body.split(',').map(value=>({dataset:{value}})):[]
 c.renderPulseStrip=()=>{signals++}
 c.document={body:{classList:{remove(){}}}}
 c.clearSlip=()=>{}
 c.lastFocus=null;c.originAction=''
 const close=runInNewContext(pick('function dismiss(', 'function dataDialog(')+'\ndismiss',c)
 return {...x,close,get set(){return set},get signals(){return signals}}
}
test('抽屉里连续搜索：只更新当前列表，收起时一次性重建后面那条导航',()=>{
 const x=typingFixture()
 const input=q=>{x.state.search=q;x.update(false,true)}
 input('b');input('a');input('b')
 assert.equal(x.tasks.innerHTML,'b');assert.equal(x.state.selected,'a')
 assert.equal(x.history.length,0)
 assert.equal(x.signals,0)
 x.close();assert.deepEqual(x.history,['scope']);assert.equal(x.state.search,'b')
})
test('同一批命中项连续输入保留原节点和滚动位置，不同结果立即替换',()=>{
 const x=typingFixture();x.state.search='b';x.update(false,true);x.tasks.scrollTop=155
 x.ctx.visibleTasks=()=>[{id:'b'}]
 x.state.search='be';x.update(false,true)
 assert.equal(x.set,1)
 assert.equal(x.tasks.scrollTop,155)
 x.ctx.visibleTasks=()=>[{id:'c'}];x.state.search='c';x.update(false,true)
 assert.equal(x.set,2);assert.equal(x.tasks.scrollTop,0);assert.equal(x.tasks.innerHTML,'c')
})
test('零结果的提示与跨组数量随输入变化，不能复用空列表',()=>{
 const x=typingFixture()
 x.ctx.visibleTasks=()=>[];x.ctx.taskRows=()=>x.state.search==='no-match'?'没有匹配':'另有 2 项'
 x.state.search='no-match';x.update(false,true);assert.equal(x.tasks.innerHTML,'没有匹配')
 x.state.search='two-other';x.update(false,true);assert.equal(x.tasks.innerHTML,'另有 2 项')
})
test('显式切换分组不沿用键入捷径，也不在弹层下换掉用户所读的记录',()=>{
 const x=typingFixture();x.state.filter='done';x.update(true)
 assert.equal(x.tasks.innerHTML,'c')
 assert.equal(x.state.selected,'a')
 assert.equal(x.history.length,0)
 x.close(false);assert.deepEqual(x.history,['scope'])
})


test('同编号命中但原因改变：仅线索改变才更新行，标题命中移除线索',()=>{
 const x=typingFixture();x.ctx.visibleTasks=()=>[{id:'a'}]
 let found=''
 x.tasks.querySelectorAll=()=>[{dataset:{value:'a',found}}]
 x.ctx.searchCue=()=>x.state.search.startsWith('栗')?'栗子 · 批处理':''
 x.ctx.taskRows=()=>{found=x.ctx.searchCue();return 'a'}
 const input=q=>{x.state.search=q;x.update(false,true)}
 input('栗');assert.equal(x.set,1)
 input('栗子');assert.equal(x.set,1)
 input('晨间');assert.equal(x.set,2);assert.equal(found,'')
})

test('跨组快捷跳转：没有任务搜索时同步可见列表，已有搜索时保持原意',()=>{
 const run=q=>{
  const x=harness(),c=x.ctx
  x.state.modal='jump';x.state.search=q;c.popup.open=true
  c.boardCollection=(scope,id)=>{assert.equal(scope,'all');assert.equal(id,'c');return q?'active':'all'}
  c.rowsOnly=()=>x.history.push('scope:'+c.state.filter)
  const choose=runInNewContext(pick('function choose(', 'function refreshLog(')+'\nchoose',c)
  choose('c');return x
 }
 const x=run('');assert.equal(x.state.filter,'all');assert.equal(x.state.selected,'c')
 assert.deepEqual(x.history,['scope:all','choose:c'])
 const y=run('b');assert.equal(y.state.filter,'active');assert.equal(y.state.search,'b')
 assert.deepEqual(y.history,['choose:c'])
})
