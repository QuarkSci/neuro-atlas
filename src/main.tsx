import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { isExtraLang, loadLocale } from './i18n/locale'
import { useAtlas } from './store/useAtlas'

const render = () =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )

// A returning reader's own language is fetched before the first paint, so the page does not flash English.
const { lang } = useAtlas.getState()
if (isExtraLang(lang))
  loadLocale(lang)
    .catch(() => useAtlas.setState({ lang: 'en' }))
    .finally(render)
else render()
