from pathlib import Path
import os,json,threading,subprocess,shutil,uuid,random,time
import numpy as np,soundfile as sf
from scipy import signal,ndimage
ROOT=Path(__file__).resolve().parent
LIB=ROOT/'Projects'
LIB.mkdir(exist_ok=True)
FF=shutil.which('ffmpeg') or '/opt/homebrew/bin/ffmpeg'
RATE=44100
def read(p,default=None):
 try:return json.loads(Path(p).read_text())
 except (FileNotFoundError,ValueError):return default
def write(p,x):
 p=Path(p); tmp=p.with_name('.'+uuid.uuid4().hex);tmp.write_text(json.dumps(x,ensure_ascii=False,separators=(',',':')));tmp.replace(p)
def status(p,stage,pct=0,error=''):
 write(p/'status.json',dict(stage=stage,pct=pct,error=error))
def meta(p):return read(p/'meta.json',{})
def peaks(p):
 x,s=sf.read(p,dtype='float32',always_2d=True)
 block=max(1,round(s/160))
 z=np.pad(x,((0,(-len(x))%block),(0,0))).reshape(-1,block*x.shape[1])
 a=np.stack([z.min(axis=1),z.max(axis=1)],axis=1)
 p.with_suffix('.pk').write_bytes(np.clip(a*32767,-32767,32767).astype('<i2').tobytes())
 return len(x)/s
def info(p,k,tag):
 f=p/(k+'.wav')
 dur=peaks(f)
 return dict(id=k,label=tag,duration=dur,sampleRate=sf.info(f).samplerate)
def tempo(x):
 x=signal.resample_poly(x[:RATE*150].mean(1),1,4)
 if len(x)<22050:return 0
 _,_,z=signal.stft(x,11025,nperseg=1024,noverlap=914)
 env=np.maximum(0,np.diff(np.log1p(abs(z)*110),axis=1)).mean(0)
 env-=env.mean()
 ac=signal.correlate(env,env,mode='full',method='fft')[len(env)-1:]
 if ac[0]<1e-6:return 0
 lags=np.arange(33,89); k=lags[np.argmax((ac[lags]+.5*ac[2*lags])*np.exp(-.2*(np.log(lags/59))**2))]
 return round(60*11025/(110*k),1)
session=None
def pitch(x,sr=RATE):
 global session
 if session is None:
  import onnxruntime as rt
  opts=rt.SessionOptions();opts.intra_op_num_threads=3;opts.inter_op_num_threads=1
  session=rt.InferenceSession(str(ROOT/'.runtime/notes.onnx'),opts,providers=['CPUExecutionProvider'])
 mono=signal.resample_poly(x.mean(1),22050,sr).astype('f')
 mx=max(abs(mono))
 if mx<.0007:return []
 mono*=min(14,.9/mx)
 length=len(mono)/22050
 mono=np.pad(mono,(3840,43844))
 results=[]
 hop=43844-7680
 for j in range(0,len(mono)-43844-3840,hop):
  row=session.run(['StatefulPartitionedCall:1','StatefulPartitionedCall:2'],{'serving_default_input_2:0':mono[j:j+43844][None,:,None]})
  results.append(np.stack([m[0,15:-15] for m in row]))
 if not results:return []
 n,on=np.concatenate(results,axis=1)
 dt=hop/(22050*results[0].shape[1])
 notes=[]
 for key in range(n.shape[1]):
  curve=ndimage.gaussian_filter1d(n[:,key],.82)
  active=ndimage.binary_closing(curve>.245,iterations=3)
  spans=np.flatnonzero(np.diff(np.r_[0,active,0]))
  att=signal.find_peaks(on[:,key],height=.5,distance=9,prominence=.13)[0]
  for start,stop in spans.reshape(-1,2):
   cuts=[start]+[int(a) for a in att if start+7<a<stop-6]+[stop]
   for a,b in zip(cuts,cuts[1:]):
    begin=max(0,a*dt-.022);end=min(length,b*dt-.01)
    if end-begin<.069 or curve[a:b].max()<.365:continue
    notes.append([round(begin,4),round(end,4),int(key+21),int(min(123,18+109*curve[a:b].mean()))])
 return sorted(notes)
def transcribe(p,k):
 if not (ROOT/'.runtime/notes.onnx').exists():
  write(p/(k+'.json'),[])
  return
 y,s=sf.read(p/(k+'.wav'),dtype='float32',always_2d=True)
 write(p/(k+'.json'),pitch(y,s))
def convert(p,title):
 status(p,'正在读入音频',3)
 cmd=[FF,'-nostdin','-y','-v','error','-protocol_whitelist','file,pipe','-format_whitelist','flac,wav,aiff,mp3,ogg,mov,mp4,m4a,3gp,3g2,mj2,aac,matroska,webm','-i',str(p/'source.bin'),'-map','0:a:0','-ac','2','-ar',str(RATE),'-t','1801','-c:a','pcm_s24le',str(p/'mix.wav')]
 subprocess.run(cmd,check=True,stderr=subprocess.PIPE,timeout=240)
 if sf.info(p/'mix.wav').duration>1800:raise ValueError('单次导入限 30 分钟，请先截短音频。')
 if sf.info(p/'mix.wav').duration<.1:raise ValueError('请导入超过 0.1 秒的音频。')
 track=info(p,'mix','原曲')
 x=sf.read(p/'mix.wav',frames=RATE*150,dtype='float32')[0]
 write(p/'meta.json',dict(id=p.name,title=title,artist='本地导入',bpm=tempo(x),tracks=[track],kind='import'))
 status(p,'正在识别原曲音符',8)
 transcribe(p,'mix')
 status(p,'ready',100)
def separate(p):
 if not (ROOT/'.runtime/torch/hub/checkpoints/5c90dfd2-34c22ccb.th').exists():
  raise ValueError('请先运行 python install_models.py 并安装分轨依赖，见 README。')
 status(p,'加载本地分轨模型',2)
 import torch,demucs.pretrained as pretrained,demucs.apply as apply
 torch.set_num_threads(5);random.seed(22)
 model=pretrained.get_model('5c90dfd2',repo=ROOT/'.runtime/torch/hub/checkpoints').eval()
 x,sr=sf.read(p/'mix.wav',dtype='float32')
 assert sr==RATE
 center=x.mean(1);mean=center.mean();std=center.std()
 if std<1e-6:raise ValueError('音频接近静音，无法分轨。')
 size=RATE*24;margin=RATE*2
 keys=list(model.sources)
 out=[sf.SoundFile(p/(k+'.partial'),mode='w',format='WAV',subtype='PCM_24',samplerate=sr,channels=2) for k in keys]
 try:
  for i in range(0,len(x),size):
   start=max(0,i-margin);end=min(i+size+margin,len(x));xx=x[start:end]
   gap=max(0,RATE*6-len(xx))
   u=torch.from_numpy(np.pad(((xx-mean)/std).T.copy(),((0,0),(0,gap))))
   with torch.inference_mode():
    y=apply.apply_model(model,u[None],shifts=0,overlap=.36,progress=False)[0].numpy()*std+mean/len(out)
   y=y[:,:,i-start:i-start+min(size,len(x)-i)]
   for t,q in zip(out,y):t.write(q.T)
   status(p,'正在分离六个声部',round(4+70*min(i+size,len(x))/len(x)))
 finally:
  for f in out:f.close()
 tags={'guitar':'吉他','piano':'钢琴','drums':'鼓组','bass':'低音','vocals':'人声','other':'其他乐器'}
 m=meta(p);m['tracks']=m['tracks'][:1]
 for k in ['guitar','bass','other','piano','vocals','drums']:
  (p/(k+'.partial')).replace(p/(k+'.wav'))
  m['tracks'].append(info(p,k,tags[k]))
 write(p/'meta.json',m)
 for j,k in enumerate(['guitar','bass','other','piano','vocals']):
  status(p,'正在识别'+tags[k]+'音符',75+5*j)
  transcribe(p,k)
 write(p/'drums.json',[])
 status(p,'ready',100)
def example():
 """Generate a playable four-bar practice project without third-party recordings."""
 from beat import drum
 p=LIB/'replay'
 p.mkdir(exist_ok=True)
 bpm=96;tick=60/bpm;frames=round(16*tick*RATE)
 tracks=[];mix=np.zeros((frames,2));allnotes=[]
 instruments=[('guitar','拨弦'),('bass','低音'),('organ','电键盘'),('drums','鼓组')]
 for name,label in instruments:
  audio=np.zeros_like(mix);notes=[]
  def note(at,n,length,gain,pan=0):
   i=round(at*tick*RATE);count=min(frames-i,round(length*tick*RATE))
   t=np.arange(count)/RATE;w=2*np.pi*440*2**((n-69)/12)*t
   if name=='guitar':v=(np.sin(w)+.29*np.sin(2*w)+.18*np.sin(3*w))*np.exp(-5*t)
   elif name=='bass':v=np.sin(w)+.23*np.sin(2*w)
   else:v=(np.sin(w+.65*np.sin(2*w)*np.exp(-4*t))+.16*np.sin(3*w))*np.exp(-1.4*t)
   env=np.minimum(1,t/.005)*np.minimum(1,t[::-1]/.035)
   audio[i:i+count]+=gain*(env*v)[:,None]*np.array([1-pan,1+pan])
   notes.append([round(i/RATE,4),round((i+count)/RATE,4),n,82])
  for j,root in enumerate([38,43,36,41]):
   a=j*4
   if name=='guitar':
    for off,n in zip([.48,1.22,1.77,2.46,3.36],[[69,72,76,74,69],[71,74,77,76,74],[67,71,74,76,71],[69,72,76,72,67]][j]):
     note(a+off,n,.56,.19,.16)
   elif name=='bass':
    for off,n,d in [(0,root,1.27),(1.55,root+7,.34),(2.25,root+12,.64),(3.5,root+7,.35)]:note(a+off,n,d,.19)
   elif name=='organ':
    for n in [[53,57,60,64],[53,59,62,67],[52,55,59,62],[52,57,60,65]][j]:
     note(a,n,1.35,.057,-.23);note(a+1.78,n,1.8,.046,-.23)
   else:
    for k,hits in enumerate([[0,1.52,2.3],[1,3],np.arange(0,4,.5)]):
     for off in hits:
      i=round((a+off)*tick*RATE);x=drum(k)[:frames-i]
      audio[i:i+len(x)]+=x*[.38,.31,.23][k]
  sf.write(p/(name+'.wav'),audio,RATE,subtype='PCM_24')
  tracks.append(info(p,name,label));write(p/(name+'.json'),sorted(notes))
  mix+=audio;allnotes.extend(notes)
 sf.write(p/'mix.wav',mix*.8,RATE,subtype='PCM_24')
 tracks.insert(0,info(p,'mix','总混音'));write(p/'mix.json',sorted(allnotes))
 write(p/'meta.json',dict(id=p.name,title='After Hours',artist='NEEDLE · 合成练习曲',kind='demo',bpm=bpm,tracks=tracks))
 write(p/'pads.json',[dict(a=i*2*tick,b=(i+1)*2*tick,ids=['guitar','organ','bass'],st=0,focus='guitar') for i in range(8)])
 rows=[[] for _ in range(11)]
 for i,beats in enumerate([[0,1.5,2.25,4,5.75,6.5],[1,3,5,7],[j*.5 for j in range(16)],[0],[],[2],[],[4],[],[],[6]]):
  rows[i]=[[x,100 if x==int(x) else 74,0,1] for x in beats]
 write(p/'beat.json',dict(version=2,bpm=bpm,bars=2,snap=0,swing=54,sync=True,vol=[76,63,42]+[78]*8,rows=rows))
 status(p,'ready',100)
