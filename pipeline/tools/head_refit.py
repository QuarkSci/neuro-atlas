#!/usr/bin/env python3
"""
RL-B3: the patient's face brought to sourced soft-tissue depths, and the neck skin over the superficial veins.

  pipeline/.venv/bin/python pipeline/tools/head_refit.py          # writes public/or/head/head-b3.{bin,json}
  node pipeline/tools/head_ao.mjs head-b3                          # bakes ambient occlusion into it

Starts from `head_fit.fit()` (same topology, same cranial vault, so every site on the vault keeps its place) and adds three steps:
  1. Depth: bony landmarks of the atlas skull -> skin at the 2023 T-Table means (Stephan et al. 2023, doi:10.1007/s00414-023-03087-x, CC BY 4.0,
     Table 3, total weighted means), along the direction the depth is defined in. A Laplacian deformation carries the face along smoothly.
  2. Mouth: the two lip margins meet (the fit left a gap one could look through) and the slit is stitched.
  3. Neck: the external and anterior jugular veins lay up to 12 mm outside the skin: the creased neck is smoothed and lifted over them.
The displacement is one smooth field (bi-Laplacian, zero on the vault and the body), so lids, ears and pores of the fit are carried along.
"""
from __future__ import annotations

import json
import sys

import numpy as np
import scipy.sparse as sp
import scipy.sparse.linalg
import trimesh
from scipy.spatial import cKDTree

import head_fit as hf

# 2023 T-Table (adults), mm: total weighted mean, weighted s.
T_TABLE = {
    'op': (6.0, 2.0), 'v': (5.0, 1.5), 'g': (5.5, 1.0), 'n': (6.0, 1.5), 'mn': (4.5, 1.5), 'rhi': (3.0, 1.0), 'ss': (13.5, 3.5), 'pr': (12.0, 3.0),
    'id': (13.5, 3.0), 'sm': (11.0, 2.0), 'pg': (11.0, 2.5), 'gn': (7.5, 2.5), 'me': (7.0, 2.5), 'mso': (7.0, 2.0), 'mio': (6.5, 3.0), 'go': (12.5, 6.0),
    'zy': (7.5, 3.0), 'mr': (19.5, 5.0), 'mmb': (11.0, 4.0),
}
# The vault is left alone (surgical sites and the operative field are planned on it): reported, not fitted.
REPORT_ONLY = {'op', 'v'}
# The orbital rim of this skull lies far behind the globe; at the plain mean the cheek under the eye caves in, so it gets the mean + 1 SD.
TARGET = {'mio': 9.5}
VEINS = ('external-jugular', 'anterior-jugular', 'glossopharyngeal')


def section(mesh, axis, at):
    n = np.zeros(3)
    n[axis] = 1
    seg = trimesh.intersections.mesh_plane(mesh, n, n * at)
    return np.vstack([seg[:, 0] * (1 - t) + seg[:, 1] * t for t in np.linspace(0, 1, 7)])  # sampled along every segment


def bony_landmarks(bones):
    """name -> (bone point, outward unit direction along which the depth is read). Midline points from the midsagittal section."""
    fr, nas, md = bones['g-frontal-bone'], trimesh.util.concatenate([bones['g-left-nasal-bone'], bones['g-right-nasal-bone']]), bones['g-mandible']
    mx = trimesh.util.concatenate([bones['g-left-maxilla'], bones['g-right-maxilla']])
    unit = lambda v: np.asarray(v, float) / np.linalg.norm(v)
    allv = np.vstack([b.vertices for b in bones.values()])
    L = {}
    L['v'] = (allv[allv[:, 1].argmax()], unit((0, 1, 0)))
    m = allv[np.abs(allv[:, 0]) < 5]
    L['op'] = (m[m[:, 2].argmin()], unit((0, 0, -1)))
    f = section(fr, 0, 0.5)
    ns = np.vstack([section(nas, 0, x) for x in (-1.0, 0.5, 1.5)])
    front = lambda X, y, w=2.0: X[np.abs(X[:, 1] - y) < w][X[np.abs(X[:, 1] - y) < w][:, 2].argmax()]
    n = front(f, ns[:, 1].max())
    L['n'] = (n, unit((0, 0, 1)))

    def normal(X, y, h=7.0):  # outward normal of the front profile, in the sagittal plane
        a, b = front(X, y + h), front(X, y - h)
        t = a - b
        return unit((0, -t[2], t[1]))

    g = front(f, n[1] + 14.0)
    L['g'] = (g, normal(f, g[1]))
    rhi = ns[ns[:, 1] < ns[:, 1].min() + 2.0]
    rhi = rhi[rhi[:, 2].argmax()]
    mn = front(ns, 0.5 * (n[1] + rhi[1]))
    d = unit((0, -(n - rhi)[2], (n - rhi)[1]))
    L['mn'], L['rhi'] = (mn, d), (rhi, d)
    a = np.vstack([section(mx, 0, x) for x in (-1.0, 1.0)])
    a = a[a[:, 1] < -100]
    L['pr'] = (front(a, a[:, 1].min() + 1.5), unit((0, 0, 1)))
    ys = np.arange(-116, -109, 0.5)
    prof = np.array([front(a, y, 1.0) for y in ys])
    L['ss'] = (prof[prof[:, 2].argmin()], unit((0, 0, 1)))
    c = section(md, 0, 0.5)
    L['id'] = (front(c, c[:, 1].max() - 1.5), unit((0, 0, 1)))
    ys = np.arange(c[:, 1].min() + 8, c[:, 1].max() - 6, 0.5)
    prof = np.array([front(c, y, 1.0) for y in ys])
    L['pg'] = (front(c, c[:, 1].min() + 6.0), unit((0, 0, 1)))
    k = np.abs(prof[:, 1] - 0.5 * (L['id'][0][1] + L['pg'][0][1])).argmin()
    L['sm'] = (prof[k], unit((0, 0, 1)))
    L['me'] = (c[c[:, 1].argmin()], unit((0, -1, 0)))
    q = c @ unit((0, -1, 1))
    L['gn'] = (c[q.argmax()], unit((0, -1, 1)))
    for s, sg in (('l', 1), ('r', -1)):
        side = 'left' if sg > 0 else 'right'
        zy, mxs = bones[f'g-{side}-zygomatic-bone'], bones[f'g-{side}-maxilla']
        te = bones[f'g-{side}-temporal-bone']
        arch = np.vstack([zy.vertices, te.vertices[te.vertices[:, 2] > 5]])
        arch = arch[(arch[:, 1] > -80) & (arch[:, 1] < -55)]
        L[f'zy_{s}'] = (arch[(sg * arch[:, 0]).argmax()], unit((sg, 0, 0)))
        o = section(fr, 0, sg * 26.0)
        o = o[o[:, 2] > 40]
        o = o[o[:, 1] < o[:, 1].min() + 3.0]
        L[f'mso_{s}'] = (o[o[:, 2].argmax()], unit((0, 0, 1)))
        i = np.vstack([section(b, 0, sg * 26.0) for b in (zy, mxs) if b.bounds[0][0] < sg * 26.0 < b.bounds[1][0]])
        i = i[(i[:, 1] < -58) & (i[:, 1] > -95)]
        i = i[i[:, 2] > i[:, 2].max() - 6.0]  # the rim, not the orbital floor behind it
        L[f'mio_{s}'] = (i[i[:, 1].argmax()], unit((0, 0, 1)))
        h = trimesh.sample.sample_surface(md, 60000, seed=5)[0]
        h = h[sg * h[:, 0] > 15]
        go = h[(h @ unit((0, -1, -1))).argmax()]
        L[f'go_{s}'] = (go, unit((sg, 0, 0)))
        me = L['me'][0]
        b = h[(np.abs(h[:, 2] - 0.5 * (go[2] + me[2])) < 4)]
        b = b[np.abs(b[:, 1] - 0.5 * (b[:, 1].min() + b[:, 1].max())) < 5]
        assert len(b), 'mandibular body not found'
        L[f'mmb_{s}'] = (b[(sg * b[:, 0]).argmax()], unit((sg, 0, 0)))
        r = h[(np.abs(h[:, 1] + 110.0) < 4) & (h[:, 2] < 12)]
        L[f'mr_{s}'] = (r[(sg * r[:, 0]).argmax()], unit((sg, 0, 0)))
    return L


def depths(P, tris, L):
    """Skin point and depth of every landmark along its direction (the outermost hit within 60 mm)."""
    m = trimesh.Trimesh(P, tris, process=False)
    out = {}
    for k, (p, d) in L.items():
        loc = m.ray.intersects_location([p], [d])[0]
        t = (loc - p) @ d if len(loc) else np.array([])
        t = t[(t > 0) & (t < 60)]
        out[k] = (float(t.max()), p + d * t.max()) if len(t) else (None, None)
    return out


def mouth_loop(tris, P):
    e = np.vstack([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]]).astype(np.int64)
    u, inv, c = np.unique(np.sort(e, 1), axis=0, return_inverse=True, return_counts=True)
    nxt = {a: b for a, b in e[c[inv.ravel()] == 1]}
    seen = set()
    for a in list(nxt):
        loop = []
        while a not in seen and a in nxt:
            seen.add(a)
            loop.append(a)
            a = nxt[a]
        if len(loop) > 20 and P[loop][:, 1].min() > -180:
            return np.array(loop)
    raise RuntimeError('no mouth opening')


def lip_arcs(loop, P):
    """The opening split at its corners: (upper, lower) vertex runs, both left corner -> right corner."""
    x = P[loop][:, 0]
    i, j = int(x.argmax()), int(x.argmin())
    loop = np.roll(loop, -i)
    j = (j - i) % len(loop)
    a, b = loop[: j + 1], np.r_[loop[j:], loop[:1]][::-1]
    return (a, b) if P[a][:, 1].mean() > P[b][:, 1].mean() else (b, a)


def along(arc, P):
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P[arc], axis=0), axis=1))]
    return s / s[-1]


def solve(Lap2, n, idx, vec, wt, zero, w0=1.0):
    """Smooth displacement field: min |L D|^2 + w |D - vec|^2 on idx + w0 |D|^2 on `zero`."""
    w = np.full(n, 1e-7)
    w[zero] = w0
    rhs = np.zeros((n, 3))
    np.add.at(rhs, idx, vec * wt[:, None])
    np.add.at(w, idx, wt)
    lu = sp.linalg.splu((Lap2 + sp.diags(w)).tocsc())
    return np.column_stack([lu.solve(rhs[:, k]) for k in range(3)])


def refit(f):
    P, quads, tris = f['P'].copy(), f['quads'], f['tris'].astype(np.int64)
    n = len(P)
    A = hf.adjacency(n, quads)
    Lg = sp.identity(n, format='csr') - A
    Lap2 = (Lg.T @ Lg).tocsc()
    L = bony_landmarks(f['bones'])
    before = depths(P, tris, L)

    # 3a. The neck of the fit is creased where it was pushed out in bins: diffuse it (only there).
    w = (1 - hf.smoothstep(-168, -140, P[:, 1])) * hf.smoothstep(-270, -235, P[:, 1])
    chin = np.array([0, -150, 25.0])
    w *= hf.smoothstep(38, 60, np.linalg.norm(P - chin, axis=1))
    for _ in range(260):
        P += (0.6 * w)[:, None] * (A @ P - P)

    dirs = (P - f['centre']) / np.linalg.norm(P - f['centre'], axis=1, keepdims=True)
    # The vault down to the brows stays exactly; the body too.
    zero = (P[:, 1] > 2) | ((hf.vault_weight(dirs) > 0.35) & (P[:, 2] < 45) & (P[:, 1] > -34)) | (P[:, 1] < -262)

    ves = []
    for b, sysname in vessels_named():
        if any(v in b for v in VEINS):
            ves.append(sysname)
    ves = np.vstack(ves)
    ves = ves[(ves[:, 1] > -262) & (ves[:, 1] < -100)]

    loop = mouth_loop(tris, P)
    up, lo = lip_arcs(loop, P)
    # Facial bone points, and the skin they may lift: not the eye sockets' inner shells (they line the orbit, nobody sees them).
    bone = np.vstack([trimesh.sample.sample_surface(b, 30000, seed=7)[0] for b in f['bones'].values()])
    bone = bone[(bone[:, 1] < 0) & (bone[:, 2] > -20)]
    nr = np.asarray(trimesh.Trimesh(f['rest'], tris[:, [0, 1, 2]], process=False).vertex_normals)
    outer = np.ones(n, dtype=bool)
    # Closed lids stay where they are: 15-19 mm in front of the lateral orbital rim already.
    lids, P0 = np.zeros(n, dtype=bool), P.copy()
    for E in hf.load_makehuman()[2].values():
        c = E.mean(axis=0)
        v = c - f['rest']
        dist = np.linalg.norm(v, axis=1)
        lids |= dist < np.linalg.norm(E - c, axis=1).max() + 5
        outer &= ~((dist < np.linalg.norm(E - c, axis=1).max() + 5) & (np.einsum('ij,ij->i', v, nr) > 0))
    # Nor the lining of the nostrils and the lips: a ray along the normal would run into the head again.
    seen = np.where(outer & ~zero & (P[:, 1] > -175) & (cKDTree(bone).query(P)[0] < 14))[0]
    mesh = trimesh.Trimesh(P, tris, process=False)
    vn = np.asarray(mesh.vertex_normals)[seen]
    outer = seen[~mesh.ray.intersects_any(P[seen] + 0.4 * vn, vn)]
    tip = outer[np.abs(P[outer, 0]) < 3]
    tip = tip[np.abs(f['rest'][tip, 1] - 694) < 8]
    tip = tip[np.argsort(-P[tip, 2])[:9]]
    for it in range(8):
        idx, vec, wt = [], [], []

        def add(i, v, w):
            idx.append(i), vec.append(v), wt.append(w)

        tree = cKDTree(P)
        now = depths(P, tris, L)
        for k, (dep, q) in now.items():
            key = k.split('_')[0]
            if key in REPORT_ONLY or dep is None:
                continue
            e = TARGET.get(key, T_TABLE[key][0]) - dep
            d, near = tree.query(q, k=5)
            for i in near:
                add(i, L[k][1] * e, 1.0)
        # Lips closed: the margins meet on the mean line, 1 mm further in at the middle of the slit.
        su, sl = along(up, P), along(lo, P)
        pu = np.column_stack([np.interp(sl, su, P[up][:, c]) for c in range(3)])
        pl = np.column_stack([np.interp(su, sl, P[lo][:, c]) for c in range(3)])
        for i, q in zip(up, pl):
            add(i, 0.5 * (q - P[i]), 1.0)
        for i, q in zip(lo, pu):
            add(i, 0.5 * (q - P[i]), 1.0)
        # Veins of the neck: 2.2 mm of skin, fat and platysma over them.
        nrm = np.asarray(trimesh.Trimesh(P, tris, process=False).vertex_normals)
        _, i = tree.query(ves)
        need = np.einsum('ij,ij->i', ves - P[i], nrm[i]) + 2.2
        worst = np.zeros(n)
        np.maximum.at(worst, i, need)
        hit = np.where(worst > 0)[0]
        print(f'  pass {it}: {len(hit)} skin points over a vein move, max {worst.max():.1f} mm')
        for i in hit:
            add(i, nrm[i] * worst[i] * 1.1, 0.3)
        # Bone under the face: at least 2.4 mm of soft tissue everywhere, not only at the landmarks.
        gap, i = cKDTree(P[outer]).query(bone)
        i = outer[i]
        need = np.where(gap < 7.0, np.minimum(np.einsum('ij,ij->i', bone - P[i], nrm[i]) + 2.4, 2.5), 0.0)
        worst = np.zeros(n)
        np.maximum.at(worst, i, need)
        hit = np.where(worst > 0.1)[0]
        print(f'          {len(hit)} skin points too close to bone, max {worst.max():.1f} mm')
        for i in hit:
            add(i, nrm[i] * worst[i], 0.15)
        for i in np.where(lids)[0]:
            add(i, P0[i] - P[i], 0.5)
        # Nose: bone says nothing about the cartilage; the tip stands 5 mm beyond the rhinion skin (a straight, average nose).
        rz = now['rhi'][1][2] + (T_TABLE['rhi'][0] - now['rhi'][0])
        for i in tip:
            add(i, np.array([0, 0, rz + 5.0 - P[tip, 2].max()]), 0.5)
        D = solve(Lap2, n, np.array(idx), np.array(vec), np.array(wt), zero)
        P = P + D
    # Stitch the slit: a strip between the two margins.
    strip = []
    i = j = 0
    su, sl = along(up, P), along(lo, P)
    while i < len(up) - 1 or j < len(lo) - 1:
        if j == len(lo) - 1 or (i < len(up) - 1 and su[i + 1] <= sl[j + 1]):
            strip.append((up[i], lo[j], up[i + 1]))
            i += 1
        else:
            strip.append((up[i], lo[j], lo[j + 1]))
            j += 1
    strip = np.array([t for t in strip if len(set(t)) == 3])
    # Wind it to face the front.
    c = np.cross(P[strip[:, 1]] - P[strip[:, 0]], P[strip[:, 2]] - P[strip[:, 0]])
    flip = c[:, 2] < 0
    strip[flip] = strip[flip][:, [0, 2, 1]]
    tris = np.vstack([tris, strip])
    return P, tris, L, before, depths(P, tris, L), up, lo


def vessels_named():
    parts = json.loads((hf.ROOT / 'src/data/parts.json').read_text())['parts']
    for p in parts:
        if any(v in p['id'] for v in VEINS) and p.get('mesh') and (hf.ROOT / 'public/meshes' / p['mesh']).exists():
            v = np.asarray(trimesh.load(hf.ROOT / 'public/meshes' / p['mesh'], force='mesh').vertices)
            yield p['id'], np.c_[-v[:, 0], v[:, 2], v[:, 1]]


def lip_mask(R, up, lo):
    """Vermilion in the rest frame, measured from the real lip line: Cupid's bow, fuller lower lip, soft border."""
    half = max(np.abs(R[up][:, 0]).max(), np.abs(R[lo][:, 0]).max())
    ax = np.abs(R[:, 0])
    u = np.clip(ax / half, 0, 1)
    # The line where the lips meet, as a smooth curve of the distance from the midline. Near the midline both margins of the mesh roll
    # inwards (up to 14 mm along the frenulum), so only their lateral parts count, with the visible contact point at the midline.
    arc = np.vstack([R[up], R[lo]])
    side = arc[np.abs(arc[:, 0]) > 11]
    contact = R[lo][:, 1].max()
    cx, cy = np.r_[np.abs(side[:, 0]) / half, np.zeros(20)], np.r_[side[:, 1], np.full(20, contact)]
    yu = yl = np.polyval(np.polyfit(cx, cy, 2), u)
    h_up = 9.0 * (1 - u**1.7) * (1 - 0.2 * np.exp(-((ax / 3.0) ** 2))) + 0.1
    h_lo = 10.5 * (1 - u**2.4) + 0.1
    y = R[:, 1]
    mid = 0.5 * (yu + yl)
    t = np.where(y > mid, (y - yu) / np.maximum(h_up, 0.3), (yl - y) / np.maximum(h_lo, 0.3))
    return (1 - hf.smoothstep(0.82, 1.08, t)) * (1 - hf.smoothstep(half - 2.0, half + 1.0, ax)) * (R[:, 2] > 120)


def main():
    f = hf.fit()
    P, tris, L, before, after, up, lo = refit(f)
    m = dict(f['masks'])
    m['lips'] = lip_mask(f['rest'], up, lo)
    # Skin landmarks move with their vertices.
    old = cKDTree(f['P'])
    lm = {k: (v if k == 'bone' or k == 'inion' else P[old.query(v)[1]].round(2).tolist()) for k, v in f['landmarks'].items()}
    tissue = []
    for k in L:
        mean, sd = T_TABLE[k.split('_')[0]]
        a, b = before[k][0], after[k]
        tissue.append({'id': k, 'bone': L[k][0].round(2).tolist(), 'skin': np.round(b[1], 2).tolist() if b[0] else None, 'mm': b[0] and round(b[0], 1),
                       'beforeMm': a and round(a, 1), 'mean': mean, 'sd': sd, 'fitted': k.split('_')[0] not in REPORT_ONLY})
        print(f"{k:6s} before {a and round(a, 1)}  after {b[0] and round(b[0], 1)}  table {mean} ± {sd}")
    hf.write(hf.OUT, 'head-b3', P, tris.astype(np.uint32), m, f['lash'], lm, f['centre'],
             'MakeHuman/MPFB2 base mesh (CC0 1.0), fitted by pipeline/tools/head_fit.py + head_refit.py', {'tissue': tissue})


if __name__ == '__main__':
    sys.exit(main())
