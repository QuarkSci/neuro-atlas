#!/usr/bin/env python3
"""
Surgeon's gloved hand (RL-C1) from the MakeHuman base mesh (CC0 1.0, see docs/research/hand-assets.md).

    pipeline/.venv/bin/python pipeline/tools/surgeon_hand.py [data/raw/makehuman] [public/or/hands]

Cuts the right hand and the distal forearm out of base.obj, puts it in a hand frame (millimetres), subdivides it once
(Catmull-Clark, skin weights with it), and writes right-hand.json + right-hand.bin. The left hand is its mirror, made
at run time. Frame: origin = wrist joint, +X towards the middle finger, +Y dorsal, +Z = X x Y (ulnar on a right hand).
"""
import json
import os
import sys

import numpy as np
from scipy import sparse

HAND_LENGTH_MM = 185.0  # wrist joint to middle fingertip: an adult hand that wears a size 7.5 glove
FOREARM_MM = 92.0  # mesh kept proximal of the wrist joint; the glove cuff and gown sleeve cover its end
SIDES = {'index': (2, 1), 'middle': (3, 2), 'ring': (4, 3), 'pinky': (5, 4)}


def load(src):
    skel = json.load(open(os.path.join(src, 'default.mhskel')))
    weights = json.load(open(os.path.join(src, 'default_weights.mhw')))['weights']
    verts, faces, group = [], [], None
    for line in open(os.path.join(src, 'base.obj')):
        if line.startswith('v '):
            verts.append([float(x) for x in line.split()[1:4]])
        elif line.startswith('g '):
            group = line.split()[1]
        elif line.startswith('f ') and group == 'body':
            faces.append([int(t.split('/')[0]) - 1 for t in line.split()[1:]])
    return skel, weights, np.array(verts), faces


# Our skeleton: (name, MakeHuman bones merged into it, parent)
def bone_table():
    t = [('forearm', ['lowerarm01.R', 'lowerarm02.R'], None), ('wrist', ['wrist.R'], 'forearm')]
    for i in (1, 2, 3):
        t.append((f'thumb{i}', [f'finger1-{i}.R'], 'wrist' if i == 1 else f'thumb{i - 1}'))
    for name, (f, m) in SIDES.items():
        t.append((f'{name}0', [f'metacarpal{m}.R'], 'wrist'))
        for i in (1, 2, 3):
            t.append((f'{name}{i}', [f'finger{f}-{i}.R'], f'{name}{i - 1}'))
    return t


def catmull_clark(nv, quads):
    """One subdivision step as a sparse stencil matrix (new vertices x old) plus the new quads."""
    edges = {}
    for fi, q in enumerate(quads):
        for k in range(4):
            e = tuple(sorted((q[k], q[(k + 1) % 4])))
            edges.setdefault(e, []).append(fi)
    elist = list(edges)
    eidx = {e: i for i, e in enumerate(elist)}
    nf, ne = len(quads), len(elist)
    vfaces = [[] for _ in range(nv)]
    vedges = [[] for _ in range(nv)]
    for fi, q in enumerate(quads):
        for v in q:
            vfaces[v].append(fi)
    for e in elist:
        vedges[e[0]].append(e)
        vedges[e[1]].append(e)
    rows, cols, vals = [], [], []

    def add(r, c, v):
        rows.append(r)
        cols.append(c)
        vals.append(v)

    # Order: old vertices, face points, edge points.
    face_at = lambda fi: nv + fi
    edge_at = lambda ei: nv + nf + ei
    for fi, q in enumerate(quads):
        for v in q:
            add(face_at(fi), v, 0.25)
    for e, fs in edges.items():
        r = edge_at(eidx[e])
        if len(fs) == 2:
            for v in e:
                add(r, v, 0.25)
            for fi in fs:
                for v in quads[fi]:
                    add(r, v, 0.25 * 0.25)
        else:
            for v in e:
                add(r, v, 0.5)
    for v in range(nv):
        boundary = [e for e in vedges[v] if len(edges[e]) != 2]
        n = len(vedges[v])
        if boundary:
            add(v, v, 0.75)
            for e in boundary:
                add(v, e[0] if e[1] == v else e[1], 0.25 / len(boundary))
        elif n:
            # (F + 2R + (n-3)P) / n
            for fi in vfaces[v]:
                for u in quads[fi]:
                    add(v, u, 0.25 / (len(vfaces[v]) * n))
            for e in vedges[v]:
                for u in e:
                    add(v, u, 2 * 0.5 / (n * n))
            add(v, v, (n - 3) / n)
        else:
            add(v, v, 1.0)
    S = sparse.csr_matrix((vals, (rows, cols)), shape=(nv + nf + ne, nv))
    out = []
    for fi, q in enumerate(quads):
        for k in range(4):
            e1 = edge_at(eidx[tuple(sorted((q[k], q[(k + 1) % 4])))])
            e0 = edge_at(eidx[tuple(sorted((q[k - 1], q[k])))])
            out.append([q[k], e1, face_at(fi), e0])
    return S, out


def unit(v):
    return v / np.linalg.norm(v)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else 'data/raw/makehuman'
    out = sys.argv[2] if len(sys.argv) > 2 else 'public/or/hands'
    skel, weights, V, faces = load(src)
    joint = lambda n: V[skel['joints'][n]].mean(0)
    head = lambda b: joint(skel['bones'][b]['head'])
    tail = lambda b: joint(skel['bones'][b]['tail'])
    table = bone_table()
    names = [t[0] for t in table]
    W = np.zeros((len(V), len(table)))
    for bi, (_, mh, _) in enumerate(table):
        for b in mh:
            for vi, w in weights.get(b, []):
                W[vi, bi] += w

    # Hand frame.
    wr = head('wrist.R')
    X = unit(head('finger3-1.R') - wr)
    palm = np.cross(head('finger2-1.R') - wr, head('finger5-1.R') - wr)
    palm = unit(palm if np.dot(palm, head('finger1-3.R') - wr) > 0 else -palm)  # the thumb sits on the palmar side
    Y = unit(-palm - X * np.dot(-palm, X))
    Z = np.cross(X, Y)
    R = np.stack([X, Y, Z])

    keep = W.sum(1) > 0.5
    tip_len = np.dot(tail('finger3-3.R') - wr, X)
    along = (V - wr) @ X
    scale = HAND_LENGTH_MM / (along[keep].max() if along[keep].max() > tip_len else tip_len)
    P = ((V - wr) @ R.T) * scale
    quads = [f for f in faces if all(keep[i] and P[i, 0] > -FOREARM_MM - 12 for i in f)]
    used = sorted({i for f in quads for i in f})
    remap = {v: i for i, v in enumerate(used)}
    quads = [[remap[i] for i in f] for f in quads]
    P = P[used]
    W = W[used]
    W /= W.sum(1, keepdims=True)

    S, quads = catmull_clark(len(P), quads)
    P = S @ P
    W = S @ W
    # Flatten the forearm end so the cut is hidden inside the sleeve.
    P[:, 0] = np.maximum(P[:, 0], -FOREARM_MM - 6)

    # Winding: outward normals.
    tris = []
    for q in quads:
        tris.append([q[0], q[1], q[2]])
        tris.append([q[0], q[2], q[3]])
    tris = np.array(tris)
    a, b, c = P[tris[:, 0]], P[tris[:, 1]], P[tris[:, 2]]
    vol = np.einsum('ij,ij->i', a - P.mean(0), np.cross(b - a, c - a)).sum()
    # Mirroring by the frame (determinant) can flip the winding.
    if vol < 0:
        tris = tris[:, ::-1]

    # Bones.
    heads = {}
    tails = {}
    for name, mh, _ in table:
        heads[name] = ((head(mh[0]) - wr) @ R.T) * scale
        tails[name] = ((tail(mh[-1]) - wr) @ R.T) * scale
    # The forearm bone follows the rest arm (the MakeHuman wrist is slightly bent), not the hand's X axis.
    arm = unit(R @ (wr - head('lowerarm02.R')))
    heads['forearm'] = -arm * FOREARM_MM
    tails['forearm'] = np.zeros(3)
    heads['wrist'] = np.zeros(3)

    dom = W.argmax(1)
    bones = []
    dorsal = np.array([0.0, 1.0, 0.0])
    pinky_base = heads['pinky1']
    for name, _, parent in table:
        d = unit(tails[name] - heads[name]) if name != 'wrist' else np.array([1.0, 0, 0])
        if name.startswith('thumb'):
            # The thumb is pronated: its flexion carries the tip towards the base of the little finger.
            f = pinky_base - heads['thumb3']
            f = unit(f - d * np.dot(f, d))
            D = -f
        else:
            D = unit(dorsal - d * np.dot(dorsal, d))
        flex = unit(np.cross(d, -D))
        bones.append({'name': name, 'parent': parent, 'head': heads[name], 'tail': tails[name], 'dir': d, 'dorsal': D, 'flex': flex, 'abd': unit(np.cross(flex, d))})

    # Soft-tissue radius per bone (for finger-against-finger contact).
    for i, bn in enumerate(bones):
        v = P[dom == i]
        h, d = bn['head'], bn['dir']
        L = np.linalg.norm(bn['tail'] - h)
        if len(v):
            t = np.clip((v - h) @ d, 0, L)
            bn['radius'] = float(np.percentile(np.linalg.norm(v - h - t[:, None] * d, axis=1), 40))
        else:
            bn['radius'] = 8.0

    # Pads: palmar skin of each distal phalanx; the index also gets the radial side of its base (where a pen rests).
    def patch(i, lo, hi, direction, r=4.0):
        bn = bones[i]
        h, d = bn['head'], bn['dir']
        t = (P - h) @ d / np.linalg.norm(bn['tail'] - h)
        cand = np.where((dom == i) & (t > lo) & (t < hi))[0]
        best = cand[np.argmax((P[cand] - h) @ direction)]
        return [int(j) for j in cand[np.linalg.norm(P[cand] - P[best], axis=1) < r]]

    pads = {}
    for f, last in (('thumb', 'thumb3'), ('index', 'index3'), ('middle', 'middle3'), ('ring', 'ring3'), ('pinky', 'pinky3')):
        i = names.index(last)
        pads[f] = patch(i, 0.35, 0.9, -bones[i]['dorsal'])
        # The side of the fingertip that faces the thumb (used by the middle finger under a pen).
        side = np.array([0.0, 0.0, -1.0])
        pads[f + 'Side'] = patch(i, 0.25, 0.85, unit(side - bones[i]['dorsal']))
    pads['indexBase'] = patch(names.index('index1'), 0.05, 0.6, unit(np.array([0.0, 0.2, -1.0])), 6)
    pads['web'] = patch(names.index('index0'), 0.55, 1.0, unit(np.array([0.0, 0.3, -1.0])), 7)
    pads['palm'] = patch(names.index('middle0'), 0.35, 0.9, np.array([0.0, -1.0, 0.0]), 8)
    pads['indexMid'] = patch(names.index('index2'), 0.2, 0.8, unit(np.array([0.0, -0.6, -1.0])), 5)

    # Per-vertex shading data: distance along the bone to the nearest joint crease, its strength, fingertip stretch.
    crease = np.zeros((len(P), 3), np.float32)
    jts = [i for i, n in enumerate(names) if n[-1] in '123' and n != 'thumb1']
    for i in jts:
        bn = bones[i]
        rel = P - bn['head']
        s = rel @ bn['dir']
        radial = rel - s[:, None] * bn['dir']
        r = np.linalg.norm(radial, axis=1)
        dors = np.clip(radial @ bn['dorsal'] / np.maximum(r, 1e-6), 0, 1)
        parent = names.index(bn['parent'])
        near = (r < 15) & ((dom == i) | (dom == parent))
        amp = np.where(near, np.exp(-((s / 4.5) ** 2)) * (0.3 + 0.7 * dors), 0)
        take = amp > crease[:, 1]
        crease[take, 0] = s[take]
        crease[take, 1] = amp[take]
    for last in ('thumb3', 'index3', 'middle3', 'ring3', 'pinky3'):
        i = names.index(last)
        bn = bones[i]
        t = (P - bn['head']) @ bn['dir'] / np.linalg.norm(bn['tail'] - bn['head'])
        crease[:, 2] = np.maximum(crease[:, 2], np.where(dom == i, smooth(0.45, 1.0, t), 0))

    # Forearm cross-sections, for the cuff and the sleeve built at run time.
    sections = []
    for x in (-40, -55, -70, -85):
        v = P[np.abs(P[:, 0] - x) < 5]
        lo, hi = v.min(0), v.max(0)
        sections.append({'x': x, 'cy': float((lo[1] + hi[1]) / 2), 'cz': float((lo[2] + hi[2]) / 2), 'ry': float((hi[1] - lo[1]) / 2), 'rz': float((hi[2] - lo[2]) / 2)})

    # Top four influences per vertex.
    order = np.argsort(-W, axis=1)[:, :4]
    vals = np.take_along_axis(W, order, 1)
    vals /= vals.sum(1, keepdims=True)
    vals8 = np.round(vals * 255).astype(np.int32)
    vals8[:, 0] += 255 - vals8.sum(1)

    os.makedirs(out, exist_ok=True)
    blobs = [
        ('position', P.astype('<f4')),
        ('crease', crease.astype('<f4')),
        ('skinIndex', order.astype(np.uint8)),
        ('skinWeight', vals8.astype(np.uint8)),
        ('index', tris.astype('<u2')),
    ]
    layout = {}
    offset = 0
    with open(os.path.join(out, 'right-hand.bin'), 'wb') as fh:
        for key, arr in blobs:
            raw = np.ascontiguousarray(arr).tobytes()
            raw += b'\0' * (-len(raw) % 4)
            layout[key] = [offset, int(arr.size)]
            fh.write(raw)
            offset += len(raw)
    rnd = lambda v: [round(float(x), 4) for x in v]
    meta = {
        'source': 'MakeHuman base mesh hm08 (makehuman/data/3dobjs/base.obj, rigs/default), CC0 1.0 Universal',
        'verts': len(P),
        'tris': len(tris),
        'layout': layout,
        'bones': [{**{k: rnd(v) for k, v in b.items() if k in ('head', 'tail', 'dir', 'dorsal', 'flex', 'abd')}, 'name': b['name'], 'parent': b['parent'], 'radius': round(b['radius'], 2)} for b in bones],
        'pads': pads,
        'sections': sections,
    }
    with open(os.path.join(out, 'right-hand.json'), 'w') as fh:
        json.dump(meta, fh, separators=(',', ':'))
    print(f'verts {len(P)} tris {len(tris)} bin {offset} B scale {scale:.1f} mm/unit')
    for b in bones:
        print(f"  {b['name']:8s} head {np.round(b['head'], 1)} len {np.linalg.norm(b['tail'] - b['head']):.1f} r {b['radius']:.1f}")
    print('sections', sections)


if __name__ == '__main__':
    main()
