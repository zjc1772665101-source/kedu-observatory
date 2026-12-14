/** Wire only to a fresh privateTarget chosen by the coordinator.
 * stdout = minimal validated receipts. No credentials or inputs in argv.
 * Use node adapter/relay.mjs with a single JSON envelope on protected stdin. */
import {execFileSync} from 'node:child_process'
import {ensure} from '../src/contract.mjs'

function quoted(s){
 ensure(typeof s==='string'&&!/[\x00-\x1f\x7f-\x9f]/.test(s),'CONTROL')
 return '"'+s.replaceAll('\\','\\\\').replaceAll('"','\\"')+'"'
}
export function scopedCurl(origin,run=execFileSync){
 ensure(new URL(origin).origin===origin&&origin.startsWith('https://'),'ORIGIN')
 return async function transmit(url,options){
  const {method,body,headers,redirect,credentials}=options
  ensure([origin+'/api/v1/checkpoint',origin+'/api/v1/receipt'].includes(url)&&method==='POST'&&
    redirect==='manual'&&credentials==='omit'&&body.startsWith('{')&&Buffer.byteLength(body)<=1024,'BOUNDARY')
  const names=['content-type','oai-sites-authorization','x-note-signature','x-observed-seconds']
  ensure(Object.keys(headers).sort().join()===names.join()&&headers['content-type']==='application/json'&&
   /^Bearer [A-Za-z0-9+._~\/=-]{24,}$/.test(headers['oai-sites-authorization'])&&
   /^[a-f0-9]{64}$/.test(headers['x-note-signature'])&&/^\d{10}$/.test(headers['x-observed-seconds']),'HEADERS')
  const input=['url = '+quoted(url),...names.map(k=>'header = '+quoted(k+': '+headers[k])),
    'data-binary = '+quoted(body),''].join('\n')
  // -q disables ~/.curlrc. No follow, cookies, trace, insecure TLS or shell.
  const args=['-q','--proto','=https','--proto-redir','=https','--max-redirs','0','--no-location','--globoff',
    '--silent','--connect-timeout','4','--max-time','10','--max-filesize','4096','--request','POST',
    '--write-out','\\n%{http_code}\\n%{content_type}','--config','-']
  let output
  try{output=run('/usr/bin/curl',args,{shell:false,timeout:11500,input,encoding:'utf8',maxBuffer:8192,stdio:['pipe','pipe','ignore']})}
  catch{throw new Error('TRANSPORT')}
  const reply=/^([\s\S]*)\n([1-5][0-9]{2})\n([^\r\n]*)$/.exec(output)
  ensure(reply,'UNEXPECTED_REPLY')
  const status=Number(reply[2])
  return new Response(status===200?reply[1]:null,{status,headers:{'content-type':reply[3]}})
 }
}
