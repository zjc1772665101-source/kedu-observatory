// Canonical cross-runtime contract. No free text, credential, arbitrary operation or target.
export function actorMessage(a){
 const ok=x=>{if(!x)throw Error('invalid_frame')}
 const hex=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x)&&new Set(x).size>1
 ok(a&&typeof a==='object'&&!Array.isArray(a)&&Object.keys(a).sort().join(' ')==='at fact frame kind publicKey reason role seq signature stage version')
 const {frame,publicKey,version,role,seq,kind,stage,reason,at,fact,signature}=a
 ok(frame==='actor-v1'&&[publicKey,version,fact].every(hex))
 ok(['implementer','reviewer'].includes(role)&&Number.isSafeInteger(seq)&&seq>=1&&seq<=16&&Number.isSafeInteger(at)&&at>0)
 ok(typeof signature==='string'&&/^[a-f0-9]{128}$/.test(signature))
 const stageSet=['baseline','research','design','build','integration','testing','fix','release']
 const reasons=['access','login','input','timeout','network','startup','quota','test','platform','upstream','other']
 if(seq===1)ok(kind==='accepted'&&stage==='received')
 else if(kind==='progress')ok(stageSet.includes(stage))
 else if(kind==='blocked')ok([...stageSet,'started'].includes(stage)&&reasons.includes(reason))
 else ok(kind==='result'&&stage==='delivery')
 if(kind!=='blocked')ok(reason===null)
 return JSON.stringify(['kedu/actor-frame/v1',publicKey,version,role,seq,kind,stage,reason,at,fact])
}
export function actorSlot(room,task,attempt,gen,seq,publicKey,role,native=false){
 return JSON.stringify([native?'kedu/native-actor-slot/v1':'kedu/actor-slot/v1',room,task,attempt,gen,seq,publicKey,role])
}

