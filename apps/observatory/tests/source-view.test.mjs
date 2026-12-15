import {test} from 'node:test'
import a from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const read=n=>readFileSync(new URL('../src/'+n+'.js',import.meta.url),'utf8')
const code=read('interaction'),part=(x,y)=>code.slice(code.indexOf(x),code.indexOf(y,code.indexOf(x)))
const v=read('views'),noop=()=>{}
const minute=n=>new Date(Date.parse('2026-12-14T11:00:00Z')+60000*n).toISOString()
function source({live=true,daily=false,empty=false}={}){
 let digests=0,polls=0,builds=0,fired='',marks=0
 const t={id:daily?'dot-case':'case',group:daily?'协作任务':'普通',title:'开门 <x>',updatedAt:minute(1),confirmedAt:minute(0),resources:[]}
 const data={revision:8,observedAt:minute(3),tasks:[t],events:[]},state={data:empty?null:data,mode:live?'live':'sample',selected:t.id,link:live?'ok':'static',checkedAt:minute(4),bytes:578,modal:''}
 let proof={check:minute(0),progress:null}
 const el=()=>({isConnected:true,dataset:{},classList:{add:noop,remove:noop,toggle:noop},style:{},focus(){fired=this.name||''},textContent:'',setAttribute(k,v){this[k]=v},getAttribute(k){return this[k]},getBoundingClientRect(){return {top:140,bottom:180}}})
 let nodes={},html=''
 const node=id=>nodes[id]??=Object.assign(el(),{name:id})
 const popup={...el(),open:false,querySelector:q=>q==='#readStamp'&&!html.includes('id="readStamp"')?null:node(q),querySelectorAll:()=>[],close(){this.open=false},showModal(){this.open=true},
  set innerHTML(h){html=h;nodes={};if(h)builds++},get innerHTML(){return html}}
 const doc={activeElement:null,body:{classList:el().classList,append:noop},createElement:el,querySelector:node,querySelectorAll:()=>[],addEventListener:noop,documentElement:{dataset:{}}}
 const ctx={state,popup,document:doc,window:{addEventListener:noop},matchMedia:()=>({matches:false}),ResizeObserver:class{observe(){}},ICONS:{},VARIANT:live?'qa':'offline',
  Deck:{cancel:noop},Motion:{animate:noop,reveal:noop},Collab:{signal:()=>proof,refreshPanel:noop},maxBytes:1200000,stopReplay:noop,clearSlip:noop,paintGlass:noop,
  fingerprint(){digests++},pausePoll:noop,toast:noop,refresh(){polls++},buffered:()=>true,originAction:'',lastFocus:null,Glass:{},
  settingsDialog(){ctx.doDialog('设置','mock','settings')},syncPreferences(){marks++}}
 const api=runInNewContext([v,part('function dialog(','async function fingerprint('),part('function pause(){','function pending()'),
 'function ops(){};function syncLine(){shell()};function shell(){if(state.modal==="data"&&typeof syncDataDialog==="function")syncDataDialog()};',
 '({dataDialog,dialog,dismiss,pause,update:shell,back:typeof settingsBack==="function"?settingsBack:null})'].join('\n'),ctx)
 ctx.doDialog=api.dialog
 return {state,data,t,popup,node,api,proof,get html(){return html},get focus(){return fired},get builds(){return builds},get digests(){return digests},get polls(){return polls},get restored(){return marks}}
}
test('source sheet separates current link and last actual read from older task clocks',()=>{
 const s=source();s.api.dataDialog();a.match(s.html,/已连接/);a.match(s.html,/开门 &lt;x&gt;/)
 s.popup.scrollTop=112;s.state.link='offline';s.api.update()
 a.equal(s.node('#sourceHealth').textContent,'数据源断连');a.match(s.node('#sourceHint').textContent,/上次|历史/)
 s.state.link='ok';s.state.checkedAt=minute(8);s.api.update()
 a.equal(s.node('#sourceHealth').textContent,'已连接');a.match(s.node('#readStamp').textContent,/19:08:00/)
 a.equal(s.popup.scrollTop,112);a.equal(s.builds,1)
})
test('daily check and verified progress are not inferred from the read clock or task update',()=>{
 const s=source({daily:true});s.api.dataDialog()
 a.match(s.html,/上次确认进展[^]*?暂无/);a.match(s.html,/上次检查[^]*?19:00:00/)
 s.proof.check=minute(9);s.api.update()
 a.match(s.node('#taskCheck').textContent,/19:09:00/);a.equal(s.node('#taskProgress').textContent,'暂无')
 s.proof.progress=minute(5);s.api.update();a.match(s.node('#taskProgress').textContent,/19:05:00/)
})
test('a sheet open before the first record gains the current version and export; ordinary polls preserve it',()=>{
 const s=source({empty:true});s.api.dataDialog();a.doesNotMatch(s.html,/data-action="export"/)
 s.state.data=s.data;s.api.update();s.api.update();a.match(s.html,/data-action="export"/);a.equal(s.builds,2)
})
test('pause and resume keep the current source dialog and action rather than replacing it',()=>{
 const s=source();s.api.dataDialog();s.popup.scrollTop=76
 s.api.pause();s.api.update();a.equal(s.state.pause,true);a.equal(s.polls,0);a.equal(s.builds,1);a.equal(s.popup.scrollTop,76);a.match(s.node('#sourceHint').textContent,/任务/)
 s.api.pause();s.api.update();a.equal(s.state.pause,false);a.equal(s.polls,1);a.equal(s.builds,1)
})
test('only nested source pages return to settings; scroll, disclosures and focus are recovered',()=>{
 const s=source({live:false});s.api.dialog('设置','mock','settings');s.node('.quick-texture').open=true
 s.popup.scrollTop=278;s.api.dataDialog();a.match(s.html,/返回设置/)
 s.api.back();a.equal(s.state.modal,'settings');a.equal(s.popup.scrollTop,278);a.equal(s.node('.quick-texture').open,true);a.match(s.focus,/data-action=.*data/);a.equal(s.restored,1)
 s.api.dataDialog();s.api.dismiss(false);s.api.dataDialog();a.doesNotMatch(s.html,/返回设置/)
})
test('opening a source sheet does not re-hash a possibly large snapshot until requested',()=>{
 const s=source();s.api.dataDialog();a.equal(s.digests,0);a.match(s.html,/SHA-256/)
})

