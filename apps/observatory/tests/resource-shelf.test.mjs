import test from 'node:test'
import {strict as a} from 'node:assert'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import * as contract from '../src/contract.mjs'
const read=n=>readFileSync(new URL('../src/'+n,import.meta.url),'utf8')
const script=read('views.js')+'\n'+read('overview.js')+'\n;({syncResources,taskRows})'
const at=n=>new Date(1797156000000+n*60000).toISOString()
function rail(){
 let ms=Date.parse(at(2))
 const make=(id,atMinute=0,cancelled=false)=>({id,title:'核对任务 '+id,actor:{name:'执行员'},phase:cancelled?'cancelled':'running',source:'agent',group:'检查',updatedAt:at(0),confirmedAt:at(0),staleAfter:600,resources:id==='local'?[]:[{id:'cpu',name:'算力',source:'service',at:at(atMinute),state:'active',rate:2,used:0,unit:'CU',mustRelease:true}]})
 const data=contract.snapshot({schema:1,stream:'test',revision:1,observedAt:at(2),tasks:[make('north'),make('south',-7),make('local'),make('await',0,true)],events:[]})
 const state={mode:'live',link:'ok',data,selected:'local',modal:'',view:'overview',filter:'all'}
 let pills=[],mutations=0
 const document={querySelector:()=>null,querySelectorAll:s=>s.includes('cost')?pills:[]}
 const ui=runInNewContext(script,{...contract,document,state,ICONS:{},VARIANT:'private',Date:class extends Date{static now(){return ms}},window:{addEventListener(){}},matchMedia:()=>({matches:true}),ResizeObserver:class{observe(){}},popup:{}})
 const markup=ui.taskRows(data.tasks)
 for(const row of [...markup.matchAll(/<span class="task-cost-pill"([^>]*)>([^<]*)<\/span>/g)].reverse()){
  const id=/data-cost-for="([^"]+)"/.exec(row[1])?.[1];let text=row[2]
  pills.push({dataset:{costFor:id},get textContent(){return text},set textContent(v){text=v;mutations++}})
 }
 const read=()=>pills.map(x=>x.textContent)
 a.deepEqual(read(),['待释放','占用中','占用中'])
 return {state,read,update:()=>ui.syncResources(),writes:()=>mutations,clock:m=>ms=Date.parse(at(m))}
}
for(const [key,value] of [['link','offline'],['pause',true],['pending',{revision:2}]]){
 test('列表与抽屉沿用各自任务的费用证据，不随当前无资源的选中项跳过：'+key,()=>{
  const x=rail(),initial=x.state[key]
  x.state[key]=value;x.update()
  a.deepEqual(x.read(),['待释放','待核对','待核对'])
  x.update();a.equal(x.writes(),2)
  x.state[key]=initial;x.update();a.deepEqual(x.read(),['待释放','占用中','占用中'])
  a.equal(x.writes(),4)
 })
}
test('抽屉保持打开，只给先过期的设备去掉占用断言，另一项保持不变',()=>{
 const x=rail();x.state.modal='drawer';x.clock(4);x.update()
 a.deepEqual(x.read(),['待释放','待核对','占用中'])
 a.equal(x.writes(),1)
})
