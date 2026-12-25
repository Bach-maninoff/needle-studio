'use strict';
const {tr,count}=NeedleI18n
// Remember the source of live status labels so switching languages never
// needs to reload the recording, reset the transport or change the undo stack.
const liveLabels=new Map()
function label(id,key,suffix=''){
 liveLabels.set(id,[key,suffix])
 const el=$(id)
 el.textContent=tr(key)+suffix
 if(id==='notice')el.hidden=!key
}
const $=s=>document.getElementById(s), clip=(x,a,b)=>Math.max(a,Math.min(b,x)), palette={mix:'#ff9760',guitar:'#a699ff',bass:'#6ed9c5',organ:'#8bb9ff',piano:'#8bb9ff',mallet:'#eed284',vocals:'#e7b5ff',other:'#ebc879',drums:'#f28e9a'};
let P,rows=[],a=0,b=0,D=1,left=0,span=1,head=0,rate=1,st=0,loop=true,focus='guitar',aud=['mix'],pads=[],selPad=-1,showAll=false,toneOnly=false;
let ac,playing=false,token=0,bank=new Map(),live=[],t0,origin,lim0,lim1,repeat,velocity,preview=false,docId=0,waiter,toastTimer,runTask=false;
const colour=k=>palette[k]||'#ddc68c',row=k=>rows.find(r=>r.id===k),fmt=s=>{let i=Math.max(0,Math.round(s*1000));return String(Math.floor(i/60000)).padStart(2,'0')+':'+String(Math.floor(i/1000)%60).padStart(2,'0')+'.'+String(i%1000).padStart(3,'0')}, sec=v=>v.trim().split(':').reduce((x,y)=>x*60+Number(y),0), pitch=n=>['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][n%12]+(Math.floor(n/12)-1);
const txt=(k,v)=>$(k).textContent=v,show=(k,msg)=>{txt(k,msg);$(k).hidden=!msg};
function toast(msg){show('toast',msg);clearTimeout(toastTimer);toastTimer=setTimeout(()=>show('toast',''),3300)}
function warn(e){console.error(e);toast(e.message||tr('请重试'))}
async function get(path,opt){let r=await fetch(path,opt);if(!r.ok)throw Error(tr('本地服务无法连接，请重新启动采样台'));let data=await r.json();if(data.error)throw Error(tr(data.error));return data}
const post=(key,body,raw=false)=>get(key,{method:'POST',headers:{'X-Needle':'1'},body:raw?body:JSON.stringify(body)});
function dataPath(k,ext){return 'data?id='+P.id+'&k='+k+'&ext='+ext}
function initAudio(){if(!ac)ac=new AudioContext({sampleRate:rows[0]?.sampleRate||44100});if(ac.state==='suspended')ac.resume();return ac}
async function audioBuffer(k){
 if(!bank.has(k)){let data=fetch(dataPath(k,'wav')).then(r=>r.arrayBuffer()).then(x=>ac.decodeAudioData(x));bank.set(k,data);data.catch(()=>bank.delete(k))}
 return bank.get(k)
}
function now(){
 if(!playing)return head;
 let t=origin+Math.max(0,ac.currentTime-t0)*velocity;
 return repeat&&t>=lim1?lim0+(t-lim0)%(lim1-lim0):Math.min(t,lim1)
}
function playIcon(){ $('play').innerHTML='<svg viewBox="0 0 20 20"><path d="'+(playing?'M5 3h4v14H5zM12 3h4v14h-4z':'M5 3l12 7-12 7z')+'"/></svg>'}
function stop(keep=true){
 if(playing&&keep)head=now();
 token++; for(let source of live){try{source.stop()}catch{}}live=[];playing=false;preview=false;playIcon();cursor()
}
async function play(from=head,end=b,ids=aud,cycle=loop,short=false){
 if(!rows.length||!ids.length){toast(tr('请先选择声部'));return}
 stopBeat();stop(false);let seq=token;initAudio();if(!short&&(from<a||from>=b-.002))from=a;
 if(end<=from)return
 head=from;cursor();let slow=setTimeout(()=>{if(seq===token)label('status','正在解码…')},200)
 try{
 let trim=0,arrays;
 if(D>60 && end-(short?from:a)<90){
  trim=short?from:a;
  let res=await binary('export',{id:P.id,a:trim,b:end,ids,rate:1,fade:false})
  arrays=[await ac.decodeAudioData(await res.arrayBuffer())]
 }else arrays=await Promise.all(ids.map(audioBuffer));if(seq!==token)return;
 t0=ac.currentTime+.045;origin=from;lim0=short?from:a;lim1=end;repeat=cycle;velocity=rate;preview=short;
 for(let buf of arrays){
 let s=ac.createBufferSource();s.buffer=buf;s.connect(ac.destination);s.playbackRate.value=velocity;s.loop=cycle;s.loopStart=lim0-trim;s.loopEnd=end-trim;
 if(cycle)s.start(t0,from-trim);else s.start(t0,from-trim,end-from);live.push(s)
 }
 playing=true;playIcon();animate(seq)
 }catch(e){warn(e)}finally{clearTimeout(slow);if(!runTask)label('status','本机运行')}
}
function cursor(){
 let x=now();txt('position',fmt(x));for(let id of ['cursor','cursor2']){$(id).style.left=(x-left)/span*100+'%';$(id).hidden=x<left||x>left+span}
}
function animate(seq){if(seq!==token||!playing)return;cursor();if(!repeat&&now()>=lim1-.0001){stop(false);head=a;cursor();return}requestAnimationFrame(()=>animate(seq))}
function togglePlay(){if(playing)stop();else play()}
function tone(n,d=.38){
 stop();initAudio();let s=ac.createOscillator(),g=ac.createGain(),t=ac.currentTime;
 s.frequency.value=440*2**((n-69)/12);s.type='triangle';s.connect(g);g.connect(ac.destination);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.16,t+.008);g.gain.exponentialRampToValueAtTime(.0001,t+d);s.start(t);s.stop(t+d+.02);live.push(s)
}
function onAud(k,act='solo'){
 let old=playing;stop();let tracks=rows.slice(1).map(x=>x.id);
 if(k==='mix'){aud=['mix'];focus=k}
 else if(act==='mute'){
  let z=aud.includes('mix')?tracks:[...aud];
  aud=z.includes(k)?z.filter(i=>i!==k):[...z,k];if(!aud.length){aud=[k];toast(tr('至少保留一个声部，按空格暂停'))}focus=aud[0]
 }else{
  aud=aud.length===1&&aud[0]===k?['mix']:[k];focus=aud[0]
 }
 showAll=false;selPad=-1;draw();if(old)play()
}
function setRate(n){let old=playing;stop();st=clip(n,-12,12);rate=Math.round(2**(st/12)*100)/100;txt('pitch',(st>0?'+':'')+st+' st');txt('rate',rate.toFixed(2)+'×');if(old)play()}
function setView(x,w){
 span=clip(w,Math.min(.10,D),D);left=clip(x,0,D-span);
 $('zoom').value=1000*Math.log(D/span)/Math.log(Math.max(D/.10,1.00001));draw()
}
function zoomBy(f,r=.5){let w=clip(span*f,.1,D);setView(left+r*(span-w),w)}
function choose(x,y){a=clip(Math.min(x,y),0,D-.006);b=clip(Math.max(x,y),a+.006,D);head=a;selPad=-1;sync()}
function sync(){
 $('a').value=fmt(a);$('b').value=fmt(b);txt('dur',(b-a).toFixed(3)+' s');cursor()
}
function button(id,cb){$(id).onclick=cb}
button('back',()=>{stop();head=a;if(head<left||head>left+span)setView(head,span);cursor()})
button('play',togglePlay)
button('loop',()=>{loop=!loop;$('loop').classList.toggle('on',loop);if(playing){stop();play()}})
button('down',()=>setRate(st-1));button('up',()=>setRate(st+1));button('rate',()=>setRate(0))
button('out',()=>zoomBy(1.8));button('in',()=>zoomBy(.55))
button('fit',()=>setView(a,b-a));button('trim',()=>setView(a,b-a));button('all',()=>{stop();choose(0,D);setView(0,D)})
$('zoom').oninput=e=>zoomBy(D/Math.max(1,D/.1)**(e.target.value/1000)/span)
for(let k of ['a','b']){
 $(k).onchange=()=>{stop();let x=sec($('a').value),y=sec($('b').value);if(x>=0&&y>x&&y<=D+.001){choose(x,y);if(a<left||b>left+span)setView(a,Math.max(span,b-a))}else{toast(tr('请核对起止时间'));sync()}draw()}
 $(k).onkeydown=e=>{if(e.key==='Enter')e.target.blur()}
}
let heights=[],boxes=[],low=40,high=78,step=1;
const ratio=(e,el=e.currentTarget)=>clip((e.clientX-el.getBoundingClientRect().left)/el.clientWidth,0,1)
function ctx(id,h){
 let c=$(id);if(h)c.style.height=h+'px';
 let w=c.clientWidth,H=c.clientHeight,r=Math.min(2,window.devicePixelRatio||1)
 if(c.width!==Math.round(w*r)||c.height!==Math.round(H*r)){c.width=Math.round(w*r);c.height=Math.round(H*r)}
 let g=c.getContext('2d');g.setTransform(r,0,0,r,0,0);g.clearRect(0,0,w,H);g.font='10px Menlo,monospace';g.textBaseline='middle';
 return [g,w,H]
}
function rect(g,x,y,w,h,c){g.fillStyle=c;g.fillRect(x,y,w,h)}
function section(g,w,h){
 let x=(a-left)*w/span,x2=(b-left)*w/span;
 rect(g,0,0,clip(x,0,w),h,'#10111574');rect(g,clip(x2,0,w),0,w,h,'#10111574')
 rect(g,x,0,x2-x,h,'#ff8b4a10');
 for(let v of [x,x2])if(v>=0&&v<=w)rect(g,clip(v,-3,w-1),0,1.3,h,'#ff9a63')
 return [x,x2]
}
function peaks(g,r,w,y,h,from,width,col,scale=1){
 const useDetail=from===r.from&&width===r.width&&r.detail,z=useDetail||r.pk,c=y+h/2,amp=(h*.44)*scale/Math.max(1600,r.peak);
 let x0=from/D*z.length/2,s=width/D*z.length/2/w;
 if(useDetail){x0=0;s=z.length/2/w}
 g.fillStyle=col;
 for(let i=0;i<w;i++){
  let lo=0,hi=0,n=Math.min(z.length/2,Math.ceil(x0+(i+1)*s));
  for(let j=Math.floor(x0+i*s);j<n;j++){lo=Math.min(lo,z[j*2]);hi=Math.max(hi,z[j*2+1])}
  g.fillRect(i,c-hi*amp,1,Math.max(.55,(hi-lo)*amp))
 }
}
function strip(){
 let box=$('strip');box.replaceChildren();let ruler=document.createElement('div');ruler.className='rulerlabel';ruler.style.height='24px';ruler.textContent=tr('TIME  /  秒');box.append(ruler)
 rows.forEach((r,i)=>{
 let k=r.id,el=document.createElement('div');
 el.className='track'+(focus===k?' current':'')+(!aud.includes('mix')&&!aud.includes(k)?' dim':'');el.style.height=heights[i]+'px';el.style.setProperty('--t',colour(k));
 el.innerHTML='<i></i><button class="namebtn"></button>'+(i?'<button title="'+tr('独听')+'" class="'+(aud.length===1&&aud[0]===k?'sel':'')+'">S</button><button title="'+tr('静音 / 恢复')+'" class="'+(!aud.includes(k)&&!aud.includes('mix')?'mutedbtn':'')+'">M</button>':'<button title="'+tr('回到总混音')+'" class="'+(aud[0]==='mix'?'sel':'')+'">↺</button>')
 el.querySelector('button').textContent=r.label;el.onclick=e=>onAud(k,i&&e.target===el.lastChild?'mute':'solo');box.append(el)
 })
}
let detailTimer,detailStamp=0
function scheduleDetail(){
 clearTimeout(detailTimer)
 let seq=++detailStamp
 if(span>16||!rows.length||rows.every(r=>r.from===left&&r.width===span))return
 let start=left,width=span,id=P.id
 detailTimer=setTimeout(async()=>{
  try{
   let res=await binary('detail',{id,a:start,b:start+width}),d=new Int16Array(await res.arrayBuffer())
   if(seq!==detailStamp||id!==P.id||start!==left||width!==span)return
   let n=d.length/rows.length
   rows.forEach((r,i)=>Object.assign(r,{from:start,width,detail:d.subarray(i*n,(i+1)*n)}))
   drawWave()
  }catch(e){console.debug(e)}
 },75)
}
function drawWave(){
 scheduleDetail()
 let h=heights.reduce((a,b)=>a+b,24),[g,w]=ctx('wave',h),[nv,nw,nh]=ctx('nav')
 peaks(nv,rows[0],nw,0,nh,0,D,'#85868c')
 let vx=left/D*nw,vw=span/D*nw;
 rect(nv,vx,0,vw,nh,'#fff1');rect(nv,nw*a/D,0,nw*(b-a)/D,nh,'#ff915444');nv.strokeStyle='#bebdc1';nv.strokeRect(vx+.5,.5,Math.max(2,vw-1),nh-1)
 rect(g,0,0,w,h,'#17191c')
 let want=span/(w/90),factor=10**Math.floor(Math.log10(want)),interval=([1,2,2.5,5,10].find(k=>k*factor>=want)||10)*factor;
 for(let i=Math.ceil(left/interval-1e-7);i*interval<=left+span;i++){
  let x=Math.round((i*interval-left)/span*w);rect(g,x,0,1,h,'#333438');g.fillStyle='#aaabb1';g.fillText(fmt(i*interval).slice(0,interval>=1?5:interval>=.1?7:9),x+5,12)
 }
 let y=24
 rows.forEach((r,i)=>{
 let H=heights[i],k=r.id
 if(i===0||k===focus)rect(g,0,y,w,H,colour(k)+'0d')
 rect(g,0,y,w,1,'#34363b');rect(g,0,y+H/2,w,.5,'#48474a')
 g.globalAlpha=(aud.includes('mix')||aud.includes(k))?1:.4
 peaks(g,r,w,y,H,left,span,colour(k));g.globalAlpha=1;y+=H
 })
 let [x,z]=section(g,w,h)
 for(let [u,dx] of [[x,1],[z,-1]]){rect(g,u,0,10*dx,17,'#ff975e');rect(g,u+4*dx,4,1,9,'#723e29')}
}
function activeNotes(){
 if(showAll&&rows.length>1)return rows.slice(1).map(x=>x.id).filter(k=>k!=='drums')
 return [focus]
}
function drawNotes(){
 let [g,w,h]=ctx('notes'),[q,W]=ctx('keys')
 let ns=[];for(let k of activeNotes()){for(let n of row(k)?.notes||[])if(n[1]>left&&n[0]<left+span)ns.push([...n,k])}
 let isDrums=focus==='drums'&&!showAll
 let lo=127,hi=0;for(let n of ns){lo=Math.min(lo,n[2]);hi=Math.max(hi,n[2])}
 if(!ns.length){lo=49;hi=64}
 let pad=Math.max(2,Math.ceil((15-hi+lo)/2))
 low=Math.max(0,lo-pad);high=Math.min(127,hi+pad);step=h/(high-low+1)
 q.font='10px Menlo,monospace';q.textAlign='right'
 for(let k=low;k<=high;k++){
  let y=(high-k)*step,black=[1,3,6,8,10].includes(k%12)
  rect(g,0,y,w,step-.25,black?'#161719':'#1e2024');rect(q,0,y,W,step,black?'#222428':'#2d3035')
  if(k%12===0)rect(g,0,y+step-1,w,1,'#3b3e44')
 }
 for(let k=low;k<=high;k++){
  let y=(high-k)*step
  if(k%12===0||step>=11||step>=7&&[4,7].includes(k%12)){
   q.fillStyle=k%12===0?'#eee':'#a8a9b0';q.fillText(pitch(k),W-13,y+step/2)
  }
 }
 let beat=60/(P.bpm||100);while(beat*w/span<24)beat*=2;
 for(let t=Math.ceil(left/beat)*beat;t<left+span;t+=beat)rect(g,Math.round((t-left)/span*w),0,1,h,'#383a3e')
 boxes=[]
 for(let [start,end,n,v,k] of ns){
  let x=(start-left)/span*w,y=(high-n)*step,W0=Math.max(2,(end-start)*w/span-1);
  rect(g,x,y+.6,W0,Math.max(1,step-1.2),colour(k))
  if(W0>=28&&step>=10){g.fillStyle='#161719';g.fillText(pitch(n),Math.max(x,0)+3,y+step/2)}
  boxes.push({x,y,w:W0,start,end,n,k})
 }
 section(g,w,h)
 if(!ns.length){g.fillStyle='#ccc';g.textAlign='center';g.fillText(isDrums?tr('鼓轨以波形为准，点击其他轨查看音高'):tr('当前范围没有识别到音符'),w/2,h/2)}
 txt('focus',showAll?tr('各声部'):row(focus)?.label);$('focus').style.color=showAll?'#ccc':colour(focus);txt('count',count(ns.length,'音符','note')+' · '+(P.kind==='demo'?tr('MIDI 乐谱'):tr('AI 估算')))
 $('padnotes').classList.toggle('on',showAll);$('beep').classList.toggle('on',toneOnly)
}
function draw(){
 if(!rows.length)return
 heights=rows.map((_,i)=>i?38:rows.length>1?82:180)
 strip();drawWave();drawNotes();drawPads();sync()
}


function pickNote(e){
 const p=$('notes').getBoundingClientRect(),x=e.clientX-p.left,y=e.clientY-p.top;
 return boxes.find(z=>x>=z.x&&x<=z.x+z.w&&y>=z.y&&y<=z.y+step)
}
for(let id of ['wave','notes']){
 let el=$(id),drag=null,hit=()=>null;
 if(id==='notes')hit=pickNote
 el.onpointerdown=e=>{
 if(!P||!rows.length||e.button!==0)return
 let t=left+ratio(e)*span,px=span/el.clientWidth,edge=Math.abs(t-a)<px*8?'a':Math.abs(t-b)<px*8?'b':'';
 drag={x:e.clientX,t,other:edge==='a'?b:edge==='b'?a:t,edge,was:playing,n:hit(e)}
 stop();el.setPointerCapture(e.pointerId)
 }
 el.onpointermove=e=>{
 let t=left+ratio(e)*span;
 if(!drag){
  let z=hit(e),edge=Math.min(Math.abs(t-a),Math.abs(t-b))*el.clientWidth/span<8;
  el.style.cursor=z?'pointer':edge?'ew-resize':'crosshair'
  if(id==='notes')txt('notehelp',z?pitch(z.n)+' · '+(440*2**((z.n-69)/12)).toFixed(1)+' Hz · '+(z.end-z.start).toFixed(3)+' s · '+row(z.k).label:tr('点击音符试听 · 拖动框选'))
  else if(rows.length){let r=el.getBoundingClientRect();$('tip').style.left=clip(e.clientX-r.left+10,0,r.width-78)+'px';$('tip').style.top=Math.max(0,e.clientY-r.top-25)+'px';show('tip',fmt(t))}
  return
 }
 show('tip','')
 if(Math.abs(e.clientX-drag.x)>2||drag.move){
  drag.move=true;choose(drag.other,t);drawWave();drawNotes()
 }
 }
 el.onpointerleave=()=>{show('tip','');if(id==='notes')txt('notehelp',tr('点击音符试听 · 拖动框选'))}
 el.onpointerup=e=>{
  if(!drag)return;
  let z=drag;drag=null
  if(z.move){draw();if(z.was)play();return}
  if(z.n){
   let n=z.n;choose(n.start,n.end);focus=n.k;aud=[n.k];draw()
   if(toneOnly)tone(n.n,clip(n.end-n.start,.23,1.4));else play(a,b,[n.k],false,true)
  }else{
   if(z.t<a||z.t>=b)choose(0,D)
   head=z.t;draw();if(z.was)play()
  }
 }
 el.onpointercancel=()=>{drag=null}
 el.ondblclick=()=>{stop();choose(0,D);setView(0,D)}
 el.onwheel=e=>{
  e.preventDefault()
  if(Math.abs(e.deltaX)>Math.abs(e.deltaY)||e.shiftKey)setView(left+(e.deltaX||e.deltaY)*span/el.clientWidth,span)
  else zoomBy(Math.exp(clip(e.deltaY,-180,180)*.004),ratio(e))
 }
}
$('keys').onclick=e=>{let n=high-Math.floor((e.clientY-$('keys').getBoundingClientRect().top)/step);if(n>=0&&n<=127){tone(n);txt('notehelp',pitch(n)+' · '+(440*2**((n-69)/12)).toFixed(1)+' Hz')}}
$('nav').onpointerdown=e=>{$('nav').setPointerCapture(e.pointerId);setView(D*ratio(e)-span/2,span)}
$('nav').onpointermove=e=>{if(e.buttons===1)setView(D*ratio(e)-span/2,span)}
button('beep',()=>{toneOnly=!toneOnly;drawNotes()});button('padnotes',()=>{showAll=!showAll;drawNotes()})
function savePads(){chosen=null;kit.clear();drawPads();if(pattern){grid();changed()}}
function snapshot(x=a,y=b){return {a:x,b:y,ids:[...aud],st,focus}}
function slot(i,overwrite=false){
 let q=pads[i]
 if(!q||overwrite){selPad=i;pads[i]=snapshot();savePads();toast(tr('已存至切片 ')+(i+1));return}
 if(beatPlaying){hit(i);return}
 stop();setRate(q.st);choose(q.a,q.b);aud=[...q.ids];focus=q.focus;showAll=false;selPad=i
 if(a<left||b>left+span)setView(a,Math.max(span,b-a));draw();play(a,b,aud,false,true)
}
function drawPads(){
 $('pads').replaceChildren()
 pads.forEach((p,i)=>{
  let el=document.createElement('button');el.className=p?'filled':'';
  el.style.borderColor=i===selPad?'#ff945d':''
  el.innerHTML='0'+(i+1)+' <i>'+(p?'▶':'＋')+'</i><small>'+(p?fmt(p.a).slice(1,-1)+' · '+(p.ids.length===1?row(p.ids[0])?.label:tr('混合')):tr('空切片'))+'</small>'
  el.title=p?fmt(p.a)+' – '+fmt(p.b)+' · '+p.ids.map(k=>row(k)?.label).join(' + '):tr('将选区存入此位置')
  el.onclick=e=>slot(i,e.shiftKey);el.oncontextmenu=e=>{e.preventDefault();pads[i]=null;pattern.rows[i+3]=[];savePads()}
  $('pads').append(el)
 })
}
button('padadd',()=>{let i=pads.indexOf(null);if(i>=0)slot(i);else toast(tr('按住 Shift 点击任意切片，即可替换它'))})
function chop(){if(b-a<.08)return toast(tr('请至少选择 80 毫秒'));selPad=-1;pads=Array.from({length:8},(_,i)=>snapshot(a+i*(b-a)/8,a+(i+1)*(b-a)/8));savePads()}
button('chop',()=>pads.some(Boolean)?$('confirm').showModal():chop())
button('replace',()=>{$('confirm').close();chop()})
function saveBlob(blob,name){
 let el=document.createElement('a'),u=URL.createObjectURL(blob);el.href=u;el.download=name;document.body.append(el);el.click();el.remove();setTimeout(()=>URL.revokeObjectURL(u),60000)
}
async function output(midi){
 if(!P)return
 let ids=midi?activeNotes():aud
 let body={id:P.id,a,b,ids,rate,midi,fade:$('fade').checked};
 let name=P.title+'_'+ids.join('-')+'_'+a.toFixed(3)+'-'+b.toFixed(3)+(midi?'.mid':'.wav')
 let el=$(midi?'midi':'wav');el.disabled=true
 try{
 let r=await fetch('export',{method:'POST',headers:{'X-Needle':'1'},body:JSON.stringify(body)})
 if(!r.ok)throw Error(tr('导出失败'))
 if(r.headers.get('content-type').includes('json'))throw Error(tr((await r.json()).error))
 saveBlob(await r.blob(),name);toast(tr('已生成 ')+(midi?'MIDI':'24-bit WAV')+' · '+((b-a)/rate).toFixed(3)+' s')
 }catch(e){warn(e)}finally{el.disabled=false}
}
button('wav',()=>output(false));button('midi',()=>output(true))
function showMeta(d){
  txt('meta',tr(d.artist)+'   ·   '+(d.bpm?d.bpm+' BPM'+(d.kind==='demo'?'':tr(' 估计'))+'   ·   ':'')+(rows[0].sampleRate/1000)+' kHz   ·   '+(rows.length>1?count(rows.length-1,'轨','stem'):tr('立体声')))
}
function busy(s,suffix=''){
 runTask=!!s;label('status',s||'本机运行',suffix);$('split').disabled=!!s;$('open').disabled=!!s
}
async function load(id,keep=false){
 let stamp=++docId;clearTimeout(waiter);if(!keep){stop();stopBeat();busy('准备波形…')}
 try{
 await writes;let d=await get('project?id='+id);if(stamp!==docId)return;
 let stt=d.state,done=stt.stage==='ready'||stt.stage==='error';
 if(stt.stage==='error')label('notice',stt.error)
 else label('notice',done?'':stt.stage,done?'':' · '+stt.pct+'%')
 if(d.tracks?.length&&(!keep||P?.id!==id||rows.length!==d.tracks.length||done)){
  let same=keep&&P?.id===id;P=d
  if(!same)bank.clear()
  let incoming=await Promise.all(d.tracks.map(async r=>{
   let k=r.id;
   let pk=new Int16Array(await (await fetch(dataPath(k,'pk'))).arrayBuffer())
   let peak=0;for(let x of pk)peak=Math.max(peak,Math.abs(x))
   return {...r,get label(){return tr(r.label)},pk,peak,notes:await get(dataPath(k,'json'))}
  }))
  if(stamp!==docId)return
  rows=incoming;D=rows[0].duration;
  if(!same){
   left=0;span=D;head=a=0;b=d.kind==='demo'?D/2:Math.min(10,D);aud=['mix'];focus=d.kind==='demo'?'guitar':'mix';showAll=false;selPad=-1;setRate(0);$('zoom').value=0
  }
  if(!same)pads=d.pads;
  if(!same){
   $('mark').hidden=!d.defaults;
   if(d.defaults){left=34.55;span=15.75;choose(37.2,47.66);$('zoom').value=1000*Math.log(D/span)/Math.log(D/.1)}
   setupBeat(d)
  }
  txt('title',d.title);$('title').title=d.title;txt('total',fmt(D))
  showMeta(d)
  $('split').hidden=d.kind==='demo'||rows.length>1&&stt.stage!=='error'
  draw()
 }
 if(!done){busy(stt.stage,' '+stt.pct+'%');waiter=setTimeout(()=>load(id,true),1600)}else busy('')
 }catch(e){busy('');warn(e)}
}
async function library(){
 let data=await get('library');$('list').replaceChildren()
 for(let d of data){
  let el=document.createElement('button');el.textContent=d.title+'   ·   '+tr(d.artist);el.onclick=()=>{$('library').close();load(d.id)};$('list').append(el)
 }
 $('library').showModal()
}
async function upload(f){
 if(!f||runTask)return
 if(f.size>1024**3)return toast(tr('单个文件不能超过 1 GB'))
 stop();busy('导入中…');label('notice','正在本机读取 ',f.name)
 try{let r=await post('import?name='+encodeURIComponent(f.name),f,true);await load(r.id)}
 catch(e){busy('');label('notice',e.message)}
}
button('open',()=>$('file').click());$('file').onchange=e=>{upload(e.target.files[0]);e.target.value=''}
button('split',async()=>{if(!P||runTask)return;stop();busy('分析中');try{let id=P.id;await post('separate',{id});await load(id,true)}catch(e){busy('');warn(e)}})
button('choose',()=>library().catch(warn));button('help',()=>$('manual').showModal())
for(let el of document.querySelectorAll('.close'))el.onclick=()=>el.parentElement.close()
window.ondragover=e=>{e.preventDefault();if(!runTask&&!document.querySelector('dialog[open]'))$('drop').hidden=false}
window.ondragleave=e=>{if(!e.relatedTarget)$('drop').hidden=true}
window.ondrop=e=>{e.preventDefault();if(document.querySelector('dialog[open]')){$('drop').hidden=true;return}$('drop').hidden=true;upload(e.dataTransfer.files[0])}
window.onkeydown=e=>{
 if(e.target.tagName==='INPUT'&&['text','number'].includes(e.target.type)||e.ctrlKey||e.metaKey||e.altKey||document.querySelector('dialog[open]')||!rows.length)return
 if(e.code==='Space'){e.preventDefault();if(!e.repeat){if(beatPlaying||soloSource||hands.size)stopBeat();else if(!playing&&$('arranger').getBoundingClientRect().top<innerHeight*.45)startBeat();else togglePlay()}}
 if(e.code==='KeyL')$('loop').click()
 if(e.code==='KeyF')$('fit').click()
 if(e.key==='Escape'){stopBeat();stop();choose(0,D);setView(0,D)}
 if(/^[1-8]$/.test(e.key)&&!e.repeat)slot(+e.key-1)
}
button('expand',()=>{
 let active=document.querySelector('.roll').classList.toggle('expanded')
 label('expand',active?'收起':'放大音符');drawNotes()
})
const heartbeat=setInterval(()=>get('ping').catch(()=>label('status','服务已停止')),25000)
button('quit',async()=>{try{await writes;await post('quit',{});stopBeat();stop();clearInterval(heartbeat);document.querySelector('main').innerHTML='<h2 style="margin:60px 0">'+tr('采样台已退出，可关闭本页。')+'</h2>';document.querySelector('header').remove();window.onkeydown=null;window.onresize=null}catch(e){warn(e)}})
window.onresize=()=>{draw();if(pattern&&!dragEvent)grid()}
get('library').then(arr=>load(arr.find(d=>d.kind==='import')?.id||arr[0]?.id||'replay')).catch(warn)


let pattern=null,beatPlaying=false,beatSource=null,beatToken=0,beatTimer,beatStart=0,replaceBeat=false
async function binary(path,args){
 let r=await fetch(path,{method:'POST',headers:{'X-Needle':'1'},body:JSON.stringify(args)})
 if(!r.ok)throw Error(tr('渲染失败，请重试'))
 if(r.headers.get('content-type').includes('json'))throw Error(tr((await r.json()).error))
 return r
}
function blank(){
 let drumhits=[[0,6,10,16,19,26],[4,12,20,28],[0,2,4,6,8,10,12,14,16,18,20,22,24,26,28,30]]
 return {bpm:clip(Math.round(P.bpm||88),55,175),swing:54,sync:true,vol:[77,61,52,...Array(8).fill(88)],rows:Array.from({length:11},(_,j)=>Array.from({length:32},(_,i)=>drumhits[j]?.includes(i)?1:0))}
}
// In v2 each row is a list of [quarter-note position, velocity %, manual seconds, follow swing].
let chosen=null, historyBack=[],historyForward=[],previous='',dragEvent=null
let writes=Promise.resolve(),kit=new Map(),hands=new Set(),record=false,saveNo=0
const laneNames=()=>[tr('底鼓'),tr('军鼓'),tr('踩镲'),...Array.from({length:8},(_,i)=>tr('切片 0')+(i+1))]
let names=laneNames()
const colors=['#ff985e','#ef89a4','#e1c272','#ad99ff','#7ac9f5','#6cd6bf','#f1be80','#cb97f5','#7ac9f5','#6cd6bf','#f1be80']
const measure=()=>pattern.bars*4, unit=()=>60/pattern.bpm, period=()=>measure()*unit()
const missing=r=>r>=3&&!pads[r-3]
const clean=n=>Math.round(n*1e7)/1e7
const at=e=>e[0]+(e[3]&&Math.abs(e[0]*4%2-1)<.00001?(pattern.swing-50)/200:0)
function rawDuration(r){return r<3?.48:pads[r-3].b-pads[r-3].a}
function duration(r,e){
 if(e[2])return e[2]
 if(r<3)return .48
 let d=rawDuration(r)
 if(pattern.sync)d=Math.max(1,Math.round(d*(P.bpm||100)/15))*unit()/4
 return d/2**(pads[r-3].st/12)
}
function upgrade(spec){
 let q=structuredClone(spec||blank())
 if(q.version!==2){
  q.rows=q.rows.map(arr=>arr.flatMap((v,i)=>v?[[i/4,v===2?57:100,0,1]]:[]))
  q.version=2;q.bars=2;q.snap=0
 }
 return q
}
function state(){return JSON.stringify({pattern,pads})}
function controls(){
 $('bpm').value=pattern.bpm;$('sync').checked=pattern.sync
 $('snap').value=pattern.snap;$('loopBars').value=pattern.bars
 $('swing').value=pattern.swing;txt('sw',pattern.swing+'%')
 $('undo').disabled=!historyBack.length;$('redo').disabled=!historyForward.length
}
function barOptions(){
 $('loopBars').replaceChildren()
 for(let i=1;i<=16;i++)$('loopBars').add(new Option(count(i,'小节','bar'),i))
}
barOptions()
function setupBeat(d){
 kit.clear();chosen=null;dragEvent=null
 pattern=upgrade(d.pattern);previous=state();historyBack=[];historyForward=[]
 label('resetbeat',d.defaults?'恢复示例':'基础鼓组')
 $('mag').value=1;$('trackScroll').scrollLeft=0;txt('magnify','1×')
 label('saveState','自由时间轴');controls();grid()
}
function restoreState(str){
 let s=JSON.parse(str);pads=s.pads;pattern=s.pattern;chosen=null
 kit.clear();drawPads();controls();grid()
}
function changed(remember=true){
 if(!P||!pattern)return
 let str=state();if(str===previous)return
 let body=JSON.stringify({id:P.id,pattern,pads})
 if(body.length>63500){
  restoreState(previous);toast(tr('当前编排已达容量上限，已还原本次修改'));return
 }
 if(remember){historyBack.push(previous);if(historyBack.length>100)historyBack.shift();historyForward=[]}
 previous=str
 $('undo').disabled=!historyBack.length;$('redo').disabled=!historyForward.length
 let nr=++saveNo,id=P.id
 label('saveState','保存中…')
 writes=writes.then(()=>post('session',body,true)).then(()=>{
  if(saveNo===nr&&id===P.id)label('saveState','已自动保存')
 }).catch(e=>{if(id===P.id)label('saveState','保存失败');warn(e)})
 clearTimeout(beatTimer)
 if(beatPlaying)beatTimer=setTimeout(()=>startBeat(true),90)
}
function undoStep(back){
 let from=back?historyBack:historyForward,to=back?historyForward:historyBack
 if(!from.length||dragEvent)return
 to.push(previous);restoreState(from.pop());changed(false)
}
button('undo',()=>undoStep(true));button('redo',()=>undoStep(false))
function position(t,free=false){
 let g=free?0:pattern.snap
 if(!g)return [clean(clip(t,0,measure()-.0001)),0]
 return [clean(clip(Math.round(t*g)/g,0,measure()-1/g)),1]
}
function setAt(e,t,free=false){[e[0],e[3]]=position(t,free)}
function insert(r,t,free=false,vel=100){
 let e=[0,vel,0,0];setAt(e,t,free)
 pattern.rows[r].push(e);chosen={r,e}
 return e
}
function removeAt(r,e){
 let i=pattern.rows[r].indexOf(e);if(i<0)return
 pattern.rows[r].splice(i,1);chosen=null;grid();changed()
}
function inspect(){
 if(chosen&&(missing(chosen.r)||!pattern.rows[chosen.r].includes(chosen.e)||at(chosen.e)>=measure()))chosen=null
 $('inspector').hidden=!chosen;$('idleHint').hidden=!!chosen
 let hidden=pattern.rows.flat().filter(e=>at(e)>=measure()).length
 let tail=pattern.rows.some((list,r)=>!missing(r)&&list.some(e=>at(e)<measure()&&at(e)*unit()+duration(r,e)>period()+.0001))
 txt('clockText',(hidden?count(hidden,'个落点','hit')+tr('在循环外 · '):'')+(tail?tr('尾音回绕 · '):'')+count(pattern.bars,'小节','bar')+' / '+period().toFixed(3)+' s')
 $('spacing').hidden=!chosen
 if(!chosen)return
 $('tight').disabled=$('loose').disabled=pattern.rows[chosen.r].filter(e=>at(e)<measure()).length<2
 let {r,e}=chosen, d=duration(r,e),speed=rawDuration(r)/d,pitchShift=12*Math.log2(speed)
 txt('insName',names[r]);$('insName').style.color=colors[r]
 $('when').value=Math.round(at(e)*unit()*1000);$('when').max=Math.floor(period()*1000)
 $('howlong').value=Math.round(d*1000);$('force').value=e[1]
 txt('tuning',speed.toFixed(3)+'× · '+(pitchShift>0?'+':'')+pitchShift.toFixed(2)+' st')
}
function spanLimit(r,d){
 let z=clip(d,Math.max(.001,rawDuration(r)/8),Math.min(rawDuration(r)*8,Math.max(120,rawDuration(r))))
 return clean(z)
}
function modify(fn){
 if(!chosen)return
 fn(chosen.r,chosen.e);grid();changed()
}
$('when').onchange=()=>modify((r,e)=>setAt(e,+$('when').value/1000/unit(),true))
$('howlong').onchange=()=>modify((r,e)=>e[2]=spanLimit(r,+$('howlong').value/1000))
$('force').onchange=()=>modify((r,e)=>e[1]=clip(Math.round(+$('force').value),1,150))
$('resizeTo').onchange=()=>{
 let v=$('resizeTo').value;$('resizeTo').value='';$('resizeTo').blur()
 if(v)modify((r,e)=>{
  let d=duration(r,e)
  let next=v==='half'?d/2:v==='twice'?2*d:v==='end'?period()-at(e)*unit():unit()*Number(v)
  e[2]=spanLimit(r,next)
  if(Math.abs(next-e[2])>.0001)toast(tr('已到拉伸范围边界'))
 })
}
button('nativeDur',()=>modify((r,e)=>e[2]=clean(rawDuration(r))))
button('autoDur',()=>modify((r,e)=>e[2]=0))
button('erase',()=>{if(chosen)removeAt(chosen.r,chosen.e)})
function spacing(factor){
 if(!chosen)return
 let list=pattern.rows[chosen.r].filter(e=>at(e)<measure())
 if(list.length<2)return
 let start=Math.min(...list.map(at))
 let times=list.map(e=>start+(at(e)-start)*factor)
 if(Math.max(...times)>=measure()){
  toast(tr('加倍后会超出循环，请先增加循环小节数'));return
 }
 list.forEach((e,i)=>setAt(e,times[i],true))
 grid();changed()
}
button('tight',()=>spacing(.5))
button('loose',()=>spacing(2))
button('clone',()=>modify((r,e)=>{
 let copy=e.slice();setAt(copy,(at(e)+(r<3?.25:duration(r,e)/unit()))%measure())
 pattern.rows[r].push(copy);chosen={r,e:copy}
}))
function addEl(parent,cls,kind='div'){
 let node=document.createElement(kind);node.className=cls;parent.append(node);return node
}
function paintClip(el,r,e){
 let x=at(e)/measure(),w=duration(r,e)/period()
 el.style.left=x*100+'%'
 el.classList.toggle('wrap',r>=3&&x+w>1.00001)
 if(el.firstElementChild&&r>=3)el.firstElementChild.style.width=Math.max(1,w/(1-x))*100+'%'
 el.style.width=r<3?'clamp(7px,'+Math.min(w*100,100/measure()*.13)+'%,24px)':Math.min(w,1-x)*100+'%'
 el.style.opacity=Math.min(1,.32+e[1]/145)
 el.title=names[r]+' · '+(at(e)*unit()).toFixed(3)+' s · '+Math.round(duration(r,e)*1000)+' ms · '+e[1]+'%'
}
function miniature(el,r){
 if(r<3)return
 let q=pads[r-3],rr=row(q.ids[0]);if(!rr)return
 let c=addEl(el,'','canvas');c.width=640;c.height=54
 peaks(c.getContext('2d'),rr,c.width,0,c.height,q.a,q.b-q.a,colors[r],1.4)
 addEl(el,'edge','i').title=tr('向右拉长降调 · 向左缩短升调')
}
function grid(){
 if(!pattern)return
 let lanes=$('grid'),labels=$('laneNames'),n=measure()
 lanes.replaceChildren();labels.replaceChildren()
 let zoom=+$('mag').value
 lanes.style.width=zoom*100+'%';txt('magnify',zoom+'×')
 let pixels=lanes.clientWidth/n,step=pattern.snap||4
 lanes.style.setProperty('--bar',400/n+'%');lanes.style.setProperty('--beat',100/n+'%')
 lanes.style.setProperty('--unit',100/n/step+'%')
 addEl(labels,'ln').textContent=tr('小节  /  拍')
 let ruler=addEl(lanes,'ruler')
 for(let i=0;i<n;i++){
  if(i%4&&pixels<40)continue
  let label=addEl(ruler,i%4?'':'major','span');label.style.left=i*100/n+'%';label.textContent=(1+Math.floor(i/4))+'.'+(1+i%4)
 }
 pattern.rows.forEach((list,r)=>{
  let ln=addEl(labels,'ln'+(missing(r)?' off':'')),lane=addEl(lanes,'lane'+(missing(r)?' off':''))
  lane.dataset.row=r;lane.style.setProperty('--c',colors[r]);ln.style.setProperty('--c',colors[r])
  let name=addEl(ln,'','button')
  name.textContent=names[r]+(r<3?'  '+'ASD'[r]:'');name.title=tr('试听 ')+names[r];name.disabled=missing(r)
  name.onclick=()=>hit(r,true)
  let volume=addEl(ln,'','input');volume.type='range';volume.min=0;volume.max=140;volume.disabled=missing(r);volume.value=pattern.vol[r]
  volume.title=names[r]+tr(' 音量 ')+volume.value+'%'
  volume.oninput=()=>{pattern.vol[r]=+volume.value;volume.title=names[r]+tr(' 音量 ')+volume.value+'%'}
  volume.onchange=()=>changed()
  if(missing(r))return
  lane.onpointerdown=ev=>{
   if(ev.target!==lane||ev.button!==0)return
   ev.preventDefault();let t=ratio(ev,lane)*measure()
   let e=insert(r,t,ev.shiftKey,ev.altKey?57:100)
   grid();changed();if(!beatPlaying)audition(r,e).catch(warn)
  }
  lane.oncontextmenu=ev=>ev.preventDefault()
  for(let e of list){
   if(at(e)>=n)continue
   let end=(at(e)+duration(r,e)/unit())/n
   if(r>=3&&end>1.00001){
    let ghost=addEl(lane,'block ghost');ghost.style.left='0';ghost.style.width=Math.min(1,end-1)*100+'%'
   }
   let el=addEl(lane,'block'+(r<3?' drum':'')+(chosen?.e===e?' chosen':''))
   miniature(el,r);paintClip(el,r,e)
   el.oncontextmenu=ev=>{ev.preventDefault();removeAt(r,e)}
   el.ondblclick=ev=>{ev.preventDefault();audition(r,e).catch(warn)}
   el.onpointerdown=ev=>beginMove(ev,lane,el,r,e)
  }
 })
 let line=addEl(lanes,'');line.id='needleLine';line.hidden=!beatPlaying
 inspect()
}
function beginMove(ev,lane,el,r,e){
 if(ev.button!==0)return
 ev.preventDefault();ev.stopPropagation()
 if(ev.metaKey||ev.ctrlKey){
  let item=insert(r,ratio(ev,lane)*measure(),ev.shiftKey)
  grid();changed();if(!beatPlaying)audition(r,item).catch(warn)
  return
 }
 let edge=ev.target.tagName==='I',px=ev.clientX,width=lane.clientWidth
 let start=at(e),d=duration(r,e),moved=false,dup=ev.altKey&&!edge
 chosen={r,e};dragEvent=true
 $('grid').querySelector('.chosen')?.classList.remove('chosen');el.classList.add('chosen')
 inspect();el.setPointerCapture(ev.pointerId)
 el.onpointermove=v=>{
  if(!dragEvent)return
  let delta=(v.clientX-px)*measure()/width
  if(!moved&&Math.abs(v.clientX-px)<1)return
  if(!moved&&dup){
   e=e.slice();pattern.rows[r].push(e);chosen={r,e}
  }
  moved=true
  if(edge){
   let seconds=Math.min(d,period()-start*unit())+delta*unit()
   if(pattern.snap&&!v.shiftKey)seconds=Math.round(seconds/unit()*pattern.snap)*unit()/pattern.snap
   e[2]=spanLimit(r,seconds)
  }else setAt(e,start+delta,v.shiftKey)
  paintClip(el,r,e);inspect()
 }
 el.onpointerup=el.onpointercancel=el.onlostpointercapture=()=>{
  if(!dragEvent)return
  dragEvent=null;el.onpointermove=null
  if(moved){grid();changed()}
 }
}
$('mag').oninput=()=>{
 let viewport=$('trackScroll'),old=$('grid').clientWidth,center=(viewport.scrollLeft+viewport.clientWidth/2)/old
 if(chosen)center=at(chosen.e)/measure()
 grid();viewport.scrollLeft=center*$('grid').clientWidth-viewport.clientWidth/2
}
$('loopBars').onchange=()=>{pattern.bars=+$('loopBars').value;grid();changed()}
$('snap').onchange=()=>{pattern.snap=+$('snap').value;grid();changed()}
$('bpm').onchange=()=>{pattern.bpm=clip(Math.round(+$('bpm').value||88),55,175);controls();grid();changed()}
$('swing').oninput=()=>{pattern.swing=+$('swing').value;txt('sw',pattern.swing+'%');grid()}
$('swing').onchange=()=>changed()
$('sync').onchange=()=>{pattern.sync=$('sync').checked;grid();changed()}
// Use the existing local drum synthesizer for isolated hits. Decode each source once.
function sourceBuffer(r){
 initAudio()
 let id=P.id,q=pads[r-3],key=JSON.stringify([id,r,q])
 if(!kit.has(key)){
  if(r>=3&&rawDuration(r)>180)throw Error(tr('编排切片限 3 分钟内，请先缩短选区'))
  let pending=(async()=>{
   let res
   if(r<3){
    let spec=blank();spec.bpm=170;spec.vol[r]=100
    spec.rows.forEach(a=>a.fill(0));spec.rows[r][0]=1
    res=await binary('beat',{id,pads:Array(8).fill(null),pattern:spec,bars:2})
   }else res=await binary('export',{id,a:q.a,b:q.b,ids:q.ids,rate:1,fade:false})
   let data=await ac.decodeAudioData(await res.arrayBuffer())
   if(r<3){
    let buf=ac.createBuffer(1,Math.round(.48*data.sampleRate),data.sampleRate)
    let y=buf.getChannelData(0),x=data.getChannelData(0)
    for(let i=0;i<y.length;i++)y[i]=Math.atanh(clip(x[i]/.87,-.99999,.99999))/1.1
    return buf
   }
   let rms=0
   for(let j=0;j<data.numberOfChannels;j++){
    let x=data.getChannelData(j)
    for(let i=0;i<x.length;i++)rms+=x[i]*x[i]
   }
   let gain=Math.min(9,.142/Math.max(.001,Math.sqrt(rms/(data.length*data.numberOfChannels))))
   for(let j=0;j<data.numberOfChannels;j++){
    let x=data.getChannelData(j)
    for(let i=0;i<x.length;i++)x[i]*=gain
   }
   return data
  })()
  kit.set(key,pending);pending.catch(()=>kit.delete(key))
 }
 return kit.get(key)
}
function voice(ctx,buf,when,d,gain,fade){
 let src=ctx.createBufferSource(),amp=ctx.createGain()
 src.buffer=buf;src.playbackRate.value=buf.duration/d
 src.connect(amp);amp.connect(ctx.destination)
 if(fade){
  let edge=Math.min(.005,d/3)
  amp.gain.setValueAtTime(0,when);amp.gain.linearRampToValueAtTime(gain,when+edge)
  amp.gain.setValueAtTime(gain,when+d-edge);amp.gain.linearRampToValueAtTime(0,when+d)
 }else amp.gain.value=gain
 src.start(when);src.stop(when+d);return src
}
async function renderLoop(single=null,proposal=null){
 // Snapshot all timing and buffer requests synchronously before awaiting any I/O.
 const originalPattern=pattern, originalPads=pads
 if(proposal){pattern=proposal.pattern;pads=proposal.pads}
 try{return prepareLoop(single)}
 finally{pattern=originalPattern;pads=originalPads}
}
async function prepareLoop(single){
 initAudio()
 let rate=44100,events=[],inputs=new Map(),seconds=single?duration(single.r,single.e):period()
 let length=Math.round(seconds*rate),frames=length
 function schedule(r,e){
  if(missing(r)||(!single&&(at(e)>=measure()||!pattern.vol[r])))return
  let t=single?0:Math.round(at(e)*unit()*rate),d=duration(r,e)
  if(d>180)throw Error(tr('这条切片超过 3 分钟，请先缩短它'))
  frames=Math.max(frames,t+Math.ceil(d*rate))
  events.push({r,t,d,g:e[1]*pattern.vol[r]/10000})
  if(!inputs.has(r))inputs.set(r,null)
 }
 if(single)schedule(single.r,single.e)
 else pattern.rows.forEach((list,r)=>list.forEach(e=>schedule(r,e)))
 let offline=new OfflineAudioContext(2,frames,rate)
 let buffers=new Map(await Promise.all([...inputs].map(async ([r])=>[r,await sourceBuffer(r)])))
 for(let {r,t,d,g} of events)voice(offline,buffers.get(r),t/rate,d,g,r>=3)
 let full=await offline.startRendering(),buf=ac.createBuffer(2,length,rate)
 for(let ch=0;ch<2;ch++){
  let a=full.getChannelData(ch),b=buf.getChannelData(ch)
  for(let i=0;i<a.length;i++)b[i%length]+=a[i]
  for(let i=0;i<b.length;i++)b[i]=.87*Math.tanh(b[i]*1.1)
 }
 return buf
}
function wav24(buf,repeats=1){
 let size=buf.length*6,bytes=size*repeats
 let a=new Uint8Array(bytes+44),h=new DataView(a.buffer)
 function str(k,v){for(let i=0;i<v.length;i++)a[k+i]=v.charCodeAt(i)}
 str(0,'RIFF');h.setUint32(4,bytes+36,true);str(8,'WAVEfmt ');h.setUint32(16,16,true)
 h.setUint16(20,1,true);h.setUint16(22,2,true);h.setUint32(24,buf.sampleRate,true)
 h.setUint32(28,buf.sampleRate*6,true);h.setUint16(32,6,true);h.setUint16(34,24,true)
 str(36,'data');h.setUint32(40,bytes,true)
 for(let c=0;c<2;c++){
  let x=buf.getChannelData(c)
  for(let i=0,j=44+3*c;i<x.length;i++,j+=6){
   let v=Math.round(clip(x[i],-1,1)*8388607)
   a[j]=v;a[j+1]=v>>8;a[j+2]=v>>16
  }
 }
 for(let i=1;i<repeats;i++)a.copyWithin(44+i*size,44,44+size)
 return new Blob([a],{type:'audio/wav'})
}
function armed(on){
 record=on;$('arm').classList.toggle('armed',on);label('arm',on?'● 录入中':'● 录入')
}
button('arm',()=>{
 armed(!record)
 if(record&&!beatPlaying)startBeat()
})
let soloSource=null,soloStamp=0
function cutSolo(){
 soloStamp++;if(soloSource){soloSource.stop();soloSource=null}
}
async function audition(r,e){
 cutSolo();let stamp=soloStamp,d=duration(r,e),g=e[1]*pattern.vol[r]/10000
 let buf=await sourceBuffer(r)
 if(stamp!==soloStamp)return
 let src=soloSource=voice(ac,buf,ac.currentTime,d,g,r>=3)
 src.onended=()=>{if(soloSource===src)soloSource=null}
}
button('hearOne',()=>{
 if(!chosen)return
 stopBeat();stop();audition(chosen.r,chosen.e).catch(warn)
})
async function hit(index,absolute=false){
 let r=absolute?index:index+3
 if(missing(r))return
 initAudio()
 let target=r<3?$('laneNames').children[r+1]:$('pads').children[r-3]
 target.classList.add('hit');setTimeout(()=>target.classList.remove('hit'),150)
 let e=[0,100,0,0]
 if(record&&beatSource){
  let t=(ac.currentTime-beatStart)%beatSource.buffer.duration/unit()
  if(pattern.snap&&Math.round(t*pattern.snap)>=measure()*pattern.snap)t=0
  e=insert(r,t);grid();changed()
 }
 try{
  let d=duration(r,e),stamp=P.id
  let buf=await sourceBuffer(r);if(P.id!==stamp)return
  let src=voice(ac,buf,ac.currentTime,d,pattern.vol[r]/100,r>=3)
  hands.add(src);src.onended=()=>hands.delete(src)
 }catch(e){warn(e)}
}
function stopBeat(){
 cutSolo();armed(false)
 for(let src of hands)src.stop()
 hands.clear()
 beatToken++;beatPlaying=false;clearTimeout(beatTimer)
 if(beatSource){beatSource.stop();beatSource=null}
 label('beatplay','▶ 播放 Beat')
 if($('needleLine'))$('needleLine').hidden=true
}
let clockFrame
function beatClock(){
 cancelAnimationFrame(clockFrame)
 if(!beatPlaying)return
 let line=$('needleLine')
 if(beatSource&&line){
  line.hidden=false;line.style.left=((ac.currentTime-beatStart)/beatSource.buffer.duration%1)*100+'%'
 }
 clockFrame=requestAnimationFrame(beatClock)
}
async function startBeat(update=false){
 if(!pattern)return
 if(!update){stop();cutSolo();beatPlaying=true;beatClock()}
 let stamp=++beatToken;label('beatplay','■ 停止 Beat')
 try{
  let buf=await renderLoop()
  if(stamp!==beatToken)return
  let offset=0
  if(beatSource){
   offset=((ac.currentTime-beatStart)%beatSource.buffer.duration)%buf.duration
   beatSource.stop()
  }
  let source=ac.createBufferSource();source.buffer=buf;source.connect(ac.destination);source.loop=true
  beatStart=ac.currentTime-offset;source.start(0,offset);beatSource=source
  if(!update){
   const key=P.id
   ;(async()=>{for(let i=0;i<11&&beatPlaying&&P.id===key;i++)if(!missing(i)&&(i<3||rawDuration(i)<25))await sourceBuffer(i)})().catch(warn)
  }
 }catch(e){if(stamp===beatToken){stopBeat();warn(e)}}
}
button('beatplay',()=>beatPlaying?stopBeat():startBeat())
async function downloadAudio(single){
 let el=$(single?'saveOne':'beatout'),repeats=single?1:+$('bars').value
 el.disabled=true
 try{
  let name=P.title+'_'+(single?names[single.r]+'_'+Math.round(duration(single.r,single.e)*1000)+'ms':pattern.bpm+'bpm_'+pattern.bars*repeats+'bars')+'.wav'
  let buf=await renderLoop(single)
  saveBlob(wav24(buf,repeats),name);toast(tr('已导出 24-bit WAV · ')+(buf.duration*repeats).toFixed(3)+' s')
 }catch(e){warn(e)}finally{el.disabled=false}
}
button('beatout',()=>downloadAudio(null))
button('saveOne',()=>{if(chosen)downloadAudio(chosen)})
window.addEventListener('keydown',ev=>{
 if(!pattern||document.querySelector('dialog[open]')||ev.target.matches('input[type="number"],input:not([type]),select'))return
 if((ev.metaKey||ev.ctrlKey)&&ev.code==='KeyZ'){ev.preventDefault();undoStep(!ev.shiftKey);return}
 if(ev.ctrlKey||ev.metaKey||ev.altKey)return
 if(['KeyA','KeyS','KeyD'].includes(ev.code)&&!ev.repeat)hit('ASD'.indexOf(ev.code.slice(-1)),true)
 if(!chosen||dragEvent||ev.target.matches('input[type=range]')&&ev.key.startsWith('Arrow'))return
 if(['ArrowUp','ArrowDown'].includes(ev.key)){
  ev.preventDefault();let list=pattern.rows[chosen.r].filter(e=>at(e)<measure()).sort((x,y)=>at(x)-at(y))
  chosen.e=list[(list.indexOf(chosen.e)+list.length+(ev.key==='ArrowUp'?-1:1))%list.length]
  grid();$('grid').querySelector('.chosen')?.scrollIntoView({block:'nearest',inline:'nearest'});return
 }
 if(['ArrowLeft','ArrowRight'].includes(ev.key)){
  ev.preventDefault()
  modify((r,e)=>setAt(e,at(e)+(ev.key==='ArrowLeft'?-1:1)*(ev.shiftKey?.010:.001)/unit(),true))
 }
 if(['Backspace','Delete'].includes(ev.key)){ev.preventDefault();removeAt(chosen.r,chosen.e)}
})
for(let id of ['when','howlong','force','bpm'])$(id).onkeydown=e=>{if(e.key==='Enter')e.target.blur()}
function confirmBeat(reset){
 replaceBeat=reset;txt('conftext',reset?tr('恢复默认节奏？'):tr('清空节奏？'));txt('confhint',reset&&P.defaults?tr('将恢复八个原曲切片和初始鼓点。'):tr('会替换编排区的节奏，保留切片。'));$('confirmbeat').showModal()
}
button('drumsonly',()=>{
 replaceBeat='drums';txt('conftext',tr('仅保留鼓点？'));txt('confhint',tr('保留底鼓、军鼓、踩镲和八个切片，清除切片行上的触发点。'));$('confirmbeat').showModal()
})
button('resetbeat',()=>confirmBeat(true));button('clearbeat',()=>confirmBeat(false))
button('okbeat',()=>{
 $('confirmbeat').close();stopBeat()
 if(replaceBeat==='drums'){
  chosen=null;for(let line of pattern.rows.slice(3))line.length=0;grid()
 }else if(replaceBeat){
  if(P.defaults){pads=structuredClone(P.defaults.pads);kit.clear();drawPads()}
  chosen=null;pattern=upgrade(P.defaults?.beat||blank());controls();grid()
 }else{chosen=null;for(let line of pattern.rows)line.length=0;grid()}
 changed()
})
button('jump',()=>$('arranger').scrollIntoView({behavior:'smooth',block:'start'}))
button('mark',()=>{
 stop();stopBeat();aud=['mix'];focus='mix';showAll=false;setRate(0);choose(37.20,47.66);setView(34.55,15.75)
})

button('language',async()=>{
 const language=NeedleI18n.language==='en'?'zh':'en'
 NeedleI18n.set(language)
 for(const [id,args] of liveLabels)label(id,...args)
 names=laneNames()
 barOptions()
 if(pattern){controls();grid()}
 if(P&&rows.length){showMeta(P);draw()}
 txt('notehelp',tr('点击音符试听 · 拖动框选'))
 show('toast','')
 window.dispatchEvent(new Event('needle-language'))
 $('language').disabled=true
 try{await post('language',{language})}
 catch{toast(tr('无法保存语言偏好，下次启动时请重新选择。'))}
 finally{$('language').disabled=false}
})
