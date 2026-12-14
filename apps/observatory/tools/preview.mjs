/** For sites-preview ONLY. Synthetic records in memory. Not bundled or deployed. */
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {examples} from '../src/examples.mjs'
import {snapshot} from '../src/contract.mjs'
import {hashText} from '../src/handler.mjs'
import {createHash,randomBytes} from 'node:crypto'
import {local} from '../tests/helpers.mjs'
import {signedPulse,deriveCheckpointKey} from '../adapter/pulse.mjs'
const host='https://instrument.example.invalid'
let sampleWorker,exampleToken,initialTime=0
async function resetWorker(){
 const key=createHash('sha256').update(readFileSync('dist/server/index.js')).digest('hex')
 const worker=(await import('../dist/server/index.js?rev='+key)).default
 sampleWorker?.db.close()
 sampleWorker=await local(worker,{collab:true});exampleToken=randomBytes(32).toString('hex')
 sampleWorker.env.CHECKPOINT_KEY=await deriveCheckpointKey(exampleToken,host)
 sampleWorker.db.exec(readFileSync('drizzle/0018_patrol.sql','utf8'))
 Object.assign(sampleWorker.env,{KEDU_REPORTS:'enabled',KEDU_ROOM_FANOUT:'enabled',KEDU_PATROL:'v1'})
 const old=examples()
 old.tasks=old.tasks.slice(-1);old.events=old.events.filter(e=>e.taskId===old.tasks[0].id);old.stream='counter-feed'
 await sampleWorker.post(old)
 const {patrolPost}=await import('../src/patrol-server.mjs')
 for(const [task,title,period] of [['alpha','资料归档',60],['beta','阅读器适配',120]]){
  await patrolPost(sampleWorker.env.DB,{task,title,event:'baseline',kind:'progress',period,note:'已完成初步核对。',next:'检查细节。'})
 }
 initialTime=Date.now()-10000
}
const checkpoints=[
 ['dispatch','requested','coordinator','dispatch'],['accept','starting','implementer','dispatch'],
 ['baseline','running','implementer','baseline'],['build','running','implementer','build'],
 ['testing','review','implementer','testing'],['verify','accepted','reviewer','review']
]
async function inject(i){
 const [id,phase,role,stage]=checkpoints[i]
 const doc={task:'kedu-lab',title:'隔离测试 · 刻度观察台',id,phase,role,stage,at:new Date(initialTime+i*1000).toISOString()}
 const m=await signedPulse(doc,exampleToken,host)
 return sampleWorker.request(m.path,{method:'POST',headers:m.headers,body:m.body},sampleWorker.env,false)
}
async function answer(res,r){res.statusCode=r.status;for(const k of ['content-type','etag'])if(r.headers.get(k))res.setHeader(k,r.headers.get(k));res.end(await r.text())}
const instrumented=(mode)=>{
 const js=readFileSync('qa/instrument.js','utf8').replace('__QA_MODE__',mode)
 const hash=createHash('sha256').update(js).digest('base64')
 return readFileSync('dist/index.html','utf8').replace("script-src ","script-src 'sha256-"+hash+"' ").replace('<script>','<script>'+js+'</script><script>')
}
const testFile=path=>readFileSync(path,'utf8')

let scene='normal',offset=Date.now()-Date.parse(examples().observedAt),seq=1
const fixture=()=>{const data=JSON.parse(JSON.stringify(examples()),(_,v)=>typeof v==='string'&&v.startsWith('2026-05-01T')?new Date(Date.parse(v)+offset).toISOString():v);data.stream='qa-feed';data.revision=seq;return data}
let active=fixture(),previous=active
const demo=()=>readFileSync('qa/preview.html','utf8')
const ui=()=>readFileSync('qa/lab.html','utf8')
const server=createServer(async(req,res)=>{try{
 const url=new URL(req.url,'http://localhost')
 res.setHeader('Cache-Control','no-store')
 res.setHeader('Content-Type','text/html; charset=utf-8')
 if(url.pathname==='/lab-ui')return res.end(ui())
 if(url.pathname==='/control')return res.end(testFile('../kedu-r4-persist/dist/index.html'))
 if(url.pathname==='/compare')return res.end(testFile('../kedu-r5-proof/Compare.html'))
 if(url.pathname==='/options')return res.end(testFile('qa/options.html'))
 if(url.pathname==='/flow')return res.end(testFile('qa/flow.html'))
 if(url.pathname==='/qa-flow.js'){res.setHeader('Content-Type','text/javascript');return res.end(testFile('qa/flow.js'))}
 if(url.pathname==='/suite')return res.end(testFile('qa/suite.html'))
 if(url.pathname==='/qa-suite.js'){res.setHeader('Content-Type','text/javascript');return res.end(testFile('qa/suite.js'))}
 if(['/flat','/reduced','/meter'].includes(url.pathname))return res.end(instrumented(url.pathname.slice(1)))
 if(url.pathname==='/'||url.pathname==='/worker'){
  if(!sampleWorker)await resetWorker()
  scene='worker'
  return answer(res,await sampleWorker.request('/',{headers:{'oai-authenticated-user-id':sampleWorker.visitor}},sampleWorker.env,false))
 }
 if(url.pathname==='/board')return res.end(demo())
 if(url.pathname==='/offline')return res.end(readFileSync('dist/index.html'))
 if(url.pathname==='/api/v1/interactions/native'||url.pathname==='/api/v1/interactions'||url.pathname==='/api/v1/interactions/send'||url.pathname==='/api/v1/interactions/schedule'){
  if(scene==='worker'&&sampleWorker){
   const body=req.method==='POST'?await new Promise(r=>{let d='';req.on('data',c=>d+=c);req.on('end',()=>r(d))}):undefined
   const headers={origin:host,'sec-fetch-site':'same-origin','oai-authenticated-user-id':sampleWorker.visitor,...(req.headers['content-type']?{'content-type':req.headers['content-type']}:{})}
   return answer(res,await sampleWorker.request(url.pathname,{method:req.method,headers,body},sampleWorker.env,false))
  }
  res.setHeader('Content-Type','application/json')
  return res.end(JSON.stringify({enabled:false,messages:[],policies:[]}))
 }
 if(url.pathname==='/api/v1/snapshot'){
  res.setHeader('Content-Type','application/json')
  if(scene==='worker')return answer(res,await sampleWorker.read(req.headers['if-none-match']?{'if-none-match':req.headers['if-none-match']}:{}))
  if(['401','403','503','204'].includes(scene)){res.statusCode=Number(scene);return res.end('')}
  if(scene==='redirect'){res.statusCode=302;res.setHeader('Location','/offline');return res.end()}
  if(scene==='login'){res.setHeader('Content-Type','text/html');return res.end('<p>Simulated sign-in page</p>')}
  if(scene==='timeout')return setTimeout(()=>res.end('{}'),12000)
  if(scene==='invalid')return res.end('{"schema":7}')
  if(scene==='older')return res.end(JSON.stringify(previous))
  if(scene==='empty')return res.end(JSON.stringify({...active,revision:seq+1,tasks:[],events:[]}))
  const content=JSON.stringify(snapshot(active)),etag='"kedu-'+await hashText(content)+'"'
  res.setHeader('ETag',etag)
  if(req.headers['if-none-match']===etag){res.statusCode=304;return res.end()}
  return res.end(content)
 }
 if(url.pathname==='/lab'&&req.method==='POST'){
  scene=url.searchParams.get('scene')
  if(scene==='fresh-worker'){await resetWorker();scene='worker'}
  if(scene.startsWith('pulse-')){
   const index=Number(scene.slice(6));scene='worker'
   if(!checkpoints[index]){res.statusCode=400;return res.end()}
   return answer(res,await inject(index))
  }
  if(scene==='advance'){
   previous=structuredClone(active);const at=new Date().toISOString();seq++;active.revision=seq;active.observedAt=at
   const t=active.tasks[0];t.updatedAt=at
   if(t.progress.made<64)t.progress.made++
   active.events.push({id:'qa-'+seq,taskId:t.id,stepId:'render',seq:100+seq,at,actor:'栗子',kind:'progress',source:'monitor',attempt:2,text:'测试进展 '+seq})
  }
  if(scene==='reset'){offset=Date.now()-Date.parse(examples().observedAt);seq=1;active=fixture();previous=active;scene='normal'}
  return res.end('ok')
 }
 res.statusCode=404;res.end()
 }catch{res.statusCode=500;res.end('QA fixture failed')}
})
const flag=process.argv.indexOf('--port')
server.listen(Number(flag>=0?process.argv[flag+1]:process.env.PORT||5173),'127.0.0.1',()=>console.log('Local QA ready: '+server.address().port))

