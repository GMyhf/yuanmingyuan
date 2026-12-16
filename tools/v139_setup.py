"""V13.9 快照：before/after 各建一份独立 project（拒绝覆盖），并把 v139_worker 装进快照的 v132_worker.mjs。

机位说明（西洋楼整体一致性审查）：
  * 01–20 为固定审查机位：谐奇趣（南面/西南俯视/北侧/码头湖岸）、海晏堂（西面/生肖池/东侧蓄水楼/北侧）、
    远瀛观（正面/东侧/背立面）、观水法望大水法、养雀笼、方外观、黄花阵南门、线法山东门/西门/盘山道、
    方河与线法画、主带俯视；
  * before 另带 tour11（全园鸟瞰）作改前参照，after 带 9 张导览回归（6–10、11、17–19）。
"""
from pathlib import Path
import shutil,json,hashlib
import sys
stage=sys.argv[1]
assert stage in ('before','after')
root=Path('out/v139')/stage;root.mkdir(parents=True,exist_ok=True);project=root/'project';project.mkdir(exist_ok=False)
for p in ('src','tools'):shutil.copytree(p,project/p,ignore=shutil.ignore_patterns('__pycache__'))
for name in ('index.html','package.json','package-lock.json'):shutil.copy2(name,project/name)
for name in ('node_modules','generated'):(project/name).symlink_to(Path(name).resolve(),target_is_directory=True)
shutil.copy2('tools/v139_worker.mjs',project/'tools/v132_worker.mjs')

def cam(pos,target,fov):return dict(close=True,pos=pos,target=target,fov=fov)
views=[
 dict(name='谐奇趣南面近景',camera=cam([1330,12,-442],[1330,12,-520],48)),
 dict(name='谐奇趣西南斜俯视',camera=cam([1235,55,-430],[1330,10,-520],40)),
 dict(name='谐奇趣北侧',camera=cam([1330,14,-605],[1330,11,-520],45)),
 dict(name='谐奇趣码头湖岸',camera=cam([1330,4,-432],[1330,2,-470],50)),
 dict(name='海晏堂西面近景',camera=cam([1488,10,-575],[1545,8,-575],50)),
 dict(name='海晏堂生肖池近景',camera=cam([1508,4.5,-575],[1538,2.5,-575],55)),
 dict(name='海晏堂东侧蓄水楼',camera=cam([1665,22,-575],[1560,10,-575],45)),
 dict(name='海晏堂北侧',camera=cam([1556,14,-645],[1556,10,-575],45)),
 dict(name='远瀛观正面近景',camera=cam([1712,12,-608],[1712,10,-645],50)),
 dict(name='远瀛观东侧全景',camera=cam([1784,16,-645],[1712,12,-645],50)),
 dict(name='远瀛观背立面',camera=cam([1712,26,-705],[1712,12,-645],50)),
 dict(name='观水法望大水法',camera=cam([1712,3.0,-544],[1712,4,-580],55)),
 dict(name='养雀笼西向',camera=cam([1335,7,-585],[1368,8,-585],50)),
 dict(name='方外观南面',camera=cam([1476,8,-566],[1450,6,-596],48)),
 dict(name='黄花阵南门',camera=cam([1326,8,-598],[1326,6,-660],55)),
 dict(name='线法山东门',camera=cam([1890,8,-581],[2010,2,-581],55)),
 dict(name='线法山西门',camera=cam([1765,14,-579],[1792,5,-579],42)),
 dict(name='线法山盘山道',camera=cam([1854,44,-515],[1854,6,-579],45)),
 dict(name='方河与线法画',camera=cam([2050,4,-581],[2125,4,-581],50)),
 dict(name='西洋楼主带俯视',camera=cam([1697,330,-250],[1697,0,-585],52)),
]
rows=[dict(id=f'{i:02}',**v) for i,v in enumerate(views,1)]
tours=[(11,'全园鸟瞰')] if stage=='before' else [(6,'谐奇趣南面'),(7,'万花阵'),(8,'海晏堂西面'),(9,'大水法'),(10,'远瀛观'),(11,'全园鸟瞰'),(17,'海晏堂兽首'),(18,'大水法石作'),(19,'万花阵')]
rows.extend(dict(id=f'tour{i:02}',tour=i,name=name) for i,name in tours)
(root/'views.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2))
(root/'source-manifest.json').write_text(json.dumps({str(p.relative_to(project)):hashlib.sha256(p.read_bytes()).hexdigest() for p in (project/'src').rglob('*.js')},indent=2))
print(stage,len(rows),'views')
