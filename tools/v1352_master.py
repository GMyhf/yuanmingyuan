"""Build the 4K cut from verified PNGs; copy the V13.51 AAC tracks intact."""
from pathlib import Path
from fractions import Fraction
import collections,hashlib,json,os,re,subprocess as sp,sys
import cv2 as cv
import numpy as np
from PIL import Image
v55='--v1355' in sys.argv
v62='--v1362' in sys.argv
if v62:
    from v1362_film import r,old,read,write,sha
elif v55:
    from v1355_film import r,old,read,write,sha
else:
    from v1352_film import r,old,read,write,sha
new,seeds_count,unchanged=(420,0,1836) if v62 else (414,6,1836) if v55 else (1035,15,1206)

movie=r/f'yuanmingyuan-{r.name[:-5]}-4k.mp4'
reference=old/f'yuanmingyuan-{old.name[:-5]}-4k.mp4'
order=[90,9,8,17,13,91,92,16,4,5,11]
ranges={s:range(210) for s in order}
ranges.update({90:range(144),9:range(108,336),11:range(204)})
starts={90:0,9:0,**{s:336+i*210 for i,s in enumerate(order[2:])}}

def sources(preflight=False):
    reuse=read(r/'reuse-sha256.json')
    paths={int(Path(p).parent.name):Path(p).parent for p in reuse}
    plan=read(r/'plan.json')['plan']
    paths.update({int(s):r/'3840'/s for s in plan})
    assert set(paths)==set(order)
    assert len(reuse)==unchanged and len(plan)==(2 if v55 or v62 else 5)
    for p,h in reuse.items():assert sha(Path(p))==h,p
    assert sha(reference)==read(old/'validation.json')['movie_sha256']
    print(f'Verified original movie and {unchanged} reused frames',flush=True)
    if preflight:return
    assert (r/'collected').exists()
    seeds={(v['shot'],v['frame']):v['sha256'] for v in read(r/'seed-reuse.json')}
    rendered={};hosts=collections.Counter()
    for host,s,f in re.findall(r' done (\S+) (\d+) (\d+) ',(r/'render.log').read_text()):
        k=int(s),int(f)
        assert k not in rendered and k not in seeds
        rendered[k]=host
        hosts['sulab' if host.startswith('GPU-') else host]+=1
    assert len(rendered)==new and len(seeds)==seeds_count
    assert set(rendered)|set(seeds)=={(int(s),f) for s in plan for f in ranges[int(s)]}
    manifest={}
    for s in order:
        for f in ranges[s]:
            p=paths[s]/f'{f:04}.png'
            with Image.open(p) as im:
                assert im.size==(3840,2160)
                im.verify()
            digest=sha(p)
            if (s,f) not in rendered:assert digest==(seeds[s,f] if (s,f) in seeds else reuse[str(p)])
            manifest[str(p)]=digest
        link=r/'film/3840'/str(s)
        link.parent.mkdir(parents=True,exist_ok=True)
        if not link.is_symlink():link.symlink_to(paths[s].resolve(),target_is_directory=True)
        assert link.resolve()==paths[s].resolve()
    assert len(manifest)==2256
    write(r/'frame-sha256.json',manifest)
    write(r/'assembly-source-map.json',{s:str(p) for s,p in paths.items()})
    return paths,hosts

def assemble():
    env=dict(os.environ,YMY_FILM_ROOT=str(r/'film/3840'),YMY_FILM_PICTURE=str(movie),
             YMY_FILM_TIMELINE=str(r/'timeline.ffmeta'),YMY_FILM_CUT='1352',YMY_FILM_AUDIO_SOURCE=str(reference),
             YMY_FILM_ENCODER='libx264',YMY_FILM_CRF='16',YMY_FILM_LEGACY_GRADE='0')
    assert not movie.exists()
    sp.run([sys.executable,'-u','tools/cycles-film.py','--v83'],env=env,check=True)
    (r/'assembled.done').touch()

def verify(paths,hosts):
    info=json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-show_chapters','-show_format','-of','json',str(movie)]))
    v,=[s for s in info['streams'] if s['codec_type']=='video']
    audio=[s for s in info['streams'] if s['codec_type']=='audio']
    assert (v['width'],v['height'],int(v['nb_frames']),Fraction(v['avg_frame_rate']))==(3840,2160,2220,24)
    assert float(info['format']['duration'])==92.5 and len(audio)==2
    assert [s['disposition']['default'] for s in audio]==[1,0]
    assert all(float(s['duration'])==92.5 for s in audio)
    chapters=info['chapters']
    assert len(chapters)==10 and float(chapters[-1]['end_time'])==92.5
    assert all(abs(float(ch['start_time'])-starts[s]/24)<.001 for ch,s in zip(chapters,order[1:]))
    tracks=[]
    for i in range(2):
        def digest(p):
            return hashlib.sha256(sp.check_output(['ffmpeg','-v','error','-i',str(p),'-map',f'0:a:{i}','-c','copy','-f','adts','-'])).hexdigest()
        h=digest(movie)
        assert h==digest(reference)==read(old/'audio-reference.json')[i]['sha256']
        tracks.append(dict(track=i,sha256=h,bitstream_equal=True))
    write(r/'audio-reference.json',tracks)
    sp.run(['ffmpeg','-nostdin','-v','error','-xerror','-i',str(movie),'-map','0:v','-map','0:a','-f','null','-'],check=True)
    frames=json.loads(sp.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_frames','-show_entries','frame=best_effort_timestamp,width,height','-of','json',str(movie)]))['frames']
    assert len(frames)==2220
    for i,f in enumerate(frames):
        assert f['best_effort_timestamp']*Fraction(v['time_base'])==Fraction(i,24) and (f['width'],f['height'])==(3840,2160),i
    write(r/'frame-timestamps.json',frames)
    checks=[];sheet=[]
    for s in order[1:]:
        f=192 if s==9 else 150 if s==11 else 168
        def decode(i):
            data=sp.check_output(['ffmpeg','-nostdin','-v','error','-ss',str(i/24),'-i',str(movie),'-frames:v','1','-f','rawvideo','-pix_fmt','bgr24','-'])
            return np.frombuffer(data,np.uint8).reshape(2160,3840,3)
        b=decode(starts[s]+f)
        def src(k):return cv.imread(str(paths[s]/f'{k:04}.png'))
        a=src(f)
        mae=float(cv.absdiff(a,b).mean())
        adjacent=[float(cv.absdiff(src(f+d),b).mean()) for d in (-1,1)]
        assert mae<8 and mae<=min(adjacent)+.25,(s,mae,adjacent)
        checks.append(dict(shot=s,frame=f,rgb_mae=mae,adjacent_mae=adjacent))
        sheet.append(cv.resize(np.hstack([a,b]),(1280,360),interpolation=cv.INTER_AREA))
    assert decode(2219).mean()<1
    assert cv.imwrite(str(r/'source-vs-delivery.jpg'),np.vstack(sheet))
    write(r/'validation.json',dict(movie_sha256=sha(movie),new_unique_frames=new,reviewed_4k_reused=seeds_count,unchanged_frames=unchanged,
         all_source_frames=2256,opening_overlap=36,output_frames=len(frames),duration=92.5,hosts=hosts,source_alignment=checks,
         audio_bitstreams_equal=tracks,chapters=chapters,local_decode_passed=True,release_published=False))
    version='V13.62' if v62 else 'V13.55' if v55 else 'V13.52'
    (r/'index.html').write_text(f'<!doctype html><meta charset="utf-8"><title>{version}</title><h1>水法遗影 · {version}</h1><video width="100%" controls src="{movie.name}"></video><p>4K · 24 fps · 92.5 秒 · 中文解说与原声</p><a href="validation.json">校验报告</a>　<a href="source-vs-delivery.jpg">源帧与正片</a>')
    (r/'finish.done').touch()

if __name__=='__main__':
    paths,hosts=sources()
    if not (r/'assembled.done').exists():assemble()
    verify(paths,hosts)
