import { Activity, Route, Scan } from 'lucide-react'
import { PART_BY_ID } from '@/data'
import { STROKE_TEXT, clotFor } from '@/data/stroke'
import { useL, useT } from '@/i18n'
import { useAtlas } from '@/store/useAtlas'
import { useCorridor } from '@/store/useCorridor'
import { useMri } from '@/store/useMri'
import { useStroke } from '@/store/useStroke'

const NO_WAY = ['skull', 'meninges', 'arteries', 'veins', 'sulci', 'cranial-nerves']

/** What can be done with a structure, wherever it was chosen: show it on MRI, look for a way to it, close its artery. */
export function usesOf(parts: string[]) {
  const leaves = parts.map((id) => PART_BY_ID.get(id)).filter((p) => !!p?.mesh)
  return {
    mri: leaves.map((p) => p!.id),
    way: leaves.find((p) => !NO_WAY.includes(p!.system))?.id ?? null,
    clot: parts.find((id) => clotFor(id)) ?? null,
  }
}
function enter(mode: 'corridor' | 'stroke') {
  // The plates lie over the 3D stage; the way and the stroke are shown on it.
  useAtlas.setState({ sectionId: null, panel: null, inspectorOpen: false, selected: [], focus: null })
  useAtlas.getState().setMode(mode)
}

/** The three buttons. `compact`: icons only, for a row of a list. */
export function UseButtons({ parts, name, compact }: { parts: string[]; name: string; compact?: boolean }) {
  const t = useT()
  const l = useL()
  const { mri, way, clot } = usesOf(parts)
  if (!mri.length) return null
  const size = compact ? 16 : 17
  const items = [
    { id: 'mri', label: t.svViewMri, icon: <Scan size={size} />, run: () => useMri.getState().show(mri, name) },
    way && {
      id: 'corridor',
      label: t.tabCorridor,
      icon: <Route size={size} />,
      run: () => {
        useCorridor.getState().setAim(way)
        enter('corridor')
      },
    },
    clot && {
      id: 'stroke',
      label: l(STROKE_TEXT.tab),
      icon: <Activity size={size} />,
      run: () => {
        useStroke.getState().aim(clot)
        enter('stroke')
      },
    },
  ].filter((x) => !!x)
  return (
    <div className={`use-row ${compact ? 'compact' : ''}`}>
      {items.map((x) => (
        <button key={x.id} data-use={x.id} data-opens={x.id === 'mri' ? 'mri' : undefined} aria-label={`${x.label}: ${name}`} title={compact ? x.label : undefined} onClick={x.run}>
          {x.icon}
          {!compact && x.label}
        </button>
      ))}
    </div>
  )
}
