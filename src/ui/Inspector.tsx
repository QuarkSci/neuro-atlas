import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, ChevronRight, CornerLeftUp, Focus, X } from 'lucide-react'
import { UNIT } from '@/data/l10n'
import { CONCEPT_BY_ID, LAYER_BY_ID, PART_BY_ID, SYSTEM_BY_ID, childrenOf, conceptLeafIds, leafIds, parentOf, sulciOf } from '@/data'
import { grossColor, supplyOf } from '@/data/colours'
import { loadSurroundings, type Surroundings } from '@/data/neighbours'
import { LAYER_COLORS } from '@/scene/materials'
import { useColorLook } from './ColourKey'
import type { Part } from '@/data/types'
import { useL, useT } from '@/i18n'
import { useAtlas } from '@/store/useAtlas'
import { activeScene } from '@/scene/sceneRef'
import { MorphPanel } from './MorphPanel'
import { UseButtons } from './UseButtons'
import { useEscape } from '@/ui/useEscape'

/** The structures that lie against this one, closest contact first. */
function useNeighbours(id: string | undefined) {
  const [table, setTable] = useState<Record<string, Surroundings> | null>(null)
  useEffect(() => {
    if (!id || table) return
    let gone = false
    loadSurroundings().then(
      (t) => !gone && setTable(t),
      () => {},
    )
    return () => {
      gone = true
    }
  }, [id, table])
  return ((id && table?.[id]?.n) || []).map(([other, share]) => ({ part: PART_BY_ID.get(other), share })).filter((n): n is { part: Part; share: number } => !!n.part)
}

export function Inspector() {
  const t = useT()
  const l = useL()
  const { selected, focus, inspectorOpen, isolate, setIsolate, clearSelection, selectParts, setInspectorOpen } = useAtlas()
  const title = useRef<HTMLHeadingElement>(null)

  // Resolve what to describe: a concept (first member as the exemplar) or a part.
  const concept = focus?.kind === 'concept' ? CONCEPT_BY_ID.get(focus.id) : undefined
  const part: Part | undefined = focus?.kind === 'part' ? PART_BY_ID.get(focus.id) : concept ? PART_BY_ID.get(concept.parts[0]) : undefined
  const system = part ? SYSTEM_BY_ID.get(part.system) : undefined
  const layer = part ? LAYER_BY_ID.get(part.layer) : undefined
  const open = inspectorOpen && !!part
  const neighbours = useNeighbours(open ? part?.id : undefined)
  const heading = concept ? l(concept.name) : part ? l(part.name) : ''
  const parent = part ? parentOf(part.id) : undefined
  const children = part ? childrenOf(part.id) : []
  const members = concept ? concept.parts.map((id) => PART_BY_ID.get(id)).filter((p): p is Part => !!p) : []
  const grooves = part && !concept ? sulciOf(part) : []
  const siblings = part && !concept ? CONCEPT_BY_ID.get(part.concept) : undefined

  useEffect(() => {
    if (open) title.current?.focus({ preventScroll: true })
  }, [open, heading])

  // Stepped aside for the AI panel, it is not what the reader wants to close.
  useEscape(open, () => {
    const card = title.current?.closest('.inspector')
    return card && getComputedStyle(card).pointerEvents === 'none' ? false : setInspectorOpen(false)
  })

  const look = useColorLook()
  const accent = part ? (part.layer === 'gross' ? grossColor(part.id, part.system, look).hex : LAYER_COLORS[part.layer]) : undefined
  const supply = part ? supplyOf(part) : []
  const goPart = (p: Part) => selectParts(leafIds(p.id), { kind: 'part', id: p.id })
  const mni = part?.centroid ? part.centroid.map((v) => v.toFixed(0)).join(', ') : null

  return (
    <MorphPanel
      open={open}
      from="inspector"
      follow
      // It comes out of the structure that was tapped, and goes back into that structure wherever it is by then.
      at={() => activeScene()?.screenPoint(selected) ?? null}
      sheet={() => setInspectorOpen(false)}
      className="inspector"
      role="complementary"
      aria-label={heading}
    >
      {part && (
        <>
          <div className="detail-header">
            <div className="detail-accent" style={{ background: accent }} />
            <div className="eyebrow">
              {system ? l(system.name) : ''} <span style={{ opacity: 0.5 }}>·</span> {concept && members.length > 1 ? t.conceptBadge : t.sides[part.side]}
            </div>
            <h2 ref={title} tabIndex={-1} className="structure-title" style={{ outline: 'none' }}>
              {heading}
            </h2>
            {part.name.la && <div className="structure-latin">{part.name.la}</div>}
            {parent && !concept && (
              <button className="parent-link" onClick={() => goPart(parent)}>
                <CornerLeftUp size={13} /> {t.partOf} <strong>{l(parent.name)}</strong>
              </button>
            )}
            <button className="icon-button sheet-x" style={{ position: 'absolute', top: 10, right: 8 }} onClick={() => setInspectorOpen(false)} aria-label={t.close}>
              <X size={17} />
            </button>
          </div>
          <div className="detail-scroll" key={`${focus?.kind}-${focus?.id}-${isolate}`}>
            {part.inheritedContent && <p className="inherited-note">{t.inherited}</p>}
            {part.description && <p className="structure-description">{l(part.description)}</p>}
            {part.role && (
              <div className="detail-section">
                <h3>{t.role}</h3>
                <p>{l(part.role)}</p>
              </div>
            )}
            {part.clinical && (
              <div className="detail-section">
                <h3>{t.clinical}</h3>
                <p>{l(part.clinical)}</p>
              </div>
            )}
            {part.expert && (
              <div className="detail-section">
                <h3>{t.expert}</h3>
                <p>{l(part.expert)}</p>
              </div>
            )}
            {part.sulcus && (
              <>
                <div className="detail-section member-list">
                  <h3>{t.banks}</h3>
                  {part.sulcus.banks.map((g) => {
                    const gyrus = PART_BY_ID.get(`g-${part.side}-${g}`)
                    return (
                      gyrus && (
                        <button key={g} onClick={() => goPart(gyrus)}>
                          <span>{l(gyrus.name)}</span>
                          <ChevronRight size={14} />
                        </button>
                      )
                    )
                  })}
                </div>
                <div className="structure-meta" title={t.sulcusNote}>
                  <span>
                    {t.depthMean}
                    <strong>
                      ≈ {part.sulcus.depthMean} {l(UNIT.mm)}
                    </strong>
                  </span>
                  <span>
                    {t.depthMax}
                    <strong>
                      ≈ {part.sulcus.depthMax} {l(UNIT.mm)}
                    </strong>
                  </span>
                  <span>
                    {t.buriedArea}
                    <strong>
                      ≈ {(part.sulcus.area / 100).toFixed(1)} {l(UNIT.cm2)}
                    </strong>
                  </span>
                </div>
                <p className="inherited-note">{t.sulcusNote}</p>
              </>
            )}
            {part.facts && part.facts.length > 0 && (
              <div className="detail-section">
                <h3>{t.facts}</h3>
                {part.facts.map((f, i) => (
                  <div className="fact" key={i}>
                    <span>{l(f)}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="structure-meta">
              <span>
                {t.layerRef}
                <strong>{layer ? l(layer.name) : part.layer}</strong>
              </span>
              <span>
                {t.atlasRef}
                <strong>{part.ref ?? part.id}</strong>
              </span>
              {supply.length > 0 && (
                <span title={t.supplyNote}>
                  {t.supply}
                  <strong>{l(supply[0].name)}</strong>
                  {supply[1] && <small>{t.supplyShared(l(supply[1].name))}</small>}
                </span>
              )}
              {part.depth && part.depth[1] > 0 && (
                <span title={t.fromSurfaceNote}>
                  {t.fromSurface}
                  <strong>
                    {part.depth[0].toFixed(0)}–{part.depth[1].toFixed(0)} {l(UNIT.mm)}
                  </strong>
                </span>
              )}
              {mni && (
                <span>
                  {t.mni}
                  <strong>{mni}</strong>
                </span>
              )}
              <span>
                {t.selectedPieces}
                <strong>{selected.length}</strong>
              </span>
            </div>
            {neighbours.length > 0 && (
              <div className="detail-section member-list neighbours">
                <h3>{t.neighbours}</h3>
                {neighbours.map((n) => (
                  <button key={n.part.id} onClick={() => goPart(n.part)}>
                    <span>{l(n.part.name)}</span>
                    <small>≈ {n.share > 0 ? `${n.share} %` : `${-n.share} ${l(UNIT.mm)}`}</small>
                  </button>
                ))}
                <p className="inherited-note">{t.neighboursNote}</p>
              </div>
            )}
            {children.length > 0 && !concept && (
              <div className="detail-section member-list">
                <h3>{t.contains}</h3>
                {children.map((c) => (
                  <button key={c.id} onClick={() => goPart(c)}>
                    <span>{l(c.name)}</span>
                    <ChevronRight size={14} />
                  </button>
                ))}
              </div>
            )}
            {members.length > 1 && (
              <div className="detail-section member-list">
                <h3>{t.includedParts}</h3>
                {members.map((m) => (
                  <button key={m.id} onClick={() => goPart(m)}>
                    <span>{l(m.name)}</span>
                    <ChevronRight size={14} />
                  </button>
                ))}
              </div>
            )}
            {grooves.length > 0 && (
              <div className="detail-section member-list">
                <h3>{t.grooves}</h3>
                {grooves.map((g) => (
                  <button key={g.id} onClick={() => goPart(g)}>
                    <span>{l(g.name)}</span>
                    <ChevronRight size={14} />
                  </button>
                ))}
              </div>
            )}
            {siblings && siblings.parts.length > 1 && (
              <div className="detail-section member-list">
                <h3>{l(siblings.name)}</h3>
                <button onClick={() => selectParts(conceptLeafIds(siblings.id), { kind: 'concept', id: siblings.id })}>
                  <span>
                    {t.all} · {siblings.parts.length} {t.pieces}
                  </span>
                  <ChevronRight size={14} />
                </button>
              </div>
            )}
            {layer && (
              <div className="detail-section">
                <h3>{t.sources}</h3>
                <a className="source-link" href={part.meshSource?.url ?? layer.url} target="_blank" rel="noreferrer">
                  {part.meshSource?.title ?? `${layer.source} · ${layer.license}`} <ArrowUpRight size={13} />
                </a>
                {part.sources?.map((sr) => (
                  <a key={sr.url} className="source-link" href={sr.url} target="_blank" rel="noreferrer">
                    {sr.title} <ArrowUpRight size={13} />
                  </a>
                ))}
              </div>
            )}
          </div>
          <div className="detail-actions">
            <UseButtons parts={selected} name={heading} />
            <button className={`primary-action ${isolate ? 'active' : ''}`} onClick={() => setIsolate(!isolate)}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Focus size={17} />
                {isolate ? t.showSurrounding : t.isolate}
              </span>
              <ChevronRight size={16} />
            </button>
            <button className="secondary-action" onClick={clearSelection}>
              {t.clearSelection}
            </button>
          </div>
        </>
      )}
    </MorphPanel>
  )
}
