"""Read-only source audit and proposed production manifest; does not start rendering."""
from pathlib import Path
import hashlib,json
r=Path('out/v1329-review');r.mkdir(exist_ok=True)
reuse={90:(Path('out/v1329-source/3840/90'),list(range(144))),9:(Path('out/v83-film/3840/9'),list(range(108,336))),8:(Path('out/v1326/3840/8'),list(range(210))),17:(Path('out/v1326/3840/17'),list(range(210))),5:(Path('out/v1326/3840/5'),list(range(210)))}
render={13:list(range(210)),91:list(range(210)),92:list(range(210)),16:list(range(210)),4:list(range(210)),11:list(range(204))}
candidate={13:('out/v1327-final',54),16:('out/v1327-final',168),4:('out/v1327-final',168),11:('out/v1328-final',150)}
stills=[]
for s,(root,f) in candidate.items():stills.append({'shot':s,'frame':f,'path':f'{root}/3840/{s}/{f:04}.png'})
for s,root,fs in [(91,'out/v1328-final',[54,168]),(92,'out/v1329',[36,168])]:
 for f in fs:stills.append({'shot':s,'frame':f,'path':f'{root}/3840/{s}/{f:04}.png'})
manifest={};sources=[]
for s,(folder,fs) in reuse.items():
 for f in fs:
  p=folder/f'{f:04}.png';assert p.exists(),p
  manifest[str(p)]=hashlib.sha256(p.read_bytes()).hexdigest()
 sources.append({'shot':s,'action':'reuse_complete_source','frames':fs,'root':str(folder)})
for s,fs in render.items():sources.append({'shot':s,'action':'render_updated_scene','frames':fs,'code_snapshot':'out/v1329/code','revision':'1329','width':3840,'samples':64})
for row in stills:
 p=Path(row['path']);assert p.exists();row['sha256']=hashlib.sha256(p.read_bytes()).hexdigest();row['reuse_status']='candidate; verify scene/settings equivalence before crediting as completed production frame'
new_total=sum(map(len,render.values()));reuse_total=sum(len(fs) for _,fs in reuse.values())
assert new_total==1254 and reuse_total==1002 and new_total+reuse_total==2256
plan={'name':'Proposed six-shot production cut','execution_enabled':False,'render_started':False,'publish_authorized':False,'opening_decision':'Retain complete existing V8.3 opening; V12.13 two-second excerpt excluded from this production cut','opening_reason':'A short excerpt does not supply the 228-frame reconstruction segment or the 36-frame transition','source_frames':2256,'opening_overlap_frames':36,'output_frames':2220,'fps':24,'duration_seconds':92.5,'complete_reused_frames':1002,'updated_scene_frames':1254,'existing_updated_4k_candidates':stills,'new_render_range_if_candidates_are_equivalent':[new_total-len(stills),new_total],'sources':sources,'encoder':{'codec':'libx264','crf':16,'preset':'slow','legacy_shot4_grade':False,'color_matrix':'bt709'},'audio':{'action':'copy_both_tracks','source':'out/v1326/yuanmingyuan-v1326-4k.mp4','no_narration_or_timing_change':True},'required_before_execution':['human visual sign-off on selected cut','verify equivalence before reusing the eight candidate PNGs','freeze new production root and three-machine task list; confirm no old workers'], 'short_preview_warning':'The proposed 20-second cut uses 2s per shot for inspection; it is not the production timing'}
(r/'production-plan.json').write_text(json.dumps(plan,ensure_ascii=False,indent=2));(r/'reuse-sha256.json').write_text(json.dumps(manifest,indent=2))
print('PLAN_READY',reuse_total,'complete reusable;',new_total,'updated scene frames;',len(stills),'candidate 4K reuses')
