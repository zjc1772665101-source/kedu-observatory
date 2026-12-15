import test from 'node:test'
import {strict as a} from 'node:assert'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

// Tests exercise the shipped image store, not the file system or a photo album.
const code=readFileSync('src/photos.js','utf8').replace('return {tools,tray,','return {attach,tools,tray,')
function fixture(){
 const gates=[],revoked=[],screens=[],emitted=[],changed=[]
 const context={crypto,Image:class{
  constructor(){this.naturalWidth=3900;this.naturalHeight=1950}
  decode(){return new Promise((yes,no)=>gates.push({yes,no}))}
 },FileReader:class{
  async readAsDataURL(b){this.result='data:image/jpeg;base64,'+Buffer.from(await b.arrayBuffer()).toString('base64');this.onload()}
 },URL:{createObjectURL:x=>'blob:'+x.id,revokeObjectURL:s=>revoked.push(s)},
 document:{createElement:()=>({
  getContext:()=>({fillRect(){},drawImage(){}}),
  toBlob(done,mime,q){
   screens.push([this.width,this.height,mime])
   const out=emitted.shift()||new Blob(['jpeg'],{type:'image/jpeg'})
   done(out)
  }
 })}}
 const p=runInNewContext(code+'\n;LuoPhotos',context)
 const pick=(k,id)=>p.attach(k,[{id,type:'image/png',size:640}],()=>changed.push(k))
 return {p,pick,gates,revoked,screens,emitted,changed}
}
test('图文草稿：较慢的旧图不得替换后选的图；清身份时撤下跨线程在途图',async()=>{
 const {p,pick,gates,revoked,screens}=fixture()
 const first=pick('a:1',1),second=pick('a:1',2),other=pick('b:1',3)
 gates[1].yes();await second
 const selected=p.get('a:1').image
 a.deepEqual(screens[0],[2048,1024,'image/jpeg'])
 a.ok(selected.sha256);a.equal(p.get('a:2'),undefined);a.equal(p.get('b:1').image,null)
 gates[0].yes();await first
 a.equal(p.get('a:1').image,selected)
 p.clear();gates[2].yes();await other
 a.equal(p.get('a:1'),undefined);a.equal(p.get('b:1'),undefined)
 a.deepEqual(revoked.sort(),['blob:1','blob:2','blob:3'])
})
test('换图失败或超量时不会误发上一张；错误可清，旧图片回执不清除新图',async()=>{
 const {p,pick,gates}=fixture(),key='a:1'
 const first=pick(key,1);gates[0].yes();await first
 const old=p.get(key).image;a.ok(old)
 const bad=pick(key,2);gates[1].no(Error('decode'));await bad
 a.equal(p.get(key).image,null);a.match(p.get(key).error,/无法打开/)
 for(const [files,msg] of [[[{type:'image/gif'}],/JPG/],[[{type:'image/jpeg',size:21*1024**2}],/20 MB/],[[{},{}],/一张/]]){
  await p.attach(key,files,()=>{})
  a.equal(p.get(key).image,null);a.match(p.get(key).error,msg)
 }
 const again=pick(key,3);gates[2].yes();await again
 const latest=p.get(key).image;a.equal(p.get(key).error,'')
 p.consume(key,old,'receipt');a.equal(p.get(key).image,latest)
 p.consume(key,latest,'receipt-next');a.equal(p.get(key).image,null)
})
test('图片先调质量再降大图分辨率，非图片或不完整元数据不能生成可点击预览',async()=>{
 const {p,pick,gates,screens,emitted}=fixture()
 const large=new Blob([new Uint8Array(512*1024)],{type:'image/jpeg'})
 emitted.push(large,large)
 const p1=pick('home:0',1);gates[0].yes();await p1
 a.equal(screens.length,3);a.equal(screens[0][0],screens[1][0]);a.ok(screens[2][0]<2048)
 for(const image of [{},{width:3,height:1,sha256:'abc'},{width:2049,height:1,sha256:'0'.repeat(64)}])a.equal(p.markup({image}),'')
})
