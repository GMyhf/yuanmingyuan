"""Package native 4K flicker comparison and unscaled diagnostic ROI videos."""
from pathlib import Path
import json,hashlib,subprocess as sp
from PIL import Image,ImageDraw
root=Path('out/v1332-motion');r=Path('out/v1332-review');r.mkdir(exist_ok=True)
assert (root/'collected').exists();plan=json.loads((root/'plan.json').read_text());manifest={};videos={};sections=[]
labels={'front_road':'前庭路面','right_road':'右侧道路','roof':'楼阁及庭院','trees':'林带与亭阁','shore':'岸边'}
regions={8:{'front_road':(850,1920,1950,200),'right_road':(3500,1300,320,300)},5:{'roof':(1400,1000,1000,450),'trees':(350,450,900,650),'shore':(2300,1400,900,350)}}
def run(args):sp.run(['ffmpeg','-nostdin','-v','error','-y',*args],check=True)
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
enc=['-c:v','libx264','-preset','slow','-crf','14','-threads','6','-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-movflags','+faststart']
for k,frames in plan['plan'].items():
 s=int(k);assert frames==list(range(frames[0],frames[0]+48))
 for f in frames:
  p=root/f'3840/{s}/{f:04}.png';im=Image.open(p);assert im.size==(3840,2160);im.verify();manifest[str(p)]=sha(p)
 paths={m:(f'out/v1326/3840/{s}/%04d.png' if m=='before' else str(root/f'3840/{s}/%04d.png')) for m in ['before','after']}
 for mode,src in paths.items():
  run(['-framerate','24','-start_number',str(frames[0]),'-i',src,'-frames:v','48','-vf','scale=out_color_matrix=bt709,setsar=1',*enc,str(r/f'{s}-{mode}-4k.mp4')])
 run(['-i',str(r/f'{s}-before-4k.mp4'),'-i',str(r/f'{s}-after-4k.mp4'),'-filter_complex','[0:v]scale=1920:1080[a];[1:v]scale=1920:1080[b];[a][b]hstack[v]','-map','[v]',*enc,str(r/f'{s}-compare.mp4')])
 sections.append(f'<section><h2>{"海晏堂" if s==8 else "方壶胜境"} · 两秒对照</h2><video controls loop preload="metadata" src="{s}-compare.mp4"></video><p>左：V13.30对应源PNG；右：导入修订。均48 samples。并排总览每边缩至1080p；<a href="{s}-before-4k.mp4">旧源原生4K</a> · <a href="{s}-after-4k.mp4">修订原生4K</a>。视频静音。</p>')
 for name,(x,y,w,h) in regions[s].items():
  # Crop before encoding: each side retains one source pixel per video pixel.
  run(['-framerate','24','-start_number',str(frames[0]),'-i',paths['before'],'-framerate','24','-start_number',str(frames[0]),'-i',paths['after'],'-filter_complex',f'[0:v]crop={w}:{h}:{x}:{y}[a];[1:v]crop={w}:{h}:{x}:{y}[b];[a][b]hstack,setsar=1[v]','-map','[v]','-frames:v','48',*enc,str(r/f'{s}-{name}-native.mp4')])
  sections.append(f'<details><summary>{labels[name]}：原像素局部对照</summary><video controls loop preload="metadata" src="{s}-{name}-native.mp4"></video><p>每侧 {w}×{h}，裁切后未缩放；浏览器显示可能缩小，可全屏或下载检查。</p></details>')
 sections.append('</section>');print('SHOT_PACKAGED',s,flush=True)
(r/'compare-list.txt').write_text("file '8-compare.mp4'\nfile '5-compare.mp4'\n")
run(['-f','concat','-safe','0','-i',str(r/'compare-list.txt'),'-c','copy',str(r/'V13.32-flicker-compare.mp4')])
for p in r.glob('*.mp4'):
 run(['-xerror','-i',str(p),'-f','null','-'])
 data=json.loads(sp.check_output(['ffprobe','-v','error','-count_frames','-select_streams','v:0','-show_entries','stream=width,height,nb_read_frames,duration,r_frame_rate','-of','json',str(p)]))['streams'][0]
 expected=96 if p.name=='V13.32-flicker-compare.mp4' else 48
 assert int(data['nb_read_frames'])==expected and float(data['duration'])==expected/24 and data['r_frame_rate']=='24/1'
 videos[p.name]={**data,'sha256':sha(p)}
(r/'validation.json').write_text(json.dumps({'source_manifest':manifest,'videos':videos,'technical_checks':'passed','automatic_visual_pass':False,'full_film_rendered':False,'old_source_root':'out/v1326/3840','new_source_root':str(root/'3840'),'sampling':'same 48 samples; no post deflicker'},indent=2))
metrics=json.loads((r/'full/metrics.json').read_text())
rows=''.join(f'<tr><td>{"海晏堂" if x["shot"]==8 else "方壶"} · {labels[x["region"]]}</td><td>{x["mae_change_percent"]:+.1f}%</td><td>{x["before"]["isolated_bright_mean"]:.2f} → {x["after"]["isolated_bright_mean"]:.2f}</td></tr>' for x in metrics)
sections.insert(0,'<h2>完整48帧辅助检查</h2><table><tr><th>区域</th><th>运动补偿残差变化</th><th>孤立高亮像素均值：旧→新</th></tr>'+rows+'</table><p>指标包含正常运动、阴影、反光和光流误差；修正物体颜色也会改变分布，不能单凭此表自动判定视觉通过。</p>')
sections.append('<section><h2>检查记录</h2><p><a href="review-decisions.json">结论与剩余项</a> · <a href="dispatch-summary.json">唯一帧与三机分工</a> · <a href="encoded-frame-check.json">编码代表帧对源检查</a> · <a href="atlas-reproducibility.json">图集可复现性</a></p><details><summary>恢复的项目匾额图集</summary><img src="recovered-plaque-atlas.jpg"><p>来自项目已有绘匾代码；保持旧几何，未新增历史考证结论。</p></details></section>')
(r/'index.html').write_text('''<!doctype html><html lang="zh"><meta charset="utf-8"><title>V13.32 原生4K闪烁专项</title><style>body{max-width:1800px;margin:30px auto;padding:20px;background:#171b1c;color:#eee;font:17px/1.8 system-ui}a{color:#9ad8ff}video,img{max-width:100%;display:block}section{border-top:1px solid #555;margin:24px 0;padding:20px 0}td,th{padding:7px 16px;border-bottom:1px solid #555;text-align:left}details{padding:12px;background:#252b2e;margin:10px 0}</style><h1>海晏堂 / 方壶 · 原生4K闪烁专项</h1><p>先各12帧验证，再扩各48帧（两秒）。本轮单独修复导入：海晏堂去掉错误实体化的接触阴影；方壶恢复匾额图集及金饰、铜器、石座材质。沿用旧模型、机位、曝光、48 samples；未合入V13.31换树等其他修订，未重渲全片或发布。</p><p><a href="../../docs/V1332_FLICKER_REVIEW.md">结论与边界</a> · <a href="full/metrics.json">48帧诊断</a> · <a href="validation.json">视频与源图校验</a> · <a href="../v1332-audit/plaque-match.json">匾额UV对应检查</a></p><label>播放速度 <select onchange="document.querySelectorAll('video').forEach(v=>v.playbackRate=Number(this.value))"><option value="1">正常</option><option value="0.5">半速</option><option value="0.25">四分之一速</option></select></label><h2>四秒总览</h2><video controls preload="metadata" src="V13.32-flicker-compare.mp4"></video><p>左旧源，右修订；先海晏堂，后方壶。总览有缩放；下方原生4K和未缩放ROI供闪烁检查。</p>'''+''.join(sections)+'</html>')
print('PACKAGED',len(manifest),len(videos),flush=True)
