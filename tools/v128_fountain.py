"""Wet stone instances and advected spray in V12.7 court coordinates."""
from pathlib import Path
import bpy,os
import numpy as np
from v106_water import smooth

def rockwork():
    masters=[]
    for key in ('rock_07','rock_09','namaqualand_boulder_05'):
        path=Path(__file__).resolve().parent/key/(key+'.blend')
        with bpy.data.libraries.load(str(path)) as (src,dst):
            dst.objects=[key+'_LOD0']
        data=dst.objects[0].data
        xyz=np.array([tuple(v.co) for v in data.vertices])
        xyz=(xyz-xyz.min(0))/np.ptp(xyz,axis=0)-.5
        data.vertices.foreach_set('co',xyz.astype('f').ravel())
        data.update()
        masters.append(data)
        tree=data.materials[0].node_tree
        new,link=tree.nodes.new,tree.links.new
        bs=tree.nodes['Principled BSDF']
        z=new('ShaderNodeSeparateXYZ')
        link(new('ShaderNodeNewGeometry').outputs['Position'],z.inputs[0])
        wet=new('ShaderNodeMapRange')
        for i,val in enumerate((-8.27,-7.63,.94,.24),1):wet.inputs[i].default_value=val
        link(z.outputs['Z'],wet.inputs[0])
        bs.inputs['Coat Roughness'].default_value=.17
        link(wet.outputs[0],bs.inputs['Coat Weight'])
        col=bs.inputs['Base Color']
        if os.getenv('YMY_V129'):
            from v129_surface import balance
            balance(key,tree,col)
        tone=new('ShaderNodeMixRGB')
        tone.blend_type='MULTIPLY'
        tone.inputs[2].default_value=(.40,.39,.37,1)
        link(wet.outputs[0],tone.inputs[0])
        link(col.links[0].from_socket,tone.inputs[1])
        link(tone.outputs[0],col)
    rng=np.random.default_rng(128)
    rocks=[o for o in bpy.context.scene.objects if o.name.startswith('Weathered outcrop')]
    assert len(rocks)==88,len(rocks)
    for i,o in enumerate(rocks):
        if i%8==0:continue  # preserve the level hoof contact slab
        w,d,h=np.ptp(np.array(o.bound_box),axis=0)
        k=int(rng.integers(3))
        o.data=masters[k]
        o.scale=(w*1.17,d*1.12,h*rng.uniform(.84,1.16))
        o.rotation_euler=(*rng.uniform(-.24,.24,2),rng.uniform(-np.pi,np.pi))
        o.location.z+=.035
    print('V128 rock instances',len(rocks)-11,flush=True)

def breakup(p,r,w,wave,i,plume):
    # Capillary necks travel with each jet, leaving the anchored mouth intact.
    q=wave*49+i*2.399
    eddy=np.sin(q+.72*np.sin(.41*q))+.47*np.sin(2.36*q+i)
    p[:,0]+=w*(.038 if plume else .013)*eddy
    p[:,2]+=w*(.032 if plume else .016)*np.sin(q*.83)
    r*=1-w*.64*smooth((eddy+.17)/1.18)

def splash(end,sec,i,unit):
    rng=np.random.default_rng(1280+i)
    n=420
    phi=rng.uniform(0,2*np.pi,n)
    kick=rng.uniform(.36,2.14,n)
    speed=rng.uniform(.25,1.48,n)
    velocity=np.stack([np.cos(phi)*speed,np.sin(phi)*speed,kick],1)
    phase=(rng.random(n)+sec*4.905/kick)%1
    t=(phase*2*kick/9.81)[:,None]
    pos=end+t*velocity-t*t*[0,0,4.905]
    size=(.0015+.0085*rng.random(n)**3)*np.sin(np.pi*phase)**.55
    return pos[:,None,:]+size[:,None,None]*unit*[1,1,1.5]
