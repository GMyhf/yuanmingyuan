"""One landscape selection pass, no production replacements."""
from pathlib import Path
import hashlib,json,shutil
from v1352_pass2 import edit,dispatch

def aerial(code):
    edit(code/'look_v5.py','sun.rotation_euler=(.75,-.45,1.4)\n        sun.data.energy=2.65',
         '''sun.rotation_euler=(1.06,-.35,1.08)
        sun.data.energy=3.55
        sun.data.angle=.09''')
    edit(code/'v1334_landscape.py',"grass=mix(.7,grass,patch,'MULTIPLY')","""grass=mix(.82,grass,patch,'MULTIPLY')
        mosaic=ramp(noise(.035,2),[(.27,(.54,.67,.56)),(.72,(1.54,1.35,.90))])
        grass=mix(.72,grass,mosaic,'MULTIPLY')""")
    edit(code/'v1337_scene.py',"            enhancement_audit=importlib.import_module(cfg['enhancement']).apply(scene,origin)","""            enhancement_audit=importlib.import_module(cfg['enhancement']).apply(scene,origin)
            # Gentle distance veil on camera-visible surfaces only. Do not
            # tint reflections or replace alpha-tested foliage silhouettes.
            for mat in bpy.data.materials:
                tr=mat.node_tree
                if not tr:continue
                bs=tr.nodes.get('Principled BSDF')
                if not bs or not bs.outputs[0].is_linked:continue
                destinations=[l.to_socket for l in bs.outputs[0].links]
                depth=tr.nodes.new('ShaderNodeCameraData').outputs['View Z Depth']
                fade=tr.nodes.new('ShaderNodeMapRange')
                fade.clamp=True
                for i,v in enumerate((715.,1510.,0.,.42),1):fade.inputs[i].default_value=v
                tr.links.new(depth,fade.inputs[0])
                factor=tr.nodes.new('ShaderNodeMath');factor.operation='MULTIPLY'
                tr.links.new(tr.nodes.new('ShaderNodeLightPath').outputs['Is Camera Ray'],factor.inputs[0])
                tr.links.new(fade.outputs[0],factor.inputs[1])
                # Preserve any alpha holes in the original BSDF.
                mist=tr.nodes.new('ShaderNodeMixRGB')
                tr.links.new(factor.outputs[0],mist.inputs[0])
                base=bs.inputs['Base Color']
                if base.is_linked:tr.links.new(base.links[0].from_socket,mist.inputs[1])
                else:mist.inputs[1].default_value=base.default_value
                mist.inputs[2].default_value=(.33,.43,.50,1.)
                tr.links.new(mist.outputs[0],base)""")

def corridor(code):
    v=code/'v1331_vegetation.py'
    edit(v,'swell=1+.18*np.exp(-z/.34)-.085*np.minimum(z/4,1)',
         'swell=1+.32*np.exp(-z/.38)-.19*np.minimum(z/3.7,1)')
    edit(v,'bend=.21*np.sin(z*.88)+.042*z','bend=.29*np.sin(z*1.18)+.097*z')
    b=code/'v1352_assets.py'
    edit(b,'.21*np.sin(.88*z)+.042*z','.29*np.sin(1.18*z)+.097*z')
    edit(b,'[(2.85,1.38,1.37),(3.34,2.57,1.66)', '[(2.17,.46,1.46),(2.45,2.86,1.21),(2.85,1.38,1.37),(3.34,2.57,1.66)')
    edit(b,'limb(path,.066*(1-t)**1.5+.006)','limb(path,(.105 if z<2.6 else .066)*(1-t)**1.5+.006)')

def garden(code):
    g=code/'v1351_garden.py'
    edit(g,'.094+.028*np.sin(x*1.74+y)*np.cos(y*1.6)',
         '.135+.057*np.sin(x*.91+side*y*.58)*np.cos(y*1.1)+.039*np.sin(x*1.74+y)*np.cos(y*1.6)')
    edit(g,'patchiness=np.sin(x*.95+np.cos(y*1.3))+np.cos(1.51*y-.68*x)+.47*np.sin(4*x+3*y)',
         '''patchiness=np.sin(x*.95+np.cos(y*1.3))+np.cos(1.51*y-.68*x)+.47*np.sin(4*x+3*y)
        patchiness+=.84*np.cos(x*.81+side*y*.68)''')
    edit(g,'rng.uniform(.055,.205,len(root))*np.repeat(np.clip(.87+.24*patchiness[keep],.45,1.48),6)',
         '''rng.uniform(.065,.295,len(root))*np.repeat(np.clip(.94+.38*patchiness[keep],.38,1.72),6)
        h*=np.repeat(np.clip(np.minimum.reduce([x-43,59-x,y-20,31-y])/.95,.3,1),6)''')
    edit(g,'rng.choice(3,len(x),p=[.46,.4,.14])','np.digitize(.64*np.sin(x*.9+y*.43)+.7*np.cos(y*1.44)+rng.normal(0,.4,len(x)),[-.4,.92])')

def prepare():
    r=Path('out/v1357-still')
    watch=Path(str(r)+'-watch')
    assert not watch.exists()
    r.mkdir()
    cfg=json.loads(Path('out/v1353-still/plan.json').read_text())
    cfg.update(root=str(r),plan={11:[126],8:[60,120],13:[18,32]},shot_revisions={11:'1349',8:'1332',13:'1333'},
               flicker_mode='imports',composition_cases=str(r/'camera.json'),code_roots={},
               host_order={'max':[11,13,8],'studio':[8,13,11],'sulab':[13,8,11]})
    for s,source,patch in [(11,'v1349-motion/code',aerial),(13,'v1355-film/code/13',corridor),(8,'v1352-film/code/8',garden)]:
        c=r/'code'/str(s)
        shutil.copytree(Path('out')/source,c,ignore=shutil.ignore_patterns('__pycache__'))
        patch(c)
        for p in c.glob('*.py'):compile(p.read_text(),str(p),'exec')
        cfg['code_roots'][s]=str(c)
    cam=json.loads(Path('out/v1351-film/camera.json').read_text())
    for pose in cam['cameras'].values():
        pose['lens']=42
        pose['label']='V13.57 B dolly, tighter field'
    (r/'camera.json').write_text(json.dumps(cam,indent=2))
    (r/'snapshot.json').write_text(json.dumps({str(p.relative_to(r)):hashlib.sha256(p.read_bytes()).hexdigest() for p in r.rglob('*') if p.is_file()},indent=2))
    (r/'plan.json').write_text(json.dumps(cfg,indent=2))
    watch.mkdir()
    (watch/'tasks.json').write_text(json.dumps(dict(roots=[str(r)],active_root=str(r),reason_when_unstarted='Verify V13.57 landscape assets and camera before queueing')))
    return r,watch,cfg

if __name__=='__main__':dispatch(*prepare())
