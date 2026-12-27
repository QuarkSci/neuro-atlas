import { mock } from '../providers/mock'
import { AIError, type Provider, type StreamEvent } from '../types'
import { fakeServer } from './fakeServer'
import { LEVELS, levelOfModel } from './levels'
import type { AtlasServer } from './server'

/** Shown only in development until the real server exists: the published site keeps its present sign-in. */
export const ATLAS_AI = import.meta.env.DEV
export const server: AtlasServer = fakeServer

/** Rough token count of a text (about 3.5 characters each), enough to move the limit the way a real answer would. */
const tokens = (chars: number) => Math.ceil(chars / 3.5)
/** What each question has already sent, so its later requests count as cached. */
const sent = new Map<string, number>()

/** "Neuro Atlas AI": our server in front of the models. Stage 1 streams the scripted mock and bills it as the chosen model would be. */
export const atlas: Provider = {
  id: 'atlas',
  async listModels() {
    return LEVELS.map((x) => ({ id: x.model, name: x.modelName }))
  },
  async *stream(cred, req): AsyncGenerator<StreamEvent> {
    const token = cred.key
    const level = levelOfModel(req.model)
    const question = req.question
    if (!token) throw new AIError('auth', 'not signed in', 401)
    if (!level || !question) throw new AIError('bad', 'no level or question id')
    await server.begin(token, question, level.id)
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
      if (!failed) await server.charge(token, question, { input: all - cached, cached, output: tokens(out) })
    }
  },
  async end(cred, question) {
    sent.delete(question)
    if (cred.key) await server.end(cred.key, question)
  },
}
