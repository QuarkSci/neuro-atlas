"""Smooth course for the AG-25 vessel trees (`pial_vessels_v2.py`): `gross/vessels-pial-smooth.glb`.

AG-25 joins the vessels into whole trees, but snaps every node to the nearest *vertex* of the pial mesh, so a vessel jumps from vertex to
vertex and reads as a broken stick. Here the finished tree is refined to about 1 mm, relaxed as one graph (forks move with their branches,
so nothing comes apart) and kept on a smoothed local plane of the surface instead of its vertices. Spurs of a few millimetres are pruned.
The lower wall may lie in the cortex, as a real pial vessel is bedded in it: only the axis is kept above the surface.

Everything else (trees, calibres, pulse attributes, export) is AG-25's code. Lengths and limits below are chosen by eye, not measured.

Usage: pipeline/.venv/bin/python pipeline/tools/pial_vessels_smooth.py [--out <glb>]   (~20 s, deterministic)
"""

import functools
import sys

import numpy as np
import trimesh
from scipy.sparse import coo_matrix
from scipy.spatial import cKDTree

import pial_vessels_v2 as v2

OUT = v2.MESH_ROOT / 'gross/vessels-pial-smooth.glb'
STEP_MM = 1.1
PASSES = 60
SETTLE = 6
SPUR_MM = 4.0
# Height of the axis over the surface: at least this share of the radius, at most `BRIDGE_MM` more (over the lip of a sulcus).
LIFT = 0.8
BRIDGE_MM = 0.35
# A deep vessel (circle of Willis, bridging veins) may leave its place by this much.
DEEP_MM = 0.8
SMOOTH_MM = 1.3
# On the cortex AG-25's twigs are hair-thin and too bright to read as vessels from the surgeon's eye. By eye.
CALIBRE = {True: 1.5, False: 2.0}
MAX_R_MM = 1.0
DARKER = {True: (0.78, 0.55, 0.60), False: (0.85, 0.80, 0.80)}


@functools.cache
def PIAL():
    return trimesh.load(v2.PIAL_GLB, force='mesh', process=True)


def heights(p, tree, verts, normals):
    """Signed height over a locally averaged surface, and its normal. Vertices of the opposite bank of a sulcus are left out."""
    d, i = tree.query(p, k=12, workers=-1)
    n = normals[i]
    w = np.exp(-(((d - d[:, :1]) / SMOOTH_MM) ** 2)) * np.clip(np.einsum('ikj,ij->ik', n, n[:, 0]) - 0.2, 0, None)
    w /= w.sum(1, keepdims=True)
    m = np.einsum('ik,ikj->ij', w, n)
    m /= np.linalg.norm(m, axis=1, keepdims=True)
    return np.einsum('ij,ij->i', p - np.einsum('ik,ikj->ij', w, verts[i]), m), m


def prune(parent, nodes):
    """Mask of the nodes that stay: a side twig shorter than SPUR_MM goes."""
    n = len(nodes)
    keep = np.ones(n, bool)
    kids = np.bincount(parent[parent >= 0], minlength=n)
    for leaf in np.nonzero((kids == 0) & (parent >= 0))[0]:
        path, u, length = [], leaf, 0.0
        while parent[u] >= 0 and kids[u] <= 1 and length < SPUR_MM:
            path.append(u)
            length += np.linalg.norm(nodes[u] - nodes[parent[u]])
            u = parent[u]
        if length < SPUR_MM and parent[u] >= 0 and kids[u] > 1:
            keep[path] = False
            kids[u] -= 1
    return keep


def refine(nodes, attrs, parent):
    """Edges longer than STEP_MM are divided; new nodes sit between parent and child."""
    p, a, par = [nodes], [attrs], parent.copy()
    extra = []
    n = len(nodes)
    for u in np.nonzero(parent >= 0)[0]:
        q = parent[u]
        k = int(np.ceil(np.linalg.norm(nodes[u] - nodes[q]) / STEP_MM))
        if k < 2:
            continue
        t = (np.arange(1, k) / k)[:, None]
        p.append(nodes[q] * (1 - t) + nodes[u] * t)
        a.append(attrs[q] * (1 - t) + attrs[u] * t)
        extra += [q, *range(n, n + k - 2)]
        par[u] = n + k - 2
        n += k - 1
    return np.vstack(p), np.vstack(a), np.concatenate([par, np.asarray(extra, dtype=par.dtype)])


def relax(nodes, radii, weights, parent, tree, verts, normals):
    n = len(nodes)
    u = np.nonzero(parent >= 0)[0]
    q = parent[u]
    # The thicker neighbour leads: a twig follows its trunk, not the other way round.
    w = np.minimum(radii[u], radii[q]) ** 2
    A = coo_matrix((np.r_[w, w], (np.r_[u, q], np.r_[q, u])), shape=(n, n)).tocsr()
    total = np.asarray(A.sum(1)).ravel()
    inner = (np.bincount(np.r_[u, q], minlength=n) > 1) & (total > 0)
    on = weights >= 0.999
    p, home = nodes.copy(), nodes.copy()
    for _ in range(PASSES):
        mean = np.divide(A @ p, total[:, None], where=total[:, None] > 0, out=p.copy())
        p[inner] += 0.5 * (mean - p)[inner]
        h, m = heights(p[on], tree, verts, normals)
        lo = radii[on] * LIFT
        p[on] += m * (np.clip(h, lo, lo + BRIDGE_MM) - h)[:, None]
        away = p[~on] - home[~on]
        far = np.linalg.norm(away, axis=1, keepdims=True)
        p[~on] = home[~on] + away * np.minimum(1, DEEP_MM / np.maximum(far, 1e-9))
    # The averaged surface runs below the real one on a crest and above it in a dip. The last passes settle the axis against the triangles,
    # the correction spread along the vessel so that it rises and falls gently instead of in a step.
    ones = np.maximum(np.bincount(np.r_[u, q], minlength=n), 1)
    near = np.nonzero(on)[0]
    lo = radii[near] * LIFT + 0.1
    for k in range(SETTLE):
        at, d, face = trimesh.proximity.closest_point(PIAL(), p[near])
        out = np.einsum('ij,ij->i', p[near] - at, PIAL().face_normals[face])
        h = np.where(out < 0, -d, d)
        want = np.zeros(n)
        want[near] = np.clip(np.clip(h, lo, lo + BRIDGE_MM / 2) - h, -1.5, 1.5)
        move = want.copy()
        for _ in range(3 if k < SETTLE - 2 else 1):
            mean = (np.bincount(u, move[q], minlength=n) + np.bincount(q, move[u], minlength=n)) / ones
            move = 0.5 * (move + mean)
        # Never below what the surface asks for.
        move = np.where(want > 0, np.maximum(move, want), move)
        _, m = heights(p[near], tree, verts, normals)
        p[near] += m * move[near, None]
    return p


build = v2.build_system_mesh_data


def build_smooth(nodes, radii, parent, dist_mm, weights, dural_mask, tree, verts, normals, is_artery):
    parent = np.asarray(parent).astype(np.int64)
    n0 = len(nodes)
    keep = prune(parent, nodes)
    new = np.cumsum(keep) - 1
    parent = np.where(parent[keep] >= 0, new[parent[keep]], -1)
    attrs = np.column_stack([radii, weights, dural_mask])[keep]
    p, a, parent = refine(nodes[keep], attrs, parent)
    r, w, dural = a[:, 0], a[:, 1], a[:, 2] > 0.5
    on = (w >= 0.999) & ~dural
    r = np.where(on, np.maximum(r, np.minimum(r * CALIBRE[is_artery], MAX_R_MM)), r)
    p = relax(p, r, w, parent, tree, verts, normals)
    # Distance from the root along the new course (the pulse wave travels it).
    dist = np.zeros(len(p))
    kids = [[] for _ in p]
    for u, q in enumerate(parent):
        if q >= 0:
            kids[q].append(u)
    todo = list(np.nonzero(parent < 0)[0])
    while todo:
        q = todo.pop()
        for u in kids[q]:
            dist[u] = dist[q] + np.linalg.norm(p[u] - p[q])
            todo.append(u)
    print(f'  smooth: {n0:,} nodes, {int((~keep).sum()):,} in spurs, {len(p):,} after refining')
    out = build(p, r, parent, dist, w, dural, tree, verts, normals, is_artery)
    if out:
        out['colors'][:, :3] = (out['colors'][:, :3] * DARKER[is_artery]).astype(np.uint8)
    if dural.any() and out:
        # Meningeal vessels and sinuses belong to the dura, not to the brain: a mesh of their own, so that they leave with it.
        d, i = cKDTree(p).query(out['positions'], workers=-1)
        split(out, dural[i])
    return out


DURAL = []


def split(mesh, mask):
    """Moves the faces whose vertices are all in `mask` to a mesh of their own."""
    f = mesh['faces']
    gone = mask[f].all(1)
    per_vertex = [k for k, v in mesh.items() if k != 'faces' and isinstance(v, np.ndarray) and len(v) == len(mask)]
    for faces, target in [(f[gone], {**mesh, 'name': f"dural-{mesh['name']}"}), (f[~gone], mesh)]:
        used, idx = np.unique(faces, return_inverse=True)
        part = {k: mesh[k][used] for k in per_vertex}
        if target is not mesh:
            DURAL.append({**target, **part, 'faces': idx.reshape(-1, 3).astype(np.uint32)})
        else:
            rest = {**part, 'faces': idx.reshape(-1, 3).astype(np.uint32)}
    mesh.update(rest)


write = v2.write_multinode_glb


def write_all(meshes, path):
    for m in meshes + DURAL:
        print(f"  {m['name']}: {len(m['faces']):,} triangles")
    return write(meshes + DURAL, path)


def as_is(pts, radii, dists, weights, *_):
    """The course is final: no resampling, and weight 0 turns off AG-25's push of single wall vertices."""
    return pts, radii, dists, np.zeros_like(weights)


if __name__ == '__main__':
    v2.build_system_mesh_data = build_smooth
    v2.resample_branch_on_pial = as_is
    v2.write_multinode_glb = write_all
    if '--out' not in sys.argv:
        sys.argv += ['--out', str(OUT)]
    v2.main()
