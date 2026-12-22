"""空间一致的石材、旧铜和水面着色。坐标与模型使用相同的米制单位。"""
from pathlib import Path
import bpy

MATS = Path(__file__).resolve().parents[2]/'out/film9/input/materials'


def img(path, raw=False):
    p = (MATS/path).resolve()
    if not p.is_file():
        raise FileNotFoundError(p)
    im=bpy.data.images.load(str(p),check_existing=True)
    if raw:
        im.colorspace_settings.name='Non-Color'
    return im


class T:
    def __init__(self, name):
        self.mat=bpy.data.materials.get(name) or bpy.data.materials.new(name)
        self.mat.use_nodes=True
        self.t=self.mat.node_tree
        self.t.nodes.clear()
        self.n=0
        self.out=self.node('OutputMaterial')
        self.bs=self.node('BsdfPrincipled')
        self.plug(self.out.inputs['Surface'],self.bs.outputs[0])
        self.geo=self.node('NewGeometry')
        self.pos=self.geo.outputs['Position']
        self.z=self.node('SeparateXYZ',[self.pos]).outputs['Z']
        self.rand=self.node('ObjectInfo').outputs['Random']

    def node(self,kind,values=(),**options):
        n=self.t.nodes.new('ShaderNode'+kind)
        n.location=(1100-235*(self.n//6),640-520*(self.n%6))
        self.n+=1
        for k,v in options.items():
            setattr(n,k,v)
        items=values.items() if isinstance(values,dict) else enumerate(values)
        for name,x in items:
            if x is not None:self.plug(n.inputs[name],x)
        return n

    def plug(self,socket,x):
        if isinstance(x,bpy.types.NodeSocket):
            self.t.links.new(x,socket)
        else:
            if socket.type=='RGBA' and isinstance(x,(list,tuple)) and len(x)==3:
                x=(*x,1.)
            socket.default_value=x

    def apply(self,color,rough=.6,normal=None,**options):
        for name,val in [('Base Color',color),('Roughness',rough),('Normal',normal),*options.items()]:
            if val is not None:self.plug(self.bs.inputs[name.replace('_',' ')],val)
        return self.mat

    def vec(self,op,x,y):return self.node('VectorMath',[x,y],operation=op).outputs[0]
    def scale(self,x,s):
        return self.vec('MULTIPLY',x,(s,s,s) if isinstance(s,(int,float)) else s)
    def math(self,op,x,y):return self.node('Math',[x,y],operation=op).outputs[0]
    def mul(self,x,y):return self.math('MULTIPLY',x,y)
    def add(self,x,y):return self.math('ADD',x,y)
    def diff(self,x,y):return self.math('SUBTRACT',x,y)
    def blend(self,f,a,b,op='MIX'):
        return self.node('MixRGB',[f,a,b],blend_type=op).outputs[0]
    def map(self,x,a,b,c=0.,d=1.):
        return self.node('MapRange',[x,a,b,c,d],clamp=True).outputs[0]
    def noise(self,s,detail=3.5,rough=.59,xyz=None,dist=0.):
        v=self.pos if xyz is None else xyz
        return self.node('TexNoise',{'Vector':v,'Scale':s,'Detail':detail,'Roughness':rough,'Distortion':dist}).outputs[0]
    def tex(self,filename,v=None,raw=False,uv=False):
        node=self.node('TexImage')
        node.image=img(filename,raw)
        if not uv:
            node.projection='BOX'
            node.projection_blend=.18
        if v is not None:self.plug(node.inputs[0],v)
        return node.outputs[0]
    def bump(self,height,dist=.01,strength=.36,normal=None):
        return self.node('Bump',{'Height':height,'Strength':strength,'Distance':dist,'Normal':normal}).outputs[0]
    def ramp(self,x,stops):
        n=self.node('ValToRGB',[x])
        r=n.color_ramp
        r.interpolation='EASE'
        for j,(u,col) in enumerate(stops):
            a=r.elements[j] if j<2 else r.elements.new(u)
            a.position=u
            a.color=(*col,1.)
        return n.outputs[0]
    def mono(self,x):return self.node('RGBToBW',[x]).outputs[0]


def stone(name,level):
    t=T(name)
    xyz=t.scale(t.pos,.53)
    rough=t.tex('rock_pitted_mossy_Rough.jpg',xyz,True)
    detail=t.tex('rock_pitted_mossy_Displacement.jpg',xyz,True)
    mineral=t.mono(t.tex('marble_rock_01_Diffuse.jpg',t.scale(t.pos,.304)))
    var=t.noise(.47,5)
    cuts=t.noise(10,5,xyz=t.scale(t.pos,(1,1,.145)),dist=.36)
    half=t.map(t.rand,0,1,.84,1.065)
    value=t.mul(t.mul(t.map(mineral,.026,.71,.70,1.04),t.map(var,.24,.8,.80,1.13)),half)
    value=t.mul(value,t.map(rough,.13,.9,1.035,.88))
    inclusions=t.mono(t.tex('old_sandstone_02_Diffuse.jpg',t.scale(t.pos,.433)))
    value=t.mul(value,t.map(inclusions,.045,.54,.837,1.176))
    cold=(.49*level,.415*level,.333*level)
    warm=(.55*level,.489*level,.399*level)
    col=t.blend(t.map(var,.29,.72),cold,warm)
    col=t.blend(1,col,value,'MULTIPLY')
    # 水线、积尘和矿物竖向流痕形状由同一空间采样决定。
    band=t.add(t.z,t.mul(.67,t.diff(cuts,.50)))
    wet=t.map(band,-7.27,-8.21)
    lower=t.mul(t.map(t.z,-4.7,-7.87),t.map(cuts,.55,.84))
    stains=t.mul(t.map(cuts,.49,.76),t.map(var,.7,.23))
    dirt=t.add(t.add(t.mul(.61,wet),t.mul(.40,lower)),t.mul(.46,stains))
    col=t.blend(dirt,col,(.066,.062,.046))
    wear=t.node('Attribute',attribute_name='Raking').outputs['Fac']
    filth=t.map(wear,-.19,.70,1.055,.577)
    col=t.blend(1.,col,filth,'MULTIPLY')
    normal=t.bump(detail,.016,.51)
    normal=t.bump(t.tex('old_sandstone_02_Displacement.jpg',t.scale(t.pos,.433),True),.012,.37,normal)
    normal=t.bump(t.noise(135,2.0),.0024,.38,normal)
    r=t.diff(t.map(rough,.19,.85,.48,.77),t.mul(.27,wet))
    return t.apply(col,r,normal)


def ground(name='Court slate'):
    t=T(name)
    coord=t.vec('ADD',t.pos,t.scale(t.rand,(32.15,11.11,0)))
    v=t.scale(coord,.69)
    grain=t.mono(t.tex('rock_pitted_mossy_Diffuse.jpg',v))
    h=t.tex('rock_pitted_mossy_Displacement.jpg',v,True)
    wear=t.tex('rock_pitted_mossy_Rough.jpg',v,True)
    patch=t.noise(.88,5.5,dist=.32)
    runs=t.noise(4.9,4,xyz=t.scale(t.pos,(1.0,.7,1)))
    low=t.add(t.mul(.7,patch),t.mul(.3,runs))
    damp=t.map(low,.345,.538,.12,.94)
    gloss=t.map(low,.497,.57)
    var=t.mul(t.map(t.rand,0.,1.,.69,1.13),t.map(grain,.05,.68,.43,1.18))
    col=t.blend(t.rand,(.254,.239,.211),(.335,.297,.249))
    col=t.blend(1.,col,var,'MULTIPLY')
    col=t.blend(damp,col,t.blend(1.,col,(.255,.27,.296),'MULTIPLY'))
    normal=t.bump(h,.021,t.map(gloss,0,1,.54,.124))
    normal=t.bump(t.noise(155,2),.0019,.43,normal)
    r=t.add(t.map(damp,0,1,.71,.25),t.map(wear,.1,.9,-.08,.112))
    return t.apply(col,r,normal,Coat_Weight=t.mul(.79,gloss),Coat_Roughness=.122,Coat_IOR=1.333)


def bronze(name):
    t=T(name)
    slow=t.noise(.85,5.5,dist=.41)
    streaks=t.noise(7.3,5,.62,t.scale(t.pos,(1,1,.36)),.29)
    pits=t.noise(57,3.5,.64)
    tiny=t.noise(235,2)
    field=t.add(t.add(t.mul(.376,slow),t.mul(.337,streaks)),t.mul(.287,pits))
    field=t.add(field,t.map(t.noise(16.8,3.73,dist=.647),.23,.78,-.061,.113))
    ox=t.map(field,.534,.632)
    wax=t.map(streaks,.20,.77)
    metal=t.ramp(field,[(.19,(.462,.26,.097)),(.39,(.314,.171,.061)),(.49,(.152,.089,.044)),(.557,(.089,.059,.034)),(.61,(.039,.069,.049)),(.687,(.068,.131,.104)),(.779,(.139,.235,.193))])
    metal=t.blend(.18,metal,wax,'MULTIPLY')
    rough=t.add(t.map(ox,0,1,.283,.533),t.map(pits,.25,.73,-.061,.065))
    normal=t.bump(pits,.0057,.584)
    normal=t.bump(tiny,.0013,.395,normal)
    return t.apply(metal,rough,normal,Metallic=t.map(ox,0,1,.945,.41),Coat_Weight=.233,Coat_Roughness=.19,Coat_IOR=1.46)


def darkstone():
    t=T('Relief wet rock')
    v=t.scale(t.pos,.49)
    val=t.mono(t.tex('rock_pitted_mossy_Diffuse.jpg',v))
    bump=t.bump(t.tex('rock_pitted_mossy_Displacement.jpg',v,True),.042,.63)
    wet=t.map(t.add(t.z,t.mul(t.noise(6),.32)),-7.29,-8.1)
    c=t.blend(t.map(val,.12,.7),(.017,.018,.016),(.114,.097,.073))
    c=t.blend(1,c,t.map(wet,0,1,1,.45),'MULTIPLY')
    return t.apply(c,t.map(wet,0,1,.651,.246),bump,Coat_Weight=t.mul(wet,.38),Coat_Roughness=.137)


def basic(name,c,r=.62,metal=.0):
    t=T(name)
    return t.apply(c,r,Metallic=metal)


def existing():
    values={'Relief ivory':1.,'Relief pale':1.11,'Relief shadow':.49,'Relief edge':.92,'Relief carving':1.038}
    for n,w in values.items():stone(n,w)
    bronze('Bronze patinated')
    basic('Chased recess',(.029,.022,.01),.365,.70)
    basic('Roof',(.085,.075,.061),.65)
    darkstone()
    ground()
