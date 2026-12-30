class HttpError extends Error {}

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

/**
 * One large file as a stream, under the same rule. What has arrived is kept: after a silence or a lost connection only the
 * rest is asked for, so a poor line still gets to the end. `early` is an answer already on its way.
 */
export function steadyStream(
  url: string,
  size: number,
  early: Promise<Response> | undefined,
  heard: (b: Uint8Array<ArrayBuffer>) => void,
): ReadableStream<Uint8Array<ArrayBuffer>> {
  let at = 0
  let tries = 0
  let refused = 0
  let reader: ReadableStreamDefaultReader<Uint8Array<ArrayBuffer>> | null = null
  /** Bytes to pass over when a server sends the file from its start again. */
  let skip = 0
  let stop = new AbortController()
  const inTime = <R>(p: Promise<R>) => {
    let timer = 0
    const silence = new Promise<never>((_, no) => {
      timer = window.setTimeout(() => no(new Error('silence')), QUIET[Math.min(tries, QUIET.length - 1)])
    })
    return Promise.race([p, silence]).finally(() => clearTimeout(timer))
  }
  const drop = () => {
    reader?.cancel().catch(() => {})
    reader = null
    stop.abort()
    stop = new AbortController()
  }
  const connect = async () => {
    const first = early
    early = undefined
    // Given up on, it must not go on loading beside its replacement.
    if (first) stop.signal.addEventListener('abort', () => first.then((r) => (r.body?.locked ? undefined : r.body?.cancel())).catch(() => {}))
    const res = await inTime(first ?? fetch(url, { signal: stop.signal, headers: at ? { Range: `bytes=${at}-` } : {} }))
    if (!res.ok || !res.body) {
      const passing = res.status >= 500 || res.status === 429 || res.status === 408
      if (!passing || ++refused > 5) throw new HttpError(`${res.status} ${url}`)
      throw new Error(String(res.status))
    }
    skip = res.status === 206 ? 0 : at
    reader = res.body.getReader()
  }
  return new ReadableStream({
    async pull(out) {
      for (;;) {
        try {
          if (!reader) await connect()
          const { done, value } = await inTime(reader!.read())
          if (done) {
            if (at >= size) return out.close()
            throw new Error('cut short')
          }
          const b = skip ? value.subarray(Math.min(skip, value.length)) : value
          skip -= value.length - b.length
          if (!b.length) continue
          at += b.length
          tries = 0
          heard(b)
          return out.enqueue(b)
        } catch (e) {
          drop()
          if (e instanceof HttpError) throw e
          await wait(Math.min(4000, 400 * 2 ** tries++) * (0.7 + Math.random() * 0.6))
        }
      }
    },
    cancel: drop,
  })
}
