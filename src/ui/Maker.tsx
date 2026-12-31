import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { ArrowUpRight, Mail, X } from 'lucide-react'
import { create } from 'zustand'
import falconDark from '@/assets/brand/falcon-atlas-dark.svg'
import falconLight from '@/assets/brand/falcon-atlas-light.svg'
import founder from '@/assets/brand/founder.webp'
import visusDark from '@/assets/brand/visus-dark.svg'
import visusLight from '@/assets/brand/visus-light.svg'
import type { L10n } from '@/data/types'
import { useL, useT } from '@/i18n'
import { useAtlas } from '@/store/useAtlas'
import { KitArt, QuarkMark, SealArt } from './Brand'
import { clamp, ease, everyFrame, lerp, liquids, swing, type Liquid, type Spring } from './morph'
import { useEscape } from './useEscape'

export const useMaker = create<{ open: boolean; from: { x: number; y: number } }>(() => ({ open: false, from: { x: 0, y: 0 } }))

const TX = {
  title: { en: 'Who makes this atlas', uz: 'Atlasni kim yaratgan' },
  role: { en: 'Founder of QuarkSci', uz: 'QuarkSci asoschisi' },
  about: {
    en: 'Here the one who studies and the one being studied are the same. So why should it learn about itself from something that is not in its own dimension?',
    uz: 'Bu yerda o‘rganayotgan ham, o‘rganilayotgan ham bitta. Unda nega u o‘zini o‘z o‘lchamida bo‘lmagan narsadan o‘rganishi kerak?',
  },
  projects: { en: 'QuarkSci projects', uz: 'QuarkSci loyihalari' },
  neuro: { en: '3D brain atlas', uz: '3D miya atlasi' },
  falcon: { en: 'The Falcon 9 rocket in 3D', uz: 'Falcon 9 raketasi 3D da' },
  visus: { en: 'Histology of the eye in 3D', uz: 'Ko‘z gistologiyasi 3D da' },
  here: { en: 'You are here', uz: 'Shu yerdasiz' },
  mail: { en: 'Email', uz: 'Pochta' },
} satisfies Record<string, L10n>

/** Opens or closes the card; its first drop leaves from this point of the window. */
export const toggleMaker = (x: number, y: number) => useMaker.setState((s) => ({ open: !s.open, from: { x, y } }))

/** The other QuarkSci projects, each with the mark from its own brand kit. */
const SISTERS = [
  { name: 'Falcon Atlas', what: TX.falcon, href: 'https://quarksci.github.io/falcon-atlas/', light: falconLight, dark: falconDark },
  { name: 'Visus', what: TX.visus, href: 'https://quarksci.github.io/organum-visus/', light: visusLight, dark: visusDark },
]

/** The maker's seal: it opens the card about who is behind the atlas. */
export function QuarkSciSeal({ className = '' }: { className?: string }) {
  const L = useL()
  const seal = useRef<HTMLButtonElement>(null)
  const open = () => {
    const b = seal.current!.getBoundingClientRect()
    useAtlas.getState().setAboutOpen(false)
    toggleMaker(b.left + 13, b.top + b.height / 2)
  }
  return (
    <button ref={seal} className={`quarksci ${className}`} data-opens="maker" onClick={open} title={L(TX.title)} aria-haspopup="dialog">
      <SealArt size={26} />
      <span>QuarkSci</span>
    </button>
  )
}

/** Shapes nearer than this flow into one. */
const NECK = 30
const spring = (): Spring => ({ at: 0, v: 0 })
/** Where an element rests, whatever it is moved by now. */
const restOf = (el: HTMLElement, page: DOMRect) => {
  let [x, y] = [page.left, page.top]
  for (let n: HTMLElement | null = el; n && !n.classList.contains('maker'); n = n.offsetParent as HTMLElement | null) [x, y] = [x + n.offsetLeft, y + n.offsetTop]
  return { x, y, w: el.offsetWidth, h: el.offsetHeight }
}

interface Parts {
  page: RefObject<HTMLDivElement | null>
  box: RefObject<HTMLDivElement | null>
  photo: RefObject<HTMLDivElement | null>
  name: RefObject<HTMLDivElement | null>
}

/**
 * The card is one body of liquid glass (drawn by scene/glassPass.ts): a drop leaves the seal, hangs on a neck, lets go and
 * spreads into the box; the name rises out of the box, then the portrait, both joined to it from below only. The
 * elements hold just the words and follow their shapes. Closing runs the same springs back into the seal.
 */
function useDrops({ page, box, photo, name }: Parts, mounted: boolean, gone: () => void) {
  const done = useRef(gone)
  done.current = gone
  useLayoutEffect(() => {
    const els = [page.current, box.current, photo.current, name.current]
    if (!mounted || els.some((e) => !e)) return
    const [P, B, F, N] = els as HTMLDivElement[]
    const body: Liquid = { drops: [], neck: NECK, moving: true }
    liquids.add(body)
    const s = { tall: spring(), wide: spring(), photo: spring(), name: spring(), bead: spring(), fill: spring(), lx: spring(), ly: spring() }
    const lean = { x: 0, y: 0 }
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    let since = 0
    let was = true
    let still = ''
    const picture = F.querySelector<HTMLElement>('.maker-picture')!
    const step = (dt: number) => {
      const { open, from } = useMaker.getState()
      if (open !== was) [was, since] = [open, 0]
      since += dt
      // At rest nothing is measured or written until the pointer or the window moves.
      const place = [lean.x, lean.y, innerWidth, innerHeight].join()
      if (open && !body.moving && place === still) return
      still = place
      const to = (after: number) => (open && since > after ? 1 : 0)
      if (open) {
        swing(s.tall, 1, 0.46, 0.7, dt)
        swing(s.wide, to(0.05), 0.54, 0.74, dt)
        swing(s.name, to(0.26), 0.46, 0.62, dt)
        swing(s.photo, to(0.56), 0.5, 0.56, dt)
        swing(s.fill, to(0.74), 0.95, 1, dt)
        swing(s.bead, to(0.3), 0.62, 1, dt)
      } else {
        const box = since > 0.12 ? 0 : 1
        swing(s.photo, 0, 0.3, 1, dt)
        swing(s.fill, 0, 0.3, 1, dt)
        swing(s.name, 0, 0.26, 1, dt)
        swing(s.wide, box, 0.32, 1, dt)
        swing(s.tall, box, 0.38, 1, dt)
        swing(s.bead, 1, 0.3, 1, dt)
      }
      swing(s.lx, lean.x, 0.5, 0.55, dt)
      swing(s.ly, lean.y, 0.5, 0.55, dt)
      if (calm) for (const k of ['tall', 'wide', 'photo', 'name', 'bead', 'fill'] as const) s[k].at = open ? 1 : 0

      const page = P.getBoundingClientRect()
      const [b, f, n] = [B, F, N].map((e) => restOf(e, page))
      const [tall, wide] = [s.tall.at, s.wide.at]
      const p = Math.min(tall, wide)
      // The box: a drop at the seal first, then the sheet.
      const w = Math.max(6, lerp(16, b.w, wide))
      const h = Math.max(6, lerp(20, b.h, tall))
      const cx = lerp(from.x, b.x + b.w / 2, wide)
      const cy = lerp(from.y, b.y + b.h / 2, tall)
      const swell = ease(0, 0.06, tall)
      const r = Math.min(w / 2, h / 2, lerp(90, 26, ease(0.3, 1, p))) * swell
      const top = cy - h / 2
      // Shapes that rise out of the box start sunk in it and ride on its edge.
      const rise = (at: number, e: typeof f, small: number) => {
        const size = lerp(small, 1, clamp(at) + Math.max(0, at - 1) * 0.5)
        const [ew, eh] = [e.w * size, e.h * size]
        const x = lerp(cx, e.x + e.w / 2, clamp(wide)) + s.lx.at * clamp(at)
        const y = top + lerp(e.h * 0.55, e.y + e.h / 2 - b.y, at) + s.ly.at * clamp(at)
        return { x: x - ew / 2, y: y - eh / 2, w: ew, h: eh, r: at > 0.02 ? Math.min(ew, eh) / 2 : 0 }
      }
      const face = rise(s.photo.at, f, 0.5)
      const label = rise(s.name.at, n, 0.55)
      const round = (x: number, y: number, r: number) => ({ x: x - r, y: y - r, w: 2 * r, h: 2 * r, r })
      // The bridges that keep the two joined to the box.
      const bridge = (x: number, y1: number, at: number, r: number) => round(x, (y1 + top) / 2, r * ease(0.3, 1, at))
      // What stays behind at the seal pinches off, and a last bead falls back into it.
      const root = round(from.x, from.y, 13 * swell * (1 - ease(0.45, 0.85, tall)))
      const bead = round(lerp(cx, from.x, ease(0, 0.8, s.bead.at)), lerp(top + h - 4, from.y, s.bead.at * s.bead.at), 8 * ease(0.5, 0.8, tall) * (1 - ease(0.8, 0.98, s.bead.at)))
      body.drops = [
        { x: cx - w / 2, y: top, w, h, r },
        face,
        label,
        bridge(face.x + face.w / 2, face.y + face.h, s.photo.at, 9),
        bridge(label.x + Math.min(36, label.w / 2), label.y + label.h, s.name.at, 13),
        root,
        bead,
      ]

      const show = (el: HTMLElement, x: number, y: number, k: number, o: number) => {
        el.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${k.toFixed(4)})`
        el.style.opacity = o.toFixed(3)
      }
      show(B, cx - b.x - b.w / 2, cy - b.y - b.h / 2, Math.min(1, w / b.w), ease(0.6, 0.96, p))
      show(F, face.x + face.w / 2 - f.x - f.w / 2, face.y + face.h / 2 - f.y - f.h / 2, face.w / f.w, ease(0.25, 0.8, s.photo.at))
      show(N, label.x + label.w / 2 - n.x - n.w / 2, label.y + label.h / 2 - n.y - n.h / 2, label.w / n.w, ease(0.45, 0.95, s.name.at))

      // The disc is full of teal; the picture comes up from below behind a wave and pushes the colour out over the top.
      const fill = clamp(s.fill.at)
      const edge = lerp(112, -14, fill)
      const wave = 9 * Math.sin(Math.PI * fill)
      const crest = Array.from({ length: 17 }, (_, i) => `${(i * 6.25).toFixed(1)}% ${(edge + wave * Math.sin(i * 0.52 + since * 8)).toFixed(1)}%`)
      picture.style.clipPath = fill > 0.995 ? 'none' : `polygon(${crest.join()}, 100% 130%, 0% 130%)`
      picture.style.setProperty('--rise', `${(34 * (1 - fill)).toFixed(1)}%`)

      body.moving = Object.values(s).some((q) => Math.abs(q.v) > 0.02) || since < 0.9
      if (!open && tall < 0.01 && Math.abs(s.tall.v) < 0.2) {
        body.drops = []
        done.current()
      }
    }
    const stop = everyFrame(step)
    // The two drops lean after the pointer, as if held by surface tension.
    const follow = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || calm) return
      const q = restOf(F, P.getBoundingClientRect())
      const [dx, dy] = [e.clientX - q.x - q.w, e.clientY - q.y - q.h / 2]
      const pull = 6 * (1 - ease(90, 260, Math.hypot(dx, dy)))
      const d = Math.max(60, Math.hypot(dx, dy))
      ;[lean.x, lean.y] = [(dx / d) * pull, (dy / d) * pull * 0.6]
    }
    window.addEventListener('pointermove', follow)
    return () => {
      stop()
      liquids.delete(body)
      window.removeEventListener('pointermove', follow)
    }
  }, [mounted, page, box, photo, name])
}

export function Maker() {
  const t = useT()
  const L = useL()
  const open = useMaker((s) => s.open)
  const [mounted, setMounted] = useState(open)
  if (open && !mounted) setMounted(true)
  const page = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const photo = useRef<HTMLDivElement>(null)
  const name = useRef<HTMLDivElement>(null)
  const close = () => useMaker.setState({ open: false })
  useEscape(open, close)
  useDrops({ page, box, photo, name }, mounted, () => setMounted(false))
  useEffect(() => {
    document.documentElement.classList.toggle('maker-on', open)
    return () => document.documentElement.classList.remove('maker-on')
  }, [open])
  if (!mounted) return null
  return (
    <div ref={page} className={`maker ${open ? '' : 'closing'}`} role="dialog" aria-modal="true" aria-label={L(TX.title)} inert={!open} onClick={close}>
      <div className="maker-card" onClick={(e) => e.stopPropagation()}>
        <div className="maker-who">
          <div ref={photo} className="maker-photo">
            <span>
              <span className="maker-picture">
                <img src={founder} alt="MuhammadYusuf" />
              </span>
            </span>
          </div>
          <div ref={name} className="maker-name">
            <h2>MuhammadYusuf</h2>
            <p>{L(TX.role)}</p>
          </div>
        </div>
        <div ref={box} className="maker-box">
          <button className="icon-button maker-x" onClick={close} aria-label={t.close}>
            <X size={17} />
          </button>
          <p className="maker-about">{L(TX.about)}</p>
          <h3>{L(TX.projects)}</h3>
          <div className="maker-row">
            <QuarkMark size={32} />
            <span>
              <b>Quark Neuro</b>
              <small>{L(TX.neuro)}</small>
            </span>
            <em>{L(TX.here)}</em>
          </div>
          {SISTERS.map((p) => (
            <a key={p.name} className="maker-row" href={p.href} target="_blank" rel="noreferrer">
              <KitArt light={p.light} dark={p.dark} size={32} />
              <span>
                <b>{p.name}</b>
                <small>{L(p.what)}</small>
              </span>
              <ArrowUpRight size={15} />
            </a>
          ))}
          <div className="maker-links">
            <a href="https://github.com/QuarkSci" target="_blank" rel="noreferrer">
              GitHub <ArrowUpRight size={14} />
            </a>
            <a href="mailto:contact@quarkneuro.com">
              <Mail size={14} /> {L(TX.mail)}
            </a>
          </div>
        </div>
      </div>
    </div>
  )
}
