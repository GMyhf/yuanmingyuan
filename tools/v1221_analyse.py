"""Mesh-component and geometric breakup comparison, including V12.18 control."""
from pathlib import Path
import json,sys
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.ndimage import binary_dilation
from PIL import Image,ImageDraw
root=Path('out/v1221')
cases={'control':root/'control','combo':root/'combo','old_a':Path('out/v1219/a')}
requested=sys.argv[1:] or list(cases)
reports={}
for case in requested:
    folder=cases[case]
    assert (folder/'baked.done').exists(),folder
    meta=json.loads((folder/'simulation.json').read_text())
    dx=.9/meta['resolution'];tip=(np.array(meta['tip'])@np.array(meta['sim_basis']).T)[0]
    rows=[]
    for frame in range(25,73):
        with np.load(folder/'geo'/f'{frame:04}.npz') as g:
            v=g['v'].astype(float);tri=g['tri']
            assert len(v)>100 and np.isfinite(v).all() and tri.max()<len(v)
            assert ((v>=np.array([-.05,-.12,-.39]))&(v<=np.array([.87,.12,.25]))).all()
            edges=np.vstack((tri[:,:2],tri[:,1:],tri[:,[2,0]]))
            graph=coo_matrix((np.ones(len(edges),'u1'),(edges[:,0],edges[:,1])),shape=(len(v),len(v))).tocsr()
            n,labels=connected_components(graph,directed=False)
            counts=np.bincount(labels,minlength=n)
            signed=np.bincount(labels[tri[:,0]],weights=np.einsum('ij,ij->i',v[tri[:,0]],np.cross(v[tri[:,1]],v[tri[:,2]]))/6,minlength=n)
            volumes=abs(signed)
            inlet=(v[:,0]>.015)&(v[:,0]<.075)&(abs(v[:,1])<.035)&(v[:,2]>-.025)&(v[:,2]<.045)
            source_labels=np.unique(labels[inlet]);assert len(source_labels)
            main=int(source_labels[np.argmax(volumes[source_labels])])
            minpos=np.full((n,3),np.inf);maxpos=np.full((n,3),-np.inf)
            for axis in range(3):
                np.minimum.at(minpos[:,axis],labels,v[:,axis]);np.maximum.at(maxpos[:,axis],labels,v[:,axis])
            diam=(6*volumes/np.pi)**(1/3)
            size=maxpos-minpos;aspect=size.max(1)/np.maximum(size.min(1),dx*.25)
            detached=(~np.isin(np.arange(n),source_labels))&(minpos[:,0]>tip+.015)&(counts>=12)&(signed*signed[main]>0)
            resolved=detached&(diam>=2*dx)
            roundish=resolved&(aspect<=3)
            outlet=int(np.sum(v[:,0]>tip+.025))
            assert outlet>30,(case,frame,'no liquid past lips')
            core=v[labels==main]
            widths=[]
            for x in np.linspace(.26,.60,12):
                band=core[abs(core[:,0]-x)<2*dx]
                if len(band)>8:widths.append(float(np.sqrt(np.ptp(band[:,1])*np.ptp(band[:,2]))))
            core_width=float(np.median(widths)) if widths else 0.
            neck_ratio=float(min(widths)/core_width) if widths and core_width else 0.
            core_min=core.min(0);core_max=core.max(0)
            boundary_contact=bool(np.any(core_min<np.array([-.04,-.11,-.38])+2*dx) or np.any(core_max>np.array([.86,.11,.24])-2*dx))
            mouth_connected=bool(core_max[0]>tip+.015)
            row={'main_touches_open_boundary':boundary_contact,'main_connected_past_lip':mouth_connected,'core_width_m':core_width,'neck_ratio':neck_ratio,'cache_frame':frame,'components':n,'outlet_vertices':outlet,'volume_m3':float(volumes.sum()),'source_reach_m':float(max(0,maxpos[main,0]-tip)),
                 'source_spans_domain':bool(maxpos[main,0]>.84),'resolved_drops':int(resolved.sum()),'short_round_drops':int(roundish.sum()),
                 'common_8mm_drops':int((detached&(diam>=.0081)).sum()),'detached_volume_fraction':float(volumes[resolved].sum()/max(volumes.sum(),1e-15)),
                 'secondary_spray':len(g['SPRAY']) if 'SPRAY' in g else 0,'secondary_bubble':len(g['BUBBLE']) if 'BUBBLE' in g else 0}
            rows.append(row)
    summary={key:{'median':float(np.median([r[key] for r in rows])),'min':float(min(r[key] for r in rows)),'max':float(max(r[key] for r in rows))} for key in ('core_width_m','neck_ratio','source_reach_m','resolved_drops','short_round_drops','common_8mm_drops','detached_volume_fraction','volume_m3','secondary_spray','secondary_bubble')}
    summary['unbroken_domain_frames']=sum(r['source_spans_domain'] for r in rows)
    runs=[];run=[]
    for row in rows:
        if not row['source_spans_domain'] and row['resolved_drops']>0 and row['main_connected_past_lip'] and not row['main_touches_open_boundary']:run.append(row['cache_frame'])
        else:
            if run:runs.append(run)
            run=[]
    if run:runs.append(run)
    summary['mouth_connected_frames']=sum(r['main_connected_past_lip'] for r in rows)
    summary['main_boundary_contact_frames']=sum(r['main_touches_open_boundary'] for r in rows)
    summary['breakup_candidate_runs']=runs
    summary['longest_breakup_candidate_run']=max(map(len,runs),default=0)
    report={'case':case,'voxel_size_m':dx,'summary':summary,'frames':rows,'parameters':meta.get('trial',{'label':'V12.18 control','diameter':.023,'resolution':224})}
    (root/f'analysis-{case}.json').write_text(json.dumps(report,indent=2)+'\n')
    reports[case]=report
    print(case,json.dumps(summary),flush=True)
# Render labelled engineering projections only, without lighting/material differences.
for frame in (32,48,64):
    sheet=Image.new('RGB',(2400,1000),(22,26,30));draw=ImageDraw.Draw(sheet)
    for index,(case,folder) in enumerate(cases.items()):
        if not (folder/f'geo/{frame:04}.npz').exists():continue
        meta=json.loads((folder/'simulation.json').read_text());basis=np.array(meta['sim_basis'])
        collision=folder/'collision.npz'
        with np.load(collision) as g:cast=g['v0']@basis.T
        with np.load(folder/f'geo/{frame:04}.npz') as g:v=g['v']
        xoff=(index%2)*1200;yoff=(index//2)*500
        def project(p):
            x=((p[:,0]+.02)/.90*1160+20).astype(int)
            y=((.19-p[:,2])/.34*430+50).astype(int)
            keep=(x>=0)&(x<1200)&(y>=40)&(y<490)
            mask=np.zeros((500,1200),bool);mask[y[keep],x[keep]]=True
            return binary_dilation(mask,iterations=1)
        panel=np.full((500,1200,3),(22,26,30),'u1')
        panel[project(cast[abs(cast[:,1])<.027])]=(108,103,91)
        panel[project(v)]=(112,199,239)
        sheet.paste(Image.fromarray(panel),(xoff,yoff))
        draw.text((xoff+20,yoff+15),f'{case.upper()} | cache {frame} | X/Z mesh projection (not a shaded render)',fill='white')
    sheet.save(root/f'geometry-{frame}.jpg',quality=95)
