"""Sulci of the gross brain as selectable surfaces.

BodyParts3D models gyri only. A sulcus is where two gyri face each other, so
each named sulcus is taken as the surface half-way between its two banks: from
the opening on the outer surface down to the fundus (voxelised at 0.6 mm,
marching cubes, about 1.5 mm thick). A groove belongs to a sulcus only when the
pair of gyri defines it; borders that are lines of convention (superior
parietal lobule - precuneus) are left out.

Depth is the straight distance from the closed outer surface, area the buried
interface: measurements of this model, not population values.

Reads src/data/parts.json; writes public/meshes/gross/sulci/*.glb and
data/gross_sulci.json (then run build_catalogue.py).
"""
import json, pathlib, sys
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
import numpy as np, trimesh
from scipy import ndimage as ndi
from skimage.measure import marching_cubes

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from voxelise import voxelise

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/meshes/gross/sulci'
H = 0.6
A, SM, SPL = 'angular-gyrus', 'supramarginal-gyrus', 'superior-parietal-lobule'
PRE, POST = 'precentral-gyrus', 'postcentral-gyrus'
SFG, MFG, IFG = 'superior-frontal-gyrus', 'middle-frontal-gyrus', 'inferior-frontal-gyrus'
STG, MTG, ITG = 'superior-temporal-gyrus', 'middle-temporal-gyrus', 'inferior-temporal-gyrus'
FUS, LIN, PHG = 'fusiform-gyrus', 'lingual-gyrus', 'parahippocampal-gyrus'
CIN, PCU, CUN, INS = 'cingulate-gyrus', 'precuneus', 'cuneus', 'insula'
AOG, LOG, MOG, POG, STR = 'anterior-orbital-gyrus', 'lateral-orbital-gyrus', 'medial-orbital-gyrus', 'posterior-orbital-gyrus', 'straight-gyrus'
SULCI = {
    'central sulcus': [(PRE, POST)],
    'precentral sulcus': [(SFG, PRE), (MFG, PRE), (IFG, PRE)],
    'superior frontal sulcus': [(SFG, MFG)],
    'inferior frontal sulcus': [(MFG, IFG)],
    'postcentral sulcus': [(POST, SM), (POST, SPL), (POST, A)],
    'intraparietal sulcus': [(SPL, A), (SPL, SM)],
    'intermediate sulcus of Jensen': [(A, SM)],
    'lateral sulcus': [(STG, SM), (STG, POST), (STG, PRE), (STG, IFG)],
    'circular sulcus of insula': [(INS, g) for g in (IFG, STG, PRE, POST, SM)],
    'superior temporal sulcus': [(STG, MTG), (STG, A)],
    'inferior temporal sulcus': [(MTG, ITG)],
    'occipitotemporal sulcus': [(ITG, FUS)],
    'collateral sulcus': [(FUS, LIN), (FUS, PHG)],
    'cingulate sulcus': [(SFG, CIN), (PRE, CIN)],
    'marginal sulcus': [(PRE, PCU), (POST, PCU)],
    'subparietal sulcus': [(PCU, CIN)],
    'parieto-occipital sulcus': [(PCU, CUN), (PCU, 'superior-occipital-gyrus')],
    'calcarine sulcus': [(CUN, LIN)],
    'olfactory sulcus': [(STR, MOG), (STR, AOG)],
    'orbital sulci': [(AOG, LOG), (AOG, MOG), (AOG, POG), (MOG, POG), (LOG, POG)],
}

FILL = ('telencephalon', 'basal-ganglia', 'diencephalon', 'white-matter', 'ventricles')
parts = {p['id']: p for p in json.load(open(ROOT / 'src/data/parts.json'))['parts'] if p['layer'] == 'gross' and p.get('mesh')}
gyri = sorted({g for pairs in SULCI.values() for ab in pairs for g in ab})


def hemisphere(side):
    box = np.array([parts[f'g-{side}-{g}']['bbox'] for g in gyri])
    lo = box[:, 0].min(0) - 6
    n = np.ceil((box[:, 1].max(0) + 6 - lo) / H).astype(int)

    def load(g, key=None):
        m = trimesh.load(ROOT / 'public/meshes' / parts[key or f'g-{side}-{g}']['mesh'], force='mesh')
        m.merge_vertices(merge_norm=True, merge_tex=True)
        return ndi.uniform_filter(voxelise(m, lo, n, H).astype(np.float32), 3) > 0.5

    with ThreadPoolExecutor(4) as ex:
        G = dict(zip(gyri, ex.map(load, gyri)))
        # The rest of this hemisphere, so that depth is never measured from the hollow inside.
        rest = [i for i, p in parts.items() if p['system'] in FILL and p['side'] != ('right' if side == 'left' else 'left')]
        solid = np.logical_or.reduce(list(G.values()))
        for g in ex.map(lambda i: load('', i), rest):
            solid |= g
        D = dict(zip(gyri, ex.map(lambda g: ((ndi.distance_transform_edt(G[g]) - ndi.distance_transform_edt(~G[g])) * H).clip(-9, 9).astype(np.float32), gyri)))

    def below(r):
        """Depth below the surface a ball of radius r rolls on (negative outside)."""
        far, _ = ndi.label(ndi.distance_transform_edt(~solid) * H > r)
        return ndi.distance_transform_edt(far != far[0, 0, 0]) * H - r

    with ThreadPoolExecutor(2) as ex:
        closed, hull = ex.map(below, (1.4, 4.0))
    order = np.sort(np.stack(list(D.values())), axis=0)
    first, second = order[-1], order[-2]
    del order
    rows = []
    for name, pairs in SULCI.items():
        f = np.full(n, -9, np.float32)
        used = set()
        for a, b in pairs:
            da, db = D[a], D[b]
            hi, lo_ = np.maximum(da, db), np.minimum(da, db)
            # The two banks must be the two nearest gyri, face each other within 5 mm, and the point lie between them.
            pair = np.minimum.reduce([0.8 - ndi.gaussian_filter(np.abs(da - db) / 2, 0.8), lo_ + 2.6, lo_ - second + 0.7, closed + 0.35])
            if (pair > 0).sum() * H**3 > 12:
                used |= {a, b}
            f = np.maximum(f, pair)
        f = ndi.gaussian_filter(f.clip(-1.5, 1.5), 0.9)
        lab, k = ndi.label(f > 0, np.ones((3, 3, 3)))
        if not k:
            continue
        size = np.bincount(lab.ravel())[1:]
        good = [i + 1 for i in range(k) if size[i] * H**3 > max(14, 0.03 * size.max() * H**3)]
        mask = np.isin(lab, good)
        f = np.where(ndi.binary_dilation(mask, iterations=2), f, -0.5)
        v, t, _, _ = marching_cubes(f, 0)
        m = trimesh.Trimesh(v * H + lo, t[:, ::-1])
        trimesh.smoothing.filter_taubin(m, iterations=14)
        m = m.simplify_quadric_decimation(face_count=min(len(m.faces), max(1500, int(m.area * 2.6))))
        if m.volume < 0:
            m.invert()
        depth = hull[mask].clip(0)
        en = f'{side.capitalize()} {name}'
        file = f"gross/sulci/{side}-{name.lower().replace(' ', '-')}.glb"
        m.export(ROOT / 'public/meshes' / file)
        rows.append(dict(name=en, side=side, mesh=file, faces=len(m.faces), centroid=np.round(m.centroid, 2).tolist(), bbox=np.round(m.bounds, 2).tolist(),
                         sulcus=dict(area=int(round(m.area / 2 / 10) * 10), depthMax=round(float(np.percentile(depth, 98)), 1), depthMean=round(float(depth.mean()), 1),
                                     banks=sorted(used))))
        print(f"{en:42} {len(m.faces):6} faces  area {rows[-1]['sulcus']['area']:5} mm2  depth {rows[-1]['sulcus']['depthMean']:4}/{rows[-1]['sulcus']['depthMax']:4}  pieces {len(good)}")
    return rows


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(2) as pool:
        rows = sum(pool.map(hemisphere, ('left', 'right')), [])
    json.dump(rows, open(ROOT / 'data/gross_sulci.json', 'w'), indent=1)
