const __keduPrivatePost=(()=>{
const {assert}=(()=>{
// Server-side only. Both the private Site and Node 22+ can use this codec.
// Wire business body has EXACTLY five fields. Header/auth never replaces TLS or Access.
const prefix='kedu/room-clock/v1';
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('');
const bytes=s=>new TextEncoder().encode(s);
const unhex=s=>Uint8Array.from(s.match(/../g),h=>parseInt(h,16));
const assert=x=>{if(!x)throw Error('room_clock_rejected')};
const num=v=>Number.isSafeInteger(v)&&v>0;
const millis=v=>num(v)&&v%1000===0&&v>=1e12&&v<=8640000000000000;
const match=(v,re)=>typeof v==='string'&&re.test(v);
const fields=(o,list)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&
 Object.keys(o).length===list.length&&list.every(k=>Object.hasOwn(o,k));
function canonical(v){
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
async function signLease(key,ticket,now=Date.now()){
 const e={body:canonical(ticket),time:now,challenge:hex(crypto.getRandomValues(new Uint8Array(16)))};
 return {...e,tag:await mac(key,scope('lease',e,''))};
}
async function parseLease(key,e,now){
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
async function signAck(key,e,result){
 const body=receipt(result);
 return {body,tag:await mac(key,scope('ack',e,body))};
}
// The caller MUST still CAS its own current scope + epoch + revision on commit.
async function readAck(key,e,ack,now=Date.now()){
 const {ticket,envelope:safe}=await parseLease(key,e,now);
 assert(fields(ack,['body','tag'])&&validKey(ack.tag)&&typeof ack.body==='string'&&ack.body.length<=256);
 const {body,tag}=ack;await mac(key,scope('ack',safe,body),tag);
 const result=JSON.parse(body);assert(receipt(result)===body&&Math.abs(result.at-now)<=30000);
 return {ticket,...result};
}


return {assert}})();
const {LEASE,REG,hashOK,parseBody}=(()=>{
// Server-side helper. Do not put keys, URLs, codes or these APIs in a browser bundle.
const LEASE='/v1/room/lease', REG='/v1/room/subscription', EVENT='kedu.check_due';
const enc=x=>new TextEncoder().encode(x);
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('');
const dec=s=>Uint8Array.from(s.match(/../g),x=>parseInt(x,16));
const random=n=>crypto.getRandomValues(new Uint8Array(n));
const hashOK=k=>typeof k==='string'&&/^[0-9a-f]{64}$/.test(k);
async function secret(k){
  assert(hashOK(k));return crypto.subtle.importKey('raw',dec(k),'AES-GCM',false,['encrypt','decrypt']);
}
const aad=(dir,iv)=>({name:'AES-GCM',iv,additionalData:enc('kedu/room-clock/v1|'+REG+'|'+dir)});
async function box(key,dir,data){
  const iv=random(12);
  const value=await crypto.subtle.encrypt(aad(dir,iv),await secret(key),enc(JSON.stringify(data)));
  return {frame:hex(iv)+hex(value)};
}
async function unbox(key,dir,o){
  assert(o&&Object.keys(o).length===1&&typeof o.frame==='string'&&o.frame.length<=15000&&
    /^(?:[0-9a-f]{2}){29,7500}$/.test(o.frame));
  const b=dec(o.frame);
  const raw=await crypto.subtle.decrypt(aad(dir,b.slice(0,12)),await secret(key),b.slice(12));
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
}
async function subscriptionExchange(post,key,command,now=Date.now){
  const request={command,at:now(),challenge:hex(random(16))};
  const encrypted=await box(key,'register',request);
  const reply=await unbox(key,'receipt',await post(REG,encrypted));
  assert(reply.challenge===request.challenge&&Math.abs(now()-request.at)<=30000);
  return reply.result;
}
async function leaseExchange(post,key,ticket,now=Date.now){
  const req=await signLease(key,ticket,now());
  return readAck(key,req,await post(LEASE,req),now());
}
function fixedPost(origin,fetcher,credentials){
  assert(typeof fetcher==='function'&&new URL(origin).origin===origin&&origin.startsWith('https://'));
  return async(path,object)=>{
    assert(path===LEASE||path===REG);
    const r=await fetcher(origin+path,{method:'POST',headers:{...credentials,'content-type':'application/json'},
       body:JSON.stringify(object),redirect:'manual',signal:AbortSignal.timeout(8500)});
    assert(r.status===200&&!r.redirected&&r.headers.get('content-type')==='application/json');
    return parseBody(r,4096);
  };
}
async function parseBody(req,limit){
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

return {LEASE,REG,hashOK,parseBody}})();
const {codec,token}=(()=>{
// Offline design. No public routes, HTTP requests or credentials. Private caller
// must authenticate both peers independently of this AEAD and remain revocable.
const token=()=>hex(crypto.getRandomValues(new Uint8Array(16)));
const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
const enc=x=>new TextEncoder().encode(x);
const nonce=s=>typeof s==='string'&&/^[0-9a-f]{32}$/.test(s);
const millis=()=>Date.now();
const sleep=n=>new Promise(ok=>setTimeout(ok,n));
const hexBytes=s=>Uint8Array.from(s.match(/../g),x=>parseInt(x,16));
const valid="EXISTS (SELECT 1 FROM expiry_binding b WHERE b.tag=? AND b.closed=0 AND b.until_ms>?)";
const alive=({expires},now)=>Number.isSafeInteger(expires)&&expires>now;
function codec({tag,key}){
 assert(hashOK(tag)&&hashOK(key)&&tag!==key);
 const ready=crypto.subtle.importKey('raw',hexBytes(key),'AES-GCM',false,['encrypt','decrypt']);
 const options=(dir,iv)=>({name:'AES-GCM',iv,additionalData:enc('kedu/mail-test/v1|'+tag+'|'+dir)});
 async function seal(dir,obj){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const data=enc(JSON.stringify(obj));assert(data.length<=65000);
  return hex(iv)+hex(new Uint8Array(await crypto.subtle.encrypt(options(dir,iv),await ready,data)));
 }
 async function open(dir,s){
  assert(typeof s==='string'&&s.length<=130128&&s.length>=58&&s.length%2===0&&/^[0-9a-f]+$/.test(s));
  const buf=hexBytes(s);
  const txt=await crypto.subtle.decrypt(options(dir,buf.slice(0,12)),await ready,buf.slice(12));
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(txt));
 }
 return {seal,open};
}

return {codec,token}})();
const site=h=>typeof h==='string'&&h.length<=253&&/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+chatgpt\.site$/.test(h);
const directHost=h=>typeof h==='string'&&h.length<=253&&h.includes('.')&&!/^\d+(?:\.\d+)*$/.test(h)&&
 h.split('.').every(x=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(x))&&/^[a-z]{2,63}$/.test(h.split('.').at(-1));
const directPath=p=>typeof p==='string'&&p.length>=REG.length&&p.length<=160&&p.startsWith('/')&&p.endsWith(REG)&&
 !p.includes('//')&&!p.includes('..')&&/^\/[A-Za-z0-9/_-]+$/.test(p);
const headerToken=(s,min=32,max=256)=>typeof s==='string'&&s.length>=min&&s.length<=max&&/^[!-~]+$/.test(s);
// Trusted server-side only; no functions run on import.
// A business Site, relay Site and Oregon have LARGELY DIFFERENT capabilities.
// No platform service token goes into an encrypted job, database record, or log.

function channel({enabled,host,service,fetcher,until,permit,shift=false},path){
 assert(enabled===true&&site(host)&&typeof service==='function'&&typeof fetcher==='function'&&typeof permit==='function');
 /* Owner no-overage fence: 2027-01-29T00:00:00Z. Extend only after new cost review. */
 assert(Number.isSafeInteger(until)&&until<=1801180800000&&until>Date.now()&&until-Date.now()<=(shift===true?21600000:1800000));
 const url='https://'+host+path;
 return async(frame,ms=3000)=>{
  const start=Date.now();
  assert(permit()===true&&start<until);
  const credential=await service();
  assert(typeof credential==='string'&&credential.length<12288&&/^[!-~]{16,}$/.test(credential));
  assert(permit()===true&&Date.now()<until);
  const timeout=Math.min(ms,until-start)-(Date.now()-start);assert(timeout>0);
  const r=await fetcher(url,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(timeout),
   headers:{'content-type':'application/json','OAI-Sites-Authorization':'Bearer '+credential},body:JSON.stringify({frame})});
  assert(r.ok&&r.status===200&&!r.redirected&&(!r.url||r.url===url)&&r.headers.get('content-type')==='application/json');
  const o=await parseBody(r,131072);assert(Object.keys(o).length===1&&typeof o.frame==='string'&&Date.now()-start<ms&&Date.now()<until);
  return o.frame;
 };
}
const distinct=(...keys)=>assert(keys.every(hashOK)&&new Set(keys).size===keys.length);
// Business Site: install ONLY as an explicit adapter after authenticating and checking generation.
function publisher(opts){
 const {tag,publish,transit}=opts;distinct(tag,publish,transit);
 const auth=codec({tag,key:publish}),inner=codec({tag,key:transit}),put=channel(opts,'/v1/put');
 return async(path,value)=>{
   assert(path===LEASE||path===REG);
   const id=token(),at=Date.now(),expires=at+(path===LEASE?4000:8500);
   const cipher=await inner.seal('direct-request',{path,value,id,expires});
   const job=await auth.seal('publish',{path,cipher,id,at});
   const reply=await auth.open('return',await put(job,expires-Date.now()));
   assert(reply.id===id);
   const o=await inner.open('direct-reply',reply.reply);
   assert(o.id===id&&o.path===path&&o.expires===expires&&Date.now()<expires);
   return o.data; // Still requires original ACK MAC or subscription AEAD, and D1 CAS.
 };
}
// Production direct push to a verified protected HTTPS relay ingress (no 500ms polling).
function directWakePost(env,fetcher=fetch){
 assert(env.KEDU_WAKE_TRANSPORT==='direct-v1'&&env.KEDU_LEASE_OUTBOUND==='enabled');
 const rawOrigin=env.KEDU_WAKE_ORIGIN;
 assert(typeof rawOrigin==='string'&&rawOrigin.startsWith('https://'));
 const parsed=new URL(rawOrigin);
 assert(parsed.origin===rawOrigin&&!parsed.port&&!parsed.username&&!parsed.password&&
  directHost(parsed.hostname)&&parsed.hostname!==env.SITE_HOST);
 const targetPath=env.KEDU_WAKE_PATH||REG;
 assert(directPath(targetPath)&&headerToken(env.KEDU_WAKE_AUTH_TOKEN,32,256));
 const headers={'content-type':'application/json','x-kedu-relay-auth':env.KEDU_WAKE_AUTH_TOKEN};
 const hasCfId=Boolean(env.KEDU_WAKE_CF_CLIENT_ID),hasCfSecret=Boolean(env.KEDU_WAKE_CF_CLIENT_SECRET);
 assert(hasCfId===hasCfSecret);
 if(hasCfId){
  assert(headerToken(env.KEDU_WAKE_CF_CLIENT_ID,8,256)&&headerToken(env.KEDU_WAKE_CF_CLIENT_SECRET,16,256));
  headers['CF-Access-Client-Id']=env.KEDU_WAKE_CF_CLIENT_ID;
  headers['CF-Access-Client-Secret']=env.KEDU_WAKE_CF_CLIENT_SECRET;
 }
 const url=rawOrigin+targetPath;
 return async(path,object,timeoutMs=8500)=>{
  assert(path===REG);
  const ms=Number.isSafeInteger(timeoutMs)&&timeoutMs>=500&&timeoutMs<=8500?timeoutMs:8500;
  const r=await fetcher(url,{method:'POST',headers,body:JSON.stringify(object),redirect:'manual',signal:AbortSignal.timeout(ms)});
  assert(r.status===200&&!r.redirected&&(!r.url||r.url===url)&&/^application\/json(?:; *charset=utf-8)?$/i.test(r.headers.get('content-type')||''));
  return parseBody(r,4096);
 };
}

return env=>{
 if(env.KEDU_WAKE_TRANSPORT==='direct-v1')return directWakePost(env,fetch);
 const shift=env.KEDU_MAIL_MODE==='owner-private-shift-v1'&&env.KEDU_SHIFT_AUTH==='snapshot-only-v1';
 const allowed=()=>env.KEDU_MAIL_MODE==='owner-private-trial'||shift;
 assert(allowed()&&env.KEDU_LEASE_OUTBOUND==='enabled'&&env.KEDU_MAIL_HOST!==env.SITE_HOST);
 const start=Number(env.KEDU_MAIL_BEGIN),until=Number(env.KEDU_MAIL_END);
 assert(Number.isSafeInteger(start)&&until-start<=(shift?21600000:1800000)&&Date.now()>=start);
 return publisher({enabled:true,shift,tag:env.KEDU_MAIL_TAG,host:env.KEDU_MAIL_HOST,transit:env.KEDU_MAIL_TRANSIT,publish:env.KEDU_MAIL_PUBLISH,permit:allowed,until,service:async()=>env.KEDU_MAIL_SERVICE,fetcher:fetch})
}})();
