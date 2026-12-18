import http from 'node:http'
import {readFile} from 'node:fs/promises'
const {PORT='4187',AGENT_BASE_URL:base,AGENT_MODEL:model,AGENT_API_KEY:key}=process.env
const host='127.0.0.1:'+PORT
const types={html:'text/html',css:'text/css',js:'text/javascript',webp:'image/webp',svg:'image/svg+xml',ttf:'font/ttf',txt:'text/plain'}
http.createServer(async(req,res)=>{
  const send=(status,data)=>res.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify(data))
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'")
  if(req.headers.host!==host || (req.headers.origin && req.headers.origin!=='http://'+host))return send(403,{})
  if(req.method==='GET'){
    if(req.url==='/status')return send(200,{configured:!!(base&&model)})
    const file=req.url==='/'?'index.html':req.url.slice(1)
    if(/^[\w-]+\.(html|css|js|webp|svg|ttf|txt)$/.test(file)){
      try{
        const bytes=await readFile(new URL('./public/'+file,import.meta.url))
        return res.writeHead(200,{'Content-Type':types[file.split('.')[1]]}).end(bytes)
      }catch{}
    }
    return send(404,{})
  }
  if(req.method!=='POST'||req.url!=='/turn'||req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json')return send(403,{})
  if(!base||!model)return send(503,{error:'Configure the endpoint and model, then restart the server.'})
  const controller=new AbortController()
  res.on('close',()=>controller.abort())
  try{
    let body=''
    req.setEncoding('utf8')
    for await(const chunk of req){
      body+=chunk
      if(body.length>100000)return send(413,{error:'Context too long. Export and start a new room.'})
    }
    const {topic,hostName,seats,index,history}=JSON.parse(body)
    if(!Array.isArray(seats)||seats.length!==4||!Number.isInteger(index)||!seats[index]||
       !Array.isArray(history)||!history.length)return send(400,{error:'Choose a seat and send a message first.'})
    const {name,role}=seats[index]
    const roster=seats.map((s,i)=>`Seat ${i+1}: ${s.name} (${s.role})`).join('\n')
    const messages=[
      {role:'system',content:`Meeting: ${topic}. Host: ${hostName}.\n${roster}\nYou are seat ${index+1}, ${name}. Your role: ${role}. Respond in character only for yourself. Address the latest host request and build on earlier contributions. Add one specific idea in at most two sentences. No speaker prefix or roleplay narration.`},
      {role:'user',content:`Meeting record in order:\n${JSON.stringify(history.slice(-20))}\nIt is now your turn, ${name}. Give your contribution.`}
    ]
    const response=await fetch(base.replace(/\/+$/,'')+'/chat/completions',{
      method:'POST',redirect:'error',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(120000)]),
      headers:{'Content-Type':'application/json',...(key?{Authorization:'Bearer '+key}:{})},
      body:JSON.stringify({model,messages,stream:false})
    })
    if(!response.ok)return send(502,{error:'Endpoint returned HTTP '+response.status+'. Check server settings.'})
    const result=await response.json()
    const text=result.choices?.[0]?.message?.content
    if(typeof text!=='string'||!text.trim())throw Error()
    send(200,{text:text.trim()})
  }catch{send(502,{error:'No usable reply. Check the endpoint or try again.'})}
}).listen(Number(PORT),'127.0.0.1',()=>console.log('Open Boardroom http://'+host))
