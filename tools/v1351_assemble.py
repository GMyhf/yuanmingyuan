"""Assemble the selected production frames on M4 Max, copying both original audio tracks."""
from pathlib import Path
import json,subprocess as sp,shlex,hashlib
r=Path('out/v1351-film');assert (r/'collected').exists()
host='hfyan@100.75.220.69';folder='ymy-cycles.C2DdBL';ssh=['ssh','-T','-oBatchMode=yes','-oConnectTimeout=8','-oServerAliveInterval=10','-oServerAliveCountMax=3']
def remote(program,timeout=None,capture=False):
 return sp.run(ssh+[host,f'cd {folder} && /usr/bin/caffeinate -i .venv/bin/python -'],input=program,text=True,check=True,timeout=timeout,capture_output=capture)
def sync(src,dst):sp.run(['rsync','-a','--exclude=.*','--timeout=180','-e',shlex.join(ssh),src,f'{host}:{folder}/{dst}'],check=True)
plan=json.loads((r/'plan.json').read_text())
updated={str(r/'3840'/s/f'{f:04}.png'):None for s,fs in plan['plan'].items() for f in fs}
assert len(updated)==1674
for p in updated:updated[p]=hashlib.sha256(Path(p).read_bytes()).hexdigest()
approved=json.loads(Path('out/v1351-review/candidate-hashes.json').read_text())
for row in json.loads((r/'seed-reuse.json').read_text()):
 p=Path(row['source'])
 assert updated[str(r/'3840'/p.parent.name/p.name)]==approved[str(p)]
(r/'assembly-inputs.json').write_text(json.dumps(updated,indent=2))
sync(str(r/'3840')+'/',str(r/'3840')+'/');sync(str(r/'assembly')+'/',str(r/'assembly')+'/')
sync(str(r/'assembly-inputs.json'),str(r/'assembly-inputs.json'))
expected=json.loads((r/'reuse-sha256.json').read_text())
local={90:'out/v1329-source/3840/90',9:'out/v83-film/3840/9',4:'out/v1330-film/3840/4'}
defaults={**local,90:'out/v83-film/3840/90'}
checks={s:{Path(p).name:h for p,h in expected.items() if Path(p).parent==Path(src)} for s,src in local.items()}
check_program="from pathlib import Path\nimport hashlib,json\nsources="+repr(defaults)+"\nchecks="+repr(checks)+"\nbad=[s for s,files in checks.items() if any(not (Path(sources[s])/f).exists() or hashlib.sha256((Path(sources[s])/f).read_bytes()).hexdigest()!=h for f,h in files.items())]\nprint(json.dumps(bad))\n"
bad=json.loads(remote(check_program,timeout=180,capture=True).stdout)
for s in bad:
 dst=str(r/'reuse/3840'/str(s))
 remote('from pathlib import Path\nPath('+repr(dst)+').mkdir(parents=True,exist_ok=True)\n')
 sync(local[s]+'/',dst+'/');defaults[s]=dst
remote_setup="""from pathlib import Path
import hashlib,json
r=Path('out/v1351-film')
sources=SOURCE_PLACEHOLDER
checks=CHECK_PLACEHOLDER
for path,digest in json.loads((r/'assembly-inputs.json').read_text()).items():
    assert hashlib.sha256(Path(path).read_bytes()).hexdigest()==digest,path
for s,files in checks.items():
    for f,h in files.items():
        p=Path(sources[s])/f
        assert p.is_file() and hashlib.sha256(p.read_bytes()).hexdigest()==h,p
for s in (8,17,11,13,16,5,91,92):sources[s]=str(r/'3840'/str(s))
base=r/'film/3840';base.mkdir(parents=True,exist_ok=True)
for s,src in sources.items():
    target=base/str(s);origin=Path(src).resolve()
    if target.is_symlink():assert target.resolve()==origin
    else:
        assert not target.exists(),target
        target.symlink_to(origin,target_is_directory=True)
(r/'assembly-source-map.json').write_text(json.dumps(sources,indent=2))
print('ASSEMBLY_INPUTS_VERIFIED',flush=True)
""".replace('SOURCE_PLACEHOLDER',repr(defaults)).replace('CHECK_PLACEHOLDER',repr(checks))
remote(remote_setup,timeout=180)
program=r'''from pathlib import Path
import os,subprocess as sp,json,hashlib
r=Path('out/v1351-film');movie=r/'yuanmingyuan-v1351-4k.mp4';old=Path('out/v1330-film/yuanmingyuan-v1330-4k.mp4')
env=os.environ.copy();env['PATH']='/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin'
env.update(YMY_FILM_ROOT=str(r/'film/3840'),YMY_FILM_PICTURE=str(r/'picture.mp4'),YMY_FILM_TIMELINE=str(r/'timeline.ffmeta'),YMY_FILM_ENCODER='libx264',YMY_FILM_CRF='16',YMY_FILM_LEGACY_GRADE='0')
sp.run(['.venv/bin/python','-u',str(r/'assembly/cycles-film.py'),'--v83'],env=env,check=True)
ff='/opt/homebrew/bin/ffmpeg';probe='/opt/homebrew/bin/ffprobe'
sp.run([ff,'-nostdin','-v','error','-y','-i',str(r/'picture.mp4'),'-i',str(old),'-movie_timescale','1000','-map','0:v:0','-map','1:a:0','-map','1:a:1','-map_chapters','0','-map_metadata','0','-c','copy','-metadata:s:a:0','language=zho','-metadata:s:a:0','title=中文解说','-metadata:s:a:1','title=原声','-disposition:a:0','default','-disposition:a:1','0','-movflags','+faststart',str(movie)],check=True)
sp.run([ff,'-nostdin','-v','error','-xerror','-i',str(movie),'-map','0:v','-map','0:a','-f','null','-'],check=True)
info=json.loads(sp.check_output([probe,'-v','error','-show_streams','-show_chapters','-show_format','-of','json',str(movie)]))
v=[x for x in info['streams'] if x['codec_type']=='video'];a=[x for x in info['streams'] if x['codec_type']=='audio']
assert len(v)==1 and (v[0]['width'],v[0]['height'],int(v[0]['nb_frames']))==(3840,2160,2220)
assert v[0]['r_frame_rate']=='24/1' and float(info['format']['duration'])==92.5
assert len(a)==2 and all(float(x['duration'])==92.5 for x in a)
assert len(info['chapters'])==10 and float(info['chapters'][-1]['end_time'])==92.5
tracks=[]
for i in (0,1):
    def audio_sha(path):
        data=sp.check_output([ff,'-nostdin','-v','error','-i',str(path),'-map',f'0:a:{i}','-c','copy','-f','adts','-'])
        return hashlib.sha256(data).hexdigest()
    original=audio_sha(old);new=audio_sha(movie);assert original==new
    tracks.append({'track':i,'original':original,'new':new,'bitstream_equal':True})
val={'video':v[0],'audio':a,'chapters':info['chapters'],'audio_comparison':tracks,'movie_sha256':hashlib.sha256(movie.read_bytes()).hexdigest(),'movie_bytes':movie.stat().st_size,'decode_passed':True}
(r/'assembly-validation.json').write_text(json.dumps(val,ensure_ascii=False,indent=2))
(r/'assembled.done').touch();print('ASSEMBLED_AND_VERIFIED',flush=True)
'''
remote(program)
for name in ['yuanmingyuan-v1351-4k.mp4','assembly-validation.json','assembly-source-map.json','timeline.ffmeta']:
 sp.run(['rsync','-a','--timeout=180','-e',shlex.join(ssh),f'{host}:{folder}/{r}/{name}',str(r/name)],check=True)
val=json.loads((r/'assembly-validation.json').read_text())
assert hashlib.sha256((r/'yuanmingyuan-v1351-4k.mp4').read_bytes()).hexdigest()==val['movie_sha256']
(r/'assembled.done').touch();print('MOVIE_RETURNED_WITH_MATCHING_SHA256',flush=True)
