// Use from the authenticated owner dispatcher only, in the same turn as the observed event.
// No polling schedule, Activity transcript access, or grant/ticket leakage through the return value.
import {ensure} from '../src/contract.mjs'
import {fromTopic} from './activity.mjs'
import {pulseInput} from '../src/pulse.mjs'
import {publishPulse,privateTarget} from './pulse.mjs'
const fields=(v,k)=>v&&typeof v==='object'&&Object.keys(v).sort().join(' ')===k.split(' ').sort().join(' ')
export function dailyIntake({site,target,session,fetcher}){
 privateTarget(site,target)
 const publish=async raw=>{
  const task=pulseInput(raw)
  const {write,read}=await publishPulse(raw,site,target,{fetcher})
  ensure(read.taskId===task.id&&read.eventId===raw.id&&read.digest===write.digest&&read.revision>=write.revision,'UNVERIFIED')
  return {task:task.id,attempt:task.attempt,phase:task.phase,source:task.source,revision:read.revision,duplicate:write.duplicate}
 }
 async function intake(event,enrollment){
  const topic=fields(event,'fields approvedTitle')
  const raw=topic?fromTopic(event.fields,event.approvedTitle):event
  if(!raw)return {state:'awaiting_evidence'}
  const t=pulseInput(raw)
  if(enrollment){
   ensure(fields(enrollment,'gen actor period mode')&&Number.isSafeInteger(enrollment.gen)&&enrollment.gen>0&&
    Number.isSafeInteger(enrollment.period)&&enrollment.period>=60&&enrollment.period<=600&&
    /^[a-z][a-z0-9-]{0,26}$/.test(enrollment.actor)&&['delegated','witness'].includes(enrollment.mode)&&
    ['requested','running','starting','blocked'].includes(t.phase),'ENROLLMENT')
  }
  const receipt=await publish(raw)
  if(!enrollment)return {state:'source_confirmed_only',receipt}
  try{
   const known=(await session.status()).items.find(x=>x.task===t.id)
   if(known){
    ensure(known.gen===enrollment.gen&&known.attempt===t.attempt,'WRONG_MEMBER')
    return {state:known.seq?'bound':'awaiting_report',receipt,reused:true}
   }
   const {item}=await session.enroll({task:t.id,attempt:t.attempt,...enrollment})
   ensure(item.seq===0,'NOT_FRESH')
   return {state:'awaiting_report',receipt,reused:false}
  }catch{return {state:'binding_unverified',receipt}}
 }
 return {intake}
}

