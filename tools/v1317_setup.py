"""V13.17 快照：before/after 各建一份独立 project（拒绝覆盖），并把 v1317_worker 装进快照的 v132_worker.mjs。

机位说明（大水法花坛×观水法 1 m 重叠 A 闸小修：花坛南端局部 z 52→51）：
  * 01 观水法望大水法（v139 审查 12 号机位同参）　02 花坛与观水法石板交界俯视（近看裁边缝）　03 大水法花坛俯瞰（花坛全貌）；
  * 导览机位（两阶段同机位回归）：9 大水法、18 大水法石作（受影响，记录差）；8 海晏堂西面、10 远瀛观、17 海晏堂兽首（不受影响，断言像素一致）。
"""
from pathlib import Path
import shutil,json,hashlib
import sys
stage=sys.argv[1]
assert stage in ('before','after')
root=Path('out/v1317')/stage;root.mkdir(parents=True,exist_ok=True);project=root/'project';project.mkdir(exist_ok=False)
for p in ('src','tools'):shutil.copytree(p,project/p,ignore=shutil.ignore_patterns('__pycache__'))
for name in ('index.html','package.json','package-lock.json'):shutil.copy2(name,project/name)
for name in ('node_modules','generated'):(project/name).symlink_to(Path(name).resolve(),target_is_directory=True)
shutil.copy2('tools/v1317_worker.mjs',project/'tools/v132_worker.mjs')

def cam(pos,target,fov):return dict(close=True,pos=pos,target=target,fov=fov)
views=[
 dict(name='观水法望大水法',camera=cam([1712,3.0,-544],[1712,4,-580],55)),
 dict(name='花坛与观水法石板交界',camera=cam([1722,6,-542],[1720,0.4,-558],50)),
 dict(name='大水法花坛俯瞰',camera=cam([1712,34,-524],[1712,0,-568],55)),
]
rows=[dict(id=f'{i:02}',**v) for i,v in enumerate(views,1)]
tours=[(9,'大水法'),(18,'大水法石作'),(8,'海晏堂西面'),(10,'远瀛观'),(17,'海晏堂兽首')]
rows.extend(dict(id=f'tour{i:02}',tour=i,name=name) for i,name in tours)
(root/'views.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2))
(root/'source-manifest.json').write_text(json.dumps({str(p.relative_to(project)):hashlib.sha256(p.read_bytes()).hexdigest() for p in (project/'src').rglob('*.js')},indent=2))
print(stage,len(rows),'views')
