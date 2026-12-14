// Offline setup. Never pass these values in URLs, source, logs, or client bundles.
import {createHash,randomBytes} from 'node:crypto'
const generate=()=>randomBytes(32).toString('hex')
const hash=s=>createHash('sha256').update(s).digest('hex')
export function provision({host,owner,stream,task,attempt,actor,epoch,mode='delegated',period=300,ttl=1800,count=8,now=Date.now()}){
 if(!Number.isInteger(count)||count<1||count>16||!Number.isSafeInteger(period)||period<60||period>600||!Number.isInteger(ttl)||ttl<=period||ttl>3600||!Number.isSafeInteger(epoch)||epoch<1)throw Error('invalid_grant')
 const issued=Math.floor(now/1000)
 const scope=randomBytes(16).toString('hex')
 const seal=x=>hash(['kedu-ticket/v1',scope,epoch,x].join('\n'))
 const tickets={start:generate(),stop:generate(),check:generate(),items:Array.from({length:count},generate)}
 const g={v:1,host,owner,scope,stream,task,attempt,actor,epoch,mode,
  issued,expiry:issued+ttl,period,start:seal(tickets.start),stop:seal(tickets.stop),check:seal(tickets.check),items:tickets.items.map(seal)}
 return {g,tickets}
}
