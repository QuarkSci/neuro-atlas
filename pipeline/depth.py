"""How deep every solid structure of the gross brain lies.

Straight-line distance from the closed outer surface of the brain (sulci and
fissures bridged by a 10 mm ball) to the nearest and the farthest point of the
structure, in millimetres: the shortest possible distance, not a surgical
trajectory. Measured on the tissue volume (0.9 mm, pipeline/tissue_volume.py).

Reads public/meshes/volume/tissue.bin.gz and src/data/tissue.json; writes
data/gross_depth.json (then run build_catalogue.py).
"""
import gzip, json, pathlib
import numpy as np
from scipy import ndimage as ndi

ROOT = pathlib.Path(__file__).resolve().parents[1]
meta = json.load(open(ROOT / 'src/data/tissue.json'))
nx, ny, nz = meta['size']
h = meta['step']
raw = np.frombuffer(gzip.decompress((ROOT / 'public/meshes/volume/tissue.bin.gz').read_bytes()), np.uint8).reshape(6, nz, ny, nx)
out, label = raw[0], raw[4]
solid = np.pad(out >= 128, 14)
edt = lambda m: ndi.distance_transform_edt(m, sampling=h)
lab, _ = ndi.label(edt(~solid) > 10)
closed = edt(lab != lab[0, 0, 0]) > 10
depth = (edt(closed) - h / 2).clip(0)[14:-14, 14:-14, 14:-14]
lab = np.where(out >= 128, label, 0)
ids = np.arange(1, len(meta['parts']))
lo, hi, n = ndi.minimum(depth, lab, ids), ndi.maximum(depth, lab, ids), ndi.sum(lab > 0, lab, ids)
parts = {p['id']: p for p in json.load(open(ROOT / 'src/data/parts.json'))['parts']}
res = {}
for i, a, b, k in zip(ids, lo, hi, n):
    pid = meta['parts'][i]
    if k < 8:  # smaller than the grid can tell: the depth at its centre
        c = np.round((np.array(parts[pid]['centroid']) - meta['origin']) / h).astype(int)
        a = b = depth[c[2], c[1], c[0]]
    res[pid] = [round(float(a), 1), round(float(b), 1)]
json.dump(res, open(ROOT / 'data/gross_depth.json', 'w'), indent=0)
print(len(res), 'structures; brain at its deepest', round(float(depth[out >= 128].max()), 1), 'mm')
if __name__ == '__main__':
    for k in ('g-left-insula', 'g-left-putamen', 'g-left-thalamus', 'g-right-thalamus', 'g-left-amygdala', 'g-left-hippocampus-proper', 'g-left-lateral-ventricle', 'g-pineal-body', 'g-left-subthalamic-nucleus', 'g-left-pons', 'g-third-ventricle', 'g-left-precentral-gyrus'):
        print(k, res[k])
