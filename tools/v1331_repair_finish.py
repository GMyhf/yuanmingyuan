"""Package repair stills and optional 2-second motion reviews; never publish."""
from pathlib import Path
import json,hashlib,subprocess as sp
from PIL import Image,ImageDraw
r=Path('out/v1331-repair-review');r.mkdir(exist_ok=True)
static=Path('out/v1331-repair');motion=Path('out/v1331-repair-motion')
assert (static/'collected').exists()
names={16:'舟行福海：握杆与肩袖',13:'穿廊：树根与铺地',11:'片尾：地表层次与构图',91:'书屋：开窗与陈设'}
manifest={};sections=[];valid={}
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def run(args):sp.run(['ffmpeg','-nostdin','-v','error','-y',*args],check=True)
enc=['-c:v','libx264','-preset','slow','-crf','17','-threads','6','-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-movflags','+faststart']
for shot,fs in json.loads((static/'plan.json').read_text())['plan'].items():
 s=int(shot)
 for f in fs:
  candidate=Path(f'out/v1331-refined/3840/{s}/{f:04}.png')
  detail=Path(f'out/v1331-detail/3840/{s}/{f:04}.png')
  if detail.exists():candidate=detail
  window=Path(f'out/v1331-window-final/3840/{s}/{f:04}.png')
  if window.exists():candidate=window
  if not candidate.exists():candidate=static/f'3840/{s}/{f:04}.png'
  paths=[Path(f'out/v1330-film/3840/{s}/{f:04}.png'),Path(f'out/v1331-stills/3840/{s}/{f:04}.png'),candidate]
  board=Image.new('RGB',(1920,390*3),'#181818');draw=ImageDraw.Draw(board)
  for i,(p,label) in enumerate(zip(paths,['V13.30 released source','V13.31 first attempt - rejected','V13.31 repair candidate'])):
   im=Image.open(p);assert im.size==(3840,2160);im.thumbnail((1920,1080));im.save(r/f'{s}-{f}-{i}.jpg',quality=95)
   preview=Image.open(p);preview.thumbnail((640,360));board.paste(preview,(0,i*390+25));draw.text((8,i*390+5),label,fill='white')
  new=paths[-1];manifest[str(new)]=sha(new)
  regions={16:(0,1000,1100,2050),13:(2800,900,3840,2160),11:(2000,700,3300,1800),91:(0,350,1250,1650)}
  crop=regions[s];w=crop[2]-crop[0];h=crop[3]-crop[1];detail_board=Image.new('RGB',(w*2,h+26),'#181818')
  for k,source in enumerate([paths[0],new]):
   detail_board.paste(Image.open(source).crop(crop),(k*w,26));ImageDraw.Draw(detail_board).text((k*w+8,6),'V13.30' if k==0 else 'Repair candidate',fill='white')
  detail_board.save(r/f'{s}-detail.jpg',quality=96)
  sections.append(f'<section><h2>{names[s]}</h2><div class="triplet">'+''.join(f'<figure><figcaption>{label}</figcaption><a href="{s}-{f}-{i}.jpg"><img src="{s}-{f}-{i}.jpg"></a></figure>' for i,label in enumerate(['V13.30','首轮未通过','本轮修订']))+f'</div><p><a href="../../{candidate}">修订4K PNG</a> · <a href="{s}-detail.jpg">原像素局部对照</a></p></section>')
 if (motion/'collected').exists() and shot in json.loads((motion/'plan.json').read_text())['plan']:
  frames=json.loads((motion/'plan.json').read_text())['plan'][shot];assert len(frames)==48 and frames==list(range(frames[0],frames[0]+48))
  for f in frames:
   p=motion/f'1280/{s}/{f:04}.png';assert Image.open(p).size==(1280,720);manifest[str(p)]=sha(p)
  for label,src in [('before',f'out/v1330-film/3840/{s}/%04d.png'),('after',str(motion/f'1280/{s}/%04d.png'))]:
   run(['-framerate','24','-start_number',str(frames[0]),'-i',src,'-frames:v','48','-vf','scale=1280:720:out_color_matrix=bt709,setsar=1',*enc,str(r/f'{s}-{label}.mp4')])
  run(['-i',str(r/f'{s}-before.mp4'),'-i',str(r/f'{s}-after.mp4'),'-filter_complex','[0:v]scale=960:540[a];[1:v]scale=960:540[b];[a][b]hstack[v]','-map','[v]',*enc,str(r/f'{s}-compare.mp4')])
  sections.append(f'<video controls loop preload="metadata" src="{s}-compare.mp4"></video><p>左：V13.30；右：本轮修订。相同帧号 {frames[0]}–{frames[-1]}，2秒，静音。11/91 的构图有改动。</p>')
if (motion/'collected').exists():
 (r/'compare-list.txt').write_text(''.join(f"file '{s}-compare.mp4'\n" for s in (13,91,16)))
 run(['-f','concat','-safe','0','-i',str(r/'compare-list.txt'),'-c','copy',str(r/'V13.31-repair-compare.mp4')])
 sections.insert(0,'<h2>三镜头连续对照 · 6秒</h2><video controls preload="metadata" src="V13.31-repair-compare.mp4"></video><p>依次穿廊、书屋、舟行；左旧版，右修订。</p>')
for p in r.glob('*.mp4'):
 run(['-xerror','-i',str(p),'-f','null','-'])
 info=json.loads(sp.check_output(['ffprobe','-v','error','-count_frames','-select_streams','v:0','-show_entries','stream=width,height,nb_read_frames,duration,r_frame_rate','-of','json',str(p)]))['streams'][0]
 expected=144 if p.name=='V13.31-repair-compare.mp4' else 48
 assert int(info['nb_read_frames'])==expected and float(info['duration'])==expected/24
 valid[p.name]={**info,'sha256':sha(p)}
(r/'validation.json').write_text(json.dumps({'sources':manifest,'videos':valid,'visual_acceptance':'not_automatically_passed','flicker_validation':'not_performed_by_720p_motion','release_changed':False},indent=2))
sections.append('<section><h2>片尾岸边植物：同机位材质对照</h2><img src="shore-import-compare.jpg"><p>左：错误的白色程序植物；右：补回绿色。两图机位相同。</p></section>')
sections.append('<section><h2>逐帧检查与结论</h2><p><a href="review-decisions.json">逐镜头结论</a> · <a href="16-all-poses.jpg">船夫全部48帧姿态</a> · <a href="13-motion-inspection.jpg">穿廊六帧</a> · <a href="91-motion-inspection.jpg">开窗六帧</a> · <a href="dispatch-summary.json">三机唯一帧统计</a></p><p>握杆与窗扇逻辑已有改善；树池土壤与人物写实程度仍有限。片尾未通过，仅静帧。海晏堂/方壶原生4K闪烁验证仍未完成。</p></section>')
(r/'index.html').write_text('''<!doctype html><html lang="zh"><meta charset="utf-8"><title>V13.31 局部修订审查</title><style>body{background:#181818;color:#eee;font:17px/1.75 system-ui;margin:32px}a{color:#9dd7ff}.triplet{display:flex;gap:12px}figure{margin:0;flex:1}img{width:100%}video{width:100%;max-width:1600px}section{margin:35px 0}</style><h1>V13.31 局部修订审查</h1><p>旧版 → 首轮未通过 → 本轮修订。点击图片放大。本页用于视觉评审，不是全片或新 release。静帧4K；动态若列出则为720p/24fps/2秒。低分辨率动态不能替代海晏堂、方壶原生4K闪烁检查。</p><p><a href="../../docs/V1331_REPAIR.md">本轮结论与剩余问题</a> · <a href="validation.json">技术校验</a></p>'''+''.join(sections)+'</html>')
print('REVIEW_READY',len(manifest),len(valid),flush=True)
