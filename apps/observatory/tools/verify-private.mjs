/* Local read-back only. No data, URLs or keys are copied into the release. */
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {local} from '../tests/helpers.mjs'
import {snapshot} from '../src/contract.mjs'
import {makeWorker} from '../src/handler.mjs'
const worker=process.argv.includes('--built')?(await import('../dist/server/index.js')).default:makeWorker('<html></html>')
const {post,read}=await local(worker)
let counts=[]
for(const path of process.argv.slice(2).filter(t=>t!=='--built')){
 const raw=snapshot(JSON.parse(readFileSync(path,'utf8')))
 const write=await post(raw);assert.equal(write.status,200)
 const reply=await read();assert.equal(reply.status,200);assert.deepEqual(await reply.json(),raw)
 const p=raw.tasks[0].progress
 counts.push({revision:raw.revision,observedAt:raw.observedAt,made:p.made,saved:p.saved,events:raw.events.length})
}
console.log(JSON.stringify({environment:'local-sqlite-synthetic-auth',counts,roundTrip:'ok'}))
