import { useEffect, useRef, type PointerEvent } from 'react'
import { useT } from '@/i18n'
import { activeScene } from '@/scene/sceneRef'
import { useAtlas, type View } from '@/store/useAtlas'

/** Faces of the cube: where each sits, and the letter radiology gives that side of the patient. */
const FACES: { view: View; turn: string; out: [number, number, number]; letter: string }[] = [
  { view: 'front', turn: '', out: [0, 0, 1], letter: 'A' },
  { view: 'back', turn: 'rotateY(180deg)', out: [0, 0, -1], letter: 'P' },
  { view: 'lateral', turn: 'rotateY(90deg)', out: [1, 0, 0], letter: 'L' },
  { view: 'right', turn: 'rotateY(-90deg)', out: [-1, 0, 0], letter: 'R' },
  { view: 'top', turn: 'rotateX(90deg)', out: [0, 1, 0], letter: 'S' },
  { view: 'bottom', turn: 'rotateX(-90deg)', out: [0, -1, 0], letter: 'I' },
]
const CARDS: View[] = ['front', 'lateral', 'top', 'back', 'right', 'bottom']
/** Half the cube's side and the eye's distance from its middle, px. */
const HALF = 43
const EYE = 620
/** A view counts as the current one while the camera is this close to it, degrees. */
const NEAR = 4
const ANGLES: Record<View, [number, number]> = {
  front: [0, 3.4],
  back: [180, 3.4],
  lateral: [90, 3.4],
  right: [-90, 3.4],
  top: [8, 82],
  bottom: [5, -78],
  'three-quarter': [51.3, 18.4],
}

const picture = (v: View) => `${import.meta.env.BASE_URL}views/${v}.webp`

function nearest(round: number, up: number): View | null {
  const rad = Math.PI / 180
  for (const [v, [r, u]] of Object.entries(ANGLES) as [View, [number, number]][]) {
    const cos = Math.sin(up * rad) * Math.sin(u * rad) + Math.cos(up * rad) * Math.cos(u * rad) * Math.cos((round - r) * rad)
    if (Math.acos(Math.min(1, cos)) < NEAR * rad) return v
  }
  return null
}

/** The view menu's content: a cube that turns with the model (and turns the model when dragged), and a picture of the brain for each side. */
export function ViewCube({ frontOnly, onPick }: { frontOnly: boolean; onPick: (v: View) => void }) {
  const t = useT()
  const theme = useAtlas((s) => s.theme)
  const root = useRef<HTMLDivElement>(null)
  const cube = useRef<HTMLDivElement>(null)
  const readout = useRef<HTMLSpanElement>(null)
  const drag = useRef<{ x: number; y: number; moved: number } | null>(null)

  // Straight to the elements: this follows the camera every frame, and React has nothing to decide here.
  useEffect(() => {
    let id = 0
    let shown = ''
    const follow = () => {
      id = requestAnimationFrame(follow)
      const scene = activeScene()
      if (!scene || !cube.current || !root.current) return
      const m = scene.viewRotation()
      const css = `matrix3d(${[m[0], -m[1], m[2], 0, -m[4], m[5], -m[6], 0, m[8], -m[9], m[10], 0, 0, 0, 0, 1].map((x) => x.toFixed(5)).join(',')})`
      if (css === shown) return
      shown = css
      // Every face is placed on its own and those turned away are left out: Safari does not reliably sort or hide nested 3D layers.
      FACES.forEach((f, i) => {
        const el = cube.current!.children[i] as HTMLElement
        const towards = m[2] * f.out[0] + m[6] * f.out[1] + m[10] * f.out[2]
        el.style.visibility = towards * EYE > HALF ? 'visible' : 'hidden'
        el.style.transform = `${css} ${f.turn} translateZ(${HALF}px)`
      })
      const { round, up } = scene.viewAngles()
      const r = Math.round(Math.abs(round))
      if (readout.current) readout.current.textContent = `${r === 0 || r === 180 ? '' : round > 0 ? 'L ' : 'R '}${r}° · ${up < 0 ? 'I' : 'S'} ${Math.round(Math.abs(up))}°`
      const at = nearest(round, up)
      for (const b of root.current.querySelectorAll<HTMLElement>('[data-view]')) b.setAttribute('aria-checked', String(b.dataset.view === at))
    }
    follow()
    return () => cancelAnimationFrame(id)
  }, [])

  const down = (e: PointerEvent) => {
    drag.current = { x: e.clientX, y: e.clientY, moved: 0 }
  }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || frontOnly) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    d.moved += Math.abs(dx) + Math.abs(dy)
    d.x = e.clientX
    d.y = e.clientY
    if (d.moved < 4) return
    // Captured only once it is a drag: a plain press must still reach the face under it.
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.setPointerCapture(e.pointerId)
    activeScene()?.orbitBy(dx * 0.014, dy * 0.014)
  }
  const up = () => {
    // The click that ends a drag still has to see that it was one.
    const d = drag.current
    if (d) setTimeout(() => drag.current === d && (drag.current = null))
  }
  const pick = (v: View) => {
    if ((drag.current?.moved ?? 0) < 4) onPick(v)
  }

  return (
    <div className="vc" ref={root} data-tone={theme}>
      <div className="vc-stage" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div className="vc-floor" aria-hidden />
        <div className="vc-cube" ref={cube} aria-hidden>
          {FACES.map((f) => (
            <div key={f.view} className="vc-face" onClick={() => !frontOnly && pick(f.view)}>
              <img src={picture(f.view)} alt="" draggable={false} />
              <b>{f.letter}</b>
            </div>
          ))}
        </div>
        <span className="vc-angles" ref={readout} title={t.viewAngles} />
        <button role="menuitemradio" aria-checked={false} data-view="three-quarter" className="vc-tq" disabled={frontOnly} onClick={() => onPick('three-quarter')}>
          {t.views['three-quarter']}
        </button>
      </div>
      <div className="vc-grid">
        {CARDS.map((v) => (
          <button
            key={v}
            role="menuitemradio"
            aria-checked={false}
            data-view={v}
            className="vc-card"
            disabled={frontOnly && v !== 'front'}
            title={t.views[v]}
            aria-label={t.views[v]}
            onClick={() => onPick(v)}
          >
            <img src={picture(v)} alt="" draggable={false} />
            <span>{t.viewShort[v]}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
