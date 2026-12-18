"""One hero/court prototype, same camera and source materials as V13.35."""
from pathlib import Path
from PIL import Image,ImageDraw
import json,hashlib,subprocess as sp
r=Path('out/v1336-review');r.mkdir(exist_ok=True);static=Path('out/v1336-stills/3840/11/0150.png');assert static.exists();old=Path('out/v1335-final/3840/11/0150.png');ims=[Image.open(p).convert('RGB') for p in (old,static)];assert all(im.size==(3840,2160) for im in ims)
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();regions=json.loads(Path('out/v1336-export/crop-regions.json').read_text());sections=[]
ims[1].resize((1600,900)).save(r/'overview.jpg',quality=96)
marked=ims[1].copy();draw=ImageDraw.Draw(marked)
for name,box in regions.items():
 w,h=box[2]-box[0],box[3]-box[1];sheet=Image.new('RGB',(w*2,h+26),'#182024');d=ImageDraw.Draw(sheet)
 for i,im in enumerate(ims):sheet.paste(im.crop(box),(i*w,26));d.text((i*w+5,6),'V13.35' if i==0 else 'V13.36',fill='white')
 sheet.save(r/f'{name}-native.png');sheet.resize((sheet.width*3,sheet.height*3),Image.Resampling.NEAREST).save(r/f'{name}-3x.png');draw.rectangle(box,outline='#ffc849',width=4);draw.text((box[0]+5,box[1]+5),name,fill='#ffc849')
 sections.append(f'<h2>{"主殿" if name=="hall" else "前院"}原像素对照</h2><a href="{name}-native.png"><img src="{name}-native.png"></a><details><summary>三倍最近邻放大（不增加源细节）</summary><img src="{name}-3x.png"></details>')
marked.resize((1600,900)).save(r/'overview-regions.jpg',quality=96)
validation={'static_sources':{str(p):sha(p) for p in (old,static)},'crop_regions':regions,'human_visual_acceptance':'not_recorded','full_film_render_started':False,'release_replaced':False}
motion=Path('out/v1336-motion')
if (motion/'collected').exists():
 plan=json.loads((motion/'plan.json').read_text());frames=plan['plan']['11'];assert frames==list(range(126,174));manifest={}
 for f in frames:
  p=motion/f'3840/11/{f:04}.png';im=Image.open(p);assert im.size==(3840,2160);im.verify();manifest[str(p)]=sha(p)
 enc=['-c:v','libx264','-preset','slow','-crf','16','-threads','6','-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-movflags','+faststart']
 def run(args):sp.run(['ffmpeg','-nostdin','-v','error','-y',*args],check=True)
 for mode,src in [('before','out/v1335-motion/3840/11/%04d.png'),('after',str(motion/'3840/11/%04d.png'))]:run(['-framerate','24','-start_number','126','-i',src,'-frames:v','48','-vf','scale=3840:2160:flags=lanczos:out_color_matrix=bt709,setsar=1',*enc,str(r/f'11-{mode}.mp4')])
 run(['-i',str(r/'11-before.mp4'),'-i',str(r/'11-after.mp4'),'-filter_complex','[0:v]scale=1920:1080[a];[1:v]scale=1920:1080[b];[a][b]hstack,setsar=1[v]','-map','[v]',*enc,str(r/'11-compare.mp4')])
 videos={}
 for p in r.glob('*.mp4'):
  run(['-xerror','-i',str(p),'-f','null','-']);info=json.loads(sp.check_output(['ffprobe','-v','error','-count_frames','-select_streams','v:0','-show_entries','stream=width,height,r_frame_rate,duration,nb_read_frames','-of','json',str(p)]))['streams'][0];assert int(info['nb_read_frames'])==48 and info['r_frame_rate']=='24/1' and float(info['duration'])==2;videos[p.name]={**info,'sha256':sha(p)}
 validation.update(motion_sources=manifest,videos=videos,technical_validation='passed')
 sections.append('<h2>两秒动态</h2><video controls loop src="11-compare.mp4"></video><p>左V13.35，右本轮，24fps、静音。<a href="11-after.mp4">本轮原生4K</a> · <a href="temporal-diagnostics.json">时间稳定性诊断</a></p>')
if (r/'review-decisions.json').exists():
 sections.insert(0,'<h2>本轮视觉门槛：未通过</h2><p>在固定全景机位下，主殿实际投影仅约137像素宽。原像素及三倍放大对照中，新增细节和铺地改动的收益有限，未明显减轻模型感。<strong>因此没有制作两秒动态，不推广本候选，也未启动全片重渲。</strong></p><p><a href="review-decisions.json">结论与后续方向</a> · <a href="pixel-scale-check.json">像素变化统计</a> · <a href="projected-detail-budget.json">几何投影尺度（未做遮挡剔除）</a> · <a href="material-preservation.json">建筑材质参数检查</a> · <a href="../v1336-stills/camera-source-validation.json">机位检查</a> · <a href="completion-check.json">三机收尾与原正片检查</a></p>')
 validation.update(technical_validation='passed',visual_gate='not_passed',motion_started=False,candidate_promoted=False)
(r/'validation.json').write_text(json.dumps(validation,indent=2))
(r/'index.html').write_text('''<!doctype html><html lang="zh"><meta charset="utf-8"><title>V13.36 含经堂局部样板</title><style>body{max-width:1600px;margin:30px auto;padding:20px;background:#182024;color:#eee;font:17px/1.8 system-ui}a{color:#a7dcff}img,video{display:block;max-width:100%;margin:16px 0}h2{border-top:1px solid #53616b;padding-top:20px}</style><h1>含经堂主殿与前院 · 同机位样板</h1><p>仅替换主殿与原前院铺地。主殿占地、檐口、屋脊、外包围盒和原屋顶外形保持一致；升级檐下构件、柱梁、门窗和台基，恢复新网格源法线。前院增加浅横坡、铺地边界、排水带和实际树木落点的树池。新增景观细节是视觉试验，不作历史复原认证。保持V13.35机位、曝光与建筑材质。</p><p><a href="../../docs/V1336_HANJINGTANG_REVIEW.md">结论与范围</a> · <a href="../v1336-stills/3840/11/0150.png">4K原图</a> · <a href="../v1336-export/replacement-validation.json">替换范围与尺度检查</a> · <a href="validation.json">输出检查</a></p><img src="overview.jpg"><details><summary>局部所在位置</summary><img src="overview-regions.jpg"></details>'''+''.join(sections)+'</html>')
print('V1336_REVIEW_READY',list(validation))
