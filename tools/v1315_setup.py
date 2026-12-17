"""V13.15 快照：before-only 独立 project（拒绝覆盖），v1315_worker 装进快照的 v132_worker.mjs。

机位说明（三园总图与可游览路线核对）：
  * 01–06：三园总图俯视、中轴俯视、长春园俯视、福海俯瞰、园界西南角、园界北界与西洋楼；tour11 全园鸟瞰。
"""
from pathlib import Path
import shutil,json,hashlib
import sys
stage=sys.argv[1]
assert stage in ('before',)
root=Path('out/v1315')/stage;root.mkdir(parents=True,exist_ok=True);project=root/'project';project.mkdir(exist_ok=False)
for p in ('src','tools'):shutil.copytree(p,project/p,ignore=shutil.ignore_patterns('__pycache__'))
for name in ('index.html','package.json','package-lock.json'):shutil.copy2(name,project/name)
for name in ('node_modules','generated'):(project/name).symlink_to(Path(name).resolve(),target_is_directory=True)
shutil.copy2('tools/v1315_worker.mjs',project/'tools/v132_worker.mjs')

def cam(pos,target,fov):return dict(close=True,pos=pos,target=target,fov=fov)
views=[
 dict(name='三园总图俯视',camera=cam([760,1600,150],[760,0,151],63)),
 dict(name='中轴俯视',camera=cam([0,800,240],[0,0,240.01],60)),
 dict(name='长春园俯视',camera=cam([1690,620,-60],[1690,0,-61],58)),
 dict(name='福海俯瞰',camera=cam([820,520,-60],[820,0,-60.01],52)),
 dict(name='园界西南角',camera=cam([1150,300,1420],[1030,0,1140],55)),
 dict(name='园界北界与西洋楼',camera=cam([1700,320,-480],[1700,0,-700],55)),
]
rows=[dict(id=f'{i:02}',**v) for i,v in enumerate(views,1)]
tours=[(11,'全园鸟瞰')]
rows.extend(dict(id=f'tour{i:02}',tour=i,name=name) for i,name in tours)
(root/'views.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2))
(root/'source-manifest.json').write_text(json.dumps({str(p.relative_to(project)):hashlib.sha256(p.read_bytes()).hexdigest() for p in (project/'src').rglob('*.js')},indent=2))
print(stage,len(rows),'views')
