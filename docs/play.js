const el=id=>document.getElementById(id)
const playLabel=el('play').textContent,stopLabel=el('play').dataset.stop
const pitches=[57,60,64,67,59,62,65,64],order=[0,2,1,3,4,6,7,5]
let audio,clock,index=0,active=-1,bpm=96,frames=[],lit,live=new Set()
function synth(n){
 const f=440*2**((n-69)/12),rate=44100
 return Float32Array.from({length:rate*.75},(_,i)=>{
  const t=i/rate,w=2*Math.PI*f*t
  return .34*Math.min(t*160,1,Math.max(0,(.75-t)*50))*Math.exp(-5*t)*
   (Math.sin(w+.4*Math.sin(2*w))+.27*Math.sin(w*2)+.49*Math.sin(w/2))
 })
}
frames=pitches.map(synth)
function paint(){
 const c=el('scope'),w=c.width=c.clientWidth*2,h=c.height=c.clientHeight*2,g=c.getContext('2d')
 frames.forEach((data,j)=>{
  const x=j*w/8
  g.fillStyle=j===active?'#492f23':'#242b29';g.fillRect(x,0,j===active?w/8:1,h)
  g.fillStyle=j===active?'#fff0cd':'#fb905e'
  for(let k=0;k<w/8;k+=3){
   let peak=0
   for(let i=Math.floor(k*8*data.length/w);i<Math.min(data.length,(k+3)*8*data.length/w);i++)peak=Math.max(peak,Math.abs(data[i]))
   g.fillRect(x+k,(.5-peak)*h,2,Math.max(2,peak*2*h))
  }
 })
}
function trigger(j){
 if(!audio)audio=new AudioContext()
 if(audio.state==='suspended')audio.resume()
 const source=audio.createBufferSource(),buf=audio.createBuffer(1,frames[j].length,44100)
 buf.copyToChannel(frames[j],0);source.buffer=buf;source.connect(audio.destination)
 live.add(source);source.onended=()=>live.delete(source);source.start()
 active=j;paint();el('voice').textContent='CHOP  0'+(j+1)
 for(const b of el('pads').children)b.classList.toggle('on',Number(b.textContent)===j+1)
 clearTimeout(lit);lit=setTimeout(()=>{el('pads').children[j].classList.remove('on')},170)
}
frames.forEach((_,j)=>{
 let pad=document.createElement('button');pad.textContent='0'+(j+1);pad.onclick=()=>trigger(j)
 el('pads').append(pad)
})
function step(){trigger(order[index++%8]);clock=setTimeout(step,30000/bpm)}
function stop(){
 clearTimeout(clock);clock=null;index=0;active=-1;paint()
 for(const s of live)s.stop()
 el('play').textContent=playLabel;el('voice').textContent='CHOP  01—08'
}
el('play').onclick=()=>{if(clock)return stop();el('play').textContent=stopLabel;step()}
el('bpm').oninput=e=>{bpm=+e.target.value;el('bpmText').textContent=bpm+' BPM'}
window.onkeydown=e=>{if(!e.repeat&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&/^[1-8]$/.test(e.key))trigger(+e.key-1)}
document.onvisibilitychange=()=>{if(document.hidden)stop()}
window.onresize=paint;paint()
