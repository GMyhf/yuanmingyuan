"""Single full-frame review, frozen per shot. No film or release changes."""
from pathlib import Path
import hashlib,json,shutil,subprocess,sys
from v1352_pass2 import dispatch,edit
from v1352_repairs import still as repaired
still=Path('out/v1353-still')
motion=Path('out/v1353-motion')
window=Path('out/v1353-window')
frames={13:[32,94,168],91:[6,32,64],16:[94,154,185],11:[48,126,165]}
starts={13:70,91:6,16:144,11:126}

def patch(code,s):
    if s==13:
        atlas=Path('out/v1353-hall')
        if not atlas.exists():subprocess.run(['node','tools/v1332_plaque_assets.mjs',str(atlas),'--hall13'],check=True)
        for name in ('plaque-0.png','plaques.json'):shutil.copy2(atlas/name,code)
        shutil.copy2(repaired/'code/16/v1352_gate.py',code)
        edit(code/'cycles-render.py','        faces = triangles\n',"""        faces = triangles
        if shot==13 and name=='props-plaque-field':
            mask=(np.abs(positions-[70,5.03,459.015])<[1.09,.37,.035]).all(axis=1)
            if mask.any():
                from v1352_gate import restore
                selected=mask[faces].all(axis=1)
                remaining=restore(positions,faces[selected],origin)
                assert selected.sum()==10 and not len(remaining)
                faces=faces[~selected]
""")
    if s==91:
        file=code/'v1331_scene.py'
        edit(file,'        leaves.append((side,hinge))\n    # Open both',"""        # Give the meeting stiles a readable edge and a small brass pull.
        rail((.034,dy*.97,1.96),(.026,.044,1.62))
        pull=box('V1353 brass pull',(.069,dy*.94,1.83),(.048,.032,.17),bpy.data.materials['Brass'],.008)
        pull.parent=hinge
        leaves.append((side,hinge))
    # Open both""")
        edit(file,'            for side,o in leaves:o.rotation_euler.z=-side*math.radians(65)*u',"""            # Central pair swings into the room. Keep the side bays shut.
            for side,o in leaves:
                o.rotation_euler.z=side*math.radians(51)*u if o.name.startswith('V1331 hinged') else 0""")
        edit(file,'65*u,chair_offset','51*u,chair_offset')
        edit(file,'(clock-6)/54','(clock-6)/46')
        edit(file,'Vector((-.25,.65,1.70))','Vector((-.25-.42*(1-u),.65,1.70))')
    if s==16:
        file=code/'v1352_people.py'
        edit(file,'o.data.energy=1.85','o.data.energy=2.65')
        edit(file,'angle=(-.22 if boat','angle=(-.39 if boat')
        edit(file,'    x,y,z=p.T.copy()',"""    x,y,z=p.T.copy()
    if boat and (name.startswith('Actor anatomical head') or o.get('actor_role')=='grip'):
        # Skin variation bound to the rest mesh; preserve the grip radii.
        mat=o.data.materials[0].copy();o.data.materials[0]=mat
        tree=mat.node_tree;bs=tree.nodes.get('Principled BSDF')
        color=np.tile(np.array([.37,.213,.13,1.]),(len(p),1))
        if name.startswith('Actor anatomical head'):
            front=ease((y-.19)/.05)
            cheek=front*np.exp(-((abs(x)-.047)/.033)**2-((z-1.504)/.029)**2)
            orbit=front*np.exp(-((abs(x)-.032)/.027)**2-((z-1.539)/.012)**2)
            lip=front*np.exp(-(x/.026)**2-((z-1.471)/.008)**2)
            color[:,:3]+=cheek[:,None]*[.072,.008,.005]-orbit[:,None]*[.155,.10,.064]-lip[:,None]*[.073,.127,.082]
        else:
            for j in range(4):
                i=(28+52*j)*16
                t=np.linspace(0,1,40).repeat(16)
                crease=np.exp(-((t-.32)/.04)**2)+np.exp(-((t-.65)/.038)**2)
                color[i:i+640,:3]*=(1-.27*crease+.07*t)[:,None]
        attr=o.data.color_attributes.new(name='BoatSkin',type='FLOAT_COLOR',domain='POINT')
        attr.data.foreach_set('color',color.astype('f').ravel())
        node=tree.nodes.new('ShaderNodeAttribute');node.attribute_name='BoatSkin'
        tree.links.new(node.outputs['Color'],bs.inputs['Base Color'])""")
    if s==11:
        file=code/'v1334_landscape.py'
        edit(file,"grass=mix(.7,grass,patch,'MULTIPLY')","""grass=mix(.85,grass,patch,'MULTIPLY')
        # Break up planar lawns with broad, world-locked dry and damp zones.
        meadow=ramp(noise(.031,2),[(.33,(.48,.62,.52)),(.67,(1.59,1.28,.89))])
        grass=mix(.82,grass,meadow,'MULTIPLY')""")
        edit(file,'    bounds=[(min(v.co.z',"""    # Cluster only on verified soil; finish all ray tests before instancing.
    rng=np.random.default_rng(1353)
    for i,pt,size,angle in list(accepted):
        if i%5:continue
        for step in (1,2):
            a=angle+rng.uniform(-.9,.9)
            q=pt+Vector((math.cos(a),math.sin(a),0))*step*min(size,1.5)
            ok,p,n,_,ob,_=scene.ray_cast(deps,q+Vector((0,0,.8)),Vector((0,0,-1)),distance=1.6)
            if ok and n.z>.80 and abs(p.z-pt.z)<.35 and any(m and m.get('family')=='ground' for m in ob.data.materials):
                accepted.append((i+step,p.copy(),size*rng.uniform(.58,1.12),a))
    bounds=[(min(v.co.z""")

def selected_hashes():
    h=json.loads((still/'snapshot.json').read_text())
    h.update(json.loads((window/'snapshot.json').read_text()))
    return h

def prepare(dynamic):
    sky='--window' in sys.argv
    r=window if sky else motion if dynamic else still
    watch=Path(str(r)+'-watch')
    assert not r.exists() and not watch.exists()
    if dynamic:
        # The other two aerial stills may still be loading on sulab.
        for s,fs in frames.items():
            for f in ([165] if s==11 else fs):
                assert ((window if s==91 else still)/'3840'/str(s)/f'{f:04}.png').exists()
    old=json.loads(Path('out/v1351-film/plan.json').read_text())
    cfg=dict(root=str(r),width=1280 if dynamic else 3840,samples=24 if dynamic else 64,
             shot_samples={'11':24 if dynamic else 96},shot_revisions={},code_roots={},plan={},
             cycles_source=old['cycles_source'],source_materials=True,composition_cases=str(r/'camera.json'),
             parallel_small_shots=True,spread_shots=True,tail_balance=True,fail_on_worker_error=True,
             sulab_worker_limit=4,sulab_load_reserve_gib=24,
             host_order={'sulab':[11,13,16,91],'max':[91,16,13,11],'studio':[91,13,16,11]})
    if dynamic:
        assert not sky and Path(str(window)+'-watch/done').exists()
        cfg.update(sulab_load_reserve_gib=21,
                   startup_estimates_seconds={'sulab':240,'max':105,'studio':170},
                   host_order={'sulab':[13,16,91],'max':[11,91,16,13],'studio':[91,13,16,11]})
    if sky:
        cfg.update(allowed_hosts=['sulab'],sulab_worker_limit=2,sulab_load_reserve_gib=16)
        cfg['host_order']={h:[91] for h in cfg['host_order']}
    for s,fs in frames.items():
        if sky and s!=91:continue
        code=r/'code'/str(s)
        src=repaired/'code'/str(s) if s in (13,16) else Path(old['code_roots'][str(s)])
        if dynamic:src=(window if s==91 else still)/'code'/str(s)
        shutil.copytree(src,code,ignore=shutil.ignore_patterns('__pycache__'))
        if not dynamic:patch(code,s)
        if sky:edit(code/'study_view.py','(.2,240,80)','(.2,520,80)')
        for f in code.glob('*.py'):compile(f.read_text(),str(f),'exec')
        cfg['code_roots'][s]=str(code)
        cfg['shot_revisions'][s]=old['shot_revisions'][str(s)]
        cfg['plan'][s]=list(range(starts[s],starts[s]+48)) if dynamic else fs
    shutil.copy2(still/'camera.json' if dynamic else old['composition_cases'],r/'camera.json')
    hashes={str(p.relative_to(r)):hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(r.rglob('*')) if p.is_file() and '__pycache__' not in p.parts}
    if dynamic:
        assert (window/'collected').exists()
        assert hashes==selected_hashes()
    (r/'snapshot.json').write_text(json.dumps(hashes,indent=2))
    (r/'plan.json').write_text(json.dumps(cfg,indent=2))
    watch.mkdir()
    (watch/'tasks.json').write_text(json.dumps(dict(roots=[str(r)],active_root=str(r),reason_when_unstarted='Checking V13.53 snapshots, camera and source assets')))
    return r,watch,cfg

if __name__=='__main__':dispatch(*prepare('--motion' in sys.argv))
