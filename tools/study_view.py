"""Layered west hills, seen through the open study casement."""
import bpy
import numpy as np

def landscape(box, wood, surface):
    rng=np.random.default_rng(184)
    box((-3.2,0,.53),(.17,5.9,1.06),wood)
    for z in (1.08,3.15):
        box((-3.2,0,z),(.21,5.9,.09),wood,.012)
    for y in (-2.85,-1.28,1.28,2.85):
        box((-3.2,y,2.12),(.14,.1,2.1),wood,.01)
    for i in range(25):
        y=i*.23-2.76
        if abs(y)>1.28:
            box((-3.2,y,2.12),(.065,.027,2.1),wood)
    for z in np.arange(1.25,3.12,.24):
        for y in (-2.07,2.07):
            box((-3.2,y,z),(.065,1.56,.027),wood)
    for z in (2.83,3.03):
        box((-3.2,0,z),(.07,2.56,.03),wood)
    for y in np.arange(-1.2,1.27,.2):
        box((-3.2,y,2.99),(.06,.024,.32),wood)
    box((-3.2,0,3.48),(.12,5.9,.63),wood)
    box((-3.2,0,2.84),(.08,2.56,.03),wood)
    def lit(name, rgb, power):
        mat=surface(name,rgb)
        bs=mat.node_tree.nodes.get('Principled BSDF')
        bs.inputs['Emission Color'].default_value=(*rgb,1)
        bs.inputs['Emission Strength'].default_value=power
        return mat
    box((-115,0,25),(.2,240,80),lit('Sky haze',(.65,.81,.95),1.7))
    lake=lit('Lake',(.105,.26,.27),.52)
    lake.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value=.18
    box((-30,0,.18),(51,105,.08),lake)
    if __import__('os').getenv('YMY_V81'):
        from study_west import scenery
        scenery()
        ripples(lake)
        return
    for layer,(dist,high,color) in enumerate([(80,11,(.39,.53,.62)),(51,6,(.24,.385,.44)),(29,2.35,(.12,.24,.21)),(19,.95,(.066,.145,.072))]):
        y=np.linspace(-dist,dist,721)
        verts=[]
        faces=[]
        for j in range(23):
            x=-dist+j*dist*.012
            h=high*(.68+.18*np.cos(y*.19+layer*4+j*.027)+.13*np.sin(y*.42+layer*2+j*.04)+.04*np.sin(y*1.57+j*.22)+rng.normal(0,.004,len(y)))
            h=h*(1-(j/22)**1.5)-.6*(j/22)
            verts.extend(zip(np.full_like(y,x),y,h))
            if j:
                for i in range((j-1)*len(y),j*len(y)-1):
                    faces.append((i,i+len(y),i+len(y)+1,i+1))
        mesh=bpy.data.meshes.new('West hills')
        mesh.from_pydata(list(verts),[],faces)
        mesh.polygons.foreach_set("use_smooth",np.ones(len(faces),dtype=bool))
        mesh.materials.append(lit('Atmospheric perspective',color,.55))
        obj=bpy.data.objects.new('West hills',mesh)
        bpy.context.collection.objects.link(obj)
    # Break up the shore with groups of trees, leaving the distant skyline clear.
    greens=[lit('Shore foliage',c,.43) for c in ((.038,.087,.052),(.07,.126,.061),(.095,.15,.084))]
    crowns=[]
    for mat in greens:
        n=3800
        dirs=rng.normal(size=(n,3))
        dirs/=np.linalg.norm(dirs,axis=1)[:,None]
        centers=dirs*rng.uniform(.16,1,(n,1))
        centers*=1+.11*np.sin(dirs*9)
        a,b=rng.normal(0,.053,(2,n,3))
        verts=np.stack((centers+a,centers+b,centers-a,centers-b),axis=1)
        crown=bpy.data.meshes.new('Fine shore foliage')
        crown.from_pydata(verts.reshape(-1,3).tolist(),[],np.arange(n*4).reshape(-1,4).tolist())
        crown.materials.append(mat)
        crowns.append(crown)
    for center in (-10,-7,-5.6,-1.7,1.2,2,5.7,6.5,8):
        for _ in range(24):
            y=center+rng.normal(0,.73)
            r=rng.uniform(.13,.46)
            x=-18.8+rng.random()*1.6
            o=bpy.data.objects.new('Shore grove',crowns[rng.integers(3)])
            o.location=(x,y,.51+r*.72)
            o.scale=(r,r*.86,r*rng.uniform(1,1.85))
            o.rotation_euler.z=rng.uniform(0,6.28)
            bpy.context.collection.objects.link(o)
    ripples(lake)

def ripples(lake):
    tree=lake.node_tree
    noise=tree.nodes.new('ShaderNodeTexNoise')
    wave=tree.nodes.new('ShaderNodeVectorMath')
    wave.operation='MULTIPLY'
    wave.inputs[1].default_value=(9,1.3,1)
    tree.links.new(tree.nodes.new('ShaderNodeNewGeometry').outputs['Position'],wave.inputs[0])
    tree.links.new(wave.outputs[0],noise.inputs[0])
    noise.inputs['Scale'].default_value=1.65
    bump=tree.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value=.32
    bump.inputs['Distance'].default_value=.009
    tree.links.new(noise.outputs[0],bump.inputs['Height'])
    tree.links.new(bump.outputs[0],tree.nodes.get('Principled BSDF').inputs['Normal'])
