import { CONCEPT_BY_ID, conceptLeafIds, DEPTH_LEVELS, LEAF_PARTS } from '@/data'
import { fill } from '@/data/l10n'
import { LESSON_BY_ID, LESSONS } from '@/data/lessons'
import { lesionLessonId } from '@/data/lessons/lesion'
import { routeLength } from '@/data/stroke'
import { SECTIONS } from '@/data/sections'
import type { L10n, LayerId } from '@/data/types'
import { inLang, translateQuiz } from '@/i18n/locale'
import { useAI } from '@/ai/useAI'
import { loadBank, type RawQuestion } from '@/quiz/engine'
import { activeScene } from '@/scene/sceneRef'
import { useAtlas } from '@/store/useAtlas'
import { useCorridor } from '@/store/useCorridor'
import { useMri } from '@/store/useMri'
import { useStroke } from '@/store/useStroke'
import { create } from 'zustand'
import type { Shape } from './shapes'
import { useTour } from './useTour'

/** The hand of the demonstration. Points are fractions of the window; every call waits while the visitor has the window. */
export interface Hand {
  move: (x: number, y: number, ms?: number, onStep?: (k: number) => void) => Promise<void>
  press: (down: boolean) => void
  wait: (ms: number) => Promise<void>
  /** Moves to a control in the window, by its data-tour name. */
  to: (name: string, dx?: number) => Promise<void>
}

export interface TourScene {
  id: string
  /** The tab of the atlas it belongs to. */
  tab?: 'atlas' | 'learn'
  /** The window's outline at rest. */
  shape: Shape
  /** What the visitor finds in the atlas when this window opens. */
  enter: () => void
  play: (h: Hand) => Promise<void>
  /** How far down the model has to be moved to stand in the middle, as a share of the window's height. */
  lower?: () => number
  /** Room kept free at the sides for the names a lesson writes round the model, as a share of the window. */
  inset?: number
  /** What the button beside the window opens on top of what stands in it. */
  land?: () => void
  /** One or two words for the row of chapters. */
  short: L10n
  title: L10n
  text: L10n
  /** The capability behind the simple one, for researchers and surgeons. */
  deep?: L10n
}

const atlas = () => useAtlas.getState()
const plain = () => {
  atlas().setMode('explode')
  atlas().reset()
}
/** The lateral medullary (Wallenberg) lesion. */
export const TOUR_LESION = lesionLessonId({ level: 'medulla-rostral', side: 'L', zone: 'lateral' })

/** What the windows of the quiz and the tutor show; the atlas itself has no part in it. */
interface Desk {
  question: RawQuestion | null
  /** Index in the question's own options. */
  picked: number | null
  /** Letters of the visitor's question typed so far; the answer stands below when it is sent. */
  typed: number
  answered: boolean
  /** What stands in the search field, and the structure chosen from under it. */
  query: string
  found: string | null
}
export const useDesk = create<Desk>(() => ({ question: null, picked: null, typed: 0, answered: false, query: '', found: null }))

/** Typed into the search field by the hand. */
const SOUGHT = 'thalamus'
/** Maps of the cortex the window changes between. */
export const MAPS: LayerId[] = ['brodmann', 'julich', 'glasser']
export const setMap = (id: LayerId) => atlas().setLayers(['gross', id])
/** Plates of the cross-section atlas, from below upwards. */
export const PLATES = ['medulla-olive', 'midbrain-superior-colliculus', 'thalamus-coronal']
export const setPlate = (id: string) => atlas().cutSection(id)
const SHELLS = DEPTH_LEVELS.length
const CSF = 'ventricles'
/** "Follow the flow": the step of the lesson the window opens on. */
const FLOW = 6

const QUIZ = { topic: 'ventricles', id: 'q-ventricles-010', about: 'corpus-callosum' }
/** The order the options are shown in: the banks keep the right one first. */
export const ORDER = [2, 1, 0, 3]
export const TOUR_ASKED = 'amygdala'
/** Written by us; the answer to it is the atlas's own text of the structure. */
export const ASK: L10n = { en: 'Show me the amygdala. What does it do?', uz: 'Bodomsimon tanani ko‘rsat. U nima qiladi?' }

export const show = (concept: string) => atlas().selectParts(conceptLeafIds(concept), { kind: 'concept', id: concept })
export function pick(option: number) {
  useDesk.setState({ picked: option })
  show(QUIZ.about)
}
/** Along the front-to-back axis, mm: 0 the front of the brain, 1 the back. */
const CUT = { from: 58, to: -86 }
export const cutAt = (mm: number) => (mm - CUT.from) / (CUT.to - CUT.from)
export const setCut = (v: number) => atlas().setClipAxis('coronal', { mm: CUT.from + v * (CUT.to - CUT.from) })
/** 0: the clot far out on the branch, 1: at the root of the artery. */
export const clotAt = () => {
  const { artery, side, branch, mm } = useStroke.getState()
  return 1 - mm / (routeLength(artery, side, branch) || 1)
}
export const setClot = (v: number) => {
  const { artery, side, branch, setMm } = useStroke.getState()
  setMm((1 - v) * routeLength(artery, side, branch))
}

/** Along a slider of the window, by hand. */
const slide = async (h: Hand, name: string, from: number, to: number, ms: number, set: (v: number) => void) => {
  await h.to(name, from)
  h.press(true)
  const steps = Math.round(ms / 32)
  for (let i = 1; i <= steps; i++) {
    const k = i / steps
    const v = from + (to - from) * k * k * (3 - 2 * k)
    set(v)
    await h.to(name, v)
  }
  h.press(false)
}
const click = async (h: Hand, name: string, act: () => void) => {
  await h.to(name)
  h.press(true)
  await h.wait(150)
  h.press(false)
  act()
}

/** On to the next step of the lesson in the window. */
const turnPage = (h: Hand) => click(h, 'next', nextStep)
/** Meshes a section asks for may still be on their way. */
const loaded = async (h: Hand) => {
  while (atlas().progress < 100) await h.wait(150)
}

/** A drag across the window that turns the model with it. */
const drag = async (h: Hand, from: [number, number], to: [number, number], ms: number, angle: number, up = 0) => {
  await h.move(...from)
  h.press(true)
  let was = 0
  await h.move(...to, ms, (k) => {
    activeScene()?.turn(-angle * (k - was), up * (k - was))
    was = k
  })
  h.press(false)
}

export const TOUR: TourScene[] = [
  {
    id: 'hold',
    short: { en: 'Turn', uz: 'Aylantirish' },
    shape: 'circle',
    enter: plain,
    play: async (h) => {
      await h.wait(500)
      await drag(h, [0.3, 0.55], [0.72, 0.46], 1900, 1.5)
      await h.wait(500)
      await drag(h, [0.66, 0.4], [0.3, 0.6], 2100, -1.9, -0.25)
      await h.wait(700)
    },
    title: { en: 'Hold a brain in your hands', uz: 'Miyani qo‘lingizda aylantiring' },
    text: fill(
      {
        en: 'A free, open 3D atlas of {n} structures. Scroll down to see what it can do.',
        uz: '{n} ta tuzilmadan iborat bepul va ochiq 3D atlas. Nimalar qila olishini ko‘rish uchun pastga tushing.',
      },
      { n: LEAF_PARTS.length },
    ),
  },
  {
    id: 'find',
    short: { en: 'Search', uz: 'Qidiruv' },
    tab: 'atlas',
    shape: 'pill',
    enter: () => {
      plain()
      useDesk.setState({ query: '', found: null })
    },
    play: async (h) => {
      await h.wait(700)
      await h.to('find')
      atlas().clearSelection()
      useDesk.setState({ query: '', found: null })
      const name = inLang(CONCEPT_BY_ID.get(SOUGHT)!.name, atlas().lang).replace(/ \(.*/, '')
      for (let i = 1; i <= name.length; i++) {
        useDesk.setState({ query: name.slice(0, i) })
        await h.wait(85)
      }
      await h.wait(500)
      await click(h, 'hit', () => find(SOUGHT))
      await h.wait(1500)
      await drag(h, [0.36, 0.34], [0.62, 0.3], 2000, 1.2)
      await h.wait(3000)
    },
    title: { en: 'Find any structure', uz: 'Istalgan tuzilmani toping' },
    text: {
      en: 'Type its name in your language or in Latin. The atlas lights it up inside the brain and tells what it does.',
      uz: 'Nomini o‘z tilingizda yoki lotincha yozing. Atlas uni miya ichida yoritib ko‘rsatadi va vazifasini aytadi.',
    },
  },
  {
    id: 'apart',
    short: { en: 'Apart', uz: 'Ajratish' },
    tab: 'atlas',
    shape: 'hexagon',
    // The pieces rise more than they sink.
    lower: () => atlas().explode * 0.3,
    enter: plain,
    play: async (h) => {
      await h.wait(700)
      await slide(h, 'explode', atlas().explode, 0.38, 2400, atlas().setExplode)
      await h.wait(500)
      await drag(h, [0.62, 0.42], [0.36, 0.5], 1700, -1.1)
      await h.wait(900)
      await slide(h, 'explode', 0.38, 0, 1700, atlas().setExplode)
      await h.wait(900)
    },
    title: { en: 'Take it apart', uz: 'Qismlarga ajrating' },
    text: {
      en: 'One slider spreads the brain into its pieces. Tap any of them for its name, its function and why it matters in the clinic.',
      uz: 'Bitta tutqich miyani bo‘laklarga tarqatadi. Istalganini bosing: nomi, vazifasi va klinik ahamiyati ochiladi.',
    },
    deep: {
      en: 'For researchers: a structure’s card gives its identifier in the source atlas and, where known, its main artery and neighbours.',
      uz: 'Tadqiqotchilar uchun: tuzilma kartasida manba atlasidagi identifikatori, ma’lum bo‘lsa asosiy arteriyasi va qo‘shnilari yozilgan.',
    },
  },
  {
    id: 'depth',
    short: { en: 'Layers', uz: 'Qatlamlar' },
    tab: 'atlas',
    shape: 'clover',
    enter: () => {
      plain()
      atlas().setMode('peel')
      atlas().setOutline(true)
    },
    play: async (h) => {
      await h.wait(800)
      const last = SHELLS - 1
      for (let i = Math.round(atlas().peel * last); i < last - 1; i++) {
        await slide(h, 'depth', i / last, (i + 1) / last, 800, atlas().setPeel)
        await h.wait(750)
      }
      await drag(h, [0.36, 0.4], [0.64, 0.36], 1900, 1.3)
      await h.wait(900)
      await slide(h, 'depth', atlas().peel, 0, 1800, atlas().setPeel)
      await h.wait(700)
    },
    title: { en: 'Go in, layer by layer', uz: 'Qatlam-qatlam ichkariga kiring' },
    text: {
      en: 'First the vessels come off, then the cortex and the white matter, until only the deep nuclei and the ventricles are left.',
      uz: 'Avval tomirlar, keyin po‘stloq va oq modda olinadi. Oxirida chuqur yadrolar va qorinchalar qoladi.',
    },
    deep: {
      en: 'For surgeons: the layers taken off can stay as a glass outline, so a deep target keeps its landmarks.',
      uz: 'Jarrohlar uchun: olingan qatlam shaffof konturda qoladi, chuqurdagi nishon mo‘ljalini yo‘qotmaydi.',
    },
  },
  {
    id: 'maps',
    short: { en: 'Maps', uz: 'Xaritalar' },
    tab: 'atlas',
    shape: 'flower',
    enter: () => {
      plain()
      setMap(MAPS[0])
      atlas().setView('lateral')
    },
    play: async (h) => {
      await loaded(h)
      await h.wait(1200)
      for (const id of [...MAPS.slice(1), MAPS[0]]) {
        await click(h, id, () => setMap(id))
        await loaded(h)
        await h.wait(700)
        await drag(h, [0.4, 0.4], [0.6, 0.36], 1500, 0.6)
        await h.wait(700)
      }
    },
    title: { en: 'Change the map of the cortex', uz: 'Po‘stloq xaritasini almashtiring' },
    text: {
      en: 'The same cortex, divided by its cells or by its function. Tap an area for its number, name and role.',
      uz: 'Bitta po‘stloq, lekin hujayralari yoki vazifasi bo‘yicha turlicha bo‘lingan. Sohani bosing: raqami, nomi va vazifasi chiqadi.',
    },
    deep: {
      en: 'For researchers: Julich-Brain, Glasser, Brodmann and other maps in the same MNI space.',
      uz: 'Tadqiqotchilar uchun: Julich-Brain, Glasser, Brodmann va boshqa xaritalar, bitta MNI fazosida.',
    },
  },
  {
    id: 'cut',
    short: { en: 'Slice', uz: 'Kesish' },
    tab: 'atlas',
    shape: 'arch',
    enter: () => {
      plain()
      atlas().setClipAxis('sagittal', { enabled: false })
      atlas().setClipAxis('coronal', { enabled: true, flip: true })
      setCut(0.12)
      atlas().setView('front')
      atlas().setCutaway(true)
    },
    play: async (h) => {
      await h.wait(900)
      if (atlas().cutFace !== 'tissue') await click(h, 'tissue', () => atlas().setCutFace('tissue'))
      await slide(h, 'cut', cutAt(atlas().clip.coronal.mm), 0.52, 2600, setCut)
      await h.wait(700)
      await click(h, 'mri', () => atlas().setCutFace('t1'))
      await h.wait(1500)
      await slide(h, 'cut', 0.52, 0.72, 1900, setCut)
      await h.wait(900)
      await slide(h, 'cut', 0.72, 0.3, 2400, setCut)
      await h.wait(1100)
    },
    title: { en: 'Slice it, compare with MRI', uz: 'Kesing, MRI bilan solishtiring' },
    text: {
      en: 'Move the plane through the brain: the cut face shows the tissue, and one tap lays an MRI on the same cut.',
      uz: 'Tekislikni miya bo‘ylab suring: kesim yuzasida to‘qima ko‘rinadi, bir bosishda shu kesimga MRI tushadi.',
    },
    deep: {
      en: 'For specialists: real histological sections (BigBrain) and MRI in three planes with MNI coordinates.',
      uz: 'Mutaxassislar uchun: haqiqiy gistologik kesimlar (BigBrain) va MNI koordinatali uch tekislikdagi MRI.',
    },
  },
  {
    id: 'corridor',
    short: { en: 'Surgery', uz: 'Jarrohlik' },
    tab: 'atlas',
    shape: 'shield',
    enter: () => {
      plain()
      useCorridor.getState().setRoute('kocher', 'right')
      useCorridor.getState().setAt(0.05)
      atlas().setMode('corridor')
    },
    play: async (h) => {
      await h.wait(1200)
      const { setAt } = useCorridor.getState()
      while (['idle', 'loading'].includes(useCorridor.getState().status)) await h.wait(200)
      if (useCorridor.getState().status !== 'ready') return h.wait(4000)
      await slide(h, 'depth-mm', useCorridor.getState().at, 1, 4200, setAt)
      await h.wait(1600)
      await slide(h, 'depth-mm', 1, 0.05, 2000, setAt)
      await h.wait(900)
    },
    title: { en: 'Plan a way in', uz: 'Jarrohlik yo‘lini ko‘ring' },
    text: {
      en: 'A ventricular drain goes in from the forehead. Move it deeper and see which tissue it meets, millimetre by millimetre.',
      uz: 'Qorincha drenaji peshonadan kiritiladi. Uni ichkariga suring: har millimetrda qaysi to‘qimadan o‘tishi ko‘rinadi.',
    },
    deep: {
      en: 'For neurosurgeons: angles, MNI coordinates, nearest vessels and stimulation targets (STN, GPi, VIM). For learning only.',
      uz: 'Neyroxirurglar uchun: burchaklar, MNI koordinatalari, eng yaqin tomirlar va stimulyatsiya nishonlari (STN, GPi, VIM). Faqat o‘rganish uchun.',
    },
  },
  {
    id: 'stroke',
    short: { en: 'Stroke', uz: 'Insult' },
    tab: 'atlas',
    shape: 'drop',
    enter: () => {
      plain()
      const s = useStroke.getState()
      s.setArtery('mca')
      s.setSide('left')
      s.setMm(1e4) // the far end of the branch, where the clot takes least
      atlas().setMode('stroke')
    },
    play: async (h) => {
      await h.wait(1200)
      // The vessels are fetched when the section is first opened.
      while (useStroke.getState().status === 'loading') await h.wait(200)
      if (useStroke.getState().status === 'failed') return h.wait(4000)
      await slide(h, 'clot', clotAt(), 0.55, 2400, setClot)
      await h.wait(1200)
      await slide(h, 'clot', 0.55, 1, 2000, setClot)
      await h.wait(2200)
      await slide(h, 'clot', 1, 0.05, 2200, setClot)
      await h.wait(900)
    },
    title: { en: 'Block an artery', uz: 'Arteriyani to‘sing' },
    text: {
      en: 'Slide the clot along the middle cerebral artery: the atlas shows how much tissue is at risk and which signs to expect.',
      uz: 'Trombni o‘rta miya arteriyasi bo‘ylab suring: qancha to‘qima zararlanishi va qanday belgilar kutilishi ko‘rinadi.',
    },
    deep: {
      en: 'For specialists: ASPECTS, volume, and the same infarct on MRI at different ages. For learning only.',
      uz: 'Mutaxassislar uchun: ASPECTS, hajm va shu infarktning turli vaqtda MRI’dagi ko‘rinishi. Faqat o‘rganish uchun.',
    },
  },
  {
    id: 'lesson',
    short: { en: 'Lessons', uz: 'Darslar' },
    tab: 'learn',
    shape: 'leaf',
    inset: 0.06,
    enter: () => {
      atlas().setLesson(CSF)
      atlas().setLessonStep(FLOW)
    },
    play: async (h) => {
      await h.wait(3600)
      await drag(h, [0.4, 0.4], [0.62, 0.36], 1700, 0.8)
      await h.wait(1600)
      // From the first step on, as a reader would go.
      atlas().setLessonStep(0)
      await h.wait(2600)
      for (let i = 0; i < 3; i++) {
        await turnPage(h)
        await h.wait(2600)
      }
      atlas().setLessonStep(FLOW)
    },
    land: () => atlas().setLessonStep(0),
    title: { en: 'Learn with live 3D lessons', uz: 'Jonli 3D darslar bilan o‘rganing' },
    text: {
      en: 'See where the cerebrospinal fluid is made, how it flows and where it leaves. At every step the model turns to what the text is about.',
      uz: 'Likvor qayerda hosil bo‘ladi, qanday oqadi, qayerdan chiqadi? Har qadamda model matnda aytilgan joyga o‘zi buriladi.',
    },
    deep: fill(
      {
        en: '{n} lessons: a simple comparison for the beginner, numbers and the clinic for the specialist, with sources.',
        uz: '{n} ta dars: boshlovchiga oddiy o‘xshatish, mutaxassisga raqamlar va klinika, manbalari bilan.',
      },
      { n: LESSONS.length },
    ),
  },
  {
    id: 'plates',
    short: { en: 'Sections', uz: 'Kesimlar' },
    tab: 'learn',
    shape: 'box',
    // The cut is looked at from above and stands high.
    lower: () => 0.1,
    enter: () => {
      plain()
      atlas().setTopic('brainstem')
      setPlate(PLATES[2])
    },
    play: async (h) => {
      await loaded(h)
      await h.wait(2600)
      for (const id of PLATES) {
        await click(h, id, () => setPlate(id))
        await loaded(h)
        await h.wait(3000)
      }
    },
    land: () => atlas().openSection(atlas().sectionCut ?? PLATES[2]),
    title: { en: 'Read real sections of the brain', uz: 'Haqiqiy miya kesimlarini o‘qing' },
    text: fill(
      {
        en: '{n} classic levels. See where each one is cut, then open its numbered scheme. Most also have a stained human brain and MRI of the same place.',
        uz: '{n} ta klassik daraja. Qayerdan kesilganini ko‘ring va raqamli sxemasini oching. Ko‘pida bo‘yalgan haqiqiy miya va o‘sha joyning MRI tasviri ham bor.',
      },
      { n: SECTIONS.length },
    ),
    deep: {
      en: 'For specialists: blood supply, classic syndromes and the long tracts on these levels.',
      uz: 'Mutaxassislar uchun: qon ta’minoti, klassik sindromlar va uzun yo‘llar shu kesimlarda.',
    },
  },
  {
    id: 'path',
    short: { en: 'Pathways', uz: 'Yo‘llar' },
    tab: 'learn',
    shape: 'squircle',
    inset: 0.08,
    enter: () => atlas().setLesson('path-cst'),
    play: async (h) => {
      await h.wait(4200)
      await drag(h, [0.36, 0.4], [0.66, 0.42], 1700, 0.8)
      await h.wait(1400)
      for (let i = 0; i < 3; i++) {
        await turnPage(h)
        await h.wait(2800)
      }
      atlas().setLessonStep(0)
    },
    land: () => atlas().setLessonStep(0),
    title: { en: 'Follow a nerve pathway', uz: 'Nerv yo‘li bo‘ylab yuring' },
    text: {
      en: 'The command to move runs from the cortex to the spinal cord. See what it passes and where it crosses to the other side.',
      uz: 'Harakat buyrug‘i po‘stloqdan orqa miyaga boradi. U nimalardan o‘tishini va qayerda qarama-qarshi tomonga kesishishini ko‘ring.',
    },
    deep: {
      en: 'For neurologists: four long tracts (motor, touch, pain, face), traced on the sections as well.',
      uz: 'Nevrologlar uchun: to‘rtta uzun yo‘l (harakat, sezgi, og‘riq, yuz), kesimlarda ham chizib ko‘rsatiladi.',
    },
  },
  {
    id: 'lesion',
    short: { en: 'Lesions', uz: 'O‘choqlar' },
    tab: 'learn',
    shape: 'octagon',
    inset: 0.05,
    enter: () => atlas().setLesson(TOUR_LESION),
    play: async (h) => {
      await h.wait(2600)
      await drag(h, [0.4, 0.4], [0.62, 0.44], 1500, 0.7)
      await h.wait(900)
      await turnPage(h)
      await h.wait(2200)
    },
    title: { en: 'Place a lesion, read the signs', uz: 'O‘choq qo‘ying, belgilarini o‘qing' },
    text: {
      en: 'A small lesion at the side of the medulla: which tracts does it cut, and what will the patient show? The atlas answers step by step.',
      uz: 'Uzunchoq miya yonidagi kichik o‘choq qaysi yo‘llarni uzadi, bemorda qanday belgi beradi? Atlas qadam-baqadam javob beradi.',
    },
    deep: {
      en: 'For neurologists: it also works backwards, from the signs to the level.',
      uz: 'Nevrologlar uchun: teskarisi ham bor, belgilardan o‘choq joyini topadi.',
    },
  },
  {
    id: 'quiz',
    short: { en: 'Quiz', uz: 'Viktorina' },
    tab: 'learn',
    shape: 'cookie',
    enter: () => {
      plain()
      useDesk.setState({ picked: null })
      void loadBank(QUIZ.topic).then((bank) => translateQuiz(bank, QUIZ.topic, atlas().lang).then(() => useDesk.setState({ question: bank.find((q) => q.id === QUIZ.id) ?? null })))
    },
    play: async (h) => {
      await h.wait(1900)
      if (useDesk.getState().picked === null) await click(h, 'right', () => pick(0))
      await h.wait(1500)
      await drag(h, [0.36, 0.3], [0.6, 0.34], 1800, 0.9)
      await h.wait(2600)
      atlas().clearSelection()
      useDesk.setState({ picked: null })
      await h.wait(900)
    },
    land: () => atlas().openQuiz(QUIZ.topic),
    title: { en: 'Test yourself', uz: 'O‘zingizni sinang' },
    text: {
      en: 'Every topic has its quiz. The right answer lights up on the model and is explained.',
      uz: 'Har mavzuning o‘z viktorinasi bor. To‘g‘ri javob modelda yonadi va izohlanadi.',
    },
    deep: {
      en: 'Three levels, from student to clinical expert. Mistakes come back for review and can be exported to Anki.',
      uz: 'Uch daraja, talabadan klinik ekspertgacha. Xatolar takrorlashga qaytadi, ularni Anki’ga ham chiqarish mumkin.',
    },
  },
  {
    id: 'ai',
    short: { en: 'AI tutor', uz: 'AI ustoz' },
    shape: 'bubble',
    // The model turns about the chosen structure, which lies low in the brain.
    lower: () => (useDesk.getState().answered ? 0.1 : 0),
    enter: () => {
      plain()
      useDesk.setState({ typed: 0, answered: false })
    },
    play: async (h) => {
      await h.wait(800)
      if (!useDesk.getState().answered) {
        await h.to('ask')
        const n = inLang(ASK, atlas().lang).length
        for (let i = useDesk.getState().typed; i <= n; i++) {
          useDesk.setState({ typed: i })
          await h.wait(34)
        }
        await click(h, 'send', answer)
      }
      await h.wait(1800)
      await drag(h, [0.4, 0.3], [0.62, 0.36], 2200, 1.1)
      await h.wait(4200)
      atlas().clearSelection()
      useDesk.setState({ typed: 0, answered: false })
      await h.wait(700)
    },
    land: () => useAI.getState().setOpen(true),
    title: { en: 'Ask, and it shows you', uz: 'So‘rang, ko‘rsatib beradi' },
    text: {
      en: 'The AI tutor sees what is open on your screen, answers your question and finds the structure on the model.',
      uz: 'AI yordamchi ekraningizda nima ochiqligini ko‘radi, savolga javob beradi va tuzilmani modelda topib ko‘rsatadi.',
    },
    deep: {
      en: 'What you see here is a scripted example. The tutor itself is in a closed test for now, by invitation.',
      uz: 'Bu yerda oldindan tayyorlangan namuna. Yordamchining o‘zi hozircha yopiq sinovda, taklif bilan ochiladi.',
    },
  },
]

/** A result of the search, chosen. */
export function find(id: string) {
  useDesk.setState({ found: id })
  show(id)
}
export function answer() {
  useDesk.setState({ typed: 1e3, answered: true })
  show(TOUR_ASKED)
}

/** From the menu: the introduction again, over a plain atlas. */
export function openTour() {
  useAI.getState().setOpen(false)
  useMri.getState().close()
  atlas().openQuiz(null)
  atlas().setCutaway(false)
  plain()
  useTour.setState({ on: true })
}

/** The next step of the lesson in the window, round to the first. */
export function nextStep() {
  const s = atlas()
  if (!s.lesson) return
  const n = stepCount()
  s.setLessonStep((s.lesson.step + 1) % Math.max(1, n))
}
export const stepCount = () => LESSON_BY_ID.get(atlas().lesson?.id ?? '')?.steps.length ?? 1
