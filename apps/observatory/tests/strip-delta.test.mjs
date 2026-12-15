import {test} from 'node:test'
import a from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const S=readFileSync('src/views.js','utf8'),I=readFileSync('src/interaction.js','utf8')
const code=S.slice(S.indexOf('function reuseRibbon('),S.indexOf('function scopeButton('))+
 I.slice(I.indexOf('function placeRows('),I.indexOf('function initialTask('))
const tasks='abcdef'.split('').map(id=>({id,title:'项 '+id,status:'running'}))
function strip(input){
 const children=[],created=[],moved=[]
 const belt={children,get firstElementChild(){return children[0]||null},
  insertBefore(n,cursor){n.remove();children.splice(cursor?children.indexOf(cursor):children.length,0,n);n.parentElement=belt},
  moveBefore(n,cursor){moved.push(n.dataset.value);this.insertBefore(n,cursor)}}
 function item(t){
  const styles=new Set(['p-'+t.status]),values=new Map()
  const note=t.signal?{ribbonSignal:t.id}:{}
  return {dataset:{value:t.id,statusTone:t.status,...note},textContent:t.title,tabIndex:-1,
   get nextElementSibling(){return children[children.indexOf(this)+1]||null},
   classList:{contains:k=>styles.has(k),toggle(k,on){if(on)styles.add(k);else styles.delete(k)},replace(k,v){styles.delete(k);styles.add(v)}},
   getAttribute:k=>values.get(k),setAttribute:(k,v)=>values.set(k,v),
   remove(){const i=children.indexOf(this);if(i>=0)children.splice(i,1)}}
 }
 for(const t of tasks)belt.insertBefore(item(t),null)
 const old=[...children]
 const patch=runInNewContext(code+';typeof patchRibbon==="function"?patchRibbon:()=>false',{
  sourceCard:t=>!!t.signal,phaseStatus:t=>({tone:t.status,label:t.status}),state:{selected:'c'},
  taskRibbonMarkup:list=>{created.push(...list.map(t=>t.id));return list.map(item)},
  document:{createElement:()=>({set innerHTML(v){this.content={querySelectorAll:()=>v}}})}
 })
 const ok=patch(belt,input)
 const order=children.map(x=>x.dataset.value).join('')
 return {ok,order,moved,created,alive:old.filter(n=>children.includes(n)).length,
   active:children.filter(n=>n.tabIndex===0).map(n=>n.dataset.value),
   labels:children.map(n=>n.getAttribute('aria-label')),children}
}
test('插入一项只新建一枚快捷按钮，原有光学元素与选中项不变',()=>{
 const f=strip([{id:'x',title:'新任务',status:'requested'},...tasks])
 a.ok(f.ok);a.equal(f.order,'xabcdef');a.equal(f.alive,6)
 a.deepEqual(f.created,['x']);a.deepEqual(f.moved,[]);a.deepEqual(f.active,['c'])
})
test('纯重排保住焦点；状态变化换提示，来源和标题变化换按钮，不复用旧来源',()=>{
 const [A,B,C,D,E,F]=tasks
 const f=strip([F,{...A,status:'review'},C,{...D,title:'新名称'},{...B,signal:true}])
 a.ok(f.ok);a.equal(f.order,'facdb');a.equal(f.alive,3);a.deepEqual(f.created,['d','b'])
 a.deepEqual(f.active,['c']);a.equal(f.labels[1],'项 a，review');a.equal(f.labels[3],'新名称，running')
 a.equal(f.children[4].dataset.ribbonSignal,'b');a.deepEqual(f.moved,['f'])
})
test('移除当前快捷项后留单一键盘入口；无可复用对象走完整重建',()=>{
 const [A,B]=tasks
 const f=strip([A,B])
 a.ok(f.ok);a.deepEqual(f.active,['a'])
 a.equal(strip([{id:'x',title:'x'}]).ok,false);a.equal(strip([]).ok,false)
})

