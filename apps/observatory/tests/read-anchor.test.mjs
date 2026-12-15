import test from 'node:test'
import {strict as a} from 'node:assert'
import {runInNewContext} from 'node:vm'
import {readFileSync} from 'node:fs'
const read=n=>readFileSync(new URL('../src/'+n,import.meta.url),'utf8')
const source=read('bench.js'),view=read('views.js')
const code=source.slice(source.indexOf('function beforeRead(){'),source.indexOf('function actionFeedback('))
function stage(){
 const state={selected:'task',view:'evidence',mode:'live',data:{tasks:[{id:'task'}],events:[]},link:'ok'}
 let y=638,base=461,rows=[[580,'e:first'],[905,'e:now'],[1188,'r:paid']],max=1100,turning=false,walks=0
 const section=top=>({getBoundingClientRect(){walks++;return {top:top()-y,bottom:top()-y+104}}})
 const body=section(()=>base),nodes=()=>rows.map(([v,k])=>({...section(()=>v),dataset:{readKey:k}}))
 const document={documentElement:{get scrollTop(){return y},dataset:{historical:'no'}}}
 const window={get scrollY(){return y},scrollBy:(x,d)=>y=Math.min(max,Math.max(0,Math.round(y+d)))}
 const noop=()=>{},dom={'#body':body,'#sync strong':{textContent:'已连接'},'#scope':{},'#sync':{},'#notices':{contains:()=>false,_notice:'',set innerHTML(x){base+=x?45:-45}}}
 const glue=view.slice(view.indexOf('function connectionHealth()'),view.indexOf('function filterTabs('))
 const sim=runInNewContext(code+'\n'+glue+'\n;({get:()=>pinReading(),move:afterRead,draw:syncLine})',{
  state,document,window,innerHeight:844,task:()=>state.data.tasks[0],facts:()=>({}),$:s=>s==='#book.turning'?turning:dom[s]||null,$$:s=>s.includes('read-key')?nodes():[],
  renderPulseStrip:noop,syncResources:noop,changeBar:noop,testing:()=>false,icon:()=>'',button:()=>'',esc:String})
 return {...sim,state,walks:()=>walks,shift:(dy,extra=0)=>{base+=dy;rows=rows.map(x=>[x[0]+dy+extra,x[1]])},read:()=>y,max:n=>max=n,pull:()=>turning=true,top:()=>y=0}
}
test('证据页：正文上方换行与新增一项凭据，同一证据仍在原处',()=>{
 const h=stage(),anchor=h.get()
 a.equal(anchor.target,'e:now')
 h.shift(70,42);a.ok(h.move(anchor));a.equal(h.read(),750)
 h.shift(-70,-42);a.ok(h.move(anchor));a.equal(h.read(),638)
})
test('没有新回执的轮询不量布局；503 出现时补偿新增提示高度',()=>{
 const h=stage();h.state.view='collab';h.draw();a.equal(h.walks(),0)
 h.state.link='offline';h.draw();a.equal(h.read(),683)
 a.ok(h.walks()>=2)
})
test('同一阅读位置绝不套到另一个任务或盖掉手势，顶部不拉动',()=>{
 for(const action of [h=>h.state.selected='other',h=>h.state.view='collab',h=>h.pull()]){
  const h=stage(),p=h.get();h.shift(70);action(h);a.equal(h.move(p),false);a.equal(h.read(),638)
 }
 const h=stage();h.top();a.equal(h.get(),null)
})
test('内容缩短至页尾，不能按原位恢复时不谎报成功',()=>{
 const h=stage(),p=h.get();h.shift(70);h.max(670)
 a.equal(h.move(p),false);a.equal(h.read(),670)
})
