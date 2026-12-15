import {test} from 'node:test'
import {strict as a} from 'node:assert'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const script=readFileSync('src/interaction.js','utf8')
function run(){
 const calls=[],live=[],timers=[]
 let active=null
 const env={clearTimeout(){},setTimeout(fn){timers.push(fn)},document:{
  createElement(){
   let blur
   const b={}
   return {removed:false,removing:false,setAttribute(){},querySelector(){return b},addEventListener(name,f){if(name==='focusout')blur=f},
    contains(n){return n===b},remove(){
     if(this.removing)throw new Error('REENTERED_BLUR')
     this.removing=true
     if(active===b){active=null;blur()}
     this.removed=true
    }}
  },get activeElement(){return active},body:{append(n){live.push(n)}}
 },popup:{open:false},choice:()=>'',esc:String,save:args=>calls.push(args)}
 const begin=script.indexOf(' function dismissNotice('),end=script.indexOf(' function hide(',begin)
 const api=runInNewContext('let notice,noticeTimer;\n'+script.slice(begin,end)+';({hint,dismissNotice})',env)
 return {api,calls,timers,live,focus(){active=live.at(-1).querySelector('button');return active}}
}
test('焦点位于撤销时，移除按钮触发的同步失焦不能吞掉保存',()=>{
 const f=run(),back={id:'one',attempt:1,rev:4,state:'none',until:null}
 f.api.hint('已处理',back)
 const trigger=f.focus()
 trigger.onclick()
 a.deepEqual(f.calls,[back]);a.equal(f.live.length,1);a.ok(f.live[0].removed)
})
test('上轮退出的通知不能撤掉后一轮的撤销机会',()=>{
 const f=run()
 f.api.hint('标记一',{id:'one'});f.focus()
 f.api.hint('标记二',{id:'two'})
 f.timers[0]()
 a.equal(f.live.length,2);a.ok(!f.live[1].removed)
})

