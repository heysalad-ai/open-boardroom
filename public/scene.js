// One fixed camera. Each take starts from the common seating pose. Match the live
// speaker's lip centre and angle to the face in that take at presentation time.
function createStage(){
  const stage=document.createElement('canvas')
  stage.width=1536
  stage.height=1024
  stage.hidden=true
  stage.setAttribute('aria-hidden','true')
  caption.before(stage)
  const ctx=stage.getContext('2d')
  const patch=document.createElement('canvas')
  patch.width=128
  patch.height=96
  const lips=patch.getContext('2d')
  const mask=lips.createRadialGradient(64,48,20,64,48,43)
  mask.addColorStop(0,'black')
  mask.addColorStop(1,'transparent')
  const shots=positions.scenes.map((data,k)=>{
    if(!data.length)return null
    const v=document.createElement('video')
    v.muted=v.playsInline=true
    v.preload='auto'
    v.src='scene'+k+'.mp4'
    return v
  })
  let frame,shot,seat=-1,pose,second,prev=-1
  function choose(k,rate){
    shot?.pause()
    shot=shots[k]
    prev=-1
    if(!shot){hide();return}
    shot.currentTime=0
    shot.playbackRate=rate
    shot.onended=()=>{
      if(shot!==shots[k])return
      if(second!=null){
        const more=second
        second=null
        choose(more,rate)
      }else if(seat===-1)idle()
    }
    shot.play().catch(()=>{})
  }
  function idle(){
    shot?.pause()
    shot=null
    hide()
  }
  function hide(){
    stage.hidden=true
    $('cast').classList.remove('wide')
  }
  function draw(){
    frame=requestAnimationFrame(draw)
    if(seat>=0&&!pose){hide();return}
    if(!shot||shot.readyState<2||shot.seeking)return
    const k=shots.indexOf(shot)
    const tick=Math.floor(shot.currentTime*16)
    const talking=seat>=0&&player.readyState>=2
    const sample=talking?Math.floor(player.currentTime*25):-1
    const stamp=tick*10000+sample+1
    if(stamp===prev)return
    prev=stamp
    const path=positions.scenes[k][seat]
    const target=path?.[Math.min(tick,path.length-1)]
    if(talking&&(!target||!pose)){hide();return}
    ctx.drawImage(shot,0,0,1536,1024)
    if(talking){
      const [x,y,angle]=target
      const [u,v,tilt]=pose[sample]||pose[sample-1]||positions.demos[seat][0]
      lips.clearRect(0,0,128,96)
      lips.save()
      lips.translate(64,48)
      // The second seat crosses from right to left profile mid-turn.
      const direction=seat===1&&k===1&&x<195?-1:1
      lips.rotate(angle-direction*tilt)
      lips.scale(direction,1)
      lips.drawImage(player,-u,-v,384,384)
      lips.restore()
      lips.save()
      lips.globalCompositeOperation='destination-in'
      lips.translate(0,48)
      lips.scale(1,.67)
      lips.translate(0,-48)
      lips.fillStyle=mask
      lips.fillRect(0,-48,128,192)
      lips.restore()
      ctx.drawImage(patch,384*seat+x-64,70+y-48)
    }
    stage.hidden=false
    $('cast').classList.add('wide')
  }
  return {
    enable(on){
      cancelAnimationFrame(frame)
      if(!on){shot?.pause();hide();return}
      if(seat>=0&&pose)choose(seat,1)
      else if(!shot)idle()
      else shot.play().catch(()=>{})
      draw()
    },
    begin(i,track,duration,text){
      seat=i
      pose=track&&shots[i]?track:null
      if(!pose){hide();return}
      const length=duration
      second=length>7.4&&shots[4]?(/plan|notes?|test|cost|number|review|budget/i.test(text)&&shots[5]?5:4):null
      const frames=positions.scenes[i][i].length+(second==null?0:positions.scenes[second][i].length)
      const rate=Math.max(.72,Math.min(1.24,frames/(16*length)))
      if(moving)choose(i,rate)
    },
    end(){
      if(seat<0)return
      seat=-1
      second=null
      if(moving)idle()
      else shot=null
    }
  }
}
