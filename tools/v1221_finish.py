"""两组同版本、同机位动态的汇集校验与离线交付。"""
from pathlib import Path
import hashlib,json,subprocess as sp,zipfile,re,html
import numpy as np
from PIL import Image,ImageDraw
from v1210_grade import grade
root=Path('out/v1221');control=Path('out/v1221-control')
assert all((p/'collected').exists() for p in (root,control))
reports={k:json.loads((root/f'analysis-{k}.json').read_text()) for k in ('control','combo','old_a')}
manifest=json.loads((root/'manifest.json').read_text())
for case in ('control','combo'):
    for name,digest in manifest['cases'][case]['geometry_sha256'].items():
        assert hashlib.sha256((root/case/'geo'/name).read_bytes()).hexdigest()==digest
frames_report={};movies={};owners_all={}
chosen=(300,309,319,328,338,347)
sheet=Image.new('RGB',(1920,1540),(24,27,31));draw=ImageDraw.Draw(sheet)
for case,folder in [('control',control),('combo',root)]:
    frames=folder/'1280/9';graded=folder/'graded';graded.mkdir(exist_ok=True)
    expected=[frames/f'{f:04}.png' for f in range(300,348)]
    assert set(frames.glob('[0-9]*.png'))==set(expected)
    rows=[];seen=set();prev=None
    for f,path in zip(range(300,348),expected):
        with Image.open(path) as raw:
            raw.load();assert raw.size==(1280,720);pic=grade(raw)
        pic.save(graded/path.name)
        digest=hashlib.sha256(path.read_bytes()).hexdigest();assert digest not in seen;seen.add(digest)
        luma=np.einsum('ijk,k->ij',np.asarray(pic,dtype=float),np.array([.2126,.7152,.0722]))
        row={'frame':f,'cache_frame':f-275,'sha256':digest,'mean_luma':float(luma.mean())}
        if prev is not None:
            delta=abs(luma-prev);row.update(luma_step=float(abs(luma.mean()-prev.mean())),background_mad=float(delta[30:135,450:930].mean()))
        prev=luma;rows.append(row)
        if f in chosen:
            i=chosen.index(f);x=i%3*640;y=i//3*380+(0 if case=='control' else 780)
            sheet.paste(pic.resize((640,360),Image.Resampling.LANCZOS),(x,y+20))
            draw.text((x+12,y+3),f'{case} | {f} | {(f-300)/24:.3f}s',fill='white')
    frames_report[case]=rows
    movie=root/f'V12.21-{case}-720p.mp4'
    sp.run(['ffmpeg','-v','error','-y','-framerate','24','-start_number','300','-i',str(graded/'%04d.png'),'-frames:v','48','-c:v','libx264','-preset','slow','-crf','15','-pix_fmt','yuv420p','-movflags','+faststart',str(movie)],check=True)
    movies[case]=movie
    owners={}
    for line in (folder/'render.log').read_text().splitlines():
        m=re.search(r' done (\S+) 9 (\d+) ',line)
        if m:
            frame=int(m[2]);assert frame not in owners
            owners[frame]='sulab' if m[1].startswith('GPU-') else m[1]
    assert set(owners)==set(range(300,348));owners_all[case]=owners
sheet.save(root/'sequence.jpg',quality=95)
comparison=root/'V12.21-control-vs-combo.mp4'
sp.run(['ffmpeg','-v','error','-y','-i',str(movies['control']),'-i',str(movies['combo']),'-filter_complex','[0:v][1:v]hstack=inputs=2[v]','-map','[v]','-frames:v','48','-c:v','libx264','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',str(comparison)],check=True)
streams={}
for movie,width in [(p,1280) for p in movies.values()]+[(comparison,2560)]:
    data=json.loads(sp.check_output(['ffprobe','-v','error','-show_entries','stream=width,height,duration,r_frame_rate:frame=best_effort_timestamp_time','-of','json',str(movie)]))
    stream=data['streams'][0]
    assert (stream['width'],stream['height'],stream['r_frame_rate'],float(stream['duration']))==(width,720,'24/1',2)
    assert len(data['frames'])==48 and all(abs(float(f['best_effort_timestamp_time'])-i/24)<1e-6 for i,f in enumerate(data['frames']))
    sp.run(['ffmpeg','-v','error','-xerror','-i',str(movie),'-f','null','-'],check=True)
    streams[movie.name]={'stream':stream,'sha256':hashlib.sha256(movie.read_bytes()).hexdigest()}
# 对照新求解与旧A的逐数组比较，不以版本号替代验证。
version_rows=[]
for f in range(25,73):
    with np.load(root/f'control/geo/{f:04}.npz') as new,np.load(f'out/v1219/a/geo/{f:04}.npz') as old:
        version_rows.append({'cache_frame':f,'equal_arrays':{k:bool(k in old and np.array_equal(new[k],old[k])) for k in new.files}})
(root/'control-version-comparison.json').write_text(json.dumps(version_rows,indent=2)+'\n')
summary=reports['combo']['summary']
assessment_path=root/'assessment.json'
assessment=json.loads(assessment_path.read_text()) if assessment_path.exists() else {'visual_pass':None,'text':'动态与几何已生成，尚待视觉复核；不自动启动4K。'}
report={'solver_version':'4.5.18','renderer_version':'5.2.5','streams':streams,'frames':frames_report,'owners':owners_all,'machine_frames':{h:sum(list(owners.values()).count(h) for owners in owners_all.values()) for h in ('sulab','max','studio')},'trials':reports,'assessment':assessment}
(root/'validation.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
# 同帧图：控制与组合一一对应，无时间偏移。
for f in (307,323,339,345):
    pair=Image.new('RGB',(2560,760),(24,27,31));d=ImageDraw.Draw(pair)
    for i,(name,folder) in enumerate([('CONTROL: 23 mm, strong',control),('COMBO: 16 mm, strong',root)]):
        with Image.open(folder/f'graded/{f:04}.png') as im:pair.paste(im,(i*1280,40))
        d.text((i*1280+16,12),f'{name} | frame {f} | Blender 4.5.18',fill='white')
    pair.save(root/f'compare-{f}.jpg',quality=96,subsampling=0)
tr=[]
for key,r in reports.items():
    p=r['parameters'];s=r['summary']
    values=[key,round(p['diameter']*1000),p['resolution'],round(s['core_width_m']['median']*1000,1),s['resolved_drops']['median'],s['short_round_drops']['median'],s['common_8mm_drops']['median'],str(s['unbroken_domain_frames'])+'/48',s['longest_breakup_candidate_run']]
    tr.append('<tr>'+''.join(f'<td>{html.escape(str(v))}</td>' for v in values)+'</tr>')
page='''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>V12.21 小喷口＋强扰动</title><style>body{max-width:1600px;margin:24px auto;padding:0 20px;background:#191c20;color:#eee;font:17px/1.7 system-ui}video,img{width:100%;height:auto}a{color:#9bd9ff}h1{font-size:28px}table{border-collapse:collapse;width:100%;font-size:15px}td,th{border:1px solid #555;padding:8px;text-align:right}.scroll{overflow:auto}</style><h1>V12.21 · 小喷口＋强扰动</h1>'''
page+='<p>圆明园重建中的局部水流试验。<a href="../../docs/PROJECT_PLAN.md">全园总计划</a> · <a href="../project-plan/index.html">二十景覆盖清单</a>。本轮结束后返回全园空间与建筑覆盖审查。</p>'
page+=f'<p>{html.escape(assessment["text"])}</p><p>左：23 mm 强扰动控制组；右：16 mm 强扰动组合组。两组均为独立 4.5.18 新求解、同材质／机位／基础速度，2 秒、24 fps。分辨率分别224与320，以维持喷口采样格数；不能把全部差异只归因于直径。</p>'
page+='<video controls loop playsinline src="V12.21-control-vs-combo.mp4"></video><p><a href="V12.21-combo-720p.mp4">组合组动态</a> · <a href="V12.21-control-720p.mp4">控制组动态</a> · <a href="V12.21-review.zip">完整评审包</a> · <a href="validation.json">校验及指标</a></p>'
page+='<div class="scroll"><table><tr><th>组</th><th>喷口 mm</th><th>格数</th><th>截面宽 mm 中位</th><th>水团 中位</th><th>短圆水团 中位</th><th>≥8.1mm水团 中位</th><th>主流到域末端</th><th>候选断裂最长连续帧数</th></tr>'+''.join(tr)+'</table></div>'
page+='<p>old_a 为4.5.3旧求解参照。脱落水团不是次级粒子；截面为几何近似。候选断裂要求源连通体仍穿过唇口、不接触开放域边界且有下游分离水团，再结合动态判断。旧缓存保留，本轮不改网格半径制造破碎。</p>'
page+='<img src="sequence.jpg"><img src="compare-345.jpg"><p>下图为工程几何投影，不是材质效果图。</p><img src="geometry-48.jpg"><p>'
page+='三机按唯一帧统计：'+html.escape(str(report['machine_frames']))+'，共96张新720p源帧。影片帧数、时间戳、完整解码与源帧校验通过。未启动整部影片或发布。</p></html>'
(root/'index.html').write_text(page,encoding='utf8')
with zipfile.ZipFile(root/'V12.21-review.zip','w',zipfile.ZIP_DEFLATED) as z:
    for name in ['index.html','validation.json','manifest.json','control-version-comparison.json','sequence.jpg','geometry-32.jpg','geometry-48.jpg','geometry-64.jpg',*streams.keys(),*[f'compare-{f}.jpg' for f in (307,323,339,345)]]:z.write(root/name,'out/v1221/'+name)
    z.write('docs/PROJECT_PLAN.md','docs/PROJECT_PLAN.md');z.write('docs/PROJECT_COVERAGE.md','docs/PROJECT_COVERAGE.md')
    for name in ('index.html','inventory.json'):z.write(Path('out/project-plan')/name,'out/project-plan/'+name)
    for p in sorted(Path('views').glob('[0-9]*.jpg')):z.write(p,str(p))
    z.writestr('README.txt','Open out/v1221/index.html for the experiment, or out/project-plan/index.html for the existing whole-garden views.\n')
with zipfile.ZipFile(root/'V12.21-review.zip') as z:assert z.testzip() is None
print('Validated 96 unique case/frame pairs, synchronized videos, cache manifest and review archive',flush=True)
print(json.dumps({'combo_summary':summary,'machines':report['machine_frames']},ensure_ascii=False),flush=True)
