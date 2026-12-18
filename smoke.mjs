import {spawn} from 'node:child_process'
import assert from 'node:assert/strict'
import {once} from 'node:events'
const url='http://127.0.0.1:19418'
const env={PORT:'19418',PATH:process.env.PATH}
const app=spawn(process.execPath,['server.mjs'],{env,stdio:['ignore','pipe','inherit']})
try {
 await once(app.stdout,'data')
 for(const file of ['/','/room.webp','/Figtree-VariableFont_wght.ttf','/style.css','/HeySalad-Logo-Black.svg','/status']){
  const response=await fetch(url+file);assert.equal(response.status,200)
  if(file==='/status')assert.equal((await response.json()).configured,false)
  if(file==='/')for(const [,path] of (await response.text()).matchAll(/(?:src|href)="([^"]+)"/g))assert.equal((await fetch(new URL(path,url))).status,200,path)
 }
 for(const file of ['/server.mjs','/.env','/.git/config','/README.md'])assert.equal((await fetch(url+file)).status,404)
 for(const origin of ['https://example.org',url]){
  const response=await fetch(url+'/turn',{method:'POST',headers:{origin,'content-type':'application/json'},body:'{}'})
  assert.equal(response.status,origin===url?503:403)
 }
 console.log('Local assets, no-key mode, file boundaries and foreign origin rejection passed')
} finally {app.kill()}
