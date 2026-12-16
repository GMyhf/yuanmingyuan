"""Original scenic verse, not a historical facsimile."""
from PIL import Image,ImageDraw,ImageFont
import random
random.seed(6)
im=Image.new('RGB',(3000,1500),(237,216,176))
d=ImageDraw.Draw(im)
lines='春雲初散曉光微 湖上輕舟逐鷺飛 隔岸樓臺深樹裏 半窗山色入簾幃 石泉細響隨風遠 碧水清波帶月歸 坐看庭前花影動 一庭香雪落人衣'.split()
for i,line in enumerate(lines):
    for j,ch in enumerate(line):
        font=ImageFont.truetype('/System/Library/Fonts/Supplemental/Songti.ttc',random.randint(115,134),index=2)
        d.text((2530-i*254+random.randint(-5,5),230+j*163),ch,(43,36,28),font,anchor='mm')
d.rectangle((380,1060,520,1200),outline='#a23828',width=9)
d.text((450,1130),'園','#a23828',font,anchor='mm')
im.save('out/scroll-v4.png')
