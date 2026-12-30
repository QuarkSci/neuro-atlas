import { spentTap, tapNothing, tapOutside, touchModel } from '@/ui/phone'
import { useEffect, useRef } from 'react'
import { LEAF_PARTS, PART_BY_ID } from '@/data'
import type { LayerId } from '@/data/types'
import { useAI } from '@/ai/useAI'
import { useMri } from '@/store/useMri'
import { faceIn, useAtlas, type AtlasState, type UiLang } from '@/store/useAtlas'
import { useT } from '@/i18n'
import { registerSnapshot } from './capture'
import { setActiveScene } from './sceneRef'
import { BrainScene, type SceneSnapshot } from './BrainScene'
import { loadGeometries } from './loader'
import { comesFirst } from './packs'
import { linkCorridor } from './corridorLink'
import { linkStroke } from './strokeLink'
import { inLang } from '@/i18n/locale'
import { SECTIONS } from '@/data/sections'
import { LESSON_BY_ID, lessonStage, type LessonStage } from '@/data/lessons'
import { TOPIC_BY_ID } from '@/data/topics'

/** The resolved stage of the open lesson step, cached so the scene sees a stable object per step. */
let stageCache: { key: string; stage: LessonStage } | null = null
function stageOf(s: AtlasState): LessonStage | null {
  if (s.mode !== 'learn' || !s.lesson) return null
  const lesson = LESSON_BY_ID.get(s.lesson.id)
  const step = lesson?.steps[s.lesson.step]
  if (!lesson || !step) return null
  const key = `${lesson.id}:${s.lesson.step}:${s.lang}`
  if (stageCache?.key !== key) stageCache = { key, stage: lessonStage(lesson, s.lesson.step, s.lang, !!step.quiz) }
  return stageCache.stage
}

const snapshot = (s: AtlasState): SceneSnapshot => ({
  visible: s.visible,
  layers: s.layers,
  selected: s.selected,
  isolate: s.isolate,
  explode: s.explode,
  peel: s.peel,
  outline: s.outline,
  ghostsOff: s.ghostsOff,
  view: s.view,
  autoRotate: s.autoRotate,
  cutaway: s.cutaway,
  clip: s.clip,
  cutFace: faceIn(s.mode, s.cutFace),
  cutHead: s.cutHead,
  cutMix: s.cutMix,
  cutTone: s.cutTone,
  mode: s.mode,
  sectionCut: s.sectionCut,
  sectionId: s.sectionId,
  resetTick: s.resetTick,
  inspectorOpen: s.inspectorOpen,
  hovered: s.hovered,
  lesson: stageOf(s),
  lessonPick: s.mode === 'learn' ? (s.lessonPick?.id ?? null) : null,
  topicSections: s.mode === 'learn' && s.topic ? (TOPIC_BY_ID.get(s.topic)?.sections ?? null) : null,
  colorMode: s.colorMode,
  colorBasis: s.colorBasis,
  safeColors: s.safeColors,
  ao: s.ao,
  theme: s.theme,
})

const sectionNamesFor = (lang: UiLang) => Object.fromEntries(SECTIONS.map((s) => [s.id, inLang(s.title, lang)]))

const labelsFor = (lang: UiLang, ids?: Set<string>) => Object.fromEntries(LEAF_PARTS.filter((p) => !ids || ids.has(p.id)).map((p) => [p.id, inLang(p.name, lang)]))

/** Models added to the running scene at a time. */
const PORTION = 60

/**
 * Mounts the Three.js scene once the gross anatomy is in and streams store
 * changes into it. Every other layer is fetched the first time it is
 * switched on (or a structure in it is selected) — the full atlas is far
 * too large to download up front.
 */
export function SceneView() {
  const host = useRef<HTMLDivElement>(null)
  const t = useT()
  const tRef = useRef(t)
  tRef.current = t

  useEffect(() => {
    const el = host.current
    if (!el) return
    const store = useAtlas
    const { setProgress, setError } = store.getState()
    let scene: BrainScene | null = null
    let cancelled = false
    let unlink = () => {}
    let lang = store.getState().lang
    const loaded = new Set<LayerId>()
    const loading = new Set<LayerId>()

    // A load that was given up (StrictMode mounts twice in dev) must not pull the bar back from 100.
    const progress = (done: number, total: number) => {
      if (!cancelled) setProgress(Math.min(95, Math.round((done / total) * 95)))
    }

    const loadLayer = async (layer: LayerId) => {
      if (loaded.has(layer) || loading.has(layer)) return
      loading.add(layer)
      const parts = LEAF_PARTS.filter((p) => p.layer === layer)
      try {
        const geometries = await loadGeometries(parts, progress)
        if (cancelled || !scene) return
        scene.addGeometries(geometries)
        scene.setLabelsFor(labelsFor(store.getState().lang, new Set(parts.map((p) => p.id))))
        loaded.add(layer)
        useMri.setState((m) => ({ layers: m.layers + 1 }))
      } catch (e) {
        console.error(e)
      } finally {
        loading.delete(layer)
        if (!cancelled) setProgress(100)
      }
    }

    /** Layers the current state needs: every enabled one, plus any a selected structure lives in. */
    const neededLayers = (s: AtlasState) => {
      const need = new Set<LayerId>(s.layers)
      for (const l of stageOf(s)?.layers ?? []) need.add(l)
      for (const id of s.selected) {
        const p = PART_BY_ID.get(id)
        if (p) need.add(p.layer)
      }
      const mri = useMri.getState()
      for (const id of mri.open ? mri.parts : []) {
        const p = PART_BY_ID.get(id)
        if (p) need.add(p.layer)
      }
      return need
    }

    el.addEventListener('pointerdown', touchModel, true)
    const initial = store.getState()
    const firstLayers = [...neededLayers(initial)]
    const wanted = LEAF_PARTS.filter((p) => firstLayers.includes(p.layer))
    // The atlas opens with the brain itself; its vessels, nerves, skull and covers come in behind it.
    const firstParts = wanted.filter(comesFirst)
    const later = wanted.filter((p) => !comesFirst(p))
    /** Until everything is in, nothing may be measured on the model: a vessel still on its way would be missed. */
    const complete = async (brain: BrainScene) => {
      const more = await loadGeometries(later, () => {})
      // In portions, so that the picture does not stop.
      for (let i = 0; i < more.length && !cancelled; i += PORTION) {
        brain.addGeometries(more.slice(i, i + PORTION))
        brain.setLabelsFor(labelsFor(store.getState().lang, new Set(more.slice(i, i + PORTION).map((g) => g.part.id))))
        await new Promise((r) => setTimeout(r, 30))
      }
      if (cancelled) return
      const offs = [linkCorridor(brain), linkStroke(brain)]
      unlink = () => offs.forEach((off) => off())
      useMri.setState((m) => ({ layers: m.layers + 1 }))
    }
    loadGeometries(firstParts, progress)
      .then((geometries) => {
        if (cancelled) return
        scene = new BrainScene(el, geometries, {
          onTap: tapOutside,
          onSelect: (id) => {
            // This touch has just folded the dock's tool on a phone.
            if (spentTap()) return
            const s = store.getState()
            if (!id) {
              // A miss must not throw away a quiz, and first puts away what the last tap named; a card also drops its selection below.
              const busy = s.lesson && (s.lessonPick || LESSON_BY_ID.get(s.lesson.id)?.steps[s.lesson.step]?.quiz)
              if (tapNothing(`${busy ? '.lesson-panel, ' : ''}${s.isolate ? '.none' : '.inspector:not(.corridor-panel)'}`)) return
            }
            // In a lesson a tap answers the quiz / names the structure; it does not open the inspector.
            if (s.mode === 'learn' && s.lesson) {
              s.setLessonPick(id)
              return
            }
            if (!id) {
              if (!s.isolate) s.clearSelection()
              return
            }
            if (PART_BY_ID.has(id)) s.selectParts([id], { kind: 'part', id })
          },
          onHover: (id) => store.getState().setHovered(id),
          onSection: (id) => store.getState().openSection(id),
          onError: (code) => setError(code === 'context-lost' ? tRef.current.contextLost : tRef.current.webgl),
        })
        for (const l of firstLayers) loaded.add(l)
        scene.setLabels(labelsFor(lang))
        scene.setSectionNames(sectionNamesFor(lang))
        scene.setState(snapshot(store.getState()))
        registerSnapshot((max) => scene!.snapshot(max))
        setActiveScene(scene)
        if (import.meta.env.DEV) (window as unknown as { __scene: BrainScene }).__scene = scene
        setProgress(100)
        void complete(scene).catch((e) => console.error(e))
        for (const l of neededLayers(store.getState())) void loadLayer(l)
      })
      .catch((e) => {
        console.error(e)
        setError(tRef.current.webgl)
      })

    // The card beside the AI panel takes 0.28 s to step aside (index.css, CL-2): measure once it stands.
    let room = 0
    const makeRoom = () => {
      clearTimeout(room)
      room = window.setTimeout(() => scene?.makeRoom(), 320)
    }
    const unsubscribeAI = useAI.subscribe((a, was) => a.open !== was.open && makeRoom())
    const unsubscribeMri = useMri.subscribe((m, was) => {
      if (scene && m.open && (m.parts !== was.parts || !was.open)) for (const l of neededLayers(store.getState())) void loadLayer(l)
    })
    const unsubscribe = store.subscribe((s, was) => {
      if (!scene) return
      const ai = useAI.getState().open
      const card = s.inspectorOpen !== was.inspectorOpen
      if (ai && (card || s.sidebar !== was.sidebar)) makeRoom()
      // The card was closed or opened over the same selection.
      else if (card && s.selected === was.selected && s.selected.length && !s.lesson) makeRoom()
      // The cut's panel stands on the left when the right side is taken.
      else if (s.cutaway !== was.cutaway && (ai || s.inspectorOpen || s.lesson || s.mode === 'corridor')) makeRoom()
      scene.setState(snapshot(s))
      if (s.lang !== lang) {
        lang = s.lang
        scene.setLabels(labelsFor(lang))
        scene.setSectionNames(sectionNamesFor(lang))
      }
      for (const l of neededLayers(s)) void loadLayer(l)
    })
    return () => {
      cancelled = true
      el.removeEventListener('pointerdown', touchModel, true)
      unsubscribe()
      unsubscribeMri()
      unsubscribeAI()
      clearTimeout(room)
      registerSnapshot(null)
      setActiveScene(null)
      unlink()
      scene?.dispose()
    }
  }, [])

  return <div className="scene" ref={host} />
}
