const $=id=>document.getElementById(id)
const speech=window.speechSynthesis
let room={topic:'First meeting',person:'You',agent:'Agent',kind:'manual',brief:''}
let historyLog=[],seat=false,started=0,ended=false,voice=false,request,utterance,creating
const model=()=>room.kind==='model'
const elapsed=()=>started?Math.floor((Date.now()-started)/1000):0
function clock(t){
  return [Math.floor(t/60),t%60].map(v=>String(v).padStart(2,'0')).join(':')
}
setInterval(()=>{if(!ended)$('timer').textContent=clock(elapsed())},500)
function render(){
  $('title').textContent=room.topic
  $('mode').textContent=model()?'Model mode':'Manual mode'
  $('left').textContent=$('human').textContent=room.person
  $('right').textContent=$('guest').textContent=room.agent
  $('human').classList.toggle('active',!seat)
  $('guest').classList.toggle('active',seat)
  $('state').textContent=ended?'Meeting ended':request?'Waiting for reply':utterance?'Speaking':started?'In session':'Ready'
  $('stop').disabled=!request&&!utterance
  $('voice').disabled=!speech||ended
  $('voice').textContent=voice?'Speech on':'Speech off'
  $('compose').hidden=ended
  $('switch').hidden=model()
  $('ask').hidden=!model()
  $('ask').disabled=!!request||!historyLog.length||historyLog.at(-1).bot
  $('send').disabled=!!request
  $('edit').disabled=ended||!!request
  $('end').disabled=ended
  $('save').disabled=!historyLog.length
  if(!historyLog.length)$('log').textContent=ended?'No messages.':model()?'Send your opening question, then invite a reply.':'Choose a seat and send the first message. You type both parts.'
}
function interrupt(){
  request?.abort()
  request=null
  if(utterance)speech.cancel()
  utterance=null
  render()
}
function add(text,bot){
  interrupt()
  if(!started){started=Date.now();$('log').replaceChildren()}
  const name=bot?room.agent:room.person
  const author=name+(bot?(model()?' · Model':' · Typed'):' · You')
  const stamp=clock(elapsed())
  historyLog.push({text,bot,author,stamp})
  const row=document.createElement('div'),label=document.createElement('b'),time=document.createElement('time')
  row.className=bot?'entry bot':'entry'
  time.textContent=stamp
  label.append(author,time)
  row.append(label,text)
  $('log').append(row)
  row.scrollIntoView({block:'nearest'})
  $('notice').textContent=''
  if(voice){
    const u=utterance=new SpeechSynthesisUtterance(text)
    u.onend=u.onerror=e=>{
      if(u!==utterance)return
      if(e.error)$('notice').textContent='Speech unavailable.'
      utterance=null
      render()
    }
    speech.speak(u)
  }
  render()
}
$('compose').onsubmit=e=>{
  e.preventDefault()
  if(!ended&&!request&&$('message').value.trim()){
    add($('message').value.trim(),seat)
    $('message').value=''
  }
}
$('message').onkeydown=e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('compose').requestSubmit()}
}
$('ask').onclick=async()=>{
  interrupt()
  const current=request=new AbortController()
  $('notice').textContent=''
  render()
  try{
    const response=await fetch('/turn',{method:'POST',headers:{'Content-Type':'application/json'},
      signal:current.signal,body:JSON.stringify({...room,history:historyLog.slice(-20).map(({text,bot})=>({text:text.slice(0,3000),bot}))})})
    const data=await response.json()
    if(current!==request)return
    request=null
    if(response.ok)add(data.text,true)
    else $('notice').textContent=data.error
  }catch{
    if(current===request){request=null;$('notice').textContent='Could not reach the local server.'}
  }
  render()
}
$('stop').onclick=interrupt
$('voice').onclick=()=>{
  voice=!voice
  if(!voice&&utterance)interrupt()
  render()
}
$('end').onclick=()=>{ended=true;interrupt()}
$('save').onclick=()=>{
  const text=[room.topic,...historyLog.map(m=>'['+m.stamp+'] '+m.author+'\n'+m.text)].join('\n\n')
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([text],{type:'text/plain'}))
  link.download='boardroom-'+started+'.txt'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),5000)
}
$('human').onclick=()=>{seat=false;render()}
$('guest').onclick=()=>{seat=true;render()}
$('kind').onchange=()=>{
  const auto=$('kind').value==='model'
  $('role').hidden=!auto
  $('help').textContent=auto?'Invite reply sends the topic, agent instructions and last 20 turns to the configured endpoint.':$('opt').disabled?'For model replies, set AGENT_BASE_URL and AGENT_MODEL on the server.':'No messages leave this page in manual mode.'
}
function openSettings(fresh){
  creating=fresh
  for(const key in room)$(key).value=fresh&&key==='topic'?'':room[key]
  $('formTitle').textContent=fresh?'New room':'Edit seats'
  $('apply').textContent=fresh?'Create room':'Save changes'
  $('warning').textContent=fresh&&historyLog.length?'Creating a room clears this transcript. Export it first to keep a copy.':''
  $('kind').onchange()
  $('setup').showModal()
}
$('create').onclick=()=>openSettings(true)
$('edit').onclick=()=>openSettings(false)
$('cancel').onclick=()=>$('setup').close()
$('settings').onsubmit=e=>{
  e.preventDefault()
  interrupt()
  if(creating){
    historyLog=[]
    started=0
    ended=false
    $('timer').textContent='00:00'
    $('message').value=''
  }
  for(const key in room)room[key]=$(key).value.trim()
  seat=false
  $('notice').textContent=''
  $('setup').close()
  render()
}
$('opt').disabled=true
fetch('/status').then(r=>r.json()).then(data=>{$('opt').disabled=!data.configured}).catch(()=>{})
render()
