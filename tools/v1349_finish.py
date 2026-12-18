"""48 new native 4K frames, silent 24fps review, independent technical checks."""
from pathlib import Path
import subprocess as sp,json,hashlib,re
import numpy as np
from PIL import Image,ImageDraw
root=Path('out/v1349-motion');r=Path('out/v1349-review');r.mkdir(exist_ok=True);assert (root/'collected').exists();plan=json.loads((root/'plan.json').read_text());frames=plan['plan']['11'];assert frames==list(range(126,174));cfg=json.loads(Path(plan['composition_cases']).read_text());origin=np.array(json.loads(Path('out/cycles/11.json').read_text())['camera'][12:15]);records={};sources={};positions=[]
for f in frames:
 p=root/f'3840/11/{f:04}.png'
 with Image.open(p) as im:assert im.size==(3840,2160);im.verify()
 sources[str(f)]={'file':str(p),'sha256':hashlib.sha256(p.read_bytes()).hexdigest()};d=json.loads(p.with_suffix('.v1337.json').read_text());assert not d['noncontinuous_still'] and d['scene_time']==f;assert d['motion']['frame']==f and d['motion']['index']==f-126
 pose=cfg['cameras'][str(f)];expected=np.array([pose['position'][0]-origin[0],origin[2]-pose['position'][2],pose['position'][1]-origin[1]]);actual=np.array(d['matrix_world'])[:3,3];assert np.max(np.abs(actual-expected))<.0001;assert d['lens']==38;positions.append(actual);records[str(f)]=d
first=records[str(frames[0])];reference={x['asset']:x for x in first['motion']['trees']};matrix_errors=[]
for d in records.values():
 assert d['motion']['lighting']==first['motion']['lighting'];assert d['landscape_audit']==first['landscape_audit']
 for t in d['motion']['trees']:
  assert t['geometry_sha256']==reference[t['asset']]['geometry_sha256'];assert t['root_error_m']<.0002;error=float(np.max(np.abs(np.array(t['matrix_world'])-np.array(reference[t['asset']]['matrix_world']))));assert error<.0001;matrix_errors.append(error)
shore=first['motion']['shore']
for f,d in records.items():
 assert d['motion']['shore']['geometry_sha256']==shore['geometry_sha256'] and d['motion']['shore']['matrix_world']==shore['matrix_world']
 baseline=json.loads(Path(f'out/v1346-motion/3840/11/{int(f):04}.v1337.json').read_text())
 assert np.max(np.abs(np.array(d['matrix_world'])-np.array(baseline['matrix_world'])))<.0001
 assert d['motion']['lighting']==baseline['motion']['lighting'] and d['landscape_audit']==baseline['landscape_audit']
 assert d['enhancement_audit']['v1348_bank']['matched_source_faces']==6322
anchor=json.loads(Path('out/v1348-final/3840/11/0153.v1337.json').read_text());assert np.max(np.abs(np.array(records['150']['matrix_world'])-np.array(anchor['matrix_world'])))<.0001
owners={}
for line in (root/'render.log').read_text().splitlines():
 m=re.search(r' done (\S+) 11 (\d+) ',line)
 if m:
  f=int(m[2]);assert f not in owners,('Duplicate completion',f);owners[f]=m[1]
assert set(owners)==set(frames)
enc=['-c:v','libx264','-preset','slow','-crf','16','-threads','6','-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-movflags','+faststart','-an']
def run(args):sp.run(['ffmpeg','-nostdin','-v','error','-y',*args],check=True)
sequence=['-framerate','24','-start_number','126','-i',str(root/'3840/11/%04d.png'),'-frames:v','48']
run([*sequence,*enc,str(r/'V13.49-B-motion-4k.mp4')]);run([*sequence,'-vf','scale=1920:1080',*enc,str(r/'V13.49-B-motion-1080p.mp4')]);run([*sequence,'-vf','crop=1280:520:1680:1480',*enc,str(r/'V13.49-foreground-native-crop.mp4')])
old_sequence=['-framerate','24','-start_number','126','-i','out/v1346-motion/3840/11/%04d.png']
run([*old_sequence,'-framerate','24','-start_number','126','-i',str(root/'3840/11/%04d.png'),'-filter_complex','[0:v]crop=1280:520:1680:1480[a];[1:v]crop=1280:520:1680:1480[b];[a][b]hstack=inputs=2[v]','-map','[v]','-frames:v','48',*enc,str(r/'V13.49-shore-before-after.mp4')])
videos={}
for p in r.glob('*.mp4'):
 d=json.loads(sp.check_output(['ffprobe','-v','error','-count_frames','-show_streams','-show_format','-of','json',str(p)],text=True));assert len(d['streams'])==1;s=d['streams'][0];assert s['codec_type']=='video' and int(s['nb_read_frames'])==48 and s['r_frame_rate']=='24/1';assert abs(float(d['format']['duration'])-2)<.001;run(['-i',str(p),'-f','null','-']);videos[p.name]={'width':s['width'],'height':s['height'],'frames':48,'fps':24,'duration':2,'audio':False,'decode':'passed','sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
selected=[126,135,145,150,164,173];sheet=Image.new('RGB',(1920,776),'#182024');draw=ImageDraw.Draw(sheet)
for i,f in enumerate(selected):
 im=Image.open(root/f'3840/11/{f:04}.png').convert('RGB').resize((640,360));x=i%3*640;y=i//3*388;sheet.paste(im,(x,y+28));draw.text((x+8,y+7),f'frame {f}',fill='white')
# Compact six-frame sheet without enlarged source pixels.
sheet.save(r/'six-frames.jpg',quality=95)
from collections import Counter
counts=Counter('sulab' if k.startswith('GPU-') else k for k in owners.values());validation={'frames':sources,'videos':videos,'new_rendered_frames':48,'static_png_reused':False,'workers_by_frame':owners,'unique_frames_by_host':dict(counts),'camera_plan':'passed','anchor150_matches_V1348_pose':True,'root_and_geometry_invariants':'passed','max_tree_matrix_difference':max(matrix_errors),'lighting_and_placement_invariants':'passed','geometry_wind_animation_added':False,'shore_geometry_all_frames':'matches V13.48-final asset','paired_camera_lighting_V1346':'passed','visual_acceptance':'pending','human_acceptance':'not_recorded','full_film_started':False,'candidate_promoted':False};(r/'validation.json').write_text(json.dumps(validation,ensure_ascii=False,indent=2));(r/'frame-audits.json').write_text(json.dumps(records,ensure_ascii=False,indent=2))
(r/'index.html').write_text('''<!doctype html><html lang="zh"><meta charset="utf-8"><title>V13.49 两秒B机位动态</title><style>body{max-width:1500px;margin:24px auto;padding:20px;background:#182024;color:#eee;font:17px/1.8 system-ui}a{color:#9bd4ff}img,video{max-width:100%;display:block;margin:14px 0}</style><h1>V13.49 · B机位两秒动态审查</h1><p>48张新算原生4K、96 samples，24fps、2秒、静音。保持V13.48-final岸坡及V13.45三树/材质/根点，镜头按原片节奏相对B机位平移，中间150帧对齐已确认静帧。场景时间连续126–173，没有用不同机位图片拼接，也没有新增树木风摆。</p><p><a href="V13.49-B-motion-4k.mp4">原生4K视频</a> · <a href="validation.json">帧数/解码/根点与几何检查</a> · <a href="../../docs/V1349_SHORE_MOTION.md">方法与结论</a></p><video controls loop playsinline preload="metadata" width="1280" src="V13.49-B-motion-1080p.mp4"></video><h2>前景原像素动态裁切</h2><p>1280×520，来自4K原帧，无插值放大；用于检查岸线细闪、接缝、根部和遮挡。</p><video controls loop playsinline preload="metadata" width="1280" height="520" src="V13.49-foreground-native-crop.mp4"></video><h2>同帧同步对照：左V13.46，右V13.49</h2><p>两侧均为原像素1280×520裁切，机位、时间和照明逐帧核验一致。</p><video controls loop playsinline preload="metadata" src="V13.49-shore-before-after.mp4"></video><h2>六帧总览</h2><img src="six-frames.jpg"><h2>时间稳定性诊断</h2><p><a href="temporal-diagnostics.json">运动补偿后的帧间残差与亮点统计</a>。它包含真实运动、遮挡、采样噪声及光流误差，不是视觉通过分数。根点世界坐标稳定不等于画面完全没有细闪。</p><p>本轮验证短距离运镜下的岸坡接缝及现有静态树网格；风摆、完整镜头、正片音轨均不在本轮试验范围。未重渲或替换全片。</p></html>''');(r/'packaged.done').touch();print('V1349_PACKAGED',dict(counts))
