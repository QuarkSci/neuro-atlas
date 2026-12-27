/**
 * What the panel needs from the Neuro Atlas AI server: `realServer.ts` when
 * the build knows its address (VITE_ATLAS_URL), else `fakeServer.ts`, which
 * plays the same rules in this browser for trying the screens.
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
}

/** The fake server also counts; the real one does it behind its own chat address (supabase/migrations). */
export interface CountingServer extends AtlasServer {
  /**
   * One request of a question (a question that uses tools takes several).
   * The first one holds the expected cost back, so ten questions sent at
   * once cannot spend the same allowance ten times; the later ones run on
   * that hold, so an answer is not cut off half way.
   * Throws AIError 'auth' | 'credit' | 'rate'.
   */
  begin(token: string, question: string, model: string): Promise<void>
  /** The real cost of one request. */
  charge(token: string, question: string, use: TokenUse): Promise<void>
  /** The question is over (answered, stopped or failed): what is left of its hold goes back. */
  end(token: string, question: string): Promise<void>
}

export const left = (q: Quota) => Math.max(0, q.limit - q.spent - q.held)
/** How many questions of this expected cost the rest of the day still covers. */
export const questionsLeft = (q: Quota, cost: number) => Math.floor(left(q) / cost)
