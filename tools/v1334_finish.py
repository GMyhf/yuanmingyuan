"""Aerial material review: native 4K still crops and optional 48-frame test."""
from pathlib import Path
import json,hashlib,subprocess as sp,sys
from PIL import Image,ImageDraw
r=Path('out/v1334-review');r.mkdir(exist_ok=True)
before=Path('out/v1331-detail/3840/11/0150.png');after=Path('out/v1334-stills/3840/11/0150.png')
assert (after.parents[2]/'collected').exists()
ims=[Image.open(p).convert('RGB') for p in (before,after)];assert all(im.size==(3840,2160) for im in ims)
for label,box in [('buildings',(780,900,1950,1460)),('shore',(440,1270,1710,1680))]:
 w,h=box[2]-box[0],box[3]-box[1];sheet=Image.new('RGB',(2*w,h+30),'#161c20');d=ImageDraw.Draw(sheet)
 for i,im in enumerate(ims):sheet.paste(im.crop(box),(i*w,30));d.text((i*w+12,8),'V13.31 baseline' if i==0 else 'V13.34 candidate',fill='white')
 sheet.save(r/f'{label}-native.png')
ims[1].resize((1600,900)).save(r/'overview.jpg',quality=96)
full=Image.new('RGB',(1920*2,1110),'#161c20');d=ImageDraw.Draw(full)
for i,im in enumerate(ims):full.paste(im.resize((1920,1080)),(i*1920,30));d.text((i*1920+12,8),'V13.31 baseline' if i==0 else 'V13.34 candidate',fill='white')
full.save(r/'overview-compare.jpg',quality=96)
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
validation={'static_sources':{str(p):sha(p) for p in (before,after)},'resolution':[3840,2160],'same_camera_reference':'V13.31 detail shot 11 frame 150','human_visual_acceptance':'not_recorded','full_film_render_started':False}
sections=''
motion=Path(sys.argv[1] if len(sys.argv)>1 else 'out/v1334-motion')
if (motion/'collected').exists():
 plan=json.loads((motion/'plan.json').read_text());frames=plan['plan']['11'];width=plan['width'];assert frames==list(range(frames[0],frames[0]+48));manifest={}
 for f in frames:
  p=motion/f'{width}/11/{f:04}.png';im=Image.open(p);assert im.size==(width,width*9//16);im.verify();manifest[str(p)]=sha(p)
 def run(args):sp.run(['ffmpeg','-nostdin','-v','error','-y',*args],check=True)
 enc=['-c:v','libx264','-preset','slow','-crf','16','-threads','6','-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-movflags','+faststart']
 for mode,src in [('before','out/v1330-film/3840/11/%04d.png'),('after',str(motion/f'{width}/11/%04d.png'))]:
  run(['-framerate','24','-start_number',str(frames[0]),'-i',src,'-frames:v','48','-vf',f'scale={width}:{width*9//16}:flags=lanczos:out_color_matrix=bt709,setsar=1',*enc,str(r/f'11-{mode}.mp4')])
 run(['-i',str(r/'11-before.mp4'),'-i',str(r/'11-after.mp4'),'-filter_complex','[0:v]scale=1920:1080[a];[1:v]scale=1920:1080[b];[a][b]hstack,setsar=1[v]','-map','[v]',*enc,str(r/'11-compare.mp4')])
 videos={}
 for p in r.glob('*.mp4'):
  run(['-xerror','-i',str(p),'-f','null','-']);info=json.loads(sp.check_output(['ffprobe','-v','error','-count_frames','-select_streams','v:0','-show_entries','stream=width,height,nb_read_frames,duration,r_frame_rate','-of','json',str(p)]))['streams'][0];assert int(info['nb_read_frames'])==48 and float(info['duration'])==2 and info['r_frame_rate']=='24/1';videos[p.name]={**info,'sha256':sha(p)}
 validation.update(motion_sources=manifest,videos=videos,technical_validation='passed')
 sections=f'<h2>2秒动态 · 帧{frames[0]}–{frames[-1]}</h2><video controls loop src="11-compare.mp4"></video><p>左：已发布V13.30原段；右：本轮。动态包括此前V13.31树木和取景修订，不能作单变量材质比较。<a href="11-after.mp4">本轮独立视频</a>。静态比较以V13.31相同机位为准。</p>'
if motion.name=='v1334-selected':
 validation['selection_manifest']='../v1334-selected/selection.json'
 validation['visual_candidate_status']='Material improvement; overall aerial visual acceptance not passed. Three Studio intersection artifacts replaced by verified same-scene NVIDIA frames; original frozen overlap geometry still awaits re-export.'
 sections+='<h2>连续帧复核与剩余问题</h2><p><strong>材质改善明确，片尾整体视觉仍未通过。</strong>源头还有简化建筑、统一铺地、硬岸线和未恢复的材质细节。本页两秒视频是局部候选，不替换正片。</p><p>初轮Studio帧131、142、161在泽兰堂十字甬路出现黑块；三张同场景N卡复核消除了该处黑块，最终视频从独立selected目录取帧，原帧和初轮视频均保留。生成器已消除交叉处共面顶面，但此几何修正尚未重新导出进入当前冻结场景。</p><a href="backend-path-compare.png"><img src="backend-path-compare.png"></a><p><a href="../v1334-selected/selection.json">逐帧选片来源</a> · <a href="path-overlap-evidence.json">旧网格重叠证据</a> · <a href="path-generator-check.json">生成器几何检查</a> · <a href="temporal-diagnostics.json">连续帧诊断（非视觉通过分数）</a> · <a href="dispatch-summary.json">三机唯一帧分工</a> · <a href="review-decisions.json">本轮结论</a></p><details><summary>局部连续帧检查图</summary><img src="shore-motion-sheet.jpg"><img src="buildings-motion-sheet.jpg"><img src="understory-motion-sheet.jpg"></details>'
(r/'validation.json').write_text(json.dumps(validation,indent=2))
(r/'index.html').write_text('''<!doctype html><html lang="zh"><meta charset="utf-8"><title>V13.34 片尾材质与景观</title><style>body{max-width:1600px;margin:30px auto;padding:20px;background:#182024;color:#eee;font:17px/1.8 system-ui}a{color:#a7dcff}img,video{display:block;max-width:100%;margin:16px 0}h2{border-top:1px solid #52616b;padding-top:20px}</style><h1>万园之园：同机位材质与景观对照</h1><p>恢复项目中灰瓦、绿瓦等屋面主色与地表源掩膜，增加经地面检查的林下灌丛；保留湖形、地形坐标、建筑布局和V13.31取景。不代表历史复原认证或全片视觉验收。旧导出缺失的屋瓦剪边aux掩膜仍未恢复。</p><p><a href="../../docs/V1334_AERIAL_REVIEW.md">结论与剩余问题</a> · <a href="validation.json">技术校验</a> · <a href="../v1334-stills/3840/11/0150.png">4K原图</a></p><img src="overview.jpg"><h2>同机位总览</h2><img src="overview-compare.jpg"><h2>建筑原像素局部 · 左旧右新</h2><a href="buildings-native.png"><img src="buildings-native.png"></a><h2>岸边原像素局部 · 左旧右新</h2><a href="shore-native.png"><img src="shore-native.png"></a>'''+sections+'</html>')
print('REVIEW_READY',r)
