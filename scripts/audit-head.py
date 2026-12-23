#!/usr/bin/env python3
"""
RL-B B-2 audit of the patient's head (public/or/head/<name>.{bin,json}; RL-B3: head-b3) against the atlas skull.

  pipeline/.venv/bin/python scripts/audit-head.py [--head head-b3] [--json out.json]

  - bone through the skin: 0 required (bone points whose outward ray from the head centre meets the skin before reaching them)
  - vault skin-to-outer-table distance (bone points over the cranial vault, Euclidean to the skin surface): median, p5, p95 (target 7.25 ± 1.5 mm)
  - soft-tissue depth at the facial landmarks against the means of the 2023 T-Table (Stephan et al., doi:10.1007/s00414-023-03087-x), from the mesh's own json
  - mesh size (triangles ≤ 300 000), file size
"""
import json
import pathlib
import subprocess
import sys
import tempfile

import numpy as np
import trimesh
from scipy.spatial import cKDTree

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / 'pipeline/tools'))
import head_fit as hf  # noqa: E402

ROOT = hf.ROOT
NAME = sys.argv[sys.argv.index('--head') + 1] if '--head' in sys.argv else 'head-b3'
meta = json.loads((ROOT / f'public/or/head/{NAME}.json').read_text())
buf = (ROOT / f'public/or/head/{NAME}.bin').read_bytes()


def view(name, dtype):
    off, ln = meta['layout'][name]
    return np.frombuffer(buf, dtype=dtype, count=ln // np.dtype(dtype).itemsize, offset=off)


lo, hi = np.array(meta['boxMin']), np.array(meta['boxMax'])
P = lo + view('position', np.uint16).reshape(-1, 3) / 65535.0 * (hi - lo)
tris = view('index', np.uint32).reshape(-1, 3)
skin = trimesh.Trimesh(P, tris, process=False)
centre = np.array(meta['centre'])

bones = hf.load_skull()
bp = np.vstack([b.vertices for b in bones.values()])
rng = np.random.default_rng(1)
sample = bp[rng.choice(len(bp), 8000, replace=False)]
fine = np.vstack([P, trimesh.sample.sample_surface(skin, 150000, seed=3)[0]])
tree = cKDTree(fine)
d_skin, _ = tree.query(bp)

# Bone through skin: the ray from the centre through the bone point hits the skin surface before the bone point.
v = sample - centre
r = np.linalg.norm(v, axis=1)
dirs = v / r[:, None]
keep = sample[:, 1] > bp[:, 1].min() - 5
with tempfile.TemporaryDirectory() as tmp:
    sample[keep].astype(np.float32).tofile(f'{tmp}/pts.bin')
    subprocess.run(['node', str(ROOT / 'scripts/head-rays.mjs'), f'{tmp}/pts.bin', f'{tmp}/clear.bin', NAME], check=True)
    clear = np.fromfile(f'{tmp}/clear.bin', dtype=np.float32)
# A hit more than 60 mm short is the far wall seen through the open neck, not the skin over the point.
missed = int((np.isnan(clear) | (clear < -60)).sum())
clear = clear[~np.isnan(clear) & (clear >= -60)]
through = int((clear < -0.25).sum())  # 0.25 mm = quantisation and sampling

# Vault: skin vertices over the cranial vault (above the Frankfort-ish level, not the face) -> nearest bone point (the outer table).
bone_tree = cKDTree(np.vstack([np.vstack([b.vertices, trimesh.sample.sample_surface(b, 40000, seed=7)[0]]) for b in bones.values()]))
ds = (P - centre) / np.linalg.norm(P - centre, axis=1, keepdims=True)
vault = (hf.vault_weight(ds) > 0.9) & (ds[:, 1] > 0.1)
dvault, _ = bone_tree.query(P[vault])

res = {
    'file_mb': round(len(buf) / 1e6, 2),
    'triangles': int(len(tris)),
    'vertices': int(len(P)),
    'boneThroughSkin': through,
    'sampledBonePoints': int(keep.sum()),
    'rayMissed': missed,
    'radialClearanceMinMm': round(float(clear.min()), 2) if len(clear) else None,
    'vaultMm': {'median': round(float(np.median(dvault)), 2), 'p5': round(float(np.percentile(dvault, 5)), 2), 'p95': round(float(np.percentile(dvault, 95)), 2), 'n': int(vault.sum())},
    'globalMinMm': round(float(d_skin.min()), 2),
}
# Landmarks: the depths recorded with the mesh, and how many lie within one SD of the table's mean.
T = [t for t in meta.get('tissue', []) if t['mm'] is not None]
res['landmarkDepthMm'] = {t['id']: {'before': t['beforeMm'], 'depth': t['mm'], 'table': f"{t['mean']} ± {t['sd']}", 'fitted': t['fitted']} for t in T}
res['landmarksWithinSD'] = f"{sum(abs(t['mm'] - t['mean']) <= t['sd'] + 0.05 for t in T)}/{len(T)}"
res['pass'] = bool(through == 0 and len(tris) <= 300000 and len(buf) <= 24e6 and abs(res['vaultMm']['median'] - hf.VAULT_MM) <= 1.5)
print(json.dumps(res, indent=1))
if '--json' in sys.argv:
    pathlib.Path(sys.argv[sys.argv.index('--json') + 1]).write_text(json.dumps(res, indent=1))
sys.exit(0 if res['pass'] else 1)
