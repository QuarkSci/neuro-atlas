"""Pack the whole-head MRI and its labels for the three-plane MRI viewer (src/ui/MriViewer.tsx).

    pipeline/.venv/bin/python pipeline/tools/mri_volume.py

t1, t2   ICBM 2009b nonlinear symmetric, 0.5 mm (Fonov et al. 2011): axial slices, 24 to a WebP sheet.
labels   Allen Human Reference Atlas - 3D, 2020 (Ding et al. 2016; CC BY 4.0). It was drawn on this very
         template, voxel for voxel, so its borders lie on the borders seen in the scan. One byte per voxel.
"""

from __future__ import annotations

import gzip
import json
from pathlib import Path

import nibabel as nib
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / 'data' / 'raw'
OUT = ROOT / 'public' / 'mri'
META = ROOT / 'src' / 'data' / 'mri-volume.json'
TEMPLATE = RAW / 'mri' / 'icbm2009b_sym'
LO, HI = (-94, -130, -72), (94, 92, 98)  # MNI mm
STEP = 0.5
COLS, ROWS = 6, 4
LEVELS = {'t1': (1, 99.9), 't2': (1, 99.7)}


def names(node, out):
    for n in node if isinstance(node, list) else [node]:
        if 'id' in n:
            out[n['id']] = [n.get('acronym'), n.get('name')]
        for key in ('msg', 'children'):
            names(n.get(key) or [], out)
    return out


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    ref = None
    for kind, (p0, p1) in LEVELS.items():
        img = nib.load(str(TEMPLATE / f'mni_icbm152_{kind}_tal_nlin_sym_09b_hires.nii'))
        if ref is None:
            ref = img.affine
            a = [int(round((lo - ref[k, 3]) / STEP)) for k, lo in enumerate(LO)]
            size = [int((hi - lo) / STEP) for lo, hi in zip(LO, HI)]
            box = tuple(slice(i, i + n) for i, n in zip(a, size))
        assert np.allclose(img.affine, ref)
        d = np.asarray(img.dataobj, dtype=np.float32)[box]
        lo, hi = np.percentile(d[60:-60, 80:-80, 60:-60], (p0, p1))
        d = (np.clip((d - lo) / (hi - lo), 0, 1) * 255).astype(np.uint8)
        nx, ny, nz = size
        total = 0
        for s in range(0, nz, COLS * ROWS):
            sheet = np.zeros((ROWS * ny, COLS * nx), np.uint8)
            for k in range(s, min(nz, s + COLS * ROWS)):
                r, c = divmod(k - s, COLS)
                sheet[r * ny : (r + 1) * ny, c * nx : (c + 1) * nx] = d[:, :, k].T
            f = OUT / f'{kind}-{s // (COLS * ROWS):02d}.webp'
            Image.fromarray(sheet).save(f, 'WEBP', quality=82, method=6)
            total += f.stat().st_size
        print(kind, size, f'{total / 1e6:.1f} MB')
    lab = nib.load(str(RAW / 'brainstem' / 'allen_annotation_full.nii.gz'))
    assert np.allclose(lab.affine, ref)
    full = np.asarray(lab.dataobj)
    d = full[box]
    assert (d > 0).sum() == (full > 0).sum(), 'the box cuts the brain'
    ids = [int(i) for i in np.unique(d) if i]
    assert len(ids) < 256
    packed = (np.searchsorted([0, *ids], d)).astype(np.uint8)
    blob = gzip.compress(packed.transpose(2, 1, 0).tobytes(), 9, mtime=0)
    (OUT / 'labels.bin.gz').write_bytes(blob)
    known = names(json.loads((RAW / 'brainstem' / 'allen_ontology_graph16.json').read_text()), {})
    META.write_text(
        json.dumps({'size': size, 'origin': LO, 'step': STEP, 'cols': COLS, 'rows': ROWS, 'labels': [[i, *known[i]] for i in ids]}, separators=(',', ':')) + '\n'
    )
    print('labels', len(ids), f'{len(blob) / 1e6:.1f} MB')


if __name__ == '__main__':
    main()
