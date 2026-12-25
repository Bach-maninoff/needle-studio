'use strict';
(()=>{
 const dialog=$('copilot'), prompt=$('idea')
 let draft=null,initial='',projectId='',seq=0,previewNode=null,playingId=0,turns=[]
 const context=()=>({
  bpm:pattern.bpm,bars:pattern.bars,swing:pattern.swing,sync:pattern.sync,
  sourceBpm:P.bpm||null,volume:pattern.vol,
  events:pattern.rows.map(l=>l.slice(0,96)),eventCounts:pattern.rows.map(l=>l.length),
  selected:chosen?[chosen.r,pattern.rows[chosen.r].indexOf(chosen.e)]:null,
  selectionSeconds:+(b-a).toFixed(4),selectionTracks:aud,
  pads:pads.map(q=>q?{seconds:+(q.b-q.a).toFixed(4),st:q.st,tracks:q.ids}:null),
  previous:turns.slice(-2)
 })
 function pause(){
  playingId++
  if(previewNode)previewNode.stop()
  previewNode=null;txt('auditionAI',tr('▶ 试听方案'))
 }
 function clear(){
  pause();draft=null
  $('aiActions').hidden=true;$('aiLog').replaceChildren()
 }
 function ready(){
  return draft&&projectId===P.id&&initial===state()
 }
 function open(){
  if(!pattern||!P)return toast(tr('请先导入音频'))
  stopBeat();stop()
  if(projectId!==P.id){turns=[];preset=null;prompt.value='';txt('aiReply','');projectId=P.id}
  clear()
  txt('aiInfo',pattern.bpm+' BPM  ·  '+count(pattern.bars,'小节','bar')+'  ·  '+count(pads.filter(Boolean).length,'个切片','pad')+(chosen?tr('  ·  已选 ')+names[chosen.r]:''))
  dialog.showModal();prompt.focus()
 }
 let preset=null
 window.addEventListener('needle-language',()=>{
  if(preset)prompt.value=preset.dataset.idea
  clear()
  txt('aiReply','')
 })
 button('assist',open);button('assist2',open)
 dialog.onclose=()=>{seq++;pause();$('askAI').disabled=false}
 for(let btn of dialog.querySelectorAll('[data-idea]'))btn.onclick=()=>{preset=btn;prompt.value=btn.dataset.idea;prompt.focus()}
 prompt.oninput=()=>{preset=null;if(draft)clear()}
 prompt.onkeydown=e=>{if((e.metaKey||e.ctrlKey)&&e.key==='Enter'&&!e.isComposing)$('askAI').click()}
 button('askAI',async()=>{
  const message=prompt.value.trim()
  if(!message)return prompt.focus()
  const ticket=++seq
  clear();initial=state();$('askAI').disabled=true
  txt('aiReply',tr('正在请 Codex 分析编排…'))
  try{
   const info=context(),selection=snapshot()
   const response=await post('assist',{message,context:info,language:NeedleI18n.language})
   if(ticket!==seq)return
   if(message!==prompt.value.trim()||projectId!==P.id||initial!==state())throw Error(tr('内容已变化，请重新生成。'))
   if(!response.ops.length){txt('aiReply',response.reply);turns.push([message,response.reply.slice(0,500)]);return}
   const plan=proposeArrangement(JSON.parse(initial),response.ops,selection,P.bpm)
   txt('aiReply',response.reply)
   turns.push([message,response.reply.slice(0,500)])
   draft=plan
   for(const item of plan.log){let li=document.createElement('li');li.textContent=item;$('aiLog').append(li)}
   $('aiActions').hidden=false
  }catch(e){if(ticket===seq)txt('aiReply',e.message||tr('请稍后重试。'))}
  finally{if(ticket===seq)$('askAI').disabled=false}
 })
 button('auditionAI',async()=>{
  if(previewNode){pause();return}
  if(!ready())return txt('aiReply',tr('工程已变化，请重新生成。'))
  const ticket=++playingId
  txt('auditionAI',tr('正在渲染…'))
  try{
   const buf=await renderLoop(null,draft)
   if(ticket!==playingId||!ready())return
   previewNode=ac.createBufferSource();previewNode.buffer=buf;previewNode.loop=true
   previewNode.connect(ac.destination);previewNode.start();txt('auditionAI',tr('■ 停止试听'))
  }catch(e){pause();txt('aiReply',tr('试听失败 · ')+e.message)}
 })
 button('applyAI',()=>{
  if(!ready())return txt('aiReply',tr('工程已变化，请重新生成。'))
  pause()
  restoreState(JSON.stringify({pattern:draft.pattern,pads:draft.pads}))
  changed();clear();dialog.close();$('jump').click()
  toast(tr('已应用 · 按 ⌘Z 可整组撤销'))
 })
 button('newIdea',()=>{turns=[];preset=null;seq++;clear();prompt.value='';txt('aiReply','');$('askAI').disabled=false;prompt.focus()})
})()
