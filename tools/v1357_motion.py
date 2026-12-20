"""Two seconds of native corridor detail, independent of the single aerial test."""
from pathlib import Path
import hashlib,json,shutil
from v1352_pass2 import dispatch,edit

def prepare():
    src=Path('out/v1357-still')
    r=Path('out/v1357-motion')
    watch=Path(str(r)+'-watch')
    assert not watch.exists() and all((src/f'3840/13/{i:04}.png').is_file() for i in (18,32))
    code=r/'code/13'
    shutil.copytree(src/'code/13',code,ignore=shutil.ignore_patterns('__pycache__'))
    shutil.copy2(src/'camera.json',r/'camera.json')
    frozen=json.loads((src/'snapshot.json').read_text())
    for f in r.rglob('*'):
        if f.is_file():assert hashlib.sha256(f.read_bytes()).hexdigest()==frozen[str(f.relative_to(r))]
    b=code/'v1352_assets.py'
    edit(b,"wood = surface('Old bough', (.018,.012,.008), (.104,.071,.038), 9)","""wood = surface('Old bough', (.017,.014,.011), (.126,.107,.086), 27)
    tr=wood.node_tree
    bump=tr.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value=.57
    bump.inputs['Distance'].default_value=.013
    tr.links.new(next(n for n in tr.nodes if n.type=='TEX_NOISE').outputs[0],bump.inputs['Height'])
    tr.links.new(bump.outputs[0],tr.nodes.get('Principled BSDF').inputs['Normal'])""")
    edit(b,'        start = len(verts)','''        start = len(verts)
        sides=20 if len(path)>4 else 8''')
    edit(b,'for k in range(8):','for k in range(sides):')
    edit(b,'angle = k*np.pi/4','angle = k*2*np.pi/sides')
    edit(b,'i = start+j*8+k','i = start+j*sides+k')
    edit(b,'n = start+j*8+(k+1)%8','n = start+j*sides+(k+1)%sides')
    edit(b,'(i-8,n-8,n,i)','(i-sides,n-sides,n,i)')
    edit(b,'(.105 if z<2.6 else .066)*(1-t)**1.5+.006','(.080 if z<2.6 else .058)*(1-t)**1.35+.006+.022*np.exp(-t*12)')
    edit(b,'    for m in [wood,*greens]',"""    mesh.polygons.foreach_set('use_smooth',np.asarray(ids)==0)
    for m in [wood,*greens]""")
    film=code/'film_v4.py'
    edit(film,'        scene.render.use_border=False','''        scene.render.use_border=True
        scene.render.use_crop_to_border=True
        scene.render.border_min_x=2496.25/3840
        scene.render.border_max_x=1.
        scene.render.border_min_y=816.25/2160
        scene.render.border_max_y=1.''')
    for p in (film,b):compile(p.read_text(),str(p),'exec')
    cfg=json.loads((src/'plan.json').read_text())
    cfg.update(root=str(r),composition_cases=str(r/'camera.json'),plan={13:list(range(12,60))},
        code_roots={13:str(code)},shot_revisions={13:'1333'},shot_samples={},boxes={13:[2496,0,1344,1344]},
        host_order={h:[13] for h in cfg['host_order']})
    (r/'snapshot.json').write_text(json.dumps({str(p.relative_to(r)):hashlib.sha256(p.read_bytes()).hexdigest() for p in r.rglob('*') if p.is_file()},indent=2))
    (r/'plan.json').write_text(json.dumps(cfg,indent=2))
    watch.mkdir()
    (watch/'tasks.json').write_text(json.dumps(dict(roots=[str(r)],active_root=str(r),reason_when_unstarted='Verify revised bark and native crop')))
    return r,watch,cfg
if __name__=='__main__':dispatch(*prepare())
