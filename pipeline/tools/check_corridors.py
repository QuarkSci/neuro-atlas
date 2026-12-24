"""Second opinion on the corridor numbers: recomputes them from the raw files, sharing no code with the app.

  node scripts/shot-corridor.mjs <dir> --dump paths.json
  pipeline/.venv/bin/python pipeline/tools/check_corridors.py paths.json

Per route: the tissue along the path (from the tissue volume), the distance to every listed vessel (dense points on its mesh),
the skull point (ray against the bone meshes), the eye frame and the tube's volume shares.
"""
import glob, gzip, json, os, sys
from functools import lru_cache

import numpy as np
import trimesh
from scipy.spatial import cKDTree

routes = json.load(open(sys.argv[1]))
meta = json.load(open('src/data/tissue.json'))
parts = {p['id']: p for p in json.load(open('src/data/parts.json'))['parts']}
raw = open(glob.glob('public/meshes/volume/*')[0], 'rb').read()
raw = np.frombuffer(gzip.decompress(raw) if raw[:2] == b'\x1f\x8b' else raw, np.uint8)
NX, NY, NZ = meta['size']
N = NX * NY * NZ


def tissue(q):
    # The app rounds in scene space, where x is mirrored: halves go the other way there, so the tie rule is immaterial off the grid.
    i = np.floor((q - np.array(meta['origin'])) / meta['step'] + 0.5).astype(int)
    ok = ((i >= 0) & (i < [NX, NY, NZ])).all(1)
    o = np.where(ok, i[:, 0] + NX * (i[:, 1] + NY * i[:, 2]), 0)
    return np.where(ok & (raw[o] >= 128), raw[4 * N + o], 0)


@lru_cache(None)
def mesh(pid):
    fn = next(v for v in parts[pid].values() if isinstance(v, str) and v.endswith('.glb'))
    path = next(c for c in ('public/meshes/' + fn, 'public/meshes/gross/' + fn, 'public' + fn, fn) if os.path.exists(c))
    return trimesh.load(path, force='mesh')


@lru_cache(None)
def cloud(pid):
    g = mesh(pid)
    # Denser than 0.25 mm between points on the thin vessels this is used for.
    return cKDTree(np.vstack([g.vertices, trimesh.sample.sample_surface(g, int(min(400000, max(40000, g.area * 25))), seed=1)[0]]))


SKULL = [p['id'] for p in parts.values() if p['system'] == 'skull' and p['layer'] == 'gross']
bad = 0
for name, r in routes.items():
    say = []
    target, through = np.array(r['target']), np.array(r['through'])
    d = (target - through) / np.linalg.norm(target - through)
    far = np.arange(220, 0, -0.1)
    first = far[np.nonzero(tissue(target - far[:, None] * d))[0][0]]
    entry = target - first * d
    if abs(first - r['length']) > 0.11 or np.linalg.norm(entry - r['entry']) > 0.12:
        say.append(f"length {first:.2f} / {r['length']:.2f}")

    entry = np.array(r['entry'])
    t = np.arange(0, r['length'] + 1e-6, 0.25)
    q = entry + t[:, None] * d
    ids = [meta['parts'][k] or '' for k in tissue(q)]
    app = [next(x['id'] for x in reversed(r['runs']) if x['from'] <= a + 1e-6) for a in t]
    diff = sum(a != b for a, b in zip(ids, app))
    if diff > 1:
        say.append(f'{diff} of {len(t)} steps in another tissue')

    gaps = [cloud(v['id']).query(q)[0].min() - v['mm'] for v in r['vessels']]
    if max(map(abs, gaps)) > 0.3:
        say.append(f'vessel distance off by {max(gaps, key=abs):.2f} mm')
    # And none left out: every vessel of the atlas that comes close must be in the list.
    seen = {v['id'] for v in r['vessels']}
    for pid, p in parts.items():
        if p['system'] in ('arteries', 'veins') and p['layer'] == 'gross' and pid not in seen and p.get('bbox'):
            g = mesh(pid)
            lo, hi = g.bounds
            if (np.linalg.norm(np.maximum(0, np.maximum(lo - q, q - hi)), axis=1).min() < 20.5) and cloud(pid).query(q)[0].min() < 20.5:
                say.append('missing ' + pid)

    hits = [np.linalg.norm(loc - (target - 220 * d), axis=1).min() for loc in (mesh(s).ray.intersects_location([target - 220 * d], [d])[0] for s in SKULL) if len(loc)]
    bone = target - 220 * d + min(hits) * d if hits else None
    if bone is None or r['bone'] is None or np.linalg.norm(bone - r['bone']) > 0.05:
        say.append(f"skull {bone} / {r['bone']}")

    right, up = np.array(r['right']), np.array(r['up'])
    # An eye looking down the path: right × up points back at it, and up leans to the front (or to the top on a front-to-back path).
    if np.linalg.norm(np.cross(right, up) + d) > 1e-6 or (up[1] if abs(d[1]) < 0.85 else up[2]) <= 0:
        say.append('eye frame')

    R = r['diameter'] / 2
    k = np.arange(-R + 0.1, R, 0.2)
    a, b = np.meshgrid(k, k)
    m = a**2 + b**2 <= R * R
    z = np.arange(0.1, r['length'], 0.2)
    p = entry + z[:, None, None] * d + (a[m][:, None] * right + b[m][:, None] * up)[None]
    lab = tissue(p.reshape(-1, 3))
    full = np.pi * R * R * r['length']
    mine = {meta['parts'][k] or '': np.mean(lab == k) * full for k in np.unique(lab)}
    theirs = {s['id']: s['mm3'] for s in r['shares']}
    off = max(abs(mine.get(i, 0) - theirs.get(i, 0)) for i in {*mine, *theirs}) / full
    if off > 0.02:
        say.append(f'tube share off by {off:.1%}')

    bad += bool(say)
    print(f"{'FAIL' if say else 'ok  '} {name:13} path {first:5.1f} mm, {diff} steps differ, {len(gaps)} vessels within {max(map(abs, gaps)):.2f} mm, tube within {off:.1%} {'; '.join(say)}")
print('all ok' if not bad else f'{bad} FAILED')
sys.exit(bool(bad))
