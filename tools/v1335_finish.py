"""Package actual-source geometry checks, material stills and optional motion."""
from pathlib import Path
from PIL import Image,ImageDraw
import json,hashlib,subprocess as sp
r=Path('out/v1335-review');r.mkdir(exist_ok=True)
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
validation={};sections=[]
# Same camera/frame, old Studio plus both new-source backends.
paths=[Path('out/v1334-motion/3840/11/0142.png'),Path('out/v1335-geometry-studio/3840/11/0142.png'),Path('out/v1335-geometry-n/3840/11/0142.png')]
if all(p.exists() for p in paths):
 box=(2450,1500,2830,1660);sheet=Image.new('RGB',(1140,190),'#172024');draw=ImageDraw.Draw(sheet);rows=[]
 for i,(label,p) in enumerate(zip(['V13.34 Studio / overlapping','V13.35 Studio / new geometry','V13.35 NVIDIA / new geometry'],paths)):
  im=Image.open(p).convert('RGB');assert im.size==(3840,2160);sheet.paste(im.crop(box),(380*i,30));draw.text((380*i+6,8),label,fill='white')
  pixels=im.crop((2480,1580,2540,1640)).tobytes();black=sum(max(pixels[j:j+3])<25 for j in range(0,len(pixels),3));rows.append({'source':str(p),'dark_path_pixels':black,'sha256':sha(p)})
 assert rows[0]['dark_path_pixels']>0 and all(x['dark_path_pixels']==0 for x in rows[1:]),rows
 sheet.save(r/'geometry-backend.png');validation['geometry_backend']=rows
 sections.append('<h2>新导出几何 · 第142帧</h2><img src="geometry-backend.png"><p>左：旧场景Studio黑块；中：修正后Studio；右：修正后N卡。同机位同参数，路口已经使用去重后的源几何，不靠更换后端回避。<a href="../v1335-export/geometry-validation.json">23处重叠与覆盖范围检查</a></p>')
static_root=Path('out/v1335-final') if Path('out/v1335-final/collected').exists() else Path('out/v1335-stills')
static=static_root/'3840/11/0150.png'
if static.exists():
 old=Path('out/v1334-stills/3840/11/0150.png');ims=[Image.open(p).convert('RGB') for p in (old,static)];assert all(x.size==(3840,2160) for x in ims)
 ims[1].resize((1600,900)).save(r/'overview.jpg',quality=96)
 for name,box in [('buildings',(780,900,1950,1460)),('shore',(440,1270,1710,1680))]:
  w,h=box[2]-box[0],box[3]-box[1];sheet=Image.new('RGB',(w*2,h+30),'#172024');draw=ImageDraw.Draw(sheet)
  for i,im in enumerate(ims):sheet.paste(im.crop(box),(w*i,30));draw.text((w*i+8,8),'V13.34' if i==0 else 'V13.35 source materials',fill='white')
  sheet.save(r/f'{name}-native.png')
 validation['static_sources']={str(p):sha(p) for p in (old,static)}
 wipe=f"""<h2>同机位拖动对照</h2><div style="position:relative;aspect-ratio:16/9;overflow:hidden"><img src="../v1334-stills/3840/11/0150.png" style="margin:0;width:100%;height:100%"><img id="after-wipe" src="../{static.relative_to('out')}" style="position:absolute;inset:0;margin:0;width:100%;height:100%;clip-path:inset(0 0 0 50%)"></div><label>左V13.34／右V13.35 <input aria-label="静帧对照分界" type="range" min="0" max="100" value="50" style="width:65%" oninput="document.getElementById('after-wipe').style.clipPath='inset(0 0 0 '+this.value+'%)'"></label>"""
 sections.append(wipe)

 sections.append('<h2>恢复源材质 · 第150帧</h2><img src="overview.jpg"><p><a href="../v1335-final/3840/11/0150.png">4K原图</a> · <a href="buildings-native.png">建筑原像素对照</a> · <a href="shore-native.png">岸边原像素对照</a>。左V13.34，右V13.35；相机、曝光、布局保持一致，恢复屋瓦剪边、不同漆色、砖石和石材属性。</p><img src="buildings-native.png"><img src="shore-native.png">'.replace('../v1335-final/3840/11/0150.png','../'+str(static.relative_to('out'))))
motion=Path('out/v1335-motion')
if (motion/'collected').exists():
 plan=json.loads((motion/'plan.json').read_text());frames=plan['plan']['11'];assert frames==list(range(126,174));manifest={}
 for f in frames:
  p=motion/f'3840/11/{f:04}.png';im=Image.open(p);assert im.size==(3840,2160);im.verify();manifest[str(p)]=sha(p)
 enc=['-c:v','libx264','-preset','slow','-crf','16','-threads','6','-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-movflags','+faststart']
 def run(args):sp.run(['ffmpeg','-nostdin','-v','error','-y',*args],check=True)
 for mode,src in [('before','out/v1334-selected/3840/11/%04d.png'),('after',str(motion/'3840/11/%04d.png'))]:
  run(['-framerate','24','-start_number','126','-i',src,'-frames:v','48','-vf','scale=3840:2160:flags=lanczos:out_color_matrix=bt709,setsar=1',*enc,str(r/f'11-{mode}.mp4')])
 run(['-i',str(r/'11-before.mp4'),'-i',str(r/'11-after.mp4'),'-filter_complex','[0:v]scale=1920:1080[a];[1:v]scale=1920:1080[b];[a][b]hstack,setsar=1[v]','-map','[v]',*enc,str(r/'11-compare.mp4')])
 videos={}
 for p in r.glob('*.mp4'):
  run(['-xerror','-i',str(p),'-f','null','-']);info=json.loads(sp.check_output(['ffprobe','-v','error','-count_frames','-select_streams','v:0','-show_entries','stream=width,height,r_frame_rate,duration,nb_read_frames','-of','json',str(p)]))['streams'][0];assert int(info['nb_read_frames'])==48 and float(info['duration'])==2 and info['r_frame_rate']=='24/1';videos[p.name]={**info,'sha256':sha(p)}
 validation.update(motion_sources=manifest,videos=videos)
 sections.append('<h2>两秒动态</h2><video controls loop src="11-compare.mp4"></video><p>左V13.34选片，右本轮；同机位、24fps、静音。<a href="11-after.mp4">本轮原生4K视频</a> · <a href="temporal-diagnostics.json">局部时间稳定性诊断</a></p>')
if (r/'review-decisions.json').exists():
 sections+='<h2>本轮结论与检查记录</h2><p><strong>源几何修复与材质恢复已验证，整体模型感仍未通过。</strong>建筑体块、门窗檐部、大片平整庭院及部分岸线仍需继续改善。没有启动全片重渲或替换原发布版。</p><p>原路口区域48帧均未出现旧黑块；已检查原像素静帧、连续帧抽样和高残差帧对。指标用于定位问题，不能替代最终视觉验收。</p><p><a href="review-decisions.json">视觉结论与剩余项</a> · <a href="dispatch-summary.json">唯一帧分工</a> · <a href="../v1335-motion/camera-source-validation.json">逐帧机位检查</a> · <a href="cross-host-scene-check.json">六进程场景/材质一致性</a> · <a href="source-sync-validation.json">三机源文件哈希</a> · <a href="completion-check.json">收尾状态</a> · <a href="original-film-check.json">原正片未变</a></p><details><summary>局部连续帧检查图</summary><img src="shore-motion-sheet.jpg"><img src="buildings-motion-sheet.jpg"><img src="understory-motion-sheet.jpg"></details>'
 validation['overall_visual_acceptance']='not_passed'
 validation['technical_validation']='passed' if 'videos' in validation else 'static_only'
validation.update(human_visual_acceptance='not_recorded',full_film_render_started=False,original_release_replaced=False)
(r/'validation.json').write_text(json.dumps(validation,indent=2))
(r/'index.html').write_text('''<!doctype html><html lang="zh"><meta charset="utf-8"><title>V13.35 源几何与建筑材质</title><style>body{max-width:1600px;margin:30px auto;padding:20px;background:#172024;color:#eee;font:17px/1.8 system-ui}a{color:#a7dcff}img,video{max-width:100%;display:block;margin:18px 0}h2{border-top:1px solid #53616b;padding-top:20px}</style><h1>片尾：源几何修复与建筑材质恢复</h1><p>以旧场景对应源码17807e43为布局基线，应用甬路去重；只替换两组道路，其余旧网格保留。34类建筑材料的UV/aux/参数均匹配，Cycles恢复主色、剪边和粗糙度区别，并采用低频表面变化；并非完整复现所有WebGL着色器。琉璃粗糙度下限0.38，避免远景过强反光。未作为历史复原认证或整片视觉验收。</p><p><a href="../../docs/V1335_SOURCE_REVIEW.md">报告与剩余项</a> · <a href="validation.json">输出检查</a> · <a href="../v1335-export/source-validation.json">源网格和材质覆盖</a></p>'''+''.join(sections)+'</html>')
print('V1335_REVIEW_READY',list(validation))
