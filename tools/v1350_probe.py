from pathlib import Path
import json,numpy as np
m=json.loads(Path('out/v1339-source/11.json').read_text());b=np.memmap('out/v1339-source/11.bin',mode='r',dtype='u1');rows=[]
for i,e in enumerate(m['meshes']):
 if not e[3].startswith('stoneQingshi'):continue
 a=np.frombuffer(b,'f4',e[2][1],e[2][0]).reshape(-1,19)
 for j,r in enumerate(a):
  x,y,z=r[12:15]
  if 1420<x<1950 and -320<z<220 and y<2:rows.append({'mesh':i,'instance':j,'name':e[3],'position':[float(x),float(y),float(z)]})
Path('out/v1350/assets/stone-candidates.json').write_text(json.dumps(rows));print('STONES',len(rows));print(rows[:3])
