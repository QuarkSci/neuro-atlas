"""How broken do the cortical vessels look? Measured on the exported mesh alone, not on the pipeline's own tree.

What can be seen of a vessel is the part of its wall outside the pial surface. Those parts are joined wherever they touch (tubes that share
a wall or meet within --touch mm), and the pieces are counted: a tree that dives in and out of the cortex falls apart into many short ones.

  islands      visible pieces within 6 mm of the surface
  short        share of the visible wall area in pieces shorter than 10 mm
  L50          half of the visible wall area lies in pieces at least this long (mm, box diagonal)
  loose ends   open tube ends that lie in no other tube and outside the cortex: a vessel that starts in the air

Usage: <python with numpy, scipy, trimesh> scripts/audit-vessel-breaks.py [--raise 1.1] [--touch 0.15] <mesh.glb> [...]
"""

import argparse
import pathlib

import numpy as np
import trimesh
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

ROOT = pathlib.Path(__file__).resolve().parents[1]
PIAL = ROOT / 'public/meshes/gross/pial-unified.glb'


def load(path):
    m = trimesh.load(path, process=False)
    parts = m.dump() if isinstance(m, trimesh.Scene) else [m]
    v, f, n = [], [], 0
    for p in parts:
        v.append(np.asarray(p.vertices, float))
        f.append(np.asarray(p.faces) + n)
        n += len(p.vertices)
    return np.vstack(v), np.vstack(f)


def side(pts, pial, tree):
    """Signed distance to the pial surface along the normal of the nearest vertex's best face (positive = outside)."""
    d, near = tree.query(pts, k=6, workers=-1)
    n = pial.vertex_normals[near]
    s = np.einsum('ikj,ikj->ik', pts[:, None] - pial.vertices[near], n)
    w = 1 / (d + 0.05)
    return (s * w).sum(1) / w.sum(1), d[:, 0]


def report(path, pial, tree, lift, touch):
    v, f = load(path)
    # Weld the seams of the export so that one tube is one component.
    _, inv = np.unique(np.round(v, 4), axis=0, return_inverse=True)
    inv = inv.ravel()
    s, d = side(v, pial, tree)
    s = s + lift
    vis = (s > 0) & (d < 6)
    fv = f[vis[f].all(1)]
    a, b, c = v[fv[:, 0]], v[fv[:, 1]], v[fv[:, 2]]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2
    n = inv.max() + 1
    e = np.vstack([fv[:, [0, 1]], fv[:, [1, 2]]])
    used = np.unique(fv)
    pairs = cKDTree(v[used]).query_pairs(touch, output_type='ndarray')
    i = np.concatenate([inv[e[:, 0]], inv[used[pairs[:, 0]]]])
    j = np.concatenate([inv[e[:, 1]], inv[used[pairs[:, 1]]]])
    _, lab = connected_components(coo_matrix((np.ones(len(i)), (i, j)), shape=(n, n)), directed=False)
    lv = lab[inv[used]]
    ids, k = np.unique(lv, return_inverse=True)
    lo, hi = np.full((len(ids), 3), 1e9), np.full((len(ids), 3), -1e9)
    np.minimum.at(lo, k, v[used])
    np.maximum.at(hi, k, v[used])
    size = np.linalg.norm(hi - lo, axis=1)
    pos = np.full(n, -1)
    pos[ids] = np.arange(len(ids))
    ar = np.bincount(pos[lab[inv[fv[:, 0]]]], area, minlength=len(ids))
    order = np.argsort(-size)
    cum = np.cumsum(ar[order])
    near = d < 6
    print(f'{pathlib.Path(path).name} (raised {lift} mm): {len(f):,} triangles, visible wall {ar.sum():.0f} mm²')
    print(f'  outside the cortex: {100 * vis.sum() / near.sum():.1f} % of the wall within 6 mm')
    print(f'  islands {len(ids)}, longer than 10 mm {int((size > 10).sum())}, short {100 * ar[size < 10].sum() / ar.sum():.1f} %, L50 {size[order][np.searchsorted(cum, cum[-1] / 2)]:.0f} mm')
    # Open or capped ends: boundary loops of the welded mesh.
    w = inv[f]
    ed = np.sort(np.vstack([w[:, [0, 1]], w[:, [1, 2]], w[:, [2, 0]]]), axis=1)
    u, cnt = np.unique(ed, axis=0, return_counts=True)
    open_ = u[cnt == 1]
    print(f'  open edges {len(open_)}')
    if len(open_):
        m = np.unique(open_)
        g = coo_matrix((np.ones(len(open_)), (np.searchsorted(m, open_[:, 0]), np.searchsorted(m, open_[:, 1]))), shape=(len(m), len(m)))
        k2, l2 = connected_components(g, directed=False)
        first = np.zeros(n, int)
        first[inv] = np.arange(len(inv))
        p = v[first[m]]
        cen = np.stack([np.bincount(l2, p[:, q]) for q in range(3)], 1) / np.bincount(l2)[:, None]
        _, comp = connected_components(coo_matrix((np.ones(len(ed)), (ed[:, 0], ed[:, 1])), shape=(n, n)), directed=False)
        own = np.zeros(k2, int)
        own[l2] = comp[m]
        t = cKDTree(v)
        dd, nn = t.query(cen, k=40, workers=-1)
        other = comp[inv[nn]] != own[:, None]
        gap = np.where(other, dd, 9).min(1)
        ss, sd = side(cen, pial, tree)
        air = (ss + lift > 0.1) & (sd < 6)
        print(f'  tube ends {k2}; near the cortex and outside {int(air.sum())}, of them no other tube within 0.6 mm: {int((air & (gap > 0.6)).sum())}')


ap = argparse.ArgumentParser()
ap.add_argument('mesh', nargs='+')
ap.add_argument('--raise', dest='lift', type=float, default=0)
ap.add_argument('--touch', type=float, default=0.15)
a = ap.parse_args()
pial = trimesh.load(PIAL, force='mesh', process=True)
tree = cKDTree(pial.vertices)
for m in a.mesh:
    report(m, pial, tree, a.lift, a.touch)
