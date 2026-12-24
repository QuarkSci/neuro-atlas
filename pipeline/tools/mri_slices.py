"""Cut MRI slices for the cross-section viewer's "MRI" view.

Same principle as real_slices.py: every frame in pipeline/section_frames.json
comes from the app's own atlasSlice(), so sampling an MNI-space volume on that
plane and window registers image and atlas contours by construction.

    pipeline/.venv/bin/python pipeline/tools/mri_slices.py [section-id | code ...]

Volumes (data/raw/mri, never committed):
  t1, t2, pd  ICBM 2009b nonlinear symmetric, 0.5 mm, average of many adults
          (Fonov et al. 2011) — free use with the copyright notice.
  7t      Synthesized FLASH25, one ex vivo brain, 7 T, warped to ICBM 2009b
          nonlinear asymmetric (Edlow et al. 2019) — CC0.

Grey values are windowed once per volume, not per slice, the way a scan is read
at one window/level: the same tissue has the same grey on every plate.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import nibabel as nib
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / 'data' / 'raw' / 'mri'
FRAMES = ROOT / 'pipeline' / 'section_frames.json'
OUT_DIR = ROOT / 'public' / 'sections' / 'mri'
MANIFEST = ROOT / 'src' / 'data' / 'sections' / 'mri.json'

PX_MM = 0.1  # output sampling; coarser volumes are interpolated (cubic), and the viewer states the voxel size
VOLUMES = {
    't1': RAW / 'icbm2009b_sym' / 'mni_icbm152_t1_tal_nlin_sym_09b_hires.nii',
    't2': RAW / 'icbm2009b_sym' / 'mni_icbm152_t2_tal_nlin_sym_09b_hires.nii',
    'pd': RAW / 'icbm2009b_sym' / 'mni_icbm152_pd_tal_nlin_sym_09b_hires.nii',
    '7t': RAW / 'edlow7t' / 'Synthesized_FLASH25_in_MNI_v2_200um.nii',
}
# Percentiles of the central brain box that become black and white.
# PD has little contrast between tissues, so its window is the narrowest, as on a workstation.
LEVELS = {'t1': (2, 99.95), 't2': (0.5, 99.7), 'pd': (6, 99.95), '7t': (0.5, 99.8)}
# Plates a volume does not reach: the templates end in the lower medulla (U1), the ex vivo brain was cut just above it (U2).
SKIP = {('t1', 'U1'), ('t2', 'U1'), ('pd', 'U1'), ('7t', 'U1'), ('7t', 'U2')}
BOX = ((-45, 45), (-60, 30), (-50, 40))  # MNI mm: deep brain and brainstem, no skull


def plane(f: dict, w: int, h: int) -> np.ndarray:
    """MNI coordinates (h, w, 3) of the pixel centres; row 0 is the top of the figure."""
    x0, y0, x1, y1 = f['window']
    xs = x0 + (np.arange(w) + 0.5) * ((x1 - x0) / w)
    ys = y1 - (np.arange(h) + 0.5) * ((y1 - y0) / h)
    gx, gy = np.meshgrid(xs, ys)
    o, u, v = (np.array(f[k], dtype=np.float64) for k in ('origin', 'u', 'v'))
    return o + gx[..., None] * u + gy[..., None] * v


def sample(img, mni: np.ndarray, order: int = 3) -> np.ndarray:
    """Interpolate the volume at MNI points, reading only the block they need."""
    to_vox = np.linalg.inv(img.affine)
    vox = mni @ to_vox[:3, :3].T + to_vox[:3, 3]
    shape = np.array(img.shape[:3])
    lo = np.clip(np.floor(vox.reshape(-1, 3).min(0)).astype(int) - 6, 0, shape - 1)
    hi = np.clip(np.ceil(vox.reshape(-1, 3).max(0)).astype(int) + 7, 1, shape)
    block = np.asarray(img.dataobj[lo[0] : hi[0], lo[1] : hi[1], lo[2] : hi[2]], dtype=np.float32)
    return map_coordinates(block, (vox - lo).transpose(2, 0, 1), order=order, mode='constant', cval=0.0)


def level(img, kind: str) -> tuple[float, float]:
    """One black/white window for the whole volume, from its deep-brain box."""
    gs = [np.arange(a, b, 1.0) for a, b in BOX]
    pts = np.stack(np.meshgrid(*gs, indexing='ij'), -1).reshape(len(gs[0]), -1, 3)
    vals = sample(img, pts, order=0).ravel()
    vals = vals[vals > 0]
    lo, hi = np.percentile(vals, LEVELS[kind])
    return float(lo), float(hi)


def main() -> None:
    only = set(sys.argv[1:])
    frames = [f for f in json.loads(FRAMES.read_text()) if not only or f['id'] in only or f['code'] in only]
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    manifest = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {}
    for kind, path in VOLUMES.items():
        img = nib.load(str(path), mmap=True)
        voxel = float(np.abs(np.linalg.det(img.affine[:3, :3])) ** (1 / 3))
        lo, hi = level(img, kind)
        print(f'{kind}: {img.shape} @ {voxel:.2f} mm, axes {"".join(nib.aff2axcodes(img.affine))}, window {lo:.1f}–{hi:.1f}', flush=True)
        for f in frames:
            if (kind, f['code']) in SKIP:
                continue
            x0, y0, x1, y1 = f['window']
            w, h = int(round((x1 - x0) / PX_MM)), int(round((y1 - y0) / PX_MM))
            sl = sample(img, plane(f, w, h))
            out = np.clip((sl - lo) / (hi - lo), 0, 1)
            name = f"{f['id']}-{kind}.webp"
            Image.fromarray((out * 255).astype(np.uint8), mode='L').save(OUT_DIR / name, 'WEBP', quality=86, method=6)
            manifest.setdefault(f['id'], {})[kind] = {
                'file': name,
                'window': [round(x, 3) for x in f['window']],
                'px': [w, h],
                'mmPerPx': round((x1 - x0) / w, 4),
                'voxelMm': round(voxel, 3),
                'source': 'edlow7t' if kind == '7t' else 'icbm2009b',
            }
            print(f"  {f['code']:4} {name:44} {w}×{h}px {(OUT_DIR / name).stat().st_size / 1024:.0f} KB  empty {np.mean(sl <= 0):.0%}", flush=True)
    MANIFEST.write_text(json.dumps(manifest, indent=1, sort_keys=True) + '\n')


if __name__ == '__main__':
    main()
