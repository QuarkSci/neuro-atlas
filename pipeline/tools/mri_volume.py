"""Pack the whole-head MRI and its labels for the MRI viewer (src/ui/MriViewer.tsx) and the cut faces of the 3D model (src/scene/mriCap.ts).

    pipeline/.venv/bin/python pipeline/tools/mri_volume.py

t1, t2   ICBM 2009b nonlinear symmetric, 0.5 mm (Fonov et al. 2011): axial slices, 24 to a WebP sheet.
labels   Allen Human Reference Atlas - 3D, 2020 (Ding et al. 2016; CC BY 4.0). It was drawn on this very
         template, voxel for voxel, so its borders lie on the borders seen in the scan. One byte per voxel.
mask     Two signed distances at 1 mm (0.1 mm steps, 128 = the border): the head against the air, and the brain with
         the fluid of its fissures. Smooth where the scan itself fades out, so a cut face gets a clean rim.
"""

from __future__ import annotations

import gzip
import json
from pathlib import Path

import nibabel as nib
import numpy as np
from PIL import Image
from scipy import ndimage as nd

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / 'data' / 'raw'
OUT = ROOT / 'public' / 'mri'
META = ROOT / 'src' / 'data' / 'mri-volume.json'
TEMPLATE = RAW / 'mri' / 'icbm2009b_sym'
LO, HI = (-94, -130, -72), (94, 98, 110)  # MNI mm; the scan ends at y 98 and z -72, the scalp at z 106
STEP = 0.5
COLS, ROWS = 6, 4
CORE = tuple(slice(60, n) for n in (316, 364, 280))  # inside the brain: sets the grey levels
LEVELS = {'t1': (1, 99.9), 't2': (1, 99.7)}


def names(node, out):
    for n in node if isinstance(node, list) else [node]:
        if 'id' in n:
            out[n['id']] = [n.get('acronym'), n.get('name')]
        for key in ('msg', 'children'):
            names(n.get(key) or [], out)
    return out


def distance(m: np.ndarray) -> np.ndarray:
    """Signed distance (inside positive) of a 0.5 mm mask, as bytes at 1 mm."""
    s = (nd.distance_transform_edt(m) - nd.distance_transform_edt(~m)) * STEP
    s = nd.gaussian_filter(np.clip(s, -3, 3).astype(np.float32), 1.2)[::2, ::2, ::2]
    return (np.clip(np.round(128 + s * 10), 0, 255)).astype(np.uint8)


def ball(mm: float) -> np.ndarray:
    r = int(mm / STEP)
    g = np.mgrid[-r : r + 1, -r : r + 1, -r : r + 1]
    return (g**2).sum(0) <= r * r


def close(m: np.ndarray, mm: float) -> np.ndarray:
    """Fills everything narrower than twice `mm`."""
    p = np.pad(m, int(mm / STEP) + 2)
    p = nd.distance_transform_edt(~p) * STEP <= mm
    p = nd.distance_transform_edt(p) * STEP > mm
    q = int(mm / STEP) + 2
    return p[q:-q, q:-q, q:-q] | m


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    ref, scans = None, {}
    for kind, (p0, p1) in LEVELS.items():
        img = nib.load(str(TEMPLATE / f'mni_icbm152_{kind}_tal_nlin_sym_09b_hires.nii'))
        if ref is None:
            ref = img.affine
            a = [int(round((lo - ref[k, 3]) / STEP)) for k, lo in enumerate(LO)]
            size = [int((hi - lo) / STEP) for lo, hi in zip(LO, HI)]
            box = tuple(slice(i, i + n) for i, n in zip(a, size))
        assert np.allclose(img.affine, ref)
        d = np.asarray(img.dataobj, dtype=np.float32)[box]
        lo, hi = np.percentile(d[CORE[0], 80:CORE[1].stop, CORE[2]], (p0, p1))
        d = (np.clip((d - lo) / (hi - lo), 0, 1) * 255).astype(np.uint8)
        scans[kind] = d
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
    # The head: whatever is brighter than air once the noise is smoothed, without holes.
    head = nd.gaussian_filter(scans['t1'].astype(np.float32), 1.5) > 34
    head = close(head | (d > 0), 6)
    lab_, n = nd.label(head)
    head = lab_ == np.argmax(np.bincount(lab_.ravel())[1:]) + 1
    head = np.stack([nd.binary_fill_holes(head[:, :, k]) for k in range(head.shape[2])], 2)
    brain = close(d > 0, 4)
    mask = np.stack([distance(head), distance(brain)])
    blob2 = gzip.compress(mask.transpose(0, 3, 2, 1).tobytes(), 9, mtime=0)
    (OUT / 'mask.bin.gz').write_bytes(blob2)
    print('mask', mask.shape, f'{len(blob2) / 1e6:.2f} MB')
    # Mean brightness of cortex, white matter and fluid: the scanner-window presets are worked out from these.
    ribbon = np.isin(d, [i for i in ids if 12113 <= i <= 12155])
    white = nd.binary_erosion(d == 10557, iterations=3)
    fluid = nd.binary_erosion(np.isin(d, [10597, 10598, 10599, 10600]), iterations=2)
    means = {k: [round(float(np.median(v[m])) / 255, 3) for m in (ribbon, white, fluid)] for k, v in scans.items()}
    print('grey, white, fluid', means, int(ribbon.sum()), int(white.sum()), int(fluid.sum()))
    known = names(json.loads((RAW / 'brainstem' / 'allen_ontology_graph16.json').read_text()), {})
    META.write_text(
        json.dumps({'size': size, 'origin': LO, 'step': STEP, 'cols': COLS, 'rows': ROWS, 'means': means, 'labels': [[i, *known[i]] for i in ids]}, separators=(',', ':')) + '\n'
    )
    print('labels', len(ids), f'{len(blob) / 1e6:.1f} MB')


if __name__ == '__main__':
    main()
