import {readFileSync as read,writeFileSync as write,existsSync,mkdirSync,copyFileSync,readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {stripTypeScriptTypes} from 'node:module'
import {Script} from 'node:vm'
const file=f=>read(f,'utf8').replaceAll('\r\n','\n')
const hash=(v,enc='hex')=>createHash('sha256').update(v).digest(enc)
const noExport=js=>js.replace(/^export (?=(class |const|async |function ))/gm,'').replace(/^export \{[^}]+\}\s*$/gm,'').replace(/^import .*? from .*$/gm,'')
const vendor=(src,expected,names,args='')=>{
 const input=file('vendor/'+src+'.ts')
 if(hash(input)!==expected)throw Error('Original source changed: '+src)
 return '(()=>{'+args+'\n'+noExport(stripTypeScriptTypes(input,{mode:'transform'}))+'\nreturn {'+names+'}})();\n'
}
const gl='const GL='+vendor('engine','039cdf773335016243c7db7e60faf7038e555878bd8b6f34295e9a280acbd680','getGlassEngine,surfaceColorOf,clamp,stepSpring,SPRINGS,rubberBand,lerp,mixRgb,smooth,DESIGN_HEIGHT,PULL,COHESION,BUD,GLOW,LIGHT,GOOEY,MORPH,MENU,rgbCss,cohesionSoftness')
const dom='const DOMPaint='+vendor('dom-snapshot','d3fe73c2918e1adb3c1534a4ee41dd87cdb115304508fa139957e359b3613629','drawDom,drawAround')
const gg='const GG='+vendor('glass-gather','18722cc2424e2d4c1cdb2a41b38b355a67a61d70ce9b85dcfad4759c47bf236e','gatherPage,leanPage,canGather','const {drawDom}=DOMPaint;const {clamp,getGlassEngine,surfaceColorOf}=GL;')
const wave='const WAVE='+vendor('glass-wave-model','0ec20c8d04d18912d7ed7081582a462dbfe6c06d04b9bbcfb900cd594637acce','defaultStyle,waveFront,newFront,rimLumps,singlePalette,makeParticles,particleAt,COVER_ZONE,LUMPS,oklab')
const waveRender='const PRISM='+vendor('glass-wave-renderer','630e15a89e3035214bda24337e9b6ec63de6df1d2281febf82209c1935c6b70c','WaveRenderer','const {COVER_ZONE,LUMPS,oklab}=WAVE;')
const license=['Liquid Glass 492a1cb237877e3b424ae0d67974dda73cddd10e\nhttps://github.com/bilalgursen/liquid-glass\nGlimmScope · Noman Ijaz (MIT)\nBezel bend · Glisse (MIT)',file('vendor/LICENSE'),file('vendor/glass-wave-model.ts').split('/* Distortion')[0],file('vendor/lucide-LICENSE')].join('\n\n')
const contract=noExport(file('src/contract.mjs')),net=noExport(file('src/net.mjs')),handler=noExport(file('src/handler.mjs'))
const symbols='phases,kinds,sources,resourceStates,terminal,maxBytes,ensure,eventKey,snapshot,advance,stateOf'
const contractModule='const {'+symbols+'}=(()=>{'+contract+'\nreturn {'+symbols+'}})();'
const clientFiles=['glass','imprint','views','overview','motion','bench','photos','interaction','deck','patrol']
if(existsSync('src/ambient.js'))clientFiles.unshift('ambient')
if(existsSync('src/collab-ui.js'))clientFiles.splice(clientFiles.indexOf('patrol'),0,'collab-ui')
if(existsSync('src/studio.js'))clientFiles.splice(clientFiles.indexOf('patrol'),0,'studio')
const body=['const ICONS='+file('vendor/icons.json')+';', 'const LICENSES='+JSON.stringify(license)+';',contractModule,net,noExport(file('src/examples.mjs')),gl,dom,gg,wave,waveRender,...clientFiles.map(f=>file('src/'+f+'.js'))].join('\n;\n')
const svgFavicon=`<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%23f4efe6'/%3E%3Cpath d='M6 21 9 11 M14 25 19 7 M23 21 26 11' stroke='%239b6e3c' stroke-width='3.2' stroke-linecap='round'/%3E%3C/svg%3E">`
const pwaHead=`<meta name="application-name" content="刻度">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="刻度">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials">
<link rel="icon" type="image/png" sizes="192x192" href="/app-icon-192.png">
<link rel="apple-touch-icon" sizes="192x192" href="/app-icon-192.png">`
const pwaAssets=existsSync('src/assets/app-icon-192.png')&&existsSync('src/assets/app-icon-512.png')?{
 manifest:JSON.stringify({
  id:'/',name:'刻度',short_name:'刻度',description:'刻度 · 任务观察与协作台',
  start_url:'/',scope:'/',display:'standalone',orientation:'portrait-primary',
  background_color:'#f4efe6',theme_color:'#f4efe6',
  icons:[
   {src:'/app-icon-192.png',sizes:'192x192',type:'image/png',purpose:'any'},
   {src:'/app-icon-192.png',sizes:'192x192',type:'image/png',purpose:'maskable'},
   {src:'/app-icon-512.png',sizes:'512x512',type:'image/png',purpose:'any'},
   {src:'/app-icon-512.png',sizes:'512x512',type:'image/png',purpose:'maskable'}
  ]
 }),
 icon192:read('src/assets/app-icon-192.png').toString('base64'),
 icon512:read('src/assets/app-icon-512.png').toString('base64')
}:null
function build(variant){
 const app=('(()=>{\n"use strict"; const VARIANT='+JSON.stringify(variant)+';\n'+body+'\n})();').replace(/<\/script/gi,'<\\/script')
 new Script(app,{filename:'dashboard-inline.js'})
 const onlinePwa=variant!=='offline'&&!!pwaAssets
 const html=file('src/page.html').replace('__HASH__',hash(app,'base64')).replace('__CONNECT__',variant==='offline'?"'none'":"'self'").replace('__IMG__',onlinePwa?"'self' data: blob:":"data: blob:").replace('__MANIFEST__',onlinePwa?"'self'":"'none'").replace('__PWA__',onlinePwa?pwaHead:svgFavicon).replace('__STYLE__',()=>file('src/folio.css')+'\n'+file('src/details.css')+'\n'+file('src/sheets.css')+'\n'+file('src/pearl.css')).replace('__APP__',()=>app)
 if(!html.includes('sha256-'+hash(html.split('<script>')[1].split('</script>')[0],'base64')))throw Error('Broken CSP')
 return html
}
mkdirSync('dist/server',{recursive:true});mkdirSync('qa',{recursive:true})
const portable=build('offline'),online=build('private'),qa=build('qa')
write('dist/index.html',portable)
write('qa/preview.html',qa)
const reportModule='const {reportMCP,reportSnapshot,dailyRead,dailyEdit,stopLedger,actorPacket}=(()=>{\n'+
 'const {assert,canonical,signLease,readAck}=(()=>{\n'+noExport(file('src/lease-auth.mjs'))+'\nreturn {assert,canonical,signLease,readAck}})();\n'+
 'const {EVENT,hashOK,subscriptionExchange,fixedPost}=(()=>{\n'+noExport(file('src/control.mjs'))+'\nreturn {EVENT,hashOK,subscriptionExchange,fixedPost}})();\n'+
 'const {registration,definition}=(()=>{\n'+noExport(file('src/site-registration.mjs'))+'\nreturn {registration,definition}})();\n'+
 noExport(file('src/actor-frame.mjs'))+'\n'+noExport(file('src/stop-ledger.mjs'))+'\n'+noExport(file('src/multi-room.mjs'))+'\n'+noExport(file('src/claim-auth.mjs'))+'\n'+noExport(file('src/reports.mjs'))+'\nreturn {reportMCP,reportSnapshot,dailyRead,dailyEdit,stopLedger,actorPacket}})();\n'
const server=file('src/private-transport.js')+contract+'\n'+net+'\n'+noExport(file('src/pulse.mjs'))+'\n'+noExport(file('src/collab.mjs'))+'\n' +noExport(file('src/patrol-server.mjs'))+'\n'+'const {coordinatorInbox,immediateInboxRecord,inboxOn}=(()=>{\n'+noExport(file('src/coordinator-inbox.mjs'))+'\nreturn {coordinatorInbox,immediateInboxRecord,inboxOn}})();\n'+'const {messageDefinition,messageEventsOn,messageSubscribe,notifyMessage,wakeEventId,wakeOutboxOn,wakeOutboundOn,enqueueOutboxStmt,deliverWakeRow,dispatchMessageWake,drainWakeOutbox,readWakeReceipts}=(()=>{\nconst assert=ensure;\n'+noExport(file('src/control.mjs'))+'\n'+noExport(file('src/inbox-events.mjs'))+'\nreturn {messageDefinition,messageEventsOn,messageSubscribe,notifyMessage,wakeEventId,wakeOutboxOn,wakeOutboundOn,enqueueOutboxStmt,deliverWakeRow,dispatchMessageWake,drainWakeOutbox,readWakeReceipts}})();\n'+'const {talkOn,talkWeb,talkMCP}=(()=>{\n'+noExport(file('src/coordinator-chat.mjs'))+'\nreturn {talkOn,talkWeb,talkMCP}})();\n'+reportModule+handler+'\nexport default makeWorker('+JSON.stringify(online)+',undefined,undefined,'+JSON.stringify(pwaAssets)+');\n'
write('dist/server/index.js',server)
if(existsSync('.openai/hosting.json')){
 const spec=JSON.parse(file('.openai/hosting.json'))
 if(!spec.project_id||spec.d1!=='DB'||spec.static)throw Error('A private Worker with DB binding is required. No static hosting.')
 mkdirSync('dist/.openai',{recursive:true});copyFileSync('.openai/hosting.json','dist/.openai/hosting.json')
 mkdirSync('dist/drizzle',{recursive:true})
 for(const sql of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())copyFileSync('drizzle/'+sql,'dist/drizzle/'+sql)
}
console.log('Offline',hash(portable),Buffer.byteLength(portable))
console.log('Worker',hash(server),Buffer.byteLength(server))
console.log('QA',hash(qa),Buffer.byteLength(qa))
