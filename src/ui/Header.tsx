import { MorphPanel } from './MorphPanel'
import { useEffect, useRef, useState } from 'react'
import { Box, Check, Ellipsis, Eye, Hand, Info, ScanFace, Languages, Palette, SunMoon, Sun, PanelLeft, RotateCw, Search, Slice, Sparkles, Stethoscope } from 'lucide-react'
import { LEAF_PARTS } from '@/data'
import { useT } from '@/i18n'
import { useAtlas, type View } from '@/store/useAtlas'
import { QuarkMark, QuarkWordmark } from './Brand'
import { useLens } from './useLens'
import { Switch } from '@/components/ui/switch'
import { ColourKey } from './ColourKey'
import type { ColorBasis } from '@/data/colours'
import { useAI } from '@/ai/useAI'
import { useHands } from '@/hands/useHands'
import { HAND_STRINGS } from '@/hands/strings'
import { OR_STRINGS } from '@/or/strings'
import { useOR } from '@/or/useOR'
import { toggleOR } from '@/or/orMode'

const BASES: ColorBasis[] = ['structure', 'system', 'lobe', 'supply']
const VIEWS: View[] = ['three-quarter', 'lateral', 'front', 'top']

/** Wordmark in the top-left corner while the sidebar (which carries its own) is closed. */
export function Identity() {
  const t = useT()
  const sidebar = useAtlas((s) => s.sidebar)
  const setAboutOpen = useAtlas((s) => s.setAboutOpen)
  if (sidebar) return null
  return (
    <header className="identity">
      <button className="identity-mark glass lens" data-opens="about" onClick={() => setAboutOpen(true)} aria-label={t.about} title={t.about}>
        <QuarkMark />
      </button>
      <div className="identity-text">
        <h1>
          <QuarkWordmark />
        </h1>
        <div className="identity-meta">
          {t.title} <span>·</span> {t.metaPieces(LEAF_PARTS.length)}
        </div>
      </div>
    </header>
  )
}

/**
 * The tab bar (iPadOS pattern): sidebar toggle, the two top-level places —
 * the free atlas and the study tab — and search. Everything else hangs off
 * one of those.
 */
export function TabBar() {
  const t = useT()
  const { mode, setMode, sidebar, setSidebar, panel, setPanel } = useAtlas()
  const tabsRef = useRef<HTMLDivElement>(null)
  const blobRef = useRef<HTMLSpanElement>(null)
  useLens(tabsRef, blobRef, '.tab')
  const learn = mode === 'learn'
  return (
    <nav className="tab-bar glass lens" aria-label={t.tools}>
      <button
        data-opens="sidebar"
        className={`bar-icon ${sidebar ? 'active' : ''}`}
        onClick={() => setSidebar(!sidebar)}
        aria-pressed={sidebar}
        aria-label={t.sidebar}
        title={t.sidebar}
      >
        <PanelLeft size={19} />
      </button>
      <div className="tab-group" role="tablist" aria-label={t.modeTabs} ref={tabsRef}>
        <span className="lens-blob" ref={blobRef} aria-hidden />
        <button role="tab" className={`tab ${learn ? '' : 'active'}`} aria-selected={!learn} onClick={() => learn && setMode('explode')}>
          {t.tabAtlas}
        </button>
        <button role="tab" className={`tab ${learn ? 'active' : ''}`} aria-selected={learn} onClick={() => setMode('learn')}>
          {t.tabLearn}
        </button>
      </div>
      <button
        data-opens="search"
        className={`bar-icon ${panel === 'search' ? 'active' : ''}`}
        onClick={() => setPanel('search')}
        aria-pressed={panel === 'search'}
        aria-label={t.findPart}
        title={`${t.findPart} ( / )`}
      >
        <Search size={19} />
      </button>
    </nav>
  )
}

/**
 * Camera and display controls, folded into three buttons: the view menu, the
 * cutaway toggle, and "more" (rotation, colours, language, about). The menus
 * are siblings of the glass group rather than children — glass nested in
 * glass cannot see the scene behind it.
 */
export function ViewGroup() {
  const t = useT()
  const {
    view,
    setView,
    explode,
    cutaway,
    setCutaway,
    autoRotate,
    setAutoRotate,
    isolate,
    lang,
    setLang,
    setAboutOpen,
    colorMode,
    setColorMode,
    colorBasis,
    setColorBasis,
    safeColors,
    setSafeColors,
    ao,
    setAo,
    theme,
    setTheme,
  } = useAtlas()
  const [open, setOpen] = useState<'view' | 'more' | null>(null)
  const sidebar = useAtlas((s) => s.sidebar)
  const aiOpen = useAI((s) => s.open)
  const toggleAI = useAI((s) => s.toggle)
  const wrap = useRef<HTMLDivElement>(null)
  const viewBtn = useRef<HTMLButtonElement>(null)
  const moreBtn = useRef<HTMLButtonElement>(null)
  const frontOnly = explode > 0.8

  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(null)
    }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null)
    window.addEventListener('pointerdown', away)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('pointerdown', away)
      window.removeEventListener('keydown', key)
    }
  }, [open])

  return (
    <div className="view-wrap" ref={wrap}>
      <div className="view-group glass lens" role="toolbar" aria-label={t.viewControls}>
        <OrButton onOpen={() => setOpen(null)} />
        <button
          ref={viewBtn}
          className={`bar-icon ${open === 'view' ? 'active' : ''}`}
          onClick={() => setOpen(open === 'view' ? null : 'view')}
          aria-haspopup="menu"
          aria-expanded={open === 'view'}
          aria-label={t.viewMenu}
          title={t.viewMenu}
        >
          <Box size={19} />
        </button>
        <button
          data-opens="cutaway"
          className={`bar-icon ${cutaway ? 'active' : ''}`}
          disabled={explode >= 0.4}
          onClick={() => setCutaway(!cutaway)}
          aria-pressed={cutaway}
          aria-label={t.cutaway}
          title={t.cutaway}
        >
          <Slice size={18} />
        </button>
        <button
          data-opens="ai"
          className={`bar-icon ${aiOpen ? 'active' : ''}`}
          onClick={() => {
            setOpen(null)
            toggleAI()
          }}
          aria-pressed={aiOpen}
          aria-label={t.aiPanel}
          title={`${t.aiPanel} (⌘/)`}
        >
          <Sparkles size={18} />
        </button>
        <button
          ref={moreBtn}
          data-opens="hands"
          className={`bar-icon ${open === 'more' ? 'active' : ''}`}
          onClick={() => setOpen(open === 'more' ? null : 'more')}
          aria-haspopup="menu"
          aria-expanded={open === 'more'}
          aria-label={t.more}
          title={t.more}
        >
          <Ellipsis size={19} />
        </button>
      </div>
      <MorphPanel open={open === 'view'} from={viewBtn} className="menu" role="menu" aria-label={t.viewMenu}>
        {VIEWS.map((v) => (
          <button
            key={v}
            role="menuitemradio"
            aria-checked={view === v}
            className="menu-item"
            disabled={frontOnly && v !== 'front'}
            onClick={() => {
              if (cutaway) setCutaway(false)
              setView(v)
              setOpen(null)
            }}
          >
            <span className="menu-check">{view === v && <Check size={15} />}</span>
            {t.views[v]}
          </button>
        ))}
      </MorphPanel>
      <MorphPanel open={open === 'more'} from={moreBtn} shape={`${colorMode}-${colorBasis}-${sidebar}`} className="menu" role="menu" aria-label={t.more}>
        <button role="menuitemcheckbox" aria-checked={autoRotate} className="menu-item" disabled={explode >= 0.4 || isolate} onClick={() => setAutoRotate(!autoRotate)}>
          <span className="menu-check">{autoRotate && <Check size={15} />}</span>
          {t.autoRotate}
          <RotateCw size={16} className="menu-trail" />
        </button>
        <HandsMenuItem onDone={() => setOpen(null)} />
        <div className="menu-sep" />
        <div className="menu-row">
          <span className="menu-label">
            <SunMoon size={15} /> {t.theme}
          </span>
          <div className="seg" role="group" aria-label={t.theme}>
            <button className={theme === 'dark' ? 'active' : ''} aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}>
              {t.themeDark}
            </button>
            <button className={theme === 'light' ? 'active' : ''} aria-pressed={theme === 'light'} onClick={() => setTheme('light')}>
              {t.themeLight}
            </button>
          </div>
        </div>
        <div className="menu-row">
          <span className="menu-label">
            <Palette size={15} /> {t.tissueColours}
          </span>
          <div className="seg" role="group" aria-label={t.tissueColours}>
            <button className={colorMode === 'real' ? 'active' : ''} aria-pressed={colorMode === 'real'} onClick={() => setColorMode('real')}>
              {t.colourReal}
            </button>
            <button className={colorMode === 'atlas' ? 'active' : ''} aria-pressed={colorMode === 'atlas'} onClick={() => setColorMode('atlas')}>
              {t.colourAtlas}
            </button>
          </div>
        </div>
        {colorMode === 'atlas' && (
          <div className="menu-sub">
            <div className="seg wide" role="group" aria-label={t.colourBy}>
              {BASES.map((b) => (
                <button key={b} className={colorBasis === b ? 'active' : ''} aria-pressed={colorBasis === b} title={t.basisHint[b]} onClick={() => setColorBasis(b)}>
                  {t.basisShort[b]}
                </button>
              ))}
            </div>
            {/* The sidebar carries the same key, with its sources, when it is open. */}
            {!sidebar && <ColourKey brief />}
            <label className="menu-row">
              <span className="menu-label">
                <Eye size={15} /> {t.safeColours}
              </span>
              <Switch checked={safeColors} onCheckedChange={setSafeColors} aria-label={t.safeColours} />
            </label>
          </div>
        )}
        <div className="menu-row">
          <span className="menu-label">
            <Sun size={15} /> {t.creaseShadows}
          </span>
          <div className="seg" role="group" aria-label={t.creaseShadows}>
            <button className={ao ? 'active' : ''} aria-pressed={ao} onClick={() => setAo(true)}>
              {t.on}
            </button>
            <button className={!ao ? 'active' : ''} aria-pressed={!ao} onClick={() => setAo(false)}>
              {t.off}
            </button>
          </div>
        </div>
        <div className="menu-row">
          <span className="menu-label">
            <Languages size={15} /> {t.language}
          </span>
          <div className="seg" role="group" aria-label={t.language}>
            <button className={lang === 'uz' ? 'active' : ''} aria-pressed={lang === 'uz'} onClick={() => setLang('uz')}>
              O'zbek
            </button>
            <button className={lang === 'en' ? 'active' : ''} aria-pressed={lang === 'en'} onClick={() => setLang('en')}>
              English
            </button>
          </div>
        </div>
        <div className="menu-sep" />
        <button
          role="menuitem"
          className="menu-item"
          onClick={() => {
            setOpen(null)
            setAboutOpen(true)
          }}
        >
          <span className="menu-check" />
          {t.about}
          <Info size={16} className="menu-trail" />
        </button>
      </MorphPanel>
    </div>
  )
}

/** "More" menu: the camera features (hand control, head-tracked view), each on its own switch. */
function HandsMenuItem({ onDone }: { onDone: () => void }) {
  const lang = useAtlas((s) => s.lang)
  const hands = useHands((s) => s.hands)
  const head = useHands((s) => s.head)
  const t = HAND_STRINGS[lang]
  const item = (f: 'hands' | 'head', on: boolean, label: string, icon: React.ReactNode) => (
    <button
      role="menuitemcheckbox"
      aria-checked={on}
      className="menu-item"
      onClick={() => {
        useHands.getState().toggle(f)
        onDone()
      }}
    >
      <span className="menu-check">{on && <Check size={15} />}</span>
      {label}
      {icon}
    </button>
  )
  return (
    <>
      {item('hands', hands, t.menu, <Hand size={16} className="menu-trail" />)}
      {item('head', head, t.headMenu, <ScanFace size={16} className="menu-trail" />)}
    </>
  )
}

/** The virtual operating room, one tap from anywhere: the study tab steps aside for it. */
function OrButton({ onOpen }: { onOpen: () => void }) {
  const lang = useAtlas((s) => s.lang)
  const on = useOR((s) => s.on)
  const loaded = useAtlas((s) => s.progress >= 100)
  const t = OR_STRINGS[lang]
  return (
    <button
      data-opens="or"
      className={`bar-icon or-button ${on ? 'active' : ''}`}
      disabled={!loaded}
      onClick={() => {
        onOpen()
        const a = useAtlas.getState()
        if (!on && (a.mode === 'learn' || a.mode === 'corridor')) {
          a.setMode('explode')
          // The scene drops the lesson (or the corridor's cut) on its next frame; the room opens on the one after.
          requestAnimationFrame(() => requestAnimationFrame(() => void toggleOR()))
        } else toggleOR()
      }}
      aria-pressed={on}
      aria-label={t.menu}
      title={t.menu}
    >
      <Stethoscope size={18} />
      <span>{t.menu}</span>
    </button>
  )
}
