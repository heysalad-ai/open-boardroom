import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtemp,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const dir=await mkdtemp(join(tmpdir(),'boardroom-'))
const program=join(dir,'renderer')
await writeFile(program,`#!/usr/bin/env node
const {createInterface}=require('node:readline')
createInterface({input:process.stdin}).on('line',line=>{
  const {warm,index,text}=JSON.parse(line)
  if(warm)return console.log('.')
  if(text==='fail')return console.log('!')
  console.log(Buffer.from('wav'+index).toString('base64'))
  console.log('bXA0')
  console.log('@W10=')
  if(text!=='hold')console.log('.')
})
`,{mode:0o700})
const url='http://127.0.0.1:19419'
const app=spawn(process.execPath,['server.mjs'],{env:{PATH:process.env.PATH,PORT:'19419',BOARDROOM_STREAM:program},stdio:['ignore','pipe','inherit']})
const call=(body,origin=url,signal)=>fetch(url+'/motion',{method:'POST',headers:{origin,accept:'application/x-boardroom','Content-Type':'application/json'},body:JSON.stringify(body),signal})
try{
  await once(app.stdout,'data')
  assert.equal((await call({warm:true},'https://example.org')).status,403)
  assert.equal((await call({warm:true})).status,204)
  assert.equal((await call({index:4,text:'bad'})).status,400)
  assert.equal((await call({index:1,text:'a'.repeat(551)})).status,400)
  assert.equal((await call({index:2,text:'fail'})).status,502)
  for(let index=0;index<4;index++){
    const response=await call({index,text:'ok'})
    assert.equal(response.headers.get('content-type'),'application/x-boardroom')
    assert.equal(await response.text(),Buffer.from('wav'+index).toString('base64')+'\nbXA0\n@W10=\n')
  }
  const controller=new AbortController()
  const first=await call({index:0,text:'hold'},url,controller.signal)
  const reader=first.body.getReader()
  assert.ok((await reader.read()).value.length)
  controller.abort()
  const after=await call({index:3,text:'next'},url,AbortSignal.timeout(3000))
  assert.equal(after.status,200)
  console.log('Streaming, seat validation, cancellation and recovery passed')
}finally{
  app.kill()
  await rm(dir,{recursive:true,force:true})
}
