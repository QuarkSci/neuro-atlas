"""Distances between whole-system colours, both modes and the colour-blind-safe set (CIEDE2000).

Run from the repository root: pipeline/.venv/bin/python scripts/audit-palette.py
Touching structures: `pipeline/palette.py` prints them when it solves; what
the screen shows: `scripts/audit-colours.mjs`.
"""
import itertools, json, re, sys

import numpy as np

sys.path.insert(0, 'pipeline')
from palette import cvd, de, hx, lab

all_ = json.load(open('src/data/colours.json'))
data = all_['by-system']
real = dict(re.findall(r"  '?([\w-]+)'?: '(#\w+)'", re.search(r'REAL_SYSTEM[^{]*\{(.*?)\n\}', open('src/data/colours.ts').read(), re.S).group(1)))
# The solved systems have a colour per structure: take the one nearest their mean.
members = {}
for c, s in json.load(open('pipeline/palette_contacts.json'))['system'].items():
    if c in all_['real']:
        members.setdefault(s, []).append(hx(all_['real'][c]))
for s, v in members.items():
    v = np.array(v)
    real[s] = '#' + ''.join(f'{round(x * 255):02x}' for x in v[np.abs(v - v.mean(0)).sum(1).argmin()])
for name, c in {'real': real, **data}.items():
    for sight, see in (('normal', lambda v: v), ('deuteranopia', lambda v: cvd(v, 'deut')), ('protanopia', lambda v: cvd(v, 'prot'))):
        r = sorted((round(float(de(lab(see(hx(c[a])[None])), lab(see(hx(c[b])[None])))[0]), 1), a, b) for a, b in itertools.combinations(c, 2))
        print(f'{name:6}{sight:13}{len(r)} pairs  <10: {sum(x[0] < 10 for x in r)}  <20: {sum(x[0] < 20 for x in r)}  closest', *(f'{v} {a}|{b}' for v, a, b in r[:3]), sep='  ')
