// Server-side helper. Do not put keys, URLs, codes or these APIs in a browser bundle.
import {assert,signLease,readAck} from './lease-auth.mjs';
export const LEASE='/v1/room/lease', REG='/v1/room/subscription', EVENT='kedu.check_due';
const enc=x=>new TextEncoder().encode(x);
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('');
const dec=s=>Uint8Array.from(s.match(/../g),x=>parseInt(x,16));
const random=n=>crypto.getRandomValues(new Uint8Array(n));
export const hashOK=k=>typeof k==='string'&&/^[0-9a-f]{64}$/.test(k);
async function secret(k){
  assert(hashOK(k));return crypto.subtle.importKey('raw',dec(k),'AES-GCM',false,['encrypt','decrypt']);
}
const aad=(dir,iv)=>({name:'AES-GCM',iv,additionalData:enc('kedu/room-clock/v1|'+REG+'|'+dir)});
export async function box(key,dir,data){
  const iv=random(12);
  const value=await crypto.subtle.encrypt(aad(dir,iv),await secret(key),enc(JSON.stringify(data)));
  return {frame:hex(iv)+hex(value)};
}
export async function unbox(key,dir,o){
  assert(o&&Object.keys(o).length===1&&typeof o.frame==='string'&&o.frame.length<=15000&&
    /^(?:[0-9a-f]{2}){29,7500}$/.test(o.frame));
  const b=dec(o.frame);
  const raw=await crypto.subtle.decrypt(aad(dir,b.slice(0,12)),await secret(key),b.slice(12));
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
}
export async function subscriptionExchange(post,key,command,now=Date.now){
  const request={command,at:now(),challenge:hex(random(16))};
  const encrypted=await box(key,'register',request);
  const reply=await unbox(key,'receipt',await post(REG,encrypted));
  assert(reply.challenge===request.challenge&&Math.abs(now()-request.at)<=30000);
  return reply.result;
}
export async function leaseExchange(post,key,ticket,now=Date.now){
  const req=await signLease(key,ticket,now());
  return readAck(key,req,await post(LEASE,req),now());
}
export function fixedPost(origin,fetcher,credentials){
  assert(typeof fetcher==='function'&&new URL(origin).origin===origin&&origin.startsWith('https://'));
  return async(path,object)=>{
    assert(path===LEASE||path===REG);
    const r=await fetcher(origin+path,{method:'POST',headers:{...credentials,'content-type':'application/json'},
       body:JSON.stringify(object),redirect:'manual',signal:AbortSignal.timeout(8500)});
    assert(r.status===200&&!r.redirected&&r.headers.get('content-type')==='application/json');
    return parseBody(r,4096);
  };
}
export async function parseBody(req,limit){
  const len=req.headers.get('content-length');
  assert(len===null||/^[0-9]+$/.test(len)&&Number(len)<=limit);
  const reader=req.body?.getReader();assert(reader);
  const bytes=new Uint8Array(limit);let n=0;
  for(;;){const {done,value}=await reader.read();if(done)break;
    if(n+value.byteLength>limit){await reader.cancel();throw Error('large');}
    bytes.set(value,n);n+=value.byteLength;
  }
  const body=new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,n));
  const obj=JSON.parse(body);assert(JSON.stringify(obj)===body);return obj;
}
