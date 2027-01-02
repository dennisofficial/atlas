import { createServer, type ServerResponse } from 'node:http'

export const ENDLESS_BYTES = 64 * 2 ** 20
export const LARGE_BYTES = 3 * 2 ** 20

const CHUNK_BYTES = 64 * 2 ** 10
const BREAK_AFTER_MS = 300

const attach = (args: { response: ServerResponse; name: string; bytes: number }): void => {
  args.response.writeHead(200, {
    'content-type': 'application/octet-stream',
    'content-disposition': `attachment; filename="${args.name}"`,
    'content-length': args.bytes,
  })
}

const ROUTES: Record<string, (response: ServerResponse) => void> = {
  '/endless': (response) => {
    attach({ response, name: 'big.bin', bytes: ENDLESS_BYTES })
    response.write(new Uint8Array(CHUNK_BYTES))
  },
  '/large': (response) => {
    attach({ response, name: 'large.bin', bytes: LARGE_BYTES })
    response.end(new Uint8Array(LARGE_BYTES))
  },
  '/broken': (response) => {
    attach({ response, name: 'broken.bin', bytes: ENDLESS_BYTES })
    response.write(new Uint8Array(CHUNK_BYTES))
    setTimeout(() => response.destroy(), BREAK_AFTER_MS)
  },
}

export const startDownloadSite = async () => {
  const server = createServer((request, response) => {
    const route = ROUTES[request.url ?? '']
    if (route !== undefined) return route(response)
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    response.end('<!doctype html><title>Downloads</title><h1>Ready</h1>')
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('the site has no port')

  return {
    url: (path: string): string => `http://127.0.0.1:${address.port}${path}`,
    stop: async (): Promise<void> => {
      server.closeAllConnections()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    },
  }
}

export type DownloadSite = Awaited<ReturnType<typeof startDownloadSite>>
