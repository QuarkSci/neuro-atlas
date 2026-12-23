#!/usr/bin/env python3
"""
Grip solver (RL-C1): for every instrument, the finger pose and the instrument's place in the hand that make a surgeon's grip.

    pipeline/.venv/bin/python pipeline/tools/hand_grips.py [out.json] [--only name,...]

Reads public/or/hands/right-hand.{json,bin} and src/or/hands3d/instruments.json, and writes src/or/hands3d/grips.json.
Bones and instrument segments also meet as capsules: a thin blade could otherwise run through a finger between two skin vertices.
NOTE: the grips in grips.json were picked from several runs while the terms were tuned (the bipolar one with two extra contact rails per blade
that are not in instruments.json), so a new run gives similar poses, not the same ones. Solve into another file with `--only`, check that
`flatInside` is 0 in every state and look at the hand before replacing a grip.
The solver is a bounded least squares over 25 joint angles (thumb 3 + 1 + 1, every finger flexion x3 and abduction) and the
instrument's pose in the hand (6). Terms: fingertip pads touch the instrument (signed distance 0) at the heights a
surgeon uses; no skin vertex goes inside the instrument; fingers do not go inside each other; joints stay in their
anatomical range and near a natural resting grip. The left hand is the mirror of the right one at run time.
"""
import json
import os
import sys
from multiprocessing import get_context
from types import SimpleNamespace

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

    def light(self, step=5):
        """A thinned copy for the search: the pads in full, every `step`-th vertex of the rest, no forearm."""
        import copy
        h = copy.copy(self)
        keep = np.zeros(len(self.P), bool)
        keep[::step] = True
        keep &= ~((self.si == 0) * (self.sw > 0.3)).any(1)
        for v in self.pads.values():
            keep[v] = True
        new = np.cumsum(keep) - 1
        h.P, h.si, h.sw = self.P[keep], self.si[keep], self.sw[keep]
        h.pads = {k: new[v] for k, v in self.pads.items()}
        return h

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


IDX = {(b, sl): i for i, (b, sl, _, _) in enumerate(LIMITS)}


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


# A natural pen grip (RL-C2): the index lies along the shaft, its joints sharing a gentle curve instead of a hooked tip.
PEN = {**REST, ('index1', 0): 0.72, ('index2', 0): 0.42, ('index3', 0): 0.2, ('middle1', 0): 0.85, ('middle2', 0): 0.75, ('middle3', 0): 0.3}
# Table-knife grip: the index nearly straight on the back of the handle, the others curled round its sides.
KNIFE = {**REST, ('index1', 0): 0.45, ('index2', 0): 0.28, ('index3', 0): 0.12, ('middle1', 0): 0.75, ('middle2', 0): 0.95, ('middle3', 0): 0.4,
         ('ring1', 0): 0.85, ('ring2', 0): 1.15, ('ring3', 0): 0.5, ('pinky1', 0): 0.85, ('pinky2', 0): 1.2, ('pinky3', 0): 0.5}
FIST = {**REST, ('index1', 0): 0.95, ('index2', 0): 1.0, ('index3', 0): 0.5, ('middle1', 0): 1.05, ('middle2', 0): 1.05, ('middle3', 0): 0.55,
        ('ring1', 0): 1.1, ('ring2', 0): 1.05, ('ring3', 0): 0.55, ('pinky1', 0): 1.1, ('pinky2', 0): 1.0, ('pinky3', 0): 0.55}
# Ring-handled instruments: thumb and ring finger through the rings, the index reaching down the shank.
RING = {**REST, ('thumb1', 0): 0.2, ('thumb2', 0): 0.2, ('index1', 0): 0.5, ('index2', 0): 0.5, ('index3', 0): 0.2, ('middle1', 0): 0.75, ('middle2', 0): 0.8, ('middle3', 0): 0.35,
        ('ring1', 0): 0.8, ('ring2', 0): 0.8, ('ring3', 0): 0.35, ('pinky1', 0): 0.85, ('pinky2', 0): 0.85, ('pinky3', 0): 0.4}
# A thick pen (the craniotome): index and middle side by side on the body, bent in every joint; ring and little finger follow them.
THICK = {**REST, ('thumb1', 0): 0.1, ('thumb2', 0): 0.35, ('thumb3', 0): 0.25, ('index1', 0): 0.75, ('index2', 0): 0.6, ('index3', 0): 0.3, ('middle1', 0): 0.85, ('middle2', 0): 0.7, ('middle3', 0): 0.35,
         ('ring1', 0): 0.95, ('ring2', 0): 0.8, ('ring3', 0): 0.4, ('pinky1', 0): 1.0, ('pinky2', 0): 0.8, ('pinky3', 0): 0.4}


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
    'pencil': dict(rest=PEN, wq=1.3, couple=2.0,
        u=U(-0.62, 0.55, -0.56), p=np.array([112.0, -42.0, -26.0]),
        contacts=[('thumb', 4.0, 0.0, 6), ('index', -3.0, 0.0, 6), ('middleSide', -7.0, 0.0, 4), ('web', 62.0, 0.0, 1.6)],
        opp=[('thumb', 'index', -0.35)],
    ),
    'pinch': dict(
        u=U(-0.55, 0.62, -0.56), p=np.array([115.0, -42.0, -26.0]),
        contacts=[('thumb', 0.0, 0.0, 6), ('index', 0.0, 0.0, 6), ('middleSide', -6.0, 0.0, 3), ('web', 62.0, 0.0, 1.2)],
        opp=[('thumb', 'index', -0.5)],
    ),
    'scalpel': dict(rest=PEN, wq=0.9, couple=2.0,
        u=U(-0.66, 0.5, -0.56), p=np.array([112.0, -42.0, -26.0]),
        contacts=[('thumb', 0.0, 0.0, 6), ('index', 0.0, 0.0, 6), ('middleSide', -8.0, 0.0, 4), ('web', 60.0, 0.0, 1.6)],
        opp=[('thumb', 'index', -0.5)],
    ),
    # Thumb forceps: the pads press the two blades from the sides (tool x), the shaft leaves over the web. A bayonet's offset (tool z)
    # goes to the palm side, so the hand stays below the line of sight along the tips.
    'forceps': dict(rest=PEN, wq=1.3, couple=2.0,
        u=U(-0.62, 0.55, -0.56), p=np.array([112.0, -42.0, -26.0]),
        contacts=[('thumb', 2.0, 0.0, 6), ('index', -2.0, 0.0, 6), ('middleSide', -9.0, 0.0, 3), ('web', 56.0, 0.0, 1.2)],
        opp=[('thumb', 'index', -0.9)], sides=[('thumb', -1, 4.0), ('index', 1, 4.0)], xdir=(U(0.4, 0.84, 0.37), 2.0),
    ),
    'penThick': dict(rest=THICK, wq=2.2, couple=2.0, wabd=3.0, joints={'middle2': 2.5, 'index2': 1.5},
        u=U(-0.6, 0.52, -0.6), p=np.array([108.0, -42.0, -24.0]),
        contacts=[('thumb', 3.0, 0.0, 6), ('index', -3.0, 0.0, 6), ('middleSide', -9.0, 0.0, 4), ('web', 52.0, 0.0, 1.4)],
        opp=[('thumb', 'index', -0.45)],
    ),
    'knife': dict(rest=KNIFE, couple=2.0, wq=2.2,
        u=U(-0.95, -0.1, 0.22), p=np.array([124.0, -46.0, -14.0]), wu=3.0, wp=0.03,
        contacts=[('index', -32.0, 0.0, 6), ('thumb', 0.0, 0.0, 6), ('middle', 2.0, 0.0, 5), ('ring', 16.0, 0.0, 3), ('pinky', 30.0, 0.0, 1.5)],
        opp=[('thumb', 'middle', -0.9)], xdir=(U(0.1, -1.0, -0.1), 4.0),
    ),
    'fist': dict(rest=FIST, couple=2.0,
        u=U(-0.12, 0.1, -0.98), p=np.array([84.0, -34.0, 2.0]), wu=3.0, wp=0.03,
        contacts=[('thumb', 20.0, 0.0, 4), ('index', 28.0, 0.0, 5), ('middle', 9.0, 0.0, 5), ('ring', -10.0, 0.0, 5), ('pinky', -28.0, 0.0, 5), ('palm', 0.0, 0.0, 2.0)],
        opp=[('thumb', 'middle', -0.2)],
    ),
    # Thumb and ring finger through the rings from the same side, the middle finger against the ring's shoulder from outside, the index
    # out along the shank towards the joint.
    'ring': dict(rest=RING, couple=2.0, wq=2.0, wabd=2.0, joints={'middle2': 2.0},
        u=U(-0.9, -0.35, 0.15), p=np.array([140.0, -45.0, 0.0]), wu=1.5, wp=0.0,
        contacts=[('index', 0.0, 0.3, 2.5), ('middle', 22.0, 0.3, 1.2)],
        opp=[], rings=True, xdir=(U(0.0, 0.2, 0.95), 1.5),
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
        self.near = None  # solution of the instrument's other state
        # How strongly every joint is held near the natural pose: `wabd` keeps the fingers together, `joints` names single joints.
        self.w = np.full(NJ, self.k.get('wq', 0.7))
        for i, (bone, slot, _, _) in enumerate(LIMITS):
            if slot == 1 and bone != 'thumb1':
                self.w[i] = self.k.get('wabd', self.w[i])
            self.w[i] = max(self.w[i], self.k.get('joints', {}).get(bone, 0.0))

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
        for pad, sign, w in self.k.get('sides', []):
            res.append([(rad[pad][0] * sign - 1.0) * w])
        if 'xdir' in self.k:
            want, w = self.k['xdir']
            res.append((R @ np.array([1.0, 0, 0]) - want) * w)
        if self.inst.get('zdir'):
            res.append((R @ np.array([0, 0, 1.0]) - U(0.1, -0.75, 0.6)) * (1.0 if 'xdir' in self.k else 2.5))
        if self.k.get('rings'):
            res.append(self.rings(Hw, T, R, t))
        if 'couple' in self.k:
            # The end joint follows the middle one (PIP : DIP about 1 : 0.5), as a relaxed finger does.
            for f in FINGERS:
                i = IDX[(f + '2', 0)]
                j = IDX[(f + '3', 0)]
                res.append([(x[j] - 0.5 * x[i]) * self.k['couple']])
        if self.extra:
            res.append(self.extra(V, R, t, self))
        # Instrument direction and place in the hand (a surgeon's habit).
        u = R @ np.array([0, 1.0, 0])
        res.append((u - self.k['u']) * self.k.get('wu', 4.0))
        res.append((x[NJ + 3:NJ + 6] - self.k['p']) * self.k.get('wp', 0.04))
        # A thin bar can run through a finger without a single skin vertex being inside it: bones against segments as capsules.
        gap, rr = self.bars(Hw, T, R, t)
        res.append(np.maximum(0.0, rr - 0.8 - gap).ravel() * 3.0)
        if self.near is not None:
            # The other state of the same instrument: it does not turn in the hand between the two.
            Rn, tn = self.tool_pose(self.near)
            res.append((R - Rn).ravel() * 6.0)
            res.append((t + R @ [0, self.gy, 0] - tn - Rn @ [0, self.gy, 0]) * 0.25)
        # Fingers do not go through each other.
        res.append(self.finger_overlap(Hw, T))
        res.append((x[:NJ] - q0) * self.w)
        if detail:
            return V, d, Vt, R, t
        return np.concatenate([np.atleast_1d(np.asarray(r, float)) for r in res])

    def rings(self, Hw, T, R, t):
        """Thumb through the left ring, ring finger through the right one: the finger's axis crosses the ring's centre, along its normal."""
        h = self.h
        cx, cy, _ = self.inst['ring']
        piv = np.array(self.inst['pivot'])
        ang = self.inst.get('open', 0) * self.state.get('open', 0)
        out = []
        for sign, bone, k, w in ((-1.0, 'thumb3', 0.4, 1.0), (1.0, 'ring3', 0.2, 1.0)):
            Ro = Rot.from_rotvec([0, 0, sign * ang]).as_matrix()
            c = piv + Ro @ (np.array([sign * cx, cy, 0]) - piv)
            i = h.idx[bone]
            a = self.to_tool(Hw[i][None], R, t)[0]
            b = self.to_tool(T[i][None], R, t)[0]
            p = a + (b - a) * k
            d = (b - a) / np.linalg.norm(b - a)
            # In the plane of the ring the finger is centred; how far it has gone through is less strict.
            out += list((p - c) * np.array([2.0, 2.0, 0.4]) * w)
            out.append((1.0 - d[2]) * 5.0)
        return np.array(out)

    def bars(self, Hw, T, R, t):
        """Distance of every finger bone from every segment of the instrument, and the sum of their radii."""
        h = self.h
        ids = [i for i, n in enumerate(h.names) if n[-1] in '123' and n != 'thumb1']
        A, B = self.to_tool(Hw[ids], R, t), self.to_tool(T[ids], R, t)
        a, b = np.array([s[0] for s in self.segs]), np.array([s[1] for s in self.segs])
        r = np.array([(s[2] + s[3]) / 2 for s in self.segs])
        return seg_seg_all(A, B, a, b), h.radius[ids][:, None] + r[None]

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


def seg_seg_all(P1, Q1, P2, Q2):
    """Distances between two sets of segments, all pairs."""
    d1, d2 = (Q1 - P1)[:, None], (Q2 - P2)[None]
    r = P1[:, None] - P2[None]
    a, e = (d1 ** 2).sum(-1), (d2 ** 2).sum(-1)
    b, c, f = (d1 * d2).sum(-1), (d1 * r).sum(-1), (d2 * r).sum(-1)
    den = a * e - b * b
    s = np.where(den > 1e-9, np.clip((b * f - c * e) / np.maximum(den, 1e-9), 0, 1), 0.0)
    t = np.clip((b * s + f) / e, 0, 1)
    s = np.clip((b * t - c) / a, 0, 1)
    return np.linalg.norm(r + d1 * s[..., None] - d2 * t[..., None], axis=-1)


def start_rot(k, inst):
    a, b, w = [k['u']], [[0, 1, 0]], [1.0]
    if 'xdir' in k:
        a.append(k['xdir'][0]); b.append([1, 0, 0]); w.append(0.5)
    elif inst.get('zdir'):
        a.append(U(0.1, -0.75, 0.6)); b.append([0, 0, 1]); w.append(0.5)
    return Rot.align_vectors(a, b, weights=w)[0].as_rotvec()


def flattened(segs, p, eps=0.12):
    """Skin after the glove shader has pushed it out of the instrument (glove.ts): every segment in turn, twice."""
    p = p.copy()
    for a, b, r0, r1 in segs * 2:
        ab = b - a
        t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
        c = a + t[:, None] * ab
        r = r0 + (r1 - r0) * t + eps
        n = np.linalg.norm(p - c, axis=1)
        m = n < r
        p[m] = c[m] + (p[m] - c[m]) / np.maximum(n[m], 1e-5)[:, None] * r[m][:, None]
    return p


def _run(job):
    S, x0, q0, lo, hi, n = job
    r = least_squares(S.residual, np.clip(x0, lo + 1e-6, hi - 1e-6), args=(q0,), bounds=(lo, hi), max_nfev=n, x_scale=1.0)
    return r.cost, r.x


def solve(hand, inst, kind, state, start=None, extra=None, tries=70, seed=1):
    """From many starts on bones and pads alone, the best of them on a thinned skin, the best three on every vertex (in parallel)."""
    B, L, S = (Solver(h, inst, kind, state) for h in (hand.light(10**6), hand.light(), hand))
    B.extra = L.extra = S.extra = extra
    B.near = L.near = S.near = start
    q0 = prior(S.k.get('rest', REST)) if start is None else start[:NJ]
    rng = np.random.default_rng(seed)
    ru = start_rot(S.k, inst)
    lo = np.concatenate([LO, -1.6 * np.pi * np.ones(3), S.k['p'] - 70])
    hi = np.concatenate([HI, 1.6 * np.pi * np.ones(3), S.k['p'] + 70])
    starts = []
    for k in range(tries):
        far = 0.0 if k == 0 else 1.0
        if start is not None:
            # Near the other state of the same instrument, so that the hand can go from one to the other.
            x0 = start + far * np.concatenate([rng.normal(0, 0.08, NJ), rng.normal(0, 0.06, 3), rng.normal(0, 3, 3)])
        else:
            # Different rolls about the shaft too: the direction alone leaves the turn free.
            spin = 0.0 if ('xdir' in S.k or inst.get('zdir')) else (k % 7) * 2 * np.pi / 7
            r0 = (Rot.from_rotvec(ru) * Rot.from_rotvec([0, spin, 0]) * Rot.from_rotvec(rng.normal(0, 0.15 * far, 3))).as_rotvec()
            x0 = np.concatenate([np.clip(q0 + rng.normal(0, 0.2 * far, NJ), LO, HI), r0, S.k['p'] + rng.normal(0, 8 * far, 3)])
        starts.append((B, x0, q0, lo, hi, 80))
    with get_context('fork').Pool() as p:
        for sv, keep, n in ((B, 16, 0), (L, 3, 60), (S, 1, 80)):
            jobs = starts if sv is B else [(sv, x, q0, lo, hi, n) for _, x in best]
            best = sorted(p.map(_run, jobs, chunksize=1), key=lambda r: r[0])[:keep]
    cost, x = best[0]
    return S, SimpleNamespace(cost=cost, x=x)


def report(S, r):
    V, d, Vt, R, t = S.residual(r.x, prior(S.k.get('rest', REST)), detail=True)
    pads = {}
    for pad, dy, want, w in S.k['contacts']:
        c = S.to_tool(V[S.h.pads[pad]].mean(0)[None], R, t)
        pads[pad] = [round(float(sdf(S.segs, c)[0]), 2), round(float(c[0, 1]), 1)]
    return {'penetrationMm': round(float(max(0.0, -d.min())), 3), 'vertsInside': int((d < -0.3).sum()), 'flatInside': int((sdf(S.segs, flattened(S.segs, Vt)) < -0.05).sum()), 'pads': pads, 'cost': round(float(r.cost), 3)}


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


class vent_term:
    """Suction: the index pad sits on the vent hole (closed) or hovers open_mm above it."""
    def __init__(self, open_mm):
        self.open_mm = open_mm

    def __call__(self, V, R, t, S):
        c = S.to_tool(V[S.h.pads['index']].mean(0)[None], R, t)[0]
        vent = np.array(S.inst['vent'])
        # outward normal of the shaft at the vent: from the nearest axis point
        n = np.array([0, 0.28, 1.0])
        n /= np.linalg.norm(n)
        return (c - (vent + n * self.open_mm)) * 4.0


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
            Sb, rb = solve(hand, inst, kind, {}, start=ra.x, extra=vent_term(9.0))
            result[name] = {'kind': kind, 'gy': inst['gy'], 'states': {'closed': {**pack(Sa, ra), 'metrics': report(Sa, ra)}, 'open': {**pack(Sb, rb), 'metrics': report(Sb, rb)}}}
        elif kind in ('forceps', 'ring'):
            # Closed first, then open near it: the instrument does not turn in the hand between the two.
            Sa, ra = solve(hand, inst, kind, {'open': 0.0})
            Sb, rb = solve(hand, inst, kind, {'open': 1.0}, start=ra.x)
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
