"""Controlled B-camera foreground-tree comparison."""
from pathlib import Path
import json,hashlib
from PIL import Image,ImageDraw
r=Path('out/v1342-review');r.mkdir(exist_ok=True);assert Path('out/v1342-final/collected').exists()
a=Path('out/v1339-stills/3840/11/0153.png');b=Path('out/v1342-final/3840/11/0153.png');old=json.loads(a.with_suffix('.v1337.json').read_text());new=json.loads(b.with_suffix('.v1337.json').read_text())
for k in ('matrix_world','lens','exposure','world_strength','scene_time','landscape_audit'):assert old[k]==new[k],k
c=new['enhancement_audit']['v1342_crowns'];assert c['all_tree_transforms_before']==c['all_tree_transforms_after']
assert all(x['material_face_indices_restored'] and x['material_index_counts']['1']==314603 and 'leaves' in x['materials_reused'][1] for x in c['changed'])
sources={}
for label,p in [('before',a),('after',b)]:
 im=Image.open(p);im.load();assert im.size==(3840,2160);im=im.convert('RGB');im.resize((1600,900)).save(r/f'{label}.jpg',quality=96);im.crop((1700,1530,2900,1950)).save(r/f'{label}-crop.png');sources[label]={'path':str(p),'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
image=Image.open(r/'after.jpg');draw=ImageDraw.Draw(image)
for i,d in enumerate(c['changed'],1):
 draw.rectangle(tuple(d['projected_envelope']),outline='#ffb060',width=2);draw.text(tuple(d['projected_envelope'][:2]),str(i),fill='white')
image.save(r/'selection.jpg',quality=96)
contact=Image.new('RGB',(1920,564),'#182024');draw=ImageDraw.Draw(contact)
for i,label in enumerate(('before','after')):contact.paste(Image.open(r/f'{label}.jpg').resize((960,540)),(960*i,24));draw.text((960*i+8,5),label,fill='white')
contact.save(r/'comparison.jpg',quality=96)
v={'sources':sources,'controlled_camera_time_light_exposure':'passed','all_tree_transforms_equal':True,'added_grove_placement_equal':True,'crowns':c,'material_face_mapping':'passed','visual_assessment':'pending','human_acceptance':'not_recorded','candidate_promoted':False,'full_film_started':False,'motion_started':False};(r/'validation.json').write_text(json.dumps(v,ensure_ascii=False,indent=2))
(r/'index.html').write_text('''<!doctype html><html lang="zh"><meta charset="utf-8"><title>V13.42 前景树冠</title><style>body{max-width:1600px;margin:24px auto;padding:20px;background:#182024;color:#eee;font:17px/1.8 system-ui}a{color:#9bd4ff}img{max-width:100%;display:block;margin-bottom:14px}</style><h1>B机位 · 前景树冠专项</h1><p>基准为V13.39，未纳入V13.40/41护岸几何。只替换少数原有树的网格：恢复高细节枝叶，加入受限树冠变化；根点、对象变换、原材质、机位、曝光和光照不变，没有新增树木。</p><p><a href="../../docs/V1342_CROWNS_REVIEW.md">复核报告</a> · <a href="validation.json">检查记录</a> · <a href="../v1339-stills/3840/11/0153.png">基准4K</a> · <a href="../v1342-final/3840/11/0153.png">候选4K</a></p><img src="comparison.jpg"><div style="position:relative;aspect-ratio:16/9;overflow:hidden"><img src="before.jpg" style="width:100%;height:100%"><img id="wipe" src="after.jpg" style="position:absolute;inset:0;width:100%;height:100%;clip-path:inset(0 0 0 50%)"></div><label>左改前／右改后 <input type="range" aria-label="前后分界" min="0" max="100" value="50" style="width:70%" oninput="document.getElementById('wipe').style.clipPath='inset(0 0 0 '+this.value+'%)'"></label><h2>同区域原像素裁切：上改前，下改后</h2><img src="before-crop.png"><img src="after-crop.png"><h2>实际替换范围</h2><p>框为树的保守投影包围盒，不是叶片轮廓。建筑保护区重叠的候选跳过。</p><img src="selection.jpg"></html>''');print('V1342_READY',len(c['changed']),'changed',len(c['skipped']),'skipped')
