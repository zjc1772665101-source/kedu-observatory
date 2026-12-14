/** One coordinator-owned invocation. No file or command-line secrets. */
import {readFileSync} from 'node:fs'
import {publishPulse} from './pulse.mjs'
import {publishTopics,stableCode} from './batch.mjs'
import {scopedCurl} from './curl.mjs'
try{
 if(process.argv.length!==2)throw Error('STDIN_ONLY')
 const envelope=JSON.parse(readFileSync(0,'utf8')),keys=Object.keys(envelope).sort().join(',')
 if(keys!=='batch,site,target'&&keys!=='pulse,site,target')throw Error('INVALID_PROJECTION')
 const {site,target,pulse,batch}=envelope
 const options={fetcher:scopedCurl(target.origin)}
 const result=keys==='batch,site,target'?await publishTopics(batch,site,target,options):await publishPulse(pulse,site,target,options)
 console.log(JSON.stringify(result))
 if(result.failure)process.exitCode=2
}catch(e){
 console.error(stableCode(e));process.exitCode=1
}

