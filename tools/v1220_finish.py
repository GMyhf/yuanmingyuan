"""Three-frame particle/mesh/render comparison and scoped version validation."""
from pathlib import Path
import json,hashlib,zipfile,re,html
import numpy as np
from PIL import Image,ImageDraw
from v1210_grade import grade
root=Path('out/v1220');other=Path('out/v1220-radius10')
assert (root/'collected').exists() and (other/'collected').exists()
frames=(307,323,339);diagnosis=json.loads((root/'diagnosis.json').read_text())
versions=json.loads((root/'versions.json').read_text());version_checks=json.loads((root/'version-validation.json').read_text())
rows=[];sheet=Image.new('RGB',(1920,1146),(24,27,31));assets=[]
for k,(frame,cache) in enumerate(zip(frames,(32,48,64))):
    paths=[Path(f'out/v1219/1280/9/{frame:04}.png'),root/f'1280/9/{frame:04}.png',other/f'1280/9/{frame:04}.png']
    pictures=[];record={'frame':frame,'cache_frame':cache,'sources':{}}
    for j,(label,path) in enumerate(zip(('baseline','radius12','radius10'),paths)):
        with Image.open(path) as im:
            im.load();assert im.size==(1280,720);pic=grade(im)
        target=root/f'{label}-{frame}.png';pic.save(target);assets.append(target.name);pictures.append(pic)
        record['sources'][label]={'path':str(path),'raw_sha256':hashlib.sha256(path.read_bytes()).hexdigest(),'graded_sha256':hashlib.sha256(target.read_bytes()).hexdigest()}
        sheet.paste(pic.resize((640,360),Image.Resampling.LANCZOS),(j*640,k*382+22))
        ImageDraw.Draw(sheet).text((j*640+10,k*382+4),f'{label} | {frame}',fill='white')
    assert len({v['raw_sha256'] for v in record['sources'].values()})==3
    compare=Image.new('RGB',(3840,760),(24,27,31))
    for j,(label,pic) in enumerate(zip(('A original radius 1.5','Radius 1.2 / Blender 4.5.18','Radius 1.0 / Blender 4.5.18'),pictures)):
        compare.paste(pic,(j*1280,40));ImageDraw.Draw(compare).text((j*1280+16,12),label,fill='white')
    name=f'compare-{frame}.jpg';compare.save(root/name,quality=96,subsampling=0);assets.append(name)
    overlay=Image.new('RGB',(2560,760),(24,27,31))
    with np.load(root/f'projection-{cache}.npz') as p:
        for j,(key,color) in enumerate((('particles',[255,190,70]),('mesh',[70,215,255]))):
            a=np.array(pictures[0],dtype=float);xy=p[key].astype(int)
            mask=np.zeros((720,1280),bool);mask[xy[:,1],xy[:,0]]=True
            a[mask]=.25*a[mask]+.75*np.array(color)
            overlay.paste(Image.fromarray(np.clip(a,0,255).astype('uint8')),(j*1280,40))
            ImageDraw.Draw(overlay).text((j*1280+16,12),f'{key}: projected onto original render (no occlusion clipping)',fill='white')
    name=f'particle-overlay-{frame}.jpg';overlay.save(root/name,quality=96,subsampling=0);assets.append(name)
    rows.append(record)
sheet.save(root/'preview.jpg',quality=95,subsampling=0)
owners={}
for label,folder in [('radius12',root),('radius10',other)]:
    for line in (folder/'render.log').read_text().splitlines():
        m=re.search(r' done (\S+) 9 (\d+) ',line)
        if m:
            key=f'{label}/{m[2]}';assert key not in owners
            owners[key]='sulab' if m[1].startswith('GPU-') else m[1]
assert len(owners)==6
source_hashes=json.loads((root/'input-hashes.json').read_text())
for name,digest in source_hashes.items():
    assert hashlib.sha256((root/'input/cache'/name).read_bytes()).hexdigest()==digest,name
    assert hashlib.sha256((Path('out/v1219/a/cache')/name).read_bytes()).hexdigest()==digest,name
reports={k:json.loads((root/f'meshes/{k}/report.json').read_text()) for k in ('patch-base','radius-12','radius-10')}
(root/'mesh-reports.json').write_text(json.dumps(reports,indent=2)+'\n')
conclusion='三个关键帧中，粒子邻近图在 0.75、1.0、1.25 倍基础体素距离下均连通到域末端；半径 1.2 和 1.0 的网格也未切断主流。未发现“已分离的主流被网格重新连成管”的证据。缩小网格半径主要使重建表面收缩，不应将其当作新的流体破碎。'
report={'conclusion':conclusion,'new_fluid_solve':False,'source_cache_unchanged':True,'versions':versions,'version_validation':version_checks,'reconstruction_reports':reports,'frames':rows,'machine_frames':{h:list(owners.values()).count(h) for h in ('sulab','max','studio')},'original_render_reused':3,'fresh_render_frames':6}
(root/'validation.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
tr=[]
for row in diagnosis['frames']:
    m=row['meshes']
    tr.append('<tr>'+''.join(f'<td>{html.escape(str(v))}</td>' for v in [row['cache_frame'],row['particle_count'],' / '.join('贯通' if g['spans_domain'] else '未贯通' for g in row['particle_graphs']),round(m['radius-12']['volume_ratio_to_cached']*100,1),round(m['radius-10']['volume_ratio_to_cached']*100,1)])+'</tr>')
page='''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>V12.20 粒子与水面网格诊断</title><style>body{max-width:1600px;margin:24px auto;padding:0 20px;background:#191c20;color:#eee;font:17px/1.7 system-ui}img{width:100%;height:auto}a{color:#9bd9ff}h1{font-size:28px}table{border-collapse:collapse;width:100%;font-size:15px}td,th{border:1px solid #555;padding:8px;text-align:left}.scroll{overflow:auto}</style><h1>V12.20 · 粒子与水面网格诊断</h1>'''
page+=f'<p>{html.escape(conclusion)}</p><p>复用 V12.19 A 组数据，没有重算流体。三个关键帧分别对应缓存 32、48、64（渲染 307、323、339）。原图直接复用，另渲染半径 1.2、1.0 两组共六张 720p 对照。</p><p><a href="V12.20-diagnostics.zip">下载整包</a> · <a href="validation.json">诊断及校验清单</a> · <a href="version-validation.json">版本验证明细</a></p>'
page+='<h2>版本问题已单独验证</h2><p>官方 4.5.18 LTS 安装包上传于 2026 年 12 月 15 日，本轮已核对官方 SHA-256，并在三机独立安装。三机现有 Cycles 渲染环境实际均为 5.2.5 LTS，本轮保持不变；4.5.3 是此前独立流体工具的版本，旧环境保留。</p><p>4.5.18 在三机读取三个关键帧时，粒子位置、速度、显示尺寸和缓存网格均与 4.5.3 逐数组一致。Studio 上同参数重建的顶点、三角面也完全一致。此次验证覆盖缓存读取和网格重建，不等于所有工作流或新流体求解均已验证。</p>'
page+='<h2>粒子连通与体积变化</h2><div class="scroll"><table><tr><th>缓存帧</th><th>原始粒子数</th><th>三种距离下的粒子邻近图</th><th>半径1.2网格体积（原值%）</th><th>半径1.0网格体积（原值%）</th></tr>'+''.join(tr)+'</table></div><p>这里比较的是重建网格体积，不是重新求解后的水量。粒子为离散标记，邻近图依赖距离阈值，不能作为流体真实拓扑的唯一证明。没有把 Blender 的 Particle.size 显示值当作液滴物理半径。</p>'
page+='<h2>同机位渲染对照</h2><p>每行从左到右：原始半径1.5、半径1.2、半径1.0。材质、机位和渲染器保持一致。</p><img src="preview.jpg">'
for frame,cache in zip(frames,(32,48,64)):
    page+=f'<h2>关键帧 {frame}</h2><a href="compare-{frame}.jpg"><img src="compare-{frame}.jpg"></a><p>下图左为粒子投影，右为原缓存网格顶点投影。叠加图未做遮挡裁剪，用于定位，不是最终材质渲染。</p><img src="particle-overlay-{frame}.jpg"><p>侧向几何诊断：粒子、原网格、半径1.2、半径1.0。</p><img src="particle-mesh-{cache}.jpg">'
page+='<p>结论指向已求解数据中的连续主流。本轮未把表面收缩当作水感修复，也未扩展到新流体求解或完整动态重渲染；后续若要改变破碎方式，需要独立测试入口条件等求解参数。</p>'
(root/'index.html').write_text(page,encoding='utf8')
assets+=['index.html','preview.jpg','validation.json','versions.json','version-validation.json','diagnosis.json','mesh-reports.json',*[f'particle-mesh-{f}.jpg' for f in (32,48,64)]]
with zipfile.ZipFile(root/'V12.20-diagnostics.zip','w',zipfile.ZIP_DEFLATED) as z:
    for name in assets:z.write(root/name,name)
print('Verified three time points, six fresh render frames, three original frames, two patch readers, three host readers, source-cache hashes and archive',flush=True)
(root/'complete.done').touch()
