/**
 * Coordinator-side signed bridge for owner-to-agent messages & scheduled check-ins.
 * Never bundled into the browser; requires fresh sole-owner site metadata.
 */
import {fromTopic} from './activity.mjs'
import {pulseSignature} from '../src/pulse.mjs'
import {deriveCheckpointKey,privateTarget} from './pulse.mjs'
import {validateReplyInput,validateAckInput,validatePullInput} from '../src/collab.mjs'
import {ensure,terminal,phases} from '../src/contract.mjs'

export async function signedBridge(path,payload,token,origin,{at=Math.floor(Date.now()/1000)}={}){
 ensure(path==='/api/v1/relay/pull'||path==='/api/v1/relay/ack'||path==='/api/v1/relay/reply','BRIDGE_PATH')
 const key=await deriveCheckpointKey(token,origin)
 const body=JSON.stringify(payload),stamp=String(at)
 ensure(new TextEncoder().encode(body).length<=4096,'TOO_LARGE')
 return {path,headers:{'content-type':'application/json','x-observed-seconds':stamp,
  'x-note-signature':await pulseSignature(key,path,stamp,body),'oai-sites-authorization':'Bearer '+token},body}
}

async function exchange(kind,payload,site,target,fetcher){
 const origin=privateTarget(site,target),token=site.siwc_bypass_bearer_token
 const req=await signedBridge('/api/v1/relay/'+kind,payload,token,origin)
 const res=await fetcher(origin+req.path,{method:'POST',headers:req.headers,body:req.body,redirect:'manual',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(10000)})
 ensure(res.status===200,'BRIDGE_'+kind.toUpperCase()+'_'+res.status)
 ensure(/^application\/json\b/i.test(res.headers.get('content-type')||''),'BRIDGE_RESPONSE')
 return res.json()
}

export function receiptFor(item){
 return validateAckInput({taskId:item.taskId,taskAttempt:item.taskAttempt,actor:item.actor,
  replyTo:item.id,attempt:item.attempt,leaseId:item.leaseId})
}
export async function pullPendingInteractions(site,target,{fetcher=fetch,limit=8,routes}={}){
 const input=validatePullInput({routes,limit})
 const result=await exchange('pull',input,site,target,fetcher)
 ensure(Array.isArray(result?.items)&&result.items.length<=limit&&new Set(result.items.map(i=>i.id)).size===result.items.length,'BRIDGE_RESPONSE')
 for(const item of result.items){
  const r=receiptFor(item)
  ensure(input.routes.some(v=>v.taskId===r.taskId&&v.actor===r.actor&&v.taskAttempt===r.taskAttempt)&&
   ['ask','ping'].includes(item.kind)&&['owner_to_agent','auto_checkin'].includes(item.direction)&&
   !('body' in item)&&Number.isFinite(Date.parse(item.leaseUntil)),'BRIDGE_ROUTE')
 }
 return result
}

export async function acknowledgeInteraction(raw,site,target,{fetcher=fetch}={}){
 const input=validateAckInput(raw)
 const result=await exchange('ack',input,site,target,fetcher)
 ensure(result?.replyTo===input.replyTo&&result.actor===input.actor&&result.taskId===input.taskId&&
  result.attempt===input.attempt&&Number.isFinite(Date.parse(result.acknowledgedAt)),'ACK_MISMATCH')
 return result
}

export async function postAgentReply(reply,site,target,{fetcher=fetch}={}){
 const clean=validateReplyInput(reply)
 const result=await exchange('reply',clean,site,target,fetcher)
 const m=result?.message
 ensure(m?.direction==='agent_to_owner'&&m?.status==='replied'&&m.replyTo===clean.replyTo&&
  m.clientKey===clean.clientKey&&m.taskId===clean.taskId&&m.body===clean.body,'REPLY_MISMATCH')
 return result
}

// Adapt an explicitly registered local Activity lookup. readFields is scoped by the
// caller to a single approved topic; it returns exactly the three fields accepted by
// fromTopic(). Neither the private identifier nor a title crosses into the site.
export function bindActivityStatus(taskAttempt,readFields){
 ensure(typeof readFields==='function','READER_REQUIRED')
 return {actor:'activity',taskAttempt,async readStatus({taskId,signal}){
  const row=fromTopic(await readFields({signal}),'活动记录')
  ensure(row&&'dot-'+row.task===taskId&&Date.parse(row.at)<=Date.now()+1000,'ACTIVITY_MISMATCH')
  return {taskId,taskAttempt,checkedAt:new Date().toISOString(),phase:row.phase,activityAt:row.at}
 }}
}

// Single bounded pass. The caller supplies a Map of vetted status readers. No task text,
// command, URL or raw agent identifier enters a reader. No polling on import.
export async function runReadonlyPass(site,target,bindings,{fetcher=fetch,limit=8}={}){
 ensure(bindings instanceof Map&&bindings.size>0&&bindings.size<=8,'BINDINGS_REQUIRED')
 const readers=new Map(),routes=[]
 for(const [taskId,entry] of bindings){
  ensure(typeof entry?.readStatus==='function','READER_REQUIRED')
  readers.set(taskId,entry.readStatus)
  routes.push({taskId,actor:entry.actor,taskAttempt:entry.taskAttempt})
 }
 const {items}=await pullPendingInteractions(site,target,{fetcher,limit,routes})
 const summary={claimed:items.length,acknowledged:0,replied:0,unconfirmed:0}
 const cache=new Map()
 for(const item of items){
  try{
   const receipt=receiptFor(item)
   ensure(Date.parse(item.leaseUntil)>Date.now(),'LEASE_EXPIRED')
   if(!cache.has(item.taskId))cache.set(item.taskId,readOnce(readers.get(item.taskId),item))
   const body=await cache.get(item.taskId)
   await acknowledgeInteraction(receipt,site,target,{fetcher})
   summary.acknowledged++
   await postAgentReply({...receipt,clientKey:'reply-'+item.id,body},site,target,{fetcher})
   summary.replied++
  }catch{
   // A missing response is not proof of failure. Server commits suppress reclaims;
   // expired leases permit another bounded, read-only attempt.
   summary.unconfirmed++
  }
 }
 return summary
}

async function readOnce(reader,{taskId,taskAttempt,actor}){
 const signal=AbortSignal.timeout(10000)
 const fact=await Promise.race([
  Promise.resolve().then(()=>reader({taskId,taskAttempt,signal})),
  new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('STATUS_TIMEOUT')),{once:true}))
 ])
 const checked=Date.parse(fact?.checkedAt),age=Date.now()-checked
 ensure(fact?.taskId===taskId&&fact.taskAttempt===taskAttempt&&typeof fact.checkedAt==='string'&&
  age>=-1000&&age<=120000&&new Date(checked).toISOString()===fact.checkedAt&&
  typeof fact.phase==='string'&&Object.hasOwn(phases,fact.phase)&&!terminal.has(fact.phase),'STATUS_MISMATCH')
 if(actor==='activity'){
  ensure(typeof fact.activityAt==='string'&&Date.parse(fact.activityAt)<=checked+1000&&
   new Date(fact.activityAt).toISOString()===fact.activityAt,'ACTIVITY_MISMATCH')
  return '活动记录 · 最后更新 '+fact.activityAt+' · '+phases[fact.phase]+'。这是记录状态，不是执行者确认，计费资源未核实。'
 }
 const resources={active:'仍有占用',released:'已核实释放',unknown:'未核实'}
 const state=fact.resources??'unknown'
 ensure(typeof state==='string'&&Object.hasOwn(resources,state),'INVALID_RESOURCE')
 return '只读状态回执 · 核对时间 '+fact.checkedAt+' · '+phases[fact.phase]+' · 计费资源：'+resources[state]+'。'
}
