import { useEffect, useMemo, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { CONCEPT_BY_ID, PART_BY_ID, SYSTEM_BY_ID, conceptLeafIds, leafIds } from '@/data'
import { grossColor, swatch, systemColors } from '@/data/colours'
import { LAYER_COLORS } from '@/scene/materials'
import { useColorLook } from './ColourKey'
import { INDEX, normalise, searchAtlas, type SearchResult } from '@/data/search'
import { useL, useT } from '@/i18n'
import { useAtlas } from '@/store/useAtlas'
import { MorphPanel } from './MorphPanel'
import { UseButtons } from './UseButtons'
import { useEscape } from '@/ui/useEscape'
import { usePhone } from './phone'

const FEATURED = ['precentral-gyrus', 'hippocampus-proper', 'thalamus', 'amygdala', 'cerebellum', 'corpus-callosum', 'j-area-4a-precg', 'j-area-hoc1-v1-17-calcs']

type Result = SearchResult

export function SearchPanel({ open }: { open: boolean }) {
  const t = useT()
  const setPanel = useAtlas((s) => s.setPanel)
  // A phone keeps the list ready: building it at the tap cost the first frames of the opening.
  const phone = usePhone()
  return (
    <MorphPanel open={open} keep={phone} from="search" sheet={() => setPanel(null)} className="search-panel" role="search" aria-label={t.findPart}>
      <SearchBody />
    </MorphPanel>
  )
}

function SearchBody() {
  const t = useT()
  const l = useL()
  const setPanel = useAtlas((s) => s.setPanel)
  const selectParts = useAtlas((s) => s.selectParts)
  const on = useAtlas((s) => s.panel === 'search')
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)

  // Kept while closed, it still opens empty, as a new one would.
  useEffect(() => {
    if (on) return
    const id = window.setTimeout(() => {
      setQuery('')
      setCursor(0)
      list.current?.scrollTo(0, 0)
    }, 600)
    return () => clearTimeout(id)
  }, [on])

  // On a touch screen focus would bring up the keyboard over the list: it waits for a tap on the field.
  useEffect(() => void (!matchMedia('(pointer: coarse)').matches && input.current?.focus({ preventScroll: true })), [])

  const results = useMemo<Result[]>(() => {
    const q = normalise(query)
    if (!q) return FEATURED.map((id) => INDEX.find((x) => x.result.id === id)?.result).filter((r): r is Result => !!r)
    return searchAtlas(query, l)
  }, [query, l])

  useEffect(() => setCursor(0), [results])

  const look = useColorLook()
  // The colour this result has on the model, not just its system's.
  const dot = (r: Result) => {
    const part = PART_BY_ID.get(r.kind === 'concept' ? CONCEPT_BY_ID.get(r.id)!.parts[0] : r.id)
    if (!part) return swatch(systemColors(r.system, look))
    return part.layer === 'gross' ? grossColor(part.id, part.system, look).hex : LAYER_COLORS[part.layer]
  }

  const choose = (r: Result) => {
    if (r.kind === 'concept') selectParts(conceptLeafIds(r.id), { kind: 'concept', id: r.id })
    else selectParts(leafIds(r.id), { kind: 'part', id: r.id })
  }

  useEscape(on, () => setPanel(null))
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setCursor((i) => Math.min(results.length - 1, i + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setCursor((i) => Math.max(0, i - 1))
    } else if (e.key === 'Enter' && results[cursor]) choose(results[cursor])
  }

  return (
    <>
      <div className="panel-heading">
        <span>{t.findPart}</span>
        <button className="icon-button sheet-x" onClick={() => setPanel(null)} aria-label={t.close}>
          <X size={18} />
        </button>
      </div>
      <div className="search-input">
        <Search size={15} style={{ opacity: 0.5 }} />
        <input
          ref={input}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKey}
          placeholder={t.searchPlaceholder}
          aria-label={t.searchAria}
          role="combobox"
          aria-expanded
          aria-controls="search-results"
          aria-activedescendant={results[cursor] ? `sr-${results[cursor].kind}-${results[cursor].id}` : undefined}
        />
      </div>
      <div ref={list} className="search-results" id="search-results" role="listbox">
        {results.length === 0 && <div className="search-empty">{t.noMatches}</div>}
        {results.map((r, i) => {
          const system = SYSTEM_BY_ID.get(r.system)
          return (
            <div key={`${r.kind}-${r.id}`} className={`search-row ${i === cursor ? 'at' : ''}`} onMouseEnter={() => setCursor(i)}>
              <button id={`sr-${r.kind}-${r.id}`} role="option" aria-selected={i === cursor} className="search-result" onClick={() => choose(r)}>
                <span>
                  {l(r.name)}
                  <span className="sub">
                    {system && <span className="system-dot" style={{ background: dot(r), display: 'inline-block', marginRight: 6, verticalAlign: 'middle' }} />}
                    {system ? l(system.name) : ''}
                    {r.kind === 'concept' && <span className="kind-badge">{t.conceptBadge}</span>}
                  </span>
                </span>
                <span className="small-number">
                  {r.count} {r.count === 1 ? t.piece : t.pieces}
                </span>
              </button>
              <UseButtons compact parts={r.kind === 'concept' ? conceptLeafIds(r.id) : leafIds(r.id)} name={l(r.name)} />
            </div>
          )
        })}
      </div>
      <p className="search-note">{query ? t.searchHintQuery : t.searchHint}</p>
    </>
  )
}
