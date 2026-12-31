import { useEffect } from 'react'
import { SceneView } from '@/scene/SceneView'
import { useAtlas } from '@/store/useAtlas'
import { useT } from '@/i18n'
import { Identity, TabBar, ViewGroup } from '@/ui/Header'
import { Sidebar } from '@/ui/Sidebar'
import { SearchPanel } from '@/ui/SearchPanel'
import { PlanesPanel } from '@/ui/ViewControls'
import { SectionViewer } from '@/ui/SectionViewer'
import { QuizPanel } from '@/ui/QuizPanel'
import { LessonPanel } from '@/ui/LessonPanel'
import { BottomBar } from '@/ui/BottomBar'
import { Inspector } from '@/ui/Inspector'
import { CorridorPanel } from '@/ui/CorridorPanel'
import { MriViewer } from '@/ui/MriViewer'
import { StrokePanel } from '@/ui/StrokePanel'
import { About } from '@/ui/About'
import { Maker } from '@/ui/Maker'
import { Credit, Footer, HoverLabel, Loading } from '@/ui/Overlays'
import { AIPanel } from '@/ui/AIPanel'
import { SimulatorLayers } from '@/ui/simulator'
import { keepRoom } from '@/ui/room'
import { watchKeyboard } from '@/ui/phone'
import { isExtraLang } from '@/i18n/locale'
import { Tour } from '@/ui/tour/Tour'
import { useTour } from '@/ui/tour/useTour'
import { TextIndex } from '@/ui/TextIndex'
import { CONCEPT_BY_ID, conceptLeafIds } from '@/data'
import { completeGoogleLogin, completeOpenRouterLogin, useAI } from '@/ai/useAI'

export default function App() {
  const t = useT()
  const touring = useTour((s) => s.on)
  const { lang, panel, setPanel, cutaway } = useAtlas()

  useEffect(() => {
    document.documentElement.lang = lang
    document.title = t.docTitle
  }, [lang, t])

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (useTour.getState().on) return
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement
      // ⌘/ (Ctrl+/): the AI panel, from anywhere.
      if (e.key === '/' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        useAI.getState().toggle()
        return
      }
      if (e.key === '/' && !typing) {
        e.preventDefault()
        if (useAtlas.getState().panel !== 'search') setPanel('search')
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [setPanel])

  useEffect(keepRoom, [])
  useEffect(watchKeyboard, [])

  // Back from Google (#id_token=) or from openrouter.ai (?code=): finish the sign-in.
  useEffect(() => {
    completeGoogleLogin()
    completeOpenRouterLogin()
  }, [])

  // A structure's text page links here as ?s=<concept>&lang=uz: open on that structure, then clean the address.
  useEffect(() => {
    const url = new URL(location.href)
    const id = url.searchParams.get('s')
    const to = url.searchParams.get('lang')
    if (!id && !to) return
    const s = useAtlas.getState()
    if (to === 'uz' || to === 'en' || isExtraLang(to)) s.setLang(to)
    if (id && CONCEPT_BY_ID.has(id)) s.selectParts(conceptLeafIds(id), { kind: 'concept', id })
    url.searchParams.delete('s')
    url.searchParams.delete('lang')
    history.replaceState(null, '', url.toString())
  }, [])

  return (
    <main className={touring ? 'studio touring' : 'studio'}>
      <TextIndex />
      <SceneView />
      <div className="vignette" />
      <Identity />
      <TabBar />
      <ViewGroup />
      <Sidebar />
      <SearchPanel open={panel === 'search'} />
      <PlanesPanel open={cutaway} />
      <BottomBar />
      <Footer />
      <Credit />
      <HoverLabel />
      <Loading />
      <CorridorPanel />
      <StrokePanel />
      <Inspector />
      <About />
      <Maker />
      <QuizPanel />
      <SectionViewer />
      <MriViewer />
      <LessonPanel />
      <AIPanel />
      <SimulatorLayers />
      <Tour />
    </main>
  )
}
