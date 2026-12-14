import test from 'node:test'
import {strict as assert} from 'node:assert'
import {examples} from '../src/examples.mjs'
import {snapshot} from '../src/contract.mjs'
import {signedBody} from '../adapter/sign.mjs'
import {local} from './helpers.mjs'
const data=()=>({...examples(),stream:'fixture'})
test('owner-private: unauthenticated, foreign owner, wrong origin/host, wrong method fail closed',async()=>{
 const {read,request,env,visitor}=await local(),user={'oai-authenticated-user-id':visitor}
 assert.equal((await request('/api/v1/snapshot')).status,401)
 assert.equal((await read({'oai-authenticated-user-id':'not-owner'})).status,403)
 assert.equal((await read({origin:'https://elsewhere.example.invalid'})).status,403)
 assert.equal((await read({}, {...env,SITE_HOST:'other.example.invalid'})).status,503)
 assert.equal((await request('/',{method:'POST',headers:user})).status,405)
 assert.equal((await request('/api/v1/snapshot?abc=111',{headers:user})).status,404)
 assert.equal((await read({}, {...env,OWNER_SHA256:''})).status,503)
 assert.equal((await read()).status,204)
})
test('guest cannot adopt a site by visiting identity setup',async()=>{
 const {request,env,visitor}=await local(),route='/api/v1/identity',opt={headers:{'oai-authenticated-user-id':visitor}}
 assert.equal((await request(route,opt)).status,404)
 assert.equal((await request(route,opt,{...env,ENABLE_IDENTITY_SETUP:'yes'})).status,404)
 const isolated={...env,OWNER_SHA256:'',ENABLE_IDENTITY_SETUP:'yes'}
 const r=await request(route,opt,isolated);assert.equal(r.status,200);assert.deepEqual(await r.json(),{visitorSha256:env.OWNER_SHA256})
 assert.equal((await request('/api/v1/snapshot',opt,isolated)).status,503)
 assert.equal(isolated.OWNER_SHA256,'')
})
test('only independently signed, time-bounded update channel can mutate',async()=>{
 const {request,read,env,post,visitor}=await local(),route='/api/v1/ingest'
 const signed=await signedBody(data(),env.INGEST_KEY)
 for(const headers of [{origin:'https://instrument.example.invalid'},{'sec-fetch-site':'same-origin'},{'oai-authenticated-user-id':visitor},{'x-note-signature':'a'.repeat(64)}]){
  assert.equal((await request(route,{method:'POST',...signed,headers:{...signed.headers,...headers}})).status,403)
 }
 assert.equal((await request(route,{method:'POST',...signed,body:signed.body+' '})).status,403)
 assert.equal((await post(data(),Math.floor(Date.now()/1000)-95)).status,403)
 assert.equal((await read()).status,204)
 await assert.rejects(()=>signedBody(examples(),env.INGEST_KEY),/NOT_A_LIVE_SOURCE/)
})
test('signed insert → read-back → replay refused → atomic CAS conflict → not modified',async()=>{
 const {post,read}=await local(),v=data()
 const first=await post(v);assert.equal(first.status,200)
 const q=await read();assert.equal(q.status,200)
 assert.match(q.headers.get('cache-control'),/no-store/);assert.equal(q.headers.get('access-control-allow-origin'),null)
 assert.deepEqual(await q.json(),snapshot(v))
 assert.equal((await post(v)).status,409)
 v.revision=2
 const two=await Promise.all([post(v),post(v)]);assert.deepEqual(two.map(r=>r.status).sort(),[200,409])
 v.revision=3;v.tasks[6].phase='running';assert.equal((await post(v)).status,409)
 assert.equal((await (await read()).json()).revision,2)
})

test('private Sites authentication works without Cloudflare request metadata',async()=>{
 const {request,env,visitor}=await local()
 const headers={'oai-authenticated-user-id':visitor}
 const setup={...env,OWNER_SHA256:'',ENABLE_IDENTITY_SETUP:'yes'}
 assert.equal((await request('/api/v1/identity',{},setup,false)).status,401)
 const admitted=await request('/api/v1/identity',{headers},setup,false)
 assert.equal(admitted.status,200)
 assert.deepEqual(await admitted.json(),{visitorSha256:env.OWNER_SHA256})
 assert.equal((await request('/api/v1/snapshot',{headers},env,false)).status,204)
 assert.equal((await request('/api/v1/snapshot',{headers:{'oai-authenticated-user-id':'other'}},env,false)).status,403)
 assert.equal((await request('/api/v1/ingest',{method:'POST',headers},env,false)).status,403)
 assert.equal((await request('/api/v1/snapshot',{headers},{...env,SITE_HOST:'other.invalid'},false)).status,503)
})
