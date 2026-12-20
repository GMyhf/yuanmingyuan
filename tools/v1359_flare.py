"""Retain the scanned topology down into the bank; no intersecting root tubes."""
from pathlib import Path
import json,shutil
from v1358 import dispatch,digest,edit

def prepare():
    src=Path('out/v1359-motion')
    r=Path('out/v1359-flare')
    watch=Path(str(r)+'-watch')
    assert (src/'collected').exists() and not watch.exists()
    r.mkdir()
    cfg=json.loads((src/'plan.json').read_text())
    c=r/'code/13'
    shutil.copytree(src/'code/13',c,ignore=shutil.ignore_patterns('__pycache__'))
    shutil.copy2(src/'camera.json',r/'camera.json')
    frozen=json.loads((src/'snapshot.json').read_text())
    for p in r.rglob('*'):
        if p.is_file():assert digest(p)==frozen[str(p.relative_to(r))]
    detail=c/'v1359_detail.py'
    code=detail.read_text()
    detail.write_text(code[:code.index('    rng=np.random.default_rng(59)')]+'''    co=np.empty((len(tree.data.vertices),3),'f')
    tree.data.vertices.foreach_get('co',co.ravel())
    # The scanned foot is off-centre. Expand around its own local section,
    # taper to zero above the lower trunk, bury the original open edge.
    low=co[:,2]<.78
    v=co[low]
    z=v[:,2]
    centre=np.column_stack((.045-.16*z,.055+.40*z))
    delta=v[:,:2]-centre
    a=np.arctan2(delta[:,1],delta[:,0])
    taper=np.clip((.78-z)/.52,0,1)**2
    lobes=(.5+.5*np.cos(6*a+.8*np.sin(3*a)+.85*z))**3
    v[:,:2]+=delta*(taper*(.32+.66*lobes))[:,None]
    co[low]=v
    tree.data.vertices.foreach_set('co',co.ravel())
    tree.data.update()
''')
    edit(detail,'(.53,.5,.45,1)','(.68,.65,.59,1)')
    edit(detail,'+.012*np.sin(14*x+4*y)*np.cos(17*y)-.016','+.018*np.sin(14*x+4*y)*np.cos(17*y)+.008*np.sin(31*x+18*y)-.028')
    cfg.update(root=str(r),composition_cases=str(r/'camera.json'),code_roots={13:str(c)},
               plan={13:cfg['plan']['13']},boxes={13:cfg['boxes']['13']},shot_revisions={13:'1333'},
               host_order={h:[13] for h in cfg['host_order']})
    (r/'snapshot.json').write_text(json.dumps({str(p.relative_to(r)):digest(p) for p in r.rglob('*') if p.is_file()},indent=2))
    (r/'plan.json').write_text(json.dumps(cfg,indent=2))
    watch.mkdir()
    (watch/'tasks.json').write_text(json.dumps(dict(roots=[str(r)],active_root=str(r),reason_when_unstarted='Check continuous trunk revision')))
    return r,watch,cfg

if __name__=='__main__':dispatch(*prepare())
