import { useId } from 'react'
import sealDark from '@/assets/brand/quarksci-dark.png'
import sealLight from '@/assets/brand/quarksci-light.png'

/**
 * The Quark Neuro mark, drawn from the brand kit (quark-neuro-mark-light / -dark.svg). The two files differ only in
 * three colours, which are CSS variables here (`.quark-mark` in index.css), so the theme switch swaps one for the other.
 */
export function QuarkMark({ size = 30 }: { size?: number }) {
  const id = useId()
  const ref = (n: string) => `url(#${id}-${n})`
  return (
    <svg className="quark-mark" viewBox="14 14 72 72" width={size} height={size} aria-hidden>
      <defs>
        <linearGradient id={`${id}-teal`} x1="0.5" y1="0" x2="0.5" y2="1">
          <stop offset="0%" stopColor="var(--quark-teal-top)" />
          <stop offset="100%" stopColor="#0F766E" />
        </linearGradient>
        <mask id={`${id}-left`} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
          <rect width="100" height="100" fill="#fff" />
          <path d="M 44 36 C 46 25, 52 20, 59 20" fill="none" stroke="#000" strokeWidth="11.2" />
        </mask>
        <mask id={`${id}-right`} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
          <rect width="100" height="100" fill="#fff" />
          <path d="M 41 80 C 49 80, 55 73, 57.5 62" fill="none" stroke="#000" strokeWidth="11.2" />
          <line x1="58.6" y1="56.8" x2="79.8" y2="78" stroke="#000" strokeWidth="11.2" strokeLinecap="round" />
          <circle cx="79.8" cy="78" r="7" fill="#000" />
        </mask>
      </defs>
      <path
        d="M 59 20 C 66.5 20, 70.5 24.5, 72 31 C 73 34.5, 80 38.5, 80.5 50 C 80 61.5, 73 65.5, 72 69 C 70.5 75.5, 66.5 80, 59 80 C 48 80, 41 67, 41 50 C 41 33, 48 20, 59 20 Z"
        fill="none"
        stroke={ref('teal')}
        strokeWidth="5.4"
        strokeLinejoin="round"
        mask={ref('right')}
      />
      <path
        d="M 41 20 C 33.5 20, 29.5 24.5, 28 31 C 27 34.5, 20 38.5, 19.5 50 C 20 61.5, 27 65.5, 28 69 C 29.5 75.5, 33.5 80, 41 80 C 52 80, 59 67, 59 50 C 59 33, 52 20, 41 20 Z"
        fill="none"
        stroke="var(--quark-ink)"
        strokeWidth="5.4"
        strokeLinejoin="round"
        mask={ref('left')}
      />
      <line x1="58.6" y1="56.8" x2="79.8" y2="78" stroke="var(--quark-ink)" strokeWidth="5.4" strokeLinecap="round" />
      <circle cx="79.8" cy="78" r="4.6" fill="var(--quark-ink)" />
    </svg>
  )
}

/** The kit's lockup lettering: "Quark" semibold in ink, "Neuro" light in slate. */
export function QuarkWordmark() {
  return (
    <span className="quark-word">
      Quark<i>&nbsp;Neuro</i>
    </span>
  )
}

/** Brand kit artwork that comes as two files: the light or the dark one by theme. */
export function KitArt({ light, dark, size }: { light: string; dark: string; size: number }) {
  return (
    <>
      <img src={light} alt="" className="on-light" width={size} height={size} />
      <img src={dark} alt="" className="on-dark" width={size} height={size} />
    </>
  )
}

/** QuarkSci, the seal shared by all of the maker's projects. */
export function SealArt({ size }: { size: number }) {
  return <KitArt light={sealLight} dark={sealDark} size={size} />
}
