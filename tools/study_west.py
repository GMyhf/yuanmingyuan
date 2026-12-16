"""Irregular overlapping ridges and wooded headlands for the study."""
import numpy as np
import bpy
import os
from dashuifa_v6 import mesh
from opening_v2 import material, curves

def scenery():
    fine=bool(os.getenv('YMY_V82'))
    if fine:
        from mathutils import Vector
        from look_v8 import grain
        bpy.ops.object.light_add(type='SUN')
        sun=bpy.context.object
        sun.rotation_euler=Vector((-.38,.82,-.65)).to_track_quat('-Z','Y').to_euler()
        sun.data.energy=2.15
        sun.data.color=(1,.87,.64)
        sun.data.angle=.085
    rng=np.random.default_rng(643)
    def noise(x,y):
        a=rng.uniform(-1,1,(256,256))
        i,j=np.floor(x).astype(int),np.floor(y).astype(int)
        u,v=x-i,y-j
        u=u*u*(3-2*u)
        v=v*v*(3-2*v)
        def row(k):return (1-u)*a[i%256,k%256]+u*a[(i+1)%256,k%256]
        return row(j)*(1-v)+row(j+1)*v
    for d,h,c in [(97,13,(.41,.535,.66)),(70,7.6,(.26,.37,.43)),(46,3.7,(.115,.202,.182)),(27,1.1,(.061,.109,.044)),(17,.55,(.075,.087,.037))]:
        y,t=np.meshgrid(np.linspace(-.72,.95,850),np.linspace(-1,1,85))
        x=d*(1+.21*t+.06*noise(y*6,t*.5))
        if d==17:x+=8*np.tanh((y+.05)*6)
        if d==27:x+=6*np.tanh((.33-y)*8)
        z=1-t*t
        for k in range(7):
            q=2**k
            z+=.4*q**-.85*noise(y*4*q+t*.42*q,t*.65*q)
        z=h*z-.26
        if d<30:z+=.19+.075*noise(y*80,t*12)
        if d==17:z-=np.clip((y-.02)*8,0,1)
        if d==27:z-=np.clip((.24-y)*7,0,1)
        if os.getenv('YMY_V91'):
            from v91_detail import ridge
            ridge(z,y,t,d,noise)
            if os.getenv('YMY_V10'):
                from v10_history import hills
                hills(z,y,t,d)
        ix=np.arange(x.size).reshape(x.shape)[:-1,:-1].ravel()
        faces=np.stack([ix,ix+1,ix+851,ix+850],1)
        mat=material('Ridge',c)
        bs=mat.node_tree.nodes.get('Principled BSDF')
        bs.inputs['Emission Color'].default_value=(*c,1)
        bs.inputs['Emission Strength'].default_value=.78 if d>30 else .18
        if fine:
            if d>=46:
                bs.inputs[0].default_value=(*({46:(.047,.093,.043),70:(.093,.136,.151),97:(.135,.182,.212)}[d]),1)
            grain(mat,1.8 if d>30 else 4,((.28,.36,.25),(1.25,1.18,.87)),.54,.008)
            if d>30:
                bs.inputs['Emission Color'].default_value=(*(.86*np.array(c)+.14*np.array([.52,.64,.74])),1)
                bs.inputs['Emission Strength'].default_value=.68
        mesh('Wooded ridge',np.stack([-x,y*d,z],2).reshape(-1,3).tolist(),faces.tolist(),mat,True)
        if d>46:continue
        bark=material('Alder bark',(.058,.033,.016))
        paths=[]
        crowns=[]
        for k in range(8):
            color=np.array([.078,.145,.036])*rng.uniform(.74,1.28)*np.array([rng.uniform(.75,1.25),1,1])
            if d==46:color=color*.48+[.055,.10,.093]
            leaf=material('Shore leaves',color)
            bs=leaf.node_tree.nodes.get('Principled BSDF')
            bs.inputs['Emission Color'].default_value=(*color,1)
            bs.inputs['Emission Strength'].default_value=.57 if d==46 else .37
            if fine:
                tree=leaf.node_tree
                bs.inputs['Emission Strength'].default_value=.44 if d==46 else .075
                grain(leaf,7,((.24,.37,.31),(1.55,1.32,.79)),.86,0)
                back=tree.nodes.new('ShaderNodeBsdfTranslucent')
                back.inputs[0].default_value=(*(color*[1.6,1.35,.86]),1)
                mix=tree.nodes.new('ShaderNodeMixShader')
                mix.inputs[0].default_value=.24
                tree.links.new(bs.outputs[0],mix.inputs[1])
                tree.links.new(back.outputs[0],mix.inputs[2])
                tree.links.new(mix.outputs[0],tree.nodes.get('Material Output').inputs[0])
            n=3200
            nodes=rng.normal(size=(36,3))
            nodes/=np.linalg.norm(nodes,axis=1)[:,None]
            nodes*=rng.uniform(.25,.85,(36,1))
            p=nodes[rng.integers(36,size=n)]+rng.normal(0,.135,(n,3))
            a,b=rng.normal(0,.057,(2,n,3))
            if fine:
                a*=.69
                b*=.55
                if k%3==0:
                    p[:,2]=p[:,2]*1.45-.61*np.linalg.norm(p[:,:2],axis=1)
                elif k%3==1:
                    p[:,2]*=.56
                    p[:,:2]*=1.19
            v=np.stack([p+a,p+b,p-a,p-b],1)
            obj=mesh('Leaf cluster',v.reshape(-1,3).tolist(),np.arange(n*4).reshape(-1,4).tolist(),leaf)
            crowns.append(obj.data)
            bpy.data.objects.remove(obj,do_unlink=True)
        for i,j in zip(rng.integers(23,77,900),rng.integers(95,750,900)):
            if z[i,j]<.22:continue
            base=np.array([-x[i,j],d*y[i,j],z[i,j]-.05])
            height=rng.uniform(.22,.76) if d==46 else rng.uniform(.21,1.68)*min(1,.24+5*(z[i,j]-.25))
            if os.getenv('YMY_V91'):
                height*=np.clip(.92+.38*np.sin(base[1]*1.74+base[0])+.23*np.cos(base[1]*4.8),.45,1.46)
            if os.getenv('YMY_V92') and d<46 and height>.72 and j%4==0:
                from v92_models import tree_site
                tree_site(base,height*1.6)
                continue
            top=base+[rng.normal(0,.08),rng.normal(0,.09),height*.82]
            paths.append(([base,top],[height*.028,.009]))
            k=rng.integers(8)
            for l in range(5):
                tip=top+height*np.array([rng.normal(0,.137),rng.normal(0,.15),rng.uniform(-.28,.12)])
                paths.append(([base*.55+top*.45,tip],[height*.011,.003]))
                obj=bpy.data.objects.new('Alder',crowns[k])
                obj.location=tip
                r=height*rng.uniform(.15,.31)
                if fine and d==46:r*=1.48
                obj.scale=(r,r,r*rng.uniform(.75,1.6))
                obj.rotation_euler.z=rng.uniform(0,6.28)
                bpy.context.collection.objects.link(obj)
        curves('Twigs',bark,paths)
        for i,j in zip(*np.where((z>.214)&(z<.32))):
            if rng.random()>.38:continue
            obj=bpy.data.objects.new('Bank shrubs',crowns[rng.integers(8)])
            obj.location=(-x[i,j],d*y[i,j],z[i,j])
            r=rng.uniform(.06,.24)
            obj.scale=(r,r,r*.56)
            bpy.context.collection.objects.link(obj)
