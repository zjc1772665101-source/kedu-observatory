// Load only in the bound owner's private control turn. Do not log raw RPC envelopes, tickets or the peer handle.
function dailyPeer(write,ctrl){
 let busy=false
 return async request=>{
  if(busy||ctrl.uncertain)throw Error('unknown_channel_state')
  busy=true
  const id=++ctrl.id
  try{
   const r=await write({session_id:ctrl.handle,chars:JSON.stringify({id,request})+'\n',yield_time_ms:250,max_output_tokens:3200})
   let j
   try{j=JSON.parse(r.output.trim())}catch{ctrl.uncertain=true;throw Error('unknown_channel_state')}
   if(j.id!==id){ctrl.uncertain=true;throw Error('mismatched_reply')}
   if(!j.ok)throw Error('operator_denied')
   return j.data
  }catch(e){
   if(e.message!=='operator_denied')ctrl.uncertain=true
   throw Error('owner_channel_unavailable')
  }finally{busy=false}
 }
}
function dailySession({peer,ops,context}){
 const need=x=>{if(!x)throw Error('unverified')}
 const num=x=>Number.isSafeInteger(x)&&x>0
 const b=context.binding, roster=context.members
 const fixed=['grant','revoke','claim','check','status','report','receipt','sync']
 need(b?.stream==='counter-feed'&&Array.isArray(roster)&&typeof peer==='function')
 need(fixed.every(op=>typeof ops[op]==='function'))
 function unwrap(x){
  need(x&&!x.isError&&!x.error)
  if(x.structuredContent&&Object.keys(x.structuredContent).length)return x.structuredContent
  if(x.content)return JSON.parse(x.content.find(t=>t.type==='text')?.text)
  return x
 }
 async function use(op,arg){
  need(fixed.includes(op))
  try{return unwrap(await ops[op](arg))}catch{throw Error(op+'_unverified')}
 }
 const cmd=async op=>use(op,(await peer({op})).cmd)
 const member=x=>roster.find(m=>x.task===m.task&&x.version===m.version&&x.attempt===m.attempt&&x.gen===m.gen)
 function sanitize(x){
  need(Array.isArray(x.items)&&x.items.length<=16)
  const items=x.items.map(m=>{
   const a=member(m)
   need(a&&num(m.periodSeconds)&&m.periodSeconds>=60&&m.periodSeconds<=600)
   return {task:a.task,attempt:a.attempt,gen:a.gen,period:m.periodSeconds,kind:m.kind,seq:m.seq,due:m.due,confirmedAt:m.confirmedAt,
    progressAt:m.progressAt,checkedAt:m.checkedAt,via:m.provenance}
  })
  const c=x.clock
  if(c){
   need(Number.isSafeInteger(c.rev)&&Number.isSafeInteger(c.ack)&&c.rev>=c.ack)
   const due=items.flatMap(i=>num(i.due)?[i.due]:[])
   if(c.phase!=='requires_sync')need(c.due===(due.length?Math.min(...due):null))
   if(['acknowledged','cancelled'].includes(c.phase))need(c.ack===c.rev)
  }
  return {items,clock:c?{rev:c.rev,due:c.due,ack:c.ack,phase:c.phase}:null}
 }
 const status=async()=>sanitize(await cmd('status'))
 const sync=async()=>sanitize(await cmd('sync'))
 async function enroll({task,attempt,gen,actor,period,mode}){
  need(!roster.some(m=>m.task===task)&&roster.length<16&&Date.now()<context.closeBefore*1000)
  const {cmd:arg,member:m}=await peer({op:'grant',task,attempt,gen,actor,period,mode})
  need(m.task===task&&m.gen===gen&&m.attempt===attempt&&m.period===period)
  roster.push({...m,mode})
  let sent=true
  try{await use('grant',arg)}catch{sent=false}
  const result=(await status()).items.find(x=>x.task===task)
  need(result?.gen===gen)
  return {item:result,recovered:!sent}
 }
 async function delegate(task,seq){
  const g=roster.find(x=>x.task===task&&x.mode==='delegated')
  need(g)
  const r=(await status()).items.find(x=>x.task===task)
  need(r&&r.kind!=='result'&&r.seq+1===seq)
  // Return directly and only to the intended delegated actor. Never output this value or put it on disk.
  return (await peer({op:'delegate',task,seq})).capability
 }
 async function witness({task,seq,kind,fact,producerAt}){
  need(roster.some(x=>x.task===task&&x.mode==='witness'))
  const {cmd:arg,receipt}=await peer({op:'witness',task,seq,kind,fact,producerAt})
  const write=await use('report',arg).catch(()=>null)
  const read=await use('receipt',receipt)
  need(read.seq===seq&&num(read.confirmedAt)&&typeof read.digest==='string'&&/^[a-f0-9]{64}$/.test(read.digest))
  if(write)need(write.seq===seq&&write.confirmedAt===read.confirmedAt&&write.digest===read.digest)
  const actual=(await status()).items.find(x=>x.task===task)
  need(actual?.kind===kind&&actual.seq===seq&&actual.confirmedAt===read.confirmedAt)
  return {item:actual,recovered:!write}
 }
 async function consume(event){
  need(event.scope===b.scope&&event.epoch===b.epoch&&num(event.rev)&&/^[0-9a-f]{36}$/.test(event.nonce))
  const {scope,epoch,rev,nonce}=event
  const c=await use('claim',{scope,epoch,rev,nonce})
  if(c.execute===false&&c.duplicate===true)return {state:'already_claimed',rev}
  need(c.execute===true&&Array.isArray(c.batch)&&c.batch.length&&c.batch.length<=16)
  const slots=new Map()
  for(const item of c.batch){need(member(item)&&num(item.claimedAt)&&!slots.has(item.task));slots.set(item.task,item.claimedAt)}
  let proof
  if(context.shift===true&&c.verified?.length)proof={verified:c.verified}
  else{
   const {cmd:verify}=await peer({op:'verify',scope,epoch,rev,nonce,batch:c.batch})
   proof=await use('check',verify)
  }
  need(proof.verified?.length&&proof.verified.length<=slots.size)
  const checked=proof.verified.map(x=>{
   const claimed=slots.get(x.task)
   need(num(claimed)&&num(x.checkedAt)&&num(x.revision)&&x.checkedAt>=claimed&&x.checkedAt<claimed+90)
   slots.delete(x.task)
   return {task:x.task,claimed,checkedAt:x.checkedAt,revision:x.revision}
  })
  return {state:slots.size?'snapshot_partial':'snapshot_checked',rev,checked}
 }
 async function revoke(task){
  need(roster.some(m=>m.task===task))
  const receipt=sanitize(await use('revoke',(await peer({op:'revoke',task})).cmd))
  const reread=await status()
  need(!receipt.items.some(x=>x.task===task)&&!reread.items.some(x=>x.task===task))
  const c=reread.clock
  return {authorityRevoked:true,task,receipt,reread,planConfirmed:!!c&&c.ack===c.rev&&['acknowledged','cancelled'].includes(c.phase),
    clockCancelled:!!c&&c.phase==='cancelled'&&c.due===null&&c.ack===c.rev&&c.rev>0}
 }
 return {enroll,consume,status,sync,revoke,witness,delegate}
}
export {dailyPeer,dailySession}

