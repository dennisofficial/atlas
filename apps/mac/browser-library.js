const HISTORY_LIMIT = 1000
const NAVIGABLE_PROTOCOLS = new Set(['http:', 'https:'])

const SENSITIVE_PARAMS = new Set([
  'access_token',
  'api_key',
  'apikey',
  'auth',
  'authorization',
  'code',
  'credential',
  'id_token',
  'key',
  'otp',
  'password',
  'refresh_token',
  'secret',
  'session',
  'sessionid',
  'sig',
  'signature',
  'state',
  'token',
])

const KINDS = new Set(['bookmark', 'unbookmark', 'forget', 'clearHistory'])

const decodeName = (raw) => {
  try {
    return decodeURIComponent(raw.replace(/\+/g, ' '))
  } catch {
    return raw
  }
}

const isSensitiveName = (pair) => {
  const equals = pair.indexOf('=')
  const rawName = equals === -1 ? pair : pair.slice(0, equals)
  return SENSITIVE_PARAMS.has(decodeName(rawName).toLowerCase())
}

const dropSensitiveParams = (params) => {
  for (const name of [...params.keys()]) {
    if (SENSITIVE_PARAMS.has(name.toLowerCase())) params.delete(name)
  }
}

const stripSensitivePairs = (query) =>
  query
    .split('&')
    .filter((pair) => !isSensitiveName(pair))
    .join('&')

const scrubHash = (hash) => {
  const question = hash.indexOf('?')
  if (question !== -1) {
    const route = hash.slice(0, question)
    const kept = stripSensitivePairs(hash.slice(question + 1))
    return kept === '' ? route : `${route}?${kept}`
  }
  return hash.includes('=') ? stripSensitivePairs(hash) : hash
}

export function storedUrl(value) {
  if (typeof value !== 'string' || value === '') return undefined
  let url
  try {
    url = new URL(value)
  } catch {
    return undefined
  }
  if (!NAVIGABLE_PROTOCOLS.has(url.protocol)) return undefined
  url.username = ''
  url.password = ''
  dropSensitiveParams(url.searchParams)
  const hash = url.hash.slice(1)
  if (hash !== '') {
    const scrubbed = scrubHash(hash)
    url.hash = scrubbed === '' ? '' : `#${scrubbed}`
  }
  return url.toString()
}

const storedTitleOf = (title) => (typeof title === 'string' ? (storedUrl(title) ?? title) : '')

const entryOf = (value) => {
  const url = storedUrl(value?.url)
  if (url === undefined) return undefined
  return {
    url,
    title: storedTitleOf(value.title),
    at: Number.isFinite(value.at) ? value.at : Date.now(),
  }
}

const copyOf = ({ url, title, at }) => ({ url, title, at })

const uniqueByUrl = (entries) => {
  const seen = new Set()
  const kept = []
  for (const entry of entries) {
    if (seen.has(entry.url)) continue
    seen.add(entry.url)
    kept.push(entry)
  }
  return kept
}

const newestFirst = (list, limit = Infinity) => {
  const entries = Array.isArray(list)
    ? list
        .map(entryOf)
        .filter((entry) => entry !== undefined)
        .sort((left, right) => right.at - left.at)
    : []
  return entries.slice(0, limit)
}

const dropWhere = (list, predicate) => {
  for (let index = list.length - 1; index >= 0; index -= 1) {
    if (predicate(list[index])) list.splice(index, 1)
  }
}

const documentTitle = (contents) =>
  typeof contents.getTitle === 'function' ? contents.getTitle() : ''

export function createBrowserLibrary({ initial = {}, changed = () => {} } = {}) {
  const bookmarks = uniqueByUrl(newestFirst(initial.bookmarks))
  const history = newestFirst(initial.history, HISTORY_LIMIT)
  const currents = new WeakMap()
  const tracked = new WeakSet()

  const commit = (contents, url) => {
    const stored = storedUrl(url)
    if (stored === undefined) return
    const entry = { url: stored, title: storedTitleOf(documentTitle(contents)), at: Date.now() }
    currents.set(contents, entry)
    history.unshift(entry)
    if (history.length > HISTORY_LIMIT) history.length = HISTORY_LIMIT
    changed()
  }

  const retitle = (contents, title) => {
    const entry = currents.get(contents)
    const next = storedTitleOf(title)
    if (entry === undefined || entry.title === next || !history.includes(entry)) return
    entry.title = next
    changed()
  }

  const track = (contents) => {
    if (contents === undefined || contents === null || tracked.has(contents)) return () => {}
    tracked.add(contents)

    const handleNavigate = (_event, url) => commit(contents, url)
    const handleInPageNavigate = (_event, url, isMainFrame) => {
      if (isMainFrame === false) return
      commit(contents, url)
    }
    const handleTitle = (_event, title) => retitle(contents, title)
    const detach = () => {
      try {
        contents.removeListener('did-navigate', handleNavigate)
        contents.removeListener('did-navigate-in-page', handleInPageNavigate)
        contents.removeListener('page-title-updated', handleTitle)
        contents.removeListener('destroyed', detach)
      } catch {
        return
      }
    }

    contents.on('did-navigate', handleNavigate)
    contents.on('did-navigate-in-page', handleInPageNavigate)
    contents.on('page-title-updated', handleTitle)
    contents.on('destroyed', detach)
    commit(contents, typeof contents.getURL === 'function' ? contents.getURL() : '')
    return detach
  }

  const bookmark = ({ url, title }) => {
    const stored = storedUrl(url)
    if (stored === undefined)
      throw new Error(`a bookmark needs an http or https address, not ${String(url)}`)
    dropWhere(bookmarks, (entry) => entry.url === stored)
    bookmarks.unshift({ url: stored, title: storedTitleOf(title), at: Date.now() })
    changed()
    return true
  }

  const unbookmark = ({ url }) => {
    const stored = storedUrl(url)
    if (stored === undefined) return false
    const before = bookmarks.length
    dropWhere(bookmarks, (entry) => entry.url === stored)
    if (bookmarks.length === before) return false
    changed()
    return true
  }

  const forget = ({ url }) => {
    const stored = storedUrl(url)
    if (stored === undefined) return false
    const before = history.length
    dropWhere(history, (entry) => entry.url === stored)
    if (history.length === before) return false
    changed()
    return true
  }

  const clearHistory = () => {
    if (history.length === 0) return false
    history.length = 0
    changed()
    return true
  }

  const action = (request) => {
    if (request === null || typeof request !== 'object' || !KINDS.has(request.kind))
      throw new Error(`a browser library action has one of ${[...KINDS].join(', ')}`)
    const handlers = { bookmark, unbookmark, forget, clearHistory }
    return handlers[request.kind](request) === true
  }

  const snapshot = () => ({
    bookmarks: bookmarks.map(copyOf),
    history: history.map(copyOf),
  })

  return { track, snapshot, action }
}
