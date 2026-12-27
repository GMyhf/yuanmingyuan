"""下载第 10、13 镜写实试验用的 Poly Haven CC0 素材，逐件核对 MD5，可断点续传。
python v150_fetch.py [目录，缺省 out/v150]   生成 manifest.json（来源网址、大小、校验值）"""
import concurrent.futures as cf, hashlib, json, subprocess as sp, sys
from pathlib import Path

ROOT = Path(sys.argv[1] if len(sys.argv) > 1 else 'out/v150')
SKIES = 'kloofendal_48d_partly_cloudy_puresky qwantani_late_afternoon_puresky kloppenheim_06_puresky qwantani_dusk_2_puresky'.split()
SKINS = 'peeling_painted_wall wood_peeling_paint_weathered red_plaster_weathered worn_mossy_plasterwall concrete_wall_007 grey_plaster_02 leafy_grass coral_fort_wall_01 rosewood_veneer1 rough_linen'.split()
MODELS = dict(tree_small_02='2k', jacaranda_tree='2k', searsia_burchellii='2k', grass_medium_01='1k', grass_medium_02='1k',
              boulder_01='2k', rock_moss_set_01='2k', dandelion_01='1k')


def get(url, *more):
    return sp.run(['curl', '-fsSL', '--retry', '3', '-m', '600', '-A', 'AssetReview/15.0', url, *more], check=True, stdout=sp.PIPE).stdout


def listing(k):
    d = json.loads(get('https://api.polyhaven.com/files/' + k))
    if k in SKIES:
        return k, {f'tex/{k}_4k.hdr': d['hdri']['4k']['hdr']}
    if k in SKINS:
        return k, {f'tex/{k}_{s}_2k.jpg': d[m]['2k']['jpg'] for m, s in (('Diffuse', 'diff'), ('Rough', 'rough'), ('Displacement', 'disp'))}
    b = d['blend'][MODELS[k] if MODELS[k] in d['blend'] else '1k']['blend']
    return k, {f'mod/{k}/{k}.blend': b, **{f'mod/{k}/{n}': x for n, x in b.get('include', {}).items()}}


def fetch(job):
    name, x = job
    p = ROOT / name
    assert p.resolve().is_relative_to(ROOT.resolve()), name
    p.parent.mkdir(parents=True, exist_ok=True)
    same = lambda q: q.exists() and hashlib.md5(q.read_bytes()).hexdigest() == x['md5']
    if not same(p):
        part = p.with_name(p.name + '.part')
        get(x['url'], '-o', str(part))
        assert same(part), name
        part.replace(p)


with cf.ThreadPoolExecutor(8) as pool:
    rows = dict(pool.map(listing, [*SKIES, *SKINS, *MODELS]))
    jobs = [j for r in rows.values() for j in r.items()]
    print(len(jobs), '件', round(sum(x['size'] for _, x in jobs) / 1e6), 'MB', flush=True)
    list(pool.map(fetch, jobs))
(ROOT / 'manifest.json').write_text(json.dumps({k: dict(page='https://polyhaven.com/a/' + k, license='CC0', files={n: {q: x[q] for q in ('url', 'md5', 'size')} for n, x in r.items()}) for k, r in rows.items()}, indent=1))
print('ALL_VERIFIED', flush=True)
