"""Which structures lie against which, and how deep each one is buried.

For every solid structure of the gross, Julich, brainstem, JHU and SUIT atlases:
  n  its neighbours in the same atlas: the share of its surface (%) that has the
     neighbour within 1 mm, the largest first; when fewer than five touch it, the
     nearest others up to 10 mm away, as a negative distance (-1.7 = 1.7 mm off)
  d  its shortest distance below the closed brain surface, mm (as pipeline/depth.py)

Measured between the surfaces of this model's meshes, so a share is only as good
as the atlas borders (1 mm voxels). A structure that encloses another (the
hypothalamus and its nuclei) is not its neighbour.

Reads public/meshes, src/data/parts.json, src/data/tissue.json; writes
src/data/neighbours.json. About half a minute on four cores.
"""
import gzip, json, pathlib
from multiprocessing import get_context
import numpy as np
import trimesh
from scipy import ndimage as ndi
from scipy.spatial import cKDTree

ROOT = pathlib.Path(__file__).resolve().parents[1]
LAYERS = ('gross', 'julich', 'bstem', 'jhu', 'suit')
SYSTEMS = {'telencephalon', 'basal-ganglia', 'diencephalon', 'brainstem', 'cerebellum', 'white-matter', 'ventricles'}
TOUCH, REACH, KEEP = 1.0, 10.0, 5
# A scrap of a millimetre or two (the Julich VPM) has no borders worth stating, mm².
SCRAP = 20

parts = json.load(open(ROOT / 'src/data/parts.json'))['parts']
inner = {p.get('parent') for p in parts}
todo = [p for p in parts if p['layer'] in LAYERS and p['system'] in SYSTEMS and p.get('mesh') and p['id'] not in inner]

# Closed surface of the brain, as in depth.py.
meta = json.load(open(ROOT / 'src/data/tissue.json'))
nx, ny, nz = meta['size']
h = meta['step']
raw = np.frombuffer(gzip.decompress((ROOT / 'public/meshes/volume/tissue.bin.gz').read_bytes()), np.uint8).reshape(6, nz, ny, nx)
edt = lambda m: ndi.distance_transform_edt(m, sampling=h)
lab, _ = ndi.label(edt(~np.pad(raw[0] >= 128, 14)) > 10)
closed = edt(lab != lab[0, 0, 0]) > 10
depth = (edt(closed) - h / 2).clip(0)[14:-14, 14:-14, 14:-14]


def surface(p):
    m = trimesh.load(ROOT / 'public/meshes' / p['mesh'], force='mesh', process=False)
    box = np.array(p['bbox'])
    # The catalogue's box says which way the file's axes run: meshes are kept in MNI millimetres.
    assert np.abs(m.bounds - box).max() < 0.6, (p['id'], m.bounds, box)
    count = int(np.clip(m.area / 0.3, 300, 40000))
    q, f = trimesh.sample.sample_surface(m, count, seed=1)
    return np.asarray(q), m.face_normals[f], box, float(m.area)


S = {p['id']: surface(p) for p in todo}
trees = {k: cKDTree(v[0]) for k, v in S.items()}
def measure(p):
    q, _, box, area = S[p['id']]
    own = q[:: max(1, len(q) // 1500)]
    found = []
    for o in todo if area >= SCRAP else ():
        if o['layer'] != p['layer'] or o['id'] == p['id']:
            continue
        b = S[o['id']][2]
        if (b[0] - REACH > box[1]).any() or (box[0] - REACH > b[1]).any():
            continue
        d, i = trees[o['id']].query(own)
        if d.min() > REACH:
            continue
        # Mostly inside the other, or the other mostly inside it: nested, not side by side.
        within = lambda k, pts, idx: (((pts - S[k][0][idx]) * S[k][1][idx]).sum(1) < 0).mean()
        theirs = S[o['id']][0][:: max(1, len(S[o['id']][0]) // 600)]
        if within(o['id'], own, i) > 0.8 or within(p['id'], theirs, trees[p['id']].query(theirs)[1]) > 0.8:
            continue
        found.append((float((d < TOUCH).mean() * 100), float(d.min()), o['id']))
    touch = sorted((f for f in found if f[0] >= 1), key=lambda f: -f[0])[:KEEP]
    near = sorted((f for f in found if f[0] < 1), key=lambda f: f[1])[: KEEP - len(touch)]
    at = np.round((own - meta['origin']) / h).astype(int).clip(0, [nx - 1, ny - 1, nz - 1])
    # A few vertices may poke out of the volume of another atlas: the 2nd percentile, not the minimum.
    d = float(np.percentile(depth[at[:, 2], at[:, 1], at[:, 0]], 2))
    return p['id'], {'d': round(d, 1), 'n': [[f[2], round(f[0])] for f in touch] + [[f[2], -max(0.1, round(f[1], 1))] for f in near]}


# Forked, so the meshes and trees are shared and not loaded again.
with get_context('fork').Pool(4) as pool:
    res = dict(pool.map(measure, todo, chunksize=8))
(ROOT / 'src/data/neighbours.json').write_text(json.dumps(res, separators=(',', ':')) + '\n')
print(len(res), 'structures;', sum(len(r['n']) for r in res.values()), 'neighbours')
for k in ('j-vpl-left', 'j-vpm-left', 'j-stn-left', 'g-left-red-nucleus', 'g-left-substantia-nigra', 'g-left-subthalamic-nucleus', 'g-left-insula', 'g-left-putamen', 'g-left-thalamus', 'g-left-amygdala', 'g-left-precentral-gyrus', 'g-left-pons', 'g-optic-chiasm'):
    print(k, res.get(k))
