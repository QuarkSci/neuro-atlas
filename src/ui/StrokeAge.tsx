import { useState } from 'react'
import { ArrowUpRight, ChevronDown } from 'lucide-react'
import { HOURS, STROKE_KINDS, STROKE_MRI_REFS, STROKE_MRI_TEXT as S, TICKS, hoursOf, lookAt, shareOf, stageAt, timeText, type StrokeKind } from '@/data/strokeMri'
import { useL } from '@/i18n'
import { useStroke } from '@/store/useStroke'

const TINT: Record<StrokeKind, string> = { dwi: '#f0883e', adc: '#3f9bff', flair: '#2fb67c', t2: '#b07cf0', t1: '#8b93a1' }
const W = 720,
  H = 170,
  TOP = 2.4
const x = (hours: number) => 30 + shareOf(hours) * (W - 45)
const y = (r: number) => H - 22 - (Math.min(r, TOP) / TOP) * (H - 32)
const steps = Array.from({ length: 121 }, (_, i) => hoursOf(i / 120))
const curves = STROKE_KINDS.map((k) => ({ k, d: `M${steps.map((h) => `${x(h).toFixed(1)},${y(lookAt(h)[k]).toFixed(1)}`).join('L')}` }))

/** How old the stroke on the MRI is, what each sequence shows at that age, and the curves behind it. `small`: a perforator infarct of lacunar size. `own`: the age of one lesion among several, instead of the shared one. */
export function StrokeAge({ small, own }: { small: boolean; own?: { hours: number; setHours: (h: number) => void } }) {
  const l = useL()
  const shared = useStroke()
  const { hours, setHours } = own ?? shared
  const [expert, setExpert] = useState(false)
  const stage = stageAt(hours)
  const look = lookAt(hours)
  const mismatch = look.flair < 1.1
  return (
    <>
      <label className="mv-slide sa-slide">
        <span>{l(S.time)}</span>
        <div className="rail-track">
          <input
            type="range"
            min={0}
            max={1000}
            step={1}
            value={Math.round(shareOf(hours) * 1000)}
            onChange={(e) => setHours(Math.max(HOURS.min, hoursOf(Number(e.target.value) / 1000)))}
            aria-label={l(S.time)}
            aria-valuetext={`${l(timeText(hours))}, ${l(stage.name)}`}
            style={{ '--v': shareOf(hours) } as React.CSSProperties}
          />
          <div className="sa-ticks" aria-hidden>
            {TICKS.map((h) => (
              <span key={h} style={{ left: `${shareOf(h) * 100}%` }}>
                {l(timeText(h))}
              </span>
            ))}
          </div>
        </div>
        <b>{l(timeText(hours))}</b>
      </label>
      <p className="sa-stage">
        <b>{l(stage.name)}.</b> {l(stage.read)}
      </p>
      {small && hours >= 21 * 24 && <p className="sa-stage">{l(S.small)}</p>}
      <button className="co-more" aria-expanded={expert} onClick={() => setExpert(!expert)}>
        {l(S.expert)} <ChevronDown size={14} />
      </button>
      {expert && (
        <div>
          <p className="sa-stage">
            <b>{l(mismatch ? S.mismatch : S.match)}</b> {l(S.why)}
          </p>
          <svg className="sa-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={l(S.ratio)}>
            {[0, 1, 2].map((r) => (
              <g key={r}>
                <path className="grid" d={`M30,${y(r)}H${W - 15}`} />
                <text x={8} y={y(r) + 4}>
                  {r}×
                </text>
              </g>
            ))}
            {TICKS.map((h) => (
              <text key={h} x={x(h)} y={H - 4} textAnchor={h === HOURS.max ? 'end' : 'middle'}>
                {l(timeText(h))}
              </text>
            ))}
            {curves.map((c) => (
              <path key={c.k} className="curve" d={c.d} style={{ stroke: TINT[c.k] }} />
            ))}
            <path className="now" d={`M${x(hours)},6V${H - 22}`} />
          </svg>
          <div className="sa-values">
            <span>{l(S.ratio)}:</span>
            {STROKE_KINDS.map((k) => (
              <span key={k}>
                <i style={{ background: TINT[k] }} />
                {k.toUpperCase()} {look[k].toFixed(2)}×
              </span>
            ))}
          </div>
          <p className="co-refs">
            {STROKE_MRI_REFS.map((r) => (
              <a key={r.url} href={r.url} target="_blank" rel="noreferrer">
                {r.label} <ArrowUpRight size={12} />
              </a>
            ))}
          </p>
        </div>
      )}
    </>
  )
}
