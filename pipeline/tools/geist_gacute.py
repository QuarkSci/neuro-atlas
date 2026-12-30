#!/usr/bin/env python3
"""Geist has no G/g with acute (U+01F4, U+01F5), a letter of the Karakalpak alphabet. This puts the two together from
Geist's own g and acute, for every weight, into src/assets/fonts/geist-gacute.woff2 (SIL OFL 1.1, as Geist itself).
  python3 pipeline/tools/geist_gacute.py        (needs fonttools and brotli)"""
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables._g_l_y_f import Glyph, GlyphComponent
from fontTools.ttLib.tables.TupleVariation import TupleVariation
from fontTools import subset

SRC = 'node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2'
OUT = 'src/assets/fonts/geist-gacute.woff2'
f = TTFont(SRC)
cmap, glyf, gvar, hmtx = f.getBestCmap(), f['glyf'], f['gvar'], f['hmtx']


def middle(name):
    g = glyf[name]
    g.recalcBounds(glyf)
    return (g.xMin + g.xMax) / 2


order = f.getGlyphOrder()
for code, base, model in ((0x1F5, 'g', 'ó'), (0x1F4, 'G', 'Ó')):
    base, like = cmap[ord(base)], cmap[ord(model)]
    parts = glyf[like].components
    letter, acute = parts[0], parts[1]
    shift = round(middle(base) - middle(letter.glyphName)) if base != letter.glyphName else 0
    if code == 0x1F5:  # the ear of g pulls its box to the right; the accent belongs over the bowl
        shift = round(hmtx[base][0] / 2 - hmtx[letter.glyphName][0] / 2 + (glyf[base].xMin - glyf[letter.glyphName].xMin) / 2)
    new = Glyph()
    new.numberOfContours = -1
    new.components = []
    for name, x, y in ((base, 0, 0), (acute.glyphName, acute.x + shift, acute.y)):
        c = GlyphComponent()
        c.glyphName, c.x, c.y, c.flags = name, x, y, 0x0004 | 0x0002
        new.components.append(c)
    name = f'uni{code:04X}'
    glyf[name] = new
    new.recalcBounds(glyf)
    hmtx[name] = (hmtx[base][0], new.xMin)
    # Weight: the accent moves as it does on the model letter, the width follows the base letter.
    phantom = {tuple(sorted(v.axes.items())): v.coordinates[-4:] for v in gvar.variations[base]}
    accent = {tuple(sorted(v.axes.items())): v.coordinates[1] for v in gvar.variations[like]}
    gvar.variations[name] = [
        TupleVariation(dict(k), [(0, 0), accent.get(k) or (0, 0), *[p or (0, 0) for p in phantom.get(k, [(0, 0)] * 4)]]) for k in {**phantom, **accent}
    ]
    for t in f['cmap'].tables:
        if t.isUnicode():
            t.cmap[code] = name
f.setGlyphOrder(glyf.glyphOrder)
f['maxp'].numGlyphs = len(glyf.glyphOrder)
for tag in ('HVAR', 'GSUB', 'GPOS', 'GDEF', 'DSIG'):  # widths then come from gvar
    if tag in f:
        del f[tag]
o = subset.Options()
o.flavor, o.notdef_outline, o.name_IDs, o.hinting = 'woff2', True, ['*'], False
s = subset.Subsetter(o)
s.populate(unicodes=[0x1F4, 0x1F5])
s.subset(f)
f.flavor = 'woff2'
f.save(OUT)
print(OUT, [hex(c) for c in f.getBestCmap()], f.getGlyphOrder())
