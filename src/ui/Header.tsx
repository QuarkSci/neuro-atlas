import { MorphPanel } from './MorphPanel'
import { useEffect, useRef, useState } from 'react'
import {
  Box,
  Brain,
  Check,
  ChevronDown,
  Compass,
  Ellipsis,
  Eye,
  GraduationCap,
  Info,
  ShieldCheck,
  Languages,
  Palette,
  SunMoon,
  Sun,
  PanelLeft,
  RotateCw,
  Search,
  Slice,
  Sparkles,
  UserRound,
} from 'lucide-react'
import { LEAF_PARTS } from '@/data'
import { useL, useT } from '@/i18n'
import { isExtraLang } from '@/i18n/locale'
import { isOpen } from '@/i18n/invite'
import { useAtlas, type ExtraLang, pagesRoot } from '@/store/useAtlas'
import { QuarkMark, QuarkWordmark } from './Brand'
import { toggleMaker } from './Maker'
import { useLens } from './useLens'
import { Switch } from '@/components/ui/switch'
import { ColourKey } from './ColourKey'
import { ViewCube } from './ViewCube'
import { slideCutAway } from './cutSlide'
import type { ColorBasis } from '@/data/colours'
import { useAI } from '@/ai/useAI'
import { HandsMenuItem, OrButton } from '@/ui/simulator'
import { useEscape } from '@/ui/useEscape'
import { openTour } from './tour/scenes'
import { isLowPhone, isPhone, usePhone, useSheet } from './phone'
import { setSnap } from './SheetGrip'

/** Languages behind the "Other languages" row; one that is not open to this reader is shown as in preparation. */
const OTHER_LANGS: { id: ExtraLang; name: string }[] = [
  { id: 'ru', name: 'Русский' },
  { id: 'kaa', name: 'Qaraqalpaqsha' },
]

const BASES: ColorBasis[] = ['structure', 'system', 'lobe', 'supply']

/** A small mark beside the wordmark while the site is read in a language that is still on trial. */
export function TrialMark() {
  const t = useT()
  const lang = useAtlas((s) => s.lang)
  return isExtraLang(lang) ? (
    <small className="lang-trial" title={t.langTrialNote}>
      {t.langTrial}
    </small>
  ) : null
}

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
          <TrialMark />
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
  return usePhone() ? <PhoneTabs /> : <WideTabs />
}

/**
 * The phone's four sections. Each one is a page of the bottom sheet; pressed again, it puts the sheet away.
 * While a tool of the dock is unfolded they are out of sight below the edge.
 */
function PhoneTabs() {
  const t = useT()
  const { mode, setMode, sidebar, setSidebar, panel, setPanel, lesson } = useAtlas()
  const ai = useAI((s) => s.open)
  const tool = useSheet((s) => s.tool)
  const tabsRef = useRef<HTMLDivElement>(null)
  const blobRef = useRef<HTMLSpanElement>(null)
  useLens(tabsRef, blobRef, '.tab')
  const search = panel === 'search'
  const at = ai ? 'ai' : search ? 'search' : mode === 'learn' ? 'learn' : 'atlas'
  const leave = () => {
    if (ai) useAI.setState({ open: false })
    if (search) setPanel(null)
  }
  const atlas = () => {
    if (at === 'atlas') return setSidebar(!sidebar)
    leave()
    if (mode === 'learn') {
      setSidebar(false)
      setMode('explode')
    }
  }
  const learn = () => {
    if (at === 'learn') return setSidebar(!sidebar)
    leave()
    if (mode !== 'learn') setMode('learn')
    // A lesson under way is what the reader comes back to; otherwise the topics.
    if (mode !== 'learn' || !lesson) setSidebar(true)
  }
  // Standing low beside what it has just shown, the tutor first comes back to its full height.
  const tutor = () => (ai && !isLowPhone() && useSheet.getState().snap === 'low' ? setSnap('full') : useAI.getState().toggle())
  const tabs = [
    { id: 'atlas', label: t.tabAtlas, icon: <Brain size={19} />, run: atlas, opens: mode === 'learn' ? undefined : 'sidebar' },
    { id: 'learn', label: t.tabLearn, icon: <GraduationCap size={19} />, run: learn, opens: mode === 'learn' ? 'topics sidebar' : undefined },
    { id: 'search', label: t.tabSearch, icon: <Search size={19} />, run: () => setPanel('search'), opens: 'search' },
    { id: 'ai', label: t.tabAi, icon: <Sparkles size={19} />, run: tutor, opens: 'ai' },
  ]
  return (
    <nav className={`tab-bar phone-tabs glass lens ${tool ? 'away' : ''}`} aria-label={t.tools} inert={tool}>
      <div className="tab-group" role="tablist" aria-label={t.modeTabs} ref={tabsRef}>
        <span className="lens-blob" ref={blobRef} aria-hidden />
        {tabs.map((x) => (
          <button key={x.id} role="tab" data-opens={x.opens} className={`tab ${at === x.id ? 'active' : ''}`} aria-selected={at === x.id} onClick={x.run}>
            {x.icon}
            <span>{x.label}</span>
          </button>
        ))}
      </div>
    </nav>
  )
}

function WideTabs() {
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
  const l = useL()
  const {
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
  const [langs, setLangs] = useState(false)
  const sidebar = useAtlas((s) => s.sidebar)
  const aiOpen = useAI((s) => s.open)
  const toggleAI = useAI((s) => s.toggle)
  const wrap = useRef<HTMLDivElement>(null)
  const viewBtn = useRef<HTMLButtonElement>(null)
  const moreBtn = useRef<HTMLButtonElement>(null)
  const frontOnly = explode > 0.8
  const phone = usePhone()

  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(null)
    }
    window.addEventListener('pointerdown', away)
    return () => window.removeEventListener('pointerdown', away)
  }, [open])
  useEscape(!!open, () => setOpen(null))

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
          className={`bar-icon ai-entry ${aiOpen ? 'active' : ''}`}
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
      <MorphPanel open={open === 'view'} from={viewBtn} className="menu view-menu" role="menu" aria-label={t.viewMenu}>
        <ViewCube
          frontOnly={frontOnly}
          onPick={(v) => {
            slideCutAway()
            setView(v)
            // On a phone the menu lies over the model it is turning.
            if (isPhone()) setOpen(null)
          }}
        />
      </MorphPanel>
      <MorphPanel open={open === 'more'} from={moreBtn} shape={`${colorMode}-${colorBasis}-${sidebar}-${lang}-${langs}`} className="menu" role="menu" aria-label={t.more}>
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
        <button role="menuitem" className="menu-item" aria-expanded={langs} aria-controls="other-languages" onClick={() => setLangs(!langs)}>
          <span className="menu-check" />
          {t.otherLanguages}
          <span className="menu-trail lang-trail">
            {OTHER_LANGS.find((x) => x.id === lang)?.name}
            <ChevronDown size={16} className={langs ? 'flip' : ''} />
          </span>
        </button>
        {langs && (
          <div id="other-languages" role="group" aria-label={t.otherLanguages}>
            {OTHER_LANGS.map(({ id, name }) => (
              <button key={name} role="menuitemradio" aria-checked={id === lang} lang={id} className="menu-item lang-item" disabled={!isOpen(id)} onClick={() => setLang(id)}>
                <span className="menu-check">{id === lang && <Check size={15} />}</span>
                {name}
                <small className={isOpen(id) ? 'lang-trial' : 'menu-trail'}>{isOpen(id) ? t.langTrial : t.langSoon}</small>
              </button>
            ))}
            {isExtraLang(lang) && (
              <p className="lang-note">
                {t.langTrialNote} <a href="mailto:contact@quarkneuro.com">contact@quarkneuro.com</a>
              </p>
            )}
          </div>
        )}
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
        {/* A phone has no room for the seal that opens this card on a computer. */}
        {phone && (
          <button
            role="menuitem"
            className="menu-item"
            onClick={() => {
              const b = moreBtn.current!.getBoundingClientRect()
              setOpen(null)
              toggleMaker(b.left + b.width / 2, b.top + b.height / 2)
            }}
          >
            <span className="menu-check" />
            {l({ en: 'Founder', uz: 'Founder' })}
            <UserRound size={16} className="menu-trail" />
          </button>
        )}
        <button
          role="menuitem"
          className="menu-item"
          onClick={() => {
            setOpen(null)
            openTour()
          }}
        >
          <span className="menu-check" />
          {l({ en: 'Introduction', uz: 'Atlas bilan tanishuv' })}
          <Compass size={16} className="menu-trail" />
        </button>
        <a role="menuitem" className="menu-item" href={`${pagesRoot(lang)}/privacy/`} target="_blank" rel="noreferrer" onClick={() => setOpen(null)}>
          <span className="menu-check" />
          {t.privacy}
          <ShieldCheck size={16} className="menu-trail" />
        </a>
      </MorphPanel>
    </div>
  )
}
