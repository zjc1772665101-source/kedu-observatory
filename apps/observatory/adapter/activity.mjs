/**
 * Call in the private coordinator, never in the page.
 * Pass only {activity_id,status,last_meaningful_update_time} and a separately
 * approved public-safe alias. Do not store Activity IDs or source records.
 */
import {createHash} from 'node:crypto'
import {ensure} from '../src/contract.mjs'
import {pulseInput} from '../src/pulse.mjs'
const alias=(domain,value,n)=>{
 const original='kedu/activity/v1\n'+domain+'\n'+value
 for(let i=0;i<=4;i++){
  const input=i===0?original:'kedu/activity/label-v2\n'+i+'\n'+original
  const label=createHash('sha256').update(input).digest('hex').slice(0,n).replace(/[a-f0-9]/g,x=>String.fromCharCode(97+parseInt(x,16)))
  // Only labels impossible to persist previously. Event IDs always have a dot
  // and 22 following characters. Plain task IDs end at the 22nd letter.
  if(!(domain==='task'?/akia[a-p]{6}/:/akia/).test(label))return label
 }
 ensure(false,'UNSAFE_TEXT')
}
export function fromTopic(fields,approvedTitle){
 ensure(fields&&Object.keys(fields).sort().join(',')==='activity_id,last_meaningful_update_time,status','PROJECT_EXACT_FIELDS')
 const {activity_id,status,last_meaningful_update_time:stamp}=fields
 ensure(typeof activity_id==='string'&&activity_id.length>0&&activity_id.length<2048,'ACTIVITY')
 if(stamp===null||stamp===undefined||stamp==='')return null
 ensure(typeof stamp==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?(?:Z|[+-]\d\d:\d\d)$/.test(stamp)&&Number.isFinite(Date.parse(stamp)),'STAMP')
 const at=new Date(stamp).toISOString()
 // Preserve the original sub-millisecond digits in a deterministic identity,
 // not in a private field and not by inventing a later public timestamp.
 const nanos=(stamp.match(/\.(\d+)/)?.[1]||'').padEnd(9,'0')
 const identity=at.slice(0,-1)+nanos.slice(3)+'Z'
 const map={in_progress:'running',needs_attention:'unknown',complete:'review'}
 ensure(typeof status==='string'&&Object.hasOwn(map,status),'STATUS')
 const task='act-'+alias('task',activity_id,22)
 // Same timestamp always has the same ID. A different state in that same
 // unorderable millisecond will conflict; never invent ordering or a timestamp.
 const raw={task,title:approvedTitle,id:'m'+alias('event',task+'\n'+identity,14),phase:map[status],role:'collector',stage:'activity',at}
 pulseInput(raw);return raw
}
