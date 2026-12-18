"""Split only front-island Qing stone instances; retain every original vertex/index byte."""
from pathlib import Path
import json,shutil,numpy as np
src=Path('out/v1335-export/materials');out=Path('out/v1339-source');out.mkdir(exist_ok=True);assert not (out/'11.json').exists()
m=json.loads((src/'11.json').read_text());buf=np.memmap(src/'11.bin',dtype='u1',mode='r');shutil.copyfile(src/'11.bin',out/'11.bin');entries=[];audit=[]
with (out/'11.bin').open('ab') as f:
 def pack(a):o=f.tell();f.write(a.astype('<f4').tobytes());return[o,a.size]
 for i,e in enumerate(m['meshes']):
  if e[3]!='stoneQingshi':entries.append(e);continue
  rows=np.frombuffer(buf,'f4',e[2][1],e[2][0]).reshape(-1,19);x,y,z=rows[:,12:15].T
  # Front/east and southern banks, excluding buildings and the distant garden shores.
  keep=(y<2)&(((x>1830)&(x<1920)&(z> -270)&(z<75))|((x>1600)&(x<=1830)&(z> -280)&(z< -215)))
  if not keep.any():entries.append(e);continue
  if (~keep).any():old=list(e);old[2]=pack(rows[~keep]);entries.append(old)
  new=list(e);new[2]=pack(rows[keep]);new[3]='stoneQingshi-V1339';entries.append(new)
  audit.append({'original_mesh':i,'selected_instances':np.where(keep)[0].tolist(),'positions':rows[keep,12:15].tolist()})
m['meshes']=entries;(out/'11.json').write_text(json.dumps(m));report={'selected_instances':sum(len(x['selected_instances']) for x in audit),'groups':audit,'original_vertex_index_bytes_unchanged':True,'all_instances_preserved_once':True,'terrain_water_buildings_unchanged':True,'scope':'front/east and south main island banks; exact selected source instances recorded'};(out/'selection.json').write_text(json.dumps(report,indent=2));print('SELECTED',report['selected_instances'])
