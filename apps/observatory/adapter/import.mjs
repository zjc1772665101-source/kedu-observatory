import {readFileSync} from 'node:fs'
import {checkpoint} from './checkpoints.mjs'
try{
 const [day,total,observedAt,revision]=process.argv.slice(2)
 process.stdout.write(JSON.stringify(checkpoint(readFileSync(0,'utf8'),{day,total:Number(total),observedAt,revision:Number(revision)}),null,2)+'\n')
}catch(e){console.error('Counter import refused:',/^[A-Z_]+$/.test(e?.message)?e.message:'INVALID');process.exitCode=1}
