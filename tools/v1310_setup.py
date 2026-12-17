"""V13.10 快照：before/after 各建一份独立 project（拒绝覆盖），并把 v1310_worker 装进快照的 v132_worker.mjs。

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
root=Path('out/v1310')/stage;root.mkdir(parents=True,exist_ok=True);project=root/'project';project.mkdir(exist_ok=False)
for p in ('src','tools'):shutil.copytree(p,project/p,ignore=shutil.ignore_patterns('__pycache__'))
for name in ('index.html','package.json','package-lock.json'):shutil.copy2(name,project/name)
for name in ('node_modules','generated'):(project/name).symlink_to(Path(name).resolve(),target_is_directory=True)
shutil.copy2('tools/v1310_worker.mjs',project/'tools/v132_worker.mjs')

def cam(pos,target,fov):return dict(close=True,pos=pos,target=target,fov=fov)
views=[
 dict(name='正大光明殿南面近景',camera=cam([0,9,578],[0,12,492],48)),
 dict(name='正大光明殿西南斜视',camera=cam([95,30,540],[0,10,480],42)),
 dict(name='正大光明殿北面',camera=cam([0,14,420],[0,12,482],48)),
 dict(name='九州清晏殿南面',camera=cam([0,13,268],[0,11,186],50)),
 dict(name='九州清晏后抱厦',camera=cam([0,9,82],[0,8,146],50)),
 dict(name='九州清晏院落俯视',camera=cam([0,75,285],[0,6,170],45)),
 dict(name='后湖九岛俯瞰',camera=cam([-20,120,330],[0,4,0],55)),
 dict(name='上下天光正面',camera=cam([0,10,-92],[0,12,-185],50)),
 dict(name='上下天光北侧',camera=cam([-45,45,-245],[0,10,-182],45)),
 dict(name='天然图画',camera=cam([235,42,85],[185,8,0],45)),
 dict(name='坦坦荡荡',camera=cam([-246,42,78],[-185,8,0],45)),
 dict(name='慈云普护',camera=cam([135,42,-108],[90,8,-162],45)),
 dict(name='勤政亲贤',camera=cam([122,22,525],[68,5,470],50)),
 dict(name='茹古涵今',camera=cam([-196,42,184],[-141,8,141],45)),
 dict(name='杏花春馆',camera=cam([-55,38,-108],[-95,8,-159],45)),
 dict(name='碧桐书院',camera=cam([128,52,-30],[157,6,-98],45)),
 dict(name='镂月开云',camera=cam([205,46,110],[150,8,141],45)),
 dict(name='蓬岛瑶台正南',camera=cam([820,17,58],[820,10,-52],50)),
 dict(name='蓬岛正殿近景',camera=cam([820,12,-2],[820,12,-52],45)),
 dict(name='蓬岛东南斜视',camera=cam([885,28,8],[818,6,-62],45)),
 dict(name='方壶胜境正面中远',camera=cam([900,20,-262],[900,12,-420],42)),
 dict(name='方壶中亭三跑出阶',camera=cam([900,7,-300],[900,10,-380],50)),
 dict(name='方壶水中三亭与正殿',camera=cam([900,9,-346],[900,11,-398],50)),
 dict(name='方壶胜境东斜俯视',camera=cam([1015,62,-332],[900,12,-430],45)),
 dict(name='福海全景俯瞰',camera=cam([820,270,265],[820,0,-110],55)),
 dict(name='福海西岸',camera=cam([575,24,60],[650,4,-20],50)),
 dict(name='福海东南岸',camera=cam([1085,30,155],[985,4,65],50)),
]
rows=[dict(id=f'{i:02}',**v) for i,v in enumerate(views,1)]
tours=[(11,'全园鸟瞰')] if stage=='before' else [(1,'正大光明'),(2,'九州清晏'),(3,'上下天光'),(4,'蓬岛瑶台'),(5,'方壶胜境'),(11,'全园鸟瞰'),(12,'荷塘望九州清晏'),(13,'勤政亲贤游廊'),(14,'叠石拱桥'),(15,'正大光明铜鹤'),(16,'画舫望蓬岛'),(20,'院外古松')]
rows.extend(dict(id=f'tour{i:02}',tour=i,name=name) for i,name in tours)
(root/'views.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2))
(root/'source-manifest.json').write_text(json.dumps({str(p.relative_to(project)):hashlib.sha256(p.read_bytes()).hexdigest() for p in (project/'src').rglob('*.js')},indent=2))
print(stage,len(rows),'views')
