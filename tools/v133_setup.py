from pathlib import Path
import shutil,json,hashlib
import sys
stage=sys.argv[1]
assert stage in ('before','after')
root=Path('out/v133')/stage;root.mkdir(parents=True,exist_ok=True);project=root/'project';project.mkdir(exist_ok=False)
for p in ('src','tools'):shutil.copytree(p,project/p,ignore=shutil.ignore_patterns('__pycache__'))
for name in ('index.html','package.json','package-lock.json'):shutil.copy2(name,project/name)
for name in ('node_modules','generated'):(project/name).symlink_to(Path(name).resolve(),target_is_directory=True)
# 仅快照添加统计钩子；不改几何、材质、LOD、随机序列或正式源码。
p=project/'src/sites/changchun/site.js';s=p.read_text();needle='    this.out.groups.push(g);\n    this.out.stats.buildings++;'
addition='''    g.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(g);
    (this.engine.registry.auditBuildings ||= []).push({site:this.name,name:g.name,kind:o.kind||g.userData.kind||'hall',lod:this.lod,detail:this.detail,triangles:g.userData.triangles||0,min:bounds.min.toArray(),max:bounds.max.toArray(),reconstruction:g.userData.reconstruction});
'''
assert needle in s;p.write_text(s.replace(needle,addition+needle))

views=[
 ('三园总览',[800,2470,900],[760,0,135],53),
 ('大宫门与南墙',[170,140,815],[0,4,610],50),
 ('后湖九州',[90,560,290],[0,0,0],53),
 ('福海与蓬岛',[1150,620,510],[820,0,-75],50),
 ('黄花阵与北墙',[1170,160,-825],[1326,0,-690],50),
 ('含经堂',[1780,135,80],[1690,8,-80],50),
 ('海岳开襟',[1425,65,-20],[1345,12,-110],46),
 ('正觉寺园墙',[1450,130,1190],[1322,5,1077],60),
 ('绮春园水陆',[1750,620,1150],[1680,0,690],54),
 ('圆明长春交界',[1370,280,-460],[1200,0,-240],49),
 ('北界折角',[1030,195,-920],[1200,0,-715],49),
 ('南界折角',[1050,235,850],[1200,0,650],52)]
rows=[dict(id=f'{i:02}',name=name,camera=dict(pos=pos,target=target,fov=fov)) for i,(name,pos,target,fov) in enumerate(views,1)]
if stage=='after':rows.extend(dict(id=f'tour{i:02}',tour=i) for i in range(1,21))
(root/'views.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2))
(root/'source-manifest.json').write_text(json.dumps({str(p.relative_to(project)):hashlib.sha256(p.read_bytes()).hexdigest() for p in (project/'src').rglob('*.js')},indent=2))
