"""Review-only packaging; never assembles or publishes the full film."""
from pathlib import Path
import subprocess as sp,json,hashlib
import numpy as np
from PIL import Image,ImageDraw
r=Path('out/v1327-review');r.mkdir(exist_ok=True)
static=Path('out/v1327-final');motion=Path('out/v1327-motion')
assert (static/'collected').exists() and (motion/'collected').exists()
plan=json.loads((motion/'plan.json').read_text())
enc=['-c:v','libx264','-preset','slow','-crf','16','-threads','6','-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-movflags','+faststart']
def run(args):sp.run(['ffmpeg','-nostdin','-v','error','-y',*args],check=True)
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
labels={11:'片尾鸟瞰',4:'蓬岛瑶台',91:'书屋',13:'穿廊',16:'舟行福海'}
frames={11:150,4:168,91:168,13:54,16:168}
rows=[];man={};valid={}
for shot in labels:
 f=frames[shot];old=Path(f'out/v1326/3840/{shot}/{f:04}.png');new=static/'3840'/str(shot)/f'{f:04}.png'
 before=Image.open(old).convert('RGB');after=Image.open(new).convert('RGB');assert after.size==(3840,2160)
 board=Image.new('RGB',(1920,565),'#202020')
 for j,img in enumerate((before,after)):board.paste(img.resize((960,540)),(960*j,25))
 ImageDraw.Draw(board).text((8,5),f'Shot {shot} / frame {f} | BEFORE (source PNG)',fill='white');ImageDraw.Draw(board).text((968,5),'AFTER (review candidate; not approved)',fill='white')
 board.save(r/f'{shot}-still.jpg',quality=95)
 after.resize((1280,720)).save(r/f'{shot}-after.jpg',quality=95)
 fs=plan['plan'][str(shot)];assert len(fs)==48
 image_files=[motion/'1280'/str(shot)/f'{n:04}.png' for n in fs]
 assert all(p.exists() for p in image_files)
 hashes=[sha(p) for p in image_files];assert len(set(hashes))==48,(shot,'duplicate source frames')
 for p,h in zip(image_files,hashes):man[str(p)]=h
 for label,source in [('before',f'out/v1326/3840/{shot}/%04d.png'),('after',f'out/v1327-motion/1280/{shot}/%04d.png')]:
  run(['-framerate','24','-start_number',str(fs[0]),'-i',source,'-frames:v','48','-vf','scale=1280:720:out_color_matrix=bt709,format=yuv420p',*enc,str(r/f'{shot}-{label}.mp4')])
 run(['-i',str(r/f'{shot}-before.mp4'),'-i',str(r/f'{shot}-after.mp4'),'-filter_complex','[0:v]scale=960:540[a];[1:v]scale=960:540[b];[a][b]hstack,scale=out_color_matrix=bt709,format=yuv420p[v]','-map','[v]',*enc,str(r/f'{shot}-compare.mp4')])
 contact=Image.new('RGB',(1920,750),'#202020')
 for j,n in enumerate([fs[0],fs[9],fs[18],fs[28],fs[38],fs[-1]]):
  img=Image.open(motion/'1280'/str(shot)/f'{n:04}.png');x=j%3*640;y=j//3*375
  contact.paste(img.resize((640,360)),(x,y+15));ImageDraw.Draw(contact).text((x+6,y),f'Shot {shot} frame {n}',fill='white')
 contact.save(r/f'{shot}-motion.jpg',quality=93)
 # Temporal deltas are diagnostic only, not a visual pass criterion.
 means=[];last=None
 for p in image_files:
  a=np.array(Image.open(p).resize((320,180))).astype('f')
  if last is not None:means.append(float(np.abs(a-last).mean()))
  last=a
 rows.append({'shot':shot,'frames':fs,'temporal_mean_rgb_delta':float(np.mean(means)),'temporal_max_rgb_delta':max(means),'visual_acceptance':'pending_user_review'})
 print('PACKAGED',shot,flush=True)
# Ten-second strip for convenient first review, each comparison stays exactly two seconds.
(r/'concat.txt').write_text(''.join(f"file '{s}-compare.mp4'\n" for s in labels))
run(['-f','concat','-safe','0','-i',str(r/'concat.txt'),'-c','copy',str(r/'V13.27-five-shots-review.mp4')])
for p in r.glob('*.mp4'):
 run(['-xerror','-i',str(p),'-f','null','-'])
 stream=json.loads(sp.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=width,height,nb_frames,duration,r_frame_rate','-of','json',str(p)]))['streams'][0]
 expected=240 if p.name.startswith('V13.27') else 144 if p.name=='Dashuifa-junction-candidate.mp4' else 48
 assert int(stream['nb_frames'])==expected and float(stream['duration'])==expected/24
 valid[p.name]={**stream,'sha256':sha(p)}
(r/'validation.json').write_text(json.dumps({'videos':valid,'motion':rows,'technical_validation':'passed','human_visual_acceptance':'pending','full_film_render_authorized_after_visual_acceptance_only':True},ensure_ascii=False,indent=2))
(r/'manifest.json').write_text(json.dumps(man,indent=2))
(r/'index.html').write_text('''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>V13.27 五镜头视觉验收</title><style>body{font:17px/1.7 system-ui;background:#f2efe6;color:#27352e;max-width:1500px;margin:32px auto;padding:20px}video,img{width:100%;display:block;margin:12px 0}section{padding:24px 0;border-top:1px solid #bbb}a{color:#176277}</style><h1>V13.27 · 五镜头样片验收</h1><p>仅样片，尚未人工验收，不是新正片。左：V13.26源帧；右：本轮修订。静帧4K/64采样；动态1280×720/32采样，各48帧、24fps、2秒。片尾与舟行调整了机位；片尾避免露出未完成的地形边缘，舟行保留船夫入画。无音轨。</p><p><a href="../v1327-encode/index.html">CPU调色/编码对照</a> · <a href="dashuifa.html">大水法候选与衔接</a> · <a href="validation.json">技术校验与待验收状态</a> · <a href="../../docs/V1327_CHANGES.md">修改记录</a></p><h2>10秒快速对照：片尾 → 蓬岛 → 书屋 → 穿廊 → 舟行</h2><video controls preload="metadata" src="V13.27-five-shots-review.mp4"></video><p>穿廊原“水池”中的53片custom是WebGL树根接触阴影片，已移除错误的物理面片，树木位置与真实水面保留。书屋挂画为API生成的陈设示意，不作为历史原陈设证据。片尾树冠和人物仍有简化造型，需重点检查。动态检查请播放各段原速视频，不以静帧或像素差替代人工判断。</p>'''+''.join(f'<section><h2>{s} · {label}</h2><img loading="lazy" src="{s}-still.jpg"><video controls loop preload="metadata" src="{s}-compare.mp4"></video><p><a href="{s}-after.mp4">修订原速视频</a> · <a href="{s}-motion.jpg">连续时点检查图</a> · <a href="../v1327-final/3840/{s}/{frames[s]:04}.png">4K静帧</a></p></section>' for s,label in labels.items())+'</html>')
(r/'complete.done').touch()
