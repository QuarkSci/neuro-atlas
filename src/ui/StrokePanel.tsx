import { useMemo, useState, useSyncExternalStore } from 'react'
import { ArrowUpRight, ChevronDown, Scan, X } from 'lucide-react'
import { code, UNIT } from '@/data/l10n'
import { ARTERIES, ARTERY_IDS, STROKE_REFS, STROKE_TEXT as S, effect, lossOf, place } from '@/data/stroke'
import { PART_BY_ID } from '@/data'
import { useL, useT } from '@/i18n'
import { useAtlas } from '@/store/useAtlas'
import { useMri } from '@/store/useMri'
import { useStroke } from '@/store/useStroke'
import { MorphPanel } from './MorphPanel'

const pct = (v: number) => (v > 0 && v < 0.01 ? '<1%' : `${Math.round(v * 100)}%`)

/** Room for the card and the cutaway panel side by side; without it the cutaway takes the card's place while it is open. */
const ROOM = typeof window === 'undefined' ? null : matchMedia('(min-width: 1024px)')
const onRoom = (f: () => void) => {
  ROOM?.addEventListener('change', f)
  return () => ROOM?.removeEventListener('change', f)
}

/** The card of the stroke section: where the clot is, how much tissue it costs, which signs to expect. */
export function StrokePanel() {
  const t = useT()
  const l = useL()
  const room = useSyncExternalStore(onRoom, () => ROOM?.matches ?? true)
  const open = useAtlas((s) => s.mode === 'stroke' && !s.inspectorOpen && (room || !s.cutaway))
  const setMode = useAtlas((s) => s.setMode)
  const { artery, side, branch, mm, view, part, status, setArtery, setSide, setBranch, setView } = useStroke()
  const [expert, setExpert] = useState(false)
  const a = ARTERIES[artery]
  const here = place(artery, side, branch, mm)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- one slice, one result
  const e = useMemo(() => (here ? effect(artery, side, here) : null), [here?.first, artery, side])
  const lost = part && here ? lossOf(part, here) : null
  const branches = Object.entries(a.branches)
  return (
    <MorphPanel
      open={open}
      from="stroke"
      follow
      sheet={() => setMode('explode')}
      className="inspector corridor-panel stroke-panel"
      role="complementary"
      aria-label={l(S.title)}
      shape="stroke"
    >
      <header className="co-head">
        <div>
          <h2>{l(a.name)}</h2>
          <p>
            {l(S.tab)}, {l(artery === 'ba' ? S.both : side === 'left' && a.group === 'front' ? S.leftNote : side === 'left' ? { en: 'left side', uz: 'chap tomon' } : S.rightNote)}
          </p>
        </div>
        <button className="icon-button sheet-x" onClick={() => setMode('explode')} aria-label={t.close} title={t.close}>
          <X size={17} />
        </button>
      </header>
      {e && here ? (
        <div className="st-now">
          <strong>{pct(e.ofTerritory)}</strong>
          <span>
            {l(S.lost)}
            <small>
              {l(code(here.segment))}, {l(here.name)}
            </small>
          </span>
        </div>
      ) : (
        <p className="st-wait">{l(status === 'failed' ? S.failed : S.loading)}</p>
      )}
      {part && lost != null && (
        <div className="st-part">
          <span>{l(PART_BY_ID.get(part)?.name)}</span>
          <b>{pct(lost)}</b>
          <i style={{ '--v': lost } as React.CSSProperties} />
          <small>{l(S.chosen)}</small>
        </div>
      )}
      <div className="co-scroll">
        <section>
          <div className="seg wide co-side" role="radiogroup">
            {(['surface', 'cut'] as const).map((v) => (
              <button key={v} role="radio" aria-checked={view === v} className={view === v ? 'active' : ''} onClick={() => setView(v)}>
                {l(S[v])}
              </button>
            ))}
          </div>
          <button className="st-mri" data-opens="mri" onClick={() => useMri.getState().showPlan(part ? [part] : [])} disabled={!here}>
            <Scan size={15} /> {l(S.mri)}
          </button>
        </section>
        <section>
          <h3>{l(S.artery)}</h3>
          <div className="co-chips st-arteries" role="radiogroup" aria-label={l(S.artery)}>
            {ARTERY_IDS.map((id) => (
              <button
                key={id}
                role="radio"
                aria-checked={artery === id}
                aria-label={l(ARTERIES[id].name)}
                title={l(ARTERIES[id].name)}
                className={`co-chip ${artery === id ? 'on' : ''}`}
                onClick={() => setArtery(id)}
              >
                {l(code(ARTERIES[id].abbr))}
              </button>
            ))}
          </div>
          {artery !== 'ba' && (
            <div className="seg wide co-side st-side" role="radiogroup">
              {(['left', 'right'] as const).map((v) => (
                <button key={v} role="radio" aria-checked={side === v} className={side === v ? 'active' : ''} onClick={() => setSide(v)}>
                  {l(S[v])}
                </button>
              ))}
            </div>
          )}
        </section>
        {branches.length > 1 && (
          <section>
            <h3>{l(S.branch)}</h3>
            <div className="co-chips" role="radiogroup" aria-label={l(S.branch)}>
              {branches.map(([id, name]) => (
                <button key={id} role="radio" aria-checked={branch === id} className={`co-chip ${branch === id ? 'on' : ''}`} onClick={() => setBranch(id)}>
                  {l(name)}
                </button>
              ))}
            </div>
          </section>
        )}
        {e && (
          <>
            <section>
              <h3>{l(S.signs)}</h3>
              {e.signs.map((s) => (
                <div key={s.id} className={`st-sign ${s.level === 2 ? '' : 'maybe'}`}>
                  <i />
                  <span>
                    {l(s.text)}
                    <small>
                      {s.level === 1 && `${l(S.partly)}, `}
                      {l(s.why)}
                    </small>
                  </span>
                </div>
              ))}
              {!e.signs.length && <p className="co-note">{l(S.none)}</p>}
            </section>
            {a.gap && (
              <section>
                <h3>{l(S.gap)}</h3>
                <p className="co-note st-gap">{l(a.gap)}</p>
              </section>
            )}
            <section>
              <button className="co-more" aria-expanded={expert} onClick={() => setExpert(!expert)}>
                {l(S.expert)} <ChevronDown size={14} />
              </button>
              {expert && (
                <>
                  {e.syndromes.length > 0 && (
                    <dl className="spec-grid">
                      <dt>{l(S.syndrome)}</dt>
                      <dd>{e.syndromes.map(l).join('; ')}</dd>
                    </dl>
                  )}
                  {e.points.length > 0 && (
                    <>
                      <dl className="spec-grid">
                        <dt>
                          {e.scale}, {l(S.estimate)}
                        </dt>
                        <dd>{e.score} / 10</dd>
                      </dl>
                      <div className={`st-aspects ${e.scale === 'ASPECTS' ? '' : 'back'}`}>
                        {e.points.map((p) => (
                          <span key={p.k} className={p.lost ? 'lost' : ''} title={`${p.title ? `${l(p.title)}: ` : ''}${pct(p.share)}`}>
                            {p.k}
                          </span>
                        ))}
                      </div>
                    </>
                  )}
                  <dl className="spec-grid">
                    {e.deep != null && (
                      <>
                        <dt>{l(S.deep)}</dt>
                        <dd>{e.deep < 0.05 ? l(S.spared) : `${l(S.hit)}, ${pct(e.deep)}`}</dd>
                      </>
                    )}
                    {e.ofHemisphere != null && (
                      <>
                        <dt>{l(S.hemi)}</dt>
                        <dd>{pct(e.ofHemisphere)}</dd>
                      </>
                    )}
                    {e.ofCerebellum != null && (
                      <>
                        <dt>{l(S.cerebellum)}</dt>
                        <dd>{pct(e.ofCerebellum)}</dd>
                      </>
                    )}
                    <dt>{l(S.ml)}</dt>
                    <dd>
                      {e.ml < 10 ? e.ml.toFixed(1) : Math.round(e.ml)} {l(UNIT.ml)}
                    </dd>
                  </dl>
                </>
              )}
            </section>
          </>
        )}
        <p className="co-note">{l(S.note)}</p>
        <p className="co-refs">
          {STROKE_REFS[artery].map((r) => (
            <a key={r.url} href={r.url} target="_blank" rel="noreferrer">
              {r.label} <ArrowUpRight size={12} />
            </a>
          ))}
        </p>
      </div>
    </MorphPanel>
  )
}
