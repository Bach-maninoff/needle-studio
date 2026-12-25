from engine import *
from beat import beat
from assistant import propose
from http.server import ThreadingHTTPServer,BaseHTTPRequestHandler
from urllib.parse import urlsplit,parse_qs
import re,io,traceback,sys,math,mido,hashlib,socket,concurrent.futures
from contextlib import suppress
busy=set();lock=threading.Lock()
closing=False;last=time.monotonic()
pool=concurrent.futures.ThreadPoolExecutor(1)
def job(p,fn,*args):
 with lock:
  if p in busy:raise ValueError('这个项目仍在处理')
  busy.add(p)
 status(p,'等待本地分析',1)
 def go():
  try:fn(p,*args)
  except Exception as e:
   traceback.print_exc()
   err='文件无法解析，请换用本地 FLAC、WAV、M4A、AIFF 或 MP3。' if isinstance(e,subprocess.CalledProcessError) else str(e)[:180]
   status(p,'error',0,err)
  finally:busy.discard(p)
 pool.submit(go)
def project(key):
 if not re.fullmatch(r'replay|[a-f0-9]{16}',key):raise ValueError('项目无效')
 return LIB/key
def report(p):
 d=meta(p);s=read(p/'status.json',{})
 if not s:raise ValueError('未找到这个项目')
 if p not in busy and s.get('stage') not in ['ready','error']:s={'stage':'error','error':'上一次分析中断，可重新执行。'}
 return {**d,'state':s,'pads':read(p/'pads.json',[None]*8),'pattern':read(p/'beat.json'),'defaults':read(p/'defaults.json')}
def audio_request(p,args):
 d=meta(p); valid=[row['id'] for row in d['tracks']]
 a=max(0,float(args['a']));b=min(d['tracks'][0]['duration'],float(args['b']))
 speed=min(2.,max(.5,float(args.get('rate',1))))
 sel=args['ids'];assert 0<b-a<=1800 and len(sel) and set(sel)<=set(valid) and len(set(sel))==len(sel)
 out=io.BytesIO()
 if args.get('midi'):
  bpm=(d.get('bpm') or 100)*speed
  mf=mido.MidiFile(type=1,ticks_per_beat=960)
  clock=mf.add_track('Needle');clock.append(mido.MetaMessage('set_tempo',tempo=mido.bpm2tempo(bpm)))
  found=False
  for i,k in enumerate(sel):
   notes=read(p/(k+'.json'),[]);events=[];ends={}
   tr=mf.add_track(k)
   def tick(t):return round((t-a)*960*bpm/60/speed)
   for st,et,n,v in sorted(notes):
    if et<=a or st>=b:continue
    t1=max(0,tick(st)); t2=max(t1+1,tick(min(b,et)))
    if ends.get(n,-1)>t1:continue
    events.extend([(t1,1,n,v),(t2,0,n,0)]);ends[n]=t2
   prev=0
   for t,on,n,v in sorted(events):
    tr.append(mido.Message('note_on' if on else 'note_off',note=n,velocity=v,channel=i,time=t-prev));prev=t;found=True
   tr.append(mido.MetaMessage('end_of_track',time=max(0,tick(b)-prev)))
  if not found:raise ValueError('选区内没有可导出的音符')
  mf.save(file=out);return out.getvalue()
 sr=d['tracks'][0]['sampleRate'];left,right=round(a*sr),round(b*sr)
 if right<=left:raise ValueError('选区过短')
 mix=None
 for k in sel:
  x=sf.read(p/(k+'.wav'),start=left,stop=right,dtype='float32',always_2d=True)[0]
  if mix is None:mix=x
  else:mix+=x
 if speed!=1:mix=signal.resample_poly(mix,100,round(speed*100),axis=0)
 if args.get('fade',True):
  n=min(round(.005*sr),len(mix)//2)
  if n:
   w=np.sin(np.linspace(0,np.pi/2,n))[:,None]**2
   mix[:n]*=w;mix[-n:]*=w[::-1]
 peak=np.max(np.abs(mix))
 if peak>1:mix*=.98/peak
 sf.write(out,mix,sr,format='WAV',subtype='PCM_24')
 return out.getvalue()
class API(BaseHTTPRequestHandler):
 def log_message(self,*a):pass
 def send(self,data,mime='application/json'):
  if not isinstance(data,bytes):data=json.dumps(data,ensure_ascii=False).encode()
  self.send_response(200);self.send_header('Content-Type',mime);self.send_header('Content-Length',str(len(data)))
  self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff');self.send_header('Cross-Origin-Resource-Policy','same-origin')
  self.send_header('Content-Security-Policy',"default-src 'self'; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'");self.end_headers()
  self.wfile.write(data)
 def route(self,post=False):
  global last,closing
  if self.headers.get('Host')!=host or post and (self.headers.get('Origin')!='http://'+host or self.headers.get('X-Needle')!='1'):return self.send_error(403)
  url=urlsplit(self.path);key=url.path.strip('/');q=parse_qs(url.query)
  if key=='ping':last=time.monotonic();return self.send(True)
  if not post:
   if key in ['','i18n.js','app.js','assistant.js','arranger.js','style.css','index.html']:
    name=key or 'index.html';last=time.monotonic()
    data=(ROOT/name).read_bytes()
    if name=='index.html':
     # The launcher uses a new port each time, so browser storage is not shared.
     lang=read(LIB/'.language.json')
     if lang in ('en','zh'):
      data=data.replace(b'<html ',b'<html data-language="'+lang.encode()+b'" ',1)
    return self.send(data,{'.html':'text/html; charset=UTF-8','.js':'text/javascript; charset=UTF-8','.css':'text/css; charset=UTF-8'}[Path(name).suffix])
   if key=='library':
    return self.send([meta(p) for p in sorted(LIB.iterdir(),key=lambda d:d.stat().st_mtime,reverse=True) if (p/'meta.json').exists()])
   if key=='project':return self.send(report(project(q['id'][0])))
   if key=='data':
    p=project(q['id'][0]);k=q['k'][0];ext=q['ext'][0]
    if k in [t['id'] for t in meta(p)['tracks']] and ext in ('pk','json','wav'):
     f=p/(k+'.'+ext)
     if ext=='json' and not f.exists():return self.send([])
     return self.send(f.read_bytes(),{'pk':'application/octet-stream','wav':'audio/wav','json':'application/json'}[ext])
   return self.send_error(404)
  n=int(self.headers.get('Content-Length',0))
  if key=='import':
   title=Path(q['name'][0]).stem[:160]
   if n<100 or n>1024**3:raise ValueError('每次可导入 1 GB 以内的音频')
   tmp=LIB/('.incoming-'+uuid.uuid4().hex)
   h=hashlib.sha256()
   try:
    with tmp.open('wb') as f:
     while n>0:
      buf=self.rfile.read(min(n,1048576))
      if not buf:raise ValueError('文件传输中断')
      f.write(buf);h.update(buf);n-=len(buf)
    p=project(h.hexdigest()[:16]);p.mkdir(exist_ok=True)
    if not meta(p) and p not in busy:
     tmp.replace(p/'source.bin');job(p,convert,title)
    return self.send({'id':p.name})
   finally:tmp.unlink(missing_ok=True)
  if n>64000:raise ValueError('请求过大')
  args=json.loads(self.rfile.read(n))
  if key=='language':
   if args.get('language') not in ('zh','en'):raise ValueError('请求无效')
   write(LIB/'.language.json',args['language'])
   return self.send(True)
  if key=='assist':
   last=time.monotonic()
   return self.send(propose(args))
  if key=='quit':
   if busy:raise ValueError('音频仍在处理中，完成后可退出')
   closing=True;return self.send(True)
  p=project(args['id'])
  if key=='separate' and meta(p).get('kind')=='import':
   job(p,separate);return self.send(True)
  if key=='pads' and meta(p):
   assert len(args['pads'])==8;write(p/'pads.json',args['pads']);return self.send(True)
  if key=='session' and meta(p):
   if len(args['pads'])!=8 or len(args['pattern']['rows'])!=11:raise ValueError('工程格式错误')
   write(p/'pads.json',args['pads']);write(p/'beat.json',args['pattern']);return self.send(True)
  if key=='pattern' and meta(p):
   write(p/'beat.json',args['pattern']);return self.send(True)
  if key=='detail' and meta(p):
   tracks=meta(p)['tracks']
   sr=tracks[0]['sampleRate']
   start=round(max(0,args['a'])*sr);end=round(min(tracks[0]['duration'],args['b'])*sr)
   if not 8<end-start<=sr*16:raise ValueError('无效范围')
   count=min(4608,end-start)
   bins=np.linspace(0,end-start,count,endpoint=False).astype(int)
   data=[]
   for r in tracks:
    x=sf.read(p/(r['id']+'.wav'),start=start,stop=end,dtype='int16',always_2d=True)[0]
    data.append(np.stack([np.minimum.reduceat(x,bins,axis=0).min(1),np.maximum.reduceat(x,bins,axis=0).max(1)],axis=1))
   return self.send(np.asarray(data,dtype='<i2').tobytes(),'application/octet-stream')
  if key=='beat' and meta(p):
   return self.send(beat(p,args),'audio/wav')
  if key=='export':return self.send(audio_request(p,args),'audio/midi' if args.get('midi') else 'audio/wav')
  return self.send_error(404)
 def do_GET(self):
  try:self.route(self.command=='POST')
  except (BrokenPipeError,ConnectionResetError):pass
  except Exception as e:self.send({'error':str(e) or '请求无效'})
 do_POST=do_GET
if __name__=='__main__':
 if not any(LIB.glob('*/meta.json')):example()
 server=ThreadingHTTPServer(('127.0.0.1',0),API)
 server.timeout=1;host='127.0.0.1:'+str(server.server_port);url='http://'+host+'/'
 print(url,flush=True)
 if '--test' not in sys.argv:
  subprocess.run(['/usr/bin/open',url],check=False)
 try:
  while not closing and (busy or time.monotonic()-last<180):server.handle_request()
 except KeyboardInterrupt:pass
 finally:server.server_close();pool.shutdown()
