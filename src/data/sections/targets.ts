import type { L10n } from '../types'

export interface DbsTargetPoint {
  id: 'stn' | 'gpi' | 'vim'
  side: 'left' | 'right'
  name: string
  full: L10n
  disease: L10n
  /** Patients whose electrodes the published mean comes from, and that report. */
  patients: number
  report: string
  /** MNI mm. */
  point: [number, number, number]
  /** Standard deviation of the conversion to MNI, mm on each axis. */
  sd: [number, number, number]
}

/**
 * Mean stimulation sites in the space of the MRI template itself (ICBM 2009b):
 * Horn et al. 2017, table 1, doi 10.1016/j.neuroimage.2017.02.004.
 * Not the points of the Corridor section: those are planned in the 3D model's
 * own AC–PC frame, which is right for that model and millimetres off on an MRI.
 */
const PUBLISHED: Omit<DbsTargetPoint, 'side'>[] = [
  {
    id: 'stn',
    name: 'STN',
    full: { en: 'subthalamic nucleus', uz: 'subtalamik yadro' },
    disease: { en: "Parkinson's disease", uz: 'Parkinson kasalligi' },
    patients: 171,
    report: 'Caire 2013',
    point: [12.58, -13.41, -5.87],
    sd: [0.6, 0.71, 0.71],
  },
  {
    id: 'gpi',
    name: 'GPi',
    full: { en: 'internal globus pallidus', uz: 'ichki rangpar shar' },
    disease: { en: 'dystonia', uz: 'distoniya' },
    patients: 23,
    report: 'Starr 2006',
    point: [22.37, -5.57, -4.97],
    sd: [1.15, 0.91, 0.84],
  },
  {
    id: 'vim',
    name: 'Vim',
    full: { en: 'Vim nucleus of the thalamus', uz: 'talamusning Vim yadrosi' },
    disease: { en: 'essential tremor', uz: 'essensial tremor' },
    patients: 37,
    report: 'Papavassiliou 2004',
    point: [13.05, -18.38, -2.01],
    sd: [0.96, 0.8, 0.64],
  },
]

export const DBS_TARGETS: DbsTargetPoint[] = PUBLISHED.flatMap((t) =>
  (['left', 'right'] as const).map((side) => ({ ...t, side, point: [side === 'left' ? -t.point[0] : t.point[0], t.point[1], t.point[2]] as [number, number, number] })),
)

/** A target farther than this from the cut (mm) is not on the plate; the read-out states the distance. */
export const TARGET_SLAB = 3
