"""V13.8 快照：before/after 各建一份独立 project（拒绝覆盖），并把 v138_worker 装进快照的 v132_worker.mjs。

机位说明：
  * 04/05/06 用 shotId（不带 camera），worker 直接按 src/world/shots.js 的实时机位与 looks.js 布光出图，
    after 阶段改第 18 景机位后自动跟随，不需要在这里复制坐标；
  * 13/14、15/16、04/05 是同机位诊断对（去植被 / 去地被 / 去修剪松）；
  * before 额外带一张 tour16 基线，用于证明压顶柳门控改成按镜头 id 后镜头 16 本身不变。
"""
from pathlib import Path
import shutil,json,hashlib
import sys
stage=sys.argv[1]
assert stage in ('before','after')
root=Path('out/v138')/stage;root.mkdir(parents=True,exist_ok=True);project=root/'project';project.mkdir(exist_ok=False)
for p in ('src','tools'):shutil.copytree(p,project/p,ignore=shutil.ignore_patterns('__pycache__'))
for name in ('index.html','package.json','package-lock.json'):shutil.copy2(name,project/name)
for name in ('node_modules','generated'):(project/name).symlink_to(Path(name).resolve(),target_is_directory=True)
shutil.copy2('tools/v138_worker.mjs',project/'tools/v132_worker.mjs')

def cam(pos,target,fov):return dict(close=True,pos=pos,target=target,fov=fov)
views=[
 dict(name='抱厦北立面',camera=cam([9,5,122],[0,5.6,139],42)),
 dict(name='抱厦东侧长焦',camera=cam([30,7.5,137.5],[0,5.5,139.5],32)),
 dict(name='抱厦俯视交接',camera=cam([0.1,30,132],[0,5,139.5],35)),
 dict(name='第18景原机位',shotId=18),
 dict(name='第18景去修剪松',shotId=18,diagnosticHideMaterials=['xyTopiary']),
 dict(name='大水法石龛正面',shotId=9),
 dict(name='正觉寺东侧',camera=cam([1440,26,1130],[1362,2,1100],45)),
 dict(name='正觉寺全院俯视',camera=cam([1322,150,1230],[1322,0,1100],40)),
 dict(name='绮春西南墙段',camera=cam([1150,60,1260],[1139,2,1112],50)),
 dict(name='西南折点近景',camera=cam([1004,9,1215],[997.5,2.5,1177.5],50)),
 dict(name='西南湾水系',camera=cam([1120,55,1010],[1120,0,950],55)),
 dict(name='蓬岛正殿檐下',camera=cam([809,6.2,-42],[809,7.2,-59],40)),
 dict(name='蓬岛西驳岸',camera=cam([789,2.3,-10],[798,1,-21],40)),
 dict(name='蓬岛西驳岸去植被',camera=cam([789,2.3,-10],[798,1,-21],40),diagnosticHide=['vegetation']),
 dict(name='正觉寺山门草地',camera=cam([1327,5,1174],[1322,5,1158],46)),
 dict(name='正觉寺山门草地去地被',camera=cam([1327,5,1174],[1322,5,1158],46),diagnosticHide=['flora']),
 dict(name='灰瓦亮点A',camera=cam([-10,18,233],[0,9,218],37)),
 dict(name='灰瓦亮点B',camera=cam([-9.4,18,233],[0.6,9,218],37)),
]
rows=[dict(id=f'{i:02}',**v) for i,v in enumerate(views,1)]
tours=[(16,'画舫望蓬岛')] if stage=='before' else [(2,'九州清晏'),(4,'蓬岛瑶台'),(9,'大水法'),(11,'全园鸟瞰'),(12,'荷塘望九州清晏'),(13,'勤政亲贤游廊'),(16,'画舫望蓬岛'),(18,'大水法石作')]
rows.extend(dict(id=f'tour{i:02}',tour=i,name=name) for i,name in tours)
(root/'views.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2))
(root/'source-manifest.json').write_text(json.dumps({str(p.relative_to(project)):hashlib.sha256(p.read_bytes()).hexdigest() for p in (project/'src').rglob('*.js')},indent=2))
print(stage,len(rows),'views')
