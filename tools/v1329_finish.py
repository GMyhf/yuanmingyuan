"""Close the review loop: desk continuity, boundary checks, and a selected cut."""
from pathlib import Path
import shutil,json,subprocess as sp,hashlib
from PIL import Image,ImageDraw
import numpy as np
r=Path('out/v1329-review');r.mkdir(exist_ok=True)
m=Path('out/v1329-motion');assert (m/'collected').exists() and Path('out/v1329/collected').exists()
enc=['-c:v','libx264','-preset','slow','-crf','16','-threads','6','-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-movflags','+faststart']
def run(a):sp.run(['ffmpeg','-nostdin','-v','error','-y',*a],check=True)
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
run(['-framerate','24','-start_number','150','-i',str(m/'1280/92/%04d.png'),'-frames:v','48','-vf','scale=out_color_matrix=bt709,format=yuv420p',*enc,str(r/'92-after.mp4')])
shutil.copy2('out/v1328-review/sequence-92.mp4',r/'92-before.mp4')
run(['-i',str(r/'92-before.mp4'),'-i',str(r/'92-after.mp4'),'-filter_complex','[0:v]scale=960:540[a];[1:v]scale=960:540[b];[a][b]hstack,scale=out_color_matrix=bt709,format=yuv420p[v]','-map','[v]',*enc,str(r/'92-compare.mp4')])
for f in (36,168):shutil.copy2(f'out/v1329/compare-{f}.jpg',r/f'92-{f}-still.jpg')
order=[9,8,17,13,91,92,16,4,5,11]
for s in order:
 out=r/f'sequence-{s}.mp4'
 if s==9:
  run(['-framerate','24','-start_number','168','-i','out/v83-film/3840/9/%04d.png','-frames:v','48','-vf','scale=1280:720:out_color_matrix=bt709,setsar=1,format=yuv420p',*enc,str(out)])
 elif s==92:shutil.copy2(r/'92-after.mp4',out)
 else:shutil.copy2(f'out/v1328-review/sequence-{s}.mp4',out)
(r/'sequence.txt').write_text(''.join(f"file 'sequence-{s}.mp4'\n" for s in order))
run(['-f','concat','-safe','0','-i',str(r/'sequence.txt'),'-c','copy',str(r/'V13.29-selected-cut-preview.mp4')])
# Contiguous study -> desk excerpt for the exact continuity issue.
(r/'study-desk.txt').write_text("file 'sequence-91.mp4'\nfile 'sequence-92.mp4'\n")
run(['-f','concat','-safe','0','-i',str(r/'study-desk.txt'),'-c','copy',str(r/'Study-to-desk-continuity.mp4')])
labels={11:'Aerial ending',4:'Islands',13:'Corridor',16:'Boat',91:'Study',92:'Desk'}
board=Image.new('RGB',(1280,6*385),'#222')
manifest={};boundary=[]
for row,(s,name) in enumerate(labels.items()):
 end=203 if s==11 else 209
 for col,f in enumerate((0,end)):
  p=m/'1280'/str(s)/f'{f:04}.png';im=Image.open(p);assert im.size==(1280,720)
  manifest[str(p)]=sha(p);board.paste(im.resize((640,360)),(col*640,row*385+25));ImageDraw.Draw(board).text((col*640+8,row*385+6),f'{s} {name}: {"FIRST" if col==0 else "LAST"} frame {f}',fill='white')
 boundary.append({'shot':s,'first':0,'last':end,'rendered':True,'assessment':'await assistant image inspection; not human approval'})
board.save(r/'boundary-check.jpg',quality=95)
paths=[m/'1280/92'/f'{f:04}.png' for f in range(150,198)];hashes=[sha(p) for p in paths];assert len(set(hashes))==48
for p,h in zip(paths,hashes):manifest[str(p)]=h
contact=Image.new('RGB',(1920,750),'#222')
for j,k in enumerate((0,9,18,28,38,47)):
 x=j%3*640;y=j//3*375;im=Image.open(paths[k]);contact.paste(im.resize((640,360)),(x,y+15));ImageDraw.Draw(contact).text((x+5,y),f'92 frame {150+k}',fill='white')
contact.save(r/'92-motion.jpg',quality=95)
for f in (36,168):
 p=Path(f'out/v1329/3840/92/{f:04}.png');assert Image.open(p).size==(3840,2160);manifest[str(p)]=sha(p)
valid={}
for p in r.glob('*.mp4'):
 run(['-xerror','-i',str(p),'-f','null','-'])
 info=json.loads(sp.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=width,height,nb_frames,duration,r_frame_rate','-of','json',str(p)]))['streams'][0]
 count=480 if p.name=='V13.29-selected-cut-preview.mp4' else 96 if p.name=='Study-to-desk-continuity.mp4' else 48
 assert int(info['nb_frames'])==count and float(info['duration'])==count/24
 valid[p.name]={**info,'sha256':sha(p)}
(r/'validation.json').write_text(json.dumps({'videos':valid,'source_manifest':manifest,'boundary_checks':boundary,'technical_validation':'passed','human_visual_acceptance':'not_recorded','full_film_render_started':False},indent=2))
(r/'index.html').write_text('''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>V13.29 选片与整片准备</title><style>body{max-width:1500px;margin:32px auto;padding:24px;background:#f2efe6;color:#293b32;font:18px/1.8 system-ui}video,img{width:100%;display:block;margin:16px 0}a{color:#176277}table{border-collapse:collapse;width:100%}td,th{padding:9px;border-bottom:1px solid #bbb;text-align:left}</style><h1>V13.29 · 选片与整片准备</h1><p>本轮完成92案头与91书屋的一致性修订，并检查六个修订镜头的首尾机位。以下是助手建议采用的选片，不冒充用户人工验收。没有启动整片渲染或发布。</p><h2>20秒选定方案预览</h2><video controls preload="metadata" src="V13.29-selected-cut-preview.mp4"></video><p>每镜2秒，静音，用于看选片关系。大水法改回现有完整开场的复原段节选：正式方案保留原14秒开场（含遗迹与转场），不以2秒新版样片填充9.5秒复原段。其余选片：海晏堂/十二辰/方壶沿用V13.26；穿廊/舟行/蓬岛用V13.27；书屋/片尾用V13.28；案头用V13.29。</p><h2>书屋 → 案头：4秒连续检查</h2><video controls preload="metadata" src="Study-to-desk-continuity.mp4"></video><h2>案头修改前后</h2><video controls loop preload="metadata" src="92-compare.mp4"></video><img loading="lazy" src="92-36-still.jpg"><img loading="lazy" src="92-168-still.jpg"><p><a href="../v1329/3840/92/0036.png">4K 36</a> · <a href="../v1329/3840/92/0168.png">4K 168</a> · <a href="92-motion.jpg">动态六帧</a></p><h2>六个修订镜头：首帧与尾帧</h2><img loading="lazy" src="boundary-check.jpg"><h2>整片具体计划</h2><p>保持2220帧、24fps、92.5秒、原双音轨。1002张既有源帧完整可用；六个修订镜头共1254帧，其中8张4K候选可在场景/设置等价核对后复用，新增计算预计1246–1254帧。开场144张遗迹源帧已从M4 Max归档并逐文件校验。最终采用软件x264 CRF16，取消镜头4旧压暗。</p><p><a href="production-plan.json">逐镜头生产计划</a> · <a href="review-decisions.json">明确的选片建议与保留问题</a> · <a href="validation.json">技术校验</a> · <a href="../../docs/V1329_CHANGES.md">记录</a></p><p>新版V12.13大水法全景仍可作为以后独立升级方向，但本次不自动接入未覆盖完整时长和转场的素材。当前剩余执行条件是用户对这一明确选片方案的视觉认可。</p></html>''')
(r/'complete.done').touch();print('SELECTED_CUT_READY',flush=True)
