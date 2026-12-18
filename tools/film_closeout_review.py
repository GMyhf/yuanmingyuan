"""CPU-only six-issue review bundle. This is not a new film or visual approval."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from PIL import Image,ImageDraw,ImageFont
import subprocess as sp,json,hashlib,html
R=Path('out/film-visual-review');A=R/'audit';A.mkdir(exist_ok=True)
issues=[
 {'id':'haiyan','name':'海晏堂','clip':'out/v1332-review/8-compare.mp4','image':'out/v1332-review/full/8-after.jpg','version':'V13.32道路对照；不覆盖蛇口和草地','assessment':'部分修正可保留，整组未解决','keep':['剔除错误接触阴影实体的导入修正'],'open':['前庭道路普通时间变化仍在','草地仍显平整/重复','蛇喷口有+0.20起始坡度、约6.2cm上抛的解析记录和静帧，缺少连续帧验证'],'next':'优先处理道路/草地剩余问题；蛇口仅补足最终机位连续帧证据，不重新展开喷泉大试验。'},
 {'id':'corridor','name':'穿廊','clip':'out/v1333-review/13-compare.mp4','image':'out/v1333-review/13-4k-detail.png','version':'V13.33人物；动态还包含此前树木修订','assessment':'树根局部可保留，人物仍未达标','keep':['树根扫描土裙清理与明确种植边界'],'open':['树池土壤仍过于均匀','人物脸部、衣服与体态仍显程序化','人物短动态为1080p，不能当作原生4K最终验收'],'next':'集中解决人物形体/衣服和树池表面，不反复重建已解决的根点。'},
 {'id':'study','name':'长春书屋','clip':'out/v1331-repair-review/91-compare.mp4','image':'out/v1331-repair-review/91-motion-inspection.jpg','version':'V13.31四窗扇和移椅；动态720p','assessment':'两项具体功能问题已有直接证据，可候选保留','keep':['四扇窗可见开合','椅子移开，挂画可见'],'open':['原速人工验收未记录','窗外景观和顶部亮区仍待审','现有短动态不是原生4K最终质量验证'],'next':'优先确认开窗/挂画这两项具体修正，避免重新改已实现的功能。'},
 {'id':'boat','name':'舟行福海','clip':'out/v1333-review/16-compare.mp4','image':'out/v1333-review/16-4k-detail.png','version':'V13.33人物；动态1080p并包含此前握杆修订','assessment':'握杆可保留，人物写实程度未达标','keep':['握杆与前襟变形错误修正'],'open':['脸部、服装仍明显简化','重心与衣褶自然度仍需改善','不能以几何碰撞检查代替视觉通过'],'next':'与穿廊共用人物资产/材质修订，减少两套独立反复调参。'},
 {'id':'fanghu','name':'方壶胜境','clip':'out/v1332-review/5-compare.mp4','image':'out/v1332-review/full/5-after.jpg','version':'V13.32原生4K源图对照；此汇编降采样','assessment':'针对性修正可保留，原速验收待完成','keep':['匾额图集与材质类别恢复','部分孤立亮点显著减少'],'open':['完整48帧仍有残余高亮点','金饰/林带附近仍需原速目视确认'],'next':'先以已有原生4K短段判断残余高亮，只有仍不可接受的区域再修。'},
 {'id':'aerial','name':'万园之园','clip':None,'image':'out/v1350-review/comparison.jpg','version':'V13.48对V13.50静帧；不是新动态','assessment':'局部方向可保留，整镜仍未通过；暂停追加小样','keep':['B构图、独立三树及连续岸坡候选','V13.50石岸/前景林缘方向'],'open':['中央庭院与远景仍偏程序化','V13.50新石岸/植被未做动态','V13.49仅验证此前岸坡，不能替代V13.50动检'],'next':'暂停前景细节迭代，先统一六项选择；不把片尾样片数量当作正片进度。'},
]
Image.open('out/v1331-stills/3840/17/0126.png').convert('RGB').resize((1600,900)).save(A/'snake-candidate.jpg',quality=95)
font='/System/Library/Fonts/STHeiti Medium.ttc';title=ImageFont.truetype(font,46);body=ImageFont.truetype(font,28);small=ImageFont.truetype(font,22)
segments=[];sources=[]
for i,row in enumerate(issues):
 label=Image.new('RGBA',(1920,1080),(0,0,0,0));d=ImageDraw.Draw(label);d.rectangle((0,0,1920,200),fill=(23,33,37,255));d.rectangle((0,855,1920,1080),fill=(23,33,37,255));d.text((36,35),f'{i+1:02}  {row["name"]}  |  已有证据统一复核',font=title,fill='white');d.text((36,110),row['version'],font=body,fill='#a9d8ef');d.text((36,890),row['assessment'],font=body,fill='#ffda8a');d.text((36,950),'已有素材汇编；各段基准与分辨率不同，不是新正片，也不代表视觉通过。',font=small,fill='white');lp=A/f'{i+1:02}-label.png';label.save(lp)
 src=Path(row['clip'] or row['image']);assert src.exists();sources.append({'issue':row['id'],'path':str(src),'sha256':hashlib.sha256(src.read_bytes()).hexdigest(),'kind':'existing_video' if row['clip'] else 'static_hold'})
 segments.append((row,src,lp,A/f'{i+1:02}-segment.mp4'))
def encode(item):
 row,src,label,dest=item;inputs=['-i',str(src)] if row['clip'] else ['-loop','1','-framerate','24','-i',str(src)]
 filters='[0:v]scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=24[v];[v][1:v]overlay=0:0:format=auto,format=yuv420p[out]'
 sp.run(['nice','-n','12','ffmpeg','-nostdin','-v','error','-y',*inputs,'-loop','1','-framerate','24','-i',str(label),'-filter_complex',filters,'-map','[out]','-frames:v','48','-an','-c:v','libx264','-preset','medium','-crf','18','-threads','4',str(dest)],check=True);return dest
with ThreadPoolExecutor(2) as pool:
 paths=list(pool.map(encode,segments))
listing=A/'concat.txt';listing.write_text(''.join(f"file '{p.name}'\n" for p in paths));video=R/'six-issue-review-12s.mp4';sp.run(['ffmpeg','-nostdin','-v','error','-y','-f','concat','-safe','0','-i',str(listing),'-c','copy','-movflags','+faststart',str(video)],check=True)
probe=json.loads(sp.check_output(['ffprobe','-v','error','-count_frames','-show_streams','-show_format','-of','json',str(video)]));stream=probe['streams'][0];assert len(probe['streams'])==1 and int(stream['nb_read_frames'])==288 and stream['r_frame_rate']=='24/1';assert abs(float(probe['format']['duration'])-12)<.01;sp.run(['ffmpeg','-nostdin','-v','error','-i',str(video),'-f','null','-'],check=True)
board=Image.new('RGB',(1920,1254),'#172125');d=ImageDraw.Draw(board)
for i,row in enumerate(issues):
 im=Image.open(row['image']).convert('RGB');im.thumbnail((960,360));x=i%2*960;y=i//2*418;board.paste(im,(x+(960-im.width)//2,y+58+(360-im.height)//2));d.text((x+18,y+12),row['name']+' · '+('静帧候选' if not row['clip'] else '已有对照'),font=body,fill='white')
board.save(R/'six-issue-board.jpg',quality=95)
selection={'purpose':'review_only_not_execution_plan','final_goal':'改善后的完整正片','assistant_review_method':'已有静帧、连续抽帧、历史诊断及代码记录；未宣称原速人工验收','approved_shots':[],'full_render_eligible':False,'human_visual_acceptance':'not_recorded','gpu_render_started':False,'aerial_new_sample_paused':True,'issues':issues,'next_priority':['海晏堂道路/草地及蛇口证据补齐','穿廊与舟行的人物共同修订','已有书屋与方壶候选的原速视觉选择','六项通过后冻结必要替换段并进入完整审看版']}
supporting=[{'path':p,'sha256':hashlib.sha256(Path(p).read_bytes()).hexdigest()} for p in ['out/v1331-stills/3840/17/0126.png','out/v1331-audit/snake-arc.json']]
(R/'candidate-selection.json').write_text(json.dumps(selection,ensure_ascii=False,indent=2)+'\n');(R/'audit-validation.json').write_text(json.dumps({'sources':sources,'supporting_sources':supporting,'video':{'file':str(video),'frames':288,'fps':24,'duration':12,'decode':'passed','audio':False,'sha256':hashlib.sha256(video.read_bytes()).hexdigest()},'new_GPU_frames':0,'production_film_modified':False},ensure_ascii=False,indent=2)+'\n')
sections=[]
for i,row in enumerate(issues):
 im=Path(row['image']).resolve().relative_to(Path.cwd().resolve());rel='../'+str(im)[4:];clip='../'+row['clip'][4:] if row['clip'] else None
 content=f'<section id="{row["id"]}"><h2>{i+1}. {row["name"]}</h2><p><strong>{row["assessment"]}</strong></p><p>{row["version"]}</p><img src="{rel}"><p>建议保留：'+ '；'.join(row['keep'])+'</p><p>未解决/证据不足：'+'；'.join(row['open'])+f'</p><p>下一项工作：{row["next"]}</p>'
 if clip:content+=f'<video controls playsinline preload="metadata" src="{clip}"></video>'
 if row['id']=='haiyan':content+='<h3>蛇喷流：已有静帧，动态证据不足</h3><img src="audit/snake-candidate.jpg"><p>解析记录起始坡度+0.20、顶点约高于喷口6.2cm；仍需以可见口部连续帧确认效果。</p>'
 sections.append(content+'</section>')
page='''<!doctype html><html lang="zh"><meta charset="utf-8"><title>正片六项统一收尾审查</title><style>body{max-width:1500px;margin:24px auto;padding:20px;background:#172125;color:#eee;font:17px/1.8 system-ui}a{color:#9bd4ff}img,video{max-width:100%;display:block;margin:16px 0}section{border-top:1px solid #526267;margin-top:32px;padding-top:16px}</style><h1>六项统一收尾：视觉通过后才进入必要重渲</h1><p>暂停追加片尾小样。当前没有镜头被记为人工视觉通过，生产替换清单尚未冻结。这里只复用已有素材整理证据，不启动GPU渲染或修改正片。</p><p><a href="candidate-selection.json">逐项选择与未解决项</a> · <a href="audit-validation.json">汇编校验</a> · <a href="../../docs/FILM_VISUAL_ACCEPTANCE.md">正片收尾计划</a> · <a href="../v1330-film/yuanmingyuan-v1330-4k.mp4">原反馈正片</a></p><h2>12秒统一审查汇编</h2><p>六段各2秒；前五段为既有短对照，第六段为V13.50静帧展示。各段基准/分辨率不同，汇编降采样用于统一审看，不作为4K闪烁或完整剪辑节奏验收。</p><video controls playsinline preload="metadata" src="six-issue-review-12s.mp4"></video><img src="six-issue-board.jpg"><p>优先收敛海晏堂和人物问题；书屋功能修订及方壶针对性修正进入人工选择。片尾整体仍未通过，先暂停局部加细节。所有拟替换段视觉通过后，才冻结必要重渲、合成、全片验收计划。</p>'''+''.join(sections)+'</html>'
(R/'closeout.html').write_text(page);(R/'closeout.done').touch();print('SIX_ISSUE_REVIEW_COMPLETE',288,'frames',len(issues),'issues')
if __name__=='__main__':pass
