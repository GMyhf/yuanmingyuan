"""Report reviewed frame coverage without changing visual acceptance."""
from pathlib import Path
from collections import Counter
from html.parser import HTMLParser
from PIL import Image
import re,hashlib,json
out=Path('out/v1351-review')
folders={8:'v1351-garden',17:'v1351-snake',13:'v1351-actors-final',91:'v1351-study',92:'v1351-study',16:'v1351-boat',5:'v1332-motion',11:'v1349-motion'}
meta=json.loads((out/'baseline-check.json').read_text())
assert not meta['missing_or_changed']
checks=json.loads((out/'video-checks.json').read_text())
assert checks['six-issues-16s.mp4']==[1920,1080,384]
review={}
hashes={}
owners=Counter()
for shot,name in folders.items():
    r=Path('out')/name
    plan=json.loads((r/'plan.json').read_text())
    assert (r/'collected').exists() and plan['width']==3840
    fs=sorted(plan['plan'][str(shot)])
    paths=[r/'3840'/str(shot)/f'{f:04}.png' for f in fs]
    for p in paths:
        with Image.open(p) as im:
            assert im.size==(3840,2160)
            im.verify()
        hashes[str(p)]=hashlib.sha256(p.read_bytes()).hexdigest()
    if name.startswith('v1351'):
        seen=set()
        for host,s,f in re.findall(r' done (\S+) (\d+) (\d+) ',(r/'render.log').read_text()):
            if int(s)!=shot:continue
            assert int(f) not in seen
            seen.add(int(f))
            owners['sulab' if host.startswith('GPU-') else host]+=1
        assert sorted(seen)==fs
    if shot in (91,92):
        data=[json.loads(p.with_suffix('.v1331.json').read_text()) for p in paths]
        assert all(d['chair_offset']==[1.72,1.35,0] for d in data)
        angles=[d['window_angle_degrees'] for d in data]
        assert angles==sorted(angles) and angles[-1]==65 and angles[0]==(0 if shot==91 else 65)
    length=meta['source_counts'][str(shot)]
    review[shot]=dict(root=str(r),samples=plan['samples'],frames=fs,
                      missing=[f for f in range(length) if f not in fs])
remaining=sum(len(v['missing']) for v in review.values())
unchanged=sum(n for s,n in meta['source_counts'].items() if int(s) not in review)
assert remaining+unchanged+len(hashes)==2256
proposal=dict(human_visual_acceptance='pending',execution_enabled=False,proposed_shots=review,
              existing_candidate_frames=len(hashes),potential_additional_frames=remaining,
              original_unchanged_frames=unchanged,selected_v1351_hosts=owners,
              qualification='Reuse only after visual acceptance and matching final scene, sampling and camera checks.')
(out/'review-only.json').write_text(json.dumps(proposal,indent=2))
(out/'candidate-hashes.json').write_text(json.dumps(hashes,indent=2))
notes={
8:('海晏堂 · 铺地与草地','前庭运动补偿残差下降 30.1%。右侧两版共有的浅色铺地下降 34.8%，含树冠和新草丛的整个右区上升 8.3%。请看右下草尖与铺地交界。统计不能证明已消除闪烁。'),
17:('海晏堂 · 蛇口','水柱从蛇口先上抛约 6.2 厘米再下落。原像素局部可辨认弧顶，落点沿用原设定。'),
13:('穿廊','树池和树皮看静帧右侧。动态检查步态与衣褶，人物在远景中仍很小。'),
91:('长春书屋','四扇窗向外打开，椅背移到挂画右侧。检查窗外景观及梁下亮部。'),
92:('书屋切至卷轴','前一秒为书屋末尾，后一秒为卷轴开头。检查切换后左上方是否仍有旧椅背。'),
16:('舟行福海','收紧后颈断边，修正袖口与肘部，握杆随船篙运动。面部和手指仍偏简化。'),
5:('方壶胜境','采用 V13.32 的原生 4K 动态做对照。屋脊孤立高亮明显减少，树间金属仍有少量亮点。'),
11:('万园之园','动态采用 V13.49 的 B 机位与连续岸坡。中央庭院和远景仍有模型感。V13.50 新石岸、补植只提供静帧，不在候选动态中。')}
html="""<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>圆明园 · 六项视觉验收</title><style>body{max-width:1200px;margin:auto;padding:4vw;background:#10191a;color:#f4efe5;font:17px/1.75 system-ui}h1,h2{line-height:1.3}a{color:#abdccc;margin-right:1em}img,video{display:block;width:100%;margin:16px 0}section{padding:28px 0;border-top:1px solid #42605a}small{color:#a9beb5}summary{cursor:pointer}nav{margin-bottom:24px}</style>
<small>圆明园　/　V13.51　/　待人工选择</small><h1>六项视觉验收</h1>
<p>左侧是 V13.30 对应源帧，右侧是候选。先看 16 秒同步对照，再点开局部或原生 4K 看细闪。每段两秒，原速 24 帧，静音。汇编不含正片字幕、调色与片尾淡出。</p>
<video controls loop preload="metadata" src="six-issues-16s.mp4"></video><nav>"""
for s in folders:html+=f'<a href="#s{s}">{notes[s][0]}</a>'
html+='</nav>'
for s in folders:
    title,note=notes[s]
    html+=f'<section id="s{s}"><h2>{title}</h2><p>{note}</p><img loading="lazy" src="{s}-still.jpg"><a href="{s}-compare.mp4">同步对照</a>'
    if s in (8,17,13,16,5):html+=f'<a href="{s}-detail.mp4">原像素局部对照</a>'
    full={5:'../v1332-review/5-after-4k.mp4',11:'../v1349-review/V13.49-B-motion-4k.mp4'}.get(s,f'{s}-4k.mp4')
    html+=f'<a href="{full}">候选 4K</a>'
    if s==8:html+='<a href="roads/8-right_road-native.png">右侧四帧</a><a href="roads/pale-paving.json">铺地测量</a>'
    if s==5:html+='<a href="../v1332-review/5-trees-native.mp4">树间亮点</a>'
    if s==11:html+='<a href="../v1350-review/index.html">另看 V13.50 静帧</a>'
    html+='</section>'
html+=f'<p>如采用以上组合，原片可保留 {unchanged} 帧，已有候选 {len(hashes)} 帧。若参数一致，预计还需渲染 {remaining} 帧。开场重叠 36 帧，交付目标 2,220 帧。</p><a href="review-only.json">候选帧清单</a><a href="video-checks.json">视频校验</a><a href="baseline-check.json">原片与音轨</a></html>'
for ref in re.findall(r'(?:src|href)="([^"#]+)"',html):assert (out/ref).is_file(),ref
(out/'index.html').write_text(html)
print(owners,len(hashes),remaining,unchanged)
