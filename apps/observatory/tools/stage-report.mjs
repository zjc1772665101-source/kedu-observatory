// Local, deterministic, one-way copy for independent private staging. Does not contact Sites.
import {mkdirSync,readFileSync,writeFileSync,readdirSync,lstatSync,copyFileSync,constants} from 'node:fs'
import {resolve,relative,isAbsolute,dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
const base=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const [id,dir]=process.argv.slice(2)
const primary=JSON.parse(readFileSync(join(base,'.openai/hosting.json'),'utf8'))
if(!dir||!/^appgprj_[0-9a-f]{32}$/.test(id)||id===primary.project_id||primary.capabilities)throw Error('Specify an independent verified private test project and a new directory')
const dest=resolve(dir),rel=relative(base,dest)
if(!rel.startsWith('..')||isAbsolute(rel))throw Error('Keep output outside source tree')
mkdirSync(dest,{mode:0o700})
mkdirSync(join(dest,'.openai'),{mode:0o700})
writeFileSync(join(dest,'.openai/hosting.json'),JSON.stringify({project_id:id,d1:'DB',capabilities:['mcp']})+'\n',{flag:'wx',mode:0o600})
for(const folder of ['src','vendor','drizzle','tools']){
 mkdirSync(join(dest,folder),{mode:0o700})
 for(const file of readdirSync(join(base,folder)).sort()){
  if(folder==='tools'&&file!=='build.mjs')continue
  if(!/^[a-zA-Z0-9_.-]+$/.test(file)||!lstatSync(join(base,folder,file)).isFile())throw Error('Unexpected source entry')
  copyFileSync(join(base,folder,file),join(dest,folder,file),constants.COPYFILE_EXCL)
 }
}
copyFileSync(join(base,'package.json'),join(dest,'package.json'),constants.COPYFILE_EXCL)
copyFileSync(join(base,'.gitignore'),join(dest,'.gitignore'),constants.COPYFILE_EXCL)
console.log('Private staging source prepared locally; no configuration, tokens or deployment.')
