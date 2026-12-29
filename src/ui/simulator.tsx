import { Check, Hand, ScanFace, Stethoscope } from 'lucide-react'
import { baseLang, useAtlas } from '@/store/useAtlas'
import { HandsLayer } from '@/hands/HandsLayer'
import { useHands } from '@/hands/useHands'
import { HAND_STRINGS } from '@/hands/strings'
import { ORPanel } from '@/or/ORPanel'
import { OR_STRINGS } from '@/or/strings'
import { useOR } from '@/or/useOR'
import { toggleOR } from '@/or/orMode'

/**
 * The only door from the atlas to the operating room and the camera features.
 * The public site is built with VITE_SIMULATOR=off, which swaps this file for
 * simulator.none.tsx (vite.config.ts), so none of that code is in its bundle.
 * Nothing else outside src/or and src/hands may import their UI or engines.
 */
export function SimulatorLayers() {
  return (
    <>
      <HandsLayer />
      <ORPanel />
    </>
  )
}

/** "More" menu: the camera features (hand control, head-tracked view), each on its own switch. */
export function HandsMenuItem({ onDone }: { onDone: () => void }) {
  const lang = useAtlas((s) => baseLang(s.lang))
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
export function OrButton({ onOpen }: { onOpen: () => void }) {
  const lang = useAtlas((s) => baseLang(s.lang))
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
        if (!on && (a.mode === 'learn' || a.mode === 'corridor' || a.mode === 'stroke')) {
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
