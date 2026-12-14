/**
 * One producer can combine unrelated, separately versioned feeds into a single site.
 * Never treats a collector pull as an updated task. No HTTP, filesystem or background timers.
 * Persist the return value only on a private producer. Send only .record to the site.
 */
import {createHash} from 'node:crypto'
import {snapshot,advance,ensure} from '../src/contract.mjs'

const live=record=>{const r=snapshot(record);ensure(!['sample','qa-feed'].includes(r.stream),'NOT_A_LIVE_SOURCE');return r}
function namespace(alias,id){
 const raw=alias+'__'+id
 return raw.length<=40?raw:alias+'__h'+createHash('sha256').update(id).digest('hex').slice(0,23).replace(/[0-9a-f]/g,v=>String.fromCharCode(97+parseInt(v,16)))
}
function compile(sources,{stream,revision,observedAt}){
 const tasks=[],events=[]
 for(const alias of Object.keys(sources).sort()){
  ensure(/^[a-z][a-z0-9-]{0,11}$/.test(alias),'ALIAS')
  const source=live(sources[alias])
  ensure(source.stream!==stream,'CIRCULAR_SOURCE')
  ensure(Date.parse(source.observedAt)<=Date.parse(observedAt),'SOURCE_AFTER_COLLECTION')
  for(const t of source.tasks)tasks.push({...t,id:namespace(alias,t.id)})
  for(const e of source.events)events.push({...e,taskId:namespace(alias,e.taskId)})
 }
 return live({schema:1,stream,revision,observedAt,tasks,events})
}

export function assemble(previous,inputs,{stream,revision,observedAt}){
 ensure(inputs&&typeof inputs==='object'&&!Array.isArray(inputs),'FEED_MAP')
 const entries=Object.entries(inputs);ensure(entries.length>0&&entries.length<=100,'FEED_COUNT')
 const sources=Object.create(null)
 let old=null
 if(previous){
  old=live(previous.record)
  for(const [alias,value] of Object.entries(previous.sources))sources[alias]=live(value)
  const rebuilt=compile(sources,old)
  ensure(JSON.stringify(old)===JSON.stringify(rebuilt),'CHECKPOINT_MISMATCH')
  ensure(revision>old.revision,'COLLECTION_REVISION')
 }
 for(const [alias,raw] of entries){
  ensure(/^[a-z][a-z0-9-]{0,11}$/.test(alias),'ALIAS')
  const incoming=live(raw)
  sources[alias]=advance(sources[alias],incoming)
 }
 ensure(Object.keys(sources).length<=100,'FEED_COUNT')
 const record=advance(old,compile(sources,{stream,revision,observedAt}))
 return {record,sources}
}
