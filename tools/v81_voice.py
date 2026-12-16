"""Mix a separate Mandarin narration edition without re-encoding the picture."""
from pathlib import Path
import subprocess as sp
root=Path('out/v81')
root.mkdir(parents=True,exist_ok=True)
lines=[
 (2.1,'从今天的残垣出发，沿着水声，回到昔日的圆明园。'),
 (16.7,'海晏堂前，十二生肖，轮流喷水报时。'),
 (41.2,'推开窗，远山、近水，都成了书房里的一幅画。'),
 (61.5,'船行福海，水面上，三座小岛渐次展开。'),
 (83.8,'从高处回望，湖泊与河道，把一座座园子连在了一起。')]
args=[]
filters=[]
gains=[]
def stamp(t):
    m,s=divmod(t,60)
    return f'00:{int(m):02}:{s:06.3f}'.replace('.',',')
with (root/'旁白.srt').open('w') as sub:
    for i,(start,line) in enumerate(lines,1):
        f=str(root/f'voice{i}.aiff')
        sp.run(['say','-v','Tingting','-r','168','-o',f,line],check=True)
        dur=float(sp.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',f]))
        end=start+dur
        print(start,end,line,flush=True)
        assert end<[14,31,48.9,74,92.3][i-1]
        sub.write(f'{i}\n{stamp(start)} --> {stamp(end)}\n{line}\n\n')
        args+=['-i',f]
        filters.append(f'[{i}:a]highpass=f=85,loudnorm=I=-17:TP=-3:LRA=7,aresample=48000,pan=stereo|c0=c0|c1=c0,adelay={round(start*1000)}:all=1[v{i}]')
        gains.append(f'max(0,min(1,min((t-{start-.65})/.55,({end+.9}-t)/.85)))')
filters.append("[0:a]aresample=48000,volume='1-.73*("+'+'.join(gains)+")':eval=frame[bed]")
filters.append('[bed]'+''.join(f'[v{i}]' for i in range(1,6))+'amix=inputs=6:duration=first:normalize=0,alimiter=limit=.94:level=false:latency=true,atrim=duration=92.5[a]')
sp.run(['ffmpeg','-loglevel','error','-y','-i','out/film/yuanmingyuan-v7-4k.mp4',*args,'-filter_complex',';'.join(filters),'-map','[a]','-c:a','aac','-b:a','256k',str(root/'mix.m4a')],check=True)
for size in ['1080p','4k']:
    sp.run(['ffmpeg','-loglevel','error','-y','-i',f'out/film/yuanmingyuan-v7-{size}.mp4','-i',str(root/'mix.m4a'),'-movie_timescale','1000','-map','0:v','-map','1:a','-map','0:a','-c','copy','-metadata:s:a:0','title=中文解说','-metadata:s:a:0','language=zho','-metadata:s:a:1','title=原声','-disposition:a:0','default','-disposition:a:1','0','-movflags','+faststart',str(root/f'圆明园-解说版-{size}.mp4')],check=True)
