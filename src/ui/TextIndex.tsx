import { useT } from '@/i18n'
import { useAtlas } from '@/store/useAtlas'

/** The way to the text pages (scripts/build-pages.mjs) for screen readers, keyboards and crawlers: none of them can read the canvas. */
export function TextIndex() {
  const t = useT()
  const lang = useAtlas((s) => s.lang)
  return (
    <div className="sr-only">
      <p>{t.textIntro}</p>
      <a href={lang === 'uz' ? '/uz/structures/' : '/structures/'}>{t.textPages}</a>
      <a href={lang === 'uz' ? '/uz/privacy/' : '/privacy/'}>{t.privacy}</a>
    </div>
  )
}
