"""Paired fir specimens and clipped broadleaf beds. Coordinates in court metres."""
from pathlib import Path
import bpy,numpy as np,os
from opening_v2 import material
from dashuifa_v6 import block
root=Path('out/v111/assets').resolve()

def models(name,keys):
    with bpy.data.libraries.load(str(root/(name+'.blend'))) as (_,dst):
        dst.objects=[name+'_'+k for k in keys]
    for im in bpy.data.images:
        if name in im.filepath:
            im.filepath=str(root/'textures'/Path(im.filepath).name)
            assert Path(im.filepath).is_file(),im.filepath
    return dst.objects

def garden(paths):
    rng=np.random.default_rng(111)
    fir=models('fir_tree_01',['a_LOD1','b_LOD1'])
    hedge=models('shrub_04',[k+'_LOD2' for k in 'abcd'])
    grass=models('grass_bermuda_01',['medium_'+k for k in 'abc'])
    def plant(src,pos,scale):
        ob=bpy.data.objects.new('Garden '+src.name,src.data)
        ob.location=pos
        ob.rotation_euler.z=rng.uniform(0,6.28)
        ob.scale=scale
        bpy.context.scene.collection.objects.link(ob)
    turf=material('Garden turf',(.12,.17,.05),.86)
    tr=turf.node_tree
    bs=tr.nodes['Principled BSDF']
    coord=tr.nodes.new('ShaderNodeVectorMath')
    coord.operation='SCALE'
    coord.inputs['Scale'].default_value=.33
    tr.links.new(tr.nodes.new('ShaderNodeNewGeometry').outputs['Position'],coord.inputs[0])
    for key in ['Diffuse','Displacement']:
        n=tr.nodes.new('ShaderNodeTexImage')
        n.image=bpy.data.images.load(str(root/(key+'.jpg')))
        tr.links.new(coord.outputs[0],n.inputs[0])
        if key=='Diffuse':
            color=n.outputs[0]
            if os.getenv('YMY_LAWN'):
                tint=tr.nodes.new('ShaderNodeMixRGB')
                tint.blend_type='MULTIPLY'
                tint.inputs[0].default_value=1
                tint.inputs[2].default_value=(.57,1.54,.78,1)
                tr.links.new(color,tint.inputs[1])
                color=tint.outputs[0]
            tr.links.new(color,bs.inputs[0])
        else:
            n.image.colorspace_settings.name='Non-Color'
            bump=tr.nodes.new('ShaderNodeBump')
            bump.inputs['Distance'].default_value=.035
            tr.links.new(n.outputs[0],bump.inputs['Height'])
            tr.links.new(bump.outputs[0],bs.inputs['Normal'])
    trim=bpy.data.materials['Relief cornice']
    revised=os.getenv('YMY_V112')
    def specimen(tree,s,height):
        # Compress the bare bole; preserve the needle clusters as connected geometry.
        h=tree.dimensions.z
        coords=np.empty((len(tree.data.vertices),3),'f')
        tree.data.vertices.foreach_get('co',coords.ravel())
        z=coords[:,2]/h
        coords[:,2]=h*np.interp(z,[-.1,0,.30,.56,1],[-.1,0,.122,.44,1])
        tree.data.vertices.foreach_set('co',coords.ravel())
        tree.data.update()
        x,y=s*13.55,25.45
        plant(tree,(x,y,-8.6),(.72,.72,height/h))
        # Underplant the outer rear corners, leaving the central sightline clear.
        for dx,dy,r,peak in [(0,0,1.08,1.96),(-1.17,-.43,.65,1.13),(.92,-.79,.54,.81)]:
            mound(x+s*dx,y+dy,r,peak)
        for dx in (3.25,6.95,10.7,14.85):
            mound(s*dx,19.46,.47,.58 if dx<10 else .74)

    def mound(x,y,r,peak):
        count=int(95*r*r)+18
        for k in range(count):
            a=2.4*k
            u=np.sqrt(k/count)
            model=hedge[k%4]
            h=peak*(1-.55*u*u)*rng.uniform(.92,1.06)
            plant(model,(x+r*u*np.cos(a),y+r*u*np.sin(a),-8.62),
                  (2.9,2.9,h/model.dimensions.z))

    if os.getenv('YMY_V121'):
        for s in (-1,1):
            for x,y,r,h in [(15.2,23.8,.85,1.4),(12,26.2,.75,1.18),(5.2,26.4,.58,.83),(6.1,26.2,.42,.58),(15.5,20.6,.76,1.02)]:
                mound(s*x,y+rng.uniform(-.24,.24),r,h*rng.uniform(.8,1.17))
            for j in range(4):
                t=fir[(j+int(s>0))%2]
                plant(t,(s*(29+j*1.7),29+j*6,-8.64),(.72,.72,(9+j*1.6)/t.dimensions.z))
    for i,s in enumerate((-1,1)):
        x=s*9
        if revised:specimen(fir[i],s,10.85+i*.49)
        else:plant(fir[i],(s*8.6,23,-8.6),(.86,.86,(13.8+i*.55)/fir[i].dimensions.z))
        block(x,22.9,-8.66,15,9,.16,turf)
        for sign in (-1,1):
            block(x,22.9+sign*4.49,-8.61,15,.16,.23,trim)
            block(x+sign*7.49,22.9,-8.61,.16,9,.23,trim)
        for j in range(4200 if os.getenv("YMY_LAWN") else 1700):
            plant(grass[j%3],(x+rng.uniform(-7.37,7.37),22.9+rng.uniform(-4.37,4.37),-8.59),
                  (2,2,rng.uniform(.56,1.13)))
        for j in range(6):
            for k in range(32):
                a=k*2.4
                d=.49*np.sqrt(k/32)
                plant(hedge[k%4],(s*(16.8+j%2*2.25)+d*np.cos(a),42+j//2*4.1+d*np.sin(a),-7.16),
                      (3.5,3.5,(1.64-2.4*d*d)/hedge[k%4].dimensions.z))
    for pts,_ in paths:
        dist=np.r_[0,np.cumsum(np.linalg.norm(np.diff(pts,axis=0),axis=1))]
        for t in np.arange(0,dist[-1],.105):
            x,y=[np.interp(t,dist,c) for c in pts.T[:2]]
            ob=hedge[rng.integers(4)]
            lift=.17*(.5+.5*np.sin(t*1.38)) if revised else 0
            plant(ob,(x+rng.normal(0,.045),y+rng.normal(0,.045),-8.61),
                  (2,2,(rng.uniform(.38,.49)+lift)/ob.dimensions.z))
    print('V111 garden',len(paths),'scroll paths',flush=True)
