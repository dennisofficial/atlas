import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync } from 'node:fs'
import { createServer } from 'node:https'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const throwawayCertificate = () => {
  const directory = mkdtempSync(join(tmpdir(), 'atlas-sign-in-tls-'))
  const key = join(directory, 'key.pem')
  const cert = join(directory, 'cert.pem')
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=shop.test',
    ].concat(['-keyout', key, '-out', cert]),
    { stdio: 'ignore' },
  )
  return { key: readFileSync(key), cert: readFileSync(cert) }
}

const cookiesOf = (request) =>
  Object.fromEntries(
    (request.headers.cookie ?? '')
      .split('; ')
      .filter(Boolean)
      .map((pair) => [pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1)]),
  )

const pageOf = ({ title, body = '' }) =>
  `<!doctype html><meta charset="utf-8"><title>${title}</title><h1>${title}</h1>${body}`

const SESSION_COOKIES = ['sid', '__Host-csrf']

const REWRITE_WHEN_GONE = `
  const loop = new MessageChannel()
  loop.port1.onmessage = () => {
    if (!document.cookie.includes('live=1')) document.cookie = 'live=1; Path=/; Secure'
    loop.port2.postMessage(0)
  }
  loop.port2.postMessage(0)
`

const routesOf = ({ token, port }) => ({
  'shop.test/login': () => ({
    title: 'Signing in',
    set: [
      `sid=${token}; Path=/; HttpOnly; Secure; SameSite=Lax`,
      `__Host-csrf=${token}; Path=/; Secure; SameSite=Strict`,
      `remember=1; Domain=shop.test; Path=/; Max-Age=3600; Secure; Priority=High`,
    ],
  }),
  'shop.test/logout': () => ({
    title: 'Signing out',
    set: [
      ...SESSION_COOKIES.map((name) => `${name}=; Path=/; Max-Age=0; Secure`),
      'remember=; Domain=shop.test; Path=/; Max-Age=0; Secure',
    ],
  }),
  'shop.test/relogin': () => ({
    title: 'Signed in again',
    set: [
      `sid=fresh-${token}; Path=/; HttpOnly; Secure; SameSite=Lax`,
      `fresh=${token}; Path=/; HttpOnly; Secure`,
    ],
  }),
  'shop.test/stale': () => ({ title: 'Stale', set: ['stale=1; Path=/; Secure'] }),
  'shop.test/embed': () => ({
    title: 'Embed',
    set: [`chip=${token}; Path=/; Secure; SameSite=None; Partitioned`],
  }),
  'shop.test/embed-logout': () => ({
    title: 'Embed signed out',
    set: ['chip=; Path=/; Max-Age=0; Secure; SameSite=None; Partitioned'],
  }),
  'shop.test/embed-check': () => ({ title: 'Embed check' }),
  'shop.test/live': () => ({ title: 'Live', body: `<script>${REWRITE_WHEN_GONE}</script>` }),
  'shop.test/': (cookies) => ({ title: cookies.sid === token ? 'Signed in' : 'Signed out' }),
  'other.test/login': () => ({
    title: 'Other',
    set: [`other=${token}; Path=/; HttpOnly; Secure`],
  }),
  'partner.test/': (_cookies, url) => ({
    title: 'Partner',
    body: `<iframe src="https://shop.test:${port()}${url.searchParams.get('frame')}"></iframe>`,
  }),
})

export async function startSignInServer() {
  const token = randomUUID()
  const requests = []
  let listening
  const routes = routesOf({ token, port: () => listening })
  const server = createServer(throwawayCertificate(), (request, response) => {
    const host = (request.headers.host ?? '').split(':')[0]
    const url = new URL(request.url ?? '/', `https://${host}`)
    const cookies = cookiesOf(request)
    requests.push({ host, path: url.pathname, cookies })
    const route = routes[`${host}${url.pathname}`]
    if (route === undefined) {
      response.writeHead(404)
      response.end()
      return
    }
    const page = route(cookies, url)
    response.writeHead(200, {
      'content-type': 'text/html',
      'cache-control': 'no-store',
      ...(page.set === undefined ? {} : { 'set-cookie': page.set }),
    })
    response.end(pageOf(page))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  listening = server.address().port
  const urlOf = (host, path) => `https://${host}:${listening}${path}`
  const lastSeen = (host, path) =>
    requests.findLast((entry) => entry.host === host && entry.path === path)?.cookies
  return { token, urlOf, lastSeen, close: () => server.close() }
}
