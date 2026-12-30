import { create } from 'zustand'

const KEY = 'na:tour'

/**
 * The introduction opens by itself once. Not for someone who came by a link to a structure, in a language, or back from
 * signing in; not for a browser driven by a script (the picture and audit scripts expect the atlas). ?tour opens it always.
 */
function first() {
  if (typeof window === 'undefined') return false
  const q = new URLSearchParams(location.search)
  if (q.has('tour')) return true
  if (navigator.webdriver || q.size || location.hash.length > 1) return false
  try {
    return !localStorage.getItem(KEY)
  } catch {
    return false
  }
}

export const useTour = create<{ on: boolean; end: () => void }>((set) => ({
  on: first(),
  end: () => {
    try {
      localStorage.setItem(KEY, 'seen')
    } catch {}
    const url = new URL(location.href)
    if (url.searchParams.has('tour')) {
      url.searchParams.delete('tour')
      history.replaceState(history.state, '', url)
    }
    set({ on: false })
  },
}))
