// Owner-operator process. Never exported to server or child, no generic sign, no network.
// All caller input must come over the exclusive authenticated owner channel.
import {ephemeralRoom} from './room-owner.mjs'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {createInterface} from 'node:readline'
import {pathToFileURL} from 'node:url'
const now=()=>Math.floor(Date.now()/1000)
const exact=(q,s)=>q&&typeof q==='object'&&!Array.isArray(q)&&Object.keys(q).sort().join(' ')===s.split(' ').sort().join(' ')
const ok=x=>{if(!x)throw Error('rejected')}
const pos=x=>Number.isSafeInteger(x)&&x>0
const tag=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const alias=x=>typeof x==='string'&&/^[a-z][a-z0-9-]{0,26}$/.test(x)&&!/\d{10,}/.test(x)
const sha=x=>createHash('sha256').update(x).digest('hex')
const pin=path=>sha(readFileSync(new URL('../dist/'+path,import.meta.url)))
export const BUILD='fcab656845fb37f08f40ad64652664fafc118402986f454dc35082f1a9f1fd2f'
const MIGRATION='cab0a7028e14b434423aa0b8f01e6d010190b60c63ec955f5171fe94a60bf554'
export function makeDaily({expectedHost,manifestHash,ownerPin}={}){
 const remote=expectedHost!==undefined
 ok(!remote||tag(expectedHost)&&tag(ownerPin)&&tag(manifestHash))
 ok(pin('server/index.js')===BUILD&&pin('drizzle/0011_live_cadence.sql')===MIGRATION)
 ok(pin('drizzle/0012_verified_shift.sql')==='0b91cbc21d70f940202b4158786421401d67331e8d544783e50a179da9095f77')
 if(remote)ok(pin('.openai/hosting.json')===manifestHash)
 let room,spent=false,shift=false
 const members=new Map(),seen=new Map()
 function dispose(){room=null;members.clear();seen.clear();spent=true}
 async function receive(q){
  ok(!spent&&q&&typeof q.op==='string')
  if(q.op==='dispose'){ok(exact(q,'op'));dispose();return {discarded:true,externalStopConfirmed:false}}
  if(!room){
   ok(q.op==='open'&&exact(q,'op host owner scope stream epoch ttl build'+(q.shift===true?' shift':''))&&q.build===BUILD)
   const {host,owner,scope,stream,epoch,ttl}=q
   ok(typeof host==='string'&&tag(owner)&&stream==='counter-feed'&&pos(epoch)&&pos(ttl)&&ttl>=480&&ttl<=(q.shift===true?21500:1500))
   ok(typeof scope==='string'&&/^[a-f0-9]{32}$/.test(scope))
   if(remote)ok(/^(?:[a-z0-9][a-z0-9-]{0,61}\.){1,4}chatgpt\.site$/.test(host)&&sha(host)===expectedHost&&owner===ownerPin)
   else ok(/^(?:[a-z0-9-]+\.)+invalid$/.test(host))
   shift=q.shift===true
   room=await ephemeralRoom({host,owner,stream,epoch,ttl,scope})
   return {binding:{...room.binding},shift,closeBefore:room.binding.expiry-120}
  }
  const b=room.binding,t=now()
  ok(b.issued<=t&&t<b.expiry)
  if(q.op==='sync'||q.op==='status'){ok(exact(q,'op'));return {cmd:await room.sign({op:q.op})}}
  if(q.op==='verify'){
   ok(exact(q,'op scope epoch rev nonce batch')&&q.scope===b.scope&&q.epoch===b.epoch&&pos(q.rev)&&
    typeof q.nonce==='string'&&/^[0-9a-f]{36}$/.test(q.nonce)&&Array.isArray(q.batch)&&q.batch.length>0&&q.batch.length<=16)
   const digest=sha(JSON.stringify([q.nonce,q.batch]))
   ok(seen.has(q.rev)?seen.get(q.rev)===digest:seen.size<128)
   const unique=new Set()
   for(const p of q.batch){
    ok(exact(p,'task attempt gen version claimedAt'))
    const g=members.get(p.task)
    ok(g&&!g.fenced&&p.attempt===g.attempt&&p.gen===g.gen&&p.version===g.version&&!unique.has(p.task)&&
     pos(p.claimedAt)&&p.claimedAt>=b.issued&&p.claimedAt<=t+5&&t<p.claimedAt+60)
    unique.add(p.task)
   }
   seen.set(q.rev,digest)
   return {cmd:await room.sign({op:'check',rev:q.rev,nonce:q.nonce})}
  }
  const {task}=q
  ok(typeof task==='string'&&task.startsWith('dot-')&&alias(task.slice(4)))
  let g=members.get(task)
  if(q.op==='grant'){
   ok(exact(q,'op task attempt gen actor period mode')&&pos(q.attempt)&&q.attempt<=99999&&pos(q.gen)&&alias(q.actor)&&
    pos(q.period)&&q.period>=60&&q.period<=600&&['witness','delegated'].includes(q.mode)&&t+q.period+120<b.expiry)
   const identity=JSON.stringify([q.attempt,q.actor,q.gen,q.period,q.mode])
   if(!g){
    ok(members.size<16)
    const x=await room.grant({task,attempt:q.attempt,actor:q.actor,gen:q.gen,period:q.period,mode:q.mode,count:16,floor:60,snapshotOnClaim:shift})
    g={...x,identity,created:t,mode:q.mode,used:new Map(),fenced:false}
    members.set(task,g)
   }
   ok(!g.fenced&&t-g.created<25&&g.identity===identity)
   return {cmd:g.command,member:{task,attempt:g.attempt,gen:g.gen,version:g.version,period:q.period}}
  }
  ok(g)
  if(q.op==='revoke'){
   ok(exact(q,'op task'))
   g.fenced=true
   return {cmd:await g.revoke()}
  }
  ok(!g.fenced&&t<b.expiry-120&&pos(q.seq)&&q.seq<=16)
  const {seq}=q
  const receipt={seq,version:g.version,ticket:g.tickets[seq-1]}
  if(q.op==='delegate'){
   ok(exact(q,'op task seq')&&g.mode==='delegated')
   return {capability:receipt}
  }
  if(q.op==='witness'){
   ok(g.mode==='witness'&&exact(q,'op task seq kind fact producerAt')&&tag(q.fact)&&pos(q.producerAt)&&
    q.producerAt>=Math.max(t-80,g.created-30)&&q.producerAt<=t+5)
   ok(seq===1?q.kind==='accepted':['progress','blocked','result','confirmed_unchanged'].includes(q.kind))
   const tuple=JSON.stringify([q.kind,q.fact,q.producerAt])
   ok(!g.used.has(seq)||g.used.get(seq)===tuple)
   g.used.set(seq,tuple)
   return {cmd:g.report(seq,q.kind,q.fact,q.producerAt),receipt}
  }
  ok(false)
 }
 let pending=Promise.resolve()
 return {handle:q=>{const r=pending.then(()=>receive(q));pending=r.catch(()=>{});return r},dispose}
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const remote=process.argv[2]==='--owner'
 ok(process.argv.length===2||remote&&process.argv.length===6)
 if(remote)ok(process.stdin.isTTY)
 if(process.stdin.isTTY)process.stdin.setRawMode(true)
 process.stdout.on('error',()=>process.exit(1))
 const peer=makeDaily(remote?{expectedHost:process.argv[3],manifestHash:process.argv[4],ownerPin:process.argv[5]}:{})
 const send=v=>process.stdout.write(JSON.stringify(v)+'\n')
 const lines=createInterface({input:process.stdin,terminal:false,crlfDelay:Infinity})
 let guard
 function end(){peer.dispose();clearTimeout(guard);lines.close();process.stdin.pause()}
 function until(ms){clearTimeout(guard);guard=setTimeout(()=>{end();process.exit(0)},ms)}
 until(60000)
 for(const sig of ['SIGTERM','SIGINT','SIGHUP'])process.once(sig,()=>{end();process.exit(0)})
 send({ready:true,pinnedOwner:remote,build:BUILD})
 try{
  for await(const line of lines){
   let id=null
   try{
    ok(line.length<6500)
    const msg=JSON.parse(line)
    ok(JSON.stringify(msg)===line&&exact(msg,'id request')&&pos(msg.id))
    id=msg.id
    const data=await peer.handle(msg.request)
    if(data.binding)until(Math.max(1,data.binding.expiry*1000-Date.now()))
    send({id,ok:true,data})
    if(data.discarded)break
   }catch{send({id,ok:false})}
  }
 }finally{end()}
}
