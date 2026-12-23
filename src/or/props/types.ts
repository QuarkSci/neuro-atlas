import type * as T from 'three'

export interface PropSource {
  title: string
  url: string
}

export interface PropSpec {
  id: string
  name: { en: string; uz: string }
  /** Real-world dimensions in millimetres (1 scene unit = 1 mm). */
  dimensionsMm: Record<string, number>
  /** Verified literature (Crossref DOI) or manufacturer technical references. */
  sources: PropSource[]
}

export interface PropHandle {
  readonly group: T.Group
  readonly spec: PropSpec
  /** Total triangle count across all meshes inside `group`. */
  readonly triangleCount: number
  /** Disposes every geometry, material, and texture created by this prop. */
  dispose: () => void
}
