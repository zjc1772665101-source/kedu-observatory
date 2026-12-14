// Server-side only. Both the private Site and Node 22+ can use this codec.
// Wire business body has EXACTLY five fields. Header/auth never replaces TLS or Access.
const prefix='kedu/room-clock/v1';
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('');
const bytes=s=>new TextEncoder().encode(s);
const unhex=s=>Uint8Array.from(s.match(/../g),h=>parseInt(h,16));
export const assert=x=>{if(!x)throw Error('room_clock_rejected')};
const num=v=>Number.isSafeInteger(v)&&v>0;
const millis=v=>num(v)&&v%1000===0&&v>=1e12&&v<=8640000000000000;
const match=(v,re)=>typeof v==='string'&&re.test(v);
const fields=(o,list)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&
 Object.keys(o).length===list.length&&list.every(k=>Object.hasOwn(o,k));
export function canonical(v){
 assert(fields(v,['scope','epoch','rev','due','expiry']));
 const {scope,epoch,rev,due,expiry}=v;
 assert(match(scope,/^[a-f0-9]{32,64}$/)&&num(epoch)&&num(rev)&&millis(expiry)&&
    (due===null||millis(due)&&due<expiry));
 return JSON.stringify({scope,epoch,rev,due,expiry});
}
const validKey=k=>match(k,/^[0-9a-f]{64}$/);
async function mac(k,input,tag){
 assert(validKey(k));
 const key=await crypto.subtle.importKey('raw',unhex(k),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
 if(tag!==undefined){
   assert(validKey(tag)&&await crypto.subtle.verify('HMAC',key,unhex(tag),bytes(input)));return;
 }
 return hex(await crypto.subtle.sign('HMAC',key,bytes(input)));
}
const scope=(side,e,body)=>[prefix,side,e.time,e.challenge,e.body,body].join('\n');
function envelope(e,now){
 assert(fields(e,['body','time','challenge','tag'])&&num(now)&&num(e.time)&&Math.abs(now-e.time)<=30000&&
   match(e.challenge,/^[0-9a-f]{32}$/)&&typeof e.body==='string'&&e.body.length<=256&&validKey(e.tag));
}
export async function signLease(key,ticket,now=Date.now()){
 const e={body:canonical(ticket),time:now,challenge:hex(crypto.getRandomValues(new Uint8Array(16)))};
 return {...e,tag:await mac(key,scope('lease',e,''))};
}
export async function parseLease(key,e,now){
 envelope(e,now);e={...e};
 await mac(key,scope('lease',e,''),e.tag);
 const ticket=JSON.parse(e.body);
 assert(e.body===canonical(ticket));return {ticket,envelope:e};
}
const receipt=v=>{
 const {phase,accepted,at,checkedAt}=v;
 assert(fields(v,['phase','accepted','at','checkedAt'])&&match(phase,/^[a-z_]{2,24}$/)&&
   typeof accepted==='boolean'&&num(at)&&(checkedAt===null||num(checkedAt)));
 return JSON.stringify({phase,accepted,at,checkedAt});
};
export async function signAck(key,e,result){
 const body=receipt(result);
 return {body,tag:await mac(key,scope('ack',e,body))};
}
// The caller MUST still CAS its own current scope + epoch + revision on commit.
export async function readAck(key,e,ack,now=Date.now()){
 const {ticket,envelope:safe}=await parseLease(key,e,now);
 assert(fields(ack,['body','tag'])&&validKey(ack.tag)&&typeof ack.body==='string'&&ack.body.length<=256);
 const {body,tag}=ack;await mac(key,scope('ack',safe,body),tag);
 const result=JSON.parse(body);assert(receipt(result)===body&&Math.abs(result.at-now)<=30000);
 return {ticket,...result};
}

