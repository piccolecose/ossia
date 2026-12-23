export type BrowserEvent = { id: string; version: number } | { goal: string; id?: string }

const RETRY_AFTER = [1_000, 5_000]

/** Report an event, trying again if the server is briefly unavailable or part way through a deploy. */
export async function send(event: BrowserEvent): Promise<void> {
  const start = Date.now()
  for (const delay of [...RETRY_AFTER, null]) {
    try {
      const { status } = await fetch(process.env.OSSIA_ENDPOINT ?? '/api/ossia', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...event, waited: Date.now() - start }),
        keepalive: true,
      })
      if (status < 500 && status !== 404) return
    } catch {}
    if (delay === null) return
    await new Promise((resolve) => {
      setTimeout(resolve, delay)
    })
  }
}
