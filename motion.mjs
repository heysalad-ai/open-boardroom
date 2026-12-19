import {stream} from './stream.mjs'
import {execFile} from 'node:child_process'
let busy=0
export async function motion(req,res,send){
  const live=process.env.BOARDROOM_STREAM&&req.headers.accept==='application/x-boardroom'
  if(!live&&!process.env.BOARDROOM_RENDERER)return send(503,{})
  if(busy>=2)return send(429,{})
  const controller=new AbortController()
  res.on('close',()=>controller.abort())
  busy++
  try{
    let body=''
    req.setEncoding('utf8')
    for await(const chunk of req){
      body+=chunk
      if(body.length>8192)return send(413,{})
    }
    const {index,text,warm}=JSON.parse(body)
    if(live&&warm===true)return await stream({warm},res,controller.signal)
    if(!Number.isInteger(index)||index<0||index>3||typeof text!=='string'||!text.trim()||text.length>550)return send(400,{})
    if(live)return await stream({index,text},res,controller.signal)
    const clip=await new Promise((resolve,reject)=>{
      const child=execFile(process.env.BOARDROOM_RENDERER,[String(index)],{
        signal:controller.signal,timeout:90000,maxBuffer:24000000,encoding:'buffer',
        env:{PATH:process.env.PATH,HOME:process.env.HOME}
      },(err,stdout)=>err?reject(err):resolve(stdout))
      child.stdin.on('error',reject)
      child.stdin.end(text)
    })
    if(clip.toString('ascii',4,8)!=='ftyp')throw Error()
    res.writeHead(200,{'Content-Type':'video/mp4'}).end(clip)
  }catch{if(!res.destroyed)send(502,{})}
  finally{busy--}
}
