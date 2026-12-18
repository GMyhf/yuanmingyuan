"""Local integrity, audio, source alignment and delivery report for the full cut."""
from pathlib import Path
import json,hashlib,subprocess as sp,collections,re,datetime
from PIL import Image,ImageDraw
import numpy as np
r=Path('out/v1351-film');assert (r/'collected').exists() and (r/'assembled.done').exists()
plan=json.loads((r/'plan.json').read_text());reuse=json.loads((r/'reuse-sha256.json').read_text());movie=r/'yuanmingyuan-v1351-4k.mp4'
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
manifest={};counts={}
for s,fs in plan['plan'].items():
 folder=r/'3840'/s;assert sorted(int(p.stem) for p in folder.glob('*.png'))==fs
 for f in fs:
  p=folder/f'{f:04}.png'
  with Image.open(p) as im:assert im.size==(3840,2160);im.verify()
  manifest[str(p)]=sha(p)
 counts[s]=len(fs)
assert sum(counts.values())==1674
assert manifest==json.loads((r/'assembly-inputs.json').read_text())
assert len(reuse)==582
for p,h in reuse.items():assert sha(p)==h
assembly=json.loads((r/'assembly-validation.json').read_text());assert sha(movie)==assembly['movie_sha256']
for expected,actual in zip(json.loads((r/'audio-reference.json').read_text()),assembly['audio_comparison']):
 assert expected['track']==actual['track'] and expected['sha256']==actual['new'],'Audio differs from the selected local master'
sp.run(['ffmpeg','-nostdin','-v','error','-xerror','-i',str(movie),'-map','0:v','-map','0:a','-f','null','-'],check=True)
check=r/'check';check.mkdir(exist_ok=True)
from fractions import Fraction
probe=json.loads(sp.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_frames',
    '-show_entries','stream=time_base:frame=best_effort_timestamp,width,height','-of','json',str(movie)]))
tb=Fraction(probe['streams'][0]['time_base'])
assert len(probe['frames'])==2220
for i,frame in enumerate(probe['frames']):
 assert frame['best_effort_timestamp']*tb==Fraction(i,24) and (frame['width'],frame['height'])==(3840,2160),i
(r/'frame-timestamps.json').write_text(json.dumps(probe))
shots=[(9,0,192,'out/v83-film/3840/9'),(8,336,168,str(r/'3840/8')),(17,546,168,str(r/'3840/17')),(13,756,168,str(r/'3840/13')),(91,966,168,str(r/'3840/91')),(92,1176,168,str(r/'3840/92')),(16,1386,168,str(r/'3840/16')),(4,1596,168,'out/v1330-film/3840/4'),(5,1806,168,str(r/'3840/5')),(11,2016,150,str(r/'3840/11'))]
rows=[];sheet=Image.new('RGB',(1280,10*385),'#222')
for j,(s,start,f,folder) in enumerate(shots):
 p=check/f'{s}.png'
 sp.run(['ffmpeg','-nostdin','-v','error','-y','-ss',str((start+f)/24),'-i',str(movie),'-frames:v','1',str(p)],check=True)
 a=Image.open(Path(folder)/f'{f:04}.png').convert('RGB');b=Image.open(p).convert('RGB')
 expected=np.array(a).astype('f');decoded=np.array(b).astype('f');mae=float(np.abs(expected-decoded).mean());assert mae<8,(s,mae)
 adjacent=[]
 for df in (-1,1):adjacent.append(float(np.abs(np.array(Image.open(Path(folder)/f'{f+df:04}.png').convert('RGB')).astype('f')-decoded).mean()))
 assert mae<=min(adjacent)+.25,(s,'possible alignment issue',mae,adjacent)
 rows.append({'shot':s,'frame':f,'time':(start+f)/24,'rgb_mae':mae,'adjacent_mae':adjacent})
 sheet.paste(a.resize((640,360)),(0,j*385+25));sheet.paste(b.resize((640,360)),(640,j*385+25));ImageDraw.Draw(sheet).text((8,j*385+5),f'Shot {s}: source PNG (left) | final MP4 (right)',fill='white')
sheet.save(r/'source-vs-delivery.jpg',quality=92)
last=check/'last.png';sp.run(['ffmpeg','-nostdin','-v','error','-y','-ss',str(2219/24),'-i',str(movie),'-frames:v','1',str(last)],check=True)
assert np.array(Image.open(last).convert('RGB')).mean()<1
seeds=json.loads((r/'seed-reuse.json').read_text());seedkeys={(x['shot'],x['frame']) for x in seeds};seen=set();hosts=collections.Counter()
for line in (r/'render.log').read_text().splitlines():
 m=re.search(r' done (\S+) (\d+) (\d+) ',line)
 if m:
  key=(int(m[2]),int(m[3]));assert key not in seen and key not in seedkeys
  seen.add(key);hosts['sulab' if m[1].startswith('GPU-') else m[1]]+=1
assert len(seen)==1288
assert not seen.intersection(seedkeys) and seen|seedkeys=={(int(s),f) for s,fs in plan['plan'].items() for f in fs}
val={'completed':datetime.datetime.now().astimezone().isoformat(),'updated_frames':counts,'new_unique_frames':len(seen),'reviewed_4k_reused':len(seeds),'unchanged_frames':len(reuse),'all_source_frames':2256,'opening_overlap':36,'output_frames':2220,'duration':92.5,'hosts':dict(hosts),'source_alignment':rows,'audio_bitstreams_equal':assembly['audio_comparison'],'movie_sha256':sha(movie),'local_decode_passed':True,'release_published':False}
(r/'validation.json').write_text(json.dumps(val,ensure_ascii=False,indent=2));(r/'frame-sha256.json').write_text(json.dumps(manifest,indent=2))
(r/'index.html').write_text('''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>V13.51 4K正片</title><style>body{max-width:1500px;margin:32px auto;padding:24px;background:#f2efe6;color:#293b32;font:18px/1.8 system-ui}video,img{width:100%;display:block}a{color:#176277}</style><h1>V13.51 · 选定方案4K正片</h1><video controls preload="metadata" src="yuanmingyuan-v1351-4k.mp4"></video><p>3840×2160 · 24fps · 2220帧 · 92.5秒。原中文解说与原声音轨逐字节保留。六项八镜头采用已选修订方案；完整旧开场保留；软件x264 CRF16，取消蓬岛旧压暗。未发布为release。</p><p><a href="validation.json">完整校验</a> · <a href="source-vs-delivery.jpg">源图/成片对照</a> · <a href="selected-cut-plan.json">选片方案</a> · <a href="approval.json">执行授权</a></p></html>''')
(r/'finish.done').touch();print(json.dumps(val,ensure_ascii=False),flush=True)
