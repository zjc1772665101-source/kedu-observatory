import {canonical} from './lease-auth.mjs'
export async function claimNonce(key,ticket){
 if(typeof key!=='string'||!/^[0-9a-f]{64}$/.test(key)||ticket?.due===null)throw Error('claim_invalid')
 const k=await crypto.subtle.importKey('raw',Uint8Array.from(key.match(/../g),v=>parseInt(v,16)),{name:'HMAC',hash:'SHA-256'},false,['sign'])
 const msg=new TextEncoder().encode('kedu/room-clock/v1\nclaim\n'+canonical(ticket))
 const signature=new Uint8Array(await crypto.subtle.sign('HMAC',k,msg))
 return Array.from(signature.subarray(0,18),x=>x.toString(16).padStart(2,'0')).join('')
}
