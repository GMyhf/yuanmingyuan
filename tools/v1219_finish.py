"""Package the selected parameter trial, control comparison and complete trial table."""
from pathlib import Path
import hashlib,json,subprocess as sp,zipfile,re,html
import numpy as np
from PIL import Image,ImageDraw
from v1210_grade import grade
root=Path('out/v1219');assert (root/'collected').exists()
selection=json.loads((root/'selection.json').read_text())
reports={k:json.loads((root/f'analysis-{k}.json').read_text()) for k in ('baseline','a','b','c')}
frames=root/'1280/9';graded=root/'graded';graded.mkdir(exist_ok=True)
files=[frames/f'{f:04}.png' for f in range(300,348)]
assert set(frames.glob('[0-9]*.png'))==set(files)
rows=[];seen=set();prev=None
sheet=Image.new('RGB',(1920,760),(24,27,31));chosen=(300,309,319,328,338,347)
for f,path in zip(range(300,348),files):
    with Image.open(path) as raw:
        raw.load();assert raw.size==(1280,720);pic=grade(raw)
    pic.save(graded/path.name)
    digest=hashlib.sha256(path.read_bytes()).hexdigest();assert digest not in seen;seen.add(digest)
    luma=np.asarray(pic,dtype=float)@np.array([.2126,.7152,.0722])
    row={'frame':f,'sha256':digest,'mean_luma':float(luma.mean())}
    if prev is not None:
        delta=abs(luma-prev);row.update(luma_step=float(abs(luma.mean()-prev.mean())),background_mad=float(delta[30:135,450:930].mean()))
    rows.append(row);prev=luma
    if f in chosen:
        k=chosen.index(f);x=k%3*640;y=k//3*380
        sheet.paste(pic.resize((640,360),Image.Resampling.LANCZOS),(x,y+20));ImageDraw.Draw(sheet).text((x+12,y+3),f'{f} | {(f-300)/24:.3f}s',fill='white')
sheet.save(root/'sequence.jpg',quality=95)
movie=root/'Hound-V12.19-720p.mp4';comparison=root/'V12.18-vs-V12.19.mp4'
sp.run(['ffmpeg','-v','error','-y','-framerate','24','-start_number','300','-i',str(graded/'%04d.png'),'-frames:v','48','-c:v','libx264','-preset','slow','-crf','15','-pix_fmt','yuv420p','-movflags','+faststart',str(movie)],check=True)
sp.run(['ffmpeg','-v','error','-y','-i','out/v1218/Hound-V12.18-FLIP-720p.mp4','-i',str(movie),'-filter_complex','[0:v][1:v]hstack=inputs=2[v]','-map','[v]','-frames:v','48','-c:v','libx264','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',str(comparison)],check=True)
streams={}
for file,width in ((movie,1280),(comparison,2560)):
    data=json.loads(sp.check_output(['ffprobe','-v','error','-show_entries','stream=width,height,duration,r_frame_rate:frame=best_effort_timestamp_time','-of','json',str(file)]))
    stream=data['streams'][0]
    assert (stream['width'],stream['height'],stream['r_frame_rate'],float(stream['duration']))==(width,720,'24/1',2)
    assert len(data['frames'])==48 and all(abs(float(f['best_effort_timestamp_time'])-i/24)<1e-6 for i,f in enumerate(data['frames']))
    sp.run(['ffmpeg','-v','error','-xerror','-i',str(file),'-f','null','-'],check=True)
    streams[file.name]={'stream':stream,'sha256':hashlib.sha256(file.read_bytes()).hexdigest()}
owners={}
reused=json.loads((root/'reused.json').read_text()) if (root/'reused.json').exists() else {}
for frame,row in reused.items():owners[int(frame)]=row['host']
for line in (root/'render.log').read_text().splitlines():
    m=re.search(r' done (\S+) 9 (\d+) ',line)
    if m:
        frame=int(m[2]);assert frame not in owners
        owners[frame]='sulab' if m[1].startswith('GPU-') else m[1]
assert set(owners)==set(range(300,348))
report={'selection':selection,'streams':streams,'frames':rows,'reused':reused,'machine_frames':{h:list(owners.values()).count(h) for h in ('sulab','max','studio')},'trials':reports}
(root/'validation.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
with Image.open('out/v1218/graded/0345.png') as old,Image.open(graded/'0345.png') as new:
    pair=Image.new('RGB',(2560,760),(24,27,31));pair.paste(old,(0,40));pair.paste(new,(1280,40))
    d=ImageDraw.Draw(pair);d.text((16,12),'V12.18 control',fill='white');d.text((1296,12),'V12.19 '+selection['case'].upper(),fill='white')
    pair.save(root/'compare-345.jpg',quality=96,subsampling=0)
tr=[]
for key,r in reports.items():
    p=r['parameters'];s=r['summary']
    tr.append('<tr>'+''.join(f'<td>{html.escape(str(v))}</td>' for v in [key.upper(),round(p['diameter']*1000),p['resolution'],round(s['core_width_m']['median']*1000,1),s['resolved_drops']['median'],s['short_round_drops']['median'],s['common_8mm_drops']['median'],str(s['unbroken_domain_frames'])+'/48'])+'</tr>')
page='''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>V12.19 喷流破碎参数对照</title><style>body{max-width:1600px;margin:24px auto;padding:0 20px;background:#191c20;color:#eee;font:17px/1.7 system-ui}video,img{width:100%;height:auto}a{color:#9bd9ff}h1{font-size:28px}table{border-collapse:collapse;width:100%;font-size:15px}td,th{border:1px solid #555;padding:8px;text-align:right}.scroll{overflow:auto}</style><h1>V12.19 · 喷流破碎参数对照</h1>'''
page+=f'<p>本轮选择 {selection["case"].upper()} 组制作 2 秒、24fps、720p 同机位动态。{html.escape(selection["reason"])}</p>'
page+='<video controls loop playsinline src="Hound-V12.19-720p.mp4"></video><p><a href="Hound-V12.19-720p.mp4">下载动态</a> · <a href="V12.19-review.zip">下载整包</a> · <a href="validation.json">参数与校验清单</a></p><p>左 V12.18，右本轮选中组，同步播放。</p><video controls loop playsinline src="V12.18-vs-V12.19.mp4"></video>'
page+='<h2>参数与形态比较</h2><p>A：原喷口＋增强入口扰动；B：小喷口＋原速度；C：小喷口＋提高速度。材质、碰撞体及其余主要求解设置保持一致。B/C 提高分辨率以匹配喷口采样精度。</p><div class="scroll"><table><tr><th>组</th><th>喷口 mm</th><th>分辨率</th><th>核心截面宽度 mm（中位）</th><th>可分辨水团/帧（中位）</th><th>短圆水团/帧（中位）</th><th>统一8.1mm门槛/帧（中位）</th><th>主流连到域边界</th></tr>'+''.join(tr)+'</table></div>'
page+='<p>水团由主流体网格的连通分量统计；不等同于次级 SPRAY/BUBBLE 粒子。可分辨门槛为两倍体素直径，另列统一 8.1 mm 门槛。截面宽度为局部几何近似，不能替代精确流量测量。</p><img src="geometry-48.jpg"><p>上图是相同缓存时刻的几何投影，非材质渲染；用于比较水体展开和分离形态。</p><img src="sequence.jpg"><img src="compare-345.jpg">'
page+=f'<p>视觉结论：{html.escape(selection["visual_assessment"])}</p><p>三个试验均固定 Blender 4.5.3，旧缓存保留。版本升级需另设对照，以免混入本轮参数效果。</p>'
(root/'index.html').write_text(page,encoding='utf8')
with zipfile.ZipFile(root/'V12.19-review.zip','w',zipfile.ZIP_DEFLATED) as z:
    for name in ('Hound-V12.19-720p.mp4','V12.18-vs-V12.19.mp4','index.html','validation.json','manifest.json','geometry-32.jpg','geometry-48.jpg','geometry-64.jpg','sequence.jpg','compare-345.jpg'):
        z.write(root/name,name)
print('Verified 48 unique frames, two synchronized 2-second videos, trial analyses and review archive',flush=True)
