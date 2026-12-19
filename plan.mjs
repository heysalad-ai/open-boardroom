import {randomUUID,randomBytes,createHash} from 'node:crypto'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'

const issuer='https://auth.openai.com',resource='https://api.openai.com/v1'
const random=()=>randomBytes(32).toString('base64url')
const clients=new Map()
const dir=join(homedir(),'.open-boardroom')
function registration(){
  mkdirSync(dir,{recursive:true,mode:0o700})
  const file=join(dir,'registration.json')
  try{return JSON.parse(readFileSync(file,'utf8'))}catch(e){
    if(e.code!=='ENOENT')throw e
    const data={host:'urn:uuid:'+randomUUID()}
    writeFileSync(file,JSON.stringify(data),{flag:'wx',mode:0o600})
    return data
  }
}
function remember(data){
  writeFileSync(join(dir,'registration.json'),JSON.stringify(data),{mode:0o600})
}
export function connection(req){
  const id=req.headers.cookie?.match(/(?:^|; )boardroomPlan=([\w-]+)/)?.[1]
  const c=clients.get(id)
  if(c&&c.until>Date.now())return c
  clients.delete(id)
}
export function begin(req,res){
  const data=registration()
  const id=random(),state=random(),nonce=random(),verifier=random()
  const redirect_uri='http://'+req.headers.host+'/auth/callback'
  const params=new URLSearchParams({response_type:'code',redirect_uri,
    client_id:data.client||'dynamic_agent_client',ext_agent_host_id:data.host,
    scope:'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct',
    resource,state,nonce,code_challenge_method:'S256',
    code_challenge:createHash('sha256').update(verifier).digest('base64url')})
  if(!data.client)params.set('agent_name_hint','Open Boardroom by HeySalad')
  for(const [k,c] of clients)if(c.until<Date.now()||c===connection(req))clients.delete(k)
  clients.set(id,{state,nonce,verifier,redirect_uri,data,until:Date.now()+600000})
  res.setHeader('Set-Cookie','boardroomPlan='+id+'; HttpOnly; SameSite=Lax; Path=/')
  res.writeHead(303,{Location:issuer+'/api/accounts/authorize?'+params}).end()
}
async function exchange(params){
  const r=await fetch(issuer+'/api/accounts/oauth/token',{method:'POST',redirect:'error',
    body:new URLSearchParams({...params,resource}),signal:AbortSignal.timeout(20000)})
  if(!r.ok)throw Error()
  const t=await r.json()
  if(!t.access_token||!t.scope?.split(' ').includes('chatgpt.tokens.use.direct')||!(t.expires_in>0))throw Error()
  return t
}
export async function finish(req,res){
  const c=connection(req),q=new URL(req.url,'http://'+req.headers.host).searchParams
  const reply=msg=>res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8'}).end(msg)
  if(!c?.state||c.state!==q.get('state'))return reply('Invalid or expired sign-in. Start again in Open Boardroom.')
  delete c.state
  try{
    const client=q.get('client_id')||c.data.client
    if(q.has('error')||!q.get('code')||!client||client==='dynamic_agent_client'||(c.data.client&&client!==c.data.client))throw Error()
    const t=await exchange({grant_type:'authorization_code',client_id:client,
      code:q.get('code'),code_verifier:c.verifier,redirect_uri:c.redirect_uri})
    const {createRemoteJWKSet,jwtVerify}=await import('jose')
    const keys=createRemoteJWKSet(new URL(issuer+'/.well-known/jwks.json'))
    const {payload}=await jwtVerify(t.id_token,keys,{issuer,audience:client,requiredClaims:['exp','sub','nonce']})
    if(payload.nonce!==c.nonce||!payload.sub||(c.data.subject&&payload.sub!==c.data.subject))throw Error()
    const r=await fetch(resource+'/models',{redirect:'error',headers:{Authorization:'Bearer '+t.access_token},signal:AbortSignal.timeout(20000)})
    if(!r.ok)throw Error()
    const models=(await r.json()).models.filter(m=>m.visibility==='list').map(m=>({slug:m.slug,name:m.display_name}))
    if(!models.length)throw Error()
    remember({host:c.data.host,client,subject:payload.sub})
    Object.assign(c,{models,client,access:t.access_token,expires:Date.now()+t.expires_in*1000,
      refresh:t.refresh_token,until:Date.now()+86400000})
    reply('Connected. Return to Open Boardroom to select a ChatGPT model. You can close this tab.')
  }catch{
    c.until=0
    reply('Plan access was not confirmed. Return to Open Boardroom and check eligibility and permission.')
  }
}
export function disconnect(req,res){
  const c=connection(req)
  if(c){c.until=0;delete c.access;delete c.refresh}
  res.setHeader('Set-Cookie','boardroomPlan=; Max-Age=0; HttpOnly; SameSite=Lax; Path=/')
}
async function renew(c){
  const t=await exchange({grant_type:'refresh_token',client_id:c.client,refresh_token:c.refresh})
  c.access=t.access_token
  c.refresh=t.refresh_token||c.refresh
  c.expires=Date.now()+t.expires_in*1000
}
export async function generate(c,model,messages,signal){
  if(!c?.models?.some(m=>m.slug===model))throw Error()
  if(c.expires<Date.now()+30000){
    if(!c.refresh)throw Error()
    c.pending??=renew(c).finally(()=>{delete c.pending})
    await c.pending
  }
  if(!c.access||!c.until)throw Error()
  return responses(c.access,model,messages,signal)
}
export async function responses(apiKey,model,messages,signal){
  const {default:OpenAI}=await import('openai')
  const api=new OpenAI({apiKey,baseURL:resource,organization:null,project:null,maxRetries:0,fetchOptions:{redirect:'error'}})
  const stream=await api.responses.create({model,store:false,stream:true,
    instructions:messages[0].content,input:[messages[1]]},{signal})
  for await(const event of stream){
    if(event.type==='response.completed'){
      const text=event.response.output.filter(o=>o.type==='message')
        .flatMap(o=>o.content).filter(p=>p.type==='output_text').map(p=>p.text).join('').trim()
      if(text)return text
    }
  }
  throw Error()
}
