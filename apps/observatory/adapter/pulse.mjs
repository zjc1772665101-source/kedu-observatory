/**
 * No global credentials, no token printed, no write on import. Use ONLY from
 * an authorized coordinator with fresh get_site metadata for the bound site.
 */
import {pulseInput,pulseMac,pulseSignature} from '../src/pulse.mjs'
import {hashText} from '../src/handler.mjs'
import {ensure} from '../src/contract.mjs'

export async function deriveCheckpointKey(token,origin){
 const site=new URL(origin)
 ensure(site.protocol==='https:'&&site.origin===origin&&typeof token==='string'&&token.length>=24&&!/\s/.test(token),'CREDENTIAL')
 return pulseMac(token,'kedu/checkpoint/v1\n'+site.origin)
}

export async function signedPulse(raw,token,origin,{receipt=false,at=Math.floor(Date.now()/1000)}={}){
 pulseInput(raw)
 const path=receipt?'/api/v1/receipt':'/api/v1/checkpoint',key=await deriveCheckpointKey(token,origin)
 const body=JSON.stringify(raw),stamp=String(at)
 ensure(new TextEncoder().encode(body).length<=1024,'TOO_LARGE')
 return {path,headers:{'content-type':'application/json','x-observed-seconds':stamp,
  'x-note-signature':await pulseSignature(key,path,stamp,body),'oai-sites-authorization':'Bearer '+token},body}
}

export function privateTarget(site,{projectId,origin}){
 const policy=site.access_policy
 ensure(typeof projectId==='string'&&projectId.length>0&&site.id===projectId&&policy?.project_id===projectId&&site.status==='active'&&site.current_user_role==='owner'&&site.current_live_url&&new URL(site.current_live_url).origin===origin,'WRONG_SITE')
 ensure((site.access_mode==='custom'&&policy?.access_mode==='custom'&&
  policy.external_visitor_count===0&&policy.allowed_users?.length===1&&policy.allowed_users[0].role==='owner'&&
  !policy.allowed_users[0].pending&&!policy.allowed_users[0].is_external&&policy.allowed_groups?.length===0&&
  policy.allowed_workspace_group_ids?.length===0&&policy.allowed_tenant_group_ids?.length===0&&policy.allowed_account_user_ids?.length===1&&typeof policy.allowed_users[0].account_user_id==='string'&&policy.allowed_users[0].account_user_id.length>0&&
  policy.allowed_account_user_ids.every(i=>i===policy.allowed_users[0].account_user_id)&&
  policy.allowed_editors?.length===0),'NOT_OWNER_PRIVATE')
 return origin
}

export async function publishPulse(raw,site,target,{fetcher=fetch,onRetry=()=>{}}={}){
 const origin=privateTarget(site,target),token=site.siwc_bypass_bearer_token
 const frozen=structuredClone(raw)
 async function transmit(receipt){
  for(let n=0;n<3;n++){
   const {path,headers,body}=await signedPulse(frozen,token,origin,{receipt})
   let res,reply
   try{
    res=await fetcher(origin+path,{method:'POST',headers,body,redirect:'manual',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(10000)})
    if(res.status===200&&/^application\/json\b/i.test(res.headers.get('content-type')||''))reply=await res.json()
   }catch{res=null}
   if(res?.status===200){
    ensure(reply?.taskId==='dot-'+frozen.task&&reply.eventId===frozen.id&&reply.digest===await hashText(body)&&
      Number.isSafeInteger(reply.revision)&&reply.revision>0&&Number.isFinite(Date.parse(reply.observedAt)),'UNVERIFIED')
    return {revision:reply.revision,observedAt:reply.observedAt,taskId:reply.taskId,eventId:reply.eventId,digest:reply.digest,...(receipt?{}:{duplicate:reply.duplicate===true})}
   }
   const code=res?.status||0
   if(![0,408,429,500,502,503,504].includes(code)||n===2)throw Error((receipt?'READBACK_':'CHECKPOINT_')+(code||'UNKNOWN'))
   onRetry({attempt:n+2,receipt,code})
   await new Promise(resolve=>setTimeout(resolve,250*2**n))
  }
 }
 const write=await transmit(false),read=await transmit(true)
 ensure(read.revision>=write.revision&&read.observedAt>=write.observedAt,'READBACK_BEHIND')
 return {write,read}
}
