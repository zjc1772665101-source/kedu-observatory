// Owner-side signing helper for OFFLINE testing only. No console, disk, network or secret export.
import {randomBytes,createHash} from 'node:crypto'
const hex=b=>Buffer.from(b).toString('hex')
const hash=s=>createHash('sha256').update(s).digest('hex')
const digest=v=>hash(JSON.stringify(v))
export async function ephemeralRoom({host,owner,stream,epoch=1,ttl=1800,scope=hex(randomBytes(16)),at=Math.floor(Date.now()/1000)}){
 const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify'])
 const publicKey=hex(await crypto.subtle.exportKey('raw',keys.publicKey))
 const binding={host,owner,scope,stream,epoch,issued:at,expiry:at+ttl,publicKey}
 const room=digest(['kedu-multi/v1',host,owner,scope,stream,epoch,at,at+ttl,publicKey])
 async function sign(fields){
  const document=JSON.stringify({room,at:Math.floor(Date.now()/1000),...fields})
  const raw=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},keys.privateKey,new TextEncoder().encode(document))
  return {document,signature:hex(raw)}
 }
 async function grant({task,attempt=1,gen=1,actor='runner',period=300,expiry=binding.expiry,mode='delegated',count=8,floor,snapshotOnClaim=false}){
  const tickets=Array.from({length:count},()=>hex(randomBytes(32)))
  const slots=tickets.map((ticket,i)=>digest(['kedu-member/v1',room,task,attempt,gen,i+1,ticket]))
  const command=await sign({op:'grant',task,attempt,actor,gen,period,expiry,mode,slots,...(floor===undefined?{}:{floor}),...(snapshotOnClaim?{snapshotOnClaim:true}:{})})
  const version=hash(command.document)
  return {command,tickets,version,task,attempt,gen,
   report:(seq,kind='accepted',fact='a'.repeat(64),producerAt=Math.floor(Date.now()/1000))=>({version,seq,ticket:tickets[seq-1],kind,fact,producerAt}),
   revoke:()=>sign({op:'revoke',task,attempt,gen,version})}
 }
 return {binding,room,grant,sign}
}
