import { loadSurroundings } from '@/data/neighbours'
import { CONCEPT_BY_ID, LAYERS, PART_BY_ID, leafIds, conceptLeafIds } from '@/data'
import { LESSONS, LESSON_BY_ID } from '@/data/lessons'
import { lesionLessonId } from '@/data/lessons/lesion'
import { CRANIAL_SIGNS, LEVELS, LEVEL_BY_ID, signature, type Lesion } from '@/data/lesions'
import { PATHWAYS, PATHWAY_BY_ID, type BodySide, type LesionLevel } from '@/data/pathways'
import { INDEX, normalise, resultLeaves, searchAtlas, type SearchResult } from '@/data/search'
import { SECTIONS, SECTION_BY_ID, STRUCTURE_BY_ID, type Section } from '@/data/sections'
import type { L10n, LayerId, Part } from '@/data/types'
import { inLang } from '@/i18n/locale'
import { useAtlas, type UiLang, type View } from '@/store/useAtlas'
import { cranialSigns, localiseWithSigns } from '@/ui/lesionSigns'
import { focalOn, focalPlate, focalSet, structureCentre, type FocalLesion } from '@/ui/lesionFocal'
import { focalLesson } from '@/ui/focalLesson'
import { useScreen } from './screen'
import { sceneSnapshot } from '@/scene/capture'
import { capturePlate } from '@/ui/plateCapture'
import type { ToolCall, ToolResult, ToolSpec } from './types'

/**
 * AI-3: the tutor drives the app. Each tool is a reversible UI action on the
 * store (select a structure, open a plate, place a lesion, trace a tract,
 * open a lesson, change the view) and returns a short factual result the
 * model reads back — for a lesion, the simulator's own read-out — so it can
 * explain what the student is now looking at. Every call is shown in the chat
 * as an action chip.
 */

const VIEWS: View[] = ['three-quarter', 'lateral', 'right', 'front', 'back', 'top', 'bottom']
const plateList = SECTIONS.filter((s) => s.plane || focalPlate(s))
  .map((s) => `${s.code}=${s.title.en.split(' — ')[0]}`)
  .join('; ')
const lessonList = LESSONS.map((l) => `${l.id} (${l.title.en})`).join('; ')
const levelList = LEVELS.map((lv) => `${lv.id}: ${lv.zones.map((z) => z.id + (z.syndrome ? `=${z.syndrome.name.en}` : '')).join(', ')}`).join(' | ')

const str = { type: 'string' }
const obj = (properties: Record<string, unknown>, required: string[] = []): ToolSpec['parameters'] => ({ type: 'object', properties, required, additionalProperties: false })

export const TOOLS: ToolSpec[] = [
  {
    name: 'find_structure',
    description: 'Search the atlas (English, Uzbek or Latin names and abbreviations) for 3D structures. Returns ids to use with select_structure.',
    parameters: obj({ query: { ...str, description: 'Name or abbreviation, e.g. "thalamus", "area 4a", "ko\'k dog\'"' } }, ['query']),
  },
  {
    name: 'select_structure',
    description:
      'Select and highlight a structure in the 3D model (both sides for a paired concept) and open its info card. Returns its nearest neighbours with their distances: no need to search for them. Give an id from find_structure, or a name.',
    parameters: obj({ id: { ...str, description: 'Part or concept id (preferred)' }, query: { ...str, description: 'Name, if no id' } }),
  },
  {
    name: 'open_plate',
    description: `Open a cross-section plate in the plate viewer. Plates: ${plateList}. Returns the structures drawn on it (ids for place_lesion).`,
    parameters: obj(
      {
        plate: { ...str, description: 'Plate code (e.g. "U3", "K1") or id' },
        tab: { type: 'string', enum: ['structures', 'level', 'lesion'], description: 'Side panel tab to show' },
      },
      ['plate'],
    ),
  },
  {
    name: 'place_lesion',
    description:
      "Drop a free (disc) lesion on a plate, centred on a structure, on the patient's left or right (or the midline). Opens the plate on the lesion tab. Returns what the simulator computes: structures inside, tracts lost (patient body side), cranial-nerve signs, classic territories. For multiple sclerosis teaching, give time_months and gd.",
    parameters: obj(
      {
        plate: { ...str, description: 'Plate code or id (brainstem, thalamus or capsule plates)' },
        structure: { ...str, description: 'Structure id on that plate (from open_plate) or its name' },
        side: { type: 'string', enum: ['left', 'right', 'midline'] },
        radius_mm: { type: 'number', description: 'Radius in mm, 0.5–12 (default 2)' },
        time_months: { type: 'number', description: 'Months after the first lesion (MS time axis), default 0' },
        gd: { type: 'boolean', description: 'Gadolinium-enhancing (active)' },
        replace: { type: 'boolean', description: 'Clear the earlier lesions first (default false: add)' },
      },
      ['plate', 'structure', 'side'],
    ),
  },
  {
    name: 'set_lesion_territory',
    description: `Show a classic vascular-territory lesion (e.g. Wallenberg = medulla-rostral lateral) on its plate, with the simulator's read-out. Levels and zones: ${levelList}.`,
    parameters: obj(
      {
        level: { type: 'string', enum: LEVELS.map((l) => l.id) },
        side: { type: 'string', enum: ['left', 'right'] },
        zone: { ...str, description: 'Zone id of that level' },
      },
      ['level', 'side', 'zone'],
    ),
  },
  {
    name: 'clear_lesions',
    description: 'Remove the free lesions placed on the plates.',
    parameters: obj({}),
  },
  {
    name: 'trace_pathway',
    description: `Highlight a long tract along the plates and in 3D, or clear it. Pathways: ${PATHWAYS.map((p) => `${p.id} (${p.short.en})`).join(', ')}.`,
    parameters: obj({ pathway: { type: 'string', enum: [...PATHWAYS.map((p) => p.id), 'none'] } }, ['pathway']),
  },
  {
    name: 'open_lesson',
    description: `Open a guided 3D lesson: ${lessonList}; or the 3D lesson of a territory lesion, id "lesion:<level>:<L|R>:<zone>"; or "placed-lesions" for the free lesions now on the plates.`,
    parameters: obj({ lesson: str, step: { type: 'number', description: 'Step index from 0' } }, ['lesson']),
  },
  {
    name: 'simulate_lesion',
    description:
      "Compute what a disc lesion would do WITHOUT showing it (for building a case the student must localise): same arguments and read-out as place_lesion. Never invent a case's signs — take them from here.",
    parameters: obj(
      {
        plate: { ...str, description: 'Plate code or id' },
        structure: { ...str, description: 'Structure id or name on that plate' },
        side: { type: 'string', enum: ['left', 'right', 'midline'] },
        radius_mm: { type: 'number', description: 'Radius in mm, 0.5–12 (default 2)' },
      },
      ['plate', 'structure', 'side'],
    ),
  },
  {
    name: 'simulate_territory',
    description: "Compute a classic territory lesion's read-out WITHOUT showing it (for a case). Same levels and zones as set_lesion_territory.",
    parameters: obj({ level: { type: 'string', enum: LEVELS.map((l) => l.id) }, side: { type: 'string', enum: ['left', 'right'] }, zone: str }, ['level', 'side', 'zone']),
  },
  {
    name: 'localise',
    description: `Reverse mode of the simulator: every one-sided territory lesion that gives these findings — use it to check a student's answer and to list the differential. Tracts: ${PATHWAYS.map((p) => `${p.id} (${p.short.en})`).join(', ')}; value = patient side of the deficit. Cranial signs (ids): ${CRANIAL_SIGNS.map((c) => `${c.id} (${c.name.en})`).join(', ')}.`,
    parameters: obj({
      tracts: {
        type: 'array',
        description: 'Long-tract deficits',
        items: obj({ tract: { type: 'string', enum: PATHWAYS.map((p) => p.id) }, side: { type: 'string', enum: ['left', 'right'] } }, ['tract', 'side']),
      },
      cranial_signs: {
        type: 'array',
        description: 'Cranial / level signs',
        items: obj({ sign: { type: 'string', enum: CRANIAL_SIGNS.map((c) => c.id) }, side: { type: 'string', enum: ['left', 'right'] } }, ['sign', 'side']),
      },
    }),
  },
  {
    name: 'search_pubmed',
    description:
      'Search PubMed (NCBI E-utilities) by relevance. Returns PMID, title, authors, journal, year, publication types and DOI. In research answers, cite ONLY items returned here or by verify_doi.',
    parameters: obj({ query: { ...str, description: 'PubMed query (MeSH terms and boolean operators allowed)' }, max: { type: 'number', description: '1–10, default 6' } }, [
      'query',
    ]),
  },
  {
    name: 'verify_doi',
    description: 'Check a DOI in Crossref before citing it (title, journal, year). A DOI that fails here must not be cited.',
    parameters: obj({ doi: str }, ['doi']),
  },
  {
    name: 'make_flashcards',
    description:
      'Make Anki flashcards from what was just taught (the student downloads them as a tab-separated file Anki imports). One fact per card; front = question, back = short answer.',
    parameters: obj(
      {
        deck: { ...str, description: 'Deck name' },
        cards: { type: 'array', items: obj({ front: str, back: str }, ['front', 'back']) },
      },
      ['cards'],
    ),
  },
  {
    name: 'look_at_screen',
    description:
      'Take a picture of what the student sees right now and look at it (a 3D view or the open plate). Use it when the question depends on what is drawn — "what is this", "is the lesion where I think", after you changed the view — not for facts the context already gives. The picture arrives as the next message.',
    parameters: obj({ target: { type: 'string', enum: ['auto', 'scene', 'plate'], description: 'auto (default): the open plate if there is one, else the 3D view' } }),
  },
  {
    name: 'set_view',
    description: `Turn the 3D model to a view and/or choose the atlas layers shown. Layers: ${LAYERS.map((l) => `${l.id} (${l.name.en})`).join(', ')}.`,
    parameters: obj({
      view: { type: 'string', enum: VIEWS },
      layers: { type: 'array', items: { type: 'string', enum: LAYERS.map((l) => l.id) } },
    }),
  },
]

/** What a tool did, for the chat chip (in the app's language). */
export interface ActionNote {
  text: string
  ok: boolean
  /** make_flashcards: the cards, for the download button. */
  cards?: { deck: string; cards: { front: string; back: string }[] }
}

type Out = { content: unknown; note: string; ok?: boolean; image?: { url: string; label: string }; cards?: { deck: string; cards: { front: string; back: string }[] } }
const side = (s: BodySide | 'B') => (s === 'B' ? 'both' : s === 'L' ? 'left' : 'right')

/** Plate by code or id (case-insensitive). */
function plateOf(x: unknown) {
  const q = String(x ?? '').trim()
  return SECTION_BY_ID.get(q) ?? SECTIONS.find((s) => s.code.toLowerCase() === q.toLowerCase())
}

/** A plate structure by id, or by English / Uzbek / Latin name. */
function structureOn(plateId: string, x: unknown): string | null {
  const s = SECTION_BY_ID.get(plateId)
  if (!s) return null
  const q = String(x ?? '').trim()
  if (s.items.some((i) => i.id === q)) return q
  const n = normalise(q)
  if (!n) return null
  const hit = s.items.find((i) => {
    const info = STRUCTURE_BY_ID.get(i.id)
    return !!info && [info.name.en, info.name.uz ?? '', info.name.la ?? ''].some((v) => normalise(v).includes(n))
  })
  return hit?.id ?? null
}

/** Plate result: the structures on it, so the model can name one for place_lesion. */
const plateContent = (plateId: string) => {
  const s = SECTION_BY_ID.get(plateId)!
  return {
    plate: s.code,
    title: s.title.en,
    orientation: s.orientation.en,
    lesions_possible: !!focalPlate(s),
    structures: [...new Set(s.items.map((i) => i.id))].map((id) => `${id}: ${STRUCTURE_BY_ID.get(id)?.name.en ?? id}`),
  }
}

function lesionReadout(lesion: Lesion) {
  const sig = signature(lesion)
  const lv = LEVEL_BY_ID.get(lesion.level)!
  const z = lv.zones.find((x) => x.id === lesion.zone)
  return {
    level: lv.name.en,
    side: side(lesion.side),
    zone: z?.name.en,
    syndrome: z?.syndrome?.name.en ?? null,
    tracts_lost: PATHWAYS.filter((p) => sig[p.id] !== 'none').map((p) => `${p.short.en} → ${side(sig[p.id] as BodySide | 'B')} ${p.body === 'face' ? 'face' : 'body'}`),
    cranial_signs: cranialSigns(lesion).map((h) => `${h.sign.name.en} (${side(h.side)})`),
  }
}

/** A note in the app's language. */
type Say = (x: L10n) => string
const SIDE_NAME: Record<string, L10n> = {
  left: { en: 'left', uz: 'chap' },
  right: { en: 'right', uz: "o'ng" },
  midline: { en: 'midline', uz: "o'rta" },
}

/** Plate + structure + side → a disc lesion, or a failure the model can read. */
type Resolved = { fail: Out } | { s: Section; id: string; f: FocalLesion; name: L10n }
function resolveLesion(a: Record<string, unknown>, l: Say): Resolved {
  const s = plateOf(a.plate)
  if (!s) return { fail: { content: `unknown plate "${a.plate}"`, note: l({ en: 'Plate not found', uz: 'Plastinka topilmadi' }), ok: false } as Out }
  if (!focalPlate(s))
    return {
      fail: {
        content: `${s.code} takes no free lesion (brainstem, thalamus and capsule plates do)`,
        note: `${s.code}: ${l({ en: 'no lesions here', uz: "o'choq qo'yib bo'lmaydi" })}`,
        ok: false,
      } as Out,
    }
  const id = structureOn(s.id, a.structure)
  if (!id)
    return {
      fail: {
        content: { error: `no structure "${a.structure}" on ${s.code}`, ...plateContent(s.id) },
        note: l({ en: 'Structure not found', uz: 'Tuzilma topilmadi' }),
        ok: false,
      } as Out,
    }
  const c = structureCentre(s.id, id, a.side === 'right' ? 'R' : a.side === 'midline' ? 'M' : 'L')
  if (!c) return { fail: { content: 'structure has no outline', note: l({ en: 'No outline', uz: "Kontur yo'q" }), ok: false } as Out }
  const f: FocalLesion = { plate: s.id, x: c[0], y: c[1], rMm: num(a.radius_mm, 0.5, 12, 2), t: num(a.time_months, 0, 120, 0), gd: a.gd === true }
  return { s, id, f, name: STRUCTURE_BY_ID.get(id)!.name }
}

/** The simulator's read-out for one disc lesion. */
function focalReadout(s: Section, f: FocalLesion, id: string, sideName: string) {
  const r = focalOn(s, f)!
  return {
    lesion: `${s.code} · ${STRUCTURE_BY_ID.get(id)?.name.en} · ${sideName} · ⌀ ${(f.rMm * 2).toFixed(1)} mm · ${f.t} mo${f.gd ? ' · Gd+' : ''}`,
    level: LEVEL_BY_ID.get(r.level)?.name.en,
    crosses_midline: r.side === 'B',
    structures: r.hits.slice(0, 8).map((h) => `${STRUCTURE_BY_ID.get(h.id)?.name.en ?? h.id} ${Math.round(h.share * 100)}%`),
    tracts_lost: PATHWAYS.filter((p) => r.sig[p.id] !== 'none').map((p) => `${p.short.en} → ${side(r.sig[p.id] as BodySide | 'B')} ${p.body === 'face' ? 'face' : 'body'}`),
    cranial_signs: r.signs.map((h) => `${h.sign.name.en} (${side(h.side)})`),
    classic_territories: r.zones.slice(0, 3).map((z) => `${z.zone.name.en} ${side(z.side)} ${Math.round(z.overlap * 100)}%`),
  }
}

/** PMIDs and DOIs the literature tools returned in this conversation — the only ones the tutor may cite. */
export const VERIFIED = { pmids: new Set<string>(), dois: new Set<string>() }
function remember(pmid: string | null, doi: string | null) {
  if (pmid) VERIFIED.pmids.add(pmid)
  if (doi) VERIFIED.dois.add(doi.toLowerCase())
}

const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d)

/** Words that say nothing about which structure is meant. */
const FILLER = new Set(['the', 'of', 'and', 'in', 'left', 'right', 'nucleus', 'nuclei', 'nuclear', 'area', 'human', 'brain', 'va', 'yadro', 'yadrosi', 'chap', 'ong', 'soha'])
const wordsOf = (s: string) =>
  normalise(s)
    .split(/[\s-]+/)
    .filter(Boolean)

/** Every 3D structure with its words, those of its plate names included ("ventral posterolateral" is only written there). */
let lexicon: { result: SearchResult; words: Set<string>; names: string[][] }[] | null = null
function lexiconOf() {
  if (lexicon) return lexicon
  const plate = new Map<string, string[]>()
  for (const [id, x] of STRUCTURE_BY_ID) if (x.part) plate.set(x.part, [...(plate.get(x.part) ?? []), id, x.name.en, x.name.uz ?? '', x.name.la ?? ''])
  return (lexicon = INDEX.map((x) => {
    const more = plate.get(x.result.id) ?? []
    return { result: x.result, words: new Set(wordsOf(`${x.hay} ${more.join(' ')}`)), names: [...x.primary, ...more].map(wordsOf).filter((n) => n.length) }
  }))
}

/**
 * The search panel's search wants every word to match, which suits typing. A model writes whole phrases
 * ("ventral posterolateral nucleus thalamus VPL") or a plate's own id, so when that finds nothing, take the
 * structures that share most of the words, rare words counting more; one whose whole name was said comes first
 * ("red nucleus midbrain" is the red nucleus, not the midbrain).
 */
function lookUp(query: string, limit: number): { hits: SearchResult[]; close: boolean } {
  const exact = searchAtlas(query, (n) => n.en, limit)
  if (exact.length) return { hits: exact, close: false }
  const part = STRUCTURE_BY_ID.get(query.trim())?.part
  const linked = part && INDEX.find((x) => x.result.id === part)
  if (linked) return { hits: [linked.result], close: false }
  const all = lexiconOf()
  const asked = [...new Set(wordsOf(query))].filter((w) => !FILLER.has(w))
  const has = (words: Set<string>, w: string) => words.has(w) || (w.length > 4 && [...words].some((x) => x.startsWith(w)))
  const weights = asked.map((w) => {
    const n = all.filter((x) => has(x.words, w)).length
    // A word the atlas does not know at all still counts against a match, as a rare one.
    return { w, weight: Math.log(1 + all.length / (n + 1)) }
  })
  const total = weights.reduce((a, x) => a + x.weight, 0)
  if (!total) return { hits: [], close: true }
  const said = new Set(wordsOf(query))
  const whole = (names: string[][]) => Math.max(0, ...names.filter((n) => n.every((w) => said.has(w))).map((n) => n.length))
  const hits = all
    .map((x) => ({ x, share: weights.reduce((a, y) => a + (has(x.words, y.w) ? y.weight : 0), 0) / total, whole: whole(x.names) }))
    .filter((r) => r.share >= 0.5 || r.whole > 1)
    .sort((a, b) => b.whole - a.whole || b.share - a.share || +(b.x.result.kind === 'concept') - +(a.x.result.kind === 'concept') || a.x.words.size - b.x.words.size)
  return { hits: hits.slice(0, limit).map((r) => r.x.result), close: true }
}

/** Plates that draw a structure the 3D model does not have (most tracts and small brainstem nuclei). */
function onPlates(query: string) {
  const asked = wordsOf(query).filter((w) => !FILLER.has(w))
  if (!asked.length) return []
  const ids = [...STRUCTURE_BY_ID].filter(([id, x]) => {
    const words = new Set(wordsOf([id, x.name.en, x.name.uz ?? '', x.name.la ?? ''].join(' ')))
    return id === query.trim() || asked.every((w) => words.has(w))
  })
  return ids
    .slice(0, 5)
    .map(([id, x]) => ({ id, name: x.name.en, plates: SECTIONS.filter((s) => s.items.some((i) => i.id === id)).map((s) => s.code) }))
    .filter((x) => x.plates.length)
}

const RUN: Record<string, (a: Record<string, unknown>, l: Say) => Out | Promise<Out>> = {
  find_structure: (a, l) => {
    const { hits, close } = lookUp(String(a.query ?? ''), 8)
    const drawn = close ? onPlates(String(a.query ?? '')) : []
    // Found by its full name on a plate: only its own 3D part may stand beside it, not a namesake (MLF is not the SLF).
    const own = new Set(drawn.map((d) => STRUCTURE_BY_ID.get(d.id)?.part))
    const list = (drawn.length ? hits.filter((h) => own.has(h.id)) : hits).map((r) => ({ id: r.id, kind: r.kind, name: r.name.en, uz: r.name.uz, structures: r.count }))
    return {
      content: !close
        ? list
        : drawn.length || list.length
          ? { ...(drawn.length ? { only_on_plates: drawn } : {}), ...(list.length ? { closest_matches: list } : {}) }
          : 'no match in the atlas: do not search for it again, explain it in words',
      note: `${l({ en: 'Search', uz: 'Qidiruv' })}: “${String(a.query ?? '')}” · ${list.length + drawn.length}`,
      ok: list.length + drawn.length > 0,
    }
  },

  select_structure: async (a, l) => {
    const id = String(a.id ?? '')
    let leaves: string[] = []
    let focus: { kind: 'concept' | 'part'; id: string } | null = null
    let part: Part | undefined
    if (CONCEPT_BY_ID.has(id)) ((leaves = conceptLeafIds(id)), (focus = { kind: 'concept', id }), (part = PART_BY_ID.get(leaves[0])))
    else if (PART_BY_ID.has(id)) ((leaves = leafIds(id)), (focus = { kind: 'part', id }), (part = PART_BY_ID.get(id)))
    else {
      const r = lookUp(id, 1).hits[0] ?? lookUp(String(a.query ?? ''), 1).hits[0]
      if (r) ((leaves = resultLeaves(r)), (focus = { kind: r.kind, id: r.id }), (part = PART_BY_ID.get(r.kind === 'part' ? r.id : leaves[0])))
    }
    if (!leaves.length || !focus || !part)
      return {
        content: { error: 'not in the 3D model', only_on_plates: onPlates(String(a.query ?? id)) },
        note: l({ en: 'Structure not found', uz: 'Tuzilma topilmadi' }),
        ok: false,
      }
    const st = useAtlas.getState()
    // Selection lives in the 3D explorer; leave a plate or lesson in the way.
    if (st.sectionId) st.openSection(null)
    st.selectParts(leaves, focus)
    const name = focus.kind === 'concept' ? CONCEPT_BY_ID.get(focus.id)!.name : part.name
    const around = await loadSurroundings().then(
      (t) => t[part.id],
      () => undefined,
    )
    return {
      content: {
        selected: name.en,
        layer: part.layer,
        system: part.system,
        centroid_mni: part.centroid,
        // Measured on the model, so the answer need not guess them.
        neighbours_of: around?.n.length ? part.name.en : undefined,
        neighbours: around?.n.map(([n, share]) => `${PART_BY_ID.get(n)?.name.en}: ${share > 0 ? `touches about ${share}% of its surface` : `about ${-share} mm away`}`),
        description: part.description?.en?.slice(0, 400) ?? null,
      },
      note: `${l({ en: 'Selected', uz: 'Tanlandi' })}: ${l(name)}`,
    }
  },

  open_plate: (a, l) => {
    const s = plateOf(a.plate)
    if (!s) return { content: `unknown plate "${a.plate}"`, note: l({ en: 'Plate not found', uz: 'Plastinka topilmadi' }), ok: false }
    useAtlas.getState().openSection(s.id)
    const tab = a.tab
    if (tab === 'structures' || tab === 'level' || tab === 'lesion') useScreen.getState().setCommand({ plate: s.id, kind: 'tab', tab })
    return { content: plateContent(s.id), note: `${s.code} ${l({ en: 'opened', uz: 'ochildi' })}` }
  },

  place_lesion: (a, l) => {
    const r = resolveLesion(a, l)
    if ('fail' in r) return r.fail
    useAtlas.getState().openSection(r.s.id)
    useScreen.getState().setCommand({ plate: r.s.id, kind: 'focal', foci: [r.f], replace: a.replace === true })
    return {
      content: { ...focalReadout(r.s, r.f, r.id, String(a.side)), note: 'Schematic plate; mm are approximate. Added to any lesions already placed unless replace=true.' },
      note: `${l({ en: 'Lesion', uz: "O'choq" })}: ${r.s.code} · ${l(r.name)} · ${l(SIDE_NAME[String(a.side)] ?? { en: String(a.side) })}`,
    }
  },

  // AI-5: the same read-out without touching the screen — to build a case the student must solve.
  simulate_lesion: (a, l) => {
    const r = resolveLesion(a, l)
    if ('fail' in r) return r.fail
    return { content: focalReadout(r.s, r.f, r.id, String(a.side)), note: l({ en: 'Simulator (hidden)', uz: 'Simulyator (yashirin)' }) }
  },
  simulate_territory: (a, l) => {
    const lv = LEVEL_BY_ID.get(a.level as LesionLevel)
    const z = lv?.zones.find((x) => x.id === a.zone)
    if (!lv || !z) return { content: `unknown level/zone. ${levelList}`, note: l({ en: 'Territory not found', uz: 'Hudud topilmadi' }), ok: false }
    return { content: lesionReadout({ level: lv.id, side: a.side === 'right' ? 'R' : 'L', zone: z.id }), note: l({ en: 'Simulator (hidden)', uz: 'Simulyator (yashirin)' }) }
  },
  localise: (a, l) => {
    const list = (v: unknown, key: string) => (Array.isArray(v) ? v : []).map((x) => x as Record<string, unknown>).filter((x) => typeof x[key] === 'string')
    const sd = (v: unknown): BodySide | 'none' => (v === 'left' ? 'L' : v === 'right' ? 'R' : 'none')
    const tracts = Object.fromEntries(list(a.tracts, 'tract').map((x) => [x.tract as string, sd(x.side)]))
    const findings = Object.fromEntries(PATHWAYS.map((p) => [p.id, tracts[p.id] ?? 'none']))
    const cranial = Object.fromEntries(list(a.cranial_signs, 'sign').map((x) => [x.sign as string, sd(x.side)]))
    const hits = localiseWithSigns(findings, cranial)
    return {
      content: hits.length
        ? hits.slice(0, 12).map((l) => ({ ...lesionReadout(l), lesson_3d: lesionLessonId(l) }))
        : 'No single one-sided lesion in the simulator explains these findings: think of two lesions, a bilateral/midline process, or findings outside the brainstem levels modelled.',
      note: `${l({ en: 'Localisation', uz: 'Lokalizatsiya' })}: ${hits.length}`,
    }
  },

  search_pubmed: async (a) => {
    const q = String(a.query ?? '').trim()
    const n = num(a.max, 1, 10, 6)
    const base = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils'
    const tag = '&tool=quark-neuro'
    const es = await (await fetch(`${base}/esearch.fcgi?db=pubmed&retmode=json&sort=relevance&retmax=${n}&term=${encodeURIComponent(q)}${tag}`)).json()
    const ids: string[] = es?.esearchresult?.idlist ?? []
    if (!ids.length) return { content: 'no PubMed results', note: `PubMed: “${q}” · 0`, ok: false }
    const sum = await (await fetch(`${base}/esummary.fcgi?db=pubmed&retmode=json&id=${ids.join(',')}${tag}`)).json()
    const items = ids.map((id) => {
      const d = sum?.result?.[id] ?? {}
      const doi = (d.articleids ?? []).find((x: { idtype: string }) => x.idtype === 'doi')?.value
      return {
        pmid: id,
        title: d.title,
        authors:
          (d.authors ?? [])
            .slice(0, 3)
            .map((x: { name: string }) => x.name)
            .join(', ') + ((d.authors ?? []).length > 3 ? ' et al.' : ''),
        journal: d.fulljournalname ?? d.source,
        year: String(d.pubdate ?? '').slice(0, 4),
        types: d.pubtype,
        doi: doi ?? null,
        url: `https://pubmed.ncbi.nlm.nih.gov/${id}/`,
      }
    })
    for (const it of items) remember(it.pmid, it.doi)
    return { content: { query: q, results: items, rule: 'Cite only these (PMID / DOI links).' }, note: `PubMed: “${q.slice(0, 40)}” · ${items.length}` }
  },
  verify_doi: async (a) => {
    const doi = String(a.doi ?? '')
      .trim()
      .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
    const res = await fetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}`)
    if (!res.ok) return { content: `DOI ${doi} not found in Crossref (${res.status}) — do not cite it`, note: `DOI ✗ ${doi.slice(0, 30)}`, ok: false }
    const m = (await res.json()).message
    remember(null, doi)
    return {
      content: {
        doi,
        title: m.title?.[0],
        journal: m['container-title']?.[0],
        year: m.issued?.['date-parts']?.[0]?.[0],
        authors: (m.author ?? [])
          .slice(0, 3)
          .map((x: { family?: string }) => x.family)
          .join(', '),
        url: `https://doi.org/${doi}`,
      },
      note: `DOI ✓ ${(m.title?.[0] ?? doi).slice(0, 40)}`,
    }
  },
  make_flashcards: (a, l) => {
    const cards = (Array.isArray(a.cards) ? a.cards : [])
      .map((c) => ({ front: String((c as { front?: unknown }).front ?? '').trim(), back: String((c as { back?: unknown }).back ?? '').trim() }))
      .filter((c) => c.front && c.back)
      .slice(0, 60)
    if (!cards.length) return { content: 'no cards (each needs front and back)', note: l({ en: 'No cards', uz: "Karta yo'q" }), ok: false }
    const deck = String(a.deck ?? 'Quark Neuro').slice(0, 80)
    return {
      content: `${cards.length} cards ready for the student to download (deck "${deck}")`,
      note: `${l({ en: 'Anki cards', uz: 'Anki kartalari' })}: ${cards.length}`,
      cards: { deck, cards },
    }
  },

  set_lesion_territory: (a, l) => {
    const lv = LEVEL_BY_ID.get(a.level as LesionLevel)
    const z = lv?.zones.find((x) => x.id === a.zone)
    if (!lv || !z) return { content: `unknown level/zone. ${levelList}`, note: l({ en: 'Territory not found', uz: 'Hudud topilmadi' }), ok: false }
    const lesion: Lesion = { level: lv.id, side: a.side === 'right' ? 'R' : 'L', zone: z.id }
    if (lv.plate) {
      useAtlas.getState().openSection(lv.plate)
      useScreen.getState().setCommand({ plate: lv.plate, kind: 'territory', lesion })
    }
    return {
      content: { ...lesionReadout(lesion), plate: lv.plate ? SECTION_BY_ID.get(lv.plate)?.code : null, lesson_3d: lesionLessonId(lesion) },
      note: `${l({ en: 'Territory', uz: 'Hudud' })}: ${l(z.syndrome?.name ?? lv.name)}`,
    }
  },

  clear_lesions: (_a, l) => {
    useScreen.getState().setCommand({ plate: '*', kind: 'clear' })
    return { content: 'cleared', note: l({ en: 'Lesions cleared', uz: "O'choqlar tozalandi" }) }
  },

  trace_pathway: (a, l) => {
    const id = String(a.pathway ?? '')
    if (id === 'none') {
      useAtlas.getState().setPathway(null)
      return { content: 'cleared', note: l({ en: 'Tract cleared', uz: "Yo'l o'chirildi" }) }
    }
    const p = PATHWAY_BY_ID.get(id)
    if (!p) return { content: `unknown pathway "${id}"`, note: l({ en: 'Tract not found', uz: "Yo'l topilmadi" }), ok: false }
    useAtlas.getState().setPathway(p.id)
    return { content: { traced: p.title.en, modality: p.modality.en, crossing: p.crossing.en }, note: `${l({ en: 'Tract', uz: "Yo'l" })}: ${l(p.short)}` }
  },

  open_lesson: (a, l) => {
    let id = String(a.lesson ?? '')
    if (id === 'placed-lesions') {
      const foci = useScreen.getState().plate?.foci ?? []
      const made = foci.length ? focalLesson(foci, focalSet(foci)) : null
      if (!made) return { content: 'no free lesions are placed', note: l({ en: 'No lesions placed', uz: "O'choq yo'q" }), ok: false }
      id = made
    }
    const les = LESSON_BY_ID.get(id)
    if (!les) return { content: `unknown lesson "${id}". Lessons: ${lessonList}`, note: l({ en: 'Lesson not found', uz: 'Dars topilmadi' }), ok: false }
    const st = useAtlas.getState()
    st.setLesson(id)
    const step = num(a.step, 0, les.steps.length - 1, 0)
    if (step) st.setLessonStep(step)
    return {
      content: { lesson: les.title.en, steps: les.steps.map((s, i) => `${i}: ${s.title.en}`), showing_step: step },
      note: `${l({ en: 'Lesson', uz: 'Dars' })}: ${l(les.title).slice(0, 40)}`,
    }
  },

  look_at_screen: async (a, l) => {
    const want = a.target === 'scene' || a.target === 'plate' ? a.target : 'auto'
    const plate = want !== 'scene' ? await capturePlate() : null
    const url = plate ?? (want !== 'plate' ? sceneSnapshot(1024) : null)
    if (!url)
      return { content: want === 'plate' ? 'no plate is open' : 'the 3D view is not available right now', note: l({ en: 'Look at screen', uz: "Ekranni ko'rish" }), ok: false }
    const label = plate ? 'plate' : '3D view'
    return {
      content: `picture of the ${label} follows in the next message`,
      note: `${l({ en: 'Looked at', uz: 'Ekranga qaradi' })}: ${plate ? l({ en: 'plate', uz: 'plastinka' }) : '3D'}`,
      image: { url, label },
    }
  },

  set_view: (a, l) => {
    const st = useAtlas.getState()
    const notes: string[] = []
    if (VIEWS.includes(a.view as View)) {
      st.setView(a.view as View)
      notes.push(String(a.view))
    }
    const layers = Array.isArray(a.layers) ? (a.layers.filter((x) => LAYERS.some((l) => l.id === x)) as LayerId[]) : []
    if (layers.length) {
      st.setLayers(layers)
      notes.push(layers.join('+'))
    }
    return {
      content: notes.length ? `view: ${notes.join(', ')}` : 'nothing changed',
      note: `${l({ en: 'View', uz: "Ko'rinish" })}: ${notes.join(', ') || '—'}`,
      ok: notes.length > 0,
    }
  },
}

/** Run one tool call against the app. Unknown tools and bad input come back as errors the model can read. */
export async function runTool(call: ToolCall, lang: UiLang): Promise<{ result: ToolResult; note: ActionNote; image?: { url: string; label: string } }> {
  const fn = RUN[call.name]
  let out: Out
  try {
    if (!fn) out = { content: `unknown tool ${call.name}`, note: call.name, ok: false }
    else if ('__invalid_json' in call.args) out = { content: 'invalid JSON arguments — call again with valid JSON', note: call.name, ok: false }
    else out = await fn(call.args ?? {}, (x) => inLang(x, lang))
  } catch (e) {
    out = { content: `failed: ${(e as Error).message}`, note: call.name, ok: false }
  }
  const ok = out.ok !== false
  return {
    result: { id: call.id, name: call.name, content: typeof out.content === 'string' ? out.content : JSON.stringify(out.content), isError: !ok },
    note: { text: out.note, ok, ...(out.cards ? { cards: out.cards } : {}) },
    ...(out.image && ok ? { image: out.image } : {}),
  }
}
