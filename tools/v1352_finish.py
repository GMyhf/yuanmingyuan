"""Compare native crop renders against same-frame source crops, never film inputs."""
from pathlib import Path
import json,subprocess as sp, cv2 as c,numpy as np
from concurrent.futures import ThreadPoolExecutor
r=Path('out/v1352-motion');out=Path('out/v1352-review');out.mkdir(exist_ok=True)
assert (r/'collected').exists()
cfg=json.loads((r/'plan.json').read_text());c.setNumThreads(2)
def movie(name,w,h,frames):
    dest=out/(name+'.mp4')
    with sp.Popen(['ffmpeg','-nostdin','-v','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s',f'{w}x{h}','-r','24','-i','-','-an','-c:v','libx264','-crf','14','-preset','fast','-pix_fmt','yuv420p','-movflags','+faststart',str(dest)],stdin=sp.PIPE) as proc:
        for a in frames:
            assert a.shape==(h,w,3)
            proc.stdin.write(a.tobytes())
    assert proc.returncode==0
    probe=json.loads(sp.check_output(['ffprobe','-v','error','-count_frames','-show_streams','-of','json',str(dest)]))['streams'][0]
    assert probe['nb_read_frames']=='48' and probe['avg_frame_rate']=='24/1' and float(probe['duration'])==2
def render(s):
    x,y,w,h=cfg['boxes'][s];a_dir=Path('out/v1351-film' if s=='13' else 'out/v1330-film')/'3840'/s
    crops=[];records=[];grid=[]
    def frames():
        for f in cfg['plan'][s]:
            name=f'{f:04}.png';p=r/'3840'/s/name
            old=c.imread(str(a_dir/name));im=c.imread(str(p))
            assert im.shape[1]==w and h<=len(im)<=h+1
            im=im[:h]
            # Blender may round the lower border outward by one pixel.
            _,score,_,peak=c.minMaxLoc(c.matchTemplate(old[y-3:y+h+3,x-3:x+w+3],im,c.TM_CCOEFF_NORMED))
            assert peak==(3,3) and score>.85,(s,f,peak,score)
            a=old[y:y+h,x:x+w];pair=np.hstack([a,im])
            if s=='13':
                q=json.loads(p.with_suffix('.actor.json').read_text())['feet']
                orig=json.loads((Path('out/v1351-actors-final/3840/13')/p.with_suffix('.actor.json').name).read_text())['feet']
                for u,v in zip(q,orig):
                    assert u['stance']==v['stance'] and np.allclose(u['sole_center_local'],v['sole_center_local'],atol=1e-6,rtol=0)
                assert len(q)==len(orig)==4
                detail=np.hstack([t[223:463,236:536] for t in (a,im)])
            else:detail=np.hstack([t[380:900,400:960] for t in (a,im)])
            if f in (156,164,188,196,72,84,96):
                c.imwrite(str(out/f'{s}-{f}.png'),detail)
            if s=='13':grid.append(im[270:430,245:475])
            else:grid.append(c.resize(im[380:900,400:960],(230,160)))
            records.append(dict(frame=f,correlation=score,offset=[0,0]))
            crops.append(detail)
            yield pair
    movie(s+'-compare',w*2,h,frames())
    movie(s+'-detail',crops[0].shape[1],crops[0].shape[0],crops)
    c.imwrite(str(out/f'{s}-all.jpg'),np.vstack([np.hstack(grid[i:i+6]) for i in range(0,48,6)]),[1,94])
    print(s,len(records),min(a['correlation'] for a in records),flush=True)
    return records
if __name__=='__main__':
    with ThreadPoolExecutor(2) as pool:res=dict(zip(['13','4'],pool.map(render,['13','4'])))
    (out/'checks.json').write_text(json.dumps(res,indent=2))
