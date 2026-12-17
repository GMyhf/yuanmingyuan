"""V13.18 快照：before-only 独立 project（拒绝覆盖），v1318_worker 装进快照的 v132_worker.mjs。

机位说明（灰瓦亮点连续移动镜头检验，模型零改动）：
  * m01–m16：沿镂月开云前院灰瓦屋面一条匀速纯平移推轨（16 帧，步长 0.20 m，总移 3.05 m），fov 37、close=true，
    起点即 V13.8「灰瓦亮点A」机位 [-10,18,233]→[0,9,218]；16 spp（静止质量参照）。
  * q01–q16：同一路径、1 spp（交互运动帧等效质量：renderStill(1) 与 renderInteractive(moving) 同为单样本、无抖动）。
"""
from pathlib import Path
import shutil,json,hashlib
import sys
stage=sys.argv[1]
assert stage in ('before',)
root=Path('out/v1318')/stage;root.mkdir(parents=True,exist_ok=True);project=root/'project';project.mkdir(exist_ok=False)
for p in ('src','tools'):shutil.copytree(p,project/p,ignore=shutil.ignore_patterns('__pycache__'))
for name in ('index.html','package.json','package-lock.json'):shutil.copy2(name,project/name)
for name in ('node_modules','generated'):(project/name).symlink_to(Path(name).resolve(),target_is_directory=True)
shutil.copy2('tools/v1318_worker.mjs',project/'tools/v132_worker.mjs')

def cam(t):return dict(close=True,pos=[-10+1.7*t,18-0.4*t,233-2.5*t],target=[0+1.7*t,9-0.35*t,218-2.5*t],fov=37)
rows=[]
for k in range(16):
    t=k/15
    rows.append(dict(id=f'm{k+1:02}',name='灰瓦移动 16spp',camera=cam(t),spp=16))
for k in range(16):
    t=k/15
    rows.append(dict(id=f'q{k+1:02}',name='灰瓦移动 1spp',camera=cam(t),spp=1))
(root/'views.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2))
(root/'source-manifest.json').write_text(json.dumps({str(p.relative_to(project)):hashlib.sha256(p.read_bytes()).hexdigest() for p in (project/'src').rglob('*.js')},indent=2))
print(stage,len(rows),'views')
