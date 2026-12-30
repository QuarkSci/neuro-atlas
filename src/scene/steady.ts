/** How long a download may stand without a single byte before it is asked for again, ms: longer after each time, for a line that is only slow. */
const QUIET = [6000, 12000, 25000, 45000]
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * A file, however unsteady the line. A mobile connection can go silent without ever failing: a plain fetch then waits
 * for good, and one such file kept the whole atlas from opening. Silence and lost connections are tried again until the
 * file is there; only an answer that says it is not (404 and the like) or a server failing time after time ends in an error.
 */
export async function fetchSteady(url: string): Promise<ArrayBuffer> {
  let refused = 0
  for (let n = 0; ; n++) {
    const stop = new AbortController()
    let timer = 0
    const heard = () => {
      clearTimeout(timer)
      timer = window.setTimeout(() => stop.abort(), QUIET[Math.min(n, QUIET.length - 1)])
    }
    heard()
    try {
      const res = await fetch(url, { signal: stop.signal })
      if (!res.ok) {
        stop.abort()
        const passing = res.status >= 500 || res.status === 429 || res.status === 408
        if (!passing || ++refused > 5) throw new HttpError(`${res.status} ${url}`)
      } else if (!res.body) return await res.arrayBuffer()
      else {
        const chunks: Uint8Array<ArrayBuffer>[] = []
        const reader = res.body.getReader()
        for (;;) {
          heard()
          const { done, value } = await reader.read()
          if (done) return await new Blob(chunks).arrayBuffer()
          chunks.push(value)
        }
      }
    } catch (e) {
      if (e instanceof HttpError) throw e
    } finally {
      clearTimeout(timer)
    }
    await wait(Math.min(4000, 400 * 2 ** n) * (0.7 + Math.random() * 0.6))
  }
}
class HttpError extends Error {}
