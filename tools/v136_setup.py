from pathlib import Path
import shutil,json,hashlib
import sys
stage=sys.argv[1]
assert stage in ('before','after','final')
root=Path('out/v136')/stage;root.mkdir(parents=True,exist_ok=True);project=root/'project';project.mkdir(exist_ok=False)
for p in ('src','tools'):shutil.copytree(p,project/p,ignore=shutil.ignore_patterns('__pycache__'))
for name in ('index.html','package.json','package-lock.json'):shutil.copy2(name,project/name)
for name in ('node_modules','generated'):(project/name).symlink_to(Path(name).resolve(),target_is_directory=True)
if stage!='before':
    p=project/'tools/v132_worker.mjs'
    s=p.read_text().replace('halls:window.engine.registry.auditedHalls','approaches:window.engine.registry.approaches,bridges:window.engine.registry.ringCrossings,banks:window.engine.registry.bankReview')
    p.write_text(s)
views=[
 ('前湖西桥',[-135,24,278],[-105,1,247],46),
 ('西桥南堍',[-118,9,272],[-105,1,260],48),
 ('前湖东岸',[76,17,270],[105,1,249],53),
 ('茹古涵今岛际',[-119,16,65],[-147,1,70],54),
 ('鉴碧亭南桥',[2030,23,942],[1990,1,927],51),
 ('鉴碧亭南堍',[1973,8,941],[1990,1,950],47),
 ('绮春西湾',[1063,9,1047],[1021,1,1004],49),
 ('福海西岸',[637,13,20],[577,2,16],53),
 ('福海南湾',[767,14,134],[740,1,175],48),
 ('九州环水',[15,300,336],[0,0,116],55)]
rows=[dict(id=f'{i:02}',name=name,camera=dict(pos=pos,target=target,fov=fov)) for i,(name,pos,target,fov) in enumerate(views,1)]
if stage!='before':rows.extend(dict(id=f'tour{i:02}',tour=i) for i in (1,2,3,4,5,11,12,14,16))
(root/'views.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2))
(root/'source-manifest.json').write_text(json.dumps({str(p.relative_to(project)):hashlib.sha256(p.read_bytes()).hexdigest() for p in (project/'src').rglob('*.js')},indent=2))
