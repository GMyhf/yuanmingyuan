"""Four stills: composition A/B crossed with original/enriched landscape."""
from pathlib import Path
from PIL import Image,ImageDraw
import json,hashlib
r=Path('out/v1337-review');r.mkdir(exist_ok=True);root=Path('out/v1337-stills');assert (root/'collected').exists();cfg=json.loads(Path('out/v1337/assets-v3/cases.json').read_text());manifest={};records={};sections=[]
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
contact=Image.new('RGB',(1920,1128),'#182024');draw=ImageDraw.Draw(contact)
for f in (150,151,152,153):
 p=root/f'3840/11/{f:04}.png';im=Image.open(p).convert('RGB');assert im.size==(3840,2160);manifest[str(p)]=sha(p);d=json.loads(p.with_suffix('.v1337.json').read_text());records[str(f)]=d;im.resize((1600,900)).save(r/f'{f}.jpg',quality=96)
 col=1 if d['landscape'] else 0;row=0 if d['camera']=='A' else 1;x=col*960;y=row*564;contact.paste(im.resize((960,540)),(x,y+24));draw.text((x+8,y+5),f"{d['camera']} / {'groves + understory' if d['landscape'] else 'V13.35 landscape'}",fill='white')
contact.save(r/'four-way.jpg',quality=96)
old=Path('out/v1335-final/3840/11/0150.png');Image.open(old).resize((1600,900)).save(r/'original.jpg',quality=96)
for cam,off,on in [('A',150,152),('B',151,153)]:
 d=records[str(on)];pose=cfg['cameras'][cam];wid=d['main_hall_width_px'];added=d['landscape_audit']
 sections.append(f'''<section><h2>构图 {cam}：{pose['label']}</h2><p>主殿投影宽度约{wid:.0f}像素。景观版新增{added['trees']}棵树、{added['shrubs']}丛灌木；既有树木根点不移动，建筑、道路、庭院与水面按避让规则保护。</p><div style="position:relative;aspect-ratio:16/9;overflow:hidden"><img src="{off}.jpg" style="margin:0;width:100%;height:100%"><img id="wipe-{cam}" src="{on}.jpg" style="position:absolute;inset:0;margin:0;width:100%;height:100%;clip-path:inset(0 0 0 50%)"></div><label>左沿用景观／右增加层次 <input aria-label="景观对照分界{cam}" type="range" min="0" max="100" value="50" style="width:65%" oninput="document.getElementById('wipe-{cam}').style.clipPath='inset(0 0 0 '+this.value+'%)'"></label><p><a href="../v1337-stills/3840/11/{off:04}.png">仅构图{cam} · 4K原图</a> · <a href="../v1337-stills/3840/11/{on:04}.png">构图{cam}＋景观 · 4K原图</a></p></section>''')
validation={'case_sources':manifest,'baseline_reference':{'path':str(old),'sha256':sha(old)},'records':records,'noncontinuous_stills':True,'scene_time':150,'motion_started':False,'full_film_render_started':False,'human_visual_acceptance':'not_recorded'}
assert all(d['scene_time']==150 for d in records.values());assert records['150']['matrix_world']==records['152']['matrix_world'] and records['151']['matrix_world']==records['153']['matrix_world'];assert len({d['exposure'] for d in records.values()})==1;assert len({d['world_strength'] for d in records.values()})==1;assert records['152']['landscape_audit']==records['153']['landscape_audit']
if (r/'review-decisions.json').exists():
 sections.insert(0,'<h2>本轮判断</h2><p><strong>优先保留B构图作为后续方向。</strong>主景和纵深更清楚，但全园覆盖减少；A保留更多园区关系。补植让局部树群更连续，收益小于构图调整，尚未消除整体沙盘感。本轮只有四张静帧，未推广候选、未制作动态或重渲全片。</p><p><a href="review-decisions.json">具体取舍</a> · <a href="completion-check.json">计算与收尾记录</a></p>')
 validation.update(technical_validation='passed',overall_visual_acceptance='not_passed',candidate_promoted=False)
validation['controlled_pair_checks']='passed';(r/'validation.json').write_text(json.dumps(validation,ensure_ascii=False,indent=2))
(r/'index.html').write_text('''<!doctype html><html lang="zh"><meta charset="utf-8"><title>V13.37 构图与景观层次</title><style>body{max-width:1600px;margin:30px auto;padding:20px;background:#182024;color:#eee;font:17px/1.8 system-ui}a{color:#a7dcff}img{max-width:100%;display:block;margin:16px 0}section{border-top:1px solid #53616b;padding-top:16px;margin-top:24px}</style><h1>构图 × 景观层次：四张受控静帧</h1><p>同一V13.35建筑/湖形/地形/材质/光照/曝光，场景时间统一150；没有推广V13.36微细节候选。ID150–153是不同方案编号，不是连续动画帧。景观版复用现有植被模型，只补树群与灌丛，不新增历史种植考证结论。</p><p>A收紧主岛与水岸，B降低并靠近视点；B减少全园覆盖，不能仅因主殿变大就认定更适合全园交代。所有结果仅作静帧候选，未制作动态或重渲全片。</p><p><a href="../../docs/V1337_COMPOSITION_REVIEW.md">结论与取舍</a> · <a href="validation.json">受控变量和输出检查</a> · <a href="review-decisions.json">视觉结论</a></p><h2>四组总览：上A／下B，左原景观／右景观层次</h2><a href="four-way.jpg"><img src="four-way.jpg"></a>'''+''.join(sections)+'''<section><h2>原V13.35构图参考</h2><img src="original.jpg"><p><a href="../v1335-final/3840/11/0150.png">原4K静帧</a>。主殿约137像素宽；构图与景观的效果需分别评价，不能用像素占比替代审美判断。</p></section></html>''')
print('FOUR_STILLS_READY',[(k,round(v['main_hall_width_px'],1),v['landscape']) for k,v in records.items()])
