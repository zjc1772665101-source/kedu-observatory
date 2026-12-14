// Pure preparation only. No network, console, file I/O or production project references.
import {signedBody} from '../adapter/sign.mjs'
import {tags} from '../src/site-registration.mjs'
import {randomBytes} from 'node:crypto'
export async function prepareSyntheticSeed(ingestKey,now=Date.now()){
 const observedAt=new Date(now).toISOString()
 const record={schema:1,stream:'private-fixture',revision:1,observedAt,
  tasks:[{id:'jobA',title:'合成任务',group:'联验',source:'coordinator',phase:'running',
          attempt:1,actor:{name:'合成执行者'},updatedAt:observedAt}],events:[]}
 return {record,request:await signedBody(record,ingestKey,Math.floor(now/1000))}
}
export async function prepareRoomBinding(g){
 const pair=randomBytes(16).toString('hex')
 const {ownerTag,roomTag}=await tags(g.scope,g.epoch,g.owner,pair)
 return {pair,ownerTag,roomTag}
}
