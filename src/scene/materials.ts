import * as T from 'three'
import { grossColor, type ColorLook, type ColorMode } from '@/data/colours'
import type { LayerId, SystemId } from '@/data/types'

/**
 * Surfaces. `atlas`: matt, like a printed atlas. `real`: tissue as it looks
 * in a fresh specimen, with a moist surface. The colours live in
 * `@/data/colours`.
 */
interface Preset {
  roughness: number
  /** Soft-tissue fuzz at grazing angles (0 = off). Cheap stand-in for subsurface scatter. */
  sheen?: number
  sheenColor?: string
  /** Strength of the studio reflections; higher reads as wetter. */
  env?: number
}

/**
 * Tissue looks per system. clearcoat stays at 0 everywhere: three.js's
 * clearcoat pass on MeshPhysicalMaterial does not respect clippingPlanes,
 * which silently breaks the cutaway view. The moist look therefore comes
 * from low roughness + environment reflections instead.
 */
const ATLAS: Record<SystemId, Preset> = {
  telencephalon: { roughness: 0.62 },
  sulci: { roughness: 0.6 },
  'basal-ganglia': { roughness: 0.6 },
  diencephalon: { roughness: 0.6 },
  brainstem: { roughness: 0.6 },
  cerebellum: { roughness: 0.62 },
  ventricles: { roughness: 0.35 },
  'white-matter': { roughness: 0.7 },
  'cranial-nerves': { roughness: 0.55 },
  arteries: { roughness: 0.45 },
  veins: { roughness: 0.45 },
  meninges: { roughness: 0.7 },
  skull: { roughness: 0.8 },
}

const TISSUE_SHEEN = '#ffd6c8'

const REAL: Record<SystemId, Preset> = {
  telencephalon: { roughness: 0.27, sheen: 0.2, sheenColor: TISSUE_SHEEN, env: 0.7 },
  sulci: { roughness: 0.55, env: 0.25 },
  'basal-ganglia': { roughness: 0.36, sheen: 0.22, sheenColor: TISSUE_SHEEN, env: 0.55 },
  diencephalon: { roughness: 0.36, sheen: 0.22, sheenColor: TISSUE_SHEEN, env: 0.55 },
  brainstem: { roughness: 0.32, sheen: 0.15, sheenColor: '#ffe2c8', env: 0.55 },
  cerebellum: { roughness: 0.29, sheen: 0.2, sheenColor: TISSUE_SHEEN, env: 0.7 },
  ventricles: { roughness: 0.16, env: 0.9 },
  'white-matter': { roughness: 0.36, sheen: 0.12, sheenColor: '#fff0dc', env: 0.5 },
  'cranial-nerves': { roughness: 0.34, sheen: 0.1, sheenColor: '#fff3d0', env: 0.55 },
  arteries: { roughness: 0.3, env: 0.9 },
  veins: { roughness: 0.32, env: 0.9 },
  meninges: { roughness: 0.44, sheen: 0.2, sheenColor: '#ffffff', env: 0.55 },
  skull: { roughness: 0.66, env: 0.4 },
}

/** Gross structures that differ from the rest of their system: a duller surface, or venous blood seen through dura. */
const REAL_BY_ID: [RegExp, Partial<Preset>, string?][] = [
  [/choroid-plexus/, { roughness: 0.5 }],
  [/sinus/, { roughness: 0.4 }, '#4b4f84'],
]

/** Each parcellation gets its own tint so overlapping layers stay tellable apart. */
export const LAYER_COLORS: Record<LayerId, string> = {
  gross: '#d9b4a4',
  julich: '#5aa8ff',
  brodmann: '#ff8a5a',
  desikan: '#7ad48f',
  destrieux: '#c78bff',
  glasser: '#ffd35a',
  jhu: '#f4f0e6',
  bstem: '#e2a35a',
  suit: '#6fd6b8',
}
const LAYER_TINT: Partial<Record<LayerId, T.Color>> = Object.fromEntries(
  Object.entries(LAYER_COLORS)
    .filter(([k]) => k !== 'gross')
    .map(([k, v]) => [k, new T.Color(v)]),
)

export const HIGHLIGHT = new T.Color('#0088ff')
export const HOVER = new T.Color('#9fd0ff')

interface Look {
  color: T.Color
  roughness: number
  sheen: number
  sheenColor: T.Color
  env: number
}

export interface PartMaterial extends T.MeshPhysicalMaterial {
  userData: {
    base: T.Color
    looks: Record<ColorMode, Look>
    /** Repaints the atlas look for another grouping or palette. */
    recolor: (colors: Omit<ColorLook, 'mode'>) => void
  }
}

function look(p: Preset, color: T.Color): Look {
  return { color, roughness: p.roughness, sheen: p.sheen ?? 0, sheenColor: new T.Color(p.sheenColor ?? '#000000'), env: p.env ?? 0.7 }
}

/** Colour of a part in a look. `seed` shades structures that share a group's colour, so their borders still read. */
function partColor(system: SystemId, layer: LayerId, seed: number, id: string, look: ColorLook): T.Color {
  const tintColor = LAYER_TINT[layer]
  if (tintColor) {
    // Parcellation areas must be tellable apart at a glance: spread hues
    // around the layer's own colour (golden-ratio stepping keeps neighbours
    // apart) with a little lightness variation, like a printed atlas. A
    // parcellation is a map painted on the tissue: it keeps its map colours
    // in both modes and only takes the moist surface.
    const hsl = { h: 0, s: 0, l: 0 }
    tintColor.getHSL(hsl)
    const step = (seed * 0.6180339887) % 1
    return new T.Color().setHSL((hsl.h + (step - 0.5) * 0.38 + 1) % 1, 0.62, 0.46 + (((seed * 7) % 5) - 2) * 0.04)
  }
  const { hex, own } = grossColor(id, system, look)
  const patch = look.mode === 'real' ? REAL_BY_ID.find(([re]) => re.test(id))?.[2] : undefined
  const c = new T.Color(patch ?? hex)
  if (own) return c
  return look.mode === 'real' ? c.offsetHSL(((seed % 17) - 8) / 900, 0, ((seed % 7) - 3) / 160) : c.offsetHSL(0, 0, ((seed % 7) - 3) / 60)
}

/** One physically-based material per part so selection and hover can tint individually. */
export function createPartMaterial(system: SystemId, layer: LayerId, seed: number, id: string, colors: Omit<ColorLook, 'mode'>): PartMaterial {
  const atlasPreset = ATLAS[system]
  const realPreset = { ...REAL[system], ...(LAYER_TINT[layer] ? null : REAL_BY_ID.find(([re]) => re.test(id))?.[1]) }
  const color = (mode: ColorMode) => partColor(system, layer, seed, id, { ...colors, mode })
  const atlas = color('atlas')
  const m = new T.MeshPhysicalMaterial({
    color: atlas,
    metalness: 0,
    roughness: atlasPreset.roughness,
    clearcoat: 0,
    side: T.DoubleSide,
    envMapIntensity: 0.7,
  }) as PartMaterial
  m.userData = {
    base: atlas.clone(),
    looks: { atlas: look(atlasPreset, atlas.clone()), real: look(realPreset, color('real')) },
    recolor: (c) => void m.userData.looks.atlas.color.copy(partColor(system, layer, seed, id, { ...c, mode: 'atlas' })),
  }
  return m
}

/**
 * Switches a material's surface to a colour mode and returns that mode's
 * base colour. The caller owns `userData.base` (a lesson may have repainted
 * it), so the colour is handed back rather than written.
 */
export function applyColorMode(m: PartMaterial, mode: ColorMode): T.Color {
  const l = m.userData.looks[mode]
  m.roughness = l.roughness
  m.envMapIntensity = l.env
  // Sheen on/off is part of the shader program key: a change needs a recompile.
  if (m.sheen > 0 !== l.sheen > 0) m.needsUpdate = true
  m.sheen = l.sheen
  m.sheenColor.copy(l.sheenColor)
  m.sheenRoughness = 0.55
  return l.color
}

/** Tint a material toward the selection / hover colours without losing its base. */
export function tint(m: PartMaterial, selected: number, hovered: number) {
  const base = m.userData.base
  m.color.copy(base)
  if (selected > 0) m.color.lerp(HIGHLIGHT, selected * 0.72)
  else if (hovered > 0) m.color.lerp(HOVER, hovered * 0.35)
  m.emissive.set(0x000000)
  if (selected > 0) m.emissive.copy(HIGHLIGHT).multiplyScalar(0.12 * selected)
  else if (hovered > 0) m.emissive.copy(HOVER).multiplyScalar(0.06 * hovered)
}
