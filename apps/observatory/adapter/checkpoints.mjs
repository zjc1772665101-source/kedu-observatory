/**
 * Strict, bounded parser for pre-authorized supervisor counters, not a general log forwarder.
 * No raw input is copied to the record, including suffixes after numeric fields.
 */
import {snapshot,ensure} from '../src/contract.mjs'
function completeStages(items,limit){
 if(items==null)return null
 ensure(Array.isArray(items)&&items.length<=limit&&items.every(i=>Number.isInteger(i)&&i>=0&&i<limit),'CHAPTER_RANGE')
 ensure(new Set(items).size===items.length,'CHAPTER_DUPLICATE')
 return items.slice().sort((a,b)=>a-b)
}
function stamp(proof,types,upper){
 ensure(proof&&types.includes(proof.source)&&typeof proof.at==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(proof.at)&&Number.isFinite(Date.parse(proof.at))&&new Date(proof.at).toISOString().replace('.000Z','Z')===proof.at.replace('.000Z','Z')&&Date.parse(proof.at)<=upper,'STAMP')
 return {source:proof.source,at:new Date(proof.at).toISOString()}
}
export function checkpoint(log,{day,total,observedAt,revision,verification=null,chapters=null,resource=null,acceptance=null,chapterTotal=11}){
 ensure(/^\d{4}-\d\d-\d\d$/.test(day)&&Number.isSafeInteger(total)&&total>=1&&Number.isSafeInteger(chapterTotal)&&chapterTotal>0&&chapterTotal<1000,'METADATA')
 let made=null,saved=null,n=0,when=day,previous='',lastProgress=null
 const events=[],known=new Set()
 for(const line of log.split(/\r?\n/)){
  const m=line.match(/^(?:(\d{4}-\d\d-\d\d)T)?(\d\d:\d\d:\d\d)Z (persisted|progress) (\d{1,7})(?: (\d{1,7}) (\d{1,7}))?(?:\s+.*)?$/)
  if(!m)continue
  const [,explicitDay,time,type,a,b,c]=m
  if(explicitDay)when=explicitDay
  else if(time<previous){
   if(previous.startsWith('23:')&&time.startsWith('00:'))when=new Date(Date.parse(when+'T00:00:00Z')+86400000).toISOString().slice(0,10)
   else throw Error('COUNTER_ORDER')
  }
  previous=time
  const at=when+'T'+time+'.000Z',key=[at,type,a,b,c].join('-')
  if(known.has(key))continue
  known.add(key)
  if(type==='persisted'){
   ensure(!b&&(saved==null||Number(a)>=saved),'PERSIST_ORDER')
   saved=Number(a)
  }else{
   ensure(b!==undefined&&c!==undefined&&Number(b)-Number(a)===Number(c)&&(made===null||Number(b)>=made),'PROGRESS_ORDER')
   made=Number(b)
   if(Number(c)>0)lastProgress=at
  }
  ensure((made===null||made<=total)&&(saved===null||saved<=total)&&(!events.length||events.at(-1).at<=at),'COUNTER_ORDER')
  const count=type==='persisted'?saved:made
  events.push({id:'cp-'+when.replaceAll('-','')+'T'+time.replaceAll(':','')+'-'+(type==='persisted'?'s':'p')+'-'+count,seq:++n,at,taskId:'reading',stepId:'make',actor:'批处理记录',kind:type==='persisted'?'persist':'progress',source:type==='persisted'?'storage':'monitor',text:type==='persisted'?'收到第 '+saved+' 段的保存回执。':'生成计数从 '+a+' 变为 '+b+'，新增 '+c+' 段。'})
 }
 ensure(events.length>0,'NO_COUNTERS')
 // A higher durable receipt than the last visible production record is not a production measurement.
 const knownMade=made!==null&&(saved===null||made>=saved)?made:null
 const proof=events.findLast(e=>e.kind==='persist'),upper=Date.parse(observedAt),actor={name:'批处理记录',role:'计数采集'}
 const generated=knownMade===total,stored=saved===total,complete=generated&&stored
 const measures=[],evidence=[],steps=[],resources=[],milestones=[]
 const sourceTime=events.at(-1).at
 if(proof)evidence.push({id:'last-save',source:'storage',at:proof.at,label:'最近一条保存回执',detail:proof.text})
 const makeProof=events.findLast(e=>e.kind==='progress')
 if(makeProof)evidence.push({id:'last-made',source:'monitor',at:makeProof.at,label:'最近一条生成记录',detail:makeProof.text})
 const checked=verification?.count??null,chapterIds=completeStages(chapters?.ids,chapterTotal)
 if(verification)ensure(Number.isInteger(checked)&&checked>=0&&checked<=total&&(saved===null||checked<=saved),'VERIFY_COUNT')
 const checkedProof=verification?stamp(verification,['storage','monitor','reviewer'],upper):null
 const chapterProof=chapters?stamp(chapters,['storage','monitor','reviewer'],upper):null
 ensure(!chapters||chapterIds,'CHAPTER_IDS')
 if(checkedProof){
  evidence.push({id:'verified',label:'已校验转存 · '+checked+' / '+total+' 段',detail:'依据独立校验计数，不从保存数换算。',...checkedProof})
  milestones.push({id:'verified',name:'校验转存',count:checked,total,unit:'段',...checkedProof});measures.push(checkedProof.at)
 }
 if(chapterProof){
  evidence.push({id:'chapters',label:'已导出 · '+chapterIds.length+' / '+chapterTotal+' 章',detail:chapterIds.length?'已核对章节：'+chapterIds.slice(0,28).join('、')+(chapterIds.length>28?' 等':''):'未收到已完成章节。',...chapterProof})
  milestones.push({id:'chapters',name:'章节导出',count:chapterIds.length,total:chapterTotal,unit:'章',indices:chapterIds,...chapterProof});measures.push(chapterProof.at)
 }
 if(resource){
  const src=stamp(resource,['service','owner','monitor'],upper)
  resources.push({id:'temporary',name:'临时计算资源',state:resource.state,mustRelease:true,...src,rate:resource.rate??null,used:resource.used??null,unit:'CU'})
  measures.push(src.at)
  if(resource.state==='released')evidence.push({id:'closed',label:'资源释放回执',detail:'当前计算实例已释放。实际账单需单独核对。',...src})
 }else resources.push({id:'temporary',name:'临时计算资源',state:'unknown',mustRelease:true,at:sourceTime,source:'monitor'})
 const ready=complete&&checked===total&&chapterIds?.length===chapterTotal
 let review=null
 if(acceptance){
  ensure(ready,'INCOMPLETE_OUTPUTS')
  const signoff=stamp(acceptance,['reviewer','owner'],upper)
  ensure(signoff.at>=checkedProof.at&&signoff.at>=chapterProof.at&&signoff.at>=proof.at&&signoff.at>=makeProof.at,'REVIEW_ORDER')
  review={by:acceptance.by,proofId:'review'}
  measures.push(signoff.at);evidence.push({id:'review',label:'独立验收回执',detail:'已核验全部分段、转存和章节。',...signoff})
 }
 const updatedAt=[sourceTime,...measures].sort().at(-1)
 const stage=(key,name,done,info,check,waitOn)=>{
  const phase=review?'accepted':done?'review':check?'running':'unknown'
  steps.push({id:key,name,phase,actor,updatedAt:check?.at||sourceTime,note:info,depends:waitOn?[waitOn]:[]})
 }
 stage('make','生成与保存',complete,knownMade===null?'未取得可确认的生成总数。':saved===null?'尚无保存回执。':'生成记录与保存回执分别计数。',{at:sourceTime})
 stage('audit','校验转存',checked===total,checked===null?'未接入转存校验。':checked+' / '+total+' 段已校验。',checkedProof,'make')
 stage('chapters','章节导出',chapterIds?.length===chapterTotal,chapterIds===null?'未接入章节导出回执。':chapterIds.length+' / '+chapterTotal+' 章已导出。',chapterProof,'audit')
 const phase=review?'accepted':ready?'review':knownMade===null?'unknown':complete?'review':'running'
 const next=review?(resources[0].state==='released'?'已完成交付核对和资源回收。':'需要单独核对资源是否已释放。'):ready?'等待独立验收，不自动释放资源。':complete?'核对转存校验和章节导出回执。':knownMade===null?'补齐独立生成记录，不能用已保存数量代替。':'继续核对生成与已保存段数。'
 const task={id:'reading',title:'分段朗读',group:'语音制作',phase,source:'monitor',actor,updatedAt,
  progress:{made:knownMade,previousMade:knownMade===null?made:null,saved,total,unit:'段',needsSave:true},staleAfter:360,progressAt:lastProgress,
  note:review?'独立验收已确认。':knownMade===null&&made!==null?'保存回执领先，最近生成记录为 '+made+' 段，当前生成数待核对。':'只汇总计数与回执，未核对音频内容。',next,steps,evidence,resources,milestones,acceptance:review}
 return snapshot({schema:1,stream:'counter-feed',revision,observedAt,tasks:[task],events})
}
