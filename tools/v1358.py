"""Same-camera scan and textured cast trials; never write production frames."""
from pathlib import Path
import hashlib,json,shutil,subprocess,sys
from v1352_pass2 import dispatch,edit

def digest(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()

def prepare():
    motion='--motion' in sys.argv
    r=Path('out/v1358-motion' if motion else 'out/v1358-still')
    watch=Path(str(r)+'-watch')
    src=Path('out/v1358-refit' if motion else 'out/v1356-still')
    assert not watch.exists() and (src/'collected').exists()
    r.mkdir()
    cfg=json.loads((src/'plan.json').read_text())
    shutil.copy2(src/'camera.json',r/'camera.json')
    cfg.update(root=str(r),composition_cases=str(r/'camera.json'),code_roots={},plan={13:[18,32,55],16:[94,154,185]})
    if motion:
        cfg.update(plan={13:list(range(12,60)),16:list(range(144,192))},boxes={13:[2496,0,1344,1792],16:[128,896,1152,1024]})
        selected=[int(a) for a in sys.argv[2:]]
        assert selected and set(selected)<={13,16}
        for key in ('plan','boxes'):
            cfg[key]={s:cfg[key][s] for s in selected}
        cfg['shot_revisions']={s:'1333' for s in selected}
        cfg['host_order']={host:[s for s in order if s in selected] for host,order in cfg['host_order'].items()}
        frozen=json.loads((src/'snapshot.json').read_text())
        assert digest(r/'camera.json')==frozen['camera.json']
    for s in cfg['plan']:
        c=r/'code'/str(s)
        cfg['code_roots'][s]=str(c)
        base=src/'code'/str(s) if motion else Path({13:'out/v1355-film/code/13',16:'out/v1356-motion/code/16'}[s])
        shutil.copytree(base,c,ignore=shutil.ignore_patterns('__pycache__'))
        film=c/'film_v4.py'
        if motion:
            for p in c.rglob('*'):
                if p.is_file():assert digest(p)==frozen[str(p.relative_to(r))]
            if s==13:
                v=c/'v1331_vegetation.py'
                edit(v,'-float(pos[2]),h+.027','-float(pos[2]),h-.17')
                edit(v,'co[:,2]+=1.16*u','co[:,2]+=.98*u')
                edit(v,'co[:,1]+=.42*u','co[:,1]+=.63*u')
                edit(v,'tree.scale=(.87,.87,1.08)','tree.scale=(.93,.91,1.14)')
            x,y,w,h=cfg['boxes'][s]
            edit(film,'        scene.render.use_border=False',f'''        scene.render.use_border=True
        scene.render.use_crop_to_border=True
        scene.render.border_min_x={(x+.25)/3840}
        scene.render.border_max_x={min(1.,(x+w+.25)/3840)}
        scene.render.border_min_y={(2160-y-h+.25)/2160}
        scene.render.border_max_y={min(1.,(2160-y+.25)/2160)}''')
        elif s==13:
            shutil.copy2('out/v1344/assets-clean/island_tree_01.blend',c/'tree.blend')
            assert digest(c/'tree.blend')=='0357e13f3678810b931b4db96f9086db27ba186e1a987573daf9f34e2466a648'
            v=c/'v1331_vegetation.py'
            t=v.read_text()
            v.write_text(t[:t.index('                # Keep the root fixed')]+'''                from v1351_garden import litter
                litter(pos,half,h)
                with bpy.data.libraries.load(str(Path(__file__).with_name('tree.blend')),link=False) as (_,lib):
                    lib.objects=['V1344 island_tree_01']
                tree=lib.objects[0]
                assert len(tree.data.polygons)==490312
                scene.collection.objects.link(tree)
                tree.location=(float(pos[0]),-float(pos[2]),h+.027)
                tree.scale=(1.08,)*3
                tree.rotation_euler.z=.35
                bpy.data.objects.remove(o,do_unlink=True)
                key='island_tree_01'
'''+t[t.index("                print('V1331_TREE_BED'"):])
        else:
            t=film.read_text()
            film.write_text(t[:t.index('        scene.render.use_border=True')]+'        scene.render.use_border=False\n'+t[t.index('        bpy.ops.render.render(write_still=True)'):])
            shutil.copy2('out/v1358-assets/cast.blend',c/'cast.blend')
            edit(c/'v1333_people.py',"with_name('boatman.blend')","with_name('cast.blend')")
            edit(c/'v1352_people.py',"tree.links.new(node.outputs['Color'],bs.inputs['Base Color'])","tree.links.new(node.outputs['Color'],tree.nodes['Skin variation'].inputs[1])")
        for p in c.glob('*.py'):compile(p.read_text(),str(p),'exec')
    if not motion:
        subprocess.run(['out/studio-env/bin/python','tools/v1352_cast_grip.py','--v1354',str(r)],check=True)
    (r/'snapshot.json').write_text(json.dumps({str(p.relative_to(r)):digest(p) for p in r.rglob('*') if p.is_file() and '__pycache__' not in p.parts},indent=2))
    (r/'plan.json').write_text(json.dumps(cfg,indent=2))
    watch.mkdir()
    (watch/'tasks.json').write_text(json.dumps(dict(roots=[str(r)],active_root=str(r),reason_when_unstarted='V13.58 verify scan, cast and camera hashes before dispatch')))
    return r,watch,cfg

if __name__=='__main__':dispatch(*prepare())
