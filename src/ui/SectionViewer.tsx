import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  Box,
  ChevronLeft,
  ChevronRight,
  Eye,
  FlipVertical2,
  EyeOff,
  GraduationCap,
  Hash,
  Image as ImageIcon,
  Layers,
  Microscope,
  Info,
  Spline,
  PenTool,
  Ruler,
  Scan,
  ScanLine,
  Shuffle,
  Target,
  Tags,
  X,
} from 'lucide-react'
import { UNIT } from '@/data/l10n'
import { CONCEPT_BY_ID, conceptLeafIds } from '@/data'
import { SECTIONS, SECTION_BY_ID, SECTION_REGIONS, STRUCTURE_BY_ID, type Section, type SectionItem } from '@/data/sections'
import { shapePath } from '@/data/sections/shapes'
import { MRI_KINDS, MRI_SLICES, type MriKind } from '@/data/sections/mri'
import { REAL_SLICES, REAL_STAND_IN } from '@/data/sections/real'
import type { LayerId } from '@/data/types'
import { useL, useT } from '@/i18n'
import { useAtlas } from '@/store/useAtlas'
import { CATEGORY, CATEGORY_ORDER, FIBRE, NISSL_DARK, STAIN, tissueOf, type Stain } from './sectionStyle'
import { AtlasSliceView, regionColor, useAtlasSlice, type FocalOnCut, type SliceMark } from './AtlasSliceView'
import { LAYER_BY_ID, PART_BY_ID } from '@/data'
import { TOPIC_BY_ID, topicsOfSection } from '@/data/topics'
import { badgePositions, itemArea, itemShapes, mix, sectionEntries, type Entry } from './sectionLayout'
import { PATHWAYS, PATHWAY_BY_ID } from '@/data/pathways'
import { routePlates, traceOn, type TraceItem } from './pathTrace'
import { LesionPanel } from './LesionPanel'
import { territoryOn, type TerritoryOnPlate } from './lesionTerritory'
import { cutToPlate, focalPlate, focalSet, focalTerritory, plateToCut, type FocalLesion } from './lesionFocal'
import type { Lesion } from '@/data/lesions'
import { plateLevel } from './pathTrace'
import { UseButtons } from './UseButtons'
import { ZoomPane } from './ZoomPane'
import { dorsalUp, targetsOn } from './slicePlane'
import { MorphDialog, MorphPanel } from './MorphPanel'
import { useScreen } from '@/ai/screen'
import { useEscape } from '@/ui/useEscape'
import { isPhone } from '@/ui/phone'

/** Layers whose meshes make the 3D cut face informative for each region. */
export const CUT_LAYERS: Record<Section['region'], LayerId[]> = {
  medulla: ['gross', 'bstem', 'suit'],
  pons: ['gross', 'bstem', 'suit'],
  midbrain: ['gross', 'bstem', 'julich'],
  diencephalon: ['gross', 'julich'],
  hypothalamus: ['gross'],
  'basal-ganglia': ['gross', 'julich'],
  cerebellum: ['gross', 'suit', 'bstem'],
}

type Numbered = Entry

/**
 * The cross-section atlas: one textbook transverse (or coronal) level at a
 * time, drawn as a numbered schematic with every structure clickable for
 * its function, connections and lesion picture, plus the level's blood
 * supply and classic syndromes. A quiz mode hides the names for self-test.
 */
export function SectionViewer() {
  const t = useT()
  const l = useL()
  const { sectionId, openSection, cutSection, selectParts, lang, topic, lesson, setLesson, pathway, setPathway } = useAtlas()
  const section = sectionId ? SECTION_BY_ID.get(sectionId) : undefined
  const tract = pathway ? PATHWAY_BY_ID.get(pathway) : undefined
  const route = useMemo(() => (tract ? routePlates(tract) : []), [tract])
  const trace = useMemo(() => (tract && section ? traceOn(tract, section) : []), [tract, section])
  // A traced tract steps along its own plates; inside a topic the plates step through that topic only; otherwise through all.
  const tp = topic ? TOPIC_BY_ID.get(topic) : undefined
  const onRoute = !!sectionId && route.some((s) => s.id === sectionId)
  const order = onRoute ? route : tp && sectionId && tp.sections.includes(sectionId) ? tp.sections.map((id) => SECTION_BY_ID.get(id)!).filter(Boolean) : SECTIONS
  // The 3D lesson that teaches this plate's structures (own topic first).
  const lessonFor = sectionId ? (tp?.lessons[0] ?? topicsOfSection(sectionId).find((x) => x.lessons.length)?.lessons[0]) : undefined
  const [selected, setSelected] = useState<string | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const [labels, setLabels] = useState(false)
  const [numbers, setNumbers] = useState(true)
  const [quiz, setQuiz] = useState(false)
  const [revealed, setRevealed] = useState<Set<string>>(new Set())
  const [tab, setTab] = useState<'structures' | 'level' | 'lesion'>('structures')
  // The simulated lesion lives here so the figure can draw its territory.
  const [lesion, setLesion] = useState<Lesion>(() => ({ level: (section && plateLevel(section)) || 'medulla-rostral', side: 'L', zone: 'all' }))
  // A free lesion: a disc dropped on the plate (point mode) instead of a whole territory.
  const [pointMode, setPointMode] = useState(false)
  // Several free lesions (one plate or several levels); a click moves the active one, or adds one when `adding`.
  const [foci, setFoci] = useState<FocalLesion[]>([])
  const [activeFocus, setActiveFocus] = useState(0)
  const [adding, setAdding] = useState(false)
  // Time axis: months since the first lesion; null shows every lesion.
  const [now, setNow] = useState<number | null>(null)
  const fociSet = useMemo(() => focalSet(foci, now), [foci, now])
  const placing = !!section && tab === 'lesion' && pointMode && !!focalPlate(section)
  const territory = useMemo(
    () => (section && tab === 'lesion' ? (pointMode ? focalTerritory(section, foci, fociSet, activeFocus) : territoryOn(section, lesion)) : null),
    [section, lesion, tab, pointMode, foci, fociSet, activeFocus],
  )
  const placeFocus = (plate: string, x: number, y: number) => {
    const cur = foci[activeFocus]
    // A new lesion when asked for one, when there is none yet, or when the active one sits on another plate.
    if (adding || !cur || cur.plate !== plate) {
      // It appears at the time the axis shows (or with the latest lesion).
      setFoci([...foci, { plate, x, y, rMm: cur?.rMm ?? 3, t: now ?? Math.max(0, ...foci.map((f) => f.t ?? 0)) }])
      setActiveFocus(foci.length)
      setAdding(false)
    } else setFoci(foci.map((f, i) => (i === activeFocus ? { ...f, x, y } : f)))
  }
  const [focusCat, setFocusCat] = useState<string | null>(null)
  const [view, setView] = useState<'scheme' | Stain | 'atlas' | 'real' | 'mri'>('scheme')
  const [mriWish, setMriKind] = useState<MriKind>('t2')
  // Scanner orientation, ruler and stimulation targets on the cut views; the stained slice over the MRI.
  const [clinical, setClinical] = useState(false)
  const [measure, setMeasure] = useState(false)
  const [showTargets, setShowTargets] = useState(false)
  const figure = useRef<HTMLDivElement>(null)
  const [contours, setContours] = useState(true)
  const [atlasSel, setAtlasSel] = useState<string | null>(null)
  // The figure filling the whole card (side panel and level strips hidden).
  const [full, setFull] = useState(false)
  const [hintOpen, setHintOpen] = useState(false)
  const hintBtn = useRef<HTMLButtonElement>(null)

  // Mirror what the viewer shows for the AI tutor's context (ai/screen.ts); cleared when it closes.
  useEffect(() => {
    useScreen.getState().setPlate(
      sectionId
        ? {
            plate: sectionId,
            tab,
            view,
            mri: view === 'mri' ? `${mriWish}${clinical ? ', front side up' : ''}` : undefined,
            picked: selected,
            atlasPicked: atlasSel,
            lesionMode: pointMode ? 'point' : 'zone',
            lesion,
            foci,
            activeFocus,
            now,
          }
        : null,
    )
  }, [sectionId, tab, view, mriWish, clinical, selected, atlasSel, pointMode, lesion, foci, activeFocus, now])
  useEffect(() => () => useScreen.getState().setPlate(null), [])
  // Orders from the AI tools (ai/tools.ts) for the plate that is open: lesions, territory, tab.
  const command = useScreen((s) => s.command)
  useEffect(() => {
    if (!command || !sectionId || (command.plate !== '*' && command.plate !== sectionId)) return
    useScreen.getState().setCommand(null)
    if (command.kind === 'tab') setTab(command.tab)
    else if (command.kind === 'territory') {
      setTab('lesion')
      setPointMode(false)
      setLesion(command.lesion)
    } else if (command.kind === 'clear') {
      setFoci([])
      setActiveFocus(0)
      setAdding(false)
    } else {
      const next = command.replace ? command.foci : [...foci, ...command.foci]
      setTab('lesion')
      setPointMode(true)
      setNow(null)
      setAdding(false)
      setFoci(next)
      setActiveFocus(next.length - 1)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command, sectionId])

  // A new section starts clean.
  useEffect(() => {
    setSelected(null)
    setHover(null)
    setRevealed(new Set())
    setFocusCat(null)
    setAtlasSel(null)
    if (section && !section.plane) setView((v) => (v === 'atlas' || (v === 'real' && !REAL_STAND_IN[section.id]) ? 'scheme' : v))
    if (section && !REAL_SLICES[REAL_STAND_IN[section.id] ?? section.id]) setView((v) => (v === 'real' ? 'scheme' : v))
    if (section && !MRI_SLICES[REAL_STAND_IN[section.id] ?? section.id]) setView((v) => (v === 'mri' ? 'scheme' : v))
  }, [sectionId])

  useEffect(() => {
    if (!section) return
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'f' || e.key === 'F') return setFull((v) => !v)
      const i = order.findIndex((s) => s.id === section.id)
      if (e.key === 'ArrowRight' && i < order.length - 1) openSection(order[i + 1].id)
      if (e.key === 'ArrowLeft' && i > 0) openSection(order[i - 1].id)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [section, openSection, order])
  useEscape(!!section, () => (measure ? setMeasure(false) : full ? setFull(false) : openSection(null)))

  const numbered: Numbered[] = useMemo(() => (section ? sectionEntries(section) : []), [section])
  const cats = useMemo(() => {
    const present = new Set(numbered.map(({ item }) => STRUCTURE_BY_ID.get(item.id)?.cat).filter(Boolean))
    return CATEGORY_ORDER.filter((c) => present.has(c))
  }, [numbered])
  // The plate's own numbers, keyed by the atlas parts each structure stands for: the real slice reuses them.
  const marks = useMemo(() => {
    const m = new Map<string, SliceMark>()
    for (const { item, n } of numbered) {
      const info = STRUCTURE_BY_ID.get(item.id)
      if (!info?.part) continue
      for (const id of conceptLeafIds(info.part)) {
        const had = m.get(id)
        if (had) (had.ns.push(n), had.items.push(item.id))
        else m.set(id, { ns: [n], color: CATEGORY[info.cat].color, items: [item.id] })
      }
    }
    return m
  }, [numbered])

  // A map without a plane of its own (T2, G4) shows the real slice of the nearest plate that has one.
  const standIn = section && !section.plane && REAL_STAND_IN[section.id] ? SECTION_BY_ID.get(REAL_STAND_IN[section.id]) : undefined
  const cutSec = standIn ?? section
  const atlas = useAtlasSlice(cutSec ?? SECTIONS[0], cutSec ? CUT_LAYERS[cutSec.region] : [], !!cutSec?.plane && (view === 'atlas' || view === 'real' || view === 'mri'))
  const mri = cutSec ? MRI_SLICES[cutSec.id] : undefined
  // The ex vivo brain ends above the lowest medulla: that plate falls back to T2 and the choice is kept for the next one.
  const mriKind: MriKind = mri && !mri[mriWish] ? 't2' : mriWish
  // The axial capsule plate is drawn front side up while its cut comes dorsal side up: turn the cut to match the drawing.
  const frontUp = !!cutSec && /^Anterior/.test(cutSec.axes[0].en)
  const posteriorUp = !!atlas?.data && dorsalUp(atlas.data)
  const canFlip = posteriorUp && !frontUp
  const scanner = view === 'mri' && clinical && canFlip
  const hasTargets = useMemo(() => !!atlas?.data && targetsOn(atlas.data).length > 0, [atlas?.data])
  // On a phone the page scrolls as one: a structure picked far down the list brings its text, which stands above the list, into view.
  const picked = atlasSel ?? selected
  useEffect(() => {
    const text = picked && isPhone() ? figure.current?.parentElement?.querySelector('.sv-detail') : null
    if (!text) return
    // What scrolls is the part under the bars, or on a phone lying on its side the whole card; both keep one bar at the top.
    const part = text.closest('.sv-body')!
    const page = getComputedStyle(part).overflowY === 'auto' ? part : text.closest('.sv-card')!
    if (text.getBoundingClientRect().top < page.getBoundingClientRect().top + 40) text.scrollIntoView({ block: 'start' })
  }, [picked])

  if (!section || !cutSec) return <MorphDialog open={false} from="section" backdrop="section-viewer" plain onDismiss={() => {}} />
  const real = REAL_SLICES[cutSec.id]
  // The picture under the atlas outlines: the histological slice or the chosen MRI contrast.
  const picture = view === 'real' ? real : view === 'mri' ? mri?.[mriKind] : undefined
  // Both read the atlas cut rather than the drawn schematic.
  const cutView = view === 'atlas' || view === 'real' || view === 'mri'
  // Free lesions on the atlas / real cut: drawn in mm on the cut plane; in point mode a click drops one, mapped back onto the plate.
  const cutFocal: FocalOnCut | undefined =
    tab === 'lesion' && pointMode && cutSec === section && focalPlate(section)
      ? {
          discs: foci.flatMap((f, i) => {
            const ab = f.plate === section.id && fociSet.each[i] ? plateToCut(f.plate, f.x, f.y) : null
            return ab ? [{ a: ab[0], b: ab[1], r: f.rMm, n: i + 1, active: i === activeFocus, gd: f.gd }] : []
          }),
          onPlace: (a, b) => {
            const p = cutToPlate(section.id, a, b)
            if (p) placeFocus(section.id, p[0], p[1])
          },
        }
      : undefined
  const index = order.findIndex((s) => s.id === section.id)
  const prev = order[index - 1],
    next = order[index + 1]
  const active = hover ?? selected
  const sel = selected ? numbered.find((x) => x.item.id === selected) : undefined
  const selInfo = sel ? STRUCTURE_BY_ID.get(sel.item.id) : undefined
  const hidden = (id: string) => quiz && !revealed.has(id)
  const nameOf = (item: SectionItem) => {
    const info = STRUCTURE_BY_ID.get(item.id)
    return info ? l(info.name) : item.id
  }
  const pick = (id: string) => {
    setSelected(id)
    setTab('structures')
  }
  const randomQuiz = () => {
    const pool = numbered.filter(({ item }) => !revealed.has(item.id))
    if (!pool.length) return
    pick(pool[Math.floor(Math.random() * pool.length)].item.id)
  }
  const showIn3D = (concept: string) => {
    const ids = conceptLeafIds(concept)
    if (!ids.length) return
    openSection(null)
    selectParts(ids, { kind: 'concept', id: concept })
  }

  // Selection follows the user across views: a schematic structure linked to
  // a 3D concept lights up its atlas region, and back.
  const switchView = (next: typeof view) => {
    const nextCut = next === 'atlas' || next === 'real' || next === 'mri'
    if (nextCut && !cutView && selInfo?.part) setAtlasSel(null)
    if (cutView && !nextCut && atlasSel) {
      const concept = PART_BY_ID.get(atlasSel)?.concept
      const match = numbered.find(({ item }) => STRUCTURE_BY_ID.get(item.id)?.part === concept)
      if (match) setSelected(match.item.id)
    }
    if (nextCut) setQuiz(false)
    setView(next)
  }
  const atlasPart = atlasSel ? atlas?.data?.regions.find((r) => r.part.id === atlasSel) : undefined
  const viewHint =
    view === 'myelin'
      ? t.svViewMyelinHint
      : view === 'nissl'
        ? t.svViewNisslHint
        : view === 'atlas'
          ? t.svViewAtlasHint
          : view === 'real'
            ? t.svViewRealHint
            : view === 'mri'
              ? mriKind === '7t'
                ? t.svMri7tHint
                : t.svMriHint
              : null
  const stained = view === 'mri' ? real : undefined

  return (
    <MorphDialog
      open
      from={`section-${section.id}`}
      backdrop="section-viewer"
      plain
      onDismiss={() => openSection(null)}
      className={`sv-card ${full ? 'full' : ''}`}
      aria-label={l(section.title)}
    >
      <header className="sv-head">
        <span className="sv-code">{section.code}</span>
        <div className="sv-heading">
          <h2>{l(section.title)}</h2>
          <p>{l(section.orientation)}</p>
        </div>
        <div className="sv-nav">
          <button className="sv-icon" disabled={!prev} onClick={() => prev && openSection(prev.id)} aria-label={t.svPrev} title={prev ? `${prev.code} · ${l(prev.title)}` : ''}>
            <ChevronLeft size={17} />
          </button>
          <button className="sv-icon" disabled={!next} onClick={() => next && openSection(next.id)} aria-label={t.svNext} title={next ? `${next.code} · ${l(next.title)}` : ''}>
            <ChevronRight size={17} />
          </button>
          {lesson ? (
            <button className="sv-learn" onClick={() => openSection(null)} title={t.lnBackLesson}>
              <ArrowLeft size={14} />
              <span>{t.lnBackLesson}</span>
            </button>
          ) : lessonFor ? (
            <button
              className="sv-learn"
              onClick={() => {
                openSection(null)
                setLesson(lessonFor)
              }}
              title={t.lnLearn3d}
            >
              <GraduationCap size={14} />
              <span>{t.lnLearn3d}</span>
            </button>
          ) : null}
          {section.plane && (
            <button className="sv-cut" onClick={() => cutSection(section.id, CUT_LAYERS[section.region])} title={t.svCutHint}>
              <Box size={14} />
              <span>{t.svCut}</span>
            </button>
          )}
          <button className="sv-icon" onClick={() => openSection(null)} aria-label={t.close}>
            <X size={17} />
          </button>
        </div>
      </header>

      <nav className="sv-regions" aria-label={t.svLevels}>
        {order !== SECTIONS && tp ? (
          <div className="sv-region">
            <span>{l(tp.title)}</span>
            {order.map((s) => (
              <button key={s.id} className={`sv-chip ${s.id === section.id ? 'active' : ''}`} onClick={() => openSection(s.id)} title={l(s.title)}>
                {s.code}
              </button>
            ))}
          </div>
        ) : (
          SECTION_REGIONS.map((r) => {
            const list = SECTIONS.filter((s) => s.region === r.id)
            if (!list.length) return null
            return (
              <div className="sv-region" key={r.id}>
                <span>{l(r.name)}</span>
                {list.map((s) => (
                  <button key={s.id} className={`sv-chip ${s.id === section.id ? 'active' : ''}`} onClick={() => openSection(s.id)} title={l(s.title)}>
                    {s.code}
                  </button>
                ))}
              </div>
            )
          })
        )}
      </nav>

      <div className="sv-trace-bar" style={tract ? ({ '--trace': tract.color } as React.CSSProperties) : undefined}>
        <span className="sv-trace-label">{t.svPath}</span>
        {PATHWAYS.map((p) => (
          <button
            key={p.id}
            className={`sv-trace-chip ${pathway === p.id ? 'on' : ''}`}
            style={{ '--c': p.color } as React.CSSProperties}
            aria-pressed={pathway === p.id}
            onClick={() => setPathway(pathway === p.id ? null : p.id)}
            title={l(p.title)}
          >
            <i />
            {l(p.short)}
          </button>
        ))}
        {tract && (
          <span className="sv-trace-here">
            {trace.length ? (
              tract!.stations
                .filter((st) => trace.some((x) => x.station === st))
                .map((st) => (
                  <span key={st.id}>
                    <b>{t[`svNeuron${st.neuron}` as const]}</b> {l(st.name)}
                    {st.cross && st.plate === section.id && <em> · {t.svPathCross}</em>}
                  </span>
                ))
            ) : (
              <span className="dim">{t.svPathNone}</span>
            )}
            {onRoute && <span className="sv-trace-keys">{t.svPathHint}</span>}
          </span>
        )}
      </div>

      <div className="sv-body">
        <div className="sv-figure" ref={figure}>
          <div className="sv-bar">
            <div className="sv-views" role="tablist" aria-label={t.svLevel}>
              {(
                [
                  ['scheme', PenTool, t.svViewScheme],
                  ['myelin', Layers, t.svViewMyelin],
                  ['nissl', Microscope, t.svViewNissl],
                  ['atlas', ScanLine, t.svViewAtlas],
                  ['real', ImageIcon, t.svViewReal],
                  ['mri', Scan, t.svViewMri],
                ] as const
              ).map(([id, Icon, name]) => (
                <button
                  key={id}
                  role="tab"
                  aria-selected={view === id}
                  className={view === id ? 'on' : ''}
                  disabled={(id === 'atlas' && !section.plane) || (id === 'real' && !real) || (id === 'mri' && !mri)}
                  title={id === 'real' && !real ? t.svRealNone : id === 'mri' && !mri ? t.svMriNone : undefined}
                  onClick={() => switchView(id)}
                >
                  <Icon size={13} />
                  <span>{name}</span>
                </button>
              ))}
            </div>
            {view === 'mri' && mri && (
              <div className="sv-views sv-mri" role="tablist" aria-label={t.svViewMri}>
                {MRI_KINDS.map((k) => (
                  <button key={k.id} role="tab" aria-selected={mriKind === k.id} className={mriKind === k.id ? 'on' : ''} disabled={!mri[k.id]} onClick={() => setMriKind(k.id)}>
                    <span>{k.name}</span>
                  </button>
                ))}
              </div>
            )}
            {stained && <BlendSlider key={cutSec.id} target={figure} from={MRI_KINDS.find((k) => k.id === mriKind)!.name} to={t.svBlendStain} label={t.svBlend} />}
            <div className="sv-tools">
              {picture && (
                <button className={contours ? 'on' : ''} onClick={() => setContours(!contours)} title={t.svRealContours}>
                  <Spline size={13} />
                  <span>{t.svRealContours}</span>
                </button>
              )}
              {(!cutView || picture) && (
                <button className={numbers ? 'on' : ''} onClick={() => setNumbers(!numbers)} title={picture ? t.svRealNumbers : t.svNumbers}>
                  <Hash size={13} />
                  <span>{t.svNumbers}</span>
                </button>
              )}
              <button className={labels ? 'on' : ''} onClick={() => setLabels(!labels)} disabled={quiz} title={t.svLabels}>
                <Tags size={13} />
                <span>{t.svLabels}</span>
              </button>
              {view === 'mri' && canFlip && (
                <button className={clinical ? 'on' : ''} aria-pressed={clinical} onClick={() => setClinical(!clinical)} title={t.svClinicalHint}>
                  <FlipVertical2 size={13} />
                  <span>{t.svClinical}</span>
                </button>
              )}
              {cutView && (
                <button className={measure ? 'on' : ''} aria-pressed={measure} onClick={() => setMeasure(!measure)} title={t.svMeasureHint}>
                  <Ruler size={13} />
                  <span>{t.svMeasure}</span>
                </button>
              )}
              {picture && hasTargets && (
                <button className={showTargets ? 'on' : ''} aria-pressed={showTargets} onClick={() => setShowTargets(!showTargets)} title={t.svTargetsHint}>
                  <Target size={13} />
                  <span>{t.svTargets}</span>
                </button>
              )}
              {!cutView && (
                <button
                  className={quiz ? 'on quiz' : ''}
                  onClick={() => {
                    setQuiz(!quiz)
                    setRevealed(new Set())
                    setLabels(false)
                    setSelected(null)
                  }}
                  title={t.svQuizHint}
                >
                  <GraduationCap size={13} />
                  <span>{t.svQuiz}</span>
                </button>
              )}
              {quiz && !cutView && (
                <>
                  <button onClick={randomQuiz} title={t.svRandom}>
                    <Shuffle size={13} />
                    <span>{t.svRandom}</span>
                  </button>
                  <span className="sv-score">
                    {revealed.size}/{numbered.length}
                  </span>
                </>
              )}
              {(viewHint || (picture && standIn)) && (
                <button
                  ref={hintBtn}
                  type="button"
                  className={`sv-info ${hintOpen ? 'on' : ''}`}
                  aria-expanded={hintOpen}
                  aria-label={t.svViewInfo}
                  title={t.svViewInfo}
                  onClick={() => setHintOpen(!hintOpen)}
                >
                  <Info size={13} />
                </button>
              )}
              {picture && standIn && (
                <span className="sv-standin" title={`${t.svRealStandIn} ${standIn.code} · ${l(standIn.title)}`}>
                  ≈ {standIn.code}
                </span>
              )}
            </div>
          </div>
          <MorphPanel open={hintOpen && !!(viewHint || standIn)} from={hintBtn} className="sv-hint-pop" role="note" onClick={() => setHintOpen(false)}>
            {picture && standIn && (
              <p>
                {t.svRealStandIn} <b>{standIn.code}</b> · {l(standIn.title)}
              </p>
            )}
            {viewHint && <p>{viewHint}</p>}
          </MorphPanel>
          <ZoomPane
            resetKey={`${section.id}|${view}|${labels}`}
            full={full}
            onFull={setFull}
            labels={{ zoomIn: t.svZoomIn, zoomOut: t.svZoomOut, reset: t.svZoomReset, full: t.svFull, exitFull: t.svFullExit }}
          >
            {cutView ? (
              atlas?.data ? (
                <AtlasSliceView
                  section={cutSec}
                  slice={atlas.data}
                  real={picture}
                  overlay={stained}
                  flip={scanner || (posteriorUp && frontUp)}
                  measure={measure}
                  targets={!!picture && showTargets}
                  contours={contours}
                  marks={picture && numbers ? marks : undefined}
                  selected={atlasSel}
                  highlightConcept={atlasSel ? null : (selInfo?.part ?? null)}
                  labels={labels}
                  axes={(scanner ? [1, 0, 2, 3] : [0, 1, 2, 3]).map((i) => l(cutSec.axes[i])) as [string, string, string, string]}
                  onPick={setAtlasSel}
                  focal={cutFocal}
                />
              ) : (
                <div className="as-status">{atlas ? t.asEmpty : t.asLoading}</div>
              )
            ) : (
              <Figure
                stain={view === 'scheme' ? undefined : view}
                section={section}
                numbered={numbered}
                active={active}
                selected={selected}
                focusCat={focusCat}
                numbers={numbers}
                labels={labels && !quiz}
                trace={tract && trace.length && view === 'scheme' ? { color: tract.color, items: trace } : undefined}
                lesion={territory ?? undefined}
                onPlace={placing ? (x, y) => placeFocus(section.id, x, y) : undefined}
                nameOf={nameOf}
                axes={section.axes.map((a) => l(a)) as [string, string, string, string]}
                onHover={setHover}
                onPick={pick}
              />
            )}
          </ZoomPane>
          <Locator section={section} onPick={(id) => openSection(id)} title={t.svLocator} />
          {!cutView && (
            <div className="sv-legend">
              {cats.map((c) => (
                <button key={c} className={focusCat === c ? 'on' : focusCat ? 'dim' : ''} onClick={() => setFocusCat(focusCat === c ? null : c)}>
                  <i style={{ background: CATEGORY[c].color }} />
                  {l(CATEGORY[c].name)}
                </button>
              ))}
            </div>
          )}
        </div>

        <aside className="sv-side">
          <div className="sv-tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'structures'} className={tab === 'structures' ? 'active' : ''} onClick={() => setTab('structures')}>
              {t.svStructures} <em>{numbered.length}</em>
            </button>
            <button role="tab" aria-selected={tab === 'level'} className={tab === 'level' ? 'active' : ''} onClick={() => setTab('level')}>
              {t.svLevel}
            </button>
            <button role="tab" aria-selected={tab === 'lesion'} className={tab === 'lesion' ? 'active' : ''} onClick={() => setTab('lesion')}>
              {t.svLesionTab}
            </button>
          </div>

          {tab === 'lesion' ? (
            <LesionPanel
              section={section}
              lesion={lesion}
              setLesion={setLesion}
              territory={territory}
              onPick={pick}
              point={{ on: pointMode, set: setPointMode, foci, setFoci, active: activeFocus, setActive: setActiveFocus, adding, setAdding, set$: fociSet, now, setNow }}
            />
          ) : tab === 'structures' && cutView ? (
            <AtlasList
              regions={atlas?.data?.regions ?? []}
              selected={atlasSel}
              part={atlasPart}
              scheme={atlasSel ? marks.get(atlasSel) : undefined}
              onPick={setAtlasSel}
              onScheme={(concept) => {
                const match = numbered.find(({ item }) => STRUCTURE_BY_ID.get(item.id)?.part === concept)
                if (match) {
                  setSelected(match.item.id)
                  setView('scheme')
                }
              }}
              hasScheme={(concept) => numbered.some(({ item }) => STRUCTURE_BY_ID.get(item.id)?.part === concept)}
              onShow3D={showIn3D}
            />
          ) : tab === 'structures' ? (
            <>
              {sel && selInfo && (
                <div
                  className="sv-detail"
                  style={
                    {
                      '--cat': CATEGORY[selInfo.cat].color,
                    } as React.CSSProperties
                  }
                >
                  <div className="sv-detail-top">
                    <span className="sv-num">{sel.n}</span>
                    <span className="sv-cat">{l(CATEGORY[selInfo.cat].name)}</span>
                  </div>
                  {hidden(sel.item.id) ? (
                    <>
                      <h3 className="sv-quiz-q">{t.svWhat}</h3>
                      <button className="sv-reveal" onClick={() => setRevealed(new Set([...revealed, sel.item.id]))}>
                        <Eye size={14} /> {t.svReveal}
                      </button>
                    </>
                  ) : (
                    <>
                      <h3>
                        {l(selInfo.name)}
                        {sel.item.note && <small> — {l(sel.item.note)}</small>}
                      </h3>
                      {selInfo.name.la && <p className="sv-latin">{selInfo.name.la}</p>}
                      {lang !== 'en' && <p className="sv-en">{selInfo.name.en}</p>}
                      <p>{l(selInfo.info)}</p>
                      {selInfo.lesion && (
                        <p className="sv-lesion">
                          <b>{t.svLesion}</b> {l(selInfo.lesion)}
                        </p>
                      )}
                      {selInfo.part && CONCEPT_BY_ID.has(selInfo.part) && (
                        <button className="sv-3d" onClick={() => showIn3D(selInfo.part!)}>
                          <Box size={14} /> {t.svShow3D}
                        </button>
                      )}
                      {selInfo.part && CONCEPT_BY_ID.has(selInfo.part) && <UseButtons parts={conceptLeafIds(selInfo.part)} name={l(selInfo.name)} />}
                    </>
                  )}
                </div>
              )}
              {!sel && <p className="sv-hint">{quiz ? t.svQuizHint : t.svHint}</p>}
              <div className="sv-list">
                {cats.map((c) => (
                  <div key={c} className="sv-group">
                    <div className="sv-group-name">
                      <i style={{ background: CATEGORY[c].color }} />
                      {l(CATEGORY[c].name)}
                    </div>
                    {numbered
                      .filter(({ item }) => STRUCTURE_BY_ID.get(item.id)?.cat === c)
                      .map(({ item, n }) => (
                        <button
                          key={item.id}
                          className={`sv-row ${selected === item.id ? 'active' : ''} ${hover === item.id ? 'hover' : ''}`}
                          onClick={() => pick(item.id)}
                          onPointerEnter={() => setHover(item.id)}
                          onPointerLeave={() => setHover(null)}
                        >
                          <span className="sv-num" style={{ borderColor: CATEGORY[c].color }}>
                            {n}
                          </span>
                          <span className="sv-row-name">{hidden(item.id) ? <EyeOff size={12} /> : nameOf(item)}</span>
                        </button>
                      ))}
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="sv-level">
              <h4>{t.svLandmarks}</h4>
              <p>{l(section.landmarks)}</p>
              <h4>{t.svBlood}</h4>
              <p>{l(section.blood)}</p>
              {section.plane && <PlaneFacts plane={section.plane} />}
              {section.syndromes.length > 0 && <h4>{t.svSyndromes}</h4>}
              {section.syndromes.map((s, i) => (
                <div className="sv-syndrome" key={i}>
                  <b>{l(s.name)}</b>
                  <p>{l(s.text)}</p>
                </div>
              ))}
              <h4>{t.sources}</h4>
              {section.sources.map((s) => (
                <a key={s.url} className="source-link" href={s.url} target="_blank" rel="noreferrer">
                  {s.title} <ArrowUpRight size={12} />
                </a>
              ))}
              <p className="sv-note">{t.svDisclaimer}</p>
            </div>
          )}
        </aside>
      </div>
    </MorphDialog>
  )
}

/**
 * MRI ↔ stained slice. The value goes straight to a CSS variable on the figure
 * (never through React): fading is a repaint of one image, not of the plate.
 */
function BlendSlider({ target, from, to, label }: { target: React.RefObject<HTMLDivElement | null>; from: string; to: string; label: string }) {
  const set = (v: number) => {
    target.current?.style.setProperty('--blend', String(v / 100))
  }
  useEffect(() => {
    const el = target.current
    return () => {
      el?.style.removeProperty('--blend')
    }
  }, [target])
  return (
    <label className="sv-blend" title={label}>
      <span>{from}</span>
      <input type="range" min={0} max={100} defaultValue={0} aria-label={label} onInput={(e) => set(+e.currentTarget.value)} />
      <span>{to}</span>
    </label>
  )
}

/** The schematic itself. */
function Figure({
  stain,
  section,
  numbered,
  active,
  selected,
  focusCat,
  numbers,
  labels,
  trace,
  lesion,
  onPlace,
  nameOf,
  axes,
  onHover,
  onPick,
}: {
  stain?: Stain
  section: Section
  numbered: Numbered[]
  active: string | null
  selected: string | null
  focusCat: string | null
  numbers: boolean
  labels: boolean
  /** A long tract traced over the plate: its items on the traced side. */
  trace?: { color: string; items: TraceItem[] }
  /** The simulated lesion's territory on this plate. */
  lesion?: TerritoryOnPlate
  /** Point mode: a click anywhere on the plate drops the lesion there (plate units). */
  onPlace?: (x: number, y: number) => void
  nameOf: (item: SectionItem) => string
  axes: [string, string, string, string]
  onHover: (id: string | null) => void
  onPick: (id: string) => void
}) {
  const regionName = useL()
  const pad = 26
  // Named mode: labels stack in a column on each side, joined to their
  // badge by a leader line (atlas style), so the figure itself stays clear.
  const side = labels ? 215 : 0
  const vb = `${-pad - side} ${-pad} ${section.w + (pad + side) * 2} ${section.h + pad * 2}`
  const pos = useMemo(() => badgePositions(numbered), [numbered])
  const layout = labels ? labelLayout(section, numbered, pos) : null
  const cats = Object.keys(CATEGORY) as (keyof typeof CATEGORY)[]
  // Painter's order, like a printed atlas plate: tissue ground, shaded
  // territories, fibre strokes, then filled structures largest first so a
  // small nucleus is never hidden under a big one. Fills are opaque —
  // overlaps read as "in front of", never as muddy blends.
  const order = useMemo(() => {
    const items = numbered.filter((e) => e.kind === 'item')
    return {
      ground: numbered.filter((e) => e.kind === 'ground'),
      region: numbered.filter((e) => e.kind === 'region'),
      strokes: items.filter((e) => e.item.shapes.some((sh) => sh.t === 'l')),
      fills: items.filter((e) => e.item.shapes.some((sh) => sh.t !== 'l')).sort((p, q) => itemArea(section, q.item) - itemArea(section, p.item)),
    }
  }, [numbered, section])
  const state = (e: Numbered) => {
    const info = STRUCTURE_BY_ID.get(e.item.id)
    const isActive = active === e.item.id
    const dim = (!!active && !isActive) || (!!focusCat && info?.cat !== focusCat)
    return `sv-item ${e.kind} ${isActive ? 'active' : ''} ${selected === e.item.id ? 'selected' : ''} ${dim ? 'dim' : ''}`
  }
  const handlers = (id: string) => ({
    onPointerEnter: () => onHover(id),
    onPointerLeave: () => onHover(null),
    onClick: () => !onPlace && onPick(id),
  })
  const place = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!onPlace) return
    const m = e.currentTarget.getScreenCTM()
    if (!m) return
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
    // Not the zoom pane's "empty spot → full screen".
    e.stopPropagation()
    onPlace(p.x, p.y)
  }
  const paint = (e: Numbered, which: 'fill' | 'stroke') => {
    const info = STRUCTURE_BY_ID.get(e.item.id)
    if (!info) return null
    const color = CATEGORY[info.cat].color
    const fibre = FIBRE.has(e.item.id)
    const shapes = itemShapes(section, e.item).filter((sh) => (which === 'stroke' ? sh.t === 'l' : sh.t !== 'l'))
    return (
      <g key={`${which}-${e.item.id}`} className={state(e)} data-id={e.item.id} {...handlers(e.item.id)}>
        {shapes.map((sh, i) => {
          const p = shapePath(sh)
          const tissue = tissueOf(e.item.id, info.cat)
          if (stain) {
            if (p.stroke) {
              const ink = stain === 'myelin' ? (tissue === 'fibre' ? '#262b4d' : '#e9dfc8') : tissue === 'fibre' ? '#ece3f1' : '#6b3d8c'
              return <path key={i} d={p.d} fill="none" stroke={ink} strokeWidth={strokeW(p.w)} strokeLinecap="round" className="sv-stroke" />
            }
            const fill = stain === 'nissl' && tissue === 'grey' && NISSL_DARK.has(info.cat) ? 'url(#st-nissl-motor)' : STAIN[stain][tissue]
            return <path key={i} d={p.d} fill={fill} className="sv-fill sv-stained" />
          }
          if (p.stroke)
            return (
              <path
                key={i}
                d={p.d}
                fill="none"
                stroke={color}
                strokeWidth={strokeW(p.w)}
                strokeLinecap="round"
                strokeDasharray={p.dash ? '5 4' : undefined}
                className="sv-stroke"
              />
            )
          if (e.kind === 'ground') return <path key={i} d={p.d} className="sv-fill sv-ground" />
          if (e.kind === 'region') return <path key={i} d={p.d} className="sv-fill sv-region-fill" />
          const fill = fibre ? `url(#hatch-${info.cat})` : mix(color, BASE, info.cat === 'csf' ? 0.32 : 0.46)
          return <path key={i} d={p.d} fill={fill} stroke={color} strokeWidth={1.3} className="sv-fill" />
        })}
      </g>
    )
  }
  return (
    <svg className={`sv-svg ${stain ? `stained ${stain}` : ''} ${onPlace ? 'placing' : ''}`} viewBox={vb} role="img" aria-label={section.code} onClick={place}>
      <defs>
        <StainDefs />
        {cats.map((c) => (
          <pattern key={c} id={`hatch-${c}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill={mix(CATEGORY[c].color, BASE, 0.24)} />
            <line x1="0" y1="0" x2="0" y2="6" stroke={CATEGORY[c].color} strokeWidth="2.2" strokeOpacity="0.85" />
          </pattern>
        ))}
      </defs>
      <text className="sv-axis" x={section.w / 2} y={-pad + 12} textAnchor="middle">
        {axes[0]}
      </text>
      <text className="sv-axis" x={section.w / 2} y={section.h + pad - 4} textAnchor="middle">
        {axes[1]}
      </text>
      <text className="sv-axis" x={-pad - side + 4} y={labels ? -pad + 12 : section.h / 2} textAnchor="start" dominantBaseline="middle">
        {axes[2]}
      </text>
      <text className="sv-axis" x={section.w + pad + side - 4} y={labels ? -pad + 12 : section.h / 2} textAnchor="end" dominantBaseline="middle">
        {axes[3]}
      </text>

      {section.outline.map((sh, i) => {
        const p = shapePath(sh)
        return p.stroke ? null : <path key={i} d={p.d} className="sv-outline" />
      })}
      {order.ground.map((e) => paint(e, 'fill'))}
      {section.regions?.map((r, i) =>
        r.id
          ? null
          : r.shapes.map((sh, j) => {
              const p = shapePath(sh)
              return p.stroke ? (
                <path key={`${i}-${j}`} d={p.d} className="sv-region-line" strokeWidth={p.w} strokeDasharray={p.dash ? '5 4' : undefined} />
              ) : (
                <path key={`${i}-${j}`} d={p.d} className="sv-region-fill" />
              )
            }),
      )}
      {order.region.map((e) => paint(e, 'fill'))}
      {section.outline.map((sh, i) => {
        const p = shapePath(sh)
        return p.stroke ? <path key={`ol-${i}`} d={p.d} className="sv-outline-line" strokeWidth={p.w} /> : null
      })}
      {section.regions?.map((r, i) =>
        r.label && r.at && !r.id ? (
          <text key={`rl-${i}`} className="sv-region-label" x={r.at[0]} y={r.at[1]} textAnchor="middle">
            {regionName(r.label)}
          </text>
        ) : null,
      )}
      {order.strokes.map((e) => paint(e, 'stroke'))}
      {order.fills.map((e) => paint(e, 'fill'))}
      {trace && (
        <g className="sv-trace" style={{ '--trace': trace.color } as React.CSSProperties}>
          {/* A veil over the whole plate: the traced side reads at once, its untraced twin stays in the background. */}
          <rect className="sv-trace-veil" x={-pad - side} y={-pad} width={section.w + (pad + side) * 2} height={section.h + pad * 2} />
          {trace.items.flatMap((x) =>
            x.shapes.map((sh, i) => {
              const p = shapePath(sh)
              return <path key={`${x.item.id}-${i}`} d={p.d} className={p.stroke ? 'stroke' : 'fill'} strokeWidth={p.stroke ? strokeW(p.w) + 2.5 : 2.6} />
            }),
          )}
        </g>
      )}
      {lesion && (
        <g className="sv-lesion-zone" clipPath={lesion.clip ? 'url(#sv-lesion-clip)' : undefined}>
          <defs>
            <clipPath id="sv-lesion-clip">
              {section.outline.map((sh, i) => {
                const p = shapePath(sh)
                return p.stroke ? null : <path key={i} d={p.d} />
              })}
            </clipPath>
            <pattern id="sv-lesion-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
              <rect width="7" height="7" fill="rgba(255,59,48,0.22)" />
              <line x1="0" y1="0" x2="0" y2="7" stroke="#ff3b30" strokeWidth="2" strokeOpacity="0.8" />
            </pattern>
          </defs>
          {lesion.shapes.map((sh, i) => {
            const p = shapePath(sh)
            // A forebrain lesion is the structure itself: a halo around it (strokes thickened to read as an area).
            return p.stroke ? (
              <path key={i} d={p.d} className="stroke" strokeWidth={strokeW(p.w) + 9} />
            ) : (
              <path key={i} d={p.d} className={`fill ${lesion.pins ? 'pinned' : ''}`} strokeWidth={lesion.clip ? 2 : 4} />
            )
          })}
        </g>
      )}
      {lesion?.pins?.map((pin) => (
        // Outside the silhouette clip, so the number stays readable at the edge.
        <g key={pin.n} className={`sv-lesion-pin ${pin.active ? 'active' : ''}`} transform={`translate(${pin.at[0]} ${pin.at[1]})`}>
          <path d="M-7,0H-2.5M2.5,0H7M0,-7V-2.5M0,2.5V7" />
          <circle r="1.6" />
          {lesion.pins!.length > 1 && (
            <text x="6" y="-6">
              {pin.n}
            </text>
          )}
        </g>
      ))}
      {section.outline.map((sh, i) => {
        const p = shapePath(sh)
        return p.stroke ? null : <path key={`rim-${i}`} d={p.d} className="sv-rim" />
      })}

      {labels &&
        layout &&
        numbered.map(({ item }) => {
          const info = STRUCTURE_BY_ID.get(item.id)
          const L = layout.get(item.id)
          if (!info || !L) return null
          const dim = (active && active !== item.id) || (focusCat && info.cat !== focusCat)
          const edge = L.left ? -10 : section.w + 10
          return (
            <g key={`l-${item.id}`} className={`sv-leader ${dim ? 'dim' : ''} ${active === item.id ? 'active' : ''}`} {...handlers(item.id)}>
              <polyline points={`${L.x},${L.y} ${edge},${L.ly} ${L.left ? edge - 6 : edge + 6},${L.ly}`} stroke={CATEGORY[info.cat].color} />
              <text className="sv-label" x={L.left ? edge - 9 : edge + 9} y={L.ly} textAnchor={L.left ? 'end' : 'start'} dominantBaseline="central">
                {nameOf(item)}
              </text>
            </g>
          )
        })}
      {(numbers || labels) &&
        numbered.map(({ item, n }) => {
          const info = STRUCTURE_BY_ID.get(item.id)
          const b = pos.get(item.id)
          if (!info || !b) return null
          const color = CATEGORY[info.cat].color
          const dim = (active && active !== item.id) || (focusCat && info.cat !== focusCat)
          const moved = Math.hypot(b.x - b.hx, b.y - b.hy) > 9
          return (
            <g key={`b-${item.id}`} className={`sv-badge ${dim ? 'dim' : ''} ${active === item.id ? 'active' : ''}`} {...handlers(item.id)}>
              {numbers ? (
                <>
                  {moved && (
                    <>
                      <line className="sv-tick" x1={b.hx} y1={b.hy} x2={b.x} y2={b.y} stroke={color} />
                      <circle className="sv-dot" cx={b.hx} cy={b.hy} r={1.8} fill={color} />
                    </>
                  )}
                  <circle cx={b.x} cy={b.y} r={8.5} stroke={color} />
                  <text x={b.x} y={b.y} textAnchor="middle" dominantBaseline="central">
                    {n}
                  </text>
                </>
              ) : (
                <circle cx={b.hx} cy={b.hy} r={3} fill={color} stroke="none" />
              )}
            </g>
          )
        })}
    </svg>
  )
}

/** Fibre strokes are drawn thin so they read as bundles passing between nuclei, not as walls. */
const strokeW = (w = 4) => (w > 3 ? 2.2 + (w - 3) * 0.45 : w)

/** Card colour the opaque fills are mixed toward. */
const BASE = '#161b23'

/**
 * Label column positions: each structure goes to the side its badge is on
 * (midline ones alternate), sorted top-to-bottom and pushed apart to a
 * minimum gap, then pulled back up if the column overruns the figure.
 */
function labelLayout(section: Section, numbered: Numbered[], pos: Map<string, { hx: number; hy: number }>) {
  const gap = 15
  const cx = section.w / 2
  const rows = numbered.map(({ item }) => {
    const b = pos.get(item.id)!
    const x = b.hx,
      y = b.hy
    return {
      id: item.id,
      x,
      y,
      left: x < cx,
      ly: y,
      free: !!item.mirror || Math.abs(x - cx) < 4,
    }
  })
  // Bilateral and midline structures can be labelled from either side:
  // alternate them top-to-bottom so both columns fill evenly; a right-side
  // label leads to the mirrored copy.
  const free = rows.filter((r) => r.free).sort((a, b) => a.y - b.y)
  let leftCount = rows.filter((r) => !r.free && r.left).length,
    rightCount = rows.filter((r) => !r.free && !r.left).length
  for (const r of free) {
    r.left = leftCount <= rightCount
    if (r.left) leftCount++
    else rightCount++
    if (!r.left && r.x < cx) r.x = 2 * cx - r.x
    if (r.left && r.x > cx) r.x = 2 * cx - r.x
  }
  for (const leftSide of [true, false]) {
    const col = rows.filter((r) => r.left === leftSide).sort((a, b) => a.y - b.y)
    for (let i = 0; i < col.length; i++) col[i].ly = Math.max(col[i].y, i ? col[i - 1].ly + gap : 0)
    const over = col.length ? col[col.length - 1].ly - section.h : 0
    if (over > 0) for (let i = col.length - 1; i >= 0; i--) col[i].ly = Math.min(col[i].ly - over, i < col.length - 1 ? col[i + 1].ly - gap : Infinity)
  }
  return new Map(rows.map((r) => [r.id, r]))
}

/**
 * Mid-sagittal thumbnail of brainstem, diencephalon and cerebellum
 * (anterior to the left) with every level line; the open one highlighted.
 */
function Locator({ section, onPick, title }: { section: Section; onPick: (id: string) => void; title: string }) {
  return (
    <svg className="sv-locator" viewBox="0 0 200 210" aria-label={title}>
      <title>{title}</title>
      {/* thalamus, hypothalamus, midbrain, pons, medulla, cerebellum, 4th ventricle */}
      <path className="loc-shape" d="M60,40 C70,24 112,22 124,38 C134,52 122,72 100,76 C82,79 62,70 58,58 Z" />
      <path className="loc-shape" d="M44,74 C50,66 66,66 74,74 C76,84 70,94 60,96 C50,96 42,86 44,74 Z" />
      <path className="loc-shape" d="M66,78 C78,74 98,74 106,80 L104,104 C92,108 78,108 64,104 Z" />
      <path className="loc-shape" d="M60,106 C78,104 96,104 104,108 L102,150 C88,158 64,158 50,148 C42,136 44,116 60,106 Z" />
      <path className="loc-shape" d="M60,152 C74,158 92,158 102,152 L104,200 C94,204 80,204 70,200 Z" />
      <path className="loc-shape cb" d="M110,108 C134,96 170,104 178,130 C184,156 166,178 140,178 C122,178 110,166 108,150 C112,136 112,122 110,108 Z" />
      <path className="loc-csf" d="M104,116 L116,134 L104,150 Z" />
      {/* striatum: caudate C-arc over the thalamus and the lentiform nucleus in front of it */}
      <path className="loc-shape bg" d="M16,44 C14,26 34,14 58,16 C84,18 110,20 128,30 L126,36 C108,28 84,26 60,24 C40,24 26,32 26,46 C26,56 20,58 16,44 Z" />
      <path className="loc-shape bg" d="M22,62 C28,50 50,46 74,50 C92,54 100,62 98,70 C92,78 66,80 44,76 C30,74 20,70 22,62 Z" />
      {SECTIONS.filter((s) => s.loc).map((s) => {
        const [x1, y1, x2, y2] = s.loc!
        const on = s.id === section.id
        return (
          <g key={s.id} className={`loc-line ${on ? 'on' : ''}`} onClick={() => onPick(s.id)}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} />
            <line className="loc-hit" x1={x1} y1={y1} x2={x2} y2={y2} />
            {on && (
              <text x={x2 + 3} y={y2} dominantBaseline="central">
                {s.code}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}

/** Textures for the stained views: fibre grain, Nissl cell stipple. Deterministic so screenshots are stable. */
function StainDefs() {
  const dots = (n: number, size: number, seed: number) => {
    const out: [number, number][] = []
    let x = seed
    for (let i = 0; i < n; i++) {
      x = (x * 16807) % 2147483647
      const a = (x % 1000) / 1000
      x = (x * 16807) % 2147483647
      const b = (x % 1000) / 1000
      out.push([a * size, b * size])
    }
    return out
  }
  return (
    <>
      <pattern id="st-myelin-fibre" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
        <rect width="5" height="5" fill="#2c3154" />
        <line x1="0" y1="1" x2="5" y2="1" stroke="#1b1f3a" strokeWidth="0.9" />
        <line x1="0" y1="3.4" x2="5" y2="3.4" stroke="#363c63" strokeWidth="0.6" />
      </pattern>
      <pattern id="st-myelin-mixed" width="14" height="14" patternUnits="userSpaceOnUse">
        <rect width="14" height="14" fill="#b3aebc" />
        {dots(9, 14, 7).map(([x, y], i) => (
          <line key={i} x1={x} y1={y} x2={x + 2.6} y2={y + (i % 2 ? 1.2 : -1.2)} stroke="#4c4e6e" strokeWidth="0.8" strokeLinecap="round" />
        ))}
      </pattern>
      <pattern id="st-nissl-grey" width="12" height="12" patternUnits="userSpaceOnUse">
        <rect width="12" height="12" fill="#c9a9db" />
        {dots(16, 12, 11).map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={0.75} fill="#5b2b7a" />
        ))}
      </pattern>
      <pattern id="st-nissl-motor" width="14" height="14" patternUnits="userSpaceOnUse">
        <rect width="14" height="14" fill="#b58acb" />
        {dots(9, 14, 23).map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={1.5} fill="#3e1559" />
        ))}
      </pattern>
      <pattern id="st-nissl-mixed" width="16" height="16" patternUnits="userSpaceOnUse">
        <rect width="16" height="16" fill="#e6daee" />
        {dots(7, 16, 5).map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={0.7} fill="#7d4ea0" />
        ))}
      </pattern>
    </>
  )
}

/** Side list of the atlas view: regions largest first, with area, centroid and source. */
function AtlasList({
  regions,
  selected,
  part,
  scheme,
  onPick,
  onScheme,
  hasScheme,
  onShow3D,
}: {
  regions: import('@/scene/atlasSlice').SliceRegion[]
  selected: string | null
  part: import('@/scene/atlasSlice').SliceRegion | undefined
  /** The schematic structure this region stands for, if the plate draws one. */
  scheme?: SliceMark
  onPick: (id: string) => void
  onScheme: (concept: string) => void
  hasScheme: (concept: string) => boolean
  onShow3D: (concept: string) => void
}) {
  const t = useT()
  const l = useL()
  const fmt = (v: number) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1)
  // The plate's text describes this region only when it is the region's sole counterpart.
  const info = scheme?.items.length === 1 ? STRUCTURE_BY_ID.get(scheme.items[0]) : undefined
  return (
    <>
      {part && (
        <div className="sv-detail" style={{ '--cat': regionColor(part.part) } as React.CSSProperties}>
          <div className="sv-detail-top">
            {scheme?.ns.map((n) => (
              <span key={n} className="sv-num" style={{ borderColor: scheme.color }}>
                {n}
              </span>
            ))}
            <span className="sv-cat">{l(LAYER_BY_ID.get(part.part.layer)!.short ?? LAYER_BY_ID.get(part.part.layer)!.name)}</span>
          </div>
          <h3>{l(part.part.name)}</h3>
          <dl className="as-facts">
            <dt>{t.asArea}</dt>
            <dd>
              {part.area.toFixed(1)} {l(UNIT.mm2)}
            </dd>
            <dt>{t.asCentroid}</dt>
            <dd>
              {fmt(part.centroid[0])}, {fmt(part.centroid[1])}, {fmt(part.centroid[2])}
            </dd>
            <dt>{t.asSource}</dt>
            <dd>{part.part.meshSource?.title ?? LAYER_BY_ID.get(part.part.layer)!.source}</dd>
          </dl>
          {info ? <p>{l(info.info)}</p> : part.part.description && <p>{l(part.part.description)}</p>}
          {info?.lesion && (
            <p className="sv-lesion">
              <b>{t.svLesion}</b> {l(info.lesion)}
            </p>
          )}
          <div className="as-actions">
            {hasScheme(part.part.concept) && (
              <button className="sv-3d" onClick={() => onScheme(part.part.concept)}>
                <PenTool size={14} /> {t.asInScheme}
              </button>
            )}
            <button className="sv-3d" onClick={() => onShow3D(part.part.concept)}>
              <Box size={14} /> {t.svShow3D}
            </button>
          </div>
          <UseButtons parts={[part.part.id]} name={l(part.part.name)} />
        </div>
      )}
      {!part && <p className="sv-hint">{t.asHint}</p>}
      <div className="sv-list">
        <div className="sv-group">
          <div className="sv-group-name">
            {t.asRegions} · {regions.length}
          </div>
          {regions.map((r) => (
            <button key={r.part.id} className={`sv-row ${selected === r.part.id ? 'active' : ''}`} onClick={() => onPick(r.part.id)}>
              <span className="as-swatch" style={{ background: regionColor(r.part) }} />
              <span className="sv-row-name">{l(r.part.name)}</span>
              <em className="as-area">{r.area < 10 ? r.area.toFixed(1) : r.area.toFixed(0)}</em>
            </button>
          ))}
        </div>
      </div>
      <p className="sv-note">{t.asNote}</p>
    </>
  )
}

/**
 * The level's plane in MNI terms: a point, the unit normal and the tilt
 * from the standard planes — what is needed to reproduce the cut on an
 * MRI volume (e.g. an oblique reslice perpendicular to Meynert's axis).
 */
function PlaneFacts({ plane }: { plane: NonNullable<Section['plane']> }) {
  const l = useL()
  const t = useT()
  const [nx, ny, nz] = plane.normal
  const len = Math.hypot(nx, ny, nz)
  const deg = (v: number) => ((Math.acos(Math.min(1, Math.abs(v) / len)) * 180) / Math.PI).toFixed(1)
  const f = (v: number) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(v % 1 ? 2 : 0)
  const coronal = Math.abs(ny) / len > 0.9
  return (
    <>
      <h4>{t.svPlane}</h4>
      <dl className="as-facts">
        <dt>{t.svPlanePoint}</dt>
        <dd>
          ({plane.point.map(f).join(', ')}) {l(UNIT.mm)}
        </dd>
        <dt>{t.svPlaneNormal}</dt>
        <dd>({plane.normal.map((v) => f(v / len)).join(', ')})</dd>
        <dt>{coronal ? t.svTiltCoronal : t.svTiltAxial}</dt>
        <dd>{coronal ? deg(ny) : deg(nz)}°</dd>
      </dl>
      <p className="sv-note">{coronal ? t.svPlaneNoteCoronal : t.svPlaneNoteAxis}</p>
    </>
  )
}
