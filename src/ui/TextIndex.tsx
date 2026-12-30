import { useT } from '@/i18n'
import { useAtlas, pagesRoot } from '@/store/useAtlas'

/** The way to the text pages (scripts/build-pages.mjs) for screen readers, keyboards and crawlers: none of them can read the canvas. */
export function TextIndex() {
  const t = useT()
  const lang = useAtlas((s) => s.lang)
  return (
    <div className="sr-only">
      <p>{t.textIntro}</p>
      <a href={`${pagesRoot(lang)}/structures/`}>{t.textPages}</a>
      <a href={`${pagesRoot(lang)}/privacy/`}>{t.privacy}</a>
    </div>
  )
}
