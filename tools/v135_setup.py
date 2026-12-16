from pathlib import Path
import shutil,json,hashlib
import sys
stage=sys.argv[1]
assert stage in ('before','after')
root=Path('out/v135')/stage;root.mkdir(parents=True,exist_ok=True);project=root/'project';project.mkdir(exist_ok=False)
for p in ('src','tools'):shutil.copytree(p,project/p,ignore=shutil.ignore_patterns('__pycache__'))
for name in ('index.html','package.json','package-lock.json'):shutil.copy2(name,project/name)
for name in ('node_modules','generated'):(project/name).symlink_to(Path(name).resolve(),target_is_directory=True)
# 快照记录实际生成的九州桥头，复用审查 worker 的 halls 统计字段。
if stage=='after':
    path=project/'src/sites/jiuzhou/sites.js'
    source=path.read_text()
    needle='  engine.footprints.addPath([[cx - ux * L2 / 2'
    assert source.count(needle)==1
    path.write_text(source.replace(needle, '  (engine.registry.auditedHalls ||= []).push({bridge:[[cx-ux*L2/2,cz-uz*L2/2],[cx+ux*L2/2,cz+uz*L2/2]]});\n'+needle))
views=[
 ('九洲环湖',[0,735,220],[0,0,25],53),
 ('前湖与九州中轴',[-90,262,514],[0,0,247],52),
 ('后湖望北',[20,68,85],[0,2,-122],58),
 ('绮春水网',[1640,850,875],[1640,0,675],53),
 ('西南水湾',[1160,210,1070],[1410,0,849],49),
 ('东南汊口',[2010,215,1075],[1920,0,800],46),
 ('福海与三岛',[820,715,167],[820,0,-90],52),
 ('福海西岸',[724,126,194],[573,0,-68],50)]
rows=[dict(id=f'{i:02}',name=name,camera=dict(pos=pos,target=target,fov=fov)) for i,(name,pos,target,fov) in enumerate(views,1)]
if stage!='before':rows.extend(dict(id=f'tour{i:02}',tour=i) for i in (1,2,3,4,5,11,12,14,16))
(root/'views.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2))
(root/'source-manifest.json').write_text(json.dumps({str(p.relative_to(project)):hashlib.sha256(p.read_bytes()).hexdigest() for p in (project/'src').rglob('*.js')},indent=2))
