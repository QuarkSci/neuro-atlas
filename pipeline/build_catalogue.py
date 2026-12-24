"""Merge the per-source catalogues into src/data/parts.json for the app.

Reads data/gross.json (BodyParts3D) and data/julich.json (Julich-Brain) and
assigns every mesh a system, a side, a concept (bilateral pair) and, for
Julich areas, a parent group (the nucleus / gyrus named in parentheses).
Duplicate BodyParts3D names on the same side keep the higher-resolution mesh;
same name on opposite sides (e.g. two "Pons" halves) become left/right.

Usage: python3 pipeline/build_catalogue.py [--source OUT]   (--source: without complete_sides.py's fixes, into OUT)
"""
import json, pathlib, re, sys
from collections import defaultdict

ROOT = pathlib.Path(__file__).resolve().parents[1]
G = json.load(open(ROOT / 'data/gross.json'))
J = json.load(open(ROOT / 'data/julich.json'))

GROSS_SYSTEM = [
    # Order matters: a vessel "to right lateral ventricle" is a vessel.
    (r'arter', 'arteries'),
    (r'vein|sinus|jugular', 'veins'),
    (r'nerve|ganglion|olfactory (bulb|tract)', 'cranial-nerves'),
    (r'tentorium|falx|dura|arachnoid|pia mater|diaphragma', 'meninges'),
    (r'bone$|^mandible$|maxilla$|^ethmoid$|^sphenoid$|^vomer$|concha', 'skull'),
    (r'ventricle|aqueduct|choroid plexus|interventricular', 'ventricles'),
    (r'cerebell|vermis|flocculus', 'cerebellum'),
    (r'pons|medulla|colliculus|brachium|midbrain|peduncle|cerebral crus|red nucleus|substantia nigra|olive|pyramid|tectum|tegmentum', 'brainstem'),
    (r'thalam|geniculate|habenula|pineal|pituitary|hypophysis|optic chiasm|optic tract|mammillary|stria medullaris|infundibul|tuber cinereum|preoptic|suprachiasmatic|supraoptic|periventricular nucleus', 'diencephalon'),
    (r'caudate|putamen|globus pallidus|accumbens|lentiform|claustrum', 'basal-ganglia'),
    (r'white matter|corpus callosum|fornix|internal capsule|external capsule|commissure|corona radiata|radiation|cingulum|fasciculus|capsule|tapetum|lemniscus|corticospinal|stria terminalis', 'white-matter'),
    (r'.', 'telencephalon'),
]
JULICH_SYSTEM = {
    'Thalamus': 'diencephalon', 'Metathalamus': 'diencephalon', 'Subthalamus': 'diencephalon',
    'Midbrain': 'brainstem', 'Cerebellum': 'cerebellum',
    'Ventral Striatum': 'basal-ganglia', 'Ventral Pallidum': 'basal-ganglia',
}

def slug(s):
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')

def gross_system(name):
    for rx, sys_ in GROSS_SYSTEM:
        if re.search(rx, name, re.I):
            return sys_

def side_of(name, centroid):
    x = centroid[0]
    # A side anywhere in the name counts ("Trunk of left ... artery", also run together: "rightpericallosal").
    m = re.search(r'\b(left|right)', name, re.I)
    if m:
        return m.group(1).lower()
    return 'left' if x < -4 else 'right' if x > 4 else 'midline'

parts = []

# ── BodyParts3D ─────────────────────────────────────────────────────────
by_name = defaultdict(list)
for p in G:
    by_name[p['name']].append(p)
# The source names the brachia of the superior colliculi after the opposite side.
for a, b in [('Brachium of left superior colliculus', 'Brachium of right superior colliculus')]:
    if by_name[a] and by_name[a][0]['centroid'][0] > 0:
        by_name[a], by_name[b] = by_name[b], by_name[a]
for name, group in by_name.items():
    # Two meshes with the same name: mirrored halves become left/right,
    # same-side duplicates keep the more detailed mesh.
    if len(group) > 1 and not re.match(r'^(Left|Right)\b', name):
        xs = sorted(group, key=lambda p: p['centroid'][0])
        if xs[0]['centroid'][0] < 0 < xs[-1]['centroid'][0] and xs[-1]['centroid'][0] - xs[0]['centroid'][0] > 3:
            for p in xs:
                p['_side'] = 'left' if p['centroid'][0] < 0 else 'right'
                p['_name'] = f"{p['_side'].capitalize()} {name[0].lower() + name[1:]}"
            keep = xs
        else:
            keep = [max(group, key=lambda p: p['faces'])]
    else:
        keep = [max(group, key=lambda p: p['faces'])]
    for p in keep:
        n = p.get('_name', name)
        side = p.get('_side') or side_of(n, p['centroid'])
        base = re.sub(r'^(Left|Right) ', '', n)
        parts.append(dict(
            id=f"g-{slug(n)}", name={'en': n}, system=gross_system(n), layer='gross', side=side,
            concept=slug(base), mesh=f"gross/{p['id']}.glb", centroid=p['centroid'], bbox=p['bbox'],
            faces=p['faces'], ref=p['fma'],
        ))

# ── Mirrored twins of one-sided vessels (pipeline/mirror_vessels.py) ───
# BodyParts3D gives most veins on the right only; the twin is the original
# mesh mirrored and fitted to this specimen's other hemisphere — marked so,
# never passed off as a separate source mesh.
MIRRORED = ROOT / 'data/gross_mirrored.json'
if MIRRORED.exists():
    have = {p['id'] for p in parts}
    for p in json.load(open(MIRRORED)):
        n = p['name']
        base = re.sub(r'^(Left|Right) ', '', n)
        pid = f"g-{slug(n)}"
        assert pid not in have, f'mirrored twin collides: {pid}'
        have.add(pid)
        parts.append(dict(
            id=pid, name={'en': n}, system=gross_system(n), layer='gross', side=p['side'],
            concept=slug(base), mesh=f"gross/{p['id']}.glb", centroid=p['centroid'], bbox=p['bbox'],
            faces=p['faces'], ref=p['fma'], mirrorOf=p['of'],
            meshSource=dict(title=f"BodyParts3D 4.3 · mirrored from the {'right' if p['side'] == 'left' else 'left'} side (the source models it on one side only) · CC BY-SA 2.1 JP",
                            url='https://lifesciencedb.jp/bp3d/'),
        ))

# ── Both sides complete (pipeline/complete_sides.py) ────────────────────
SIDES = ROOT / 'data/gross_sides.json'
SOURCE = sys.argv[sys.argv.index('--source') + 1] if '--source' in sys.argv else None
MIRROR_NOTE = "BodyParts3D 4.3 · {} mirrored from the {} side (the source models it on one side only) · CC BY-SA 2.1 JP"
if SIDES.exists() and not SOURCE:
    S = json.load(open(SIDES))
    by_id = {p['id']: p for p in parts}
    geo = ('mesh', 'faces', 'bbox', 'centroid')
    for i in S['drop']:
        parts.remove(by_id.pop(i))
    for i, c in S['change'].items():
        p = by_id[i]
        p.update({k: c[k] for k in geo})
        if c['how'] == 'split':  # both halves are source geometry: no longer a mirrored twin
            p.pop('mirrorOf', None)
            p.pop('meshSource', None)
        elif c['how'].startswith('twin') and 'mirrorOf' not in p:
            what = {'twin': 'mesh', 'twin-pieces': 'missing pieces', 'twin-branches': 'left branches'}[c['how']]
            p['meshSource'] = dict(title=MIRROR_NOTE.format(what, 'right' if p['side'] != 'right' else 'left'), url='https://lifesciencedb.jp/bp3d/')
    for a in S['add']:
        n, like = a['name'], by_id[a['like']]
        pid = f"g-{slug(n)}"
        assert pid not in by_id, f'side twin collides: {pid}'
        q = dict(id=pid, name={'en': n}, system=like['system'], layer='gross', side=a['side'],
                 concept=slug(re.sub(r'^(Left|Right) ', '', n)), **{k: a[k] for k in geo}, ref=like['ref'])
        if 'mirrorOf' in a:
            q.update(mirrorOf=a['mirrorOf'], meshSource=dict(title=MIRROR_NOTE.format('mesh', 'right' if a['side'] == 'left' else 'left'), url='https://lifesciencedb.jp/bp3d/'))
        parts.append(q)
        by_id[pid] = q
    # Names the source got wrong or ran together (ids stay, so links and saved views keep working).
    by_id['g-trunk-of-rightpericallosal-artery']['name']['en'] = 'Trunk of right pericallosal artery'
    for sd in ('left', 'right'):  # filed as "temporal lobe", but the mesh is the white matter of the whole hemisphere
        by_id[f'g-white-matter-of-{sd}-temporal-lobe']['name']['en'] = f'White matter of {sd} cerebral hemisphere'

# ── Sulci: the surfaces between neighbouring gyri (pipeline/sulci.py) ───
SULCI = ROOT / 'data/gross_sulci.json'
if SULCI.exists() and not SOURCE:
    for s in json.load(open(SULCI)):
        parts.append(dict(id=f"g-{slug(s['name'])}", name={'en': s['name']}, system='sulci', layer='gross', side=s['side'],
                          concept=slug(re.sub(r'^(Left|Right) ', '', s['name'])), mesh=s['mesh'], centroid=s['centroid'], bbox=s['bbox'], faces=s['faces'],
                          sulcus=s['sulcus'], meshSource=dict(title='Derived from BodyParts3D 4.3: the surface half-way between the neighbouring gyri · CC BY-SA 2.1 JP',
                                                              url='https://lifesciencedb.jp/bp3d/')))

# ── Depth below the brain surface (pipeline/depth.py) ───────────────────
DEPTH = ROOT / 'data/gross_depth.json'
if DEPTH.exists() and not SOURCE:
    for pid, d in json.load(open(DEPTH)).items():
        by_id[pid]['depth'] = d

# ── Julich-Brain ────────────────────────────────────────────────────────
groups = {}
for p in J:
    m = re.match(r'^(.*?) \((.*)\) (left|right)$', p['name'])
    if not m:
        print('?? unparsed', p['name']); continue
    area, paren, hemi = m.groups()
    head = paren.split(',')[0].strip()          # "Thalamus", "PostCG", "Amygdala"…
    sys_ = JULICH_SYSTEM.get(head, 'telencephalon')
    gid = f"j-{slug(head)}-{hemi}"
    if gid not in groups:
        groups[gid] = dict(id=gid, name={'en': f"{head} — {hemi} (Julich-Brain)"}, system=sys_, layer='julich',
                           side=hemi, group=True, concept=f"j-{slug(head)}")
    parts.append(dict(
        id=f"j-{slug(area)}-{hemi}", name={'en': f"{hemi.capitalize()} {area} ({paren})"}, system=sys_, layer='julich', side=hemi,
        parent=gid, concept=f"j-{slug(area)}", mesh=f"julich/{p['id']}.glb", centroid=p['centroid'],
        bbox=p['bbox'], faces=p['faces'], ref=str(p['label']),
    ))
parts = list(groups.values()) + parts

# ── neuroparc atlases (Brodmann, Desikan, Destrieux, Glasser, JHU) ───────
PARCEL = {
    'brodmann': ('telencephalon', 'ba'), 'glasser': ('telencephalon', 'gl'), 'destrieux': ('telencephalon', 'ds'),
    'desikan': (None, 'dk'), 'jhu': ('white-matter', 'wm'),
}
for layer, (fixed, prefix) in PARCEL.items():
    f = ROOT / f'data/{layer}.json'
    if not f.exists():
        print('missing', f); continue
    for p in json.load(open(f)):
        n = p['name']
        sys_ = fixed or gross_system(n)
        if layer == 'jhu' and re.search(r'cerebellar peduncle|pontine', n, re.I):
            sys_ = 'brainstem'
        # Proper nouns keep their capital after the side prefix.
        body = n if re.match(r'^(Brodmann|Heschl|Broca|Wernicke|Rolandic|Sylvian)', n) else n[0].lower() + n[1:]
        shown = n if p['side'] == 'midline' else f"{p['side'].capitalize()} {body}"
        if layer == 'brodmann':
            shown = re.sub(r'Brodmann area (\d+)', r'Brodmann area \1 (BA\1)', shown)
        parts.append(dict(
            id=f"{prefix}-{p['id']}", name={'en': shown}, system=sys_, layer=layer, side=p['side'],
            concept=f"{prefix}-{slug(n)}", mesh=f"{layer}/{p['id']}.glb", centroid=p['centroid'],
            bbox=p['bbox'], faces=p['faces'], ref=str(p['label']),
        ))

# ── Brainstem (Allen + AAN) and cerebellum (SUIT) sub-parcellations ─────
# Each layer gets midline group parts (midbrain / pons / medulla; cerebellar
# lobes / deep nuclei) so the hierarchy tree reads like a textbook.
SUB = {
    'bstem': ('brainstem', 'bs', {
        'midbrain': 'Midbrain', 'pons': 'Pons', 'medulla': 'Medulla oblongata'}),
    'suit': ('cerebellum', 'cb', {
        'anterior-lobe': 'Anterior lobe of cerebellum', 'posterior-lobe': 'Posterior lobe of cerebellum',
        'flocculonodular-lobe': 'Flocculonodular lobe', 'deep-nuclei': 'Deep cerebellar nuclei'}),
}
SUB_URL = {
    'Allen Human Reference Atlas – 3D, 2020 (Ding et al.) · CC BY 4.0': 'https://download.alleninstitute.org/informatics-archive/allen_human_reference_atlas_3d_2020/version_1/',
    'Harvard Ascending Arousal Network Atlas v2.0 (Edlow & Kinney 2023) · CC0': 'https://doi.org/10.5061/dryad.zw3r228d2',
    'Diedrichsen 2009 probabilistic cerebellar atlas (SUIT) · CC BY-NC 3.0': 'https://github.com/DiedrichsenLab/cerebellar_atlases',
}
for layer, (sys_, prefix, groups_) in SUB.items():
    f = ROOT / f'data/{layer}.json'
    if not f.exists():
        print('missing', f); continue
    for gid, gname in groups_.items():
        parts.append(dict(id=f'{prefix}-{gid}', name={'en': gname}, system=sys_, layer=layer, side='midline',
                          group=True, concept=f'{prefix}-{gid}'))
    for p in json.load(open(f)):
        n = p['name']
        shown = n if p['side'] == 'midline' else f"{p['side'].capitalize()} {n[0].lower() + n[1:]}"
        parts.append(dict(
            id=f"{prefix}-{p['id']}", name={'en': shown}, system=sys_, layer=layer, side=p['side'],
            parent=f"{prefix}-{p['group']}", concept=f"{prefix}-{slug(n)}", mesh=f"{layer}/{p['id']}.glb",
            centroid=p['centroid'], bbox=p['bbox'], faces=p['faces'], ref=str(p['label']),
            meshSource=dict(title=p['source'], url=SUB_URL[p['source']]),
        ))

# ── Overall bounds ──────────────────────────────────────────────────────
lo = [min(p['bbox'][0][i] for p in parts if 'bbox' in p) for i in range(3)]
hi = [max(p['bbox'][1][i] for p in parts if 'bbox' in p) for i in range(3)]

out = pathlib.Path(SOURCE) if SOURCE else ROOT / 'src/data/parts.json'
out.write_text(json.dumps(dict(bbox=[lo, hi], parts=parts), ensure_ascii=False, separators=(',', ':')))
from collections import Counter
print(len(parts), 'parts ->', out, f'({out.stat().st_size // 1024} KB)')
print(Counter(p['system'] for p in parts))
print(Counter(p['layer'] for p in parts))
