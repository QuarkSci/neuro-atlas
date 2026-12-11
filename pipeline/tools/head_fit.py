#!/usr/bin/env python3
"""
RL-B B-2: the patient's head for the operating room — the CC0 MakeHuman/MPFB2 base mesh fitted onto the atlas skull.

  pipeline/.venv/bin/python pipeline/tools/head_fit.py            # writes public/or/head/head.{bin,json}
  node pipeline/tools/head_ao.mjs                                  # bakes ambient occlusion into head.bin (attribute B, alpha)

Steps (all mm; scene frame = MNI (-x, z, y), as `src/scene/loader.ts`):
  1. MakeHuman `base.obj` (`data/raw/mpfb2/base.obj`, CC0): the body's quads above the upper chest (head, neck, shoulder tops),
     the oral-cavity lining dropped.
  2. Eyelids closed (the patient is under general anaesthesia): the upper lid is drawn down over the globe to meet the lower lid on a
     sphere 1.6 mm outside the eyeball; the lid margin becomes the lash line.
  3. Landmark affine: skin landmarks of the MakeHuman head ↔ bony landmarks of the atlas skull pushed out by forensic soft-tissue depths
     (glabella, nasion, rhinion, pogonion, menton, zygion, vertex, opisthocranion, euryon), then a Gaussian RBF so each landmark is exact.
  4. Vault: over the cranial vault the skin is put at the outer table + 7.25 mm (AG-21 `layers.ts`: skin 2.5 + subcutis 3.0 + galea 1.4 +
     pericranium 0.35), measured radially from the head centre of `scalp.ts`; the temporal fossa is filled (temporalis) by an envelope.
  5. Guard: no bone point closer than a regional minimum (face 3 mm, nasal dorsum 2.2 mm, vault 6.5 mm) — pushed out, smoothed.
  6. Catmull-Clark × 2 (as a sparse linear operator, applied to the fitted and the rest positions), guard again, triangulate.
  7. Per-vertex masks from the rest (MakeHuman) positions: hair depth, eyebrows, lips, T-zone oil, redness, beard shadow, lash line.
"""
from __future__ import annotations

import json
import math
import pathlib
import sys

import numpy as np
import scipy.sparse as sp
import trimesh
from scipy.spatial import cKDTree

ROOT = pathlib.Path(__file__).resolve().parents[2]
BASE_OBJ = ROOT / 'data/raw/mpfb2/base.obj'
OUT = ROOT / 'public/or/head'

SKULL_IDS = [
    'g-frontal-bone', 'g-left-parietal-bone', 'g-right-parietal-bone', 'g-left-temporal-bone', 'g-right-temporal-bone', 'g-occipital-bone',
    'g-sphenoid-bone', 'g-ethmoid', 'g-left-zygomatic-bone', 'g-right-zygomatic-bone', 'g-left-maxilla', 'g-right-maxilla',
    'g-left-nasal-bone', 'g-right-nasal-bone', 'g-mandible',
]
# Total scalp soft tissue over the vault (AG-21 layers.ts nominal: 2.5 + 3.0 + 1.4 + 0.35).
VAULT_MM = 7.25
# Forensic soft-tissue depths at the landmarks, mm (adult male means: Stephan & Simpson 2008 doi:10.1111/j.1556-4029.2008.00852.x;
# De Greef et al. 2006 doi:10.1016/j.forsciint.2006.02.034). Vault landmarks use VAULT_MM.
DEPTH = {'glabella': 5.6, 'nasion': 6.5, 'rhinion': 3.0, 'pogonion': 11.0, 'menton': 7.5, 'zygion': 7.0}


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------------------------------------------------------------------- inputs
def load_skull():
    parts = json.loads((ROOT / 'src/data/parts.json').read_text())['parts']
    by = {p['id']: p.get('mesh') for p in parts}
    bones = {}
    for bid in SKULL_IDS:
        m = trimesh.load(ROOT / 'public/meshes' / by[bid], force='mesh')
        v = np.asarray(m.vertices, dtype=np.float64)
        bones[bid] = trimesh.Trimesh(np.c_[-v[:, 0], v[:, 2], v[:, 1]], np.asarray(m.faces), process=False)
    return bones


def load_makehuman():
    V, groups, g = [], {}, None
    for line in BASE_OBJ.open():
        if line.startswith('v '):
            V.append([float(x) * 100.0 for x in line.split()[1:4]])  # dm -> mm
        elif line.startswith('g '):
            g = line.split()[1]
        elif line.startswith('f '):
            groups.setdefault(g, []).append([int(t.split('/')[0]) - 1 for t in line.split()[1:]])
    V = np.asarray(V)
    body = np.asarray(groups['body'])
    keep = V[body].min(axis=1)[:, 1] > 400.0
    keep &= np.abs(V[body][:, :, 0]).max(axis=1) < 182.0
    quads = body[keep]
    # Oral-cavity lining: faces inside the mouth facing its centre.
    fc = V[quads].mean(axis=1)
    fn = np.cross(V[quads[:, 2]] - V[quads[:, 0]], V[quads[:, 3]] - V[quads[:, 1]])
    oral = np.array([0.0, 665.0, 82.0])
    inside = (fc[:, 1] > 622) & (fc[:, 1] < 705) & (np.abs(fc[:, 0]) < 38) & (fc[:, 2] > 45) & (fc[:, 2] < 150)
    inside &= np.einsum('ij,ij->i', fn, fc - oral) < 0
    quads = quads[~inside]
    # Keep the largest connected piece (drops any stray inner shell).
    used = np.unique(quads)
    remap = -np.ones(len(V), dtype=np.int64)
    remap[used] = np.arange(len(used))
    quads = remap[quads]
    P = V[used].copy()
    e = np.vstack([quads[:, [0, 1]], quads[:, [1, 2]], quads[:, [2, 3]], quads[:, [3, 0]]])
    A = sp.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(P), len(P)))
    n, lab = sp.csgraph.connected_components(A, directed=False)
    big = np.bincount(lab).argmax()
    fq = lab[quads[:, 0]] == big
    quads = quads[fq]
    used = np.unique(quads)
    remap = -np.ones(len(P), dtype=np.int64)
    remap[used] = np.arange(len(used))
    quads, P = remap[quads], P[used]
    eyes = {s: V[np.unique(np.asarray(groups[f'helper-{s}-eye']))] for s in 'lr'}
    lashes = {s: (V[np.unique(np.asarray(groups[f'helper-{s}-eyelashes-1']))], V[np.unique(np.asarray(groups[f'helper-{s}-eyelashes-2']))]) for s in 'lr'}
    return P, quads, eyes, lashes


# ---------------------------------------------------------------------------------------------------------------------- eyelids
def close_eyes(P, eyes, lashes):
    """Draw the upper lids down to the lower lids over the globe. Returns new positions and a lash-line weight per vertex."""
    P = P.copy()
    lash = np.zeros(len(P))
    for s in 'lr':
        E = eyes[s]
        c = E.mean(axis=0)
        r = float(np.linalg.norm(E - c, axis=1).max())
        lower, upper = lashes[s]

        def margin(L):
            # Lash roots: the lash vertices nearest the globe, a quadratic y(u) along the lid.
            d = np.linalg.norm(L - c, axis=1)
            roots = L[d < np.percentile(d, 45)]
            return np.polyfit(roots[:, 0] - c[0], roots[:, 1], 2)

        cu, cl = margin(upper), margin(lower)
        u = P[:, 0] - c[0]
        yu, yl = np.polyval(cu, u), np.polyval(cl, u)
        ym = yl + 0.32 * (yu - yl)  # the closed lid line: a little below the equator of the aperture
        rr = r + 1.6

        def zs(x, y):
            return c[2] + np.sqrt(np.maximum(rr * rr - (x - c[0]) ** 2 - (y - c[1]) ** 2, 0.0))

        near = (np.abs(u) < 21.0) & (P[:, 2] > c[2] - 2.0) & (np.linalg.norm(P - c, axis=1) < r + 11.0)
        wx = 1.0 - smoothstep(13.0, 20.0, np.abs(u))
        y, z = P[:, 1].copy(), P[:, 2].copy()
        # Upper lid (margin → crease 10 mm above): slides down, most at the margin.
        up = near & (y >= yu)
        t = np.clip((y - yu) / 10.0, 0, 1)
        w = (1 - smoothstep(0, 1, t)) * wx
        ny = np.where(up, y + (ym - yu) * w, y)
        # Lower lid (margin → 6 mm below): rises a little to meet it.
        lo = near & (y <= yl)
        t2 = np.clip((yl - y) / 6.0, 0, 1)
        w2 = (1 - smoothstep(0, 1, t2)) * wx
        ny = np.where(lo, y + (ym - yl) * w2, ny)
        # Inside the aperture (the lid margins and the conjunctival fold): onto the lid line, tucked in.
        ap = near & (y < yu) & (y > yl)
        ny = np.where(ap, ym * wx + y * (1 - wx), ny)
        # Depth: the moved lid keeps its offset over the (closed-lid) sphere.
        wz = np.where(up, w, np.where(lo, w2, np.where(ap, wx, 0.0)))
        base_old = zs(P[:, 0], y)
        base_new = zs(P[:, 0], ny)
        off = np.where(ap, -0.7, np.clip(z - base_old, -1.0, 6.0))
        nz = np.where(near, z * (1 - wz) + (base_new + off) * wz, z)
        P[:, 1], P[:, 2] = ny, nz
        lash = np.maximum(lash, np.where(near, wx * np.exp(-((ny - ym) / 1.2) ** 2) * (P[:, 2] > c[2] + r * 0.6), 0.0))
    return P, lash


# -------------------------------------------------------------------------------------------------------------------- landmarks
def skull_landmarks(bones):
    allv = np.vstack([b.vertices for b in bones.values()])
    fr = bones['g-frontal-bone'].vertices
    nas = np.vstack([bones['g-left-nasal-bone'].vertices, bones['g-right-nasal-bone'].vertices])
    md = bones['g-mandible'].vertices
    mid = lambda X, w=3.0: X[np.abs(X[:, 0]) < w]
    L = {}
    L['vertex'] = allv[allv[:, 1].argmax()]
    L['opisthocranion'] = mid(allv, 5)[mid(allv, 5)[:, 2].argmin()]
    # nasion: the top of the nasal bones (the frontonasal suture), on the midline
    top = nas[(nas[:, 1] > nas[:, 1].max() - 2.0)]
    L['nasion'] = top[np.abs(top[:, 0]).argmin()]
    # glabella: the front of the frontal bone 18 mm above the nasion (this skull has no prominent brow ridge to pick)
    g = mid(fr)
    g = g[np.abs(g[:, 1] - (L['nasion'][1] + 18.0)) < 2.0]
    L['glabella'] = g[g[:, 2].argmax()]
    L['rhinion'] = nas[nas[:, 1].argmin()]
    p = mid(md, 4)
    p = p[p[:, 1] < -135]
    L['pogonion'] = p[p[:, 2].argmax()]
    L['menton'] = md[md[:, 1].argmin()]
    for s, sg in (('l', 1), ('r', -1)):
        zy = bones[f'g-{"left" if s == "l" else "right"}-zygomatic-bone'].vertices
        L[f'zygion_{s}'] = zy[(sg * zy[:, 0]).argmax()]
        pa = bones[f'g-{"left" if s == "l" else "right"}-parietal-bone'].vertices
        L[f'euryon_{s}'] = pa[(sg * pa[:, 0]).argmax()]
    return L


def skin_targets(L):
    ax = {'vertex': (0, 1, 0), 'opisthocranion': (0, 0, -1), 'glabella': (0, 0, 1), 'nasion': (0, 0, 1), 'rhinion': (0, 0.35, 1), 'pogonion': (0, -0.2, 1),
          'menton': (0, -1, 0.25), 'zygion_l': (1, 0, 0), 'zygion_r': (-1, 0, 0), 'euryon_l': (1, 0, 0), 'euryon_r': (-1, 0, 0)}
    T = {}
    for k, p in L.items():
        d = np.asarray(ax[k], dtype=np.float64)
        d /= np.linalg.norm(d)
        depth = DEPTH.get(k.split('_')[0], VAULT_MM)
        T[k] = p + d * depth
    return T


def makehuman_landmarks(P):
    mid = P[np.abs(P[:, 0]) < 1.2]
    band = lambda X, a, b: X[(X[:, 1] > a) & (X[:, 1] < b)]
    L = {}
    L['vertex'] = P[P[:, 1].argmax()]
    o = mid[mid[:, 1] > 700]
    L['opisthocranion'] = o[o[:, 2].argmin()]
    n = band(mid, 726, 746)
    n = n[n[:, 2] > 140]
    L['nasion'] = n[n[:, 2].argmin()]
    g = mid[np.abs(mid[:, 1] - (L['nasion'][1] + 15.5)) < 2.0]
    L['glabella'] = g[g[:, 2].argmax()]
    # rhinion: where the atlas's (long) nasal bones end, 70 % of the way from the nasion to the subnasale
    sn = band(mid, 672, 684)
    sn_y = sn[sn[:, 2] > 140][:, 1].mean()
    ry = L['nasion'][1] - 0.70 * (L['nasion'][1] - sn_y)
    r = mid[np.abs(mid[:, 1] - ry) < 2.0]
    L['rhinion'] = r[r[:, 2].argmax()]
    p = band(mid, 628, 652)
    p = p[p[:, 2] > 120]
    L['pogonion'] = p[p[:, 2].argmax()]
    m = mid[(mid[:, 2] > 95) & (mid[:, 1] > 590)]
    L['menton'] = m[m[:, 1].argmin()]
    for s, sg in (('l', 1), ('r', -1)):
        z = band(P, 700, 722)
        z = z[(z[:, 2] > 60) & (z[:, 2] < 85)]
        L[f'zygion_{s}'] = z[(sg * z[:, 0]).argmax()]
        e = P[P[:, 1] > 770]
        L[f'euryon_{s}'] = e[(sg * e[:, 0]).argmax()]
    return L


# Which axes of a landmark are defined (a vertex has no defined antero-posterior place, an euryon only its width).
AXES = {'vertex': (1, 1, 0), 'opisthocranion': (1, 0, 1), 'euryon_l': (1, 0, 0), 'euryon_r': (1, 0, 0), 'zygion_l': (1, 0, 0), 'zygion_r': (1, 0, 0),
        'rhinion': (1, 0.5, 1)}


def fit_affine(src, dst, wts=None):
    """Pitch (rotation about x) + per-axis scale + translation, by a grid over the pitch: no shear, the face keeps its proportions."""
    best = None
    c = src.mean(0)
    for a in np.radians(np.arange(-20, 20.25, 0.25)):
        Rx = np.array([[1, 0, 0], [0, math.cos(a), -math.sin(a)], [0, math.sin(a), math.cos(a)]])
        X = (src - c) @ Rx.T
        s, t, err = np.zeros(3), np.zeros(3), 0.0
        for i in range(3):
            w = np.ones(len(X)) if wts is None else wts[:, i]
            A = np.c_[X[:, i], np.ones(len(X))]
            (s[i], t[i]), *_ = np.linalg.lstsq(A * w[:, None], dst[:, i] * w, rcond=None)
            err += np.sum((w * (A @ np.array([s[i], t[i]]) - dst[:, i])) ** 2)
        if best is None or err < best[0]:
            best = (err, Rx, s, t, a)
    _, Rx, s, t, a = best
    L = Rx.T * s  # row-vector form: (X - c) @ Rx.T * s + t
    M = np.vstack([L, t - c @ L])
    print(f'pitch {math.degrees(a):.2f} deg, scale {s.round(3)}')
    return M  # 4x3


def rbf_warp(X, src, res, sigma=38.0):
    K = np.exp(-np.square(np.linalg.norm(src[:, None] - src[None], axis=2)) / (2 * sigma * sigma))
    W = np.linalg.solve(K + 1e-6 * np.eye(len(src)), res)
    Kx = np.exp(-np.square(np.linalg.norm(X[:, None] - src[None], axis=2)) / (2 * sigma * sigma))
    return X + Kx @ W


# ---------------------------------------------------------------------------------------------------------------------- radial
class Radial:
    """Outer bone radius per direction from the head centre (2° bins), dilated envelope for the temporal fossa."""

    def __init__(self, pts, centre, nT=180, nP=90):
        self.c, self.nT, self.nP = centre, nT, nP
        v = pts - centre
        r = np.linalg.norm(v, axis=1)
        phi = np.arccos(np.clip(v[:, 1] / r, -1, 1))
        th = np.mod(np.arctan2(v[:, 0], v[:, 2]), 2 * np.pi)
        j = np.minimum(nP - 1, (phi / np.pi * nP).astype(int))
        k = np.minimum(nT - 1, (th / (2 * np.pi) * nT).astype(int))
        R = np.zeros((nP, nT))
        np.maximum.at(R, (j, k), r)
        # fill empty bins from neighbours
        for _ in range(60):
            empty = R == 0
            if not empty.any():
                break
            pad = np.pad(R, ((1, 1), (0, 0)), mode='edge')
            nb = np.stack([pad[:-2], pad[2:], np.roll(R, 1, 1), np.roll(R, -1, 1)])
            cnt = (nb > 0).sum(0)
            R = np.where(empty & (cnt > 0), nb.sum(0) / np.maximum(cnt, 1), R)
        self.R = R
        self.env = self._blur(self._dilate(R, 4), 3)

    def _dilate(self, A, rad):
        o = A.copy()
        for dj in range(-rad, rad + 1):
            pad = np.pad(A, ((rad, rad), (0, 0)), mode='edge')[rad + dj:rad + dj + A.shape[0]]
            for dk in range(-rad, rad + 1):
                o = np.maximum(o, np.roll(pad, dk, 1))
        return o

    def _blur(self, A, it):
        for _ in range(it):
            pad = np.pad(A, ((1, 1), (0, 0)), mode='edge')
            A = (4 * A + pad[:-2] + pad[2:] + np.roll(A, 1, 1) + np.roll(A, -1, 1)) / 8
        return A

    def sample(self, field, dirs):
        phi = np.arccos(np.clip(dirs[:, 1], -1, 1))
        th = np.mod(np.arctan2(dirs[:, 0], dirs[:, 2]), 2 * np.pi)
        jf = np.clip(phi / np.pi * self.nP - 0.5, 0, self.nP - 1.001)
        kf = th / (2 * np.pi) * self.nT - 0.5
        j0 = np.floor(jf).astype(int)
        k0 = np.floor(kf).astype(int)
        fj, fk = jf - j0, kf - k0
        k0m, k1m = k0 % self.nT, (k0 + 1) % self.nT
        j1 = np.minimum(j0 + 1, self.nP - 1)
        return field[j0, k0m] * (1 - fj) * (1 - fk) + field[j1, k0m] * fj * (1 - fk) + field[j0, k1m] * (1 - fj) * fk + field[j1, k1m] * fj * fk


def vault_weight(d):
    """1 over the cranial vault (forehead above the brows, parietal, occiput above the inion), 0 over the face, ears and neck."""
    up = d[:, 1]
    front = d[:, 2]
    w = smoothstep(-0.32, -0.02, up)  # above the ears / inion level
    w *= 1 - smoothstep(0.55, 0.8, front) * (1 - smoothstep(0.05, 0.32, up))  # not the brow ridge and the face below it
    return w


# ------------------------------------------------------------------------------------------------------------------- topology
def adjacency(n, quads):
    e = np.vstack([quads[:, [0, 1]], quads[:, [1, 2]], quads[:, [2, 3]], quads[:, [3, 0]]])
    A = sp.coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), shape=(n, n)).tocsr()
    A.data[:] = 1
    deg = np.asarray(A.sum(1)).ravel()
    return sp.diags(1 / np.maximum(deg, 1)) @ A


def smooth_scalar(x, Lm, it=6, lam=0.5):
    for _ in range(it):
        x = (1 - lam) * x + lam * (Lm @ x)
    return x


def catmull_clark(nV, quads):
    """One Catmull-Clark step as a sparse operator S (new = S @ old) and the new quads. Boundary edges use the cubic B-spline rule."""
    nF = len(quads)
    he = np.stack([quads, np.roll(quads, -1, axis=1)], axis=2).reshape(-1, 2)  # (4nF, 2) in face order
    key = np.sort(he, axis=1)
    E, inv, cnt = np.unique(key, axis=0, return_inverse=True, return_counts=True)
    inv = inv.ravel()
    nE = len(E)
    fid = np.repeat(np.arange(nF), 4)
    Mf = sp.coo_matrix((np.full(4 * nF, 0.25), (fid, quads.ravel())), shape=(nF, nV)).tocsr()
    bnd = cnt == 1
    # edge points
    rows, cols, vals = [], [], []
    ia = np.arange(nE)
    w_end = np.where(bnd, 0.5, 0.25)
    rows += [ia, ia]
    cols += [E[:, 0], E[:, 1]]
    vals += [w_end, w_end]
    Me_v = sp.coo_matrix((np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))), shape=(nE, nV)).tocsr()
    ef = sp.coo_matrix((np.where(bnd[inv], 0.0, 0.25), (inv, fid)), shape=(nE, nF)).tocsr()
    Se = Me_v + ef @ Mf
    # vertex points
    vb = np.zeros(nV, dtype=bool)
    vb[E[bnd].ravel()] = True
    val = np.bincount(E.ravel(), minlength=nV).astype(np.float64)  # valence = incident edges
    nf = np.bincount(quads.ravel(), minlength=nV).astype(np.float64)
    # F: average of adjacent face points
    VF = sp.coo_matrix((np.ones(4 * nF), (quads.ravel(), fid)), shape=(nV, nF)).tocsr()
    VF = sp.diags(1 / np.maximum(nf, 1)) @ VF
    # R: average of incident edge midpoints = 0.5 P + 0.5 avg(neighbours)
    VN = sp.coo_matrix((np.ones(2 * nE), (np.r_[E[:, 0], E[:, 1]], np.r_[E[:, 1], E[:, 0]])), shape=(nV, nV)).tocsr()
    VNavg = sp.diags(1 / np.maximum(val, 1)) @ VN
    I = sp.identity(nV, format='csr')
    n = np.maximum(val, 3)
    Sint = sp.diags(1 / n) @ (VF @ Mf) + sp.diags(2 / n) @ (0.5 * I + 0.5 * VNavg) + sp.diags((n - 3) / n) @ I
    # boundary vertices: 3/4 P + 1/8 (two boundary neighbours)
    be = E[bnd]
    BN = sp.coo_matrix((np.ones(2 * len(be)), (np.r_[be[:, 0], be[:, 1]], np.r_[be[:, 1], be[:, 0]])), shape=(nV, nV)).tocsr()
    Sb = 0.75 * I + 0.125 * BN
    Dv = sp.diags(vb.astype(float))
    Sv = Dv @ Sb + (I - Dv) @ Sint
    S = sp.vstack([Sv, Se, Mf @ sp.identity(nV)]).tocsr()
    eid = inv.reshape(nF, 4)  # edge k joins quad[k] and quad[k+1]
    f = nV + nE + np.arange(nF)
    v = quads
    e = nV + eid
    nq = np.concatenate([
        np.stack([v[:, 0], e[:, 0], f, e[:, 3]], 1),
        np.stack([v[:, 1], e[:, 1], f, e[:, 0]], 1),
        np.stack([v[:, 2], e[:, 2], f, e[:, 1]], 1),
        np.stack([v[:, 3], e[:, 3], f, e[:, 2]], 1),
    ])
    return S, nq


# -------------------------------------------------------------------------------------------------------------------- guard
def vertex_normals(P, quads):
    tris = np.r_[quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]]
    m = trimesh.Trimesh(P, tris, process=False)
    return np.asarray(m.vertex_normals)


def guard(P, quads, bone_tree, bone_pts, need, Lm, iters=8):
    for _ in range(iters):
        d, i = bone_tree.query(P)
        nrm = vertex_normals(P, quads)
        # outward: away from the nearest bone point
        out = P - bone_pts[i]
        out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-6)
        sgn = np.sign(np.einsum('ij,ij->i', nrm, out))
        deficit = np.maximum(0.0, need(P) - d)
        if deficit.max() < 0.05:
            break
        push = np.maximum(deficit, smooth_scalar(deficit, Lm, 3))
        P = P + nrm * (push * np.where(sgn < 0, -1, 1))[:, None]
    return P


# ---------------------------------------------------------------------------------------------------------------------- masks
def masks(R):
    """Per-vertex masks from the rest (MakeHuman) positions, 0..1."""
    x, y, z = R[:, 0], R[:, 1], R[:, 2]
    ax = np.abs(x)
    az = np.degrees(np.abs(np.arctan2(x, z - 55.0)))  # 0 = face, 180 = back of the head
    # hairline height by azimuth (temple recess, sideburn, around the ear, nape)
    A = [0, 30, 55, 70, 80, 86, 92, 100, 112, 125, 150, 180]
    H = [801, 799, 792, 784, 770, 722, 722, 750, 748, 735, 704, 690]
    h = np.interp(az, A, H)
    hair = np.clip((y - h) / 12.0, -1, 1) * 0.5 + 0.5
    ear = smoothstep(71.5, 76.0, ax) * smoothstep(688, 698, y) * (1 - smoothstep(744, 752, y)) * smoothstep(-5, 5, z) * (1 - smoothstep(66, 74, z))
    hair = hair * (1 - ear)
    # eyebrows: an arc over each orbit
    u = (ax - 13.0) / 36.0
    yb = 746.5 + 6.0 * np.sin(np.pi * np.clip(u, 0, 1) * 0.85) - 3.0 * np.clip(u - 0.7, 0, 1) * 3
    half = 3.6 - 1.8 * np.clip(u, 0, 1)
    brow = (1 - smoothstep(half * 0.6, half * 1.25, np.abs(y - yb))) * smoothstep(-0.05, 0.08, u) * (1 - smoothstep(0.9, 1.05, u)) * smoothstep(118, 130, z)
    # lips (vermilion): upper and lower, tapering to the corners
    stom = 669.5
    wl = 24.0
    taper = 1 - np.clip(ax / wl, 0, 1) ** 2
    up_lip = (y > stom) & (y < stom + 7.5 * taper + 0.2)
    lo_lip = (y < stom) & (y > stom - 9.0 * taper - 0.2)
    lips = ((up_lip | lo_lip) & (z > 135)).astype(float) * (1 - smoothstep(wl - 3, wl, ax))
    # T-zone oil
    oil = smoothstep(752, 770, y) * (1 - smoothstep(800, 812, y)) * (1 - smoothstep(25, 45, az))
    oil = np.maximum(oil, (1 - smoothstep(9, 16, ax)) * smoothstep(682, 690, y) * (1 - smoothstep(730, 740, y)) * smoothstep(140, 150, z))
    oil = np.maximum(oil, 0.6 * (1 - smoothstep(10, 22, ax)) * smoothstep(626, 634, y) * (1 - smoothstep(650, 656, y)) * smoothstep(135, 142, z))
    # redness: cheeks, nose, ears, lids
    red = np.exp(-(((ax - 44) / 18) ** 2 + ((y - 704) / 16) ** 2)) * smoothstep(100, 125, z) * 0.8
    red = np.maximum(red, np.exp(-((ax / 11) ** 2 + ((y - 694) / 12) ** 2)) * smoothstep(150, 160, z))
    red = np.maximum(red, ear * 0.85)
    # beard shadow (shaved male): jaw, upper lip, chin, under the jaw
    beard = (1 - smoothstep(684, 694, y + 0.15 * np.clip(az - 40, 0, 60))) * smoothstep(604, 620, y) * (1 - smoothstep(70, 92, az))
    beard *= 1 - smoothstep(0.0, 0.5, lips)
    beard *= 1 - (1 - smoothstep(14, 20, ax)) * smoothstep(676, 682, y)  # not on the nose base
    beard *= 1 - smoothstep(60, 70, np.maximum(0, 80 - az) * 0 + az) * 0  # keep in front of the ear
    return dict(hair=hair, brow=brow, lips=lips, oil=oil, red=red, beard=beard, ear=ear)


# ---------------------------------------------------------------------------------------------------------------------- main
def main():
    bones = load_skull()
    bone_pts = np.vstack([np.vstack([b.vertices, trimesh.sample.sample_surface(b, 40000, seed=7)[0]]) for b in bones.values()])
    tree = cKDTree(bone_pts)
    box_min, box_max = bone_pts.min(0), bone_pts.max(0)
    size = box_max - box_min
    centre = np.array([(box_min[0] + box_max[0]) / 2, box_min[1] + size[1] * 0.62, box_min[2] + size[2] * 0.5])

    P0, quads, eyes, lashes = load_makehuman()
    P0, lash = close_eyes(P0, eyes, lashes)
    rest = P0.copy()

    # 3. landmark affine + RBF
    SL = skull_landmarks(bones)
    ST = skin_targets(SL)
    ML = makehuman_landmarks(P0)
    keys = list(ST)
    src = np.array([ML[k] for k in keys])
    dst = np.array([ST[k] for k in keys])
    wts = np.array([AXES.get(k, (1, 1, 1)) for k in keys], dtype=np.float64)
    M = fit_affine(src, dst, wts)
    aff = lambda X: np.c_[X, np.ones(len(X))] @ M
    res = (dst - aff(src)) * (wts > 0.75)
    print('affine scale (col norms):', np.linalg.norm(M[:3], axis=1).round(3), ' landmark residuals mm:', dict(zip(keys, np.linalg.norm(res, axis=1).round(1))))
    P = rbf_warp(aff(P0), aff(src), res)

    # 4. vault: outer table + 7.25 mm (temporal fossa filled by the envelope)
    rad = Radial(bone_pts, centre)
    Lm = adjacency(len(P), quads)
    v = P - centre
    r = np.linalg.norm(v, axis=1)
    d = v / r[:, None]
    Rb = rad.sample(rad.R, d)
    Renv = rad.sample(rad.env, d)
    target = np.maximum(Rb, Renv - 2.0) + VAULT_MM
    w = vault_weight(d) * smoothstep(-0.5, -0.2, d[:, 1])
    delta = smooth_scalar(w * (target - r), Lm, 10)
    P = centre + d * (r + delta)[:, None]

    # 5. guard: regional minimum depth
    def need(X):
        dd = (X - centre) / np.linalg.norm(X - centre, axis=1, keepdims=True)
        wv = vault_weight(dd)
        dorsum = (np.abs(X[:, 0] - centre[0]) < 9) & (X[:, 2] > 60) & (X[:, 1] > -95) & (X[:, 1] < -40)
        return np.where(dorsum, 2.2, 3.0 * (1 - wv) + 6.6 * wv)

    P = guard(P, quads, tree, bone_pts, need, Lm)

    # 6. subdivision ×2 (fitted and rest positions together)
    attrs = np.c_[rest, lash]
    for _ in range(2):
        S, quads = catmull_clark(len(P), quads)
        P = S @ P
        attrs = S @ attrs
    Lm = adjacency(len(P), quads)
    P = guard(P, quads, tree, bone_pts, need, Lm, iters=12)
    rest, lash = attrs[:, :3], np.clip(attrs[:, 3] * 1.6, 0, 1)
    tris = np.r_[quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]].astype(np.uint32)
    # outward winding check
    nrm = vertex_normals(P, quads)
    if np.mean(np.einsum('ij,ij->i', nrm, P - centre) > 0) < 0.5:
        tris = tris[:, [0, 2, 1]]
    m = masks(rest)

    # skin landmarks for the PhD tools (scene mm): nearest skin vertex to the transformed MakeHuman landmark
    def skin_pt(p_rest):
        return P[np.linalg.norm(rest - p_rest, axis=1).argmin()].round(2).tolist()

    lm_rest = makehuman_landmarks(rest)
    landmarks = {k: skin_pt(v) for k, v in lm_rest.items()}
    for s, sg in (('l', 1), ('r', -1)):
        ec = eyes[s].mean(0)
        landmarks[f'canthus_lat_{s}'] = skin_pt(ec + np.array([sg * 16.5, -1.0, 6.0]))
        landmarks[f'tragus_{s}'] = skin_pt(np.array([sg * 74.0, 716.0, 50.0]))
    inion = SL['opisthocranion'].copy()
    oc = bones['g-occipital-bone'].vertices
    mo = oc[(np.abs(oc[:, 0]) < 4) & (oc[:, 1] < SL['opisthocranion'][1] - 10)]
    inion = mo[mo[:, 2].argmin()]
    landmarks['inion'] = (inion + np.array([0, 0, -VAULT_MM])).round(2).tolist()
    landmarks['bone'] = {k: v.round(2).tolist() for k, v in SL.items()}
    landmarks['bone']['inion'] = inion.round(2).tolist()

    # 8. write: quantised positions (uint16 over the box), uint32 index, two RGBA8 mask attributes (B.a = AO, baked by head_ao.mjs)
    OUT.mkdir(parents=True, exist_ok=True)
    lo, hi = P.min(0), P.max(0)
    q = np.round((P - lo) / (hi - lo) * 65535).astype(np.uint16)
    u8 = lambda a: np.round(np.clip(a, 0, 1) * 255).astype(np.uint8)
    A = np.stack([u8(m['hair']), u8(m['brow']), u8(m['lips']), u8(m['oil'])], 1)
    B = np.stack([u8(m['red']), u8(m['beard']), u8(lash), np.full(len(P), 255, np.uint8)], 1)
    blobs = [('position', q.tobytes()), ('index', tris.ravel().tobytes()), ('maskA', A.tobytes()), ('maskB', B.tobytes())]
    off, layout, data = 0, {}, b''
    for name, b in blobs:
        layout[name] = [off, len(b)]
        data += b
        off += len(b)
        pad = (-off) % 4
        data += b'\0' * pad
        off += pad
    (OUT / 'head.bin').write_bytes(data)
    meta = {
        'source': 'MakeHuman/MPFB2 base mesh (CC0 1.0), fitted by pipeline/tools/head_fit.py',
        'vertices': int(len(P)), 'triangles': int(len(tris)), 'boxMin': lo.round(4).tolist(), 'boxMax': hi.round(4).tolist(), 'layout': layout,
        'centre': centre.round(3).tolist(), 'vaultMm': VAULT_MM, 'landmarks': landmarks,
    }
    (OUT / 'head.json').write_text(json.dumps(meta, indent=1))
    print(f'head: {len(P)} vertices, {len(tris)} triangles, {len(data) / 1e6:.2f} MB')


if __name__ == '__main__':
    sys.exit(main())
