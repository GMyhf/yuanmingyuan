"""Independent assets, local board, and a controlled production-camera still."""
from pathlib import Path
from PIL import Image,ImageDraw
import json,hashlib
r=Path('out/v1344-review');r.mkdir(exist_ok=True);assert Path('out/v1344-stills/collected').exists()
paths={'before':Path('out/v1339-stills/3840/11/0153.png'),'after':Path('out/v1344-stills/3840/11/0153.png'),'local-before':Path('out/v1344-local/1920/11/0001.png'),'local-raw':Path('out/v1344-local/1920/11/0002.png'),'local-clean':Path('out/v1344-local-clean/1920/11/0002.png')};manifest={}
for name,p in paths.items():
 im=Image.open(p);im.load();assert im.size==((1920,1080) if name.startswith('local') else (3840,2160));im=im.convert('RGB');im.resize((1600,900)).save(r/f'{name}.jpg',quality=96)
 if name in ('before','after'):im.crop((1700,1530,2900,1950)).save(r/f'{name}-crop.png')
 manifest[name]={'path':str(p),'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
a=json.loads(paths['before'].with_suffix('.v1337.json').read_text());b=json.loads(paths['after'].with_suffix('.v1337.json').read_text())
for k in ('matrix_world','lens','exposure','world_strength','scene_time','landscape_audit'):assert a[k]==b[k],k
c=b['enhancement_audit']['v1344_trees'];assert c['other_tree_meshes_transforms_before']==c['other_tree_meshes_transforms_after'];assert all(x['root_error_m']<.0002 for x in c['changed'])
local=[json.loads(paths[n].with_suffix('.local.json').read_text()) for n in ('local-before','local-raw','local-clean')];assert all(x['camera']==local[0]['camera'] for x in local)
for kind,names in [('full',('before','after')),('local',('local-before','local-clean'))]:
 sheet=Image.new('RGB',(1920,564),'#182024');draw=ImageDraw.Draw(sheet)
 for i,n in enumerate(names):sheet.paste(Image.open(r/f'{n}.jpg').resize((960,540)),(i*960,24));draw.text((i*960+8,5),n,fill='white')
 sheet.save(r/f'{kind}-comparison.jpg',quality=96)
image=Image.open(r/'after.jpg');draw=ImageDraw.Draw(image)
for x in c['changed']:draw.rectangle(tuple(x['projected_envelope']),outline='#ffb060',width=2)
image.save(r/'selection.jpg',quality=96)
v={'sources':manifest,'camera_time_exposure_world_light':'passed','other_tree_meshes_transforms':'unchanged','root_points':'preserved within 0.2mm numerical tolerance','local_camera_equal':True,'native_materials_used':True,'tree_fits':c,'cleanup':json.loads(Path('out/v1344/assets-clean/models.json').read_text())['cleanup'],'visual_acceptance':'pending','human_acceptance':'not_recorded','historical_species_adoption':'not_established','candidate_promoted':False,'full_film_started':False,'motion_started':False};(r/'validation.json').write_text(json.dumps(v,ensure_ascii=False,indent=2))
(r/'index.html').write_text('''<!doctype html><html lang="zh"><meta charset="utf-8"><title>V13.44 独立树形资产对照</title><style>body{max-width:1600px;margin:24px auto;padding:20px;background:#182024;color:#eee;font:17px/1.8 system-ui}a{color:#9bd4ff}img{max-width:100%;display:block;margin:14px 0}</style><h1>独立树形资产：局部筛选与B机位</h1><p>以V13.39为园景基准，未采用V13.40–43候选几何。新模型使用各自原材质，只等比缩放；两棵扫描树仅清理根部低位外缘地面片。保持原根点，保护建筑视线。资产名称用于来源识别，未据此确认历史树种或正式采用。</p><p><a href="../../docs/V1344_ASSET_REVIEW.md">筛选与结论</a> · <a href="validation.json">校验记录</a> · <a href="local-decision.json">局部取舍</a></p><h2>B机位：左基准，右候选</h2><img src="full-comparison.jpg"><div style="position:relative;aspect-ratio:16/9;overflow:hidden"><img src="before.jpg" style="width:100%;height:100%;margin:0"><img id="wipe" src="after.jpg" style="position:absolute;inset:0;width:100%;height:100%;margin:0;clip-path:inset(0 0 0 50%)"></div><label>前后分界 <input type="range" aria-label="前后分界" min="0" max="100" value="50" style="width:75%" oninput="document.getElementById('wipe').style.clipPath='inset(0 0 0 '+this.value+'%)'"></label><p><a href="../v1339-stills/3840/11/0153.png">基准4K</a> · <a href="../v1344-stills/3840/11/0153.png">候选4K</a></p><h2>同区域原像素：上基准，下候选</h2><img src="before-crop.png"><img src="after-crop.png"><h2>独立树形筛选</h2><p>局部图1920×1080，同光照/相机，按统一最大展示尺寸等比缩放，保留宽高比。新图从左到右：Island Tree 01、Island Tree 02、Jacaranda Tree。不是三种树的真实尺寸对照，也不是正片帧。</p><img src="local-comparison.jpg"><p><a href="../v1344-local-clean/1920/11/0002.png">清理后局部原图</a></p><h2>实际入镜候选范围</h2><p>框为投影包围盒，不是实际叶片轮廓；具体等比缩放与视线取舍见校验记录。</p><img src="selection.jpg"><details><summary>清理前扫描底片</summary><img src="local-raw.jpg"></details></html>''');print('V1344_REVIEW_READY',len(c['changed']),'changed',len(c['skipped']),'skipped')
