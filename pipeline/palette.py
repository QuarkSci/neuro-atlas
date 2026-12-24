"""Colours of the gross structures: one source for the 3D model, the cut faces and the list swatches.

    pipeline/.venv/bin/python pipeline/palette.py            → src/data/colours.json (about a minute)
    pipeline/.venv/bin/python pipeline/palette.py contacts points.json
        → pipeline/palette_contacts.json, which structures touch; points.json
          comes from scripts/export-part-points.mjs (dev server running)

Touching structures must look different, so colours are solved on the contact
graph (tissue volume + mesh surfaces, 1.5 mm) instead of drawn from a seed.
Distances are CIEDE2000, also under simulated deuteranopia and protanopia
(Machado, Oliveira & Fernandes 2009). Every group keeps its own window of
lightness, chroma and hue, so a lobe or a system still reads as one family.

  real    fresh tissue: natural tones, gentle steps between gyri
  atlas   textbook: a hue per lobe / system
  safe    atlas, solved for red-green colour blindness first
"""
import collections, gzip, json, re, sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np

CONTACTS = 'pipeline/palette_contacts.json'
OUT = 'src/data/colours.json'

def lin(c): c=np.asarray(c,float); return np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
def gam(c): c=np.clip(c,0,1); return np.where(c<=.0031308,c*12.92,1.055*c**(1/2.4)-.055)
def hx(h): h=h.strip('#'); return np.array([int(h[i:i+2],16)/255 for i in(0,2,4)])
def tohex(s): return '#'+''.join('%02x'%int(round(float(x)*255)) for x in np.clip(s,0,1))
M=np.array([[.4124564,.3575761,.1804375],[.2126729,.7151522,.0721750],[.0193339,.1191920,.9503041]])
def lab(srgb):
    x=lin(srgb)@M.T/np.array([.95047,1,1.08883]); f=np.where(x>.008856,np.cbrt(x),7.787*x+16/116)
    return np.stack([116*f[...,1]-16,500*(f[...,0]-f[...,1]),200*(f[...,1]-f[...,2])],-1)
def de(A,B):
    L1,a1,b1=np.moveaxis(np.asarray(A,float),-1,0);L2,a2,b2=np.moveaxis(np.asarray(B,float),-1,0)
    Cm=(np.hypot(a1,b1)+np.hypot(a2,b2))/2;G=.5*(1-np.sqrt(Cm**7/(Cm**7+25.**7)));a1=a1*(1+G);a2=a2*(1+G)
    C1=np.hypot(a1,b1);C2=np.hypot(a2,b2);h1=np.degrees(np.arctan2(b1,a1))%360;h2=np.degrees(np.arctan2(b2,a2))%360
    dh=(h2-h1+180)%360-180;dh=np.where(C1*C2==0,0,dh);dH=2*np.sqrt(C1*C2)*np.sin(np.radians(dh/2));L=(L1+L2)/2;C=(C1+C2)/2
    h=np.where(np.abs(h1-h2)<=180,(h1+h2)/2,((h1+h2+360)/2)%360);r=np.radians
    T=1-.17*np.cos(r(h-30))+.24*np.cos(r(2*h))+.32*np.cos(r(3*h+6))-.2*np.cos(r(4*h-63))
    Sl=1+.015*(L-50)**2/np.sqrt(20+(L-50)**2);Sc=1+.045*C;Sh=1+.015*C*T;Rt=-2*np.sqrt(C**7/(C**7+25.**7))*np.sin(r(60*np.exp(-((h-275)/25)**2)))
    dL=(L2-L1)/Sl;dC=(C2-C1)/Sc;dH=dH/Sh
    return np.sqrt(np.maximum(0,dL**2+dC**2+dH**2+Rt*dC*dH))
# Machado, Oliveira & Fernandes 2009, severity 1.0, applied to linear RGB
CVD={'deut':np.array([[.367322,.860646,-.227968],[.280085,.672501,.047413],[-.011820,.042940,.968881]]),
     'prot':np.array([[.152286,1.052583,-.204868],[.114503,.786281,.099216],[-.003882,-.048116,1.051998]])}
def cvd(s,k): return gam(lin(s)@CVD[k].T)
def oklch(L,C,H):
    H=np.radians(H);a=C*np.cos(H);b=C*np.sin(H)
    l=(L+.3963377774*a+.2158037573*b)**3;m=(L-.1055613458*a-.0638541728*b)**3;s=(L-.0894841775*a-1.2914855480*b)**3
    return np.stack([4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.7076147010*s],-1)


def concept(i):
    """Side-free name of a part; colours.ts does the same."""
    return re.sub(r'-+', '-', re.sub(r'\b(left|right)', '', i.replace('g-', '', 1))).strip('-').replace('of-of', 'of')


# ── Groups ──────────────────────────────────────────────────────────────
LOBE = [
    ('frontal', r'frontal-gyrus|precentral|orbital|straight-gyrus'),
    ('parietal', r'postcentral|parietal|supramarginal|angular|precuneus'),
    ('temporal', r'temporal-gyrus|fusiform'),
    ('occipital', r'^cuneus|occipital|lingual'),
    ('insula', r'insula'),
    ('limbic', r'cingulate|hippocamp|amygdala|septum'),
]

# Main artery of each structure, then the one it shares its border zone with.
# Major territories after Tatu et al. 1996 (10.1212/wnl.47.5.1125) and 1998
# (10.1212/wnl.50.6.1699); callosum, mesial temporal lobe, thalamus and
# lateral striatum as in Liu et al. 2023 (10.1038/s41597-022-01923-0).
SUPPLY = [
    (r'^superior-frontal-gyrus', 'aca mca'),
    (r'^precuneus|^cingulate', 'aca pca'),
    (r'^straight-gyrus|^medial-orbital|corpus-callosum|septum-of|anterior-commissure', 'aca'),
    (r'^anterior-orbital', 'mca aca'),
    (r'^middle-frontal|^precentral|^postcentral|^superior-parietal', 'mca aca'),
    (r'^inferior-frontal|orbital-gyrus|^insula|^superior-temporal|^supramarginal|^angular', 'mca'),
    (r'^middle-temporal|^lateral-occipital', 'mca pca'),
    (r'^putamen', 'mca'),
    (r'^caudate', 'mca aca'),
    (r'^globus-pallidus|^internal-capsule', 'mca acha'),
    (r'^inferior-temporal|^superior-occipital', 'pca mca'),
    (r'fusiform|lingual|^cuneus|parahippocampal|^thalamus|medial-geniculate|habenula|pineal|colliculus|posterior-commissure|red-nucleus|substantia|stria-medullaris', 'pca'),
    (r'hippocampus|lateral-geniculate|cerebral-crus|choroid-plexus|subthalamic', 'pca acha'),
    (r'amygdala|optic-tract', 'acha'),
    (r'hypothalam|preoptic|supraoptic|suprachiasmatic|periventricular|tuber-cinereum|mammillary|optic-chiasm|pituitary', 'circle'),
    (r'pons|medulla|cerebellum', 'vb'),
]
# The arteries themselves, so a territory can be traced back to its vessel.
ARTERY = [
    (r'meningeal|lingual|lacrimal|ophthalmic|middle-temporal-artery|cavernous|clivus|tentorial', ''),
    (r'anterior-choroidal', 'acha'),
    (r'posterior-communicating|anterior-communicating|hypophyseal|internal-carotid|mammillary|median-commissural', 'circle'),
    (r'middle-cerebral|artery-of-(central|precentral|postcentral)|anterior-parietal|posterior-parietal|anterior-temporal|polar-temporal|prefrontal|lateral-frontobasal|precentral-sulcus|postcentral-sulcus', 'mca'),
    (r'anterior-cerebral|callosomarginal|pericallosal|striate|medial-frontobasal', 'aca'),
    (r'cerebellar|basilar|vertebral|pontine', 'vb'),
    (r'posterior-cerebral|calcarine|collicular|posterior-medial-choroidal|splenial|thalamo', 'pca'),
]


def first(rules, c):
    return next((g for r, g in rules if re.search(r, c)), '')


def group(c, system):
    if system == 'telencephalon':
        return next(g for g, r in LOBE if re.search(r, c))
    return 'optic' if c in ('optic-chiasm', 'optic-tract') else system


# ── Windows: lightness, chroma, hue in OKLCH ────────────────────────────
ATLAS = {
    'frontal': (.66, .82, .09, .14, 22, 48), 'parietal': (.74, .92, .08, .16, 76, 102), 'temporal': (.62, .82, .09, .15, 135, 158),
    'occipital': (.52, .76, .10, .16, 288, 312), 'limbic': (.60, .82, .11, .18, 345, 368), 'insula': (.60, .74, .12, .16, 52, 68),
    'basal-ganglia': (.52, .78, .12, .19, 318, 342), 'diencephalon': (.52, .90, .08, .18, 42, 86), 'brainstem': (.46, .80, .05, .11, 98, 125),
    'cerebellum': (.62, .76, .08, .11, 172, 190), 'ventricles': (.60, .82, .08, .13, 212, 238), 'white-matter': (.76, .96, .01, .07, 60, 110),
    'cranial-nerves': (.82, .94, .12, .17, 92, 106), 'optic': (.80, .92, .13, .17, 100, 112),
}
SAFE = {
    'frontal': (.56, .90, .08, .15, 40, 62), 'parietal': (.62, .93, .05, .17, 88, 106), 'temporal': (.40, .80, .05, .11, 150, 176),
    'occipital': (.42, .74, .10, .19, 262, 288), 'limbic': (.44, .84, .08, .17, 325, 352), 'insula': (.40, .60, .08, .12, 45, 65),
    'basal-ganglia': (.36, .80, .10, .19, 295, 322), 'diencephalon': (.42, .94, .08, .18, 50, 96), 'brainstem': (.32, .86, .03, .08, 100, 140),
    'cerebellum': (.56, .72, .09, .13, 222, 240), 'ventricles': (.52, .86, .08, .14, 236, 258), 'white-matter': (.78, .98, .00, .04, 80, 110),
    'cranial-nerves': (.84, .96, .12, .18, 96, 108), 'optic': (.70, .94, .13, .18, 96, 110),
}
CORTEX = (.625, .715, .032, .052, 26, 44)
REAL = {
    'frontal': CORTEX, 'parietal': CORTEX, 'temporal': CORTEX, 'occipital': CORTEX, 'limbic': (.62, .72, .034, .056, 20, 42), 'insula': (.60, .70, .035, .055, 26, 44),
    'basal-ganglia': (.44, .64, .020, .060, 10, 50), 'diencephalon': (.46, .70, .035, .085, 38, 72), 'brainstem': (.66, .84, .018, .036, 72, 88),
    'cerebellum': (.55, .60, .040, .055, 24, 36), 'ventricles': (.62, .74, .03, .05, 205, 225), 'white-matter': (.80, .90, .012, .04, 80, 100),
    'cranial-nerves': (.74, .86, .030, .048, 84, 96), 'optic': (.74, .86, .034, .050, 84, 96),
}
# Pigment, iron and dense capillaries decide these, not the solver.
REAL_FIXED = {'substantia-nigra': '#4a3a35', 'red-nucleus': '#b0685d', 'globus-pallidus': '#b09c8c', 'pituitary-gland': '#ab786c', 'pineal-body': '#b48c7c', 'choroid-plexus-of-cerebral-hemisphere': '#a44a41'}
FIBRE = r'crus|mammillothalamic|stria-|brachium'
# windows, fixed colours, wanted distance (normal, colour-blind), vessels to stay clear of
MODES = {
    'atlas': (ATLAS, {'thalamus': '#eda63a', 'white-matter-of-temporal-lobe': '#f3efe4'}, (20, 9), ('#d8524e', '#5f6fc4')),
    'safe': (SAFE, {'white-matter-of-temporal-lobe': '#f3efe4'}, (18, 15), ()),
    'real': (REAL, REAL_FIXED, (9, 4.5), ()),
}
# Whole groups, for the "colour by" choices: every pair of these must differ.
SYSTEMS = {
    'telencephalon': (.74, .82, .06, .09, 20, 42), 'sulci': (.36, .46, .07, .10, 20, 32), 'basal-ganglia': (.50, .66, .15, .20, 318, 340),
    'diencephalon': (.74, .84, .13, .17, 62, 80), 'brainstem': (.48, .64, .07, .12, 108, 130), 'cerebellum': (.62, .76, .09, .12, 172, 192),
    'ventricles': (.72, .86, .08, .12, 214, 236), 'white-matter': (.94, .97, .008, .02, 80, 105), 'cranial-nerves': (.86, .94, .15, .18, 98, 108),
    'arteries': (.54, .62, .18, .21, 24, 29), 'veins': (.44, .54, .14, .18, 266, 276), 'meninges': (.70, .82, .05, .09, 298, 316), 'skull': (.66, .78, .03, .055, 72, 90),
}
LOBES = {k: ATLAS[k] for k in ('frontal', 'parietal', 'temporal', 'occipital', 'limbic', 'insula')}
SUPPLIES = {'aca': (.60, .78, .13, .18, 140, 160), 'mca': (.58, .74, .16, .20, 20, 40), 'pca': (.50, .64, .14, .19, 294, 306), 'acha': (.84, .92, .14, .18, 92, 104), 'circle': (.70, .82, .12, .18, 348, 362), 'vb': (.68, .82, .09, .13, 196, 218)}
SAFE_GROUPS = {
    'system': {k: (max(.28, v[0] - .16), min(.98, v[1] + .12), max(0, v[2] - .05), v[3] + .01, v[4] - 8, v[5] + 8) for k, v in SYSTEMS.items()},
    'lobe': {k: SAFE[k] for k in LOBES},
    'supply': {'aca': (.30, .92, .06, .16, 150, 190), 'mca': (.34, .74, .12, .20, 28, 52), 'pca': (.32, .60, .12, .20, 284, 300), 'acha': (.86, .97, .12, .18, 94, 108), 'circle': (.40, .84, .10, .20, 325, 352), 'vb': (.52, .90, .07, .14, 215, 240)},
}


def sample(rng, w, n):
    l0, l1, c0, c1, h0, h1 = w
    r = rng.random((n * 25, 3))
    q = oklch(l0 + (l1 - l0) * r[:, 0], c0 + (c1 - c0) * r[:, 1], h0 + (h1 - h0) * r[:, 2])
    return gam(q[((q >= 0) & (q <= 1)).all(1)])[:n]


def distances(cand):
    return [de(lab(v)[:, None], lab(v)[None]).astype(np.float32) for v in (cand, cvd(cand, 'deut'), cvd(cand, 'prot'))]


def anneal(P, nb, D, want, extra, seed, steps):
    r = np.random.default_rng(seed)
    x = [int(r.choice(p)) for p in P]

    def cost(i):
        e = extra[P[i]].copy()
        for j, w in nb[i]:
            for d, t, k in zip(D, (want[0], want[1], want[1]), (1, 1.2, 1.2)):
                e += k * np.maximum(0, t * w - d[P[i], x[j]]) ** 2
        return e

    for it in range(steps):
        temp = 30 * (1 - it / steps) ** 2 + 1e-3
        for i in r.permutation(len(P)):
            e = cost(i)
            w = np.exp(-(e - e.min()) / temp)
            x[i] = int(r.choice(P[i], p=w / w.sum()))
    return sum(float(cost(i)[list(P[i]).index(x[i])]) for i in range(len(P))), x


def structures(mode):
    windows, fixed, want, vessels = MODES[mode]
    G = json.load(open(CONTACTS))
    sysof = {c: s for c, s in G['system'].items() if s not in ('sulci', 'skull', 'arteries', 'veins', 'meninges')}
    V = sorted(sysof)
    rng = np.random.default_rng(7)
    cand, at = [], {}
    for g, w in windows.items():
        q = sample(rng, w, 130)
        at[g] = np.arange(len(cand), len(cand) + len(q))
        cand += list(q)
    for c, h in fixed.items():
        at['=' + c] = np.array([len(cand)])
        cand.append(hx(h))
    cand = np.array(cand)
    D = distances(cand)
    extra = np.zeros(len(cand))
    if vessels:
        extra = .004 * np.maximum(0, 18 - de(lab(cand)[:, None], lab(np.array([hx(h) for h in vessels]))[None]).min(1)) ** 2
    gr = [group(c, sysof[c]) for c in V]
    P = [at['=' + c] if c in fixed else at['white-matter'] if mode == 'real' and re.search(FIBRE, c) else at[g] for c, g in zip(V, gr)]
    idx = {c: i for i, c in enumerate(V)}
    nb = [[] for _ in V]
    pairs = [(idx[a], idx[b]) for a, b in G['pairs'] if a in idx and b in idx]
    for i, j in pairs:
        w = .35 if gr[i] == gr[j] == 'cranial-nerves' else 1
        nb[i].append((j, w))
        nb[j].append((i, w))
    best = min((anneal(P, nb, D, want, extra, s, 220) for s in range(3)), key=lambda t: t[0])[1]
    real = [(i, j) for i, j in pairs if not gr[i] == gr[j] == 'cranial-nerves']
    line = [f'{mode:6} {len(real)} pairs']
    for n, d in zip(('normal', 'deuteranopia', 'protanopia'), D):
        e = np.array([d[best[i], best[j]] for i, j in real])
        k = int(e.argmin())
        line.append(f'{n} <5: {(e < 5).sum()} <10: {(e < 10).sum()} median {np.median(e):.1f} worst {e[k]:.1f} {V[real[k][0]]}|{V[real[k][1]]}')
    return {c: tohex(cand[best[i]]) for c, i in idx.items()}, ' · '.join(line)


def groups(windows, want):
    names = list(windows)
    rng = np.random.default_rng(3)
    cand, P = [], []
    for g in names:
        q = sample(rng, windows[g], 160)
        P.append(np.arange(len(cand), len(cand) + len(q)))
        cand += list(q)
    cand = np.array(cand)
    D = distances(cand)
    nb = [[(j, 1) for j in range(len(names)) if j != i] for i in range(len(names))]
    x = min((anneal(P, nb, D, want, np.zeros(len(cand)), s, 160) for s in range(4)), key=lambda t: t[0])[1]
    low = [min((float(d[x[i], x[j]]), names[i], names[j]) for i in range(len(names)) for j in range(i)) for d in D]
    return {g: tohex(cand[x[i]]) for i, g in enumerate(names)}, ' · '.join(f'{n} {v:.1f} {a}|{b}' for n, (v, a, b) in zip(('normal', 'deut', 'prot'), low))


def contacts(points):
    from scipy.spatial import cKDTree

    t = json.load(open('src/data/tissue.json'))
    nx, ny, nz = t['size']
    n = nx * ny * nz
    raw = np.frombuffer(gzip.open('public/meshes/volume/tissue.bin.gz').read(), np.uint8)
    L = raw[4 * n:5 * n].reshape(nz, ny, nx).copy()
    L[raw[:n].reshape(nz, ny, nx) < 128] = 0
    D = json.load(open(points))
    system = {concept(d['id']): d['system'] for d in D}
    count = collections.Counter()
    for ax in range(3):
        a = np.moveaxis(L, ax, 0)
        p, q = a[:-1].ravel().astype(int), a[1:].ravel().astype(int)
        m = (p != q) & (p > 0) & (q > 0)
        for k, c in zip(*np.unique(np.minimum(p, q)[m] * 256 + np.maximum(p, q)[m], return_counts=True)):
            count[tuple(sorted((concept(t['parts'][k // 256]), concept(t['parts'][k % 256]))))] += int(c)
    pairs = {k for k, c in count.items() if k[0] != k[1] and c >= 12 and k[0] in system and k[1] in system}
    T = [(concept(d['id']), np.array(d['pts']).reshape(-1, 3)) for d in D if d['system'] not in ('sulci', 'skull', 'arteries', 'veins', 'meninges')]
    T = [(c, p, cKDTree(p), p.min(0) - 1.5, p.max(0) + 1.5) for c, p in T]
    for i, (a, _, tree, lo, hi) in enumerate(T):
        for b, q, _, lo2, hi2 in T[i + 1:]:
            if a != b and not (lo > hi2).any() and not (lo2 > hi).any() and np.isfinite(tree.query(q, distance_upper_bound=1.5)[0]).sum() >= 8:
                pairs.add(tuple(sorted((a, b))))
    json.dump({'system': dict(sorted(system.items())), 'pairs': sorted(map(list, pairs))}, open(CONTACTS, 'w'), indent=0)
    print(len(system), 'structures,', len(pairs), 'contacts')


def main():
    sysof = json.load(open(CONTACTS))['system']
    with ProcessPoolExecutor(3) as pool:
        solved = dict(zip(MODES, pool.map(structures, MODES)))
    for _, line in solved.values():
        print(line)
    kinds = {}
    for name, plain, want in (('system', SYSTEMS, (21, 6)), ('lobe', LOBES, (25, 10)), ('supply', SUPPLIES, (28, 12))):
        a, la = groups(plain, want)
        s, ls = groups(SAFE_GROUPS[name], (20, 14))
        print(f'{name:6} atlas {la}\n       safe  {ls}')
        kinds[name] = {'atlas': a, 'safe': s}
    supply = {c: first(ARTERY if s == 'arteries' else SUPPLY, c).split() for c, s in sysof.items() if s not in ('sulci', 'skull', 'veins', 'meninges', 'cranial-nerves')}
    lobe = {c: next((g for g, r in LOBE if re.search(r, c)), '') for c, s in sysof.items() if s == 'telencephalon'}
    missing = [c for c, s in sysof.items() if s in ('telencephalon', 'basal-ganglia', 'diencephalon', 'brainstem', 'cerebellum') and not supply[c]]
    print('no territory:', missing)
    json.dump({**{m: solved[m][0] for m in MODES}, **{'by-' + k: v for k, v in kinds.items()}, 'lobe': {k: v for k, v in sorted(lobe.items()) if v}, 'supply': {k: v for k, v in sorted(supply.items()) if v}}, open(OUT, 'w'), indent=1)


if __name__ == '__main__':
    contacts(sys.argv[2]) if sys.argv[1:2] == ['contacts'] else main()
