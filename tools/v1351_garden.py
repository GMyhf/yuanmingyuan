"""Haiyantang west court. Coordinates in metres relative to shot 8."""
import bpy
import numpy as np


def surface(name, low, high, scale):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    bs = nodes.get('Principled BSDF')
    bs.inputs['Roughness'].default_value = .88
    bs.inputs['Specular IOR Level'].default_value = .19
    pos = nodes.new('ShaderNodeNewGeometry').outputs['Position']
    noise = nodes.new('ShaderNodeTexNoise')
    links.new(pos, noise.inputs['Vector'])
    noise.inputs['Scale'].default_value = scale
    noise.inputs['Detail'].default_value = 3
    ramp = nodes.new('ShaderNodeValToRGB')
    for e, t, c in zip(ramp.color_ramp.elements, (.26,.74), (low,high)):
        e.position, e.color = t, (*c,1)
    links.new(noise.outputs[0], ramp.inputs[0])
    links.new(ramp.outputs[0], bs.inputs['Base Color'])
    return m


def setup(scene):
    # Match the two large horizontal triangles only. Architecture shares this material.
    paving = surface('West court limestone', (.39,.34,.27), (.54,.49,.41), .52)
    tree = paving.node_tree
    blocks = tree.nodes.new('ShaderNodeTexBrick')
    tree.links.new(tree.nodes.get('Geometry').outputs['Position'], blocks.inputs[0])
    for k,v in [('Scale',1),('Mortar Size',.012),('Mortar Smooth',.011),
                ('Brick Width',1.4),('Row Height',.92)]:
        blocks.inputs[k].default_value=v
    for key,c in [('Color1',.98),('Color2',.87),('Mortar',.59)]:
        blocks.inputs[key].default_value=(c,c,c,1)
    mix=tree.nodes.new('ShaderNodeMixRGB')
    mix.blend_type='MULTIPLY'
    mix.inputs[0].default_value=.84
    base=tree.nodes.get('Principled BSDF').inputs['Base Color']
    tree.links.new(base.links[0].from_socket,mix.inputs[1])
    tree.links.new(blocks.outputs[0],mix.inputs[2])
    tree.links.new(mix.outputs[0],base)
    count=0
    for o in scene.objects:
        if o.type!='MESH' or not o.data.materials or o.data.materials[0].get('family')!='stone':
            continue
        mesh=o.data
        areas=np.empty(len(mesh.polygons),'f')
        mesh.polygons.foreach_get('area',areas)
        for i in np.flatnonzero(abs(areas-2508)<.1):
            f=mesh.polygons[int(i)]
            p=np.array([tuple(o.matrix_world @ mesh.vertices[j].co) for j in f.vertices])
            if np.allclose(p.min(0),(12,-38,-15.68),atol=.002) and np.allclose(p.max(0),(78,38,-15.68),atol=.002):
                if paving.name not in mesh.materials:mesh.materials.append(paving)
                f.material_index=mesh.materials.find(paving.name)
                count+=1
    assert count==2,count
    rng=np.random.default_rng(1351)
    soil=surface('Understory',(.053,.071,.024),(.19,.222,.062),.83)
    leaves=[surface('Sedge',np.array(c)*.7,c,3) for c in
            ((.15,.23,.053),(.085,.148,.041),(.27,.29,.086))]
    def add(name,p,f,mats):
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata(p,[],f)
        for m in mats:mesh.materials.append(m)
        ob=bpy.data.objects.new(name,mesh)
        scene.collection.objects.link(ob)
        return mesh
    for side in (-1,1):
        # Raised bed under the two existing tree centres, clear of the balustrade.
        x,y=np.meshgrid(np.linspace(43,59,97),np.linspace(20,31,67))
        def height(x,y):
            edge=np.minimum.reduce([x-43,59-x,y-20,31-y])
            return -15.686+np.clip(edge/.38,0,1)*(.094+.028*np.sin(x*1.74+y)*np.cos(y*1.6))
        p=np.stack((x,side*y,height(x,y)),axis=-1).reshape(-1,3)
        f=[[i,i+1,i+98,i+97][::side] for i in range(len(p)-97) if i%97<96]
        add('Tree bed',p.tolist(),f,[soil])
        x=rng.uniform(43.22,58.78,12500)
        y=rng.uniform(20.22,30.78,len(x))
        keep=rng.random(len(x))<.6+.26*np.sin(x*2+y)*np.cos(y*.94)
        x,y=x[keep],y[keep]
        root=np.column_stack((x,side*y,height(x,y)-.018))
        root=np.repeat(root,6,axis=0)
        a=rng.uniform(0,2*np.pi,len(root))
        h=rng.uniform(.06,.25,len(root))*(.84+.25*np.sin(root[:,0]*3+root[:,1]))
        d=np.column_stack((np.cos(a),np.sin(a),np.zeros(len(a))))
        w=np.roll(d,1,axis=1)
        w[:,0]=-d[:,1]
        w[:,2]=0
        w*=.016
        mid=root+d*h[:,None]*.21
        mid[:,2]+=h*.6
        tip=root+d*h[:,None]*.69
        tip[:,2]+=h
        verts=np.stack((root-w,root+w,mid+w*.64,mid-w*.64,tip),axis=1)
        faces=[]
        for i in range(0,len(root)*5,5):faces.extend([(i,i+1,i+2,i+3),(i+3,i+2,i+4)])
        blades=add('Sedge clumps',verts.reshape(-1,3).tolist(),faces,leaves)
        blades.polygons.foreach_set('material_index',np.repeat(rng.choice(3,len(x),p=[.46,.4,.14]),12).astype('i'))
    print('V1351_COURT',count,'slab triangles and two beds',flush=True)


def litter(pos,half,h):
    """Low irregular fallen leaves within each existing raised tree bed."""
    rng=np.random.default_rng(int(abs(pos[0])*1000)+1351)
    p=[]
    faces=[]
    for _ in range(int(260*half**2)):
        x,y=rng.uniform(-half+.08,half-.08,2)
        if np.hypot(x,y)<half*.26:continue
        center=np.array([pos[0]+x,-pos[2]+y,h+.047])
        a=rng.uniform(0,2*np.pi)
        d=np.array([np.cos(a),np.sin(a),0])*rng.uniform(.019,.061)
        w=np.array([-d[1],d[0],0])*.36
        i=len(p)
        p.extend([center-d,center+w+[0,0,.008],center+d+[0,0,.003],center-w+[0,0,.006],center+[0,0,.002]])
        faces.extend([(i+4,i+(j+1)%4,i+j) for j in range(4)])
    mesh=bpy.data.meshes.new('Old needles and leaves')
    mesh.from_pydata(p,[],faces)
    for low,high in [((.08,.044,.016),(.24,.15,.053)),((.032,.043,.009),(.106,.105,.022))]:
        mesh.materials.append(surface('Leaf litter',low,high,11))
    mesh.polygons.foreach_set('material_index',np.repeat(rng.integers(0,2,len(p)//5),4).astype('i'))
    bpy.context.scene.collection.objects.link(bpy.data.objects.new('Under tree',mesh))
