"""Package one controlled landscape still without promoting it to the film."""
from pathlib import Path
import json,hashlib
from PIL import Image,ImageDraw,ImageStat
r=Path('out/v1339-review');r.mkdir(exist_ok=True)
root=Path('out/v1339-stills');assert (root/'collected').exists()
a=Path('out/v1338-stills/3840/11/0153.png');b=root/'3840/11/0153.png'
old=json.loads(a.with_suffix('.v1337.json').read_text());new=json.loads(b.with_suffix('.v1337.json').read_text())
for k in ('matrix_world','lens','exposure','world_strength','scene_time'):assert old[k]==new[k],k
assert old['landscape_audit']==new['landscape_audit'],'Tree placement changed'
manifest={}
for label,p in [('before',a),('after',b)]:
 im=Image.open(p);im.load();assert im.size==(3840,2160);im=im.convert('RGB');im.resize((1600,900)).save(r/f'{label}.jpg',quality=96)
 im.crop((550,1250,2900,1980)).save(r/f'{label}-shore.png')
 manifest[label]={'source':str(p),'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
contact=Image.new('RGB',(1920,564),'#182024');d=ImageDraw.Draw(contact)
for i,label in enumerate(('before','after')):
 contact.paste(Image.open(r/f'{label}.jpg').resize((960,540)),(i*960,24));d.text((i*960+8,5),f'{label} / B-camera',fill='white')
contact.save(r/'comparison.jpg',quality=96)
validation={'sources':manifest,'controlled_camera_time_light_exposure':'passed','before_landscape':old['landscape_audit'],'after_landscape':new['landscape_audit'],'enhancement':new['enhancement_audit'],'visual_acceptance':'pending','human_acceptance':'not_recorded','motion_started':False,'full_film_started':False}
metrics=[]
for x,y in ((558,657),(291,550),(1149,731)):
 xx,yy=round(x*2.4),round(y*2.4);box=(xx-3,yy-3,xx+4,yy+4)
 means=[ImageStat.Stat(Image.open(p).convert('RGB').crop(box)).mean for p in (a,b)]
 metrics.append({'preview_xy':[x,y],'crop4k':box,'before_mean_rgb':means[0],'after_mean_rgb':means[1]})
validation['target_patch_metrics']=metrics
validation['vegetation_placement_equal']=True
(r/'validation.json').write_text(json.dumps(validation,ensure_ascii=False,indent=2))
(r/'index.html').write_text('''<!doctype html><html lang="zh"><meta charset="utf-8"><title>V13.39 B机位青石护岸对照</title><style>body{max-width:1600px;margin:25px auto;padding:20px;background:#182024;color:#eee;font:17px/1.8 system-ui}img{max-width:100%}a{color:#a7dcff}</style><h1>B机位 · 青石护岸专项</h1><p>左为V13.38 B景观版，右为本轮候选。相机、场景时间、日光、曝光一致；本轮只调整主岛前缘180块青石护岸的材质和棱边。树群、建筑、湖形、地形、远景调色保持基准。仅一张4K静帧，不代表动态或全片视觉通过。</p><p><a href="validation.json">检查记录</a> · <a href="../../docs/V1339_SHORE_REVIEW.md">本轮判断</a> · <a href="../v1338-stills/3840/11/0153.png">改前4K</a> · <a href="../v1339-stills/3840/11/0153.png">改后4K</a></p><img src="comparison.jpg"><div style="position:relative;aspect-ratio:16/9;overflow:hidden"><img src="before.jpg" style="width:100%;height:100%"><img id="wipe" src="after.jpg" style="position:absolute;inset:0;width:100%;height:100%;clip-path:inset(0 0 0 50%)"></div><label>左改前／右改后 <input aria-label="对比分界" type="range" min="0" max="100" value="50" style="width:70%" oninput="document.getElementById('wipe').style.clipPath='inset(0 0 0 '+this.value+'%)'"></label><h2>本轮修改范围</h2><p>橙框为180块目标青石的投影包围盒，不是遮挡蒙版。其他岸段保留基准。</p><img src="selection.jpg"><h2>岸线原像素裁切</h2><p>两图裁切区域相同，点击可查看原尺寸。</p><a href="before-shore.png"><img src="before-shore.png"></a><a href="after-shore.png"><img src="after-shore.png"></a></html>''')
print('PACKAGED',json.dumps(new['landscape_audit'],ensure_ascii=False))
