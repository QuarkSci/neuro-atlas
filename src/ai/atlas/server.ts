import type { Level } from './levels'

/**
 * What the panel needs from the Neuro Atlas AI server. Stage 1 answers it
 * with `fakeServer.ts`, in this browser; stage 2 puts a real one behind the
 * same calls (Google sign-in, the limit in a database, the model key).
 */
export interface Account {
  name: string
  email: string
}

export interface Quota {
  /** Today's allowance and what is gone, in millionths of a dollar. `held` belongs to answers still running. */
  limit: number
  spent: number
  held: number
  /** When the allowance starts again (ms). */
  resetAt: number
}

export interface TokenUse {
  input: number
  cached: number
  output: number
}

export interface AtlasServer {
  signIn(): Promise<{ token: string }>
  signOut(token: string): Promise<void>
  /** Null: the session is over. */
  me(token: string): Promise<{ account: Account; quota: Quota } | null>
  /**
   * One request of a question (a question that uses tools takes several).
   * The first one holds the expected cost back, so ten questions sent at
   * once cannot spend the same allowance ten times; the later ones run on
   * that hold, so an answer is not cut off half way.
   * Throws AIError 'auth' | 'credit' | 'rate'.
   */
  begin(token: string, question: string, level: Level): Promise<void>
  /** The real cost of one request. */
  charge(token: string, question: string, use: TokenUse): Promise<void>
  /** The question is over (answered, stopped or failed): what is left of its hold goes back. */
  end(token: string, question: string): Promise<void>
}

export const left = (q: Quota) => Math.max(0, q.limit - q.spent - q.held)
/** How many questions of this expected cost the rest of the day still covers. */
export const questionsLeft = (q: Quota, cost: number) => Math.floor(left(q) / cost)
