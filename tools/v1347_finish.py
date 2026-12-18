"""Same-camera review of the scoped landward bank trial."""
from pathlib import Path
import json,hashlib,re
from PIL import Image,ImageDraw
r=Path('out/v1347-review');r.mkdir(exist_ok=True);assert Path('out/v1347-stills/collected').exists()
paths={'before':Path('out/v1345-stills/3840/11/0153.png'),'after':Path('out/v1347-stills/3840/11/0153.png')}
records={k:json.loads(p.with_suffix('.v1337.json').read_text()) for k,p in paths.items()};a,b=records.values()
for key in ('matrix_world','lens','exposure','world_strength','scene_time','landscape_audit'):assert a[key]==b[key],key
for key in ('v1344_trees','v1345_integration'):assert a['enhancement_audit'][key]==b['enhancement_audit'][key],key
bank=b['enhancement_audit']['v1347_bank'];assert bank['existing_vegetation_unchanged'] and bank['protected_source_objects_unchanged'];assert all(x['wet_vertices_byte_identical'] for x in bank['ground']);assert all(x['ground_found'] and abs(x['root_gap_m'])<.06 for x in bank['hero_root_checks'])
imgs={};sources={}
for k,p in paths.items():
 with Image.open(p) as im:im.verify()
 im=Image.open(p).convert('RGB');assert im.size==(3840,2160);imgs[k]=im;im.resize((1600,900)).save(r/f'{k}.jpg',quality=96);sources[k]={'path':str(p),'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
contact=Image.new('RGB',(1920,564),'#182024');draw=ImageDraw.Draw(contact)
for i,k in enumerate(paths):contact.paste(imgs[k].resize((960,540)),(960*i,24));draw.text((960*i+8,5),k,fill='white')
contact.save(r/'comparison.jpg',quality=96)
sections=[]
for name,rect in {'front-bank':(1680,1470,3000,2000),'west-bank':(900,1150,1800,1690),'east-bank':(2650,1050,3550,1600)}.items():
 for k,im in imgs.items():im.crop(rect).save(r/f'{name}-{k}.png')
 sections.append(f'<h2>{name} 原像素裁切：上改前，下改后</h2><img src="{name}-before.png"><img src="{name}-after.png">')
log=Path('out/v1347-stills/render.log').read_text();owners=re.findall(r'done (\S+) 11 153 ',log);assert len(owners)==1,owners
validation={'sources':sources,'new_frames':1,'reused_baseline_frames':1,'owner':owners[0],'camera_time_exposure_world':'identical','three_trees_geometry_materials_roots':'identical V13.45 audits','existing_landscape':'unchanged','bank_audit':bank,'visual_acceptance':'pending','human_acceptance':'not_recorded','motion_started':False,'full_film_started':False,'candidate_promoted':False};(r/'validation.json').write_text(json.dumps(validation,ensure_ascii=False,indent=2)+'\n')
(r/'index.html').write_text('''<!doctype html><html lang="zh"><meta charset="utf-8"><title>V13.47 岸坡与景观层次</title><style>body{max-width:1600px;margin:24px auto;padding:20px;background:#182024;color:#eee;font:17px/1.8 system-ui}a{color:#9bd4ff}img{max-width:100%;display:block;margin:14px 0}</style><h1>B机位：近岸地形与低植被过渡</h1><p>左/上：V13.45基准。右/下：本轮。保持三树、机位、照明和曝光，调整岸内浅起伏、土草色块和疏密低植被。沿用既有石岸，未修改湖形。仅静帧候选，尚未人工验收或推广。</p><p><a href="../v1345-stills/3840/11/0153.png">基准4K</a> · <a href="../v1347-stills/3840/11/0153.png">候选4K</a> · <a href="validation.json">校验记录</a> · <a href="../../docs/V1347_BANK_REVIEW.md">方法与结论</a></p><img src="comparison.jpg"><div style="position:relative;aspect-ratio:16/9;overflow:hidden"><img src="before.jpg" style="width:100%;height:100%;margin:0"><img id="wipe" src="after.jpg" style="position:absolute;inset:0;width:100%;height:100%;margin:0;clip-path:inset(0 0 0 50%)"></div><label>前后分界 <input type="range" aria-label="前后分界" min="0" max="100" value="50" style="width:75%" oninput="document.getElementById('wipe').style.clipPath='inset(0 0 0 '+this.value+'%)'"></label>'''+''.join(sections)+'''<p>低植被为景观候选，不代表历史树种或植栽考证。静帧不能检查闪烁，静帧方向通过后才做2秒动态。</p></html>''');(r/'packaged.done').touch();print('V1347_PACKAGED',owners,bank['added_low_cover'],sum(x['vertices_changed'] for x in bank['ground']))
