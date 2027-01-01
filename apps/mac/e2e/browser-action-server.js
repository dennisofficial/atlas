import { createServer } from 'node:http'

import { FORM_PAGE } from './browser-action-form-page.js'
import { FRICTION_PAGE } from './browser-action-friction-page.js'
import {
  FRAME_PAGE,
  FRAME_TOOLS_PAGE,
  LARGE_PAGE,
  NEXT_PAGE,
  PAGE,
  TOOLS_PAGE,
} from './browser-action-pages.js'

const serve = (crossOrigin) =>
  new Promise((resolve, reject) => {
    const server = createServer((request, response) => {
      if (request.url === '/download') {
        response.writeHead(200, {
          'content-type': 'text/csv',
          'content-disposition': 'attachment; filename="report.csv"',
        })
        response.end('a,b\n1,2\n')
        return
      }
      if (request.url === '/hang') return
      if (request.url === '/beat') {
        response.writeHead(200, { 'content-type': 'text/plain' })
        response.end('ok')
        return
      }
      if (request.url === '/missing') {
        response.writeHead(404, { 'content-type': 'text/plain' })
        response.end('not found')
        return
      }
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      const pages = {
        '/next': NEXT_PAGE,
        '/form': FORM_PAGE,
        '/friction': FRICTION_PAGE,
        '/tools': TOOLS_PAGE,
        '/large': LARGE_PAGE,
        '/frame-same': FRAME_PAGE('Same'),
        '/frame-cross': FRAME_PAGE('Cross'),
      }
      response.end((pages[request.url] ?? PAGE).replace('__CROSS__', crossOrigin))
    })
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => resolve(server))
  })

const serveCross = () =>
  new Promise((resolve, reject) => {
    const server = createServer((request, response) => {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      response.end(request.url === '/frame-tools' ? FRAME_TOOLS_PAGE : FRAME_PAGE('Cross'))
    })
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => resolve(server))
  })

export const startFixtureServers = async () => {
  const cross = await serveCross()
  const crossOrigin = `http://localhost:${cross.address().port}`
  const server = await serve(crossOrigin)
  return { server, cross, crossOrigin, port: server.address().port }
}
