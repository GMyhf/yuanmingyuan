from pathlib import Path
import shutil,json,hashlib
import sys
stage=sys.argv[1]
assert stage in ('before','after','detail')
root=Path('out/v134')/stage;root.mkdir(parents=True,exist_ok=True);project=root/'project';project.mkdir(exist_ok=False)
for p in ('src','tools'):shutil.copytree(p,project/p,ignore=shutil.ignore_patterns('__pycache__'))
for name in ('index.html','package.json','package-lock.json'):shutil.copy2(name,project/name)
for name in ('node_modules','generated'):(project/name).symlink_to(Path(name).resolve(),target_is_directory=True)
# 仅快照添加统计钩子；不改几何、材质、LOD、随机序列或正式源码。
p=project/'src/sites/changchun/site.js';s=p.read_text();needle='    this.out.groups.push(g);\n    this.out.stats.buildings++;'
addition='''    g.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(g);
    (this.engine.registry.auditBuildings ||= []).push({site:this.name,name:g.name,bays:g.userData.reconstruction?.spec?.bays,kind:o.kind||g.userData.kind||'hall',lod:this.lod,detail:this.detail,triangles:g.userData.triangles||0,min:bounds.min.toArray(),max:bounds.max.toArray(),reconstruction:g.userData.reconstruction});
'''
assert needle in s;p.write_text(s.replace(needle,addition+needle))

# 仅在审查快照记录两区的实际建造参数。
for module,needle,record in [
    ('jiuzhou/sites.js',"  bld(x, z, face, spec, kind = 'hall') {",
     "if(this.name==='九州清晏' && x===0) (this.engine.registry.auditedHalls ||= []).push({x,z,face,spec});"),
    ('fuhai/ctx.js','  hall(x, y, z, heading, spec) {',
     "if(this.name==='蓬岛瑶台' && x===-11) (this.engine.registry.auditedHalls ||= []).push({x,z,heading,spec});")]:
    if stage=='before':continue
    path=project/'src/sites'/module
    source=path.read_text()
    assert needle in source
    path.write_text(source.replace(needle,needle+'\n    '+record))
views=[
 ('绮春园南界与正觉寺',[1150,265,1280],[1322,0,1040],54),
 ('正觉寺轴线',[1322,108,1215],[1322,2,1103],51),
 ('寺北通园门',[1265,23,1018],[1292,3,1048],50),
 ('九州中路三进',[40,142,300],[0,0,181],46),
 ('后湖望九州清晏',[0,12,76],[0,5,141],41),
 ('后抱厦与月台',[-26,22,113],[0,5,139],45),
 ('福海三岛',[909,115,100],[820,2,-66],54),
 ('蓬岛宫门',[809,8,2],[809,5,-31],48),
 ('蓬岛东亭',[917,12,-18],[891,5,-43],43),
 ('方壶三台',[976,89,-192],[900,9,-420],48),
 ('方壶临水中亭',[928,14,-297],[900,5,-341],45),
 ('方壶水际正面',[900,23,-253],[900,6,-362],49)]
if stage!='before':
    views.extend([('西南墙基折向与寺界',[1140,540,1440],[1140,0,990],54),
                  ('山门角门与钟鼓楼',[1350,30,1200],[1322,4,1148],49)])
rows=[dict(id=f'{i:02}',name=name,camera=dict(pos=pos,target=target,fov=fov)) for i,(name,pos,target,fov) in enumerate(views,1)]
if stage!='before':rows.extend(dict(id=f'tour{i:02}',tour=i) for i in (2,3,4,5,12,16))
if stage=='detail':
    rows=[dict(j,diagnosticHide=['vegetation','flora'],name=j['name']+'（去植被核验）') for j in rows if j['id'] in ('03','09','13')]
(root/'views.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2))
(root/'source-manifest.json').write_text(json.dumps({str(p.relative_to(project)):hashlib.sha256(p.read_bytes()).hexdigest() for p in (project/'src').rglob('*.js')},indent=2))
