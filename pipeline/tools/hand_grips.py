#!/usr/bin/env python3
"""
Grip solver (RL-C1): for every instrument, the finger pose and the instrument's place in the hand that make a surgeon's grip.

    pipeline/.venv/bin/python pipeline/tools/hand_grips.py [out.json] [--only name,...]

Reads public/or/hands/right-hand.{json,bin} and src/or/hands3d/instruments.json, and writes src/or/hands3d/grips.json.
The solver is a bounded least squares over 25 joint angles (thumb 3 + 1 + 1, every finger flexion x3 and abduction) and the
instrument's pose in the hand (6). Terms: fingertip pads touch the instrument (signed distance 0) at the heights a
surgeon uses; no skin vertex goes inside the instrument; fingers do not go inside each other; joints stay in their
anatomical range and near a natural resting grip. The left hand is the mirror of the right one at run time.
"""
import json
import os
import sys

import numpy as np
from scipy.optimize import least_squares
from scipy.spatial.transform import Rotation as Rot

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
HAND = os.path.join(ROOT, 'public/or/hands')
INST = os.path.join(ROOT, 'src/or/hands3d/instruments.json')


# ── Hand ────────────────────────────────────────────────────────────────

class Hand:
    def __init__(self):
        meta = json.load(open(os.path.join(HAND, 'right-hand.json')))
        raw = open(os.path.join(HAND, 'right-hand.bin'), 'rb').read()
        L = meta['layout']

        def arr(key, dt, shape):
            o, n = L[key]
            return np.frombuffer(raw, dtype=dt, count=n, offset=o).reshape(shape)

        n = meta['verts']
        self.P = arr('position', '<f4', (n, 3)).astype(float)
        self.si = arr('skinIndex', np.uint8, (n, 4)).astype(int)
        self.sw = arr('skinWeight', np.uint8, (n, 4)).astype(float) / 255
        self.tris = arr('index', '<u2', (-1, 3)).astype(int)
        self.bones = meta['bones']
        self.names = [b['name'] for b in self.bones]
        self.idx = {n: i for i, n in enumerate(self.names)}
        self.parent = [self.idx[b['parent']] if b['parent'] else -1 for b in self.bones]
        self.head = np.array([b['head'] for b in self.bones])
        self.pads = {k: np.array(v) for k, v in meta['pads'].items()}
        self.radius = np.array([b['radius'] for b in self.bones])
        self.tail = np.array([b['tail'] for b in self.bones])

    def pose(self, ang):
        """ang: dict bone -> list of angles. Returns skinned vertices and joint heads / tails (world)."""
        nb = len(self.bones)
        Rw = np.zeros((nb, 3, 3))
        Hw = np.zeros((nb, 3))
        for i, b in enumerate(self.bones):
            Rl = np.eye(3)
            a = ang.get(b['name'])
            if a is not None:
                flex, abd, twist = (list(a) + [0, 0, 0])[:3]
                Rl = (Rot.from_rotvec(np.array(b['abd']) * abd) * Rot.from_rotvec(np.array(b['flex']) * flex) * Rot.from_rotvec(np.array(b['dir']) * twist)).as_matrix()
            p = self.parent[i]
            if p < 0:
                Rw[i], Hw[i] = Rl, self.head[i]
            else:
                Rw[i] = Rw[p] @ Rl
                Hw[i] = Hw[p] + Rw[p] @ (self.head[i] - self.head[p])
        rel = self.P[:, None, :] - self.head[self.si]  # n,4,3
        pos = Hw[self.si] + np.einsum('nkij,nkj->nki', Rw[self.si], rel)
        V = (pos * self.sw[:, :, None]).sum(1)
        T = Hw + np.einsum('nij,nj->ni', Rw, self.tail - self.head)
        return V, Hw, T, Rw


FINGERS = ['index', 'middle', 'ring', 'pinky']
# Parameter layout: (bone, number of angles) in order; each angle entry = (bone, slot, lo, hi)
LIMITS = []
for bone, slot, lo, hi in [('thumb1', 0, -0.5, 1.1), ('thumb1', 1, -0.7, 0.9), ('thumb1', 2, -1.0, 1.0), ('thumb2', 0, -0.2, 1.1), ('thumb3', 0, -0.3, 1.3)]:
    LIMITS.append((bone, slot, lo, hi))
for f in FINGERS:
    LIMITS += [(f + '1', 0, -0.35, 1.55), (f + '1', 1, -0.35, 0.35), (f + '2', 0, 0.0, 1.9), (f + '3', 0, -0.1, 1.4)]
NJ = len(LIMITS)
LO = np.array([l[2] for l in LIMITS])
HI = np.array([l[3] for l in LIMITS])


def angles(q):
    ang = {}
    for (bone, slot, _, _), v in zip(LIMITS, q):
        ang.setdefault(bone, [0.0, 0.0, 0.0])[slot] = v
    return ang


def prior(table):
    q = np.zeros(NJ)
    for i, (bone, slot, _, _) in enumerate(LIMITS):
        q[i] = table.get((bone, slot), 0.0)
    return q


# A relaxed pencil-like hand: the fingers curl progressively from index to little finger.
REST = {('thumb1', 0): 0.25, ('thumb1', 1): 0.1, ('thumb2', 0): 0.3, ('thumb3', 0): 0.1,
        ('index1', 0): 0.55, ('index2', 0): 0.7, ('index3', 0): 0.2,
        ('middle1', 0): 0.8, ('middle2', 0): 0.9, ('middle3', 0): 0.35,
        ('ring1', 0): 1.0, ('ring2', 0): 1.1, ('ring3', 0): 0.5,
        ('pinky1', 0): 1.1, ('pinky2', 0): 1.1, ('pinky3', 0): 0.5}


# ── Instrument SDF ───────────────────────────────────────────────────────

def seg_sdf(p, a, b, r0, r1):
    ab = b - a
    t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
    c = a + t[:, None] * ab
    return np.linalg.norm(p - c, axis=1) - (r0 + (r1 - r0) * t)


def posed_segs(inst, state):
    """Segments of an instrument; the arms of a forceps open about their pivot by `state['open']` (0 = squeezed)."""
    out = []
    piv = np.array(inst.get('pivot', [0, 0, 0]))
    ang = inst.get('open', 0) * state.get('open', 0)
    for s in inst['segs']:
        a, b = np.array(s[0:3], float), np.array(s[3:6], float)
        if len(s) > 9 and ang:
            sign = -1.0 if s[9] == 'L' else 1.0
            R = Rot.from_rotvec([0, 0, sign * ang]).as_matrix()
            a, b = piv + R @ (a - piv), piv + R @ (b - piv)
        out.append((a, b, s[6], s[7]))
    return out


def sdf(segs, p):
    d = np.full(len(p), 1e9)
    for a, b, r0, r1 in segs:
        d = np.minimum(d, seg_sdf(p, a, b, r0, r1))
    return d


# ── Grips ────────────────────────────────────────────────────────────────
# Contact terms: (pad, height above the grip point along the shaft, sdf wanted at the pad, weight)
# kinds: tool direction u (tip -> tail) and the grip point, in the right hand's frame (+X distal, +Y dorsal, +Z ulnar).
U = lambda *v: np.array(v) / np.linalg.norm(v)
KINDS = {
    'pencil': dict(
        u=U(-0.62, 0.55, -0.56), p=np.array([112.0, -42.0, -26.0]),
        contacts=[('thumb', 0.0, 0.0, 6), ('index', 0.0, 0.0, 6), ('middleSide', -7.0, 0.0, 4), ('web', 62.0, 0.0, 1.6)],
        opp=[('thumb', 'index', -0.35)],
    ),
    'pinch': dict(
        u=U(-0.55, 0.62, -0.56), p=np.array([115.0, -42.0, -26.0]),
        contacts=[('thumb', 0.0, 0.0, 6), ('index', 0.0, 0.0, 6), ('middleSide', -6.0, 0.0, 3), ('web', 62.0, 0.0, 1.2)],
        opp=[('thumb', 'index', -0.5)],
    ),
    'scalpel': dict(
        u=U(-0.66, 0.5, -0.56), p=np.array([112.0, -42.0, -26.0]),
        contacts=[('thumb', 0.0, 0.0, 6), ('index', 0.0, 0.0, 6), ('middleSide', -8.0, 0.0, 4), ('web', 60.0, 0.0, 1.6)],
        opp=[('thumb', 'index', -0.5)],
    ),
    'bipolar': dict(
        u=U(-0.62, 0.55, -0.56), p=np.array([112.0, -42.0, -26.0]),
        contacts=[('thumb', 0.0, 0.0, 6), ('index', 0.0, 0.0, 6), ('middleSide', -7.0, 0.0, 3), ('web', 62.0, 0.0, 1.4)],
        opp=[('thumb', 'index', -0.6)],
    ),
    'suction': dict(
        u=U(-0.62, 0.55, -0.56), p=np.array([108.0, -40.0, -26.0]),
        contacts=[('thumb', -2.0, 0.0, 5), ('middleSide', -2.0, 0.0, 4), ('web', 52.0, 0.0, 1.4)],
        opp=[('thumb', 'middleSide', -0.5)],
    ),
    # Hammer / power grip: the handle lies across the palm, the fingers wrap it side by side (the index nearest the tip),
    # the thumb closes over the index.
    'handle': dict(
        u=U(-0.45, 0.25, 0.86), p=np.array([72.0, -30.0, 0.0]), wu=2.0, wp=0.02,
        contacts=[('thumb', -16.0, 0.0, 4), ('index', -27.0, 0.0, 5), ('middle', -9.0, 0.0, 5), ('ring', 9.0, 0.0, 5), ('pinky', 27.0, 0.0, 5), ('palm', 0.0, 0.0, 1.5)],
        opp=[('thumb', 'middle', -0.3)],
    ),
}


class Solver:
    def __init__(self, hand, inst, kind, state):
        self.h, self.inst, self.k = hand, inst, KINDS[kind]
        self.state = state
        self.segs = posed_segs(inst, state)
        self.gy = inst['gy']
        self.extra = None  # per-state extra contact (suction vent)

    def tool_pose(self, x):
        R = Rot.from_rotvec(x[NJ:NJ + 3]).as_matrix()
        grip = x[NJ + 3:NJ + 6]
        return R, grip - R @ np.array([0, self.gy, 0])

    def to_tool(self, pts, R, t):
        return (pts - t) @ R  # inverse of  x_hand = R x_tool + t

    def residual(self, x, q0, detail=False):
        h = self.h
        V, Hw, T, _ = h.pose(angles(x[:NJ]))
        R, t = self.tool_pose(x)
        Vt = self.to_tool(V, R, t)
        d = sdf(self.segs, Vt)
        res = []
        pen = np.minimum(d + 0.25, 0.0)
        res.append(pen * 10.0)  # penetration
        # Pads touch the instrument.
        rad = {}
        for pad, dy, want, w in self.k['contacts']:
            c = V[h.pads[pad]].mean(0)
            ct = self.to_tool(c[None], R, t)[0]
            dd = sdf(self.segs, ct[None])[0]
            res.append([(dd - want) * w])
            res.append([(ct[1] - (self.gy + dy)) * 0.5 * w * 0.25])
            rv = ct[[0, 2]]
            rad[pad] = rv / (np.linalg.norm(rv) + 1e-9)
        for a, b, target in self.k['opp']:
            res.append([(float(rad[a] @ rad[b]) - target) * 6.0])
        if self.extra:
            res.append(self.extra(V, R, t, self))
        # Instrument direction and place in the hand (a surgeon's habit).
        u = R @ np.array([0, 1.0, 0])
        res.append((u - self.k['u']) * self.k.get('wu', 4.0))
        res.append((x[NJ + 3:NJ + 6] - self.k['p']) * self.k.get('wp', 0.04))
        # Fingers do not go through each other.
        res.append(self.finger_overlap(Hw, T))
        res.append((x[:NJ] - q0) * 0.7)
        if detail:
            return V, d, Vt, R, t
        return np.concatenate([np.atleast_1d(np.asarray(r, float)) for r in res])

    def finger_overlap(self, Hw, T):
        h = self.h
        chains = {f: [h.idx[f + '1'], h.idx[f + '2'], h.idx[f + '3']] for f in FINGERS}
        chains['thumb'] = [h.idx['thumb2'], h.idx['thumb3']]
        out = []
        names = list(chains)
        for ai in range(len(names)):
            for bi in range(ai + 1, len(names)):
                if names[ai] == 'thumb' or names[bi] == 'thumb':
                    # the thumb only meets the index and the middle finger
                    other = names[bi] if names[ai] == 'thumb' else names[ai]
                    if other not in ('index', 'middle'):
                        continue
                for i in chains[names[ai]]:
                    for j in chains[names[bi]]:
                        d = seg_seg(Hw[i], T[i], Hw[j], T[j])
                        out.append(max(0.0, h.radius[i] + h.radius[j] - 2.4 - d) * 3.0)
        return np.array(out)


def seg_seg(p1, q1, p2, q2):
    d1, d2, r = q1 - p1, q2 - p2, p1 - p2
    a, e, f = d1 @ d1, d2 @ d2, d2 @ r
    c, b = d1 @ r, d1 @ d2
    den = a * e - b * b
    s = np.clip((b * f - c * e) / den, 0, 1) if den > 1e-9 else 0.0
    t = (b * s + f) / e
    if t < 0:
        t, s = 0.0, np.clip(-c / a, 0, 1)
    elif t > 1:
        t, s = 1.0, np.clip((b - c) / a, 0, 1)
    return float(np.linalg.norm((p1 + d1 * s) - (p2 + d2 * t)))


def solve(hand, inst, kind, state, start=None, extra=None, tries=6, seed=1):
    S = Solver(hand, inst, kind, state)
    S.extra = extra
    q0 = prior(REST)
    rng = np.random.default_rng(seed)
    best = None
    ru = Rot.align_vectors([S.k['u']], [[0, 1, 0]])[0].as_rotvec()
    for k in range(tries):
        if start is not None and k == 0:
            x0 = start.copy()
        else:
            x0 = np.concatenate([np.clip(q0 + rng.normal(0, 0.12 * (k > 0), NJ), LO, HI), ru + rng.normal(0, 0.1 * (k > 0), 3), S.k['p'] + rng.normal(0, 4 * (k > 0), 3)])
        lo = np.concatenate([LO, -np.pi * np.ones(3), S.k['p'] - 70])
        hi = np.concatenate([HI, np.pi * np.ones(3), S.k['p'] + 70])
        r = least_squares(S.residual, x0, args=(q0,), bounds=(lo, hi), max_nfev=110, x_scale=1.0)
        if best is None or r.cost < best.cost:
            best = r
    return S, best


def report(S, r):
    V, d, Vt, R, t = S.residual(r.x, prior(REST), detail=True)
    pads = {}
    for pad, dy, want, w in S.k['contacts']:
        c = S.to_tool(V[S.h.pads[pad]].mean(0)[None], R, t)
        pads[pad] = [round(float(sdf(S.segs, c)[0]), 2), round(float(c[0, 1]), 1)]
    return {'penetrationMm': round(float(max(0.0, -d.min())), 3), 'vertsInside': int((d < -0.3).sum()), 'pads': pads, 'cost': round(float(r.cost), 3)}


def pack(S, r):
    ang = angles(r.x[:NJ])
    h = S.h
    q = {}
    for b in h.names:
        if b in ang:
            f, a, tw = ang[b]
            b_ = h.bones[h.idx[b]]
            Rm = Rot.from_rotvec(np.array(b_['abd']) * a) * Rot.from_rotvec(np.array(b_['flex']) * f) * Rot.from_rotvec(np.array(b_['dir']) * tw)
            q[b] = [round(float(v), 5) for v in Rm.as_quat()]
    R, t = S.tool_pose(r.x)
    return {'bones': q, 'tool': {'pos': [round(float(v), 3) for v in t], 'quat': [round(float(v), 5) for v in Rot.from_matrix(R).as_quat()]}, 'angles': {b: [round(float(v), 3) for v in a] for b, a in ang.items()}}


def vent_term(open_mm):
    """Suction: the index pad sits on the vent hole (closed) or hovers open_mm above it."""
    def f(V, R, t, S):
        c = S.to_tool(V[S.h.pads['index']].mean(0)[None], R, t)[0]
        vent = np.array(S.inst['vent'])
        # outward normal of the shaft at the vent: from the nearest axis point
        n = np.array([0, 0.28, 1.0])
        n /= np.linalg.norm(n)
        return (c - (vent + n * open_mm)) * 4.0
    return f


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    only = None
    if '--only' in sys.argv:
        only = sys.argv[sys.argv.index('--only') + 1].split(',')
        args = [a for a in args if a != sys.argv[sys.argv.index('--only') + 1]]
    out = args[0] if args else os.path.join(ROOT, 'src/or/hands3d/grips.json')
    hand = Hand()
    insts = {k: v for k, v in json.load(open(INST)).items() if not k.startswith('_')}
    result = json.load(open(out)) if (only and os.path.exists(out)) else {}
    for name, inst in insts.items():
        if only and name not in only:
            continue
        kind = inst['grip']
        if kind == 'suction':
            Sa, ra = solve(hand, inst, kind, {}, extra=vent_term(0.0))
            Sb, rb = solve(hand, inst, kind, {}, start=ra.x, extra=vent_term(9.0), tries=2)
            result[name] = {'kind': kind, 'gy': inst['gy'], 'states': {'closed': {**pack(Sa, ra), 'metrics': report(Sa, ra)}, 'open': {**pack(Sb, rb), 'metrics': report(Sb, rb)}}}
        elif kind == 'bipolar':
            Sa, ra = solve(hand, inst, kind, {'open': 0.0})
            Sb, rb = solve(hand, inst, kind, {'open': 1.0}, start=ra.x, tries=2)
            result[name] = {'kind': kind, 'gy': inst['gy'], 'states': {'closed': {**pack(Sa, ra), 'metrics': report(Sa, ra)}, 'open': {**pack(Sb, rb), 'metrics': report(Sb, rb)}}}
        else:
            Sa, ra = solve(hand, inst, kind, {})
            result[name] = {'kind': kind, 'gy': inst['gy'], 'states': {'hold': {**pack(Sa, ra), 'metrics': report(Sa, ra)}}}
        for st, v in result[name]['states'].items():
            print(f"{name:11s} {st:6s}", v['metrics'])
    with open(out, 'w') as fh:
        json.dump(result, fh, separators=(',', ':'))


if __name__ == '__main__':
    main()
