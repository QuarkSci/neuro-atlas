import { isPhone } from '@/ui/phone'
import type { CutTone } from '@/data/mriVolume'
import type { StrokeKind } from '@/data/strokeMri'
import { TOPICS } from '@/data/topics'
import { PATHWAY_BY_ID } from '@/data/pathways'
import { create } from 'zustand'
import type { LayerId, SystemId } from '@/data/types'
import type { ColorBasis, ColorMode } from '@/data/colours'
import { ALL_SYSTEM_IDS, LAYER_BY_ID } from '@/data'
import { isExtraLang, loadLocale } from '@/i18n/locale'
import { linkLang } from '@/i18n/invite'

/** The languages every string in the code is written in. */
export type Lang = 'en' | 'uz'
/** Languages kept in their own files and fetched when chosen (src/i18n/locale.ts). */
export type ExtraLang = 'ru' | 'kaa'
export type UiLang = Lang | ExtraLang

/** The text pages exist in English and Uzbek; Karakalpak readers get the Uzbek ones. */
export const pagesRoot = (l: UiLang) => (l === 'uz' || l === 'kaa' ? '/uz' : '')
/** For the parts that exist only in English and Uzbek (the surgery simulator): anything else reads English. */
export const baseLang = (l: UiLang): Lang => (l === 'uz' ? 'uz' : 'en')
export type Theme = 'dark' | 'light'
/** `lateral` is the subject's left side, the textbook one. */
export type View = 'three-quarter' | 'lateral' | 'front' | 'top' | 'right' | 'back' | 'bottom'
export type Panel = 'search' | null
/** Which control the bottom dock shows: explode slider, peel slider or the cross-section atlas. */
/**
 * `learn` is the single study tab: topic cards → a topic's 3D lessons and
 * cross-section plates (data/topics). Lessons and plates used to be two
 * tabs; they are one now so a topic is found in one place.
 */
export type Mode = 'explode' | 'peel' | 'corridor' | 'stroke' | 'learn'
export type Focus = { kind: 'concept'; id: string } | { kind: 'part'; id: string }

/** DWI, ADC and FLAIR only exist with a stroke open; see `faceIn`. */
export type CutFace = 'tissue' | StrokeKind
/** What the cut shows in this mode: a sequence made for a stroke falls back to the scan it is worked out from. */
export const faceIn = (mode: Mode, face: CutFace): CutFace => (mode === 'stroke' || face === 'tissue' || face === 't1' ? face : 't2')
/** One of the three orthogonal cross-section planes. */
export type ClipAxis = 'sagittal' | 'coronal' | 'axial'
export interface ClipState {
  enabled: boolean
  /** MNI mm along the plane's axis (x for sagittal, y for coronal, z for axial). */
  mm: number
  /** Which half is removed; the scene decides the concrete side per axis. */
  flip: boolean
}

/**
 * Global UI + scene state. The scene modes `explode`, `isolate` and `cutaway`
 * are mutually exclusive; every action that turns one on clears the others
 * by hand (there is no central reducer), so keep that in mind when adding a
 * mode.
 */
export interface AtlasState {
  lang: UiLang
  /** Dark studio or light room. A preference: survives reset. */
  theme: Theme
  /** Fresh-tissue colours and lighting, or the didactic atlas palette. A preference: survives reset. */
  colorMode: ColorMode
  /** What the atlas colours stand for. A preference too. */
  colorBasis: ColorBasis
  /** Atlas palette that also reads with red-green colour blindness. */
  safeColors: boolean
  /** Contact shadows in the creases (screen-space AO) — a preference, off by default on phones. */
  ao: boolean
  /** Systems currently shown. */
  visible: SystemId[]
  /** Atlas layers currently shown (independent of systems). */
  layers: LayerId[]
  /** Selected part ids (a concept may select several). */
  selected: string[]
  /** What the inspector describes: a concept, a single part, or a group. */
  focus: Focus | null
  isolate: boolean
  explode: number
  mode: Mode
  /** Depth of the peel: 0 shows every shell, 1 only the innermost. Exclusive with explode/isolate. */
  peel: number
  /** While peeling: keep the outline of the brain as faint glass around what is left. */
  outline: boolean
  /** Shells (DEPTH_LEVELS index) whose hologram is switched off one by one. */
  ghostsOff: number[]
  view: View
  autoRotate: boolean
  /** Master switch for the cross-section planes below (the "Kesim" panel). */
  cutaway: boolean
  /** Sagittal (x), coronal (y) and axial (z) clip planes, each independently toggled. */
  clip: Record<ClipAxis, ClipState>
  /** What the cut face of those planes shows: the model's own tissue, or the MRI scan on the same plane. */
  cutFace: CutFace
  /** MRI face: the whole head instead of the brain alone. */
  cutHead: boolean
  /** MRI face: how much of it covers the tissue, 0–100. */
  cutMix: number
  cutTone: CutTone
  /** Cross-section schematic open in the viewer (see data/sections), or null. */
  sectionId: string | null
  /** Section whose oblique plane currently cuts the 3D model, or null. */
  sectionCut: string | null
  /** Long tract traced on the plates (data/pathways id), or null. */
  pathway: string | null
  /** Systems shown before entering the sections mode, restored on leaving it. */
  sectionsPrevVisible: SystemId[] | null
  /** Topic open in the learn tab (data/topics), or null for the topic cards. */
  topic: string | null
  /** Guided 3D lesson in progress (see data/lessons), or null for the lesson list. */
  lesson: { id: string; step: number } | null
  /** Structure the student last tapped during a lesson (quiz answers, "what was that?"). */
  lessonPick: { id: string; tick: number } | null
  /** Bumped to force a camera re-fit. */
  resetTick: number
  panel: Panel
  /** The left sidebar (systems and layers, or the topic list). A preference: survives reset. */
  sidebar: boolean
  inspectorOpen: boolean
  aboutOpen: boolean
  hovered: string | null
  progress: number
  error: string

  setLang: (l: UiLang) => void
  setTheme: (t: Theme) => void
  setColorMode: (m: ColorMode) => void
  setColorBasis: (b: ColorBasis) => void
  setSafeColors: (on: boolean) => void
  setAo: (on: boolean) => void
  toggleSystem: (id: SystemId) => void
  showOnly: (ids: SystemId[]) => void
  toggleLayer: (id: LayerId) => void
  setLayers: (ids: LayerId[]) => void
  selectParts: (ids: string[], focus: Focus | null) => void
  clearSelection: () => void
  setIsolate: (v: boolean) => void
  setExplode: (v: number) => void
  setMode: (m: Mode) => void
  setOutline: (on: boolean) => void
  toggleGhost: (shell: number) => void
  setPeel: (v: number) => void
  setView: (v: View) => void
  setAutoRotate: (v: boolean) => void
  setCutaway: (v: boolean) => void
  setClipAxis: (axis: ClipAxis, patch: Partial<ClipState>) => void
  setCutFace: (f: CutFace) => void
  setCutHead: (on: boolean) => void
  setCutMix: (percent: number) => void
  setCutTone: (tone: CutTone) => void
  /** Jumps to a classic teaching cross-section: axial clip only, at this MNI z. */
  jumpToLevel: (mm: number) => void
  /** Opens (or closes, with null) the cross-section viewer. */
  openSection: (id: string | null) => void
  /** Traces a long tract on the plates (null: off). */
  setPathway: (id: string | null) => void
  /** Topic whose quiz is open (null: closed). */
  quizTopic: string | null
  openQuiz: (topic: string | null) => void
  /** Opens a topic in the learn tab (null: back to the topic cards). */
  setTopic: (id: string | null) => void
  /** Starts a lesson at its first step, or (null) returns to the lesson list. */
  setLesson: (id: string | null) => void
  setLessonStep: (step: number) => void
  setLessonPick: (id: string | null) => void
  /** Cuts the 3D model along a section's plane (null removes the cut). */
  cutSection: (id: string | null, layers?: LayerId[]) => void
  setPanel: (p: Panel) => void
  setSidebar: (v: boolean) => void
  setInspectorOpen: (v: boolean) => void
  setAboutOpen: (v: boolean) => void
  setHovered: (id: string | null) => void
  setProgress: (n: number) => void
  setError: (s: string) => void
  reset: () => void
}

let langAsked: UiLang | undefined

const initialLang = (): UiLang => {
  if (linkLang) return linkLang
  try {
    const saved = localStorage.getItem('na:lang')
    if (saved === 'uz' || saved === 'en' || isExtraLang(saved)) return saved
  } catch {}
  return navigator.language?.toLowerCase().startsWith('uz') ? 'uz' : 'en'
}

/** Put the theme on <html> so tokens (and Tailwind's `dark:` variants) follow it. */
const applyTheme = (theme: Theme) => {
  if (typeof document === 'undefined') return
  document.documentElement.classList.toggle('dark', theme === 'dark')
  document.documentElement.dataset.theme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0b0e14' : '#e9edf3')
}

/** Light unless the reader chose dark; index.html reads the same key before the first paint. */
const initialTheme = (): Theme => {
  let theme: Theme = 'light'
  try {
    if (localStorage.getItem('na:theme') === 'dark') theme = 'dark'
  } catch {}
  applyTheme(theme)
  return theme
}

const initialAo = (): boolean => {
  try {
    const v = localStorage.getItem('na:ao')
    if (v) return v === '1'
  } catch {}
  return typeof window === 'undefined' || !window.matchMedia('(max-width: 767px)').matches
}

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

const initialBasis = (): ColorBasis => {
  const b = read('na:color-basis')
  return b === 'system' || b === 'lobe' || b === 'supply' ? b : 'structure'
}

const initialColorMode = (): ColorMode => {
  try {
    if (localStorage.getItem('na:colors') === 'atlas') return 'atlas'
  } catch {}
  return 'real'
}

const initialSidebar = (): boolean => {
  try {
    const saved = localStorage.getItem('na:sidebar')
    if (saved) return saved === '1' && !isPhone()
  } catch {}
  return typeof window !== 'undefined' && window.innerWidth >= 1100
}

/** The skull and dura wrap everything else, so they start hidden. */
const DEFAULT_VISIBLE = ALL_SYSTEM_IDS.filter((id) => id !== 'skull' && id !== 'meninges')

const sceneDefaults = {
  visible: DEFAULT_VISIBLE,
  // Gross anatomy only; parcellations tile the same cortex and are opted into.
  layers: ['gross'] as LayerId[],
  selected: [] as string[],
  focus: null as Focus | null,
  isolate: false,
  explode: 0,
  mode: 'explode' as Mode,
  peel: 0,
  outline: false,
  ghostsOff: [] as number[],
  view: 'three-quarter' as View,
  autoRotate: false,
  cutaway: false,
  clip: {
    sagittal: { enabled: true, mm: 0, flip: false },
    coronal: { enabled: false, mm: 0, flip: false },
    axial: { enabled: false, mm: 0, flip: false },
  } as Record<ClipAxis, ClipState>,
  cutFace: 'tissue' as CutFace,
  cutHead: false,
  cutMix: 100,
  cutTone: 'standard' as CutTone,
  panel: null as Panel,
  inspectorOpen: false,
  hovered: null as string | null,
  sectionId: null as string | null,
  sectionCut: null as string | null,
  pathway: null as string | null,
  sectionsPrevVisible: null as SystemId[] | null,
  topic: null as string | null,
  lesson: null as { id: string; step: number } | null,
  lessonPick: null as { id: string; tick: number } | null,
}

/** State for walking into the learn tab from another mode (no-op when already there). */
function enterLearn(s: { mode: Mode; visible: SystemId[]; resetTick: number }) {
  if (s.mode === 'learn') return {}
  return {
    mode: 'learn' as Mode,
    explode: 0,
    peel: 0,
    isolate: false,
    sectionsPrevVisible: s.visible,
    visible: SECTION_SYSTEMS.filter((id) => ALL_SYSTEM_IDS.includes(id)),
    cutaway: false,
    view: 'lateral' as View,
    resetTick: s.resetTick + 1,
    selected: [],
    focus: null,
    inspectorOpen: false,
    autoRotate: false,
  }
}

/** Systems that make sense around brainstem / diencephalon cross-sections. */
const SECTION_SYSTEMS: SystemId[] = ['basal-ganglia', 'brainstem', 'diencephalon', 'cerebellum']

export const useAtlas = create<AtlasState>((set) => ({
  lang: initialLang(),
  theme: initialTheme(),
  colorMode: initialColorMode(),
  colorBasis: initialBasis(),
  safeColors: read('na:safe-colors') === '1',
  ao: initialAo(),
  sidebar: initialSidebar(),
  ...sceneDefaults,
  resetTick: 0,
  aboutOpen: false,
  progress: 0,
  error: '',

  setLang: (lang) => {
    langAsked = lang
    const apply = () => {
      if (langAsked !== lang) return // another language was picked while this one was on its way
      try {
        localStorage.setItem('na:lang', lang)
      } catch {}
      set({ lang })
    }
    // A failed download keeps the language that is on screen.
    if (isExtraLang(lang)) loadLocale(lang).then(apply, () => {})
    else apply()
  },
  setTheme: (theme) => {
    try {
      localStorage.setItem('na:theme', theme)
    } catch {}
    applyTheme(theme)
    set({ theme })
  },
  setAo: (ao) => {
    try {
      localStorage.setItem('na:ao', ao ? '1' : '0')
    } catch {}
    set({ ao })
  },
  setColorMode: (colorMode) => {
    try {
      localStorage.setItem('na:colors', colorMode)
    } catch {}
    set({ colorMode })
  },
  setColorBasis: (colorBasis) => {
    try {
      localStorage.setItem('na:color-basis', colorBasis)
    } catch {}
    set({ colorBasis })
  },
  setSafeColors: (safeColors) => {
    try {
      localStorage.setItem('na:safe-colors', safeColors ? '1' : '0')
    } catch {}
    set({ safeColors })
  },
  toggleSystem: (id) =>
    set((s) => ({
      visible: s.visible.includes(id) ? s.visible.filter((x) => x !== id) : [...s.visible, id],
      selected: [],
      focus: null,
      isolate: false,
      inspectorOpen: false,
    })),
  showOnly: (ids) => set({ visible: ids, selected: [], focus: null, isolate: false, inspectorOpen: false }),
  toggleLayer: (id) =>
    set((s) => ({
      // Cortical parcellations tile the same surface, so switching one on
      // replaces whichever other parcellation was showing.
      layers: s.layers.includes(id) ? s.layers.filter((x) => x !== id) : [...s.layers.filter((x) => !(LAYER_BY_ID.get(id)?.parcellation && LAYER_BY_ID.get(x)?.parcellation)), id],
      selected: [],
      focus: null,
      isolate: false,
      inspectorOpen: false,
    })),
  setLayers: (layers) => set({ layers, selected: [], focus: null, isolate: false, inspectorOpen: false }),
  selectParts: (ids, focus) =>
    set((s) => ({ selected: ids, focus, isolate: false, inspectorOpen: ids.length > 0, panel: null, autoRotate: false, sidebar: ids.length > 0 && isPhone() ? false : s.sidebar })),
  clearSelection: () => set({ selected: [], focus: null, isolate: false, inspectorOpen: false }),
  setIsolate: (isolate) => set({ isolate, explode: 0, peel: 0 }),
  setExplode: (explode) => set((s) => ({ explode, peel: 0, autoRotate: false, view: explode > 0.8 ? 'front' : s.view })),
  setMode: (mode) =>
    set((s) => {
      if (mode === s.mode) return {}
      const base = { mode, explode: 0, peel: 0, isolate: false, lesson: null, lessonPick: null, topic: null }
      // Entering the learn tab: show the deep structures the level markers
      // sit on, from the side where the brainstem levels read best.
      if (mode === 'learn') return { ...base, ...enterLearn(s) }
      // Leaving it: drop the cut and hand back whatever was shown before.
      if (s.mode === 'learn')
        Object.assign(base, { sectionCut: null, sectionId: null, visible: s.sectionsPrevVisible ?? s.visible, sectionsPrevVisible: null, resetTick: s.resetTick + 1 })
      // The corridor makes its own cut and needs the model whole around it.
      if (mode === 'corridor' || mode === 'stroke') return { ...base, cutaway: false, autoRotate: false, selected: [], focus: null, inspectorOpen: false, panel: null }
      return base
    }),
  openSection: (sectionId) => set((s) => ({ sectionId, panel: null, sidebar: sectionId && isPhone() ? false : s.sidebar })),
  setPathway: (pathway) => set({ pathway }),
  quizTopic: null,
  openQuiz: (quizTopic) => set((s) => ({ quizTopic, ...(quizTopic ? { sectionId: null, panel: null } : {}), sidebar: quizTopic && isPhone() ? false : s.sidebar })),
  setTopic: (topic) =>
    set((s) => ({
      ...enterLearn(s),
      topic,
      lesson: null,
      lessonPick: null,
      sectionCut: null,
      selected: [],
      focus: null,
      inspectorOpen: false,
      view: 'lateral' as View,
      resetTick: s.resetTick + 1,
    })),
  setLesson: (id) =>
    set((s) => ({
      ...enterLearn(s),
      // A lesson opened from outside its topic (a plate's link) lands in it.
      topic: id && !s.topic ? (TOPICS.find((t) => t.lessons.includes(id))?.id ?? null) : s.topic,
      lesson: id ? { id, step: 0 } : null,
      // A long-tract lesson traces its tract on every plate it opens.
      pathway: id && PATHWAY_BY_ID.has(id) ? id : s.pathway,
      sidebar: id && isPhone() ? false : s.sidebar,
      lessonPick: null,
      sectionCut: null,
      sectionId: null,
      selected: [],
      focus: null,
      inspectorOpen: false,
      panel: null,
      cutaway: false,
      autoRotate: false,
      explode: 0,
      peel: 0,
      isolate: false,
      // Back to the topic: its level markers, from the side.
      ...(id ? {} : { view: 'lateral' as View, resetTick: s.resetTick + 1 }),
    })),
  setLessonStep: (step) => set((s) => (s.lesson ? { lesson: { ...s.lesson, step }, lessonPick: null, selected: [], focus: null, inspectorOpen: false } : {})),
  setLessonPick: (id) => set((s) => ({ lessonPick: id ? { id, tick: (s.lessonPick?.tick ?? 0) + 1 } : null })),
  cutSection: (sectionCut, layers) =>
    set((s) => ({
      sectionCut,
      sectionId: null,
      lesson: null,
      lessonPick: null,
      cutaway: false,
      isolate: false,
      explode: 0,
      peel: 0,
      autoRotate: false,
      selected: [],
      focus: null,
      inspectorOpen: false,
      layers: layers ? [...new Set([...s.layers.filter((x) => !(LAYER_BY_ID.get(x)?.parcellation && layers.some((y) => LAYER_BY_ID.get(y)?.parcellation))), ...layers])] : s.layers,
      // A null cut returns to the overview of all level markers.
      ...(sectionCut ? {} : { view: 'lateral' as View, resetTick: s.resetTick + 1 }),
    })),
  setOutline: (outline) => set({ outline }),
  toggleGhost: (shell) => set((s) => ({ ghostsOff: s.ghostsOff.includes(shell) ? s.ghostsOff.filter((x) => x !== shell) : [...s.ghostsOff, shell] })),
  setPeel: (peel) => set({ peel: Math.max(0, Math.min(1, peel)), explode: 0, isolate: false }),
  setView: (view) => set((s) => ({ view, resetTick: s.resetTick + 1, autoRotate: false })),
  setAutoRotate: (autoRotate) => set({ autoRotate }),
  // Turning the panel on must leave at least one plane active, or nothing
  // would visibly change; turning it off leaves the per-axis toggles alone
  // (BrainScene treats !cutaway as "ignore clip entirely" either way) so
  // reopening the panel remembers what was on.
  setCutaway: (cutaway) =>
    set((s) => ({
      cutaway,
      sectionCut: cutaway ? null : s.sectionCut,
      autoRotate: false,
      clip: cutaway && !s.clip.sagittal.enabled && !s.clip.coronal.enabled && !s.clip.axial.enabled ? { ...s.clip, sagittal: { ...s.clip.sagittal, enabled: true } } : s.clip,
    })),
  setClipAxis: (axis, patch) => set((s) => ({ clip: { ...s.clip, [axis]: { ...s.clip[axis], ...patch } } })),
  setCutFace: (cutFace) => set((s) => ({ cutFace, cutMix: s.cutFace === 'tissue' ? 100 : s.cutMix })),
  setCutHead: (cutHead) => set({ cutHead }),
  setCutMix: (cutMix) => set({ cutMix }),
  setCutTone: (cutTone) => set({ cutTone }),
  jumpToLevel: (mm) =>
    set((s) => ({
      cutaway: true,
      clip: {
        sagittal: { ...s.clip.sagittal, enabled: false },
        coronal: { ...s.clip.coronal, enabled: false },
        axial: { enabled: true, mm, flip: false },
      },
      isolate: false,
      explode: 0,
      peel: 0,
      // Lateral, not top: a horizontal (axial) cut is only visible in
      // profile — viewed from directly above it looks unchanged.
      view: 'lateral',
      resetTick: s.resetTick + 1,
      autoRotate: false,
    })),
  setPanel: (panel) => set((s) => ({ panel: s.panel === panel ? null : panel, inspectorOpen: panel ? false : s.inspectorOpen, sidebar: panel && isPhone() ? false : s.sidebar })),
  setSidebar: (sidebar) => {
    try {
      localStorage.setItem('na:sidebar', sidebar ? '1' : '0')
    } catch {}
    set((s) => ({ sidebar, panel: sidebar && isPhone() ? null : s.panel, inspectorOpen: sidebar && isPhone() ? false : s.inspectorOpen }))
  },
  setInspectorOpen: (inspectorOpen) => set({ inspectorOpen }),
  setAboutOpen: (aboutOpen) => set({ aboutOpen, panel: null, inspectorOpen: false }),
  setHovered: (hovered) => set({ hovered }),
  setProgress: (progress) => set({ progress }),
  setError: (error) => set({ error }),
  reset: () =>
    set((s) => ({
      ...sceneDefaults,
      topic: s.topic,
      lesson: s.lesson,
      mode: s.mode === 'learn' ? 'learn' : 'explode',
      visible: s.mode === 'learn' ? s.visible : sceneDefaults.visible,
      sectionsPrevVisible: s.sectionsPrevVisible,
      view: s.mode === 'learn' ? 'lateral' : sceneDefaults.view,
      resetTick: s.resetTick + 1,
    })),
}))

if (import.meta.env.DEV) (window as unknown as { __atlas: typeof useAtlas }).__atlas = useAtlas
