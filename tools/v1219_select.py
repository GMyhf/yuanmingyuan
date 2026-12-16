"""Stage an explicitly selected, fully analysed trial and reusable preview frames."""
from pathlib import Path
import sys,json,shutil,hashlib,subprocess as sp,shlex,plistlib
from concurrent.futures import ThreadPoolExecutor
root=Path('out/v1219');case=sys.argv[1]
assert case in ('a','b','c') and (root/'analysis.done').exists()
assert not (root/'selected').exists() and not (root/'render.started').exists()
reports={k:json.loads((root/f'analysis-{k}.json').read_text()) for k in ('baseline','a','b','c')}
assert all(len(r['frames'])==48 for r in reports.values())
chosen=reports[case]['summary']
reason=f"该组在本轮局部网格中，可分辨脱落水团中位数为 {chosen['resolved_drops']['median']:g} 个/帧，短圆水团为 {chosen['short_round_drops']['median']:g} 个/帧；选择用于同机位动态复核，不等于最终视觉验收。"
assessment=f"网格统计中，主流体有 {chosen['unbroken_domain_frames']}/48 帧连到域边界；需要结合动态复核水感，暂不补渲4K。"
selection={'case':case,'reason':reason,'visual_pass':None,'visual_assessment':assessment}
(root/'selection.json').write_text(json.dumps(selection,ensure_ascii=False,indent=2)+'\n')
manifest={'solver_version':'4.5.3','bake_source_sha256':(root/'bake-source.sha256').read_text().strip(),'cases':{}}
for key in ('a','b','c'):
    folder=root/key
    manifest['cases'][key]={'parameters':json.loads((folder/'params.json').read_text()),'collision_sha256':hashlib.sha256((folder/'collision.npz').read_bytes()).hexdigest(),'geometry_sha256':{p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted((folder/'geo').glob('*.npz'))},'execution':reports[key].get('execution',[{'host':reports[key]['parameters']['host'],'frames':[1,72]}])}
(root/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
selected=root/'selected';selected.mkdir()
shutil.copytree(root/case/'geo',selected/'geo')
shutil.copy2(root/case/'simulation.json',selected/'simulation.json')
reused={}
preview=Path(f'out/v1219-{case}-preview')
if (preview/'collected').exists():
    base=root/'1280/9';base.mkdir(parents=True,exist_ok=True)
    for f in (330,345):
        source=preview/f'1280/9/{f:04}.png'
        assert source.exists()
        shutil.copy2(source,base/source.name)
        m=source.with_suffix('.metrics.json')
        if m.exists():shutil.copy2(m,base/m.name)
        reused[f]={'host':'sulab','source':str(source),'sha256':hashlib.sha256(source.read_bytes()).hexdigest()}
(root/'reused.json').write_text(json.dumps(reused,indent=2)+'\n')
(root/'render-source.sha256.json').write_text(json.dumps({p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in (root/'code').glob('*.py')},indent=2)+'\n')
def sync(host,folder,port):
    ssh=['ssh','-oBatchMode=yes','-oConnectTimeout=6']+(['-p',port] if port else [])
    sp.run(ssh+[host,f'mkdir -p {folder}/out/v1219'],check=True)
    sp.run(['rsync','-a','--exclude=__pycache__','--timeout=90','-e',shlex.join(ssh),str(root/'code'),str(selected),f'{host}:{folder}/out/v1219/'],check=True)
with ThreadPoolExecutor(2) as ex:
    jobs=[ex.submit(sync,'sulabuser@100.100.56.83','yanhongfei/yuanmingyuan-v2','2200'),ex.submit(sync,'hfyan@100.75.220.69','ymy-cycles.C2DdBL','')]
    for job in jobs:job.result()
cwd=Path.cwd();p=root/'render.plist'
p.write_bytes(plistlib.dumps({'Label':'org.yuanmingyuan.v1219.render','ProgramArguments':['/bin/bash',str(cwd/'tools/v1219_render.sh')],'WorkingDirectory':str(cwd),'RunAtLoad':True,'KeepAlive':False,'StandardOutPath':str(cwd/root/'run.log'),'StandardErrorPath':str(cwd/root/'run.err')}))
sp.run(['launchctl','bootstrap','gui/501',str(p.resolve())],check=True)
print('Selected',case,'reused',len(reused),'frames; remaining frames queued',flush=True)
