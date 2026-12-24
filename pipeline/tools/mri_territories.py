"""Carries the 3D model over to the MRI of the three-plane viewer.

The model is another head than the scan. Structures that both the model and the Allen atlas (drawn on the scan) name give
pairs of centres; between them the shift is a Gaussian-weighted mean, its width chosen by leaving each structure out.
The arterial territories then go over structure by structure: a voxel of the scan takes the slice number of the nearest
model voxel of the same structure after the shift.

Run after arterial_territories.py: pipeline/.venv/bin/python pipeline/tools/mri_territories.py
Writes src/data/mri-fit.json (the pairs), public/mri/fed.bin.gz (1 mm), and adds to src/data/stroke-index.json the artery of
every part of the atlases drawn in MNI space, read off the carried territories.
"""
import gzip, json, re
import numpy as np
from scipy.spatial import cKDTree

J = lambda p: json.load(open(p))
GZ = lambda p: np.frombuffer(gzip.decompress(open(p, 'rb').read()), np.uint8)
src = open('src/data/mriVolume.ts').read(); body = src[src.index('const ALLEN'):]; body = body[:body.index('\n}')]
ALLEN = {a or b: [int(x) for x in ids.split(',')] for a, b, ids in re.findall(r"^\s+(?:'([\w-]+)'|(\w+)): \[([\d, ]+)\]", body, re.M)}
mv = J('src/data/mri-volume.json'); sz = mv['size']; O, h = np.array(mv['origin']), mv['step']
lab = GZ('public/mri/labels.bin.gz').reshape(sz[::-1])[::2, ::2, ::2]; H = h * 2; num = {l[0]: k + 1 for k, l in enumerate(mv['labels'])}
t = J('src/data/tissue.json'); NX, NY, NZ = t['size']; to, th = np.array(t['origin']), t['step']; N = NX * NY * NZ
raw = GZ('public/meshes/volume/tissue.bin.gz'); tl, ins = raw[4 * N:5 * N].reshape(NZ, NY, NX), raw[:N].reshape(NZ, NY, NX) >= 128
pts = lambda m, o, s: o + s * np.argwhere(m)[:, ::-1]
fed = J('src/data/stroke-tree.json'); fx, fy, fz = fed['size']; fo, fs = np.array(fed['origin']), fed['step']
fr = GZ('public/stroke/fed.bin.gz'); fv = (fr[:fx * fy * fz].astype(np.uint16) | (fr[fx * fy * fz:].astype(np.uint16) << 8)).reshape(fz, fy, fx); fv = np.where(fv & 0x8000, 0, fv)
part = {p: k for k, p in enumerate(t['parts'])}
model, scan = {}, {}  # name -> points; a side of its own for each half
for name, ids in ALLEN.items():
    a = pts(np.isin(lab, [num[i] for i in ids]), O, H)
    for s, sgn in (('left', -1), ('right', 1)):
        k = part.get(f'g-{s}-{name}', part.get(f'g-{name}'))
        if k is None or f'g-{s}-{name}' not in part and name not in ('corpus-callosum', 'mammillary-body', 'anterior-commissure', 'septum-of-telencephalon', 'fornix-of-forebrain'): continue
        m = pts((tl == k) & ins, to, th); m, b = m[m[:, 0] * sgn > 0], a[a[:, 0] * sgn > 0]
        if len(m) > 5 and len(b) > 5: model[s, name], scan[s, name] = m, b
# Left out: long structures, which say little about any one place, and those the two atlases bound differently (the scan's box
# cuts the medulla; the occipital gyri and the septum differ two- to fourfold in volume).
SKIP = re.compile('ventricle|callosum|fornix|optic-tract|medulla|septum|occipital|lingual')
use = [k for k in model if not SKIP.search(k[1])]
A = np.array([model[k].mean(0) for k in use]); D = np.array([scan[k].mean(0) for k in use]) - A


def shift(p, s, a=A, d=D):
    out = np.zeros_like(p)
    for i in range(0, len(p), 20000):
        q = p[i:i + 20000]; w = np.exp(-((q[:, None] - a[None]) ** 2).sum(2) / (2 * s * s)) + 1e-9; out[i:i + 20000] = (w @ d) / w.sum(1, keepdims=True)
    return out


def left_out(s):
    return np.array([np.linalg.norm(shift(A[[i]], s, np.delete(A, i, 0), np.delete(D, i, 0))[0] - D[i]) for i in range(len(A))])


err = {s: left_out(s).mean() for s in (6, 8, 10, 12, 14, 17, 20, 25, 30)}; S = min(err, key=err.get); before = np.linalg.norm(D, axis=1)
deep = np.array([bool(re.search('putamen|caudate|pallidus|thalam|nigra|red-n|amygd|hippoc|collic|genic|crus|pons|habenula|mammill', k[1])) for k in use])
print('deep structures', before[deep].mean().round(1), '->', left_out(S)[deep].mean().round(1), 'mm')
print(len(use), 'pairs; mean gap', before.mean().round(2), 'mm, after the shift (left out)', {k: v.round(2) for k, v in err.items()}, '-> width', S)
json.dump(dict(width=S, before=round(float(before.mean()), 1), after=round(float(err[S]), 1), pairs=[[*[round(float(v), 1) for v in a], *[round(float(v), 1) for v in d]] for a, d in zip(A, D)]), open('src/data/mri-fit.json', 'w'), separators=(',', ':'))

# ── territories ──
out = np.zeros(lab.shape, np.uint16)
def number(q):
    i = np.round((q - fo) / fs).astype(int); ok = ((i >= 0) & (i < [fx, fy, fz])).all(1); v = np.zeros(len(q), np.uint16); v[ok] = fv[i[ok, 2], i[ok, 1], i[ok, 0]]; return v
def carry(where, m):
    v = number(m); m, v = m[v > 0], v[v > 0]
    if not len(m): return
    q = pts(where, O, H); d, j = cKDTree(m + shift(m, S)).query(q); out[where] = v[j]; return d
half = O[0] + H * np.arange(lab.shape[2])
for (s, name), m in model.items():
    where = np.isin(lab, [num[i] for i in ALLEN[name]]) & ((half < 0) if s == 'left' else (half >= 0)); carry(where, m)
named = np.isin(lab, [num[i] for k in {n for _, n in model} for i in ALLEN[k]])
rest = {}
for k, l in enumerate(mv['labels']):
    w = lab == k + 1
    if not (w & named).any(): rest[l[2]] = int(w.sum())
print('labels without a partner (voxels):', dict(sorted(rest.items(), key=lambda x: -x[1])[:25]))
# Gyri and poles only the Allen atlas names: the model's nearest cortex.
grey = [n for n in rest if re.search('gyrus|pole|operculum|planum|isthmus|claustrum|accumbens|tegmentum|basal forebrain', n)]
cortex = [k for k, p in enumerate(t['parts']) if re.search('gyrus|insula|cuneus|lobule|putamen|crus|red-nucleus|nigra', p)]
for sgn in (-1, 1):
    m = pts(np.isin(tl, cortex) & ins, to, th); carry(np.isin(lab, [k + 1 for k, l in enumerate(mv['labels']) if l[2] in grey]) & ((half < 0) if sgn < 0 else (half >= 0)), m[m[:, 0] * sgn > 0])
# What the Allen atlas leaves without a partner here (white matter first of all) takes the model's white matter, side by side.
wm = [n for n in rest if re.search('white matter of forebrain|optic radiation|capsule|callos', n, re.I)]
for s, sgn in (('left', -1), ('right', 1)):
    w = np.isin(lab, [k + 1 for k, l in enumerate(mv['labels']) if l[2] in wm]) & ((half < 0) if s == 'left' else (half >= 0))
    carry(w, np.vstack([pts((tl == part[p]) & ins, to, th) for p in (f'g-white-matter-of-{s}-temporal-lobe', f'g-{s}-internal-capsule')]))
cbw = np.isin(lab, [k + 1 for k, l in enumerate(mv['labels']) if re.search('hindbrain|cerebellar peduncle', l[2])])
for s, sgn in (('left', -1), ('right', 1)): carry(cbw & ((half < 0) if s == 'left' else (half >= 0)), np.vstack([model[s, 'cerebellum'], model[s, 'pons']]))
print('filled', (out > 0).sum() / 1000, 'ml of', (lab > 0).sum() / 1000, 'ml labelled; the model has', round((fv > 0).sum() * fs**3 / 1000), 'ml')
b = gzip.compress((out & 255).astype(np.uint8).tobytes() + (out >> 8).astype(np.uint8).tobytes(), 9, mtime=0); open('public/mri/fed.bin.gz', 'wb').write(b); print(out.shape[::-1], len(b) / 1e6, 'MB')


# ── which clot takes a part of the other atlases ──
import trimesh
from scipy import ndimage as ndi
near = ndi.distance_transform_edt(out == 0, return_distances=False, return_indices=True); dist = ndi.distance_transform_edt(out == 0) * H
last = [s[0] for s in fed['slices']]; idx = J('src/data/stroke-index.json'); idx['aim'] = {k: v for k, v in idx['aim'].items() if k.startswith('g-')}; none = []
for p in J('src/data/parts.json')['parts']:
    if p['id'].startswith('g-') or not p.get('mesh') or p['system'] in ('ventricles', 'cranial-nerves', 'sulci', 'arteries', 'veins', 'skull', 'meninges'): continue
    m = trimesh.load('public/meshes/' + p['mesh'], force='mesh'); q, f = trimesh.sample.sample_surface(m, 600, seed=1); q = q - m.face_normals[f]
    i = np.clip(np.round((q - O) / H).astype(int), 0, np.array(out.shape[::-1]) - 1); i = i[dist[i[:, 2], i[:, 1], i[:, 0]] < 3]
    if len(i) < 60: none.append(p['id']); continue
    a, b, c = near[:, i[:, 2], i[:, 1], i[:, 0]]; v = np.sort(out[a, b, c].astype(int))
    share = lambda n: (np.searchsorted(v, last[n - 1], 'right') - np.searchsorted(v, n, 'left')) / len(v)
    best = None
    for art, sides in fed['routes'].items():
        if art in ('ica', 'ba'): continue
        for s, one in sides.items():
            for r in one.values():
                x = share(r[0][0])
                if x >= 0.08 and (best is None or x > best[0] + 1e-9): best = (x, art, s)
    if not best: none.append(p['id']); continue
    x, art, s = best; far = max(((mm, r) for r, path in fed['routes'][art][s].items() for n, mm in path if share(n) >= x * 0.5), key=lambda y: y[0]); idx['aim'][p['id']] = [art, s, far[1], round(float(far[0]), 1)]
json.dump(idx, open('src/data/stroke-index.json', 'w'), separators=(',', ':'))
from collections import Counter
new = {k: v for k, v in idx['aim'].items() if not k.startswith('g-')}
print(len(new), 'parts of other atlases:', dict(Counter(v[0] for v in new.values()))); print('without an artery:', none)
wrong = [k for k, v in new.items() if (k.endswith('-left') or '-left-' in k) and v[1] == 'right' or (k.endswith('-right') or '-right-' in k) and v[1] == 'left']; print('on the wrong side:', wrong)
for k in ('ba-', 'bs-', 'j-'): print({a: v for a, v in list(new.items()) if a.startswith(k)} if k != 'j-' else '')
