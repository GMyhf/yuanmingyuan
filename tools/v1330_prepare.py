"""Prepare the approved full cut without launching render workers."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import hashlib,json,shutil,subprocess as sp,sys,shlex,datetime
r=Path('out/v1330-film');r.mkdir(exist_ok=True)
assert not (r/'started').exists() and not (r/'run.started').exists(),'production has started; never overwrite its snapshot'
sp.run([sys.executable,'tools/v1327_gate.py','out/v1329-review'],check=True)
proposal=Path('out/v1329-review/production-plan.json');cut=json.loads(proposal.read_text());approval=json.loads(Path('out/v1329-review/acceptance.json').read_text())
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
assert sha(proposal)==approval['selected_plan_sha256']
shutil.copy2(proposal,r/'selected-cut-plan.json');shutil.copy2('out/v1329-review/acceptance.json',r/'approval.json')
snapshots={13:'out/v1327-final',16:'out/v1327-final',4:'out/v1327-final',11:'out/v1328-final',91:'out/v1328-final',92:'out/v1329'}
revisions={str(s):'1327' if s in (13,16,4) else '1328' if s in (11,91) else '1329' for s in snapshots}
code_roots={};codes={}
for s,src in snapshots.items():
 dst=r/'code'/str(s);dst.mkdir(parents=True,exist_ok=True)
 for p in (Path(src)/'code').iterdir():
  if p.is_file():
   shutil.copy2(p,dst/p.name);assert sha(p)==sha(dst/p.name);codes[str(dst/p.name)]=sha(p)
 code_roots[str(s)]=str(dst)
# Keep the assembler separate from the immutable reviewed scene snapshots.
(r/'assembly').mkdir(exist_ok=True);shutil.copy2('tools/cycles-film.py',r/'assembly/cycles-film.py')
plan={'root':str(r),'production':True,'approval_root':'out/v1329-review','width':3840,'samples':64,'plan':{str(s):list(range(204 if s==11 else 210)) for s in (11,13,16,4,91,92)},'code_roots':code_roots,'shot_revisions':revisions,'spread_shots':True,'host_order':{'sulab':[11,4,13,16,91,92],'max':[13,16,91,92,4,11],'studio':[91,92,16,13,4,11]},'selected_cut_sha256':sha(proposal),'release_authorized':False}
(r/'plan.json').write_text(json.dumps(plan,indent=2))
seeds=[]
for item in cut['existing_updated_4k_candidates']:
 s=item['shot'];f=item['frame'];source=Path(item['path']);oldplan=json.loads((Path(snapshots[s])/'plan.json').read_text())
 assert oldplan['width']==3840 and oldplan['samples']==64 and f in oldplan['plan'][str(s)]
 assert sha(source)==item['sha256']
 dst=r/'3840'/str(s)/f'{f:04}.png';dst.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(source,dst);assert sha(dst)==sha(source)
 seeds.append({'shot':s,'frame':f,'source':str(source),'sha256':sha(source),'exact_reviewed_code_copy':True,'width':3840,'samples':64,'revision':revisions[str(s)]})
assert len(seeds)==8
(r/'seed-reuse.json').write_text(json.dumps(seeds,indent=2));(r/'code-sha256.json').write_text(json.dumps(codes,indent=2))
inputs=[Path(f'out/cycles/{s}.{ext}') for s in (11,13,16,4) for ext in ('bin','json')]+[Path(x) for x in ['out/sky.hdr','out/scroll-v4.png','out/v1327/assets/landscape-generated.png','out/v1328/assets/tree-review.blend','out/v1328/assets/wood-diffuse.jpg']]
inputs={str(p):sha(p) for p in inputs};(r/'input-sha256.json').write_text(json.dumps(inputs,indent=2))
reuse=json.loads(Path('out/v1329-review/reuse-sha256.json').read_text())
assert all(sha(p)==h for p,h in reuse.items());shutil.copy2('out/v1329-review/reuse-sha256.json',r/'reuse-sha256.json')
# Check the current selected inputs on each host; do not overwrite shared world inputs.
hosts=[('sulab','sulabuser@100.100.56.83','yanhongfei/yuanmingyuan-v2','2200','~/.conda/envs/yanhongfei_yuanmingyuan_v2/bin/python'),('max','hfyan@100.75.220.69','ymy-cycles.C2DdBL','','.venv/bin/python')]
def deploy(row):
 name,host,folder,port,python=row;ssh=['ssh','-oBatchMode=yes','-oConnectTimeout=8']+(['-p',port] if port else [])
 check="import json,hashlib,bpy; from pathlib import Path\nexpected="+repr(inputs)+"\nbad=[p for p,h in expected.items() if not Path(p).is_file() or hashlib.sha256(Path(p).read_bytes()).hexdigest()!=h]\nprint(json.dumps({'host':"+repr(name)+",'input_files':len(expected),'mismatch':bad,'blender':bpy.app.version_string}))\nraise SystemExit(bool(bad))\n"
 result=sp.run(ssh+[host,f'cd {folder} && {python} -'],input=check,capture_output=True,text=True,timeout=120)
 print(result.stdout,flush=True);assert result.returncode==0,(name,result.stderr,result.stdout)
 sp.run(ssh+[host,f'mkdir -p {folder}/{r}/code {folder}/{r}/3840 {folder}/{r}/assembly'],check=True)
 for sub in ['code','3840','assembly']:
  sp.run(['rsync','-a','--exclude=__pycache__','--timeout=120','-e',shlex.join(ssh),str(r/sub)+'/',f'{host}:{folder}/{r}/{sub}/'],check=True)
 remote_code="import json,hashlib; from pathlib import Path\nexpected="+repr(codes)+"\nassert all(Path(p).is_file() and hashlib.sha256(Path(p).read_bytes()).hexdigest()==h for p,h in expected.items())\nprint('CODE_HASHES_MATCH',len(expected))\n"
 sp.run(ssh+[host,f'cd {folder} && {python} -'],input=remote_code,text=True,check=True,timeout=120)
 return json.loads(result.stdout.strip().splitlines()[-1])
with ThreadPoolExecutor(2) as ex:results=list(ex.map(deploy,hosts))
(r/'preflight.json').write_text(json.dumps({'time':datetime.datetime.now().astimezone().isoformat(),'approved':True,'remote_inputs':results,'updated_frames':1254,'seed_frames':8,'new_frames_required':1246,'unchanged_source_frames':1002,'output_frames':2220,'publish_authorized':False},indent=2))
(r/'prepared.done').touch();print('PREPARED: 1246 new frames, 8 reviewed 4K seeds, 1002 unchanged source frames',flush=True)
