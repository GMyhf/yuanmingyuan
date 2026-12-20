"""Prepare and validate public release assets. Does not commit, push, or publish."""
from pathlib import Path
import hashlib,json,os,subprocess as sp,datetime
from PIL import Image,ImageDraw,ImageFont
r=Path('out/v1362-full');out=r/'release';out.mkdir(exist_ok=True)
assert (r/'finish.done').exists()
validation=json.loads((r/'validation.json').read_text());master=r/'yuanmingyuan-v1362-4k.mp4'
def sha(p):
 h=hashlib.sha256()
 with Path(p).open('rb') as f:
  for chunk in iter(lambda:f.read(8*1024*1024),b''):h.update(chunk)
 return h.hexdigest()
def probe(p):return json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-show_chapters','-show_format','-of','json',str(p)]))
def audio_sha(p,i):return hashlib.sha256(sp.check_output(['ffmpeg','-nostdin','-v','error','-i',str(p),'-map',f'0:a:{i}','-c','copy','-f','adts','-'])).hexdigest()
assert sha(master)==validation['movie_sha256']
public_master=out/master.name
if not public_master.exists():os.link(master,public_master)
assert sha(public_master)==validation['movie_sha256']
small=out/'yuanmingyuan-v1362-1080p.mp4'
if not small.exists():
 temp=out/'1080p.encoding.mp4'
 sp.run(['ffmpeg','-nostdin','-v','error','-y','-i',str(master),'-map','0:v:0','-map','0:a','-map_chapters','0','-map_metadata','0','-vf','scale=1920:1080:flags=lanczos:out_color_matrix=bt709,format=yuv420p','-c:v','libx264','-preset','slow','-crf','18','-threads','8','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:a','copy','-movie_timescale','1000','-movflags','+faststart',str(temp)],check=True)

 temp.replace(small)
assert len(json.loads((r/'frame-timestamps.json').read_text()))==2220
assert validation['local_decode_passed'] and validation['new_unique_frames']==420
assets=[]
for p,width,height in [(public_master,3840,2160),(small,1920,1080)]:
 sp.run(['ffmpeg','-nostdin','-v','error','-xerror','-i',str(p),'-map','0:v','-map','0:a','-f','null','-'],check=True)
 info=probe(p);v=[x for x in info['streams'] if x['codec_type']=='video'];a=[x for x in info['streams'] if x['codec_type']=='audio']
 assert len(v)==1 and (v[0]['width'],v[0]['height'],int(v[0]['nb_frames']))==(width,height,2220)
 assert v[0]['r_frame_rate']=='24/1' and float(info['format']['duration'])==92.5
 assert len(a)==2 and all(float(x['duration'])==92.5 for x in a) and len(info['chapters'])==10
 assert [x['disposition']['default'] for x in a]==[1,0]
 assert info['chapters']==validation['chapters']
 for i,x in enumerate(a):assert audio_sha(p,i)==validation['audio_bitstreams_equal'][i]['sha256']
 assets.append({'file':p.name,'bytes':p.stat().st_size,'sha256':sha(p),'width':width,'height':height,'fps':24,'frames':2220,'duration_seconds':92.5,'audio_tracks':2,'audio_bitstreams_unchanged':True,'chapters':10})
 print('VIDEO_VALIDATED',p.name,p.stat().st_size,flush=True)
font=ImageFont.truetype('/System/Library/Fonts/Supplemental/Songti.ttc',23)
heading=ImageFont.truetype('/System/Library/Fonts/Supplemental/Songti.ttc',32)
poster=Image.new('RGB',(1280,50+5*390),'#182823');draw=ImageDraw.Draw(poster)
draw.text((20,7),'圆明园 · 水法遗影 V13.62  |  4K · 24fps · 92.5秒',font=heading,fill='#f4ecda')
shots=[(9,'大水法'),(8,'海晏堂'),(17,'十二辰'),(13,'穿廊'),(91,'长春书屋'),(92,'案上春秋'),(16,'舟行福海'),(4,'蓬岛瑶台'),(5,'方壶胜境'),(11,'万园之园')]
for i,(s,title) in enumerate(shots):
 x=i%2*640;y=50+i//2*390
 frame=[212,404,614,788,1086,1244,1540,1664,1874,2084][i]
 data=sp.check_output(['ffmpeg','-nostdin','-v','error','-ss',str(frame/24),'-i',str(master),'-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','-'])
 im=Image.frombytes('RGB',(3840,2160),data)
 poster.paste(im.resize((640,360),Image.Resampling.LANCZOS),(x,y));draw.text((x+12,y+362),title,font=font,fill='#f4ecda')
poster.save(out/'yuanmingyuan-v1362.jpg',quality=92)
report={'version':'V13.62','validated_at':datetime.datetime.now().astimezone().isoformat(),'artifacts':assets,'source_frames':2256,'opening_overlap_frames':36,'new_rendered_frames':validation['new_unique_frames'],'reviewed_4k_reused':validation['reviewed_4k_reused'],'unchanged_source_frames':validation['unchanged_frames'],'technical_checks':{'4k_master_matches_production_sha256':True,'production_local_decode_passed':True,'1080p_decode_passed':True,'both_audio_tracks_bitstream_equal_to_original':True,'ten_chapters_verified':True,'sampled_source_frame_alignment_passed':True},'source_alignment':validation['source_alignment'],'historical_scope':'Digital reconstruction and artistic interpretation, not a measured reconstruction or final historical verification. Interior furnishings and generated wall artwork are illustrative.','opening':'Existing complete opening retained; the V12.13 two-second candidate is not inserted.'}
(out/'V13.62-validation.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
files=[public_master,small,out/'yuanmingyuan-v1362.jpg',out/'V13.62-validation.json']
(out/'SHA256SUMS.txt').write_text(''.join(f'{sha(p)}  {p.name}\n' for p in files))
manifest={p.name:{'bytes':p.stat().st_size,'sha256':sha(p)} for p in [*files,out/'SHA256SUMS.txt']}
(r/'release-assets.json').write_text(json.dumps(manifest,indent=2));(out/'prepared.done').touch();print('RELEASE_ASSETS_READY',flush=True)
