import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'

let worker, queue=Promise.resolve()
function start(){
  const child=spawn(process.env.BOARDROOM_STREAM,[],{
    env:{PATH:process.env.PATH,HOME:process.env.HOME},stdio:['pipe','pipe','ignore']
  })
  child.stdin.on('error',()=>child.kill())
  child.on('error',()=>child.kill())
  child.on('close',()=>{if(worker===child)worker=null})
  child.lines=createInterface({input:child.stdout})[Symbol.asyncIterator]()
  return child
}
async function write(request,res,signal){
  if(signal.aborted)return
  const child=worker??=start()
  const stop=()=>{child.kill();worker=null}
  const timeout=setTimeout(stop,90000)
  signal.addEventListener('abort',stop)
  try{
    child.stdin.write(JSON.stringify(request)+'\n')
    let bytes=0
    while(true){
      const {value,done}=await child.lines.next()
      if(done||value==='!')throw Error()
      if(value==='.')break
      bytes+=value.length
      if(bytes>32000000||!/^@?[A-Za-z0-9+/]+=*$/.test(value))throw Error()
      if(!res.headersSent)res.writeHead(200,{'Content-Type':'application/x-boardroom'})
      res.write(value+'\n')
    }
    if(request.warm)res.writeHead(204).end()
    else if(bytes)res.end()
    else throw Error()
  }catch(err){
    stop()
    if(res.headersSent)res.destroy()
    else throw err
  }finally{
    clearTimeout(timeout)
    signal.removeEventListener('abort',stop)
  }
}
export function stream(request,res,signal){
  const job=queue.then(()=>write(request,res,signal))
  queue=job.catch(()=>{})
  return job
}
