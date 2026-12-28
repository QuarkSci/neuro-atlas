/** What lies against each structure and how deep it is, measured on the meshes (pipeline/neighbours.py). Fetched when first needed. */
export interface Surroundings {
  /** Shortest distance below the closed brain surface, mm. */
  d: number
  /** Neighbours in the same atlas: % of the structure's surface within 1 mm of them, or, when negative, the gap in mm. */
  n: [id: string, share: number][]
}

let table: Promise<Record<string, Surroundings>> | null = null

export function loadSurroundings() {
  table ??= import('./neighbours.json').then(
    (m) => m.default as unknown as Record<string, Surroundings>,
    (e) => {
      // A dropped connection must not cost the reader the list for the rest of the visit.
      table = null
      throw e
    },
  )
  return table
}
