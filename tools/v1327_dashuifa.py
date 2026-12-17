"""Candidate junction only. No claim of historical or user visual acceptance."""
from pathlib import Path
import subprocess as sp,json,hashlib
r=Path('out/v1327-review');r.mkdir(exist_ok=True)
old='out/v1326/yuanmingyuan-v1326-4k.mp4';candidate='out/v1213/Dashuifa-V12.13-4K.mp4'
enc=['-c:v','libx264','-preset','slow','-crf','16','-threads','6','-pix_fmt','yuv420p','-movflags','+faststart']
def run(a):sp.run(['ffmpeg','-nostdin','-v','error','-y',*a],check=True)
for name,src,t in [('ruins',old,0),('candidate-wide',candidate,0),('haiyan',old,14)]:
 run(['-ss',str(t),'-i',src,'-an','-frames:v','48','-vf','scale=1920:1080:out_color_matrix=bt709,setsar=1,format=yuv420p',*enc,str(r/f'dashuifa-{name}.mp4')])
(r/'dashuifa-concat.txt').write_text(''.join(f"file 'dashuifa-{n}.mp4'\n" for n in ['ruins','candidate-wide','haiyan']))
run(['-f','concat','-safe','0','-i',str(r/'dashuifa-concat.txt'),'-c','copy',str(r/'Dashuifa-junction-candidate.mp4')])
run(['-xerror','-i',str(r/'Dashuifa-junction-candidate.mp4'),'-f','null','-'])
for name in ['ruins','candidate-wide','haiyan']:
 run(['-ss','1','-i',str(r/f'dashuifa-{name}.mp4'),'-frames:v','1',str(r/f'dashuifa-{name}.jpg')])
selection={'candidate':'V12.13 first 48 frames, wide shot only','candidate_source':candidate,'full_film_adoption':False,'visual_acceptance':'No explicit prior user approval located; pending review','rejected_for_automatic_adoption':['V12.18','V12.19','V12.20','V12.21'],'reason':'Later local flow experiments contain unapproved visual/geometry issues; completion markers are not visual acceptance','timeline_limitation':'Candidate provides 2 seconds of wide motion, not the original 14-second opening or its 1.5-second reconstruction dissolve; no time stretching or audio change authorized here','junction':'2s original ruins + 2s candidate wide + 2s original Haiyan; silent layout sketch only','sha256':hashlib.sha256(Path(candidate).read_bytes()).hexdigest()}
(r/'dashuifa-selection.json').write_text(json.dumps(selection,ensure_ascii=False,indent=2))
(r/'dashuifa.html').write_text('''<!doctype html><meta charset="utf-8"><title>大水法候选与衔接</title><style>body{max-width:1400px;margin:32px auto;padding:24px;font:18px/1.8 system-ui;background:#f2efe6}video,img{width:100%}</style><h1>大水法：候选镜头与衔接示意</h1><p><a href="index.html">返回五镜头评审</a></p><p>未发现可确认的新版用户视觉验收记录，故这里是待审候选，不是“已通过”版本。选V12.13前2秒全景供检查；不接入V12.18–V12.21未通过的局部流体试验。</p><p>6秒静音衔接示意：旧片残迹2秒 → V12.13全景2秒 → 旧片海晏堂2秒。只是构图、色调、剪切关系的检查，不是正式14秒片头；原有解说和重建转场未改变。</p><video controls src="Dashuifa-junction-candidate.mp4"></video><p>若候选通过，还需补足正式片头持续时长与转场匹配。不得将2秒素材拉长冒充连续运动。</p>'''+''.join(f'<h2>{label}</h2><img src="dashuifa-{name}.jpg">' for name,label in [('ruins','残迹'),('candidate-wide','候选全景'),('haiyan','海晏堂')]))
print('DASHUIFA_CANDIDATE_READY')
