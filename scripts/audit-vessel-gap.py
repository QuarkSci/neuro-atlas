"""Do the cortical vessels float? Gap between the pial surface and the near wall of the vessel, against the triangles of the surface.

`audit-vessels.py` measures to the nearest vertex of the pial mesh (about 1 mm apart), which favours a tree snapped to those vertices.
The meshes of the dura (`dural-*`) are listed but not judged: they belong up there.

Usage: pipeline/.venv/bin/python scripts/audit-vessel-gap.py [--max 5] <vessels.glb> [...]     (exit 1 when over --max % float by > 0.5 mm)
"""

import argparse
import pathlib
import sys

import numpy as np
import trimesh
from scipy.spatial import cKDTree

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'pipeline/tools'))
sys.path.insert(0, str(ROOT / 'scripts'))
import importlib

av = importlib.import_module('audit-vessels')

ap = argparse.ArgumentParser()
ap.add_argument('mesh', nargs='+', type=pathlib.Path)
ap.add_argument('--max', type=float, default=5)
a = ap.parse_args()
pial = trimesh.load(av.PIAL_GLB, force='mesh', process=True)
tree = cKDTree(pial.vertices)
rng = np.random.default_rng(1)
bad = False
for path in a.mesh:
    gltf, data, start = av.inspect_glb_json(path)
    for m in gltf['meshes']:
        prim = m['primitives'][0]
        r = av.read_scalar_attr(gltf, data, start, prim, '_VESSEL_RADIUS')
        acc = gltf['accessors'][prim['attributes']['POSITION']]
        off = start + gltf['bufferViews'][acc['bufferView']]['byteOffset']
        v = np.frombuffer(data, np.float32, acc['count'] * 3, off).reshape(-1, 3).astype(float)
        i = rng.integers(0, len(v), 30000)
        # Deep vessels are not looked at (and make the exact search slow).
        i = i[tree.query(v[i], workers=-1)[0] < 6.5][:8000]
        at, d, face = trimesh.proximity.closest_point(pial, v[i])
        out = np.einsum('ij,ij->i', v[i] - at, pial.face_normals[face]) >= 0
        near = out & (d < 6)
        gap = np.maximum(0, d - 2 * r[i])[near]
        pc = 100 * (gap > 0.5).mean()
        judged = not m['name'].startswith('dural')
        ok = pc <= a.max or not judged
        bad |= not ok
        print(f"{'✓' if ok else '✗'} {path.stem} {m['name']}: {pc:.1f} % float by more than 0.5 mm (p95 {np.quantile(gap, 0.95):.2f} mm){'' if judged else ', of the dura, not judged'}")
sys.exit(bad)
