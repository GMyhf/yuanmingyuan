from pathlib import Path
import shutil,json,hashlib
root=Path('out/v132');root.mkdir(exist_ok=True);project=root/'project';project.mkdir(exist_ok=False)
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
rows=[]
prior=json.loads(Path('out/v131/views.json').read_text())
for row in prior:
    if row['id'] not in ('01','02','05','06','07','10','14'):continue
    row['baseline']='out/v131/frames/'+row['id']+'.png'
    row['comparison']='same world camera'
    if row['id']=='06':row['camera']['close']=True
    if row['id'] in ('10','14'):
        for key in ('pos','target'):row['camera'][key][2]+=315.5
        row['comparison']='camera translated with temple; relative view, not same world camera'
    rows.append(row)
rows.extend([
 {'id':'16','name':'海岳开襟西向轴线复核','site':'haiyuekaijin','camera':{'pos':[1280,26,-110],'target':[1345,13,-110],'fov':48}},
 {'id':'17','name':'海岳开襟俯视结构','site':'haiyuekaijin','camera':{'pos':[1345,130,-109.5],'target':[1345,0,-110],'fov':40}},
 {'id':'18','name':'正觉寺与园墙外部关系','site':'zhengjuesi','camera':{'pos':[1450,130,1190],'target':[1322,5,1077],'fov':60}},
 {'id':'19','name':'北门通园节点','site':'zhengjuesi','camera':{'pos':[1292,6,1041],'target':[1292,3,1047.5],'fov':65,'close':True}},
])
(root/'views.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2)+'\n')
(root/'source-manifest.json').write_text(json.dumps({'scope':'V13.2 baseline audit; snapshot instrumentation only','original':{str(p):hashlib.sha256(p.read_bytes()).hexdigest() for p in Path('src').rglob('*.js')},'snapshot':{str(p.relative_to(project)):hashlib.sha256(p.read_bytes()).hexdigest() for p in (project/'src').rglob('*.js')}},indent=2)+'\n')
