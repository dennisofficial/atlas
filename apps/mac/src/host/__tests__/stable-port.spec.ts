import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  HOST_PORT_FILE,
  HOST_TLS_PORT_FILE,
  readHostPort,
  readPort,
  startOnStablePort,
} from '../stable-port'

const servers: ReturnType<typeof Bun.serve>[] = []

const serve = (port: number) => {
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port,
    fetch: () => new Response('ok'),
  })
  servers.push(server)
  return { port: server.port as number }
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.stop(true)))
})

const freshHome = () => mkdtempSync(join(tmpdir(), 'atlas-port-'))

const file = HOST_PORT_FILE

describe('startOnStablePort', () => {
  test('remembers the first port and binds it again on the next launch', async () => {
    const home = freshHome()
    const first = await startOnStablePort({ home, file, start: serve })
    expect(readHostPort(home)).toBe(first.port)
    await servers.splice(0)[0]?.stop(true)
    const second = await startOnStablePort({ home, file, start: serve })
    expect(second.port).toBe(first.port)
  })

  test('waits for the previous host to release the remembered port so the origin stays the same', async () => {
    const home = freshHome()
    const previous = serve(0)
    writeFileSync(join(home, HOST_PORT_FILE), String(previous.port))
    setTimeout(() => void servers.splice(0)[0]?.stop(true), 300)
    const started = await startOnStablePort({ home, file, start: serve })
    expect(started.port).toBe(previous.port)
  })

  test('falls back to a free port and remembers it when the old one stays taken', async () => {
    const home = freshHome()
    const squatter = serve(0)
    writeFileSync(join(home, HOST_PORT_FILE), String(squatter.port))
    const started = await startOnStablePort({ home, file, start: serve, releaseWaitMs: 200 })
    expect(started.port).not.toBe(squatter.port)
    expect(readFileSync(join(home, HOST_PORT_FILE), 'utf8')).toBe(String(started.port))
  })

  test('ignores a corrupt port file', async () => {
    const home = freshHome()
    writeFileSync(join(home, HOST_PORT_FILE), 'not-a-port')
    expect(readHostPort(home)).toBeUndefined()
    const started = await startOnStablePort({ home, file, start: serve })
    expect(readHostPort(home)).toBe(started.port)
  })
})

const serveAsync = async (port: number) => {
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port,
    fetch: () => new Response('ok'),
  })
  servers.push(server)
  return { port: server.port as number }
}

describe('startOnStablePort with an async listener', () => {
  test('remembers the async listener port in its own file', async () => {
    const home = freshHome()
    const first = await startOnStablePort({
      home,
      file: HOST_TLS_PORT_FILE,
      start: serveAsync,
    })
    expect(readPort({ home, file: HOST_TLS_PORT_FILE })).toBe(first.port)
    expect(readHostPort(home)).toBeUndefined()
    await Promise.all(servers.splice(0).map((server) => server.stop(true)))
    const second = await startOnStablePort({
      home,
      file: HOST_TLS_PORT_FILE,
      start: serveAsync,
    })
    expect(second.port).toBe(first.port)
  })

  test('takes a free port when the remembered one stays taken', async () => {
    const home = freshHome()
    const squatter = serve(0)
    writeFileSync(join(home, HOST_TLS_PORT_FILE), String(squatter.port))
    const started = await startOnStablePort({
      home,
      file: HOST_TLS_PORT_FILE,
      start: serveAsync,
      releaseWaitMs: 200,
    })
    expect(started.port).not.toBe(squatter.port)
    expect(readPort({ home, file: HOST_TLS_PORT_FILE })).toBe(started.port)
  })
})
