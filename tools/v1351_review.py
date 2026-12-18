"""Build a same-frame V13.30 comparison. No production approval is inferred."""
from pathlib import Path
import subprocess as sp,json,sys
from PIL import Image,ImageDraw,ImageFont
from concurrent.futures import ThreadPoolExecutor
out=Path('out/v1351-review')
out.mkdir(exist_ok=True)
sources=json.loads(Path('out/v1330-film/assembly-source-map.json').read_text())
font='/System/Library/Fonts/STHeiti Medium.ttc'
rows=[
(8,96,'v1351-garden',3840,'海晏堂 · 前庭与侧院','V13.51  前庭铺石、两侧草地与远景水弧',(3200,1240,3840,1740)),
(17,102,'v1351-snake',3840,'海晏堂 · 蛇口','V13.51  水柱轻微上拱，落点不变',(1690,520,2660,1190)),
(13,150,'v1351-actors-final',3840,'穿廊','V13.51  双人步态和衣褶，另附树池全景',(1640,870,2210,1400)),
(91,6,'v1351-study',3840,'长春书屋','V13.51  开窗与移椅，沿用 V13.31 修订场景',None),
(16,144,'v1351-boat',3840,'舟行福海','V13.51  船夫后颈、肩袖和握杆',(0,850,1250,2060)),
(5,84,'v1332-motion',3840,'方壶胜境','V13.32  屋面与岸线，树丛仍有少量亮点',(1400,1000,2400,1450)),
(11,126,'v1349-motion',3840,'万园之园','V13.49  B 机位与连续岸坡  ·  不含 V13.50 新石岸与补植',None)]
def run(args):
    sp.run(['ffmpeg','-nostdin','-v','error','-xerror','-y',*map(str,args)],check=True)
def check(p,n):
    run(['-i',p,'-f','null','-'])
    stream=json.loads(sp.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_streams','-of','json',p]))['streams'][0]
    assert int(stream['nb_frames'])==n and stream['avg_frame_rate']=='24/1'
    return [stream['width'],stream['height'],n]
enc=['-c:v','libx264','-threads','4','-preset','fast','-crf','15','-pix_fmt','yuv420p','-movflags','+faststart']
def build(row):
    s,f,rev,w,title,note,box=row
    old=Path(sources[str(s)])
    new=Path('out')/rev/str(w)/str(s)
    if s==92:
        for mode,base in [('old',Path('out/v1330-film/3840')),('new',Path('out/v1351-study/3840'))]:
            folder=out/'study-cut'/mode
            folder.mkdir(exist_ok=True,parents=True)
            for i in range(48):
                src=base/('91' if i<24 else '92')/f'{i+186 if i<24 else i-24:04}.png'
                target=folder/f'{i:04}.png'
                if not target.exists():target.symlink_to(src.resolve())
                assert src.is_file() and target.samefile(src)
        old,new=out/'study-cut/old',out/'study-cut/new'
    inputs=[]
    for d,num in [(old,f),(new,f)]:
        inputs+=['-framerate','24','-start_number',num,'-i',d/'%04d.png']
    label=Image.new('RGB',(1920,1080),'#12191b')
    draw=ImageDraw.Draw(label)
    for x,y,size,t,c in [(56,62,43,title,'white'),(56,190,31,'原片  V13.30','#d0d0ce'),(1016,190,31,'候选  '+note.split()[0],'#9edbc8'),(56,873,36,note,'white'),(56,960,25,'镜头 91 尾 24 帧  →  镜头 92 首 24 帧' if s==92 else f'镜头 {s}     {f} – {f+47} 帧     24 fps     同步对照','#a8b7b8')]:
        draw.text((x,y),t,font=ImageFont.truetype(font,size),fill=c)
    label.save(out/f'{s}.png')
    seg=out/f'{s}-compare.mp4'
    filters='[0:v]scale=960:540:flags=lanczos[a];[1:v]scale=960:540:flags=lanczos[b];[a][b]hstack[ab];[2:v][ab]overlay=0:270:shortest=1,setsar=1[v]'
    run([*inputs,'-loop','1','-framerate','24','-i',out/f'{s}.png','-filter_complex',filters,'-map','[v]','-frames:v','48',*enc,seg])
    result={seg.name:check(seg,48)}
    if box:
        x,y,r,b=box
        crop=f'crop={r-x}:{b-y}:{x}:{y}'
        native=out/f'{s}-detail.mp4'
        run([*inputs,'-filter_complex',f'[0:v]{crop}[a];[1:v]{crop}[b];[a][b]hstack,setsar=1[v]','-map','[v]','-frames:v','48',*enc,native])
        result[native.name]=check(native,48)
    if rev.startswith('v1351'):
        full=out/f'{s}-4k.mp4'
        run(['-framerate','24','-start_number',f,'-i',new/'%04d.png','-frames:v','48','-vf','scale=out_color_matrix=bt709','-colorspace','bt709',*enc,full])
        result[full.name]=check(full,48)
    frame={8:0,13:54,91:54,11:150}.get(s,f+24)
    if s==91:frame=53
    still=new/f'{frame:04}.png'
    board=Image.new('RGB',(1920,540))
    for i,p in enumerate([old/f'{frame:04}.png',still]):
        board.paste(Image.open(p).convert('RGB').resize((960,540),Image.Resampling.LANCZOS),(960*i,0))
    board.save(out/f'{s}-still.jpg',quality=95)
    print('verified',s,result,flush=True)
    return result
rows.insert(4,(92,0,'v1351-study',3840,'书屋转场 · 案上春秋','V13.51  切至卷轴特写，核对椅背与案上陈设',None))
assert all((Path('out')/r[2]/'collected').exists() for r in rows)
checks={}
todo=rows
if '--study-update' in sys.argv:
    checks=json.loads((out/'video-checks.json').read_text())
    todo=[r for r in rows if r[0] in (91,92,11)]
with ThreadPoolExecutor(2) as pool:
    for item in pool.map(build,todo):checks.update(item)
(out/'list16.txt').write_text(''.join(f"file '{r[0]}-compare.mp4'\n" for r in rows))
movie=out/'six-issues-16s.mp4'
run(['-f','concat','-safe','0','-i',out/'list16.txt','-c','copy','-movflags','+faststart',movie])
checks[movie.name]=check(movie,384)
(out/'video-checks.json').write_text(json.dumps(checks,indent=2))
