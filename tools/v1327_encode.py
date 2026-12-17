"""CPU-only 2-second A/Bs from existing PNGs. Original MP4 remains immutable."""
from pathlib import Path
import subprocess as sp,json,hashlib
import numpy as np
from PIL import Image,ImageDraw
root=Path('out/v1327-encode');root.mkdir(exist_ok=True,parents=True)
movie=Path('out/v1326/yuanmingyuan-v1326-4k.mp4')
def run(args):
 if args[-1] != '-' and Path(args[-1]).is_file() and Path(args[-1]).stat().st_size>1000:return
 if 'libx264' in args and '-filter_complex' not in args:args=args[:-1]+['-vf','scale=out_color_matrix=bt709,format=yuv420p']+args[-1:]
 sp.run(['ffmpeg','-nostdin','-v','error','-y',*args],check=True)
enc=['-c:v','libx264','-preset','slow','-crf','16','-threads','8','-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-movflags','+faststart']
for shot,offset in [(4,1596),(5,1806)]:
 print('START',shot,flush=True)
 source=f'out/v1326/3840/{shot}/%04d.png'
 run(['-framerate','24','-start_number','150','-i',source,'-frames:v','48',*enc,str(root/f'{shot}-source-crf16.mp4')])
 run(['-ss',str((offset+150)/24),'-i',str(movie),'-an','-frames:v','48',*enc,str(root/f'{shot}-old-delivery.mp4')])
 if shot==4:
  p=sp.Popen(['ffmpeg','-nostdin','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s','3840x2160','-r','24','-i','-','-vf','scale=out_color_matrix=bt709,format=yuv420p',*enc,str(root/'4-legacy-grade-crf16.mp4')],stdin=sp.PIPE)
  black=30+76*np.exp(-np.linspace(0,1,2160,dtype='f')[:,None,None]*4.1)
  for f in range(150,198):
   a=np.array(Image.open(f'out/v1326/3840/4/{f:04}.png')).astype('f')
   p.stdin.write(np.clip((a-black)*235/(235-black),0,255).astype('uint8').tobytes())
  p.stdin.close();assert p.wait()==0
  left=root/'4-legacy-grade-crf16.mp4'
 else:left=root/'5-old-delivery.mp4'
 run(['-i',str(left),'-i',str(root/f'{shot}-source-crf16.mp4'),'-filter_complex','[0:v]scale=1920:1080[a];[1:v]scale=1920:1080[b];[a][b]hstack,scale=out_color_matrix=bt709,format=yuv420p[v]','-map','[v]',*enc,str(root/f'{shot}-compare.mp4')])
 for label,path in [('old',left),('new',root/f'{shot}-source-crf16.mp4')]:
  run(['-ss','0.75','-i',str(path),'-frames:v','1',str(root/f'{shot}-{label}.png')])
 a=Image.open(root/f'{shot}-old.png');b=Image.open(root/f'{shot}-new.png')
 sheet=Image.new('RGB',(1920,565),'#202020');sheet.paste(a.resize((960,540)),(0,25));sheet.paste(b.resize((960,540)),(960,25));ImageDraw.Draw(sheet).text((8,5),f'Shot {shot} | LEFT: legacy grade' if shot==4 else 'Shot 5 | LEFT: old delivery (already compressed)',fill='white');ImageDraw.Draw(sheet).text((968,5),'RIGHT: source PNG, software x264 CRF16',fill='white');sheet.save(root/f'{shot}-compare.jpg',quality=95)
 run(['-i',str(root/f'{shot}-source-crf16.mp4'),'-f','null','-'])
 print('DONE',shot,flush=True)
val={}
for p in root.glob('*.mp4'):
 info=json.loads(sp.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=width,height,nb_frames,duration','-of','json',str(p)]))['streams'][0]
 assert info['nb_frames']=='48' and float(info['duration'])==2
 val[p.name]={**info,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
(root/'validation.json').write_text(json.dumps(val,indent=2))
(root/'index.html').write_text('<!doctype html><meta charset="utf-8"><title>V13.27 编码/调色对照</title><style>body{max-width:1400px;margin:30px auto;background:#222;color:#eee;font:18px/1.7 system-ui}video,img{width:100%}</style><h1>已有PNG：2秒CPU编码对照</h1><p>4：左旧压暗、右取消压暗，同一编码器。5：左原MP4解码后重编、右直接由PNG编码；左侧仅用于观看，精确编码损失以原MP4对源PNG的测量为准。软件x264 slow CRF16，无渲染任务。</p>'+''.join(f'<h2>镜头{s}</h2><video controls src="{s}-compare.mp4"></video><img src="{s}-compare.jpg">' for s in (4,5)))
(root/'complete.done').touch()
