import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { MRI_TEXT as M, toneOf } from '@/data/mriVolume'
import { useL } from '@/i18n'
import { Slider } from '@/components/ui/slider'
import { HOURS, STROKE_MRI_TEXT as S, hoursOf, lookAt, shareOf, stageAt, timeText } from '@/data/strokeMri'
import { faceIn, useAtlas, type CutFace } from '@/store/useAtlas'
import { useMri } from '@/store/useMri'
import { useStroke } from '@/store/useStroke'

const FACES: CutFace[] = ['tissue', 't1', 't2']
const STROKE_FACES: CutFace[] = ['tissue', 'dwi', 'adc', 'flair', 't2', 't1']
const NARROW = 0.1

function Row({ label, value, unit, onChange }: { label: string; value: number; unit?: string; onChange: (v: number) => void }) {
  return (
    <div className="cut-row">
      <span>{label}</span>
      <Slider aria-label={label} min={0} max={100} step={1} value={[value]} onValueChange={(v) => onChange(Array.isArray(v) ? v[0] : v)} />
      <output>
        {value}
        {unit}
      </output>
    </div>
  )
}

/** The open stroke on the cut: how long ago it happened, and what the sequences show then. */
function CutStroke() {
  const l = useL()
  const { hours, setHours, border, setBorder } = useStroke()
  const stage = stageAt(hours)
  const mismatch = lookAt(hours).flair < 1.1
  return (
    <>
      <div className="cut-time">
        <span>{l(S.time)}</span>
        <b>{l(timeText(hours))}</b>
      </div>
      <div className="cut-mix">
        <Slider
          aria-label={l(S.time)}
          min={0}
          max={1000}
          step={1}
          value={[Math.round(shareOf(hours) * 1000)]}
          onValueChange={(v) => setHours(Math.max(HOURS.min, hoursOf((Array.isArray(v) ? v[0] : v) / 1000)))}
        />
        <div aria-hidden>
          <span>{l(timeText(HOURS.min))}</span>
          <span>{l(timeText(HOURS.max))}</span>
        </div>
      </div>
      <p className="cut-note read">
        <b>{l(stage.name)}.</b> {l(stage.read)} {mismatch && l(S.mismatch)}
      </p>
      <button className={`sv-chip mv-chip cut-line ${border ? 'active' : ''}`} aria-pressed={border} onClick={() => setBorder(!border)}>
        <i style={{ background: '#a895ff' }} />
        {l(M.lost)}
      </button>
    </>
  )
}

/** What the cut face of the 3D model shows: its tissue or the MRI, how much of each, and the scanner window. */
export function CutFaceControls() {
  const l = useL()
  const { mode, cutFace: chosen, cutHead, cutMix, cutTone, setCutFace, setCutHead, setCutMix, setCutTone } = useAtlas()
  const cutFace = faceIn(mode, chosen)
  const ill = mode === 'stroke'
  const state = useMri((s) => s.cut)
  const [expert, setExpert] = useState(false)
  const kind = cutFace === 'tissue' ? null : cutFace
  const tone = kind && toneOf(kind, cutTone)
  const scan = kind === 't1' || kind === 't2'
  const standard = cutTone === 'standard' || (cutTone === 'grey' && !scan)

  return (
    <div className="cut-face">
      <div className={`seg wide ${ill ? 'kinds' : ''}`} role="group" aria-label={l(M.cutFace)}>
        {(ill ? STROKE_FACES : FACES).map((f) => (
          <button key={f} className={cutFace === f ? 'active' : ''} aria-pressed={cutFace === f} onClick={() => setCutFace(f)}>
            {f === 'tissue' ? l(M.cutTissue) : `${ill ? '' : 'MRI '}${f.toUpperCase()}`}
          </button>
        ))}
      </div>
      {tone && (
        <>
          {ill && <CutStroke />}
          <div className="seg wide" role="group" aria-label={l(M.cutExtent)}>
            {[false, true].map((whole) => (
              <button key={String(whole)} className={cutHead === whole ? 'active' : ''} aria-pressed={cutHead === whole} onClick={() => setCutHead(whole)}>
                {l(whole ? M.cutHead : M.cutBrain)}
              </button>
            ))}
          </div>
          <div className="cut-mix">
            <Slider aria-label={l(M.cutMix)} min={0} max={100} step={1} value={[cutMix]} onValueChange={(v) => setCutMix(Array.isArray(v) ? v[0] : v)} />
            <div aria-hidden>
              <span>{l(M.cutTissue)}</span>
              <span>MRI</span>
            </div>
          </div>
          {state !== 'ready' && (
            <p className="cut-note" role="status">
              {l(state === 'failed' ? M.failed : M.loading)}
            </p>
          )}
          <button className="co-more" aria-expanded={expert} onClick={() => setExpert(!expert)}>
            {l(M.window)} <ChevronDown size={14} />
          </button>
          {expert && (
            <>
              <div className="seg wide" role="group" aria-label={l(M.window)}>
                <button className={standard ? 'active' : ''} aria-pressed={standard} onClick={() => setCutTone('standard')}>
                  {l(M.toneStandard)}
                </button>
                {scan && (
                  <button className={cutTone === 'grey' ? 'active' : ''} aria-pressed={cutTone === 'grey'} onClick={() => setCutTone('grey')}>
                    {l(M.toneGrey)}
                  </button>
                )}
              </div>
              {/* On a scanner a higher level darkens and a narrower window sharpens: shown the way a reader expects. */}
              <Row label={l(M.brightness)} value={Math.round((1 - tone.level) * 100)} onChange={(v) => setCutTone({ level: 1 - v / 100, width: tone.width })} />
              <Row
                label={l(M.contrast)}
                value={Math.round(((1 - tone.width) / (1 - NARROW)) * 100)}
                onChange={(v) => setCutTone({ level: tone.level, width: 1 - (v / 100) * (1 - NARROW) })}
              />
              <p className="cut-note">
                W {Math.round(tone.width * 100)} · L {Math.round(tone.level * 100)}. {l(M.windowNote)}
              </p>
            </>
          )}
          <p className="cut-note">
            {ill && `${l(S.made)} `}
            {l(ill ? M.moved : M.cutNote)}
          </p>
        </>
      )}
    </div>
  )
}
