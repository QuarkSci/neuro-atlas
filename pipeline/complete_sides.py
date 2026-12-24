"""Make the gross anatomy complete and correctly sided on BOTH hemispheres.

An audit (scripts below, `--audit`) of the catalogue against its own mirror
image found four kinds of defect, all inherited from the source file list:

  split   one mesh holds both sides but is filed under one of them
          (glossopharyngeal nerve, artery of the central sulcus, trunk of the
          artery of the precentral sulcus) → cut at the midline into two parts;
  twin    a structure or a piece of it exists on one side only → the missing
          side is the other one mirrored with the fitted right↔left affine of
          mirror_vessels.py, and marked as mirrored;
  double  the same tube twice in one mesh, at two resolutions (z-fighting) →
          the finer copy stays; the same structure filed twice → one stays;
  side    a name that contradicts the position (brachia of the superior
          colliculi are swapped in the source) → named after the position.

The left transverse sinus additionally gets a bridge to the confluence, which
in this specimen lies right of the midline, so that the twin does not end
blind.  Nothing existing is overwritten: new files are `gross/sides/*.glb`.

Input:  the source catalogue (build_catalogue.py --source), public/meshes/gross/*.glb
Output: public/meshes/gross/sides/*.glb, data/gross_sides.json
Usage:  pipeline/.venv/bin/python pipeline/complete_sides.py   (then build_catalogue.py)
        pipeline/.venv/bin/python pipeline/complete_sides.py --audit   (report only)
"""
import json, pathlib, re, subprocess, sys, tempfile
import numpy as np, trimesh
from scipy.spatial import cKDTree

ROOT = pathlib.Path(__file__).resolve().parents[1]
MESH = ROOT / 'public/meshes'
OUT = MESH / 'gross/sides'
SWAP = {'left': 'right', 'right': 'left', 'Left': 'Right', 'Right': 'Left'}
SIDE_WORD = re.compile(r'(left|right|Left|Right)')


def swap(n):
    return SIDE_WORD.sub(lambda m: SWAP[m.group(1)], n)


if '--audit' in sys.argv:
    catalogue = ROOT / 'src/data/parts.json'
else:  # the source catalogue, before this script's own output is applied: a second run gives the same result
    catalogue = pathlib.Path(tempfile.mkdtemp()) / 'parts.json'
    subprocess.run([sys.executable, ROOT / 'pipeline/build_catalogue.py', '--source', catalogue], check=True, stdout=subprocess.DEVNULL)
parts = {p['id']: p for p in json.load(open(catalogue))['parts'] if p['layer'] == 'gross' and 'mesh' in p}


def load(ref):
    m = trimesh.load(MESH / ref, force='mesh')
    m.merge_vertices(merge_norm=True, merge_tex=True)
    return m


def comps(m, min_faces=12):
    return [c for c in m.split(only_watertight=False) if len(c.faces) >= min_faces]


def join(ms):
    return trimesh.util.concatenate(ms)


# ── Right ↔ left affine from the bilateral centroids (as in mirror_vessels.py) ──
MIR = np.array([-1.0, 1.0, 1.0])
SOLID = {'telencephalon', 'basal-ganglia', 'diencephalon', 'brainstem', 'cerebellum', 'white-matter'}
pairs = [(p['centroid'], parts['g-right-' + i[7:]]['centroid']) for i, p in parts.items()
         if i.startswith('g-left-') and 'g-right-' + i[7:] in parts and p['system'] in SOLID and not p.get('mirrorOf')]
L, R = (np.array(x) for x in zip(*pairs))


def fit(src, dst):
    X = np.c_[src * MIR, np.ones(len(src))]
    sol = np.linalg.lstsq(X, dst, rcond=None)[0]
    A = np.eye(4)
    A[:3, :3] = sol[:3].T * MIR[None, :]
    A[:3, 3] = sol[3]
    return A


TO = {'left': fit(R, L), 'right': fit(L, R)}  # key: side of the twin
res = np.sqrt((((np.c_[R, np.ones(len(R))] @ TO['left'].T)[:, :3] - L) ** 2).sum(1).mean())
print(f'{len(pairs)} bilateral pairs, residual after the fit {res:.2f} mm')


def mirror(m, side):
    t = m.copy()
    t.apply_transform(TO[side])
    return t


def dedupe(cs):
    """Drops a component that repeats a finer one (same bounds within 0.6 mm)."""
    keep = []
    for c in sorted(cs, key=lambda c: -len(c.faces)):
        if not any(np.abs(c.bounds - k.bounds).max() < 0.6 for k in keep):
            keep.append(c)
    return keep


def tube(path, radii, n=28):
    """A tube of varying radius along a polyline, with open ends that sit inside its neighbours."""
    path = np.asarray(path, float)
    t = np.gradient(path, axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    up = np.array([0.0, 0.0, 1.0])
    rings = []
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    for p, d, r in zip(path, t, radii):
        u = np.cross(up, d)
        u /= np.linalg.norm(u)
        v = np.cross(d, u)
        r = np.broadcast_to(r, 2)
        rings.append(p + r[0] * np.cos(a)[:, None] * u + r[1] * np.sin(a)[:, None] * v)
    k = len(path)
    V = np.vstack(rings)
    F = [f for i in range(k - 1) for j in range(n) for f in
         ([i * n + j, i * n + (j + 1) % n, (i + 1) * n + j], [i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j])]
    m = trimesh.Trimesh(V, np.array(F), process=False)
    return m


def audit(catalogue, label):
    """Surface of each system that has no counterpart within 5 mm on the other side."""
    pts, own = {}, []
    for p in catalogue:
        m = trimesh.load(MESH / p['mesh'], force='mesh', process=False)
        s = np.asarray(trimesh.sample.sample_surface(m, int(np.clip(m.area / 3, 60, 1500)), seed=0)[0])
        pts.setdefault(p['system'], []).append(s)
        own.append((p, s, m.area))
    tree = {k: cKDTree(np.vstack(v)) for k, v in pts.items()}
    rows = []
    for p, s, area in own:
        q = np.where((s[:, :1] > 0), (np.c_[s, np.ones(len(s))] @ TO['left'].T)[:, :3], (np.c_[s, np.ones(len(s))] @ TO['right'].T)[:, :3])
        away = (np.abs(s[:, 0]) > 4) & (tree[p['system']].query(q)[0] > 5)
        if away.mean() > 0.12:
            rows.append((away.mean() * area, away.mean(), p['id'], p['side'], s[away].mean(0).round().tolist()))
    print(f'\n{label}: {len(rows)} structures with an unmatched part, {sum(r[0] for r in rows):.0f} mm²')
    for a, f, i, sd, c in sorted(rows, reverse=True):
        print(f'  {a:7.0f} mm² {f:4.0%}  {i} [{sd}] around {c}')
    names = {p['name']['en'].lower() for p in catalogue}
    lone = [p['id'] for p in catalogue if re.search('left|right', p['name']['en'].lower()) and swap(p['name']['en'].lower()) not in names
            and not (swap(p['name']['en'].lower()).replace('left ', '', 1).replace('right ', '', 1) in names)]
    wrong = [p['id'] for p in catalogue if (w := re.match(r'(left|right)\b', p['name']['en'].lower())) and abs(p['centroid'][0]) > 4 and (p['centroid'][0] < 0) != (w[1] == 'left')]
    both = [p['id'] for p in catalogue if p['side'] != 'midline' and p['system'] in ('arteries', 'veins', 'cranial-nerves')
            and (p['bbox'][1][0] > 20 if p['side'] == 'left' else p['bbox'][0][0] < -20) and 'vagus' not in p['id']]
    print(f'  named for one side without the other: {lone}\n  name against position: {wrong}\n  both sides in one part: {both}')
    return rows, lone, wrong, both


if '--audit' in sys.argv:
    audit(list(parts.values()), 'catalogue')
    sys.exit()

OUT.mkdir(exist_ok=True)
drop, change, add = [], {}, []


def write(name, m):
    m = trimesh.Trimesh(m.vertices, m.faces, process=True)
    m.fix_normals()
    f = OUT / f'{name}.glb'
    f.write_bytes(m.export(file_type='glb', include_normals=True))
    lo, hi = m.bounds
    return dict(mesh=f'gross/sides/{name}.glb', faces=int(len(m.faces)), bbox=[lo.round(2).tolist(), hi.round(2).tolist()], centroid=m.centroid.round(2).tolist())


def stem(i):
    return i.removeprefix('g-')


def of(i):
    return parts[i]


# ── double: repeated tubes inside one mesh ──────────────────────────────
clean = {}
for i, p in parts.items():
    if p['system'] in ('arteries', 'veins') and not p.get('mirrorOf'):
        cs = comps(load(p['mesh']))
        k = dedupe(cs)
        if len(k) < len(cs):
            clean[i] = join(k)
            change[i] = dict(write(stem(i), clean[i]), how='double')
            print(f'  double  {i}: {len(cs)} → {len(k)} pieces')


def mesh_of(i):
    return clean[i] if i in clean else load(of(i)['mesh'])


# ── split: both sides in one mesh ───────────────────────────────────────
def split(i):
    cs = dedupe(comps(load(of(i)['mesh'])))
    return {s: join([c for c in cs if (c.centroid[0] < 0) == (s == 'left')]) for s in ('left', 'right')}


h = split('g-left-glossopharyngeal-nerve')
change['g-left-glossopharyngeal-nerve'] = dict(write('left-glossopharyngeal-nerve', h['left']), how='split')
add.append(dict(write('right-glossopharyngeal-nerve', h['right']), name='Right glossopharyngeal nerve', side='right', like='g-left-glossopharyngeal-nerve', how='split'))
h = split('g-artery-of-central-sulcus')
change['g-artery-of-central-sulcus'] = dict(write('right-artery-of-central-sulcus', h['right']), how='split')
change['g-left-artery-of-central-sulcus'] = dict(write('left-artery-of-central-sulcus', h['left']), how='split')
# One file named "left": its left half is the full trunk, its right half only the upper piece → the right is the left mirrored.
h = split('g-trunk-of-artery-of-left-precentral-sulcus')
change['g-trunk-of-artery-of-left-precentral-sulcus'] = dict(write('trunk-of-artery-of-left-precentral-sulcus', h['left']), how='split')
change['g-trunk-of-artery-of-right-precentral-sulcus'] = dict(write('trunk-of-artery-of-right-precentral-sulcus', mirror(h['left'], 'right')), how='twin')

# ── twin: whole structures ──────────────────────────────────────────────
def twin(i, name, side='left', m=None, concept=None):
    add.append(dict(write(slug(name), mirror(m if m is not None else mesh_of(i), side)), name=name, side=side, like=i, mirrorOf=i, how='twin', **({'concept': concept} if concept else {})))


def slug(s):
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')


twin('g-right-half-of-tentorium-cerebelli', 'Left half of tentorium cerebelli')
twin('g-anterior-vein-of-right-septum-pellucidum', 'Anterior vein of left septum pellucidum')
twin('g-posterior-vein-of-right-septum-pellucidum', 'Posterior vein of left septum pellucidum')
twin('g-trunk-of-right-callosomarginal-artery', 'Trunk of left callosomarginal artery')
twin('g-trunk-of-rightpericallosal-artery', 'Trunk of left pericallosal artery')
twin('g-dorsal-medullary-vein', 'Left dorsal medullary vein')

# Unpaired at the midline, paired in their side branches: the part right of the midline is mirrored into the SAME part.
for i in ('g-occipital-sinus', 'g-inferior-vein-of-vermis'):
    m = mesh_of(i)
    change[i] = dict(write(stem(i), join([m, mirror(m, 'left')])), how='twin-branches')

# ── twin: missing pieces ────────────────────────────────────────────────
# The right internal carotid and vertebral trunks each hold two models of the same vessel, up to 18 mm apart in the
# neck; one stays (the carotid that carries the cerebral arteries, the longer vertebral). The left carotid was only a
# loose piece of tube below the neck.
for v in ('internal-carotid', 'vertebral'):
    r, l = f'g-trunk-of-right-{v}-artery', f'g-trunk-of-left-{v}-artery'
    m = max(comps(load(of(r)['mesh'])), key=lambda c: len(c.faces))
    change[r] = dict(write(stem(r), m), how='double')
    change[l] = dict(write(stem(l), mirror(m, 'left')), how='twin')
for r, l in (('g-trunk-of-right-oculomotor-nerve', 'g-trunk-of-left-oculomotor-nerve'),
             ('g-lateral-branch-of-right-superior-cerebellar-artery', 'g-lateral-branch-of-left-superior-cerebellar-artery'),
             ('g-artery-of-right-postcentral-sulcus', 'g-artery-of-left-postcentral-sulcus'), ('g-right-thalamoperforating-artery', 'g-left-thalamoperforating-artery'),
             ('g-anterolateral-central-branch-of-right-middle-cerebral-artery', 'g-anterolateral-central-branch-of-left-middle-cerebral-artery'),
             ('g-hypothalamic-branch-of-right-posterior-communicating-artery', 'g-hypothalamic-branch-of-left-posterior-communicating-artery')):
    if r not in parts or l not in parts:
        print('  ! not in the catalogue:', r if r not in parts else l)
        continue
    A, B = dedupe(comps(mesh_of(r))), dedupe(comps(mesh_of(l)))
    for src, dst, side, tgt in ((A, B, 'left', l), (B, A, 'right', r)):
        have = cKDTree(join(dst).vertices)
        missing = [t for c in src if np.median(have.query((t := mirror(c, side)).vertices)[0]) > 4]
        if missing:
            change[tgt] = dict(write(stem(tgt), join(dst + missing)), how='twin-pieces')
            print(f'  pieces  {tgt}: +{len(missing)}')

# ── bridge: left transverse sinus → confluence ──────────────────────────
t, c = mesh_of('g-left-transverse-sinus'), mesh_of('g-sinus-confluence')
a, b = t.vertices[t.vertices[:, 0] > -14.2], c.vertices[c.vertices[:, 0] < 1.2]
mid = lambda v: (v.min(0) + v.max(0)) / 2
half = lambda v: (v.max(0) - v.min(0))[1:] / 2
p0, p1 = mid(a) - [2.5, 0, 0], mid(b) + [2.5, 0, 0]
s = np.linspace(0, 1, 14)
ease = s * s * (3 - 2 * s)
path = p0 + (p1 - p0) * np.c_[s, ease, ease]
rad = half(a) * (1 - ease)[:, None] + half(b) * ease[:, None]
change['g-left-transverse-sinus'] = dict(write('left-transverse-sinus', join([t, tube(path, rad * 0.985)])), how='bridge')
print(f'  bridge  left transverse sinus → confluence: {np.linalg.norm(p1 - p0) - 5:.1f} mm gap closed, radii {half(a).round(1)} → {half(b).round(1)}')

# ── double: the same structure filed twice ──────────────────────────────
drop += ['g-tentorium-cerebelli', 'g-choroid-plexus-of-right-lateral-ventricle']

out = dict(drop=drop, change=change, add=add)
(ROOT / 'data/gross_sides.json').write_text(json.dumps(out, indent=1))
print(f'{len(change)} meshes replaced, {len(add)} parts added, {len(drop)} duplicates dropped → data/gross_sides.json')
