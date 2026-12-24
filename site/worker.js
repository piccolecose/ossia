// Safari only plays a video when the server can send part of it, and static assets cannot.
export default {
  async fetch(request, { ASSETS }) {
    const asset = await ASSETS.fetch(request.url)
    const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get('range') ?? '')
    if (!asset.ok || !range) return asset
    const body = await asset.arrayBuffer()
    const start = Number(range[1])
    const end = Math.min(range[2] ? Number(range[2]) : Infinity, body.byteLength - 1)
    const headers = new Headers(asset.headers)
    headers.set('accept-ranges', 'bytes')
    if (start > end) {
      headers.set('content-range', `bytes */${body.byteLength}`)
      return new Response(null, { status: 416, headers })
    }
    headers.set('content-range', `bytes ${start}-${end}/${body.byteLength}`)
    headers.set('content-length', String(end - start + 1))
    return new Response(body.slice(start, end + 1), { status: 206, headers })
  },
}
