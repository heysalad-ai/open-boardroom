// Each line is a base64 WAV or an independently decodable fragmented MP4.
// The audio clock is authoritative. Never restart a spoken turn after a stall.
const codec='video/mp4; codecs="avc1.64001E"'
let streaming=false,clockAudio
function unlock(){
  if(!streaming)return
  clockAudio??=new AudioContext()
  clockAudio.resume().catch(()=>{})
}
function requestMotion(body,signal){
  return fetch('/motion',{method:'POST',headers:{'Content-Type':'application/json',
    Accept:streaming?'application/x-boardroom':'video/mp4'},body:JSON.stringify(body),signal})
}
function receive(response,requested){
  const parts=[]
  const stream={parts,track:[],requested}
  stream.done=(async()=>{
    let pending=''
    try{
      for await(const chunk of response.body.pipeThrough(new TextDecoderStream())){
        const lines=(pending+chunk).split('\n')
        pending=lines.pop()
        for(const line of lines){
          if(line.startsWith('@')){
            const points=JSON.parse(atob(line.slice(1)))
            if(!Array.isArray(points)||points.length>500)throw Error()
            stream.track.push(...points)
            continue
          }
          const bytes=Uint8Array.from(atob(line),c=>c.charCodeAt(0))
          if(!stream.wav)stream.wav=bytes
          else {stream.first??=performance.now();parts.push(bytes)}
          stream.notify?.()
        }
      }
      if(pending||!parts.length)throw Error()
    }catch{stream.failed=true}
    finally{stream.complete=true;stream.notify?.()}
  })()
  return stream
}
async function playStream(stream,i,text,signal){
  const media=new MediaSource(),url=URL.createObjectURL(media)
  const src=clockAudio.createBufferSource()
  let frame,started=false,closed=false,finish
  const finished=new Promise(resolve=>finish=resolve)
  signal.addEventListener('abort',finish,{once:true})
  const wait=promise=>Promise.race([promise,finished.then(()=>{throw Error()})])
  try{
    player.className='talking seat'+i
    player.muted=true
    const open=new Promise(resolve=>media.onsourceopen=resolve)
    player.src=url
    await wait(open)
    const buffer=media.addSourceBuffer(codec)
    buffer.mode='sequence'
    while(!stream.parts.length&&!stream.complete)await wait(new Promise(r=>stream.notify=r))
    if(!stream.parts.length)throw Error()
    const audio=clockAudio.decodeAudioData(stream.wav.slice().buffer)
    const feed=async()=>{
      let index=0
      while(!stream.complete||index<stream.parts.length){
        if(index===stream.parts.length){
          await wait(new Promise(r=>stream.notify=r))
          continue
        }
        await wait(new Promise((resolve,reject)=>{
          buffer.onupdateend=resolve
          buffer.onerror=reject
          buffer.appendBuffer(stream.parts[index++])
        }))
      }
      media.endOfStream()
      if(stream.failed)throw Error()
    }
    feed().catch(()=>{
      if(!closed&&!signal.aborted){
        stream.failed=true
        player.classList.remove('visible')
        if(!started)finish()
      }
    })
    src.buffer=await wait(audio)
    src.connect(clockAudio.destination)
    await wait(player.play())
    if(signal.aborted||clockAudio.state!=='running')throw Error()
    preparing=false
    render()
    const line=document.createElement('span')
    line.textContent=text
    caption.replaceChildren(line)
    caption.hidden=false
    player.classList.add('visible')
    src.onended=finish
    const start=clockAudio.currentTime
    src.start(start)
    started=true
    stage.begin(i,stream.track,src.buffer.duration,text)
    if(invitedAt){
      const ms=performance.now()-invitedAt+1000*(clockAudio.outputLatency||0)
      const {requested,first}=stream
      $('timing').title=requested>=invitedAt?
        'Model '+Math.round(requested-invitedAt)+' ms · Renderer '+Math.round(first-requested)+' ms · Playback '+Math.round(ms-first+invitedAt)+' ms':
        'Prepared during the previous turn'
      $('timing').textContent='Voice start · '+(ms/1000).toFixed(2)+' s'
    }
    function follow(){
      const target=Math.max(0,clockAudio.currentTime-start-(clockAudio.outputLatency||0))
      const delta=target-player.currentTime
      if(!player.seeking&&Math.abs(delta)>.12&&player.buffered.length&&target+.04<player.buffered.end(0)){
        player.currentTime=target
      }
      player.playbackRate=Math.abs(delta)<.04?1:delta>0?1.04:.96
      frame=requestAnimationFrame(follow)
    }
    follow()
    await finished
    if(stream.failed&&!signal.aborted)$('notice').textContent='Video stream interrupted.'
  }finally{
    closed=true
    finish()
    signal.removeEventListener('abort',finish)
    cancelAnimationFrame(frame)
    if(started)src.stop()
    src.disconnect()
    stage.end()
    player.pause()
    player.playbackRate=1
    player.muted=false
    player.classList.remove('visible')
    caption.hidden=true
    player.removeAttribute('src')
    player.load()
    URL.revokeObjectURL(url)
  }
}
