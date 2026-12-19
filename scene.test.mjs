import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import vm from 'node:vm'
const source=await readFile('public/positions.js','utf8')
const {scenes,demos}=vm.runInNewContext(source+';positions',{}, {timeout:500})
const check=(points,seat)=>{
  for(const [x,y,angle] of points){
    assert.ok(x>0&&x<384&&y>0&&y<384,'outside seat '+seat)
    assert.ok(Number.isFinite(angle)&&Math.abs(angle)<1.2,'check mouth angle '+seat)
  }
}
assert.equal(demos.length,4)
assert.equal(scenes.length,6)
for(const [seat,track] of demos.entries()){
  assert.ok(track.length>100)
  check(track,seat)
}
for(const [i,tracks] of scenes.entries()){
  const file=await readFile('public/scene'+i+'.mp4')
  assert.equal(file.toString('ascii',4,8),'ftyp')
  for(const seat of i<4?[i]:[0,1,2,3]){
    assert.equal(tracks[seat].length,i===4?81:65)
    check(tracks[seat],seat)
  }
}
console.log('Verified gesture tracks for four speakers and two group takes')
