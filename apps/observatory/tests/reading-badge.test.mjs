import test from 'node:test'
import {strict as a} from 'node:assert'
import {runInNewContext} from 'node:vm'
import {readFileSync} from 'node:fs'
const view=readFileSync(new URL('../src/views.js',import.meta.url),'utf8')
test('正文里只剩书签时仍能辨认掉线、暂停、入站、导入和示例',()=>{
 const state={mode:'live',link:'ok',data:{tasks:[{}],events:[]}}
 const origin={textContent:''},noop=()=>{}
 const document={documentElement:{dataset:{}},activeElement:{}}
 const elements={'#sync strong':{},'#sync':{},'#bookmarkOrigin':origin,'#scope':{},'#notices':{contains:()=>false}}
 const redraw=runInNewContext(view.slice(view.indexOf('function connectionHealth()'),view.indexOf('function filterTabs('))+';syncLine',{
  state,document,$:s=>elements[s],task:()=>({}),facts:()=>({}),renderPulseStrip:noop,changeBar:noop,syncResources:noop,testing:()=>false,button:()=>'',icon:()=>'',esc:x=>x
 })
 for(const [change,expected] of [[{},''],[{pending:{}},'上次记录'],[{link:'offline'},'已断连'],[{link:'slow'},'读取超时'],[{link:'bad'},'版本异常'],[{link:'ok',pause:true},'暂停刷新'],[{pause:false,pending:null},''],[{mode:'file'},'本地记录'],[{mode:'sample'},'示例']]){
  Object.assign(state,change);redraw();a.equal(origin.textContent,expected)
 }
 a.match(view,/aria-describedby="bookmarkOrigin" aria-label="回到顶部：/)
})
