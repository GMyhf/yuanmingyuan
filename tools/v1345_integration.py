"""Color-only integration and measured root contact; geometry and placement stay fixed."""
from pathlib import Path
import bpy,numpy as np,json,hashlib
from mathutils import Vector
from mathutils.bvhtree import BVHTree
PARAMS={
 'island_tree_01':{'saturation':.90,'value':1.07,'gain':[.99,1.05,.96]},
 'island_tree_02':{'saturation':.83,'value':1.00,'gain':[.91,1.02,1.02]},
 'jacaranda_tree':{'saturation':.82,'value':.98,'gain':[.88,1.02,1.04]},
}

def image_links(tr):
 return sorted((n.name,n.image.name,s.name,l.to_node.name,l.to_socket.name) for n in tr.nodes if n.type=='TEX_IMAGE' and n.image and 'diff' not in n.image.name.lower() for s in n.outputs for l in s.links)

def modify_material(mat,asset,root_z,leaf):
    tr=mat.node_tree;untouched=image_links(tr);diff=[n for n in tr.nodes if n.type=='TEX_IMAGE' and n.image and 'diff' in n.image.name.lower()];assert diff,(asset,mat.name)
    for tex in diff:
        socket=tex.outputs['Color'];dest=[l.to_socket for l in list(socket.links)]
        if not dest:continue
        def node(t):return tr.nodes.new('ShaderNode'+t)
        if leaf:
            params=PARAMS[asset];h=node('HueSaturation');h.inputs['Hue'].default_value=.5;h.inputs['Saturation'].default_value=params['saturation'];h.inputs['Value'].default_value=params['value'];tr.links.new(socket,h.inputs['Color']);mix=node('MixRGB');mix.blend_type='MULTIPLY';mix.inputs[0].default_value=1;tr.links.new(h.outputs[0],mix.inputs[1]);mix.inputs[2].default_value=(*params['gain'],1);color=mix.outputs[0]
        else:
            geo=node('NewGeometry');split=node('SeparateXYZ');tr.links.new(geo.outputs['Position'],split.inputs[0]);band=node('MapRange');band.clamp=True;band.inputs['From Min'].default_value=root_z+.03;band.inputs['From Max'].default_value=root_z+.45;band.inputs['To Min'].default_value=1;band.inputs['To Max'].default_value=0;tr.links.new(split.outputs['Z'],band.inputs['Value'])
            amount=node('Math');amount.operation='MULTIPLY';amount.inputs[1].default_value=.35;tr.links.new(band.outputs[0],amount.inputs[0]);earth=node('MixRGB');tr.links.new(amount.outputs[0],earth.inputs[0]);tr.links.new(socket,earth.inputs[1]);earth.inputs[2].default_value=(.060,.064,.034,1)
            ao=node('AmbientOcclusion');ao.inputs['Distance'].default_value=.30;ao.samples=8;shade=node('MapRange');shade.inputs['To Min'].default_value=.78;shade.inputs['To Max'].default_value=1;tr.links.new(ao.outputs['AO'],shade.inputs['Value']);mul=node('MixRGB');mul.blend_type='MULTIPLY';tr.links.new(band.outputs[0],mul.inputs[0]);tr.links.new(earth.outputs[0],mul.inputs[1]);tr.links.new(shade.outputs[0],mul.inputs[2]);color=mul.outputs[0]
        for dst in dest:tr.links.new(color,dst)
    assert untouched==image_links(tr),'Alpha/normal/roughness texture links changed'
    return {'material':mat.name,'leaf':leaf,'diffuse_inputs':len(diff),'non_diffuse_texture_links_unchanged':True}

def apply(scene,origin):
    from v1344_trees import apply as previous
    audit=previous(scene,origin);bpy.context.view_layer.update();deps=bpy.context.evaluated_depsgraph_get();ground=[]
    for o in scene.objects:
        if o.type=='MESH' and any(m and m.get('family')=='ground' for m in o.data.materials):
            q=np.array([list(o.matrix_world@Vector(c)) for c in o.bound_box]);ground.append((o,q.min(0),q.max(0)))
    cache={};records=[]
    def surface(x,y,z):
        hits=[]
        for obj,lo,hi in ground:
            if not (lo[0]-.01<=x<=hi[0]+.01 and lo[1]-.01<=y<=hi[1]+.01):continue
            if obj.name not in cache:cache[obj.name]=(BVHTree.FromObject(obj,deps),obj.matrix_world.inverted())
            tree,inv=cache[obj.name];start=inv@Vector((x,y,z+2));direction=inv.to_3x3()@Vector((0,0,-1));p,normal,idx,dist=tree.ray_cast(start,direction,5.)
            if p is not None:hits.append((obj.matrix_world@p).z)
        return max(hits) if hits else None
    for row in audit['v1344_trees']['changed']:
        o=bpy.data.objects[row['object']];root=row['root'];root_local=np.array([root[0]-origin[0],origin[2]-root[2],root[1]-origin[1]]);matrix=np.array(o.matrix_world);p=np.empty((len(o.data.vertices),3),'f4');o.data.vertices.foreach_get('co',p.ravel());ids=np.empty(len(o.data.loops),'i4');o.data.loops.foreach_get('vertex_index',ids);signature=hashlib.sha256(p.tobytes()+ids.tobytes()).hexdigest();q=np.c_[p,np.ones(len(p))]@matrix.T;low=q[q[:,2]<root_local[2]+.22]
        cells={}
        for pt in low:
            key=tuple(np.floor(pt[:2]/.14).astype(int))
            if key not in cells or pt[2]<cells[key][2]:cells[key]=pt
        samples=list(cells.values());samples=[samples[i] for i in np.linspace(0,len(samples)-1,min(32,len(samples)),dtype=int)] if samples else [];gaps=[]
        for pt in samples:
            h=surface(*pt[:3])
            if h is not None:gaps.append(float(pt[2]-h))
        assert gaps,'No source-ground root samples';contact={'samples':len(gaps),'min_gap_m':min(gaps),'median_gap_m':float(np.median(gaps)),'p90_gap_m':float(np.quantile(gaps,.9)),'max_gap_m':max(gaps),'interpretation':'Lowest vertices per sampled footprint cell vs actual ground; protruding roots need not all touch.'};contact['has_near_ground_sample']=any(abs(g)<.06 for g in gaps)
        assert contact['has_near_ground_sample'],('Root needs geometry review, do not hide a floating tree',row['asset'],contact)
        o.data=o.data.copy();materials=[]
        for slot in o.material_slots:
            if not slot.material:continue
            old=slot.material;slot.material=old.copy();materials.append(modify_material(slot.material,row['asset'],root_local[2],'leaves' in old.name.lower()))
        check=np.empty_like(p);o.data.vertices.foreach_get('co',check.ravel());check_ids=np.empty_like(ids);o.data.loops.foreach_get('vertex_index',check_ids);assert signature==hashlib.sha256(check.tobytes()+check_ids.tobytes()).hexdigest();assert np.array_equal(matrix,np.array(o.matrix_world))
        record={'asset':row['asset'],'object':o.name,'root':root,'matrix_world':matrix.tolist(),'geometry_sha256_before_after':signature,'geometry_and_matrix_unchanged':True,'contact':contact,'leaf_parameters':PARAMS[row['asset']],'material_edits':materials,'root_treatment':'35% maximum earth tint within 0.45m of root; AO distance0.30m, at most22% AO attenuation in root band; no shadow cards'};records.append(record);print('V1345_CONTACT',row['asset'],json.dumps(contact),flush=True)
    audit['v1345_integration']={'trees':records,'global_light_or_exposure_changed':False,'terrain_or_water_changed':False,'shadow_cards_added':0,'source_geometry':'V13.44 cleaned author assets unchanged'}
    return audit
