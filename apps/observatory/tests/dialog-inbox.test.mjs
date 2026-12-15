import test from 'node:test'
import {strict as a} from 'node:assert'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const src=readFileSync(new URL('../src/interaction.js',import.meta.url),'utf8')
const collab=readFileSync(new URL('../src/collab-ui.js',import.meta.url),'utf8')
const code=collab.slice(0,collab.indexOf('const Collab='))+src.slice(src.indexOf('let chatView=0'),src.indexOf("document.addEventListener('click'"))
const tick=()=>new Promise(done=>setImmediate(done))
const noop=()=>{}
const item=(body,id='id1')=>({id,body,thread:'luo',attempt:0,createdAt:'2026-12-14T10:52:00.000Z'})
const data=items=>Response.json({thread:'luo',attempt:0,items})
const ack=body=>Response.json({item:item(body),wake:{status:'disabled'}})
function fixture(){
 const state={mode:'live',data:{private:true},link:'ok'},requests=[],sessions=[],timers=[]
 let latest,removed=0
 const popup={open:true,addEventListener:(name,fn)=>latest.events[name]=fn,querySelector:s=>latest.nodes[s]||null}
 function dialog(_,html){
  const events={},size={},status={textContent:''},refresh={},send={},next={hidden:true},field={value:'',disabled:false,
   selectionStart:0,selectionEnd:0,setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b},
   addEventListener:(k,f)=>events['field:'+k]=f}
  const list={innerHTML:'',scrollHeight:420,scrollTop:0,clientHeight:120,children:[],
   querySelectorAll:()=>[],replaceChildren(){this.innerHTML=''},addEventListener:(k,f)=>events['list:'+k]=f}
  const form={isConnected:true,querySelector:s=>({'[data-luo-size]':size,'.luo-state':status,'textarea':field,'[data-luo-refresh]':refresh,'[type=submit]':send,'[data-luo-next]':next})[s]||null,
   addEventListener:(k,f)=>events[k]=f}
  latest={size,field,form,list,status,events,send,refresh,next,nodes:{'.luo-form':form,'.luo-thread':list,'[data-luo-next]':next},html,
   type(value){field.value=value;field.selectionStart=field.selectionEnd=value.length
    const e={target:field};events['field:input']?.(e);events.input?.(e)},
   submit:()=>events.submit({preventDefault:noop}),close(){form.isConnected=false;events.close?.()}}
  sessions.push(latest)
 }
 const ctx={TextEncoder,state,popup,dialog,when:v=>v,esc:String,document:{documentElement:{dataset:{luoChat:'on'}}},setTimeout:(fn,ms)=>timers.push({fn,ms,active:true}),clearTimeout:i=>{if(timers[i-1])timers[i-1].active=false},
  setInterval:()=>1,clearInterval:noop,requestAnimationFrame:cb=>cb(),crypto,AbortSignal,
  resetAll(){removed++;state.data=null;latest.close()},render:noop,
  fetch:(_,o)=>new Promise(resolve=>requests.push({...JSON.parse(o.body),answer:resolve}))}
 const funcs=runInNewContext(code+';({openLuoChat,clear:typeof clearLuoChat==="function"?clearLuoChat:()=>{}})',ctx)
 const open=()=>{funcs.openLuoChat(null);return latest}
 return {state,requests,timers,sessions,open,clear:funcs.clear,removed:()=>removed}
}
test('全局对话：关掉去看任务后再开，未发草稿仍在；清除身份后绝不恢复',async()=>{
 const f=fixture(),one=f.open(); f.requests[0].answer(data([]));await tick()
 one.type('留给洛的两行\n不要发送');one.close()
 const two=f.open();f.requests[1].answer(data([]));await tick()
 a.equal(two.field.value,'留给洛的两行\n不要发送')
 two.close();f.clear();a.equal(f.open().field.value,'')
})
test('全局对话：首轮读取与发送重叠，旧读取迟到仍保留送达后的权威响应',async()=>{
 const f=fixture(),one=f.open()
 one.type('这是一条回执');const first=one.submit()
 a.equal(f.requests.length,2);f.requests[1].answer(ack('这是一条回执'));await tick()
 a.equal(f.requests.length,3)
 f.requests[2].answer(data([item('这是一条回执')]));await first
 f.requests[0].answer(data([]));await tick()
 a.match(one.list.innerHTML,/这是一条回执/);a.match(one.list.innerHTML,/自动唤醒已停用/)
 a.equal(one.field.value,'')
})
test('全局对话：发送时切页重开，禁止重复发送；迟到回执不得清除第二条草稿',async()=>{
 const f=fixture(),one=f.open();f.requests[0].answer(data([]));await tick()
 one.type('先发这一句');const sending=one.submit();one.close()
 const two=f.open();f.requests.at(-1).answer(data([]));await tick()
 two.type('先发这一句');two.submit();a.equal(f.requests.filter(x=>x.op==='send').length,1)
 two.type('接着写第二句');f.requests[1].answer(ack('先发这一句'));await tick()
 if(f.requests.at(-1).op==='read')f.requests.at(-1).answer(data([item('先发这一句')]))
 await sending;await tick()
 a.equal(two.field.value,'接着写第二句');a.match(two.list.innerHTML,/先发这一句/)
})
for(const status of [401,403,302,200])test('全局对话：'+status+(status===200?' 登录 HTML':'')+' 使整个私有视图失效',async()=>{
 const f=fixture(),one=f.open();one.type('不能跨账号恢复')
 f.requests[0].answer(new Response(status===200?'<!DOCTYPE html>':'',{status,headers:{'content-type':'text/html'}}));await tick()
 a.equal(f.removed(),1);a.equal(f.state.data,null);a.equal(f.state.link,status===403?'denied':'auth')
 a.equal(f.open().field.value,'')
})
test('全局对话：新回复到达时，不把正在翻旧记录的人滚回最底',async()=>{
 const f=fixture(),one=f.open()
 f.requests[0].answer(data([item('第一条')]));await tick()
 one.list.scrollTop=40
 one.refresh.onclick();f.requests[1].answer(data([item('第一条'),item('刚刚到达','id2')]));await tick()
 a.equal(one.list.scrollTop,40);a.equal(one.next.hidden,false)
 one.next.onclick();a.equal(one.list.scrollTop,420);a.equal(one.next.hidden,true)
})
test('全局对话：普通超时可在重开后用相同幂等键重试，不会抹除草稿',async()=>{
 const f=fixture(),one=f.open();f.requests[0].answer(data([]));await tick()
 one.type('需再次确认');const pending=one.submit()
 f.requests[1].answer(new Response(null,{status:503}));await pending
 const key=f.requests[1].args.key;one.close()
 const two=f.open();f.requests[2].answer(data([]));await tick()
 a.equal(two.field.value,'需再次确认');two.submit()
 a.equal(f.requests[3].args.key,key)
})


test('全局对话：先判断单条 8000 字节预算；超限不发、显示原因、重开能改到恰好一条',async()=>{
 const f=fixture(),one=f.open(); f.requests[0].answer(data([]));await tick()
 const body='界'.repeat(2664)+'🌙🌙',long=body+'a'
 one.type(long);a.equal(one.send.disabled,true);a.match(one.size.textContent,/原话太长/)
 await one.submit();a.equal(f.requests.length,1);one.close()
 const two=f.open();f.requests[1].answer(data([]));await tick()
 a.equal(two.field.value,long);a.equal(two.send.disabled,true)
 two.type(body);a.equal(two.send.disabled,false);a.equal(two.size.hidden,true)
 const issued=two.submit();a.equal(f.requests[2].args.body,body)
 f.requests[2].answer(ack(body));await tick();f.requests[3].answer(data([item(body)]));await issued
 a.equal(two.field.value,'')
})

test('全局长稿：阅读中段时关闭，重开保留选区与阅读行',async()=>{
 const f=fixture(),one=f.open();f.requests[0].answer(data([]));await tick()
 one.type('稿'.repeat(430));one.field.selectionStart=180;one.field.selectionEnd=208
 one.field.scrollTop=376;one.events['field:blur']?.();one.close()
 const two=f.open();f.requests[1].answer(data([]));await tick()
 a.deepEqual([two.field.selectionStart,two.field.selectionEnd,two.field.scrollTop],[180,208,376])
})

test('首页对话空闲 5 秒也能收到其他设备的新消息、待答 3 秒、断线重试与关闭停查',async()=>{
 const h=fixture(),w=h.open()
 h.requests[0].answer(data([]));await tick()
 const pop=ms=>{const n=h.timers.findIndex(t=>t.active&&t.ms===ms);a.ok(n>=0,'应有 '+ms+'ms 自动刷新');const t=h.timers[n];t.active=false;t.fn()}
 pop(5000);a.equal(h.requests.length,2)
 h.requests[1].answer(data([item('另一端消息')]));await tick();a.match(w.list.innerHTML,/另一端消息/)
 pop(3000);a.equal(h.requests.length,3)
 h.requests[2].answer(new Response(null,{status:503}));await tick()
 pop(5000);a.equal(h.requests.length,4);h.requests[3].answer(data([{...item('另一端消息'),luo:'回应'}]));await tick()
 a.match(w.list.innerHTML,/回应/);w.close();a.equal(h.timers.filter(t=>t.active).length,0)
})

test('健康的首页自动更新不显示多余刷新按钮，出现错误或用户暂停后保留手动入口',async()=>{
 const f=fixture(),w=f.open()
 f.requests[0].answer(data([]));await tick()
 a.equal(w.refresh.hidden,true)
 f.timers.at(-1).fn();f.requests[1].answer(new Response(null,{status:503}));await tick()
 a.equal(w.refresh.hidden,false)
 w.refresh.onclick();f.requests[2].answer(data([]));await tick()
 a.equal(w.refresh.hidden,true)
 w.close();f.state.pause=true
 const second=f.open();f.requests.at(-1).answer(data([]));await tick()
 a.equal(second.refresh.hidden,false)
})
