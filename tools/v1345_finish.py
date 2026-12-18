"""V13.44/V13.45 same-camera color and root integration review."""
from pathlib import Path
from PIL import Image,ImageDraw
import numpy as np,json,hashlib
r=Path('out/v1345-review');r.mkdir(exist_ok=True);assert Path('out/v1345-stills/collected').exists();a=Path('out/v1344-stills/3840/11/0153.png');b=Path('out/v1345-stills/3840/11/0153.png');old=json.loads(a.with_suffix('.v1337.json').read_text());new=json.loads(b.with_suffix('.v1337.json').read_text())
for k in ('matrix_world','lens','exposure','world_strength','scene_time','landscape_audit'):assert old[k]==new[k],k
before={x['asset']:x for x in old['enhancement_audit']['v1344_trees']['changed']};after={x['asset']:x for x in new['enhancement_audit']['v1344_trees']['changed']};assert set(before)==set(after)
for name in before:
 for k in ('root','uniform_scale','actual_height_m','projected_envelope'):assert before[name][k]==after[name][k],(name,k)
integration=new['enhancement_audit']['v1345_integration'];assert all(x['geometry_and_matrix_unchanged'] and x['contact']['has_near_ground_sample'] for x in integration['trees'])
sources={};images={}
for label,p in [('before',a),('after',b)]:
 im=Image.open(p);im.load();assert im.size==(3840,2160);im=im.convert('RGB');images[label]=im;im.resize((1600,900)).save(r/f'{label}.jpg',quality=96);im.crop((1700,1530,2900,1950)).save(r/f'{label}-crop.png');sources[label]={'path':str(p),'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
contact=Image.new('RGB',(1920,564),'#182024');draw=ImageDraw.Draw(contact)
for i,label in enumerate(('before','after')):contact.paste(images[label].resize((960,540)),(960*i,24));draw.text((960*i+8,5),label,fill='white')
contact.save(r/'comparison.jpg',quality=96);origin=np.array(json.loads(Path('out/cycles/11.json').read_text())['camera'][12:15]);iv=np.linalg.inv(np.array(new['matrix_world']));fp=3840*new['lens']/36;sections=[]
for item in integration['trees']:
 x,y,z=item['root'];p=np.array([x-origin[0],origin[2]-z,y-origin[1],1])@iv.T;u=round(1920+fp*p[0]/-p[2]);v=round(1080-fp*p[1]/-p[2]);box=(u-96,v-100,u+96,v+60);name=item['asset']
 for label,im in images.items():im.crop(box).save(r/f'{name}-{label}.png')
 sections.append(f'<h3>{name} 根部原像素裁切</h3><div class="pair"><img src="{name}-before.png"><img src="{name}-after.png"></div>')
validation={'sources':sources,'camera_time_exposure_world_light':'passed','target_roots_scales_envelopes':'identical to V13.44','target_geometry_and_matrices':'runtime hash check passed','integration':integration,'visual_acceptance':'pending','human_acceptance':'not_recorded','candidate_promoted':False,'motion_started':False,'full_film_started':False};(r/'validation.json').write_text(json.dumps(validation,ensure_ascii=False,indent=2))
(r/'index.html').write_text('''<!doctype html><html lang="zh"><meta charset="utf-8"><title>V13.45 树木色彩与根部融合</title><style>body{max-width:1600px;margin:24px auto;padding:20px;background:#182024;color:#eee;font:17px/1.8 system-ui}a{color:#9bd4ff}img{max-width:100%;display:block;margin:14px 0}.pair{display:flex;gap:16px;flex-wrap:wrap}</style><h1>三棵候选树：色彩与根部融合</h1><p>左V13.44，右本轮。根点、树形、尺寸、机位、光照和曝光不变；只调整三树的漫反射色，保留透明度、法线与粗糙度纹理。根部先测量原网格与真实地形距离，再作0.45m高度内的局部土色过渡与短距离AO；没有新增黑色阴影贴片，没有移动树或地形。</p><p><a href="../../docs/V1345_INTEGRATION_REVIEW.md">方法与结论</a> · <a href="validation.json">检查记录</a> · <a href="../v1344-stills/3840/11/0153.png">基准4K</a> · <a href="../v1345-stills/3840/11/0153.png">本轮4K</a></p><img src="comparison.jpg"><div style="position:relative;aspect-ratio:16/9;overflow:hidden"><img src="before.jpg" style="width:100%;height:100%;margin:0"><img id="wipe" src="after.jpg" style="position:absolute;inset:0;width:100%;height:100%;margin:0;clip-path:inset(0 0 0 50%)"></div><label>前后分界 <input type="range" aria-label="前后分界" min="0" max="100" value="50" style="width:75%" oninput="document.getElementById('wipe').style.clipPath='inset(0 0 0 '+this.value+'%)'"></label><h2>同区域原像素：上改前，下改后</h2><img src="before-crop.png"><img src="after-crop.png"><h2>根部：左改前，右改后</h2>'''+''.join(sections)+'''<p>近地采样不是整棵根系的接触证明；凸起的根表面无需全部贴地。最终以原图目视与采样记录一起判断。尚未动态、全片或正式采用。</p></html>''');print('V1345_INTEGRATION_REVIEW_READY')
