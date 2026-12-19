import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const home=mkdtempSync(join(tmpdir(),'boardroom-'))
const origin='http://127.0.0.1:19419'
const app=spawn(process.execPath,['server.mjs'],{env:{HOME:home,USERPROFILE:home,PORT:'19419',PATH:process.env.PATH}})
try{
  await once(app.stdout,'data')
  const post=(path,source=origin)=>fetch(origin+path,{method:'POST',headers:{origin:source},redirect:'manual'})
  assert.equal((await post('/auth/start','https://example.com')).status,403)
  const start=await post('/auth/start')
  assert.equal(start.status,303)
  const url=new URL(start.headers.get('location'))
  assert.equal(url.origin,'https://auth.openai.com')
  const q=url.searchParams
  assert.equal(q.get('redirect_uri'),origin+'/auth/callback')
  assert.equal(q.get('code_challenge_method'),'S256')
  assert.ok(q.get('scope').split(' ').includes('chatgpt.tokens.use.direct'))
  const cookie=start.headers.get('set-cookie').split(';')[0]
  const callback=state=>fetch(origin+'/auth/callback?error=access_denied&state='+state,{headers:{cookie}}).then(r=>r.text())
  assert.match(await callback('wrong'),/Invalid/)
  assert.match(await callback(q.get('state')),/not confirmed/)
  assert.match(await callback(q.get('state')),/Invalid/)
  assert.deepEqual((await (await fetch(origin+'/status',{headers:{cookie}})).json()).models,[])
  console.log('Loopback redirect, origin check, declined access, state and replay checks passed.')
}finally{app.kill();rmSync(home,{recursive:true,force:true})}

const {responses}=await import('./plan.mjs')
const original=globalThis.fetch
try{
  globalThis.fetch=async(url,init)=>{
    assert.equal(String(url),'https://api.openai.com/v1/responses')
    const body=JSON.parse(init.body)
    assert.equal(body.store,false)
    assert.equal(body.stream,true)
    const event={type:'response.completed',response:{output:[{type:'message',content:[{type:'output_text',text:'test response'}]}]}}
    return new Response('event: response.completed\ndata: '+JSON.stringify(event)+'\n\n',{headers:{'Content-Type':'text/event-stream'}})
  }
  const text=await responses('test-only','test',[{content:'test'},{role:'user',content:'test'}],AbortSignal.timeout(1000))
  assert.equal(text,'test response')
  console.log('Simulated Responses stream passed.')
}finally{globalThis.fetch=original}
