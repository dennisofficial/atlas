const base = process.env.ATLAS_REGISTRY_BASE
if (base === undefined || base === '') throw new Error('ATLAS_REGISTRY_BASE is not set')

const realFetch = globalThis.fetch
const requested = []

const urlOf = (input) => {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.href
  return input.url
}

globalThis.fetch = (input, init) => {
  const url = new URL(urlOf(input))
  if (url.host === 'ui.shadcn.com') {
    const next = `${base}${url.pathname}${url.search}`
    requested.push(next)
    return realFetch(next, init)
  }
  if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') {
    requested.push(url.href)
    return realFetch(input, init)
  }
  throw new Error(`The shadcn CLI tried to reach ${url.href}, outside the fixture server`)
}

process.on('exit', () => {
  const path = process.env.ATLAS_SMOKE_FETCH_LOG
  if (path === undefined) return
  require('node:fs').writeFileSync(path, `${requested.join('\n')}\n`)
})
