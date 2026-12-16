"""Continuous, birth-addressed hound rivulets and round ligaments.

No threshold cuts, planar caps, frame-wise RNG or integer path sampling.
The central FLIP solution and V12.16 cast sculpture are retained.
"""
import json,os
from pathlib import Path
import bpy
import numpy as np
from v105_fluid import mesh
from v106_water import smooth
from v1216_hounds import sphere_template,water_material


def normal_frame(p):
    tangent=np.gradient(p,axis=0)
    tangent/=np.maximum(np.linalg.norm(tangent,axis=1)[:,None],1e-10)
    a=np.cross(tangent,[0,0,1])
    a/=np.maximum(np.linalg.norm(a,axis=1)[:,None],1e-10)
    return tangent,a,np.cross(tangent,a)


class Stream:
    def __init__(self,index,origin,basis,tip,free):
        self.index=index
        t=np.linspace(0,1,97)[:,None]
        inside=(1-t)**2*(origin+np.array([0,-.022,.052])@basis)+2*t*(1-t)*(origin+np.array([0,-.029,.13])@basis)+t*t*tip
        p=np.vstack((inside[:-1],free))
        d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]
        self.lip=d[96];self.length=d[-1]
        self.arc=np.linspace(0,d[-1],max(400,int(d[-1]/.004)))
        self.base=np.stack([np.interp(self.arc,d,col) for col in p.T],1)
        self.tangent,self.a,self.b=normal_frame(self.base)
        rng=np.random.default_rng(121700+index)
        # Fixed birth records, including pre-roll; same geometry on every host.
        self.records={}
        for name,n,interval in [('ligament',1300,(.012,.025)),('drop',5000,(.002,.006)),('bubble',6000,(.0016,.0038))]:
            self.records[name]={
                'birth':np.cumsum(rng.uniform(*interval,n))-9,
                'speed':rng.uniform(2.4,2.9,n),
                'angle':rng.uniform(0,2*np.pi,n),
                'lane':rng.integers(0,3,n),
                'radius':rng.uniform(.0019,.0042,n) if name=='ligament' else rng.uniform(.0008,.0028,n) if name=='drop' else rng.uniform(.0004,.0010,n),
                'half':rng.uniform(.005,.018,n),
                'elongation':rng.uniform(1.05,1.9,n),
                'filament':rng.random(n)<.16,
                'spread':rng.uniform(.006,.036,n),
            }

    def interpolate(self,values,s):
        shape=np.shape(s)
        return np.stack([np.interp(np.ravel(s),self.arc,col) for col in values.T],-1).reshape(*shape,3)

    def center(self,s,sec,lane):
        p=self.interpolate(self.base,s)
        a=self.interpolate(self.a,s);b=self.interpolate(self.b,s)
        phase=self.index*2.39996+lane*2.0944
        advected=s-2.65*sec
        w=smooth(np.maximum(s-self.lip,0)/.25)
        spread=.0045+.004*w
        p+=a*(spread*np.cos(phase)+.0032*np.sin(41*advected+phase)+.0013*np.sin(87*advected-.7*phase))[...,None]
        p+=b*(spread*np.sin(phase)+.0024*np.sin(57*advected-1.4*phase))[...,None]
        return p,a,b

    def core_end(self,sec,lane):
        return self.lip+.075+.019*np.sin(4.1*sec+self.index+lane*2.1)

    def core_radius(self,s,sec,lane):
        end=self.core_end(sec,lane)
        cap=np.sqrt(smooth(s/.018)*smooth((end-s)/.036))
        ripple=1+.28*np.sin(53*(s-2.65*sec)+lane+self.index)+.17*np.sin(97*(s-2.65*sec)-self.index)
        return .0050*cap*ripple

    def particles(self,name,sec):
        r=self.records[name]
        age=sec-r['birth']
        s=r['speed']*age+(0 if name=='bubble' else self.lip)
        end=self.core_end(sec,r['lane']) if name=='bubble' else self.length
        fade=smooth(s/.025)*smooth((end-s)/.035) if name=='bubble' else smooth((s-self.lip)/.055)*smooth((end-s)/.09)
        ids=np.flatnonzero((age>=0)&(s>0)&(s<end)&(fade>1e-5))
        s=s[ids];lane=r['lane'][ids]
        p,a,b=self.center(s,sec,lane)
        angle=r['angle'][ids]
        if name=='bubble':
            radius=r['radius'][ids]*np.sqrt(fade[ids])
            offset=self.core_radius(s,sec,lane)*.32
            radius=np.minimum(radius,self.core_radius(s,sec,lane)*.18)
        else:
            radius=r['radius'][ids]*np.sqrt(fade[ids])
            offset=r['spread'][ids]*smooth((s-self.lip)/.35)
        p+=offset[:,None]*(np.cos(angle)[:,None]*a+np.sin(angle)[:,None]*b)
        tangent=self.interpolate(self.tangent,s)
        half=radius if name=='bubble' else np.where(r['filament'][ids],r['half'][ids]*np.sqrt(fade[ids]),radius*r['elongation'][ids]) if name=='ligament' else radius*1.18
        return ids,s,p,a,b,tangent,radius,half


def setup(anchors,mouths,skip=None):
    from v1215_face import heads
    water,air=water_material()
    tree=water.node_tree
    tree.nodes['Principled BSDF'].inputs['Roughness'].default_value=.10
    for n in tree.nodes:
        if n.type=='BUMP':
            n.inputs['Strength'].default_value=.24
            n.inputs['Distance'].default_value=.0012
        if n.type=='BSDF_TRANSLUCENT':n.inputs['Color'].default_value=(.96,.985,1,1)
    scene=bpy.context.scene
    scene.cycles.max_bounces=12;scene.cycles.transmission_bounces=12
    streams=[Stream(i,o,b,tip,free) for i,((_,o,b),tip,free) in enumerate(zip((h for h in heads if not h[0]),mouths,anchors[::3])) if i!=skip]
    assert len(streams)==(10 if skip is None else 9)
    unit,tri=sphere_template()
    objects=[]

    def put(name,verts,faces,mat,weight):
        assert np.isfinite(verts).all()
        obj=mesh(name,verts,faces,mat);objects.append(obj)
        attr=obj.data.attributes.new('Entrained air','FLOAT','POINT')
        attr.data.foreach_set('value',np.full(len(verts),weight,'f'))

    def tube(stream,sec,lane):
        # Rounded poles and round cross sections, with no planar cap or grid cut.
        n=24;rows=193
        s=np.linspace(0,stream.core_end(sec,lane),rows)
        p,a,b=stream.center(s,sec,lane)
        radius=stream.core_radius(s,sec,lane)
        theta=np.arange(n)*2*np.pi/n
        corrugation=1+.10*np.sin(3*theta[None,:]+47*(s[1:-1,None]-2.65*sec)+lane)+.04*np.cos(7*theta[None,:]-79*(s[1:-1,None]-2.65*sec))
        rings=p[1:-1,None,:]+radius[1:-1,None,None]*corrugation[:,:,None]*(np.cos(theta)[None,:,None]*a[1:-1,None,:]+np.sin(theta)[None,:,None]*b[1:-1,None,:])
        verts=np.vstack((p[0],rings.reshape(-1,3),p[-1]))
        faces=[]
        for j in range(n):
            k=(j+1)%n
            faces.append((0,1+k,1+j))
            for row in range(rows-3):
                u=1+row*n+j;v=1+row*n+k
                faces.extend(((u,v,u+n),(v,v+n,u+n)))
            u=1+(rows-3)*n
            faces.append((len(verts)-1,u+j,u+k))
        put('V1217 fine rivulet',verts,np.array(faces),water,.14)

    def update(frame):
        for obj in objects:
            data=obj.data;bpy.data.objects.remove(obj,do_unlink=True);bpy.data.meshes.remove(data)
        objects.clear()
        sec=(frame-300)/24
        report={'frame':frame,'seconds':sec,'counts':{},'tracks':{}}
        for stream in streams:
            for lane in range(3):tube(stream,sec,lane)
            for name in ('ligament','drop','bubble'):
                ids,s,p,a,b,tangent,radius,half=stream.particles(name,sec)
                verts=p[:,None,:]+radius[:,None,None]*(unit[None,:,0,None]*a[:,None,:]+unit[None,:,1,None]*b[:,None,:])+half[:,None,None]*unit[None,:,2,None]*tangent[:,None,:]
                faces=(tri+len(unit)*np.arange(len(ids))[:,None,None]).reshape(-1,3)
                if name=='bubble':faces=faces[:,::-1]
                if len(ids):put('V1217 '+name,verts.reshape(-1,3),faces,air if name=='bubble' else water,.18 if name=='ligament' else .22)
                report['counts'][name]=report['counts'].get(name,0)+len(ids)
                for k in np.flatnonzero(ids%19==0):
                    report['tracks'][f'{stream.index}:{name}:{ids[k]}']=[float(s[k]),*p[k].tolist()]
        root=Path(os.environ.get('YMY_V83','out/v1217'))/str(scene.render.resolution_x)/'9'
        root.mkdir(parents=True,exist_ok=True)
        (root/f'{frame:04}.metrics.json').write_text(json.dumps(report,separators=(',',':'))+'\n')
        print('V1217',frame,report['counts'],'tracked',len(report['tracks']),flush=True)
    return update
