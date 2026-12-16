from pathlib import Path
import shutil,json,hashlib
root=Path('out/v131');root.mkdir(exist_ok=True);project=root/'project';project.mkdir(exist_ok=False)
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
 ('01','三园空间总览','all',[2650,1500,1900],[800,0,90],55),
 ('02','长春园院落与水路','changchun',[1960,380,350],[1650,5,-100],55),
 ('03','含经堂建筑群','hanjingtang',[1840,170,100],[1690,8,-70],55),
 ('04','含经堂前檐与柱网','hanjingtang',[1690,9,-4],[1690,8,-35],52),
 ('05','海岳开襟圆台与楼阁','haiyuekaijin',[1425,65,-20],[1345,12,-110],48),
 ('06','海岳开襟近景构件','haiyuekaijin',[1370,13,-70],[1345,13,-110],46),
 ('07','绮春园湖岛与院落','qichun',[1880,440,1220],[1610,0,710],57),
 ('08','敷春堂建筑群','fuchuntang',[1700,100,930],[1610,8,800],52),
 ('09','敷春堂前檐与门窗','fuchuntang',[1610,7,838],[1610,7,814],60),
 ('10','正觉寺轴线与殿阁','zhengjuesi',[1380,80,905],[1322,9,790],48),
 ('11','绮春园宫门近景','gongmen',[1580,8,1068],[1580,8,1033],55),
 ('12','法慧寺与宝相寺','fahuisi',[1560,140,-290],[1500,15,-455],55),
 ('13','绮春宫门斜俯视复核','gongmen',[1560,28,1080],[1580,6,1030],48),
]
rows=[{'id':i,'name':n,'site':site,'camera':{'pos':pos,'target':target,'fov':fov}} for i,n,site,pos,target,fov in views]

for row in rows:
    if row['id'] in ('04','09'):row['camera']['close']=True
rows.extend([{'id':'14','name':'文殊亭近景','site':'zhengjuesi','camera':{'pos':[1337,9,783],'target':[1322,6,766],'fov':55,'close':True}}, {'id':'15','name':'三友轩与待月楼','site':'hanjingtang','camera':{'pos':[1590,7,-70],'target':[1585,6,-94],'fov':58,'close':True}}])
(root/'views.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2)+'\n')
(root/'source-manifest.json').write_text(json.dumps({'scope':'V13.1 baseline audit; snapshot instrumentation only','original':{str(p):hashlib.sha256(p.read_bytes()).hexdigest() for p in Path('src').rglob('*.js')},'snapshot':{str(p.relative_to(project)):hashlib.sha256(p.read_bytes()).hexdigest() for p in (project/'src').rglob('*.js')}},indent=2)+'\n')
