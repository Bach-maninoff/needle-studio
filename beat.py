import numpy as np,soundfile as sf,io,json,functools
from scipy import signal
sr=44100
def low(x,hz,kind='lowpass'):
 return signal.sosfilt(signal.butter(2,hz,btype=kind,fs=sr,output='sos'),x,axis=0)
@functools.lru_cache(maxsize=3)
def drum(k):
 rng=np.random.default_rng(4592+k)
 t=np.arange(int(sr*.48))/sr
 noise=rng.normal(0,1,len(t))
 if k==0:
  x=np.sin(2*np.pi*(48*t+1.06*(1-np.exp(-65*t))+.75*(1-np.exp(-12*t))))*np.exp(-10*t)
  x+=low(noise,2900)*np.exp(-180*t)*.52
  x=1.05*np.tanh(1.53*x)*np.minimum(1,t/.0015)
 if k==1:
  x=.66*np.sin(2*np.pi*(182*t+.59*(1-np.exp(-80*t))))*np.exp(-24*t)
  x+=.26*np.sin(2*np.pi*339*t)*np.exp(-39*t)
  x+=.56*low(low(noise,8500),1240,'highpass')*np.exp(-24*t)
  x=np.tanh(1.64*x)*.85
 if k==2:
  x=low(noise,6400,'highpass')
  x=low((x+.42*np.sin(2*np.pi*8043*t)+.26*np.sin(2*np.pi*6961*t)),13100)*np.exp(-55*t)*.40
 x[-400:]*=np.linspace(1,0,400)
 return x[:,None]
def beat(p,args):
 spec=args['pattern']; pads=args['pads']
 bpm=min(175,max(55,float(spec['bpm'])));swing=min(.7,max(.5,float(spec['swing'])/100));bars=int(args.get('bars',2));assert bars in [2,4,8,16]
 length=round(sr*480/bpm);step=length/32
 out=np.zeros((length,2))
 def place(idx,x):
  i=round((idx+(2*swing-1)*(idx%2))*step)
  n=min(length-i,len(x));out[i:i+n]+=x[:n]
  if n<len(x):out[:len(x)-n]+=x[n:]
 pats=spec['rows'];assert len(pats)==11 and len(pads)==8
 for r,pattern in enumerate(pats):
  assert len(pattern)==32
  if not any(pattern) or r>=3 and not pads[r-3]:continue
  gain=max(0,min(1.5,float(spec['vol'][r])/100))
  if not gain:continue
  if r<3:y=drum(r)
  else:
   q=pads[r-3];start=max(0,q['a']);end=min(q['b'],start+length/sr*2);speed=2**(min(12,max(-12,q['st']))/12)
   y=None
   for k in set(q['ids']):
    assert k in ('mix','bass','guitar','mallet','organ','piano','vocals','drums','other')
    with sf.SoundFile(p/(k+'.wav')) as f:
     f.seek(round(start*f.samplerate))
     val=f.read(round((end-start)*f.samplerate),dtype='float32',always_2d=True)
     fs=f.samplerate
    y=val if y is None else y+val
   if y is None or len(y)<10:continue
   beats=np.clip(round(len(y)/fs*(args.get('sourceBpm') or bpm)*4/60),1,32)
   target=round(step*beats/speed) if spec.get('sync') else round(len(y)*sr/fs/speed)
   if target>length:y=y[:max(8,round(len(y)*length/target))]
   y=signal.resample(y,min(target,length),axis=0)
   y*=min(9,.142/max(.001,np.sqrt(np.mean(y*y))))
   n=min(round(sr*.005),len(y)//2)
   if n:y[:n]*=np.linspace(0,1,n)[:,None];y[-n:]*=np.linspace(1,0,n)[:,None]
   if args.get('hit')==r:
    buf=io.BytesIO()
    sf.write(buf,np.tanh(y*1.1)*.87,sr,format='WAV',subtype='PCM_24')
    return buf.getvalue()
  for j,v in enumerate(pattern):
   if v:place(j,y*gain*(1 if v==1 else .57))
 out=np.tanh(out*1.1)*.87
 buf=io.BytesIO()
 sf.write(buf,np.tile(out,(bars//2,1)),sr,format='WAV',subtype='PCM_24')
 return buf.getvalue()
