"""第 9 镜的相机轨迹与布光。"""
import bpy
import numpy as np
import math
from mathutils import Vector
from finish9 import T,img

# 太阳高度和方位一致地驱动全景与特写。阴影来自场景内的树和石作。
SETUPS={
    # 环境强度，天空旋角，主光，曝光，云量，云向和水汽。
    'court':(.556,3.694,(-.872,-.354,.367),7.83,(1.,.712,.434),-.447,1.36,.862,1.62,.001775),
}


def sun(s,name,direction,power,rgb,soft):
    data=bpy.data.lights.new(name,'SUN')
    data.energy=power;data.angle=soft;data.color=rgb
    o=bpy.data.objects.new(name,data)
    s.collection.objects.link(o)
    o.location=Vector((0,45,-6))+Vector(direction)*35.
    o.rotation_euler=(-Vector(direction)).to_track_quat('-Z','Y').to_euler()
    return o


def area(s,name,pos,target,size,power,color):
    data=bpy.data.lights.new(name,'AREA')
    data.shape='DISK';data.size=size;data.energy=power;data.color=color
    ob=bpy.data.objects.new(name,data)
    s.collection.objects.link(ob)
    ob.location=pos
    ob.rotation_euler=(Vector(target)-Vector(pos)).to_track_quat('-Z','Y').to_euler()
    return ob


def air(s,density):
    from geometry9 import stoneblock
    t=T('空气 · 水汽')
    t.t.nodes.remove(t.bs)
    vol=t.node('VolumeScatter',{'Density':density,'Color':(.80,.862,.916,1.),'Anisotropy':.22})
    t.plug(t.out.inputs['Volume'],vol.outputs[0])
    ob=stoneblock('空气 · 远林透视',(0,60,9),(134,96,53),t.mat,0)
    ob.display_type='WIRE'


def setup(s,key):
    illum,angle,direction,power,color,ev,camera_sky,cloud,cloud_angle,density=SETUPS[key]
    w=bpy.data.worlds.new('琉璃 · 天光')
    w.use_nodes=True
    s.world=w
    tree=w.node_tree
    node=lambda kind:tree.nodes.new('ShaderNode'+kind)
    link=tree.links.new
    tc=node('TexCoord');tc.location=(-1200,35)
    mapping=node('Mapping');mapping.location=(-980,35)
    mapping.inputs['Rotation'].default_value=(0.,0.,angle)
    link(tc.outputs['Generated'],mapping.inputs[0])
    env=node('TexEnvironment');env.location=(-715,35)
    env.image=img('qwantani_sunrise_puresky.hdr')
    link(mapping.outputs[0],env.inputs[0])
    b=tree.nodes.get('Background')
    light=node('LightPath');light.location=(-620,-220)
    sky_rot=node('Mapping');sky_rot.location=(-980,517)
    sky_rot.inputs['Rotation'].default_value=(0.,0.,cloud_angle)
    link(tc.outputs['Generated'],sky_rot.inputs[0])
    high=node('TexEnvironment');high.location=(-715,537)
    high.image=img('kloofendal_38d_partly_cloudy_puresky.hdr')
    link(sky_rot.outputs[0],high.inputs[0])
    factor=node('Math');factor.location=(-478,-313)
    factor.operation='MULTIPLY'
    link(light.outputs['Is Camera Ray'],factor.inputs[0])
    factor.inputs[1].default_value=cloud
    context=node('MixRGB');context.location=(-291,159)
    link(factor.outputs[0],context.inputs[0])
    link(env.outputs[0],context.inputs[1])
    link(high.outputs[0],context.inputs[2])
    adapt=node('MixRGB');adapt.location=(-160,-240)
    link(light.outputs['Is Camera Ray'],adapt.inputs[0])
    adapt.inputs[1].default_value=(illum*.79,illum*.934,illum*1.115,1.)
    adapt.inputs[2].default_value=(camera_sky*.932,camera_sky,camera_sky*1.144,1.)
    mul=node('MixRGB');mul.location=(-9,60)
    mul.blend_type='MULTIPLY';mul.inputs[0].default_value=1
    link(adapt.outputs[0],mul.inputs[2]);link(context.outputs[0],mul.inputs[1]);link(mul.outputs[0],b.inputs[0])
    b.inputs[1].default_value=1.0
    b.location=(220,0)
    for n in tree.nodes:
        if n.type=='OUTPUT_WORLD':n.location=(505,0)
    sun(s,'朝日',direction,power,color,.023)
    area(s,'西侧反光',(13,34,5),(0,42,-6),9,610,(.831,.907,1.))
    area(s,'地面反光',(-7,30,-4),(0,55,-1),8,260,(1.,.806,.663))
    area(s,'倒影 · 轮廓',(-6,47,-.5),(0,41,-5),6,3400,(1.,.78,.55))
    area(s,'前景 · 天光',(3,32,2),(0,40,-6),9,955,(.79,.89,1.))
    if density:air(s,density)
    s.view_settings.view_transform='AgX'
    s.view_settings.look='AgX - Medium High Contrast'
    s.view_settings.exposure=ev
    s.view_settings.gamma=1


def camera(s,frame):
    data=bpy.data.cameras.new('大水法 · 正面')
    ob=bpy.data.objects.new('09 · 宫苑',data)
    s.collection.objects.link(ob)
    s.camera=ob
    data.sensor_width=36.
    data.angle=math.radians(55.)
    data.dof.use_dof=True
    data.dof.aperture_fstop=2.24
    data.dof.aperture_blades=9
    for f in range(107,337):
        ob.location=(0,13.7+(f-240)*.034,-5.75)
        ob.rotation_euler=(Vector((0,51,-2.87))-ob.location).to_track_quat('-Z','Y').to_euler()
        data.dof.focus_distance=(Vector((0,42.2,-5.42))-ob.location).length
        ob.keyframe_insert(data_path='location',frame=f)
        ob.keyframe_insert(data_path='rotation_euler',frame=f)
        data.keyframe_insert(data_path='dof.focus_distance',frame=f)
    s['cam_wide']=ob.name
    portrait(s)
    s.frame_set(frame)


def portrait(s):
    data=bpy.data.cameras.new('大水法 · 逆光长焦')
    ob=bpy.data.objects.new('09 · 铜鹿',data)
    s.collection.objects.link(ob)
    s['cam_detail']=ob.name
    data.sensor_width=54.
    data.lens=233.
    data.dof.use_dof=True
    data.dof.aperture_fstop=2.06
    data.dof.aperture_blades=11
    eye=Vector((.23,40.04,-3.948))
    for f in range(191,289):
        u=(f-192)/95.
        r=34.733-2.124*u
        theta=math.radians(49.62+6.52*u)
        ob.location=(r*math.sin(theta),40.39-r*math.cos(theta),-7.233-.162*u)
        focus=Vector((-.753+.091*u,40.354,-4.357+.173*u))
        ob.rotation_euler=(focus-ob.location).to_track_quat('-Z','Y').to_euler()
        data.dof.focus_distance=(eye-ob.location).length
        ob.keyframe_insert(data_path='location',frame=f)
        ob.keyframe_insert(data_path='rotation_euler',frame=f)
        data.keyframe_insert(data_path='dof.focus_distance',frame=f)
