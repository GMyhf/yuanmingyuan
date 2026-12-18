"""Restore exported source color/roughness and roof aux edge selection on shot11.
This is a Cycles interpretation of source uniforms, not a full GLSL shader port.
"""
from pathlib import Path
import bpy,numpy as np,json,hashlib,os
configs={};counts={}
def register(name,meta):
    if not meta or not name.startswith(('tile-','lacquer-','brick-','marble-')):return None
    token='source-'+hashlib.sha256(json.dumps([name,meta['uniforms']],sort_keys=True).encode()).hexdigest()[:14]
    if meta.get('normals'):token+='-normal'
    configs[token]={'name':name,'uniforms':meta['uniforms']};return token

def fields(token,meta,points,row,unpack):
    cfg=configs[token];name=cfg['name'];u=cfg['uniforms'];n=len(points)
    aux=unpack(meta['aux']['spec'],meta['aux']['width']) if 'aux' in meta else np.zeros((n,4),'f4')
    uv=unpack(meta['uv']['spec'],meta['uv']['width']) if 'uv' in meta else np.zeros((n,2),'f4')
    edge=(aux[:,2]>=.5).astype('f4') if name.startswith('tile-') else np.zeros(n,'f4')
    if name.startswith('tile-'):
        field=np.array(u['uField']);border=np.array(u['uEdge']);base=field[None]*(1-edge[:,None])+border[None]*edge[:,None];r=u['uRough'];rough=r[0]*(1-edge)+r[1]*edge
    elif name.startswith('lacquer-'):
        base=np.broadcast_to(u['uLCol'],(n,3));rough=np.full(n,u['uLP'][1])
    elif name.startswith('brick-'):
        base=np.broadcast_to(u['uBC'],(n,3));rough=np.full(n,meta.get('roughness',.86))
    else:
        # Source marble COLOR: mean cream/ivory, with source tint, warmth and darkness.
        tint=np.array(u['uMTint']);warm,dark,wet,_=u['uMR'];base=np.array([.6575,.617,.55])*tint*((1-warm)+warm*np.array([1.04,.98,.90]))*(1-dark)*(1-.25*wet)
        base=np.broadcast_to(base,(n,3));rough=np.full(n,u['uMQ'][0])
    colors=np.ones((n,4),'f4');colors[:,:3]=points[:,3:]*row[16:]*base
    extra={'SourceRoughness':np.asarray(rough,dtype='f4'),'SourceUV':np.column_stack((uv,np.zeros(n))).astype('f4'),'SourceCavity':np.clip(aux[:,0],0,1).astype('f4'),'SourceRoofEdge':aux[:,2].astype('f4') if name.startswith('tile-') else edge}
    if name.startswith('tile-'):extra['SourceModulation']=(points[:,3:]*row[16:]).astype('f4')
    rec=counts.setdefault(name,{'vertices':0,'edge_vertices':0});rec['vertices']+=n;rec['edge_vertices']+=int(edge.sum())
    return colors,extra

def attributes(mesh,parts):
    for name in parts[0][3]:
        a=np.concatenate([p[3][name] for p in parts]);attr=mesh.attributes.new(name=name,type='FLOAT_VECTOR' if name in ('SourceUV','SourceModulation') else 'FLOAT',domain='POINT');attr.data.foreach_set('vector' if name in ('SourceUV','SourceModulation') else 'value',a.ravel())

def setup(scene,shot):
    if shot!=11:return
    for mat in bpy.data.materials:
        token=mat.get('family')
        if token not in configs:continue
        cfg=configs[token];name=cfg['name'];u=cfg['uniforms'];tr=mat.node_tree;bs=tr.nodes.get('Principled BSDF')
        def node(t):return tr.nodes.new('ShaderNode'+t)
        def link(a,b):tr.links.new(a,b)
        def attr(n):a=node('Attribute');a.attribute_name=n;return a
        pos=node('NewGeometry').outputs['Position'];noise=node('TexNoise');noise.inputs['Scale'].default_value=.18 if name.startswith(('tile-','brick-')) else .7;noise.inputs['Detail'].default_value=2;link(pos,noise.inputs['Vector'])
        ramp=node('ValToRGB');ramp.color_ramp.elements[0].position=.18;ramp.color_ramp.elements[1].position=.82
        amount=.12 if name.startswith('tile-') else .22
        ramp.color_ramp.elements[0].color=(1-amount,)*3+(1,);ramp.color_ramp.elements[1].color=(1+amount/2,)*3+(1,);link(noise.outputs['Fac'],ramp.inputs[0])
        base_color=attr('Tint').outputs['Color'];base_rough=attr('SourceRoughness').outputs['Fac']
        if name.startswith('tile-'):
            # Match GLSL step(0.5, interpolated aux.z), not interpolation of two colors.
            below=node('Math');below.operation='LESS_THAN';below.inputs[1].default_value=.5;link(attr('SourceRoofEdge').outputs['Fac'],below.inputs[0])
            edge=node('Math');edge.operation='SUBTRACT';edge.inputs[0].default_value=1;link(below.outputs[0],edge.inputs[1])
            tones=node('MixRGB');link(edge.outputs[0],tones.inputs[0]);tones.inputs[1].default_value=(*u['uField'],1);tones.inputs[2].default_value=(*u['uEdge'],1)
            modulation=node('MixRGB');modulation.blend_type='MULTIPLY';modulation.inputs[0].default_value=1;link(tones.outputs[0],modulation.inputs[1]);link(attr('SourceModulation').outputs['Vector'],modulation.inputs[2]);base_color=modulation.outputs[0]
            rr=node('MapRange');rr.inputs['To Min'].default_value=u['uRough'][0];rr.inputs['To Max'].default_value=u['uRough'][1];link(edge.outputs[0],rr.inputs['Value']);base_rough=rr.outputs[0]
        mix=node('MixRGB');mix.blend_type='MULTIPLY';mix.inputs[0].default_value=1;link(base_color,mix.inputs[1]);link(ramp.outputs[0],mix.inputs[2]);out=mix.outputs[0]
        # Broad, stationary variations only; avoid adding sub-pixel tile/joint stripes.
        if name.startswith('tile-'):
            uvnoise=node('TexNoise');uvnoise.inputs['Scale'].default_value=.12;uvnoise.inputs['Detail'].default_value=1;link(attr('SourceUV').outputs['Vector'],uvnoise.inputs['Vector'])
            ur=node('MapRange');ur.inputs['To Min'].default_value=.94;ur.inputs['To Max'].default_value=1.04;link(uvnoise.outputs['Fac'],ur.inputs['Value'])
            um=node('MixRGB');um.blend_type='MULTIPLY';um.inputs[0].default_value=1;link(out,um.inputs[1]);link(ur.outputs[0],um.inputs[2]);out=um.outputs[0]
        cav=node('Math');cav.operation='MULTIPLY';cav.inputs[1].default_value=.13;link(attr('SourceCavity').outputs['Fac'],cav.inputs[0])
        cm=node('MixRGB');cm.blend_type='MULTIPLY';link(cav.outputs[0],cm.inputs[0]);link(out,cm.inputs[1]);cm.inputs[2].default_value=(.55,.55,.55,1);link(cm.outputs[0],bs.inputs['Base Color'])
        rough=node('Math');rough.operation='MAXIMUM';rough.inputs[1].default_value=.38;link(base_rough,rough.inputs[0]);link(rough.outputs[0],bs.inputs['Roughness'])
        bs.inputs['Specular IOR Level'].default_value=.28
        for l in list(bs.inputs['Normal'].links):tr.links.remove(l)
        bump=node('Bump');bump.inputs['Strength'].default_value=.16;bump.inputs['Distance'].default_value=.0015 if name.startswith('lacquer-') else .008;link(noise.outputs['Fac'],bump.inputs['Height']);link(bump.outputs[0],bs.inputs['Normal'])
    p=Path(os.environ['YMY_V83']);prior=p/f'scene-audit-{os.getpid()}.json'
    if prior.exists():
        data=json.loads(prior.read_text());data['roof_boundary']='Source aux.z edge selection restored by V13.35; see material-audit.';prior.write_text(json.dumps(data,indent=2))
    (p/f'material-audit-{os.getpid()}.json').write_text(json.dumps({'families':counts,'shader_interpretation':'Source base colors, roof edge mask and roughness; bounded broad variation in Cycles. Not full GLSL reproduction.','roughness_floor':.38,'roof_edge_rule':'threshold on interpolated raw aux.z, matching source step(0.5, aux.z)'},indent=2));print('V1335_MATERIALS',json.dumps(counts),flush=True)
