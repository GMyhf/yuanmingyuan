"""Two-shot A/Bs plus a 20-second editorial sequence; never a full-film assembly."""
from pathlib import Path
import json,hashlib,subprocess as sp,re,collections
from PIL import Image,ImageDraw
import numpy as np
r=Path('out/v1328-review');r.mkdir(exist_ok=True)
static=Path('out/v1328-final');motion=Path('out/v1328-motion')
assert (static/'collected').exists() and (motion/'collected').exists()
plan=json.loads((motion/'plan.json').read_text())
enc=['-c:v','libx264','-preset','slow','-crf','16','-threads','6','-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-movflags','+faststart']
def run(args):sp.run(['ffmpeg','-nostdin','-v','error','-y',*args],check=True)
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
manifest={};temporal=[]
for shot in (11,91):
 fs=plan['plan'][str(shot)];assert len(fs)==48
 paths=[motion/'1280'/str(shot)/f'{f:04}.png' for f in fs]
 hashes=[sha(p) for p in paths];assert len(set(hashes))==48
 for p,h in zip(paths,hashes):manifest[str(p)]=h
 for name,source in [('before',f'out/v1327-motion/1280/{shot}/%04d.png'),('after',f'out/v1328-motion/1280/{shot}/%04d.png')]:
  run(['-framerate','24','-start_number',str(fs[0]),'-i',source,'-frames:v','48','-vf','scale=1280:720:out_color_matrix=bt709,format=yuv420p',*enc,str(r/f'{shot}-{name}.mp4')])
 run(['-i',str(r/f'{shot}-before.mp4'),'-i',str(r/f'{shot}-after.mp4'),'-filter_complex','[0:v]scale=960:540[a];[1:v]scale=960:540[b];[a][b]hstack,scale=out_color_matrix=bt709,format=yuv420p[v]','-map','[v]',*enc,str(r/f'{shot}-compare.mp4')])
 sheet=Image.new('RGB',(1920,750),'#202020')
 for j,k in enumerate([0,9,18,28,38,47]):
  x=j%3*640;y=j//3*375;im=Image.open(paths[k]);sheet.paste(im.resize((640,360)),(x,y+15));ImageDraw.Draw(sheet).text((x+5,y),f'Shot {shot}, frame {fs[k]}',fill='white')
 sheet.save(r/f'{shot}-motion.jpg',quality=94)
 arrays=[np.array(Image.open(p).resize((320,180))).astype('f') for p in paths]
 delta=[float(np.abs(b-a).mean()) for a,b in zip(arrays,arrays[1:])]
 temporal.append({'shot':shot,'mean_rgb_delta':float(np.mean(delta)),'max_rgb_delta':max(delta),'meaning':'diagnostic only; not a flicker pass'})
 print('MOTION_PACKAGED',shot,flush=True)
for shot,f in [(11,150),(91,54),(91,168)]:
 old=Path(f'out/v1327-final/3840/{shot}/{f:04}.png')
 label='V13.27'
 if not old.exists():old=Path(f'out/v1326/3840/{shot}/{f:04}.png');label='V13.26'
 new=static/'3840'/str(shot)/f'{f:04}.png';im=Image.open(new);assert im.size==(3840,2160)
 manifest[str(new)]=sha(new)
 board=Image.new('RGB',(1920,565),'#202020')
 board.paste(Image.open(old).resize((960,540)),(0,25));board.paste(im.resize((960,540)),(960,25))
 ImageDraw.Draw(board).text((8,5),f'Shot {shot} / {f} | {label}',fill='white');ImageDraw.Draw(board).text((968,5),'V13.28 candidate',fill='white');board.save(r/f'{shot}-{f}-still.jpg',quality=95)
# Clean source-derived clips for unchanged contextual shots. No old captions or audio.
segments=[('9','Dashuifa wide candidate','out/v1327-review/dashuifa-candidate-wide.mp4'),('8','Haiyan',None),('17','Zodiac',None),('13','Corridor','out/v1327-review/13-after.mp4'),('91','Study',str(r/'91-after.mp4')),('92','Desk close-up',None),('16','Boat','out/v1327-review/16-after.mp4'),('4','Islands','out/v1327-review/4-after.mp4'),('5','Fanghu',None),('11','Aerial ending',str(r/'11-after.mp4'))]
selection=[]
for shot,name,video in segments:
 out=r/f'sequence-{shot}.mp4'
 if video:inputs=['-i',video]
 else:inputs=['-framerate','24','-start_number','150','-i',f'out/v1326/3840/{shot}/%04d.png']
 run([*inputs,'-an','-frames:v','48','-vf','scale=1280:720:out_color_matrix=bt709,setsar=1,format=yuv420p',*enc,str(out)])
 selection.append({'shot':shot,'label':name,'source':video or f'out/v1326/3840/{shot}/0150–0197.png','preview_duration':2,'user_acceptance':'pending' if shot in ('11','91','9') else 'not recorded; retained for context'})
(r/'sequence.txt').write_text(''.join(f"file 'sequence-{s}.mp4'\n" for s,_,_ in segments))
run(['-f','concat','-safe','0','-i',str(r/'sequence.txt'),'-c','copy',str(r/'V13.28-sequence-preview.mp4')])
(r/'compare.txt').write_text("file '11-compare.mp4'\nfile '91-compare.mp4'\n")
run(['-f','concat','-safe','0','-i',str(r/'compare.txt'),'-c','copy',str(r/'V13.28-two-shots-compare.mp4')])
valid={}
for p in r.glob('*.mp4'):
 run(['-xerror','-i',str(p),'-f','null','-'])
 info=json.loads(sp.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=width,height,nb_frames,duration,r_frame_rate','-of','json',str(p)]))['streams'][0]
 n=480 if p.name=='V13.28-sequence-preview.mp4' else 96 if p.name=='V13.28-two-shots-compare.mp4' else 48
 assert int(info['nb_frames'])==n and float(info['duration'])==n/24
 valid[p.name]={**info,'sha256':sha(p)}
(r/'validation.json').write_text(json.dumps({'videos':valid,'source_manifest':manifest,'temporal':temporal,'technical_validation':'passed','human_visual_acceptance':'pending','full_film_render_started':False},indent=2))
(r/'selection.json').write_text(json.dumps(selection,ensure_ascii=False,indent=2))
(r/'index.html').write_text('''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>V13.28 二次视觉修订</title><style>body{max-width:1500px;margin:30px auto;padding:24px;background:#f2efe6;color:#263c33;font:18px/1.8 system-ui}video,img{width:100%;display:block;margin:16px 0}a{color:#176277}section{padding:20px 0;border-top:1px solid #bcc}</style><h1>V13.28 · 片尾与书屋二次修订</h1><p>仅评审样片，尚未人工验收，未重渲或发布全片。新增三张4K静帧，两段各2秒/24fps/720p动态。</p><h2>20秒连贯性检查</h2><video controls preload="metadata" src="V13.28-sequence-preview.mp4"></video><p>顺序：大水法候选 → 海晏堂 → 十二辰 → 穿廊 → 书屋 → 案头 → 舟行 → 蓬岛 → 方壶 → 片尾。每段2秒，静音，直接切换；用于检查景别、材质和曝光关系，不代表正式节奏或解说匹配。大水法仍是待审候选；案头92保留旧版供相邻镜头一致性检查。</p><h2>4秒修改前后对照</h2><video controls preload="metadata" src="V13.28-two-shots-compare.mp4"></video><p>左V13.27，右V13.28：先片尾、后书屋。片尾使用共享的细节树模型与渐变分布，书屋重做书册、毛笔、木材与灯光。树木不是历史树种调查结果，书屋画作仍是生成式艺术陈设。</p><p><a href="validation.json">校验</a> · <a href="selection.json">片段来源</a> · <a href="../../docs/V1328_CHANGES.md">修改与审查记录</a></p>'''+''.join(f'<section><h2>{name}</h2><img loading="lazy" src="{shot}-{f}-still.jpg"><p><a href="../v1328-final/3840/{shot}/{f:04}.png">4K原图</a></p></section>' for shot,f,name in [(11,150,'片尾鸟瞰'),(91,54,'书屋较宽机位'),(91,168,'书屋较近机位')])+''.join(f'<section><h2>{name} · 动态检查</h2><video controls loop preload="metadata" src="{shot}-compare.mp4"></video><a href="{shot}-motion.jpg">六帧检查图</a></section>' for shot,name in [(11,'片尾'),(91,'书屋')])+'</html>')
(r/'complete.done').touch();print('REVIEW_READY',flush=True)
