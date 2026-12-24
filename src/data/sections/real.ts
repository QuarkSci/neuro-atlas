import manifest from './real.json'

/**
 * Real-image slices cut by `pipeline/tools/real_slices.py` on each section's
 * own plane and window (see scripts/export-section-frames.mjs). `window` is
 * the plane-coordinate rectangle (mm) the image covers, so the viewer can lay
 * atlas contours over it without any further registration.
 */
export interface RealSlice {
  file: string
  /** [x0, y0, x1, y1] in plane millimetres. */
  window: [number, number, number, number]
  px: [number, number]
  mmPerPx: number
  /** Voxel size of the volume when it is coarser than the picture's own pixels (MRI is interpolated). */
  voxelMm?: number
  source: 'bigbrain' | 'icbm2009b' | 'edlow7t'
}

export const REAL_SLICES = manifest as unknown as Record<string, RealSlice>

/**
 * Maps without a cutting plane of their own borrow the real slice of the
 * nearest plate that has one, and say so: the thalamic nuclei map (T2) the
 * axial cut through the thalamus at the capsule level (B5), the hypothalamic
 * zones map (G4) the tuberal level (G2), where all three zones are present.
 */
export const REAL_STAND_IN: Record<string, string> = {
  'thalamus-nuclei-map': 'bg-capsule-axial',
  'hypothalamus-zones': 'hypothalamus-tuberal',
}

export const realSliceUrl = (s: RealSlice) => `${import.meta.env.BASE_URL}sections/${s.source === 'bigbrain' ? 'real' : 'mri'}/${s.file}`

/** Credit line per image source; BigBrain slices are CC BY-NC-SA 4.0. */
export const REAL_SOURCES = {
  bigbrain: {
    label: 'BigBrain — Amunts et al., Science 2013',
    license: 'CC BY-NC-SA 4.0',
    url: 'https://bigbrainproject.org',
    doi: '10.1126/science.1235381',
  },
  icbm2009b: {
    label: 'ICBM 2009b — Fonov et al. 2011',
    license: '© MNI, McGill',
    url: 'https://nist.mni.mcgill.ca/icbm-152-nonlinear-atlases-2009/',
    doi: '10.1016/j.neuroimage.2010.07.033',
  },
  edlow7t: {
    label: '7 T ex vivo — Edlow et al. 2019',
    license: 'CC0',
    url: 'https://openneuro.org/datasets/ds002179',
    doi: '10.1038/s41597-019-0254-8',
  },
} as const
