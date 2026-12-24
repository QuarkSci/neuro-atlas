"""Continuous tissue volume of the gross brain, for the cut faces of the 3D cutaway.

The BodyParts3D brain is a set of separate closed surfaces. Cut open they
leave gaps, and a gyrus is a solid lump of one colour. Here the same surfaces
are turned into one volume without gaps:

  1. every solid part is voxelised (voxelise.py);
  2. space that a 1.4 mm ball cannot reach from outside belongs to the brain;
  3. where two gyri meet there is a sulcus: their interface is a pial surface;
  4. cortex is what lies within the cortical thickness of a pial surface (outer
     surface or sulcus), but never deeper than the source's own white matter;
     the rest of the hemisphere is white matter;
  5. nuclei, commissures, capsules and ventricles keep their own surfaces.

Stored as signed distances (they interpolate smoothly, so an edge stays sharp
at any zoom) plus a coarser tint volume and a label volume for picking.
Cortical thickness is a schematic 2.2-3.2 mm (thinner in the fundi, thicker
on the crowns), not a measurement of this specimen.

Output: public/meshes/volume/tissue.bin.gz, src/data/tissue.json
Usage:  pipeline/.venv/bin/python pipeline/tissue_volume.py [--preview out.png]
"""
import gzip, json, pathlib, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np, trimesh
from scipy import ndimage as ndi

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from voxelise import voxelise

ROOT = pathlib.Path(__file__).resolve().parents[1]
MESH = ROOT / 'public/meshes'
H = 0.6                                    # working grid, mm
LO = np.array([-80.4, -116.4, -93.0])
N = np.ceil((np.array([82.2, 88.2, 93.6]) - LO) / H).astype(int) // 3 * 3
SOLID = ('telencephalon', 'basal-ganglia', 'diencephalon', 'brainstem', 'cerebellum', 'ventricles', 'white-matter')

parts = [p for p in json.load(open(ROOT / 'src/data/parts.json'))['parts'] if p['layer'] == 'gross' and 'mesh' in p and p['system'] in SOLID]


def grid(p):
    m = trimesh.load(MESH / p['mesh'], force='mesh')
    m.merge_vertices(merge_norm=True, merge_tex=True)
    g = voxelise(m, LO, N, H)
    # Parity slips along single grid lines: a voxel follows the majority of its neighbourhood.
    if g.sum() > 400:
        s = tuple(slice(max(0, a.min() - 2), a.max() + 3) for a in np.where(g))
        g[s] = ndi.uniform_filter(g[s].astype(np.float32), 3) > 0.5
    return g


with ThreadPoolExecutor(4) as ex:
    G = dict(zip([p['id'] for p in parts], ex.map(grid, parts)))
sys_of = {p['id']: p['system'] for p in parts}
index = {p['id']: k + 1 for k, p in enumerate(parts)}

NOT_GYRUS = ('amygdala', 'hippocampus', 'septum')
gyri = [i for i in G if sys_of[i] == 'telencephalon' and not any(k in i for k in NOT_GYRUS)]
wm_src = np.zeros(N, bool)
for i in G:
    if 'white-matter-of' in i:
        wm_src |= G[i]
hind = [i for i in G if sys_of[i] in ('brainstem', 'cerebellum')]  # nuclei inside are painted over it later
vent = [i for i in G if sys_of[i] == 'ventricles' and 'choroid' not in i and 'foramen' not in i]
FIBRES = ('optic-tract', 'optic-chiasm', 'mammillothalamic', 'stria-')
NUCLEI = ('substantia-nigra', 'red-nucleus', 'colliculus')
tract = [i for i in G if (sys_of[i] == 'white-matter' and 'white-matter-of' not in i) or any(k in i for k in FIBRES)]
deep = [i for i in G if i not in tract and (sys_of[i] in ('basal-ganglia', 'diencephalon') or any(k in i for k in NOT_GYRUS) or (any(k in i for k in NUCLEI) and 'brachium' not in i))]
union = lambda ids: np.logical_or.reduce([G[i] for i in ids])
edt = lambda m: ndi.distance_transform_edt(m, sampling=H).astype(np.float32)


def sdf(m):
    """Signed distance, positive inside, with the voxel staircase smoothed out."""
    d = edt(m) - edt(~m)
    return ndi.gaussian_filter(d - np.sign(d) * H / 2, 0.8)


# ── 2. The solid brain ──────────────────────────────────────────────────
def ball_closed(m, r):
    """What a ball of radius r, rolling in from outside, cannot sweep."""
    lab, _ = ndi.label(edt(~m) > r)
    return edt(lab != lab[0, 0, 0]) > r


solid = union(list(G))
X = np.abs(LO[0] + H * np.arange(N[0]))[:, None, None]
with ThreadPoolExecutor(2) as ex:
    tight, wide = ex.map(lambda r: ball_closed(solid, r), (1.4, 5.0))
# Away from the midline a deep pocket between the lumps is a modelling gap, not a cistern.
pocket = wide & ~tight & (X > 3.5) & (edt(wide) > 6)
# The walls of the third ventricle: the source has only loose hypothalamic nuclei there.
core = edt(~union([i for i in G if 'third-ventricle' in i or 'hypothal' in i or 'preoptic' in i]))
wall = wide & ~solid & (X < 11) & (core < 3.2)
# Midline tegmentum between the filled halves (the fissure above the callosum and the open cisterns stay open).
Y = (LO[1] + H * np.arange(N[1]))[None, :, None]
Z = (LO[2] + H * np.arange(N[2]))[None, None, :]
seam = ball_closed(solid | pocket | wall, 3.7) & (X < 3.7) & (Y > -40) & (Y < -5) & (Z > -24) & (Z < 14)
brain = tight | solid | pocket | wall | seam
print(f'gaps closed inside the brain: {((brain & ~solid).sum() * H**3) / 1000:.0f} ml of {brain.sum() * H**3 / 1000:.0f} ml')

# ── 3. Sulci: where the signed distances of two neighbouring gyri are equal ─
PAD = int(9 / H)


def signed(i):
    g = G[i]
    box = tuple(slice(max(0, a.min() - PAD), a.max() + PAD + 1) for a in np.where(g))
    return box, edt(g[box]) - edt(~g[box])


best = np.full(N, -9, np.float32)
second = np.full(N, -9, np.float32)
first = []
with ThreadPoolExecutor(4) as ex:
    for i, (box, d) in zip(gyri, ex.map(signed, gyri)):
        b0, b1 = best[box], second[box]
        second[box] = np.maximum(b1, np.minimum(b0, d))
        best[box] = np.maximum(b0, d)
        first.append((i, box, d))
owners = [(box, (i, d >= best[box])) for i, box, d in first]
first = None
others = union(deep + tract + vent)
cerebellum = union([i for i in hind if 'cerebell' in i and 'peduncle' not in i])
hemi = brain & ~union(hind)
# The tentorial cleft: cerebellum and cerebrum never touch, whatever the closing did between them.
d_cb = edt(~cerebellum)
cleft = hemi & (d_cb < 1.3) & ~others & (X > 9)
gap = ndi.gaussian_filter((best - second) / 2, 0.7)   # mm to the sulcal midline
sulcal = hemi & ~others & (best > -1.5) & (second > -8) & ~ndi.binary_erosion(wm_src, iterations=2)
sheet = cleft | sulcal & (gap < 0.75) & (second > -1.6)

# ── 4. Cortex and white matter ──────────────────────────────────────────
with ThreadPoolExecutor(3) as ex:
    d_sheet, d_brain, d_hull = ex.map(edt, (~sheet, brain, wide))
pial = np.minimum(d_sheet, d_brain)
rng = np.random.default_rng(7)
wave = ndi.gaussian_filter(rng.standard_normal(N).astype(np.float32), 7)
wave /= wave.std()
thick = 3.1 - 0.7 * np.clip(d_hull / 14, 0, 1) + 0.2 * wave
cortex = hemi & (best > -3.5) & ~others & (pial < thick) & ~(wm_src & (pial > 1.9))
# Cerebellum: folia are far finer than the source surface. Schematic fissures fan out from the
# fastigium, deep ones between lobules and shallow ones between folia, lined with a thin cortex.
yy = (LO[1] + H * np.arange(N[1]))[None, :, None] + 50.0
zz = (LO[2] + H * np.arange(N[2]))[None, None, :] + 34.0
rad = np.sqrt(yy**2 + zz**2)
ang = np.arctan2(zz, -yy) + 0.05 * wave + 0.10 * X / 50


def fissure(n, phase):
    f = ang * n / (2 * np.pi) + phase
    return np.abs(f - np.round(f)) * 2 * np.pi / n * rad


open_f = (rad > 13) | (X > 13) & (rad > 4)
deep_f, fine_f = fissure(17, 0.2), fissure(68, 0.45)
fis = np.minimum(np.where((d_brain < 13) & open_f, deep_f, 9), np.where(d_brain < 4.5, fine_f, 9))
cb_cortex = cerebellum & ((d_brain < 1.5) | (fis < 1.25))
grey_deep = (union(deep) | wall) & ~union(vent)
grey = (cortex | grey_deep | cb_cortex) & ~union(tract)
ventricle = union(vent)

line = np.where(sulcal, np.maximum(gap, 0) + np.clip(-1.0 - second, 0, 9) * (d_sheet > 0.9), 9)
line = np.where(hemi & (X > 9) & ~others, np.minimum(line, np.abs(d_cb - 0.9)), line)
line = np.where(cerebellum & (d_brain < 12) & open_f, np.minimum(line, deep_f), line)
with ThreadPoolExecutor(3) as ex:
    d_out, d_grey, d_vent = ex.map(sdf, (brain, grey, ventricle))
# The outer edge follows the surface; the sulcal lines are kept apart so they can be shaded, not cut out.
line = ndi.gaussian_filter(np.clip(line, 0, 3), 0.5)

# ── 5. How grey each structure looks, and which structure a point belongs to ─
TINT = {'nigra': 1.0, 'red-nucleus': 1.0, 'colliculus': 0.6, 'pallidus': 0.5, 'putamen': 1.0, 'caudate': 1.0, 'thalamus': 0.72, 'amygdala': 0.95, 'hippocampus': 0.95, 'septum': 0.7}
tint = np.full(N, 0.9, np.float32)
label = np.zeros(N, np.uint8)


def paint(i, m):
    label[m] = index[i]
    tint[m] = next((v for k, v in TINT.items() if k in i), 0.75 if i in deep else 0.9)


wm_ids = [i for i in G if 'white-matter-of' in i]
right = np.broadcast_to((LO[0] + H * np.arange(N[0]))[:, None, None] > 0, N)
for i in wm_ids:
    paint(i, right if '-right-' in i else ~right)
for box, k in owners:
    label[box] = np.where(k[1] & cortex[box], index[k[0]], label[box])
tint[wall] = 0.55
for ids in (hind, deep, tract, vent):
    for i in ids:
        paint(i, G[i])
tint = ndi.gaussian_filter(tint, 1.2)

if '--preview' in sys.argv:
    from PIL import Image
    def face(sl):
        o, g, v = d_out[sl].T[::-1], d_grey[sl].T[::-1], d_vent[sl].T[::-1]
        z = lambda a: ndi.zoom(a, 3, order=1)
        o, g, v = z(o), z(g), z(v)
        st = lambda e0, e1, x: (t := np.clip((x - e0) / (e1 - e0), 0, 1)) * t * (3 - 2 * t)
        W, Gc = np.array([226, 212, 190.]), np.array([164, 128, 116.])
        c = W + (Gc - W) * (st(-0.35, 0.35, g) * z(tint[sl].T[::-1]))[..., None]
        l = z(line[sl].T[::-1])
        c = c * (0.5 + 0.5 * st(0.1, 0.8, l))[..., None]
        c = c * (1 - st(-0.2, 0.2, v))[..., None] + np.array([52, 44, 46.]) * st(-0.2, 0.2, v)[..., None]
        c[o < 0.0] = 18
        return Image.fromarray(c.clip(0, 255).astype(np.uint8))
    at = lambda ax, mm: tuple(int((mm - LO[ax]) / H) if a == ax else slice(None) for a in range(3))
    ims = [face(at(1, -8)), face(at(1, 25)), face(at(1, -60)), face(at(2, 8)), face(at(0, 12)), face(at(0, 1))]
    W = Image.new('RGB', (2 * max(i.width for i in ims[:4:1]) + 1050, 2000))
    x = y = 0
    for k, im in enumerate(ims):
        im = im.resize((int(im.width * .8), int(im.height * .8)))
        if k % 3 == 0 and k: x, y = 0, 780
        W.paste(im, (x, y)); x += im.width + 10
    W.crop((0, 0, 2400, 1620)).save(sys.argv[sys.argv.index('--preview') + 1])

# ── 6. Export ───────────────────────────────────────────────────────────
STEP = 1.5                                 # 0.6 → 0.9 mm
M = (N // STEP).astype(int)


def down(a, order=1):
    f = ndi.gaussian_filter(a, 0.45) if order else a
    return ndi.affine_transform(f, [STEP] * 3, offset=0.25 * (order > 0), output_shape=tuple(M), order=order)


q = lambda d, k=50, o=128: np.clip(np.round(down(d) * k + o), 0, 255).astype(np.uint8)
if '--no-write' not in sys.argv:
    with ThreadPoolExecutor(4) as ex:
        # out: 0 = 2.56 mm outside … 255 = 2.54 mm inside; grey likewise; line 0…2.55 mm; ventricle folded into tint's top half.
        ch = list(ex.map(lambda a: q(*a), ((d_out,), (d_grey,), (line, 100, 0), (d_vent,), (tint, 255, 0))))
    lab = down(label, 0).astype(np.uint8)
    # x fastest, as WebGL 3D textures are laid out.
    rgba = np.stack(ch[:4], -1).transpose(2, 1, 0, 3)
    lt = np.stack([lab, ch[4]], -1).transpose(2, 1, 0, 3)
    out = MESH / 'volume'
    out.mkdir(exist_ok=True)
    blob = gzip.compress(np.moveaxis(rgba, -1, 0).tobytes() + np.moveaxis(lt, -1, 0).tobytes(), 9, mtime=0)
    (out / 'tissue.bin.gz').write_bytes(blob)
    json.dump({'size': M.tolist(), 'origin': (LO + 0.25 * H).round(4).tolist(), 'step': H * STEP, 'bytes': len(blob), 'parts': [''] + [p['id'] for p in parts]},
              open(ROOT / 'src/data/tissue.json', 'w'), indent=0)
    print('written', M, f'{len(blob) / 1e6:.1f} MB')
