/* No network. The owner controls transport. Do not print credentials, signed headers or raw records. */
import {snapshot} from '../src/contract.mjs'
import {signText} from '../src/handler.mjs'
export async function signedBody(record,serviceKey,time=Math.floor(Date.now()/1000)){
 if(typeof serviceKey!=='string'||serviceKey.length<32)throw Error('INVALID_SIGNING_KEY')
 const canonical=snapshot(record)
 if(['sample','qa-feed'].includes(canonical.stream))throw Error('NOT_A_LIVE_SOURCE')
 const body=JSON.stringify(canonical),stamp=String(time)
 return {body,headers:{'content-type':'application/json','x-observed-seconds':stamp,'x-note-signature':await signText(serviceKey,body,stamp)}}
}
