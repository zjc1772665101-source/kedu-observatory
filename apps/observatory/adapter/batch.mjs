/**
 * Single pass only. No schedule, no Activity client, no synthetic pulse,
 * no HTTP server and no persistent credentials. Feed only sanctioned fields.
 */
import {fromTopic} from './activity.mjs'
import {privateTarget,publishPulse} from './pulse.mjs'
import {ensure} from '../src/contract.mjs'
function exact(o,keys){
 ensure(o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join(',')===keys,'INVALID_PROJECTION')
}
export function planTopics(batch){
 ensure(Array.isArray(batch)&&batch.length<=30,'BATCH_LIMIT')
 const prepared=[],seen=new Map(),skips=[]
 for(let index=0;index<batch.length;index++){
  const row=batch[index]
  exact(row,'approvedTitle,fields')
  const event=fromTopic(row.fields,row.approvedTitle)
  if(!event){skips.push({index,skipped:'NO_EVIDENCE'});continue}
  const prior=seen.get(event.task)
  if(prior){
   ensure(JSON.stringify(prior)===JSON.stringify(event),'TOPIC_CONFLICT')
   skips.push({index,skipped:'DUPLICATE_SOURCE'})
  }else{
   seen.set(event.task,event);prepared.push({event,index})
  }
 }
 return {prepared,skips}
}
export function stableCode(e){
 return /^(?:CHECKPOINT_(?:[0-9]{3}|UNKNOWN)|READBACK_(?:[0-9]{3}|UNKNOWN|BEHIND)|UNVERIFIED|NOT_OWNER_PRIVATE|WRONG_SITE|STDIN_ONLY|CREDENTIAL|TOPIC_CONFLICT|INVALID_PROJECTION|BATCH_LIMIT)$/.test(e?.message)?e.message:'REJECTED'
}
export async function publishTopics(batch,site,target,options={}){
 privateTarget(site,target)
 const {prepared,skips}=planTopics(batch)
 const result={verified:[],skips,remaining:[],failure:null}
 // Stop on the first uncertain result. The producer can retry this exact
 // batch: duplicate receipt checks do not append events or alter timestamps.
 for(let i=0;i<prepared.length;i++){
  const {event,index}=prepared[i]
  try{
   const {write,read}=await publishPulse(event,site,target,options)
   result.verified.push({index,write,read})
  }catch(err){
   result.failure={index,code:stableCode(err)}
   result.remaining=prepared.slice(i).map(v=>v.index);break
  }
 }
 return result
}

