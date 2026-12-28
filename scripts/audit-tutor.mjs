#!/usr/bin/env node
/**
 * The tutor with a model that behaves like a real one: phrases instead of exact names find the right structure,
 * and a model that never stops acting is still made to write its answer. Costs nothing (scripted model).
 * NA_URL=http://localhost:3026/ scripts/or-lock.sh node scripts/audit-tutor.mjs
 */
import puppeteer from 'puppeteer-core'
let bad = 0
const check = (ok, what) => (console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`), ok || bad++)
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal'] })
try {
  const p = await b.newPage()
  await p.goto(process.env.NA_URL ?? 'http://localhost:3026/')
  await p.waitForFunction(() => window.__atlas && window.__ai, { timeout: 60000 })
  const find = (query) =>
    p.evaluate(async (query) => {
      const { runTool } = await import('/src/ai/tools.ts')
      const { content } = (await runTool({ id: 'x', name: 'find_structure', args: { query } }, false)).result
      try {
        const j = JSON.parse(content)
        return { ids: (Array.isArray(j) ? j : (j.closest_matches ?? [])).map((x) => x.id), plates: (j.only_on_plates ?? []).map((x) => x.id) }
      } catch {
        return { ids: [], plates: [] }
      }
    }, query)
  for (const [q, id] of [
    ['VPL', 'j-vpl'],
    ['th-vpl', 'j-vpl'],
    ['ventral posterolateral nucleus thalamus VPL', 'j-vpl'],
  ])
    check((await find(q)).ids[0] === id, `“${q}” → ${id}`)
  const red = (await find('red nucleus')).ids[0]
  check(red && (await find('red nucleus midbrain')).ids[0] === red, `“red nucleus midbrain” → ${red}`)
  check((await find("qizil yadro o'rta miya")).ids.includes(red), 'the same in Uzbek')
  const mlf = await find('MLF medial longitudinal fasciculus')
  check(mlf.plates.includes('mlf') && !mlf.ids.length, 'the MLF is on plates only, and no namesake is offered for it')
  const none = await find('heart ventricle')
  check(!none.ids.length && !none.plates.length, 'what the atlas does not have is not found')

  const run = (stubborn) =>
    p.evaluate(async (stubborn) => {
      const { PROVIDERS } = await import('/src/ai/providers/index.ts')
      let n = 0
      PROVIDERS.mock.stream = async function* (_, req) {
        n++
        const asked = JSON.stringify(req.messages.at(-1)).includes('No more actions')
        if (asked && !stubborn) yield { type: 'text', text: 'Answer.' }
        yield { type: 'turn', calls: asked && !stubborn ? [] : [{ id: `c${n}`, name: 'find_structure', args: { query: 'thalamus' } }], raw: {} }
      }
      const g = () => window.__ai.getState()
      g().clear()
      g().setCred('mock', { key: 'mock' })
      g().choose('mock', 'mock-tutor')
      await g().send('x')
      const m = g().messages.at(-1)
      const t = g().turns
      const answered = new Set(t.flatMap((x) => (x.role === 'tool' ? x.results.map((r) => r.id) : [])))
      return { n, text: m.text, error: m.error?.kind, paired: t.every((x) => x.role !== 'assistant' || (x.calls ?? []).every((c) => answered.has(c.id))) }
    }, stubborn)
  const a = await run(false)
  check(a.n === 6 && a.text === 'Answer.' && !a.error, 'a model that keeps acting is asked for its answer in the last round')
  const c = await run(true)
  check(c.n >= 6 && !c.text && c.error === 'server', 'one that still writes nothing shows an error, not an empty bubble')
  check(a.paired && c.paired, 'every action kept in the history has its result')
} finally {
  await b.close()
}
console.log(`${bad} failed`)
process.exit(bad ? 1 : 0)
