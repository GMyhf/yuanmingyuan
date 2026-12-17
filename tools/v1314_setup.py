"""V13.14 快照：before/after 各建一份独立 project（拒绝覆盖），并把 v1314_worker 装进快照的 v132_worker.mjs。

机位说明（九州与福海同标准全景与近景核验）：
  * 01–27 为固定审查机位：正大光明殿（南面/西南斜视/北面）、九州清晏（南面/后抱厦/院落俯视）、后湖九岛俯瞰、
    上下天光（正面/北侧）、七座岛院（天然图画、坦坦荡荡、慈云普护、茹古涵今、杏花春馆、碧桐书院、镂月开云）、
    蓬岛瑶台（正南/正殿近景/东南斜视）、方壶胜境（正面中远/中亭三跑出阶/水中三亭与正殿/东斜俯视）、
    福海（全景俯瞰/西岸/东南岸）；
  * before 另带 tour11（全园鸟瞰）作改前参照，after 带 12 张导览回归（1–5、11–16、20）。
"""
from pathlib import Path
import shutil,json,hashlib
import sys
stage=sys.argv[1]
assert stage in ('before','after')
root=Path('out/v1314')/stage;root.mkdir(parents=True,exist_ok=True);project=root/'project';project.mkdir(exist_ok=False)
for p in ('src','tools'):shutil.copytree(p,project/p,ignore=shutil.ignore_patterns('__pycache__'))
for name in ('index.html','package.json','package-lock.json'):shutil.copy2(name,project/name)
for name in ('node_modules','generated'):(project/name).symlink_to(Path(name).resolve(),target_is_directory=True)
shutil.copy2('tools/v1314_worker.mjs',project/'tools/v132_worker.mjs')

def cam(pos,target,fov):return dict(close=True,pos=pos,target=target,fov=fov)
views=[
 dict(name='湛清轩',camera=cam([1400,40,300],[1400,4,392],50)),
 dict(name='畅和堂',camera=cam([1560,40,320],[1560,4,412],50)),
 dict(name='澄心堂',camera=cam([1270,45,510],[1270,4,602],50)),
 dict(name='含晖楼',camera=cam([1245,45,865],[1245,4,957],50)),
 dict(name='清夏斋',camera=cam([1600,40,502],[1600,4,594],50)),
 dict(name='招凉榭',camera=cam([1950,40,640],[1950,4,732],50)),
 dict(name='蔚藻堂',camera=cam([2050,40,630],[2050,4,722],50)),
 dict(name='鉴碧亭',camera=cam([1990,45,772],[1990,2,862],50)),
 dict(name='展诗应律',camera=cam([1480,45,862],[1480,4,952],50)),
 dict(name='绮春园南部俯瞰',camera=cam([1620,150,1120],[1620,0,760],55)),
 dict(name='绮春园中北俯瞰',camera=cam([1620,160,300],[1620,0,560],55)),
 dict(name='绮春园东部俯瞰',camera=cam([2150,140,860],[1900,0,700],55)),
]
rows=[dict(id=f'{i:02}',**v) for i,v in enumerate(views,1)]
tours=[(11,'全园鸟瞰')]
rows.extend(dict(id=f'tour{i:02}',tour=i,name=name) for i,name in tours)
(root/'views.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2))
(root/'source-manifest.json').write_text(json.dumps({str(p.relative_to(project)):hashlib.sha256(p.read_bytes()).hexdigest() for p in (project/'src').rglob('*.js')},indent=2))
print(stage,len(rows),'views')
