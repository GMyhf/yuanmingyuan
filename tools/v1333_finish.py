"""Package actor stills and two-second motion tests without replacing the film."""
from pathlib import Path
import json,hashlib,subprocess as sp
from PIL import Image,ImageDraw
r=Path('out/v1333-review');r.mkdir(exist_ok=True);static=Path('out/v1333-final');motion=Path('out/v1333-motion')
assert (static/'collected').exists() and (motion/'collected').exists()
plan=json.loads((motion/'plan.json').read_text());manifest={};sections=[];videos={}
enc=['-c:v','libx264','-preset','slow','-crf','16','-threads','6','-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-movflags','+faststart']
def run(args):sp.run(['ffmpeg','-nostdin','-v','error','-y',*args],check=True)
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
labels={16:'舟行船夫',13:'穿廊人物'}
for s,f,before,box in [(16,168,Path('out/v1331-refined/3840/16/0168.png'),(0,950,1200,2050)),(13,180,Path('out/v1333-baseline/3840/13/0180.png'),(1550,650,2450,1700))]:
 after=static/f'3840/{s}/{f:04}.png';ims=[Image.open(before),Image.open(after)];w,h=box[2]-box[0],box[3]-box[1];sheet=Image.new('RGB',(2*w,h+26),'#181818');d=ImageDraw.Draw(sheet)
 for i,im in enumerate(ims):
  sheet.paste(im.crop(box),(i*w,26));d.text((i*w+6,5),'V13.31 baseline' if i==0 else 'V13.33 candidate',fill='white')
 sheet.save(r/f'{s}-4k-detail.png');ims[1].resize((1600,900)).save(r/f'{s}-overview.jpg',quality=95)
 sections.append(f'<section><h2>{labels[s]} · 4K静帧</h2><img src="{s}-overview.jpg"><p><a href="{s}-4k-detail.png">原像素人物局部：左V13.31，右本轮</a> · <a href="../v1333-final/3840/{s}/{f:04}.png">4K原图</a></p></section>')
for p in static.glob('3840/*/*.png'):
 if not p.stem.isdigit():continue
 im=Image.open(p);assert im.size==(3840,2160);im.verify();manifest[str(p)]=sha(p)
for k,frames in plan['plan'].items():
 s=int(k);assert frames==list(range(frames[0],frames[0]+48))
 for f in frames:
  p=motion/f'1920/{s}/{f:04}.png';im=Image.open(p);assert im.size==(1920,1080);im.verify();manifest[str(p)]=sha(p)
 for mode,src in [('before',f'out/v1330-film/3840/{s}/%04d.png'),('after',str(motion/f'1920/{s}/%04d.png'))]:
  run(['-framerate','24','-start_number',str(frames[0]),'-i',src,'-frames:v','48','-vf','scale=1920:1080:flags=lanczos:out_color_matrix=bt709,setsar=1',*enc,str(r/f'{s}-{mode}.mp4')])
 run(['-i',str(r/f'{s}-before.mp4'),'-i',str(r/f'{s}-after.mp4'),'-filter_complex','[0:v][1:v]hstack,setsar=1[v]','-map','[v]',*enc,str(r/f'{s}-compare.mp4')])
 x,y,w,h=(0,430,620,610) if s==16 else (840,440,320,350)
 run(['-framerate','24','-start_number',str(frames[0]),'-i',f'out/v1330-film/3840/{s}/%04d.png','-framerate','24','-start_number',str(frames[0]),'-i',str(motion/f'1920/{s}/%04d.png'),'-filter_complex',f'[0:v]scale=1920:1080:flags=lanczos,crop={w}:{h}:{x}:{y}[a];[1:v]crop={w}:{h}:{x}:{y}[b];[a][b]hstack,setsar=1[v]','-map','[v]','-frames:v','48',*enc,str(r/f'{s}-people.mp4')])
 contact=Image.new('RGB',(w*3,(h+24)*2),'#181818');draw=ImageDraw.Draw(contact)
 for i,ix in enumerate([0,9,18,28,38,47]):
  f=frames[ix];im=Image.open(motion/f'1920/{s}/{f:04}.png').crop((x,y,x+w,y+h));xx=i%3*w;yy=i//3*(h+24);contact.paste(im,(xx,yy+24));draw.text((xx+5,yy+5),f'frame {f}',fill='white')
 contact.save(r/f'{s}-motion-poses.jpg',quality=96)
 sections.append(f'<section><h2>{labels[s]} · 两秒动态</h2><video controls loop preload="metadata" src="{s}-compare.mp4"></video><p>左：已发布V13.30对应原段；右：本轮1080p候选。帧号 {frames[0]}–{frames[-1]}，24fps，静音。静帧另提供V13.31同场景基准；动态包含此前已做的树木/握杆修订，并非只改变一个变量。</p><details><summary>人物局部与姿态检查</summary><video controls loop preload="metadata" src="{s}-people.mp4"></video><img src="{s}-motion-poses.jpg"></details></section>');print('PACKAGED_SHOT',s,flush=True)
(r/'sequence.txt').write_text("file '13-compare.mp4'\nfile '16-compare.mp4'\n")
run(['-f','concat','-safe','0','-i',str(r/'sequence.txt'),'-c','copy',str(r/'V13.33-people-compare.mp4')])
for p in r.glob('*.mp4'):
 run(['-xerror','-i',str(p),'-f','null','-'])
 info=json.loads(sp.check_output(['ffprobe','-v','error','-count_frames','-select_streams','v:0','-show_entries','stream=width,height,nb_read_frames,duration,r_frame_rate','-of','json',str(p)]))['streams'][0];n=96 if p.name=='V13.33-people-compare.mp4' else 48
 assert int(info['nb_read_frames'])==n and float(info['duration'])==n/24 and info['r_frame_rate']=='24/1';videos[p.name]={**info,'sha256':sha(p)}
(r/'validation.json').write_text(json.dumps({'source_manifest':manifest,'videos':videos,'technical_validation':'passed','human_visual_acceptance':'not_recorded','full_film_render_started':False},indent=2))
sections.append('<section><h2>补充姿态与检查记录</h2><p><a href="../v1333-final/3840/16/0144.png">船夫另一姿态4K</a> · <a href="../v1333-final/3840/13/0150.png">穿廊另一姿态4K</a> · <a href="16-all-poses.jpg">船夫48帧姿态表</a> · <a href="13-all-poses.jpg">穿廊48帧姿态表</a></p><p><a href="review-decisions.json">结论与剩余项</a> · <a href="dispatch-summary.json">唯一输出与三机分工</a> · <a href="completion-check.json">最终进程/原片检查</a> · <a href="../v1333-watch-v2/watch.log">独立20/60秒复查记录</a></p></section>')
(r/'index.html').write_text('''<!doctype html><html lang="zh"><meta charset="utf-8"><title>V13.33 人物专项</title><style>body{max-width:1700px;margin:30px auto;padding:20px;background:#191d20;color:#eee;font:17px/1.8 system-ui}a{color:#a5d9ff}video,img{max-width:100%;display:block;margin:12px 0}section{border-top:1px solid #555;margin:24px 0;padding:20px 0}details{padding:12px;background:#292f32}</style><h1>人物专项：船夫与穿廊人物</h1><p>4张4K静帧、两段各2秒1080p动态。连续衣身/袖面、贴合饰边、固定纹理、头颈与发套调整，保留握杆约束并检查步态接地。人物仍为程序化造型，未作为电影级写实或全片视觉验收通过。服装类型沿用项目表现，不新增历史考证结论。</p><p><a href="../../docs/V1333_PEOPLE_REVIEW.md">修改、结论与限制</a> · <a href="validation.json">技术校验</a> · <a href="../v1333-audit/geometry-motion-v3.json">握杆/脚底/固定纹理检查</a> · <a href="../v1333-audit/ripple-compatibility.json">入水涟漪检查</a></p><label>播放速度 <select onchange="document.querySelectorAll('video').forEach(v=>v.playbackRate=Number(this.value))"><option value="1">正常</option><option value="0.5">半速</option><option value="0.25">四分之一速</option></select></label><h2>四秒并排总览</h2><video controls preload="metadata" src="V13.33-people-compare.mp4"></video>'''+''.join(sections)+'</html>');print('REVIEW_READY',len(manifest),len(videos),flush=True)
