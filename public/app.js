const demoLines=["A fridge full of food doesn't necessarily mean we're wasting it. We need to encourage better portion control and meal planning.", "Maybe we could use a smart fridge that tracks what we buy and automatically adjusts portion sizes based on our consumption. But it's expensive.", "We could encourage using smaller plates and portioning food into individual servings at home. That way, we eat what we've prepared and don't end up throwing leftovers.", "We could run a test tomorrow where we use smaller plates and pre-portion meals at home to see how much food we actually eat compared to what we start with."]
const $=id=>document.getElementById(id)
const speech=window.speechSynthesis
let room={topic:'First meeting',hostName:'You',kind:'manual',seats:[
  {name:'Ari',role:'Strategy lead, define the goal'},
  {name:'Mia',role:'Finance lead, evaluate costs'},
  {name:'Dev',role:'Customer advocate, test assumptions'},
  {name:'Liv',role:'Operations lead, propose next steps'}
]}
let turns=[],started=0,ended=false,voice=false,session,active=-1,reading=false,creating
const model=()=>room.kind!=='manual'
const elapsed=()=>started?Math.floor((Date.now()-started)/1000):0
function clock(t){
  return [Math.floor(t/60),t%60].map(v=>String(v).padStart(2,'0')).join(':')
}
setInterval(()=>{if(!ended)$('timer').textContent=clock(elapsed())},500)
const nameAt=i=>i<0?room.hostName:room.seats[i].name
const buttons=room.seats.map((_,i)=>{
  const button=document.createElement('button')
  button.onclick=()=>{
    if(model())run([i])
    else{$('speaker').value=i;$('message').focus()}
  }
  $('labels').append(button)
  const pair=document.createElement('div')
  pair.className='pair'
  pair.innerHTML=`<label>Seat ${i+1}<input id="name${i}" required maxlength="22" pattern=".*\\S.*"></label>
    <label>Role and instructions<input id="role${i}" required maxlength="300" pattern=".*\\S.*"></label>`
  $('fields').append(pair)
  return button
})
let moving=!matchMedia('(prefers-reduced-motion: reduce)').matches,canRender=false,screening=false,preparing=false
function camera(){
  const v=document.createElement('video')
  v.playsInline=true
  v.setAttribute('aria-hidden','true')
  $('cast').append(v)
  return v
}
const listeners=room.seats.map((_,i)=>{
  const v=camera()
  v.loop=true
  v.defaultMuted=v.muted=true
  v.src='listen'+i+'.mp4'
  return v
})
const player=camera()
player.className='talking'
const caption=document.createElement('div')
caption.id='caption'
caption.hidden=true
$('cast').append(caption)
const stage=createStage()
function motionSettings(){
  stage.enable(moving)
  $('movement').textContent=moving?'Motion on':'Motion off'
  $('cameraInfo').textContent=canRender?'Speech + motion sends agent turns to the configured video renderer.':'Play demo for lip sync. Live turns use browser speech.'
  for(const v of listeners){
    if(moving)v.play().catch(()=>{})
    else v.pause()
  }
  player.hidden=!moving
}
$('movement').onclick=()=>{moving=!moving;motionSettings()}
motionSettings()
let lastVideo,invitedAt,warming
async function videoFor(text,index,signal){
  if(lastVideo?.index===index&&lastVideo.text===text&&!lastVideo.blob.failed)return lastVideo.blob
  if(!moving||!canRender||index<0||!voice)return null
  try{
    const requested=performance.now()
    const r=await requestMotion({index,text},signal)
    if(r.ok&&r.headers.get('Content-Type')==='application/x-boardroom')return receive(r,requested)
    if(r.ok)return await r.blob()
  }catch{}
  return null
}
async function showClip(src,i,text,signal){
  if(signal.aborted)return
  player.className='talking seat'+i
  player.src=src
  const line=document.createElement('span')
  line.textContent=text
  caption.replaceChildren(line)
  try{
    await new Promise((resolve,reject)=>{
      player.onended=resolve
      player.onerror=reject
      player.onplaying=()=>{
        stage.begin(i,screening?positions.demos[i]:null,player.duration,text)
        player.classList.add('visible')
        caption.hidden=false
      }
      signal.addEventListener('abort',resolve,{once:true})
      player.play().catch(reject)
    })
  }finally{
    stage.end()
    player.pause()
    player.onended=player.onerror=player.onplaying=null
    player.classList.remove('visible')
    caption.hidden=true
    player.removeAttribute('src')
    player.load()
  }
}
async function deliver(text,i,signal,clip){
  if(clip){
    preparing=true
    render()
    const blob=await clip
    if(signal.aborted)return
    if(blob?.parts){
      try{
        await playStream(blob,i,text,signal)
        if(!signal.aborted&&!blob.failed)lastVideo={index:i,text,blob}
        return
      }catch{if(signal.aborted)return}
    }
    preparing=false
    render()
    if(blob instanceof Blob){
      lastVideo={index:i,text,blob}
      const url=URL.createObjectURL(blob)
      try{return await showClip(url,i,text,signal)}
      catch{}finally{URL.revokeObjectURL(url)}
    }
    $('notice').textContent='Video unavailable. Using browser speech.'
  }
  if(!signal.aborted)await speak(text,i,signal)
}
$('demo').onclick=async()=>{
  if(session)return
  const current=session=new AbortController()
  $('timing').textContent=''
  screening=true
  $('notice').textContent=''
  try{
    for(const [i,text] of demoLines.entries()){
      if(current.signal.aborted)break
      active=i
      render()
      await showClip('demo'+i+'.mp4',i,text,current.signal)
    }
  }catch{$('notice').textContent='Could not play the demo. Check media permissions.'}
  finally{if(session===current)interrupt()}
}

function render(){
  $("demo").disabled=!!session
  $("create").disabled=!!session
  $('title').textContent=room.topic
  $('mode').textContent=({manual:'Manual mode',model:$('opt').textContent,chatgpt:'Using ChatGPT plan',platform:'Platform API · billed separately'})[room.kind]+' · Four seats'
  $('state').textContent=screening?'Recorded demo · '+['Ari','Mia','Dev','Liv'][active]:preparing?'Rendering '+nameAt(active):ended?'Meeting ended':session?nameAt(active)+(reading?' speaking':' thinking'):started?'In session':'Ready'
  $('stop').disabled=!session
  $('voice').disabled=screening||!speech||ended
  $('voice').setAttribute('aria-pressed',String(voice))
  $('replay').disabled=!speech||!!session||!turns.length||ended
  $('voice').textContent=voice?'Speech on':'Speech off'
  $('compose').hidden=ended
  $('speaker').hidden=model()
  $('round').hidden=!model()
  $('round').disabled=!!session||!turns.length
  $('send').disabled=!!session
  $('edit').disabled=ended||!!session
  $('end').disabled=ended||screening
  $('save').disabled=!turns.length
  buttons.forEach((button,i)=>{
    const {name,role}=room.seats[i]
    button.textContent=screening?['Ari','Mia','Dev','Liv'][i]:name
    button.title=(model()?'Invite ':'Type as ')+name+' · '+role
    button.setAttribute('aria-label',button.title)
    button.disabled=ended||!!session||(model()&&!turns.length)
    button.classList.toggle('live',active===i)
  })
  if(!turns.length)$('log').textContent=ended?'No messages.':model()?'Send a question, then select a name at the table or run a round with all four agents.':'You type every turn. Choose a speaker below or tap a name at the table. Use Edit seats to change roles or meeting mode.'
}
function refreshRoom(){
  $('speaker').replaceChildren(...[-1,0,1,2,3].map(i=>new Option('Type as '+nameAt(i),i)))
  render()
}
function interrupt(){
  session?.abort()
  if(reading&&speech)speech.cancel()
  preparing=screening=false
  session=null
  reading=false
  active=-1
  render()
}
function speak(text,i,signal){
  return new Promise(resolve=>{
    const u=new SpeechSynthesisUtterance(text)
    // Voice order varies by device and can include sound effects.
    const preferred=['Samantha','Daniel','Karen','Rishi','Moira'][i+1]
    const english=speech.getVoices().filter(v=>/^en[-_]/i.test(v.lang))
    const chosen=english.find(v=>v.name.startsWith(preferred))||
      english.find(v=>v.default)||english.find(v=>/^(Samantha|Daniel|Karen|Microsoft |Google )/.test(v.name))
    if(chosen)u.voice=chosen
    u.lang=chosen?.lang||'en-US'
    let done=false
    const finish=(failed=false)=>{
      if(done)return
      done=true
      clearTimeout(timer)
      signal.removeEventListener('abort',abort)
      if(failed&&!signal.aborted){
        voice=false
        $('notice').textContent='Speech could not play. Check your sound output and try Replay.'
      }
      resolve()
    }
    const abort=()=>finish()
    const timer=setTimeout(()=>{finish(true);speech.cancel()},6000)
    signal.addEventListener('abort',abort,{once:true})
    u.onstart=()=>clearTimeout(timer)
    u.onend=()=>finish()
    u.onerror=()=>finish(true)
    try{
      if(speech.paused)speech.resume()
      speech.speak(u)
    }catch{finish(true)}
  })
}
async function playback(text,i){
  if(session||ended||!speech)return
  invitedAt=0
  unlock()
  const current=session=new AbortController()
  $('notice').textContent=''
  active=i
  reading=true
  render()
  try{await deliver(text,i,current.signal,canRender&&moving&&i>=0&&(voice||lastVideo?.text===text)?videoFor(text,i,current.signal):null)}
  finally{if(session===current)interrupt()}
}
$('replay').onclick=()=>{
  const last=turns.at(-1)
  if(last)playback(last.text,last.seat-1)
}
async function requestTurn(index,signal){
  const history=turns.slice(-20).map(({speaker,seat,text})=>({speaker,seat,text:text.slice(0,3000)}))
  try{
    const response=await fetch('/turn',{method:'POST',headers:{'Content-Type':'application/json'},
      signal,body:JSON.stringify({...room,index,history,spoken:voice})})
    return {response,data:await response.json()}
  }catch{return {response:{ok:false},data:{error:'Could not reach the local server.'}}}
}
async function run(order,typed){
  let pending,queuedClip
  if(session||ended)return
  const current=session=new AbortController()
  const signal=current.signal
  $('notice').textContent=''
  try{
    for(const [position,i] of order.entries()){
      if(signal.aborted)return
      if(voice&&moving&&streaming)unlock()
      invitedAt=typed?0:performance.now()
      $('timing').textContent=''
      active=i
      reading=false
      render()
      let text=typed
      if(!typed){
        const {response,data}=await (pending??requestTurn(i,signal))
        pending=null
        if(signal.aborted)return
        if(!response.ok){$('notice').textContent=nameAt(i)+' · '+data.error;return}
        text=data.text
      }
      if(!started){started=Date.now();$('log').replaceChildren()}
      const speaker=nameAt(i),stamp=clock(elapsed())
      const author=speaker+' · '+(i<0?'Host':typed?'Typed':'Model')
      turns.push({text,speaker,seat:i+1,author,stamp})
      const row=document.createElement('div'),label=document.createElement('b'),time=document.createElement('time')
      row.className='entry s'+i
      time.textContent=stamp
      label.append(author,time)
      row.append(label,text)
      $('log').append(row)
      $('log').scrollTop=$('log').scrollHeight
      if(voice){
        reading=true
        render()
        // At most one unseen turn. Interrupt aborts it and prevents transcript insertion.
        const next=order[position+1]
        const live=canRender&&moving&&i>=0
        const clip=queuedClip??(live?videoFor(text,i,signal):null)
        queuedClip=null
        if(!typed&&next!==undefined){
          pending=requestTurn(next,signal)
          if(live)queuedClip=pending.then(({response,data})=>response.ok&&!signal.aborted?videoFor(data.text,next,signal):null)
        }
        await deliver(text,i,signal,clip)
      }
    }
  }catch{
    if(!signal.aborted)$('notice').textContent='Could not complete the turn. Check the local server.'
  }finally{
    if(session===current)interrupt()
  }
}
$('compose').onsubmit=e=>{
  e.preventDefault()
  const text=$('message').value.trim()
  if(!ended&&!session&&text){
    $('message').value=''
    run([model()?-1:Number($('speaker').value)],text)
  }
}
$('message').onkeydown=e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('compose').requestSubmit()}
}
$('round').onclick=()=>run([0,1,2,3])
$('stop').onclick=interrupt
$('voice').onclick=()=>{
  voice=!voice
  if(voice&&moving&&streaming){
    unlock()
    if(!warming){
      const start=performance.now()
      $('timing').textContent='Waking renderer…'
      $('timing').title=''
      warming=requestMotion({warm:true}).then(r=>{
        if($('timing').textContent==='Waking renderer…'){
          $('timing').textContent=r.ok?'Ready in '+((performance.now()-start)/1000).toFixed(1)+' s':'Warm-up failed'
        }
      }).catch(()=>{}).finally(()=>{warming=null})
    }
  }
  if(!voice)$('timing').textContent=''
  if(!voice&&reading)interrupt()
  if(voice&&!session)playback('Speech is on.',-1)
  render()
}
$('end').onclick=()=>{ended=true;interrupt()}
$('save').onclick=()=>{
  const roster=room.seats.map(s=>s.name+' — '+s.role).join('\n')
  const text=[room.topic,roster,...turns.map(m=>'['+m.stamp+'] '+m.author+'\n'+m.text)].join('\n\n')
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([text],{type:'text/plain'}))
  link.download='boardroom-'+started+'.txt'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),5000)
}
$('kind').onchange=()=>{
  const kind=$('kind').value
  $('picker').hidden=kind!=='chatgpt'
  $('apply').disabled=$('kind').selectedOptions[0]?.disabled||kind==='chatgpt'&&!$('catalog').value
  $('help').textContent=kind!=='manual'?'Invitations share the topic, roster, roles and last 20 turns with the configured endpoint.':$('opt').disabled?'For model replies, set AGENT_BASE_URL and AGENT_MODEL on the server.':'You type for the host and all four seats.'
}
function openSettings(fresh){
  creating=fresh
  $('topic').value=fresh?'':room.topic
  $('person').value=room.hostName
  $('kind').value=room.kind
  if(room.planModel)$('catalog').value=room.planModel
  room.seats.forEach(({name,role},i)=>{
    $('name'+i).value=name
    $('role'+i).value=role
  })
  $('formTitle').textContent=fresh?'New room':'Edit seats'
  $('apply').textContent=fresh?'Create room':'Save changes'
  $('warning').textContent=fresh&&turns.length?'Creating a room clears this transcript. Export it first to keep a copy.':''
  $('kind').onchange()
  $('setup').showModal()
}
$('create').onclick=()=>openSettings(true)
$('edit').onclick=()=>openSettings(false)
$('cancel').onclick=()=>$('setup').close()
$('settings').onsubmit=e=>{
  e.preventDefault()
  const seats=buttons.map((_,i)=>({name:$('name'+i).value.trim(),role:$('role'+i).value.trim()}))
  const hostName=$('person').value.trim()
  if(new Set([hostName,...seats.map(s=>s.name)].map(n=>n.toLowerCase())).size!==5){
    $('warning').textContent='Give each participant a different name.'
    return
  }
  interrupt()
  $('timing').textContent=''
  if(creating){
    lastVideo=null
    turns=[]
    started=0
    ended=false
    $('timer').textContent='00:00'
    $('message').value=''
  }
  room={planModel:$('catalog').value,topic:$('topic').value.trim(),hostName,kind:$('kind').value,seats}
  $('notice').textContent=''
  $('setup').close()
  refreshRoom()
}
async function providers(initial=false){
  const data=await fetch('/status').then(r=>r.json())
  streaming=!!(data.stream&&window.MediaSource?.isTypeSupported(codec)&&window.AudioContext&&window.TextDecoderStream)
  canRender=streaming||!!data.motion
  motionSettings()
  const list=data.models||[]
  $('opt').disabled=!data.configured
  $('opt').textContent=data.endpoint||'Configured endpoint'
  $('api').disabled=!data.platform
  $('api').textContent=data.platform?'Platform API · '+data.platform+' · billed separately':'Platform API · not configured'
  $('plan').disabled=!list.length
  $('login').hidden=!!list.length||!data.installed
  $('logout').hidden=!list.length
  $('account').textContent=!data.installed?'Run npm ci and restart to enable OpenAI sign-in.':list.length?'ChatGPT connected. Select ChatGPT plan to use it.':'Eligible requests use your ChatGPT plan or credits.'
  const previous=$('catalog').value
  $('catalog').replaceChildren(...list.map(m=>new Option(m.name,m.slug)))
  if(list.some(m=>m.slug===previous))$('catalog').value=previous
  if(initial&&data.configured&&!started&&!$('setup').open)room.kind='model'
  if($('setup').open)$('kind').onchange()
  if(list.length&&!localStorage.getItem('welcomeShown')){
    localStorage.setItem('welcomeShown','1')
    $('welcome').showModal()
  }
  render()
  return list.length
}
$('logout').onclick=async()=>{
  await fetch('/auth/disconnect',{method:'POST'})
  if(room.kind==='chatgpt'){room.kind='manual';refreshRoom()}
  $('kind').value=room.kind
  await providers()
}
let poll
$('signin').onsubmit=()=>{
  clearInterval(poll)
  const deadline=Date.now()+600000
  $('account').textContent='Finish sign-in in the other tab, then select ChatGPT plan here.'
  poll=setInterval(async()=>{
    try{
      if(Date.now()>deadline||await providers())clearInterval(poll)
    }catch{clearInterval(poll)}
  },3000)
}
providers(true).catch(()=>{$('notice').textContent='Could not load provider settings.'})
refreshRoom()
