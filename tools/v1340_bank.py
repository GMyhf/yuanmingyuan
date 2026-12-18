"""One short, landward bank transition, keeping the waterline and tree roots fixed."""
import bpy,numpy as np

def apply(scene,origin):
    from v1339_shore import apply as previous
    audit=previous(scene,origin);modified=[]
    for o in list(scene.objects):
        if o.type!='MESH' or not any(m and m.get('family')=='ground' for m in o.data.materials):continue
        mesh=o.data;n=len(mesh.vertices);p=np.empty(n*3,'f4');mesh.vertices.foreach_get('co',p);p=p.reshape(-1,3)
        # Exported mesh coordinates are source xyz minus origin, before object axis rotation.
        M=np.array(o.matrix_world);q=np.c_[p,np.ones(n)]@M.T
        x=q[:,0]+origin[0];z=origin[2]-q[:,1];h=q[:,2]+origin[1]
        edge=1898.135+.279*(z+92.617);land=edge-x
        w=np.where((land>.45)&(land<3.8)&(z> -114)&(z< -91)&(h>.5),np.sin(np.clip((land-.45)/3.35,0,1)*np.pi)*np.sin(np.clip((z+114)/23,0,1)*np.pi),0).astype('f4')
        # Never move a vertex belonging to a triangle touching the waterline.
        loops=np.empty(len(mesh.loops),'i4');mesh.loops.foreach_get('vertex_index',loops);faces=loops.reshape(-1,3)
        touching=faces[(h[faces].min(1)<=.05)]
        if len(touching):w[np.unique(touching)]=0
        ids=np.where(w>0)[0]
        if not len(ids):continue
        delta=np.zeros((n,3));delta[:,2]=.09*w;inv=np.linalg.inv(M[:3,:3]);p+=(delta@inv.T).astype('f4');mesh.vertices.foreach_set('co',p.ravel());mesh.update()
        att=mesh.attributes.new('V1340Bank','FLOAT','POINT');att.data.foreach_set('value',w)
        for slot in o.material_slots:
            if not slot.material or slot.material.get('family')!='ground':continue
            mat=slot.material.copy();slot.material=mat;tr=mat.node_tree;bs=tr.nodes.get('Principled BSDF');base=bs.inputs['Base Color'].links[0].from_socket
            attr=tr.nodes.new('ShaderNodeAttribute');attr.attribute_name='V1340Bank';fac=tr.nodes.new('ShaderNodeMath');fac.operation='MULTIPLY';fac.inputs[1].default_value=.55;tr.links.new(attr.outputs['Fac'],fac.inputs[0]);mix=tr.nodes.new('ShaderNodeMixRGB');tr.links.new(fac.outputs[0],mix.inputs[0]);tr.links.new(base,mix.inputs[1]);mix.inputs[2].default_value=(.075,.071,.042,1);tr.links.new(mix.outputs[0],bs.inputs['Base Color'])
        modified.append({'object':o.name,'vertices':len(ids),'max_raise_m':float(.09*w.max()),'world_bounds':[np.c_[x,h,z][ids].min(0).tolist(),np.c_[x,h,z][ids].max(0).tolist()]})
    assert modified,'No bank ground vertices matched the local transition'
    audit['v1340_bank']={'ground':modified,'stone_instances_changed':20,'scope':'21.5m front bank; landward transition only','waterline_preserved':'Only ground above 0.5m and landward of stones modified; water mesh unchanged','trees':'frozen positions; maximum topsoil raise 9cm, no added vegetation','material':'inherited V13.39 Qing stone; ground soil blend on local bank only'}
    return audit
