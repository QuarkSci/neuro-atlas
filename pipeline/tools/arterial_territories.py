"""Which tissue lies downstream of each point of the atlas's own cerebral arteries (stroke section).

1. The artery surfaces become five trees (each carotid, the basilar, each vertebral): ~1.2 mm slices of each piece
   (components at equal path length from its mouth), each with a parent, joined where the pieces really touch.
2. Every voxel of the tissue volume takes the nearest arterial slice among the arteries that supply its structure
   (src/data/colours.json, corrected below where the table is coarser than the vessels).
3. Slices are numbered depth-first over all trees, so "downstream of n" is the number range [n, last[n]].

Run from the repository root: pipeline/.venv/bin/python pipeline/tools/arterial_territories.py
Writes public/stroke/fed.bin.gz, src/data/stroke-tree.json (loaded on demand), src/data/stroke-index.json (always loaded).
"""
import gzip, json, os, re, sys
from concurrent.futures import ProcessPoolExecutor
import multiprocessing as mp
import numpy as np, trimesh
from scipy import ndimage as ndi
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.spatial import cKDTree

sys.setrecursionlimit(200000)
P = {p['id']: p for p in json.load(open('src/data/parts.json'))['parts']}
SUP = json.load(open('src/data/colours.json'))['supply']
BIN = 1.2
SIDES = ('left', 'right')
# Names of the source model that do not follow the left/right pattern.
ODD = {'g-right-artery-of-central-sulcus': 'g-artery-of-central-sulcus', 'g-trunk-of-right-pericallosal-artery': 'g-trunk-of-rightpericallosal-artery'}


def tree_of(s):
    """piece -> the piece it leaves (checked against the mesh contacts), for one side; and pieces drawn twice in the source."""
    M, A, C, PC, SC = f'{s}-middle-cerebral-artery', f'{s}-anterior-cerebral-artery', f'{s}-callosomarginal-artery', f'{s}-posterior-cerebral-artery', f'{s}-superior-cerebellar-artery'
    ica, sph, ins, inf = f'trunk-of-{s}-internal-carotid-artery', f'sphenoid-part-of-{M}', f'insular-part-of-{M}', f'trunk-of-inferior-terminal-branch-of-{M}'
    toc, pcom, peri = f'temporo-occipital-branch-of-{M}', f'{s}-posterior-communicating-artery', f'{s}-pericallosal-artery'
    p1, p2, ach = f'precommunicating-part-of-{PC}', f'postcommunicating-part-of-{PC}', f'{s}-anterior-choroidal-artery'
    ba, va = 'trunk-of-basilar-artery', f'trunk-of-{s}-vertebral-artery'
    carotid = {
        ica: None, pcom: ica, f'{s}-thalamotuberal-artery': pcom,
        f'trunk-of-{ach}': ica, ach: f'trunk-of-{ach}', f'branch-of-{ach}-to-posterior-limb-of-{s}-internal-capsule': ach,
        f'branch-of-{ach}-to-{s}-lateral-ventricle': f'trunk-of-{ach}', f'branch-of-{ach}-to-{s}-optic-tract': f'trunk-of-{ach}',
        sph: ica, f'anterolateral-central-branch-of-{M}': sph, ins: sph, inf: sph,
        f'{s}-prefrontal-artery': ins, f'{s}-lateral-frontobasal-artery': f'{s}-prefrontal-artery', f'artery-of-{s}-precentral-sulcus': ins, f'{s}-artery-of-central-sulcus': ins,
        f'artery-of-{s}-postcentral-sulcus': ins, f'{s}-anterior-parietal-artery': f'artery-of-{s}-postcentral-sulcus', f'{s}-posterior-parietal-artery': ins,
        f'branch-of-{M}-to-{s}-angular-gyrus': f'{s}-posterior-parietal-artery', f'{s}-anterior-temporal-artery': inf, f'{s}-polar-temporal-artery': inf, toc: inf,
        f'posterior-temporal-branch-of-{M}': toc, f'middle-temporal-branch-of-{M}': toc,
        A: ica, f'{s}-proximal-medial-striate-artery': A, f'{s}-distal-medial-striate-artery': A, f'{s}-medial-frontobasal-artery': A, C: A, peri: A,
        f'anteromedial-frontal-branch-of-{C}': C, f'intermediomedial-branch-of-{C}': C, f'posteromedial-branch-of-{C}': C,
        f'paracentral-branch-of-{C}': peri, f'precuneal-branch-of-{peri}': f'paracentral-branch-of-{C}',
    }
    basilar = {
        f'{s}-anterior-inferior-cerebellar-artery': ba, f'medial-branch-of-{s}-pontine-artery': ba, f'lateral-branch-of-{s}-pontine-artery': ba,
        SC: ba, f'medial-branch-of-{SC}': SC, f'lateral-branch-of-{SC}': SC, f'superior-vermian-branch-of-medial-branch-of-{SC}': f'medial-branch-of-{SC}',
        p1: ba, p2: p1, f'{s}-thalamoperforating-artery': p2, f'{s}-thalamogeniculate-artery': p2, f'posteromedial-central-branch-of-{PC}': p2, f'{s}-collicular-artery': p2,
        f'posterolateral-central-branch-of-{PC}': f'{s}-thalamogeniculate-artery', f'{s}-splenial-artery': p2, f'{s}-posterior-medial-choroidal-artery': f'{s}-splenial-artery', f'{s}-calcarine-artery': p2,
    }
    vertebral = {va: None, f'{s}-posterior-inferior-cerebellar-artery': va}
    twin = {
        f'trunk-of-artery-of-{s}-precentral-sulcus': ins, f'trunk-of-middle-temporal-branch-of-{M}': ins, f'trunk-of-{s}-pericallosal-artery': peri,
        f'trunk-of-{SC}': SC, f'trunk-of-medial-branch-of-{SC}': f'medial-branch-of-{SC}', f'trunk-of-{s}-posterior-inferior-cerebellar-artery': f'{s}-posterior-inferior-cerebellar-artery',
    }
    g = lambda x: x and ODD.get('g-' + x, 'g-' + x)
    return [{g(a): g(b) for a, b in d.items()} for d in (carotid, basilar, vertebral, twin)]


L, R_ = tree_of('left'), tree_of('right')
TREES = [L[0], R_[0], {'g-trunk-of-basilar-artery': None, **L[1], **R_[1]}, L[2], R_[2]]
TWIN = {a: b for a, b in {**L[3], **R_[3]}.items() if a in P}
for d in TREES:
    for i in d:
        assert i in P, i


def load(i):
    m = trimesh.load('public/meshes/' + P[i]['mesh'], force='mesh'); m.merge_vertices(merge_norm=True, merge_tex=True)
    v, f = trimesh.remesh.subdivide_to_size(m.vertices, m.faces, 0.8, max_iter=8)
    m = trimesh.Trimesh(v, f, process=False); m.merge_vertices(); return m


mesh, nodes, vert_node = {}, [], {}
LOOSE = re.compile('anterolateral-central')  # many separate little arteries, each with its own mouth


def slices(i, par):
    m = mesh[i]; V = m.vertices; n = len(V); e = m.edges_unique; w = np.linalg.norm(V[e[:, 0]] - V[e[:, 1]], axis=1)
    nc, comp = connected_components(coo_matrix((w, (e[:, 0], e[:, 1])), (n, n)), directed=False)
    vn = np.full(n, -1); extra = []; roots = []
    if par: d, near = cKDTree(mesh[par].vertices).query(V)
    if par is None:
        k = np.argmin(V[:, 2]); roots = [(comp[k], np.where((V[:, 2] < V[:, 2].min() + 0.8) & (comp == comp[k]))[0])]; main = np.where(comp == comp[k])[0]
    elif LOOSE.search(i):
        for c in range(nc):
            k = np.where(comp == c)[0]; roots.append((c, k[d[k] <= d[k].min() + 0.25]))
    else:
        k = np.where(d <= d.min() + 0.35)[0]; j = k[np.argmin(d[k])]; k = k[np.linalg.norm(V[k] - V[j], axis=1) < 4]; roots = [(comp[j], k)]; main = np.where(comp == comp[j])[0]
        if d.min() > 1: print(f'  gap to parent {d.min():.1f} mm: {i}')
    if len(roots) == 1:
        # Loose fragments of the source mesh hang on the nearest vertex of what is joined already, nearest first.
        rest = [np.where(comp == c)[0] for c in range(nc) if c != roots[0][0]]
        while rest:
            t = cKDTree(V[main]); best = min(((*t.query(V[q]), q) for q in rest), key=lambda x: x[0].min()); a = np.argmin(best[0])
            extra.append((best[2][a], main[best[1][a]], best[0][a])); main = np.r_[main, best[2]]; rest = [q for q in rest if q is not best[2]]
            if best[0][a] > 1.5: print(f'  gap {best[0][a]:.1f} mm inside {i}, {len(best[2])} vertices')
    ee = np.vstack([e] + ([np.array([[a, b] for a, b, _ in extra])] if extra else [])); ww = np.r_[w, [max(x, 1e-3) for *_, x in extra]]
    G = coo_matrix((ww, (ee[:, 0], ee[:, 1])), (n, n)).tocsr()
    for c, seed in roots:
        dist, pred, _ = dijkstra(G, directed=False, indices=seed, min_only=True, return_predecessors=True)
        ok = np.isfinite(dist) & (vn < 0); lev = np.where(ok, (np.where(ok, dist, 0) / BIN).astype(int), -1)
        same = (lev[ee[:, 0]] == lev[ee[:, 1]]) & ok[ee[:, 0]]
        _, cc = connected_components(coo_matrix((np.ones(same.sum()), (ee[same, 0], ee[same, 1])), (n, n)), directed=False)
        ids = {}
        order = np.lexsort((cc, lev)); order = order[lev[order] >= 0]; cut = np.nonzero(np.diff(lev[order]) | np.diff(cc[order]))[0] + 1
        for vs in np.split(order, cut):
            lv = lev[vs[0]]; ctr = V[vs].mean(0)
            if lv == 0 and ids: vn[vs] = next(iter(ids.values())); continue
            if lv == 0: p = -1 if par is None else vert_node[par][near[vs[np.argmin(d[vs])]]]
            else:
                pp = pred[vs]; pp = pp[pp >= 0]; pp = pp[lev[pp] < lv]; pn = vn[pp]; pn = pn[pn >= 0]
                p = np.bincount(pn).argmax() if len(pn) else min(ids.values(), key=lambda k: np.linalg.norm(nodes[k]['c'] - ctr))
            nodes.append(dict(piece=i, c=ctr, r=float(np.linalg.norm(V[vs] - ctr, axis=1).mean()), p=int(p))); ids[(lv, cc[vs[0]])] = len(nodes) - 1; vn[vs] = len(nodes) - 1
    vert_node[i] = vn
    assert (vn >= 0).all(), i


def grow(k):
    """One tree on its own: its meshes, slices and vertex numbers, counted from 0."""
    d = TREES[k]; done = set()
    mesh.clear(); nodes.clear(); vert_node.clear()  # a worker may take more than one tree
    for i in d: mesh[i] = load(i)
    while len(done) < len(d):
        for i, par in d.items():
            if i not in done and (par is None or par in done): slices(i, par); done.add(i)
    return {i: mesh[i].vertices for i in d}, nodes, {i: vert_node[i] for i in d}


roots = []; verts = {}
with ProcessPoolExecutor(4, mp_context=mp.get_context('fork')) as pool:
    for v_, n_, vn_ in pool.map(grow, range(len(TREES))):
        base = len(nodes); roots.append(base); verts.update(v_)
        nodes += [{**n, 'p': n['p'] + base if n['p'] >= 0 else -1} for n in n_]; vert_node.update({i: a + base for i, a in vn_.items()})
nN = len(nodes); kids = [[] for _ in nodes]
for k, n_ in enumerate(nodes):
    if n_['p'] >= 0: kids[n_['p']].append(k)
pre, last, count = np.zeros(nN, int), np.zeros(nN, int), 0


def go(r):
    global count
    count += 1; pre[r] = count
    for k in kids[r]: go(k)
    last[r] = count


for r in roots: go(r)
assert count == nN < 32768, (count, nN)
plen = np.zeros(nN)
for k in np.argsort(pre):
    p = nodes[k]['p']
    if p >= 0: plen[k] = plen[p] + min(np.linalg.norm(nodes[k]['c'] - nodes[p]['c']), 3)
print('slices', nN)

# ── tissue ──
t = json.load(open('src/data/tissue.json')); NX, NY, NZ = t['size']; O = np.array(t['origin']); h = t['step']; N = NX * NY * NZ
raw = np.frombuffer(gzip.decompress(open('public/meshes/volume/tissue.bin.gz', 'rb').read()), np.uint8)
lab, ins, vent = raw[4 * N:5 * N].reshape(NZ, NY, NX), raw[:N].reshape(NZ, NY, NX) >= 128, raw[3 * N:4 * N].reshape(NZ, NY, NX) >= 128
# The volume calls whatever its meshes leave open white matter of the temporal lobe, thin flakes on the cerebellum and
# medulla included: next to those structures and farther from any gyrus, such a voxel belongs to them.
is_ = lambda rx: np.isin(lab, [k for k, p in enumerate(t['parts']) if re.search(rx, p)])
d_low, at = ndi.distance_transform_edt(~is_('cerebellum$|medulla-oblongata|-pons$'), return_indices=True)
flake = is_('white-matter-of') & (d_low < 4) & ((d_low < 1.6) | (d_low <= ndi.distance_transform_edt(~is_('gyrus|cuneus|crus|insula|internal-capsule'))))
lab = np.where(flake, lab[tuple(at)], lab); print('flakes given back', round(flake.sum() * h**3 / 1000, 1), 'ml'); del d_low, at
bare = lambda i: i[2:].replace('left-', '').replace('right-', '')
# The families a voxel may be fed by. Deep tissue takes only the central (perforating) branches.
FAM = {
    'mca': 'prefrontal-artery|lateral-frontobasal|central-sulcus|precentral-sulcus|postcentral-sulcus|parietal-artery|angular-gyrus|temporal-artery|temporo-occipital|temporal-branch',
    'mca-insula': 'insular-part', 'mca-deep': 'anterolateral-central',
    'aca': r'^anterior-cerebral-artery|medial-frontobasal|callosomarginal|pericallosal', 'aca-deep': 'medial-striate',
    'acha': 'anterior-choroidal', 'pcom': 'thalamotuberal',
    'pca': 'postcommunicating|calcarine|splenial', 'pca-deep': 'precommunicating|postcommunicating|thalamoperforating|thalamogeniculate|central-branch-of-posterior|collicular|medial-choroidal', 'splenial': 'splenial',
    'sca': 'superior-cerebellar', 'aica': 'anterior-inferior-cerebellar', 'pica': 'posterior-inferior-cerebellar', 'pons': 'pontine|basilar', 'va': 'vertebral',
}
DEEP = re.compile('putamen|caudate|globus-pallidus|internal-capsule|anterior-commissure')
MID = re.compile('thalamus|colliculus|red-nucleus|substantia-nigra|subthalamic|cerebral-crus|geniculate|habenula|pineal|posterior-commissure|stria-medullaris')


def families(i):
    b = bare(i)
    if 'white-matter' in b: return []  # below, with the cortex over it
    if b == 'cerebellum': return ['sca', 'aica', 'pica']
    if b == 'pons': return ['pons', 'sca', 'aica']
    if b == 'medulla-oblongata': return ['va', 'pica']
    if b == 'corpus-callosum': return ['aca', 'splenial']
    if b == 'insula': return ['mca-insula']
    s = SUP.get(b, [])
    if 'circle' in s: return []  # the hypothalamus lives on many tiny vessels of the circle; not counted here
    if MID.search(b): return [{'pca': 'pca-deep'}.get(x, x) for x in s] + (['pcom'] if b == 'thalamus' else []) + (['sca'] if 'colliculus' in b else [])
    if DEEP.search(b): return [x if x == 'acha' else x + '-deep' for x in s]
    return s


piece_v = np.concatenate([np.full(len(v), k) for k, v in enumerate(verts.values())]); pieces = list(verts)
allv = np.vstack(list(verts.values())); alln = np.concatenate([vert_node[i] for i in pieces])
side_of = np.array([0 if 'left' in i else 1 if 'right' in i or i in ODD.values() else 2 for i in pieces])
KD = {}
for f, rx in FAM.items():
    for s in (0, 1):
        m = np.array([bool(re.search(rx, bare(i))) and side_of[k] in (s, 2) for k, i in enumerate(pieces)])[piece_v]
        assert m.any(), f
        KD[f, s] = (cKDTree(allv[m]), pre[alln[m]])
out = np.zeros((NZ, NY, NX), np.uint16); own = np.zeros((NZ, NY, NX), np.uint8); FN = list(FAM)
Z, Y, X = np.where(ins & ~vent & (lab > 0)); Q = O + h * np.stack([X, Y, Z], 1); LB = lab[Z, Y, X]; half = (Q[:, 0] >= 0).astype(int); stat = {}
for l in np.unique(LB):
    i = t['parts'][l]; fam = families(i)
    if not fam: continue
    fixed = 0 if 'left' in i else 1 if 'right' in i else None
    for s in (0, 1):
        k = (LB == l) & ((half == s) if fixed is None else np.full(len(LB), fixed == s))
        if not k.any(): continue
        q = Q[k]; best = np.full(len(q), np.inf); node = np.zeros(len(q), int); win = np.zeros(len(q), int)
        for f in fam:
            kd, num = KD[f, s]; d, j = kd.query(q, workers=4)
            if 'superior-parietal' in i and f == 'aca':
                # The atlas's ACA ends at the front of the precuneus; the ACA reaches this lobule over the precuneus's edge.
                pc = Q[LB == t['parts'].index(f'g-{SIDES[s]}-precuneus')]; d = np.minimum(d, cKDTree(pc).query(q)[0])
            if f == 'splenial': d = np.where(q[:, 1] < -28, d, np.inf)  # the splenium only: the rest of the callosum is the pericallosal artery's
            if 'hippocampus' in i and f == 'acha':
                # The atlas has no hippocampal branches of the PCA, which feed most of it (Erdem 1993, doi 10.3171/jns.1993.79.2.0256): the AChA keeps the head.
                d = np.where(q[:, 1] > -17, d, np.inf)
            if 'pons' in i and f in ('sca', 'aica'):
                # The front and the middle of the pons are the basilar's; the long arteries round it reach only its side, the SCA above and the AICA below.
                up = q[:, 2] > -36; d = np.where((np.abs(q[:, 0]) > 8) & (up if f == 'sca' else ~up) & ((q[:, 1] < -32) | (f == 'aica') & (np.abs(q[:, 0]) > 14)), d, np.inf)
            if 'pons' in i and f == 'pons': d = np.where((np.abs(q[:, 0]) > 11) & (q[:, 1] < -32) & (q[:, 2] < -36), np.inf, d)  # the lower outer corner, with the facial nerve, is the AICA's
            if 'medulla' in i and f == 'pica': d = np.where((np.abs(q[:, 0]) >= 5) & (q[:, 1] < np.median(q[:, 1]) + 2), d, np.inf)  # never the pyramid or the middle, which the vertebral and anterior spinal arteries feed
            g = d < best; best = np.where(g, d, best); node[g] = num[j[g]]; win[g] = FN.index(f) + 1
        out[Z[k], Y[k], X[k]] = node; own[Z[k], Y[k], X[k]] = win; stat[(i, s)] = (k.sum() * h**3 / 1000, {FN[w - 1]: round(100 * (win == w).mean()) for w in np.unique(win)})
# White matter under the cortex is fed by the medullary arteries that come through it: it goes with the nearest cortex of its own side.
wm = is_('white-matter-of') & ins & ~vent; gyri = is_('gyrus|cuneus|lobule|insula') & (out > 0); xs = O[0] + h * np.arange(NX)
for m_ in (xs < 0, xs >= 0):
    to = np.nonzero(m_)[0]; to = slice(to[0], to[-1] + 1); c_ = ndi.distance_transform_edt(~gyri[:, :, to], return_distances=False, return_indices=True); w_ = wm[:, :, to]
    for v_ in (out, own): v_[:, :, to] = np.where(w_, v_[:, :, to][tuple(c_)], v_[:, :, to])
group = lambda f: f.split('-')[0].replace('splenial', 'pca')
x0 = int(round((0 - O[0]) / h)); share = {}
for g in sorted({group(f) for f in FN}):
    m = np.isin(own, [n + 1 for n, f in enumerate(FN) if group(f) == g]); share[g] = [round(float(m[:, :, a].sum() * h**3 / 1000), 1) for a in (slice(0, x0), slice(x0, None))]
print('ml by artery, left / right', share)
if '-v' in sys.argv:
    for (i, s), (ml, d) in sorted(stat.items(), key=lambda x: (bare(x[0][0]), x[0][1])): print(f'{i[2:]:50s}{SIDES[s][0]} {ml:7.1f} ml {d}')

# ── where a clot can be put: artery -> side -> branch -> the slices from its mouth to its end ──
by_pre = np.argsort(pre); at_pre = lambda n: by_pre[n - 1]
ENDS = {
    'mca': ('sphenoid-part', dict(central='artery-of-central-sulcus', prefrontal='prefrontal-artery', angular='angular-gyrus', temporal='temporo-occipital', deep='anterolateral-central')),
    'aca': ('^anterior-cerebral-artery', dict(paracentral='precuneal', frontal='anteromedial-frontal', orbital='medial-frontobasal', deep='distal-medial-striate')),
    'acha': ('trunk-of-anterior-choroidal', dict(capsule='posterior-limb', choroid='lateral-ventricle')),
    'ica': ('internal-carotid', dict(top='internal-carotid')),
    'pca': ('precommunicating', dict(calcarine='calcarine', splenial='splenial', thalamic='thalamogeniculate', midbrain='posteromedial-central')),
    'ba': ('basilar', dict(top='basilar')),
    'pons': (None, dict(medial='medial-branch-of-pontine', lateral='lateral-branch-of-pontine')),
    'sca': ('^superior-cerebellar', dict(medial='superior-vermian', lateral='lateral-branch-of-superior-cerebellar')),
    'aica': ('anterior-inferior-cerebellar', dict(main='anterior-inferior-cerebellar')),
    'pica': ('vertebral', dict(main='posterior-inferior-cerebellar')),
}
KEEP = {'ica': 30, 'pica': 28}  # of these long trunks only the last part before the branch, mm
name_of = [bare(n['piece']) for n in nodes]; node_side = [int(side_of[pieces.index(n['piece'])]) for n in nodes]
routes = {}
for a, (start, ends) in ENDS.items():
    routes[a] = {}
    for s in ((0, 1) if a != 'ba' else (2,)):
        routes[a][['left', 'right', 'both'][s]] = one = {}
        for b, rx in ends.items():
            cand = [k for k in range(nN) if node_side[k] == s and re.search(rx, name_of[k])]
            if a == 'ica':  # up to where the middle cerebral artery leaves
                k = nodes[next(k for k in range(nN) if node_side[k] == s and 'sphenoid-part' in name_of[k] and nodes[k]['p'] >= 0 and 'carotid' in name_of[nodes[k]['p']])]['p']
            else: k = max(cand, key=lambda k: plen[k])
            path = []
            while k >= 0: path.append(k); k = nodes[k]['p']
            path = path[::-1]; first = next(j for j, k in enumerate(path) if re.search(start or rx, name_of[k])); path = path[first:]
            if a in KEEP:
                lim = plen[path[-1]] if a == 'ica' else plen[next(k for k in path if re.search(rx, name_of[k]))]; path = [k for k in path if plen[k] >= lim - KEEP[a]]
            one[b] = path

# ── regions whose loss gives the signs, counted for every slice ──
num_of = {p: k for k, p in enumerate(t['parts'])}; full = (out, lab, ins & ~vent)
# From here on only the tissue voxels, as lists: the empty two thirds of the volume would only cost time.
out, lab, own = out[Z, Y, X], LB, own[Z, Y, X]; xx, yy, zz = Q.T; ax = np.abs(xx); tis = np.ones(len(LB), bool); R = {}
for s, sd in enumerate(SIDES):
    hs = (xx < 0) if s == 0 else (xx >= 0)
    G = lambda *n: tis & hs & np.isin(lab, [num_of[i] for a in n for i in (f'g-{sd}-{a}', f'g-{a}') if i in num_of])
    W = tis & (lab == num_of[f'g-white-matter-of-{sd}-temporal-lobe']); M = np.isin(own, [n + 1 for n, f in enumerate(FN) if group(f) == 'mca'])
    box = lambda y0, y1, z0, z1: (yy >= y0) & (yy <= y1) & (zz >= z0) & (zz <= z1)
    pcg, pog, ic, sfg, pons, med, cb, th = G('precentral-gyrus'), G('postcentral-gyrus'), G('internal-capsule'), G('superior-frontal-gyrus'), G('pons'), G('medulla-oblongata'), G('cerebellum'), G('thalamus')
    cx = M & (G('inferior-frontal-gyrus', 'middle-frontal-gyrus', 'precentral-gyrus', 'postcentral-gyrus', 'superior-temporal-gyrus', 'middle-temporal-gyrus', 'inferior-temporal-gyrus', 'supramarginal-gyrus', 'angular-gyrus', 'lateral-occipital-gyrus', 'superior-parietal-lobule') | (W & (ax > 38)))
    gang, supra = box(-99, 99, -6, 12), box(-99, 99, 22, 40)
    py, my = np.median(yy[pons]), np.median(yy[med]); pz = np.median(zz[pons])
    if s == 0: print('pons', [np.percentile(v[pons], [1, 50, 99]).round() for v in (ax, yy, zz)], 'medulla', [np.percentile(v[med], [1, 50, 99]).round() for v in (ax, yy, zz)])
    one = {
        'face': pcg & (zz < 42), 'arm': pcg & (zz >= 42) & (zz < 64) & (ax >= 18), 'leg': pcg & ((zz >= 64) | (ax <= 18)), 'capsule': ic & (yy < 2),
        'sensory': pog & (zz < 62), 'sensory-leg': pog & ((zz >= 62) | (ax <= 18)), 'broca': G('inferior-frontal-gyrus') & (yy < 34),
        'wernicke': (G('superior-temporal-gyrus') & (yy < -24)) | (G('supramarginal-gyrus') & (zz < 30)), 'angular': G('angular-gyrus'), 'parietal': G('supramarginal-gyrus', 'angular-gyrus'),
        'gaze': G('middle-frontal-gyrus') & (yy < 14) & (zz > 34), 'optic': W & (ax >= 24) & (ax <= 46) & box(-74, -36, -6, 20),
        'medial-frontal': (sfg & (ax < 15)) | (G('cingulate-gyrus') & (yy > 0)), 'visual': G('cuneus', 'lingual-gyrus') & (yy < -58), 'ventral-temporal': G('fusiform-gyrus', 'lingual-gyrus'),
        'memory': G('hippocampus-proper', 'parahippocampal-gyrus'), 'thalamus': th, 'thalamus-sensory': th & (ax > 12) & (yy < -14), 'splenium': G('corpus-callosum') & (yy < -30), 'callosum-front': G('corpus-callosum') & (yy > -10),
        'lgn': G('lateral-geniculate-body', 'optic-tract'), 'crus': G('cerebral-crus'), 'midbrain-medial': G('red-nucleus', 'substantia-nigra'),
        'pons-ventral': pons & (yy > py), 'pons-medial': pons & (ax < 6), 'pons-lateral': pons & (ax > 10) & (yy < py), 'pons-low': pons & (zz < pz) & (ax > 8),
        'medulla-medial': med & (ax < 5), 'medulla-lateral': med & (ax >= 5) & (yy < my + 2), 'cerebellum': cb, 'vermis': cb & (ax < 9),
        'A-C': G('caudate-nucleus'), 'A-L': G('putamen', 'globus-pallidus'), 'A-IC': ic, 'A-I': G('insula'),
        'A-M1': cx & gang & (yy > 8), 'A-M2': cx & gang & (yy <= 8) & (yy > -24), 'A-M3': cx & gang & (yy <= -24), 'A-M4': cx & supra & (yy > 8), 'A-M5': cx & supra & (yy <= 8) & (yy > -32), 'A-M6': cx & supra & (yy <= -32),
        'hemi': tis & hs & (own > 0) & ~pons & ~med & ~cb & ~G('cerebral-crus'),
    }
    for k, m in one.items(): R[f'{sd}:{k}'] = m
R['all'] = tis & (own > 0)
for l in np.unique(lab[own > 0]): R['P:' + t['parts'][l]] = tis & (lab == l)
reg = {}
for k, m in R.items():
    assert m.any(), k
    b = np.bincount(out[m], minlength=nN + 1); i = np.nonzero(b[1:])[0] + 1; reg[k] = dict(total=int(m.sum()), ids=i, cnt=b[i], cum=np.r_[0, np.cumsum(b[1:])])
frac = lambda k, q: (reg[k]['cum'][last[q]] - reg[k]['cum'][pre[q] - 1]) / reg[k]['total']
for a in routes:
    for s, one in routes[a].items():
        if s == 'right' and '-v' not in sys.argv: continue
        for b, path in one.items():
            for q in (path[0], path[len(path) // 2]):
                sh = {k[k.index(':') + 1:] if s != 'both' else k: round(100 * frac(k, q)) for k in R if ':' in k and not k.startswith('P:') and (s == 'both' or k.startswith(s)) and 'A-' not in k}
                print(f'{a}-{s}-{b:12s}{plen[q] - plen[path[0]]:5.0f}/{plen[path[-1]] - plen[path[0]]:.0f} mm {(last[q] >= pre[q]) and reg["all"]["cum"][last[q]] - reg["all"]["cum"][pre[q] - 1]:7d}', ' '.join(f'{k}{v}' for k, v in sh.items() if v >= 8))
# Independent check: count straight from the volume with the set of slices below, not ranges.
rng = np.random.default_rng(3); bad = 0
for q in rng.integers(0, nN, 25):
    below = {int(q)}; st = [int(q)]
    while st:
        for c_ in kids[st.pop()]: below.add(c_); st.append(c_)
    m = np.isin(out, [pre[b] for b in below])
    for k in ('all', 'left:broca', 'right:cerebellum'): bad += abs(int((m & R[k]).sum()) - round(frac(k, q) * reg[k]['total'])) > 0
assert bad == 0, bad

# ── which clot answers a structure chosen in the atlas ──
aim = {}
for i in [*pieces, *TWIN]:
    w = TWIN.get(i, i)
    for a in routes:
        for s, one in routes[a].items():
            for b, path in one.items():
                if i in aim: break
                k = next((k for k in path if nodes[k]['piece'] == w), None)
                if k is not None and not (a in KEEP and w not in ('g-trunk-of-left-internal-carotid-artery', 'g-trunk-of-right-internal-carotid-artery') and 'vertebral' in w and b != 'main'): aim[i] = [a, s, b, round(float(plen[k] - plen[path[0]]), 1)]
    if i in aim: continue
    # Not on a route of its own: the clot goes where this branch leaves the nearest route.
    k = next(k for k in range(nN) if nodes[k]['piece'] == w); up = []
    while k >= 0: up.append(k); k = nodes[k]['p']
    best = None
    for a in routes:
        if a in ('ica', 'ba'): continue
        for s, one in routes[a].items():
            for b, path in one.items():
                j = next((k for k in up if k in path), None)
                if j is not None and (best is None or plen[j] > best[0]): best = (plen[j], [a, s, b, round(float(plen[j] - plen[path[0]]), 1)])
    if best: aim[i] = best[1]
for k in reg:
    if not k.startswith('P:'): continue
    best = None
    for a in routes:
        if a in ('ica', 'ba'): continue
        for s, one in routes[a].items():
            for b, path in one.items():
                v = frac(k, path[0])
                if v >= 0.08 and (best is None or v > best[0] + 1e-9): best = (v, a, s)
    if not best: print('no artery for', k); continue
    v, a, s = best; far = max(((plen[q] - plen[path[0]], b) for b, path in routes[a][s].items() for q in path if frac(k, q) >= v * 0.5), key=lambda x: x[0])
    aim[k[2:]] = [a, s, far[1], round(float(far[0]), 1)]

# ── files for the page ──
os.makedirs('public/stroke', exist_ok=True); out, lab, tis = full
# The brain's surface runs along the outermost voxels: carry the numbers 3 mm outwards, marked (bit 15) so a cut face leaves them out.
dd, (iz, iy, ix) = ndi.distance_transform_edt(~(tis & (lab > 0)), return_indices=True)
ring = (dd > 0) & (dd <= 3.4); v = out[iz, iy, ix][ring]; ext = out.copy(); ext[ring] = np.where(v > 0, v | 0x8000, 0)
Zi, Yi, Xi = np.where(ext > 0); lo = np.maximum(np.array([Xi.min(), Yi.min(), Zi.min()]) - 1, 0); hi = np.minimum(np.array([Xi.max(), Yi.max(), Zi.max()]) + 2, [NX, NY, NZ])
crop = ext[lo[2]:hi[2], lo[1]:hi[1], lo[0]:hi[0]]
b = gzip.compress((crop & 255).astype(np.uint8).tobytes() + (crop >> 8).astype(np.uint8).tobytes(), 9, mtime=0); open('public/stroke/fed.bin.gz', 'wb').write(b)
num = lambda v, n=1: round(float(v), n) if round(float(v), n) % 1 else int(round(float(v)))
json.dump(dict(size=[int(a) for a in hi - lo], origin=[round(float(a), 3) for a in O + h * lo], step=round(h, 4), pieces=pieces, twins=TWIN,
               # slice number - 1 -> last slice below it, piece, MNI, radius
               slices=[[int(last[k]), pieces.index(nodes[k]['piece']), *[num(a) for a in nodes[k]['c']], num(nodes[k]['r'], 2)] for k in by_pre],
               routes={a: {s: {b: [[int(pre[k]), num(plen[k] - plen[path[0]])] for k in path] for b, path in one.items()} for s, one in d.items()} for a, d in routes.items()},
               regions={k: dict(total=r['total'], at=[int(x) for ab in zip(np.diff(np.r_[0, r['ids']]), r['cnt']) for x in ab]) for k, r in reg.items()}),
          open('src/data/stroke-tree.json', 'w'), separators=(',', ':'))
json.dump(dict(aim=dict(sorted(aim.items()))), open('src/data/stroke-index.json', 'w'), separators=(',', ':'))
print('volume', (hi - lo).tolist(), round(len(b) / 1e6, 2), 'MB; tree', os.path.getsize('src/data/stroke-tree.json') // 1000, 'KB; index', os.path.getsize('src/data/stroke-index.json') // 1000, 'KB;', len(aim), 'structures')
