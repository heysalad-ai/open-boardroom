import {motion} from './motion.mjs'
import {begin,finish,disconnect,connection,generate,responses} from './plan.mjs'
const platform=process.env.OPENAI_PLATFORM_MODEL&&process.env.OPENAI_API_KEY
let installed=false
try{import.meta.resolve('openai');import.meta.resolve('jose');installed=true}catch{}
import http from 'node:http'
import {readFile} from 'node:fs/promises'
const {PORT='4187',AGENT_BASE_URL:base,AGENT_MODEL:model,AGENT_API_KEY:key}=process.env
const host='127.0.0.1:'+PORT
const types={mp4:'video/mp4',html:'text/html',css:'text/css',js:'text/javascript',webp:'image/webp',svg:'image/svg+xml',ttf:'font/ttf',txt:'text/plain'}
http.createServer(async(req,res)=>{
  const send=(status,data)=>res.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify(data))
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Security-Policy',"default-src 'self'; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'")
  if(req.headers.host!==host || (req.headers.origin && req.headers.origin!=='http://'+host))return send(403,{})
  res.setHeader('Referrer-Policy','no-referrer')
  if(req.method==='GET'&&req.url.startsWith('/auth/callback?'))return finish(req,res)
  if(req.method==='POST'&&req.headers.origin==='http://'+host){
    if(req.url==='/motion'&&req.headers['content-type']==='application/json')return motion(req,res,send)
    if(req.url==='/auth/start'&&installed){
      try{return begin(req,res)}catch{return send(500,{error:'Unable to start local sign-in.'})}
    }
    if(req.url==='/auth/disconnect'){disconnect(req,res);return send(200,{})}
  }
  if(req.method==='GET'){
    if(req.url==='/status')return send(200,{stream:!!process.env.BOARDROOM_STREAM,motion:!!process.env.BOARDROOM_RENDERER,configured:!!(base&&model),endpoint:base&&/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(base)?'Local model':'Configured endpoint',installed,platform:installed&&platform?process.env.OPENAI_PLATFORM_MODEL:null,models:connection(req)?.models||[]})
    const file=req.url==='/'?'index.html':req.url.slice(1)
    if(/^[\w-]+\.(mp4|html|css|js|webp|svg|ttf|txt)$/.test(file)){
      try{
        const bytes=await readFile(new URL('./public/'+file,import.meta.url))
        if(file.endsWith('.mp4')){
          res.setHeader('Accept-Ranges','bytes')
          const range=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
          if(range){
            const start=Number(range[1]),end=Math.min(bytes.length-1,Number(range[2]||bytes.length-1))
            if(start>end)return res.writeHead(416,{'Content-Range':'bytes */'+bytes.length}).end()
            return res.writeHead(206,{'Content-Type':'video/mp4','Content-Range':'bytes '+start+'-'+end+'/'+bytes.length,'Content-Length':end-start+1}).end(bytes.subarray(start,end+1))
          }
          res.setHeader('Content-Length',bytes.length)
        }
        return res.writeHead(200,{'Content-Type':types[file.split('.')[1]]}).end(bytes)
      }catch{}
    }
    return send(404,{})
  }
  if(req.method!=='POST'||req.url!=='/turn'||req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json')return send(403,{})
  if((!base||!model)&&!platform&&!connection(req)?.access)return send(503,{error:'Configure the endpoint and model, then restart the server.'})
  const controller=new AbortController()
  res.on('close',()=>controller.abort())
  try{
    let body=''
    req.setEncoding('utf8')
    for await(const chunk of req){
      body+=chunk
      if(body.length>100000)return send(413,{error:'Context too long. Export and start a new room.'})
    }
    const {topic,hostName,seats,index,history,kind='model',planModel,spoken}=JSON.parse(body)
    if(!Array.isArray(seats)||seats.length!==4||!Number.isInteger(index)||!seats[index]||
       !Array.isArray(history)||!history.length)return send(400,{error:'Choose a seat and send a message first.'})
    const {name,role}=seats[index]
    const roster=seats.map((s,i)=>`Seat ${i+1}: ${s.name} (${s.role})`).join('\n')
    const messages=[
      {role:'system',content:`Meeting: ${topic}. Host: ${hostName}.\n${roster}\nYou are seat ${index+1}, ${name}. Your role: ${role}. Respond in character only for yourself. Address the latest host request and build on earlier contributions. Sound like a colleague talking out loud. React to a specific point just made, or open with a proposal. Add a new detail, objection or question. Never invent earlier remarks. Use one short sentence. Avoid repeating previous openings, benefits and conclusions. If a colleague has proposed something, challenge one assumption or explain precisely how to test it. No speaker prefix or roleplay narration.`},
      {role:'user',content:`Meeting record in order:\n${JSON.stringify(history.slice(-20))}\nIt is now your turn, ${name}. Give your contribution.`}
    ]
    if(kind==='chatgpt'||kind==='platform'){
      if(!installed||kind==='platform'&&!platform)return send(503,{error:'Provider unavailable.'})
      const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(120000)])
      try{
        const text=kind==='chatgpt'?await generate(connection(req),planModel,messages,signal)
          :await responses(platform,process.env.OPENAI_PLATFORM_MODEL,messages,signal)
        return send(200,{text})
      }catch{return send(502,{error:'OpenAI request failed. Check your selected account, model and allowance.'})}
    }
    if(kind!=='model'||!base||!model)return send(503,{error:'Endpoint unavailable.'})
    // Keep the shared prefix stable for local engines with prompt caching.
    // Put the current speaker's instruction last so a small model can follow it.
    let stop
    if(spoken===true&&/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(base)){
      messages[0].content=`Live meeting: ${topic}. Host: ${hostName}.\n${roster}\nSpeak in first person. React to the last point with a concrete proposal or objection. Never invent facts, test results, or earlier remarks. Avoid repeating suggestions. No speaker labels or narration.`
      if(model.startsWith('mlx-community/'))stop=seats.filter((_,j)=>j!==index).map(s=>s.name+':')
      const record=history.slice(-20).map(m=>[m.speaker,m.text])
      messages[1].content=`Meeting record: ${JSON.stringify(record)}\nYou are ${name}, ${role}. Speak only your own line. One short sentence, 8 to 12 words.`
    }
    const response=await fetch(base.replace(/\/+$/,'')+'/chat/completions',{
      method:'POST',redirect:'error',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(120000)]),
      headers:{'Content-Type':'application/json',...(key?{Authorization:'Bearer '+key}:{})},
      body:JSON.stringify({model,messages,stop,stream:false})
    })
    if(!response.ok)return send(502,{error:'Endpoint returned HTTP '+response.status+'. Check server settings.'})
    const result=await response.json()
    const text=result.choices?.[0]?.message?.content
    if(typeof text!=='string'||!text.trim())throw Error()
    send(200,{text:text.trim()})
  }catch{send(502,{error:'No usable reply. Check the endpoint or try again.'})}
}).listen(Number(PORT),'127.0.0.1',()=>console.log('Open Boardroom http://'+host))
