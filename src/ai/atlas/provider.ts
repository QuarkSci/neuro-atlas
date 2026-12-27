import { mock } from '../providers/mock'
import { AIError, type Provider, type StreamEvent } from '../types'
import { fakeServer } from './fakeServer'
import { MODELS, modelOf } from './levels'
import { realEnd, realServer, realStream } from './realServer'
import type { AtlasServer } from './server'
import { URL_BASE } from './session'

/** The build knows a real server (npm run dev:ai): Google, a real model and real money. */
export const REAL = !!URL_BASE
/** Else shown only in development, on the fake one: the published site keeps its present sign-in. */
export const ATLAS_AI = REAL || import.meta.env.DEV
export const server: AtlasServer = REAL ? realServer : fakeServer

/** Rough token count of a text (about 3.5 characters each), enough to move the limit the way a real answer would. */
const tokens = (chars: number) => Math.ceil(chars / 3.5)
/** What each question has already sent, so its later requests count as cached. */
const sent = new Map<string, number>()

/** "Neuro Atlas AI": our server in front of the models. Without one it streams the scripted mock and bills it as the chosen model would be. */
export const atlas: Provider = {
  id: 'atlas',
  async listModels() {
    return MODELS.map((x) => ({ id: x.id, name: x.name }))
  },
  async *stream(cred, req): AsyncGenerator<StreamEvent> {
    if (REAL) return yield* realStream(cred, req)
    const token = cred.key
    const question = req.question
    if (!token) throw new AIError('auth', 'not signed in', 401)
    if (!modelOf(req.model) || !question) throw new AIError('bad', 'no model or question id')
    await fakeServer.begin(token, question, req.model)
    const all = tokens(req.system.length + JSON.stringify(req.messages).length + JSON.stringify(req.tools ?? []).length)
    const cached = Math.min(all, sent.get(question) ?? 0)
    sent.set(question, all)
    let out = 0
    let failed = false
    try {
      for await (const ev of mock.stream(cred, req)) {
        if (ev.type === 'usage') continue
        if (ev.type === 'text') out += ev.text.length
        yield ev
      }
      yield { type: 'usage', input: all, output: tokens(out) }
    } catch (e) {
      failed = !out && !(e instanceof AIError && e.kind === 'abort')
      throw e
    } finally {
      // A stopped answer still costs what was read and written; one that never came costs nothing.
      if (!failed) await fakeServer.charge(token, question, { input: all - cached, cached, output: tokens(out) })
    }
  },
  async end(cred, question) {
    if (REAL) return realEnd(question)
    sent.delete(question)
    if (cred.key) await fakeServer.end(cred.key, question)
  },
}
