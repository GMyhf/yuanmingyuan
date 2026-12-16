"""Fetch selected Poly Haven assets; resume only after checking each digest."""
from pathlib import Path
import hashlib,subprocess,json,concurrent.futures as cf
root=Path('out/v12')
groups={
'叠石模型':'stone_01 rock_07 rock_09 boulder_01 rock_moss_set_01 rock_moss_set_02 coast_land_rocks_02 coast_land_rocks_03 namaqualand_boulder_02 namaqualand_boulder_03 namaqualand_boulder_04 namaqualand_boulder_05',
'林下模型':'pine_roots dead_tree_trunk dead_tree_trunk_02 bark_debris_01 fern_02 moss_01',
'石雕与铺地':'marble_01 marble_rock_02 marble_rock_03 granite_tile granite_tile_02 granite_wall stone_floor stone_tiles stone_tiles_02 stone_pathway stone_pavers stone_block_wall',
'墙体与屋面':'clay_plaster brick_floor brick_floor_003 brick_wall_003 brick_wall_12 clay_roof_tiles clay_roof_tiles_02 mossy_brick_floor',
'木作与树皮':'wood_floor wood_floor_worn wooden_panels wood_peeling_paint_weathered chinese_cedar_bark chinese_hackberry_bark bark_willow bark_willow_02',
'水岸与地被':'clean_pebbles brown_mud_leaves_01 rocks_ground_01 rocky_gravel moss_wood mossy_cobblestone leafy_grass sparse_grass'}
def get(url):
    return subprocess.check_output(['curl','-fsSL','--retry','1','--max-time','75','-A','Yuanmingyuan-Research/12',url])
def collect(task):
    group,key=task
    path=root/'library'/key
    path.mkdir(parents=True,exist_ok=True)
    def api(kind):
        f=path/(kind+'.json')
        if not f.exists():f.write_bytes(get('https://api.polyhaven.com/'+kind+'/'+key))
        return json.loads(f.read_bytes())
    try:
        meta=api('info');data=api('files')
        if meta['type']==2:
            b=data['blend']['2k']['blend']
            files={key+'.blend':b,**b.get('include',{})}
        else:
            files={k+'.jpg':data[k]['4k']['jpg'] for k in ['Diffuse','Rough','nor_gl','Displacement']}
        records=[]
        for name,item in files.items():
            p=path/name
            assert p.resolve().is_relative_to(path.resolve())
            p.parent.mkdir(exist_ok=True,parents=True)
            raw=p.read_bytes() if p.exists() else b''
            if hashlib.md5(raw).hexdigest()!=item['md5']:raw=get(item['url'])
            assert len(raw)==item['size'] and hashlib.md5(raw).hexdigest()==item['md5'],name
            if not p.exists() or p.read_bytes()!=raw:p.write_bytes(raw)
            records.append(dict(path=str(p.relative_to(root)),bytes=len(raw),sha256=hashlib.sha256(raw).hexdigest(),url=item['url']))
        (path/'verified.json').write_text(json.dumps(dict(group=group,key=key,files=records),ensure_ascii=False))
        print('OK',key,flush=True)
    except Exception as e:print('FAIL',key,str(e)[:130],flush=True)
if __name__=='__main__':
    with cf.ThreadPoolExecutor(6) as pool:list(pool.map(collect,[(g,k) for g,keys in groups.items() for k in keys.split()]))
