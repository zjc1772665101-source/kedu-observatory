// Contract adapter for a private Site's EXISTING authenticated MCP dispatcher.
// No routes are registered here. The gateway must verify the Site user before calling.
import {EVENT,hashOK,subscriptionExchange} from './control.mjs';
import {assert,canonical} from './lease-auth.mjs';
const sha=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
  new TextEncoder().encode(text))),x=>x.toString(16).padStart(2,'0')).join('');
const obj=v=>v&&typeof v==='object'&&!Array.isArray(v);
const only=(v,fields)=>obj(v)&&Object.keys(v).every(k=>fields.includes(k));
const schema=properties=>({type:'object',additionalProperties:false,properties,required:Object.keys(properties)});
const numeric={type:'integer',minimum:1,maximum:Number.MAX_SAFE_INTEGER};
const okPair=p=>typeof p==='string'&&/^[a-f0-9]{32}$/.test(p);
export const definition={
 name:EVENT,description:'Private room due signal. Pair only from the intended existing conversation.',
 delivery:['webhook'],inputSchema:schema({pair:{type:'string',pattern:'^[0-9a-f]{32}$'}}),
 payloadSchema:schema({scope:{type:'string',pattern:'^[0-9a-f]{32,64}$'},epoch:numeric,
   rev:numeric,nonce:{type:'string',pattern:'^[0-9a-f]{36}$'}})
};
export async function tags(scope,epoch,ownerDigest,pair){
 assert(hashOK(ownerDigest)&&okPair(pair));
 return {
   ownerTag:await sha(JSON.stringify(['kedu/owner/v1',scope,epoch,ownerDigest])),
   roomTag:await sha(JSON.stringify(['kedu/room/v1',scope,epoch,pair]))};
}
const fail=code=>({error:{code,message:code===-32015?'Callback failed':'Not confirmed',
   ...(code===-32015?{data:{reason:'challenge_failed'}}:{})}});
export function registration({enabled=false,ownerDigest,binding,post,controlKey,now=Date.now}={}){
 if(enabled!==true)return async()=>fail(-32003);
 assert(hashOK(ownerDigest)&&hashOK(binding?.ownerTag)&&hashOK(binding?.roomTag));
 const {scope,epoch,expiry,ownerTag,roomTag}=binding;
 canonical({scope,epoch,expiry,rev:1,due:null});
 // authenticatedOwnerDigest must come from the trusted gateway, NEVER RPC params or a public header.
 return async function operation(authenticatedOwnerDigest,method,p){
   const add=method==='events/subscribe';
   if(authenticatedOwnerDigest!==ownerDigest)return fail(-32003);
   if(method==='events/list')return {result:{events:[definition]}};
   if(!add&&method!=='events/unsubscribe')return fail(-32601);
   const d=p?.delivery;
   if(!only(p,add?['name','arguments','delivery','cursor','ttlMs','_meta']:['name','arguments','delivery','_meta'])||
      p.name!==EVENT||!only(p.arguments,['pair'])||!okPair(p.arguments.pair)||p.cursor!=null||
      !only(d,add?['mode','url','secret']:['mode','url'])||d.mode!=='webhook'||
      typeof d.url!=='string'||d.url.length>4096||!/^https:\/\/connectors\.api\.openai\.com\/[^\/\s\\#][^\s\\#]*$/.test(d.url)||
      (add&&(now()>=expiry||typeof d.secret!=='string'||d.secret.length>96||
        (p.ttlMs!=null&&(!Number.isSafeInteger(p.ttlMs)||p.ttlMs<1)))))return fail(-32602);
   const identity=await tags(scope,epoch,authenticatedOwnerDigest,p.arguments.pair);
   if(identity.roomTag!==roomTag||identity.ownerTag!==ownerTag)return fail(-32003);
   try{
     const result=await subscriptionExchange(post,controlKey,{scope,epoch,expiry,ownerTag,roomTag,
       event:EVENT,op:add?'subscribe':'unsubscribe',url:d.url,...(add?{secret:d.secret,ttlMs:p.ttlMs??null}:{})},now);
     if(!add)return result?.accepted===true&&result.phase==='withdrawn'?{result:{}}:fail(-32603);
     assert(/^sub_[0-9a-f]{64}$/.test(result?.id)&&Date.parse(result.refreshBefore)>now()&&Date.parse(result.refreshBefore)<=expiry&&
       result.cursor===null&&result.truncated===false);
     return {result};
   }catch{return fail(add?-32015:-32603);}
 };
}
