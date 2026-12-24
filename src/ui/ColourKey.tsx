import { useMemo } from 'react'
import { LEAF_PARTS } from '@/data'
import { colorKey, inGroup, type ColorLook } from '@/data/colours'
import { useAtlas } from '@/store/useAtlas'
import { useL, useT } from '@/i18n'

/** The colours on screen right now, for swatches. */
export function useColorLook(): ColorLook {
  const mode = useAtlas((s) => s.colorMode)
  const basis = useAtlas((s) => s.colorBasis)
  const safe = useAtlas((s) => s.safeColors)
  return useMemo(() => ({ mode, basis, safe }), [mode, basis, safe])
}

/** Legend of the lobe / artery colouring; a row selects its structures on the model. Nothing for the other colourings. */
export function ColourKey({ brief }: { brief?: boolean }) {
  const t = useT()
  const l = useL()
  const look = useColorLook()
  const visible = useAtlas((s) => s.visible)
  const selectParts = useAtlas((s) => s.selectParts)
  const setInspectorOpen = useAtlas((s) => s.setInspectorOpen)
  const key = colorKey(look)
  if (!key.length) return null
  const pick = (group: string) => {
    const ids = LEAF_PARTS.filter((p) => p.layer === 'gross' && visible.includes(p.system) && inGroup(p.id, look.basis, group)).map((p) => p.id)
    // A group has no page of its own: light it up and leave the panels as they are.
    selectParts(ids, null)
    setInspectorOpen(false)
  }
  return (
    <div className="colour-key" role="group" aria-label={t.colourKey}>
      {key.map((k) => (
        <button key={k.id} onClick={() => pick(k.id)} title={t.colourKeyPick}>
          <i className="swatch" style={{ background: k.color }} />
          {l(k.name)}
        </button>
      ))}
      {!brief && look.basis === 'supply' && <p>{t.supplyNote}</p>}
    </div>
  )
}
