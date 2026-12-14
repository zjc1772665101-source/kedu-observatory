import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import {runInNewContext} from 'node:vm'
const js=readFileSync('src/interaction.js','utf8')
const refreshSource=js.slice(js.indexOf('async function refresh(manual)'),js.indexOf('function pause(){'))
async function exercise(response){
 let options,redraws=0,purge=0,planned=0
 const state={mode:'live',link:'ok',data:{tasks:[{title:'旧记录'}]},pending:{revision:2}}
 const context={state,document:{hidden:false},AbortController,requestIndex:0,timer:null,aborter:null,
  $:()=>({classList:{add(){},remove(){}}}),task:()=>state.data?.tasks[0],buffered:()=>true,
  setTimeout:()=>1,clearTimeout(){},resetAll(){purge++;state.data=null;state.pending=null;context.requestIndex++},
  render(){redraws++},syncLine(){},hero(){},planPoll(){planned++},
  fetch:async(route,opt)=>{
   assert.equal(route,'/api/v1/snapshot');options=opt
   if(response.type==='opaqueredirect'&&opt.redirect!=='manual')throw Error('browser refused redirect')
   return response
  }
 }
 await runInNewContext(refreshSource+'\nrefresh(false)',context)
 return {state,options,redraws,purge,planned}
}
for(const [name,response,expected] of [
 ['401',new Response(null,{status:401}),'auth'],
 ['403',new Response(null,{status:403}),'denied'],
 ['302',new Response(null,{status:302}),'auth'],
 ['opaque redirect',{type:'opaqueredirect',status:0},'auth'],
 ['unexpected HTML',new Response('login',{status:200,headers:{'content-type':'text/html; charset=utf-8'}}),'auth']
])test('clear previous and queued private rows on '+name,async()=>{
 const {state,options,redraws,purge,planned}=await exercise(response)
 assert.equal(state.data,null);assert.equal(state.pending,null);assert.equal(state.link,expected)
 assert.equal(options.mode,'same-origin');assert.equal(options.cache,'no-store');assert.equal(options.credentials,'same-origin')
 assert.equal(redraws,1);assert.equal(purge,1);assert.equal(planned,0)
})
test('an ordinary temporary error keeps the old rows, marks offline, and permits recovery',async()=>{
 const {state,purge,planned}=await exercise(new Response(null,{status:503}))
 assert.equal(state.data.tasks[0].title,'旧记录');assert.equal(state.pending.revision,2)
 assert.equal(purge,0);assert.equal(planned,1);assert.equal(state.link,'offline')
})
