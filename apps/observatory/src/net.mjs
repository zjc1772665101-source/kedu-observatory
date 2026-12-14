/* Shared zero-side-effect network body guard used by both Worker and browser client. */
import {maxBytes,ensure} from './contract.mjs'
export async function limitedBody(response,cap=maxBytes){
 const header=response.headers.get('content-length')
 if(header!==null)ensure(/^[0-9]+$/.test(header)&&Number(header)<=cap,'TOO_LARGE')
 const reader=response.body?.getReader();ensure(reader)
 const decoder=new TextDecoder('utf-8',{fatal:true});let n=0,text=''
 try{while(true){const {done,value}=await reader.read();if(done)break
  n+=value.byteLength;ensure(n<=cap,'TOO_LARGE');text+=decoder.decode(value,{stream:true})}
  return text+decoder.decode()
 }catch(err){await reader.cancel().catch(()=>{});throw err}
}
