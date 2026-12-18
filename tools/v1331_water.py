"""Shared snake arc: fixed endpoints, a small positive launch angle."""
import numpy as np

def snake_coefficient(start,end):
    delta=np.asarray(end)-np.asarray(start)
    horizontal=float(np.linalg.norm(delta[:2]))
    return float(-delta[2]+.20*horizontal)

def metrics(start,end):
    c=snake_coefficient(start,end);d=np.asarray(end)-np.asarray(start)
    t=float(np.clip((d[2]+c)/(2*c),0,1));rise=float(d[2]*t+c*t*(1-t))
    return {'start':list(map(float,start)),'end':list(map(float,end)),'coefficient':c,'launch_slope':float((d[2]+c)/np.linalg.norm(d[:2])),'max_rise_m':rise,'apex_u':t,'endpoints_unchanged':True}
