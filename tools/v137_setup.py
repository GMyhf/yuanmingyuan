from pathlib import Path
import shutil,json,hashlib
import sys
stage=sys.argv[1]
assert stage in ('before','after')
root=Path('out/v137')/stage;root.mkdir(parents=True,exist_ok=True);project=root/'project';project.mkdir(exist_ok=False)
for p in ('src','tools'):shutil.copytree(p,project/p,ignore=shutil.ignore_patterns('__pycache__'))
for name in ('index.html','package.json','package-lock.json'):shutil.copy2(name,project/name)
for name in ('node_modules','generated'):(project/name).symlink_to(Path(name).resolve(),target_is_directory=True)
views=[
 ('正大光明檐下',[-6,5.4,488],[0,8.4,478],44),
 ('九州清晏南檐',[9,12,239],[0,6,221],40),
 ('圆明园殿瓦面',[-10,18,233],[0,9,218],37),
 ('九州前湖踏跺',[6,2.5,249],[0,1.3,236],40),
 ('蓬岛宫门',[814,5,-10],[809,5.5,-29],42),
 ('蓬岛水阶',[813,1.9,-9],[809,1,-20],36),
 ('蓬岛西驳岸',[789,2.3,-10],[798,1,-21],40),
 ('方壶中亭',[910,9,-294],[900,6,-329],42),
 ('方壶三跑踏跺',[904,3,-303],[900,2,-319],38),
 ('正觉寺山门',[1327,5,1174],[1322,5,1158],46),
 ('三圣殿檐枋',[1315,7,1120],[1322,7,1106],47),
 ('三圣殿屋面',[1337,23,1124],[1322,10,1103],44)]
rows=[dict(id=f'{i:02}',name=name,camera=dict(close=True,pos=pos,target=target,fov=fov)) for i,(name,pos,target,fov) in enumerate(views,1)]
if stage!='before':rows.extend(dict(id=f'tour{i:02}',tour=i) for i in (1,2,3,4,5,11,12,13,14,15,16))
(root/'views.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2))
(root/'source-manifest.json').write_text(json.dumps({str(p.relative_to(project)):hashlib.sha256(p.read_bytes()).hexdigest() for p in (project/'src').rglob('*.js')},indent=2))
