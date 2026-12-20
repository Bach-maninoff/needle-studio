// Pure reducer for untrusted music suggestions. Operations only affect a cloned session.
function proposeArrangement(input, ops, selection, sourceBpm) {
  const {pattern:p,pads:q}=structuredClone(input)
  const log=[]
  const fail=message=>{throw Error(message)}
  const valueIn=(v,min,max,integer=false)=>{
    if(!Number.isFinite(v)||v<min||v>max||(integer&&!Number.isInteger(v)))fail('有参数超出范围，请换个说法。')
    return v
  }
  const names=['底鼓','军鼓','踩镲',...q.map((_,i)=>'切片 0'+(i+1))]
  if(!Array.isArray(ops)||ops.length>64)fail('操作过多，请分步进行。')
  for(const op of ops){
    const {action:k,row:r,index:i,value:v,beats}=op
    if(!Array.isArray(beats)||beats.length>256)fail('落点列表有误。')
    if(['bpm','swing','bars','sync'].includes(k)){
      const [lo,hi,label]={bpm:[55,175,'BPM'],swing:[50,70,'摇摆 %'],bars:[1,16,'循环小节'],sync:[0,1,'切片跟速']}[k]
      valueIn(v,lo,hi,true)
      p[k]=k==='sync'?!!v:v
      log.push(label+' → '+(k==='sync'?(v?'开':'关'):v))
      continue
    }
    valueIn(r,0,10,true)
    const list=p.rows[r],label=names[r]
    if(k==='capture'){
      if(r<3||!selection||selection.b-selection.a>180||selection.b-selection.a<.006)fail('请选择 6 毫秒至 3 分钟的素材。')
      log.push((q[r-3]?'覆盖':'新建')+label+' · 当前选区 '+(selection.b-selection.a).toFixed(3)+' 秒')
      q[r-3]=structuredClone(selection)
      continue
    }
    if(r>=3&&!q[r-3])fail(label+' 是空的，请先在波形上框选并存入切片。')
    const seconds=e=>{
      if(e[2])return e[2]
      if(r<3)return .48
      let pad=q[r-3],d=pad.b-pad.a
      if(p.sync)d=Math.max(1,Math.round(d*(sourceBpm||100)/15))*15/p.bpm
      return d/2**(pad.st/12)
    }
    if(k==='volume'){
      p.vol[r]=valueIn(v,0,140,true)
      log.push(label+' 音量 → '+v+'%')
    }else if(k==='place'){
      valueIn(v,1,150,true)
      for(let t of beats){
        valueIn(t,0,p.bars*4-.000001)
        list.push([t,v,0,0])
      }
      log.push(label+' +'+beats.length+' 个落点 · 力度 '+v+'%')
    }else{
      valueIn(i,-1,list.length-1,true)
      const events=i===-1?list:[list[i]]
      const target=label+(i<0?' 全行':' 第 '+(i+1)+' 个')
      if(k==='clear'){
        log.push('清除'+target+' · '+events.length+' 个落点')
        if(i<0)list.length=0
        else list.splice(i,1)
        continue
      }
      if(!events.length)fail(target+' 暂无落点。请先放置片段或鼓点。')
      const start=e=>e[0]+(e[3]&&Math.abs(e[0]*4%2-1)<.00001?(p.swing-50)/200:0)
      const base=Math.min(...events.map(start))
      for(let e of events){
        if(k==='spacing'||k==='shift_ms'){
          const t=k==='spacing'?base+(start(e)-base)*valueIn(v,.0625,16):start(e)+valueIn(v,-60000,60000)*p.bpm/60000
          if(t<0||t>=4*p.bars)fail(target+' 移动后超出循环，请增加小节或减小偏移。')
          e[0]=t;e[3]=0
        }else if(k==='stretch'||k==='duration_ms'){
          const d=k==='stretch'?seconds(e)*valueIn(v,.125,8):valueIn(v,1,180000)/1000
          const raw=r<3?.48:q[r-3].b-q[r-3].a
          e[2]=valueIn(d,Math.max(.001,raw/8),Math.min(180,raw*8))
        }else if(k==='velocity')e[1]=valueIn(v,1,150,true)
        else fail('不支持该操作。')
      }
      log.push(target+' · '+({spacing:'间隔 × ',shift_ms:'偏移 ms ',stretch:'时长 × ',duration_ms:'时长 ms ',velocity:'力度 % '})[k]+v)
    }
  }
  if(p.rows.flat().length>2400||JSON.stringify({pattern:p,pads:q}).length>62000)fail('编排超出工程容量。')
  return {pattern:p,pads:q,log}
}
if(typeof module!=='undefined')module.exports=proposeArrangement
