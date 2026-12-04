import { afterEach, describe, expect, it } from 'bun:test'

import { TERMINAL_SOCKET_CLOSE } from '@dltech/atlas-protocol'

import type { TerminalHub } from '../ops/terminal/hub'
import type { TerminalSocketListener } from '../terminal-socket'
import { daemonTestToken } from '../testing'

import {
  bootTerminalSocket,
  connectTerminalSocket,
  expectRefusedSocket,
  openFakeTerminal,
  testTicket,
} from './terminal-socket-rig'

const TOKEN = daemonTestToken()
const ORIGINS = ['https://byatlas.io', 'https://*.byatlas.dev', 'http://localhost:*']
const WEB = { origin: 'https://byatlas.io' }
const CLOSE_TIMEOUT_MS = 2_000

const listeners: TerminalSocketListener[] = []

afterEach(() => {
  for (const listener of listeners.splice(0)) listener.stop()
})

const boot = (
  webOrigins: readonly string[] = ORIGINS,
): { hub: TerminalHub; port: number; stop(): void } => {
  const booted = bootTerminalSocket({ daemonToken: TOKEN, webOrigins })
  listeners.push(booted.listener)
  return {
    hub: booted.hub,
    port: booted.port,
    stop: () => booted.listener.closeAll('restarted'),
  }
}

const within = <T>(promise: Promise<T>): Promise<T> =>
  Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('the terminal socket stayed open')), CLOSE_TIMEOUT_MS),
    ),
  ])

const attachOf = (cursors: Array<{ terminalId: string; offset: number }>): unknown => ({
  t: 'attach',
  v: 1,
  ticket: testTicket({ daemonToken: TOKEN }),
  cursors,
})

describe('terminal socket', () => {
  it('answers GET /version and 404s every other plain request', async () => {
    const { port } = boot()
    const version = await fetch(`http://127.0.0.1:${port}/version`, { headers: WEB })
    expect(version.status).toBe(200)
    expect(await version.text()).not.toBe('')
    expect((await fetch(`http://127.0.0.1:${port}/elsewhere`, { headers: WEB })).status).toBe(404)
  })

  it('refuses an origin outside the web list and every request without one', async () => {
    const { port } = boot()
    const evil = await fetch(`http://127.0.0.1:${port}/`, {
      headers: { origin: 'https://evil.example' },
    })
    expect(evil.status).toBe(401)
    expect((await fetch(`http://127.0.0.1:${port}/`)).status).toBe(401)
    await expectRefusedSocket({ port, headers: { origin: 'https://evil.example' } })
    const preview = await connectTerminalSocket({
      port,
      headers: { origin: 'https://12345-abcdefghij.byatlas.dev' },
    })
    preview.close()
  })

  it('closes 4401 when the ticket is forged, signed with another key, or expired', async () => {
    const { port } = boot()
    const forged = await connectTerminalSocket({ port, headers: WEB })
    forged.send({ t: 'attach', v: 1, ticket: 'tt1.bad.signature', cursors: [] })
    expect(await within(forged.closed)).toEqual({
      code: TERMINAL_SOCKET_CLOSE.unauthorized,
      reason: 'unauthorized',
    })

    const foreign = await connectTerminalSocket({ port, headers: WEB })
    foreign.send({
      t: 'attach',
      v: 1,
      ticket: testTicket({ daemonToken: 'another-pod' }),
      cursors: [],
    })
    expect((await within(foreign.closed)).code).toBe(TERMINAL_SOCKET_CLOSE.unauthorized)

    const expired = await connectTerminalSocket({ port, headers: WEB })
    expired.send({
      t: 'attach',
      v: 1,
      ticket: testTicket({ daemonToken: TOKEN, ttlSeconds: -1 }),
      cursors: [],
    })
    expect((await within(expired.closed)).code).toBe(TERMINAL_SOCKET_CLOSE.unauthorized)
  })

  it('closes 4401 when the first frame is not an attach', async () => {
    const { port } = boot()
    const client = await connectTerminalSocket({ port, headers: WEB })
    client.send({ t: 'ping' })
    expect((await within(client.closed)).code).toBe(TERMINAL_SOCKET_CLOSE.unauthorized)
  })

  it('replays the scrollback for a cursor, then streams live output in order', async () => {
    const { hub, port } = boot()
    const terminal = openFakeTerminal({ hub, terminalId: 'term-1' })
    terminal.scrollback.push(Buffer.from('hello '))
    terminal.scrollback.push(Buffer.from('world'))

    const client = await connectTerminalSocket({ port, headers: WEB })
    client.send(attachOf([{ terminalId: 'term-1', offset: 0 }]))
    expect(await client.next()).toEqual({
      t: 'output',
      terminalId: 'term-1',
      offset: 0,
      data: Buffer.from('hello world').toString('base64'),
    })
    expect(await client.next()).toEqual({
      t: 'ready',
      sessionId: 'session-1',
      terminals: [{ terminalId: 'term-1', offset: 0, totalBytes: 11, exited: null }],
    })
    terminal.write('!')
    expect(await client.next()).toEqual({
      t: 'output',
      terminalId: 'term-1',
      offset: 11,
      data: Buffer.from('!').toString('base64'),
    })
    client.close()
  })

  it('resumes at the offset the live stream had reached', async () => {
    const { hub, port } = boot()
    const terminal = openFakeTerminal({ hub, terminalId: 'term-1' })
    terminal.scrollback.push(Buffer.from('abcdef'))

    const client = await connectTerminalSocket({ port, headers: WEB })
    client.send(attachOf([{ terminalId: 'term-1', offset: 4 }]))
    expect(await client.next()).toEqual({
      t: 'output',
      terminalId: 'term-1',
      offset: 4,
      data: Buffer.from('ef').toString('base64'),
    })
    expect(await client.next()).toEqual({
      t: 'ready',
      sessionId: 'session-1',
      terminals: [{ terminalId: 'term-1', offset: 4, totalBytes: 6, exited: null }],
    })
    client.close()
  })

  it('feeds input and resize to the terminal and answers a ping', async () => {
    const { hub, port } = boot()
    const terminal = openFakeTerminal({ hub, terminalId: 'term-1' })
    const client = await connectTerminalSocket({ port, headers: WEB })
    client.send(attachOf([{ terminalId: 'term-1', offset: 0 }]))
    expect(await client.next()).toEqual({
      t: 'output',
      terminalId: 'term-1',
      offset: 0,
      data: '',
    })
    expect(await client.next()).toEqual({
      t: 'ready',
      sessionId: 'session-1',
      terminals: [{ terminalId: 'term-1', offset: 0, totalBytes: 0, exited: null }],
    })

    client.send({ t: 'input', terminalId: 'term-1', data: 'ls\n' })
    expect(await client.next()).toEqual({
      t: 'output',
      terminalId: 'term-1',
      offset: 0,
      data: Buffer.from('ls\n').toString('base64'),
    })
    client.send({ t: 'resize', terminalId: 'term-1', cols: 120, rows: 40 })
    client.send({ t: 'ping' })
    const pong = await client.next()
    expect(pong.t).toBe('pong')
    expect(terminal.written).toEqual(['ls\n'])
    expect(terminal.resizes).toEqual([{ cols: 120, rows: 40 }])
    client.close()
  })

  it('answers a read from the scrollback, clamped to the retained window', async () => {
    const { hub, port } = boot()
    const terminal = openFakeTerminal({ hub, terminalId: 'term-1', scrollbackLimit: 4 })
    terminal.scrollback.push(Buffer.from('ab'))
    terminal.scrollback.push(Buffer.from('cdef'))

    const client = await connectTerminalSocket({ port, headers: WEB })
    client.send(attachOf([]))
    expect(await client.next()).toEqual({ t: 'ready', sessionId: 'session-1', terminals: [] })
    client.send({ t: 'read', terminalId: 'term-1', offset: 0, reqId: 'r1' })
    expect(await client.next()).toEqual({
      t: 'read',
      terminalId: 'term-1',
      reqId: 'r1',
      offset: 2,
      data: Buffer.from('cdef').toString('base64'),
      totalBytes: 6,
      exited: null,
    })
    client.close()
  })

  it('says lost for a terminal the daemon does not hold', async () => {
    const { port } = boot()
    const client = await connectTerminalSocket({ port, headers: WEB })
    client.send(attachOf([{ terminalId: 'ghost', offset: 0 }]))
    expect(await client.next()).toEqual({ t: 'lost', terminalId: 'ghost' })
    expect(await client.next()).toEqual({ t: 'ready', sessionId: 'session-1', terminals: [] })
    client.send({ t: 'read', terminalId: 'ghost', offset: 0, reqId: 'r1' })
    expect(await client.next()).toEqual({ t: 'lost', terminalId: 'ghost' })
    client.close()
  })

  it('sends closed and closes the socket when the daemon goes away', async () => {
    const { port, stop } = boot()
    const client = await connectTerminalSocket({ port, headers: WEB })
    client.send(attachOf([]))
    expect(await client.next()).toEqual({ t: 'ready', sessionId: 'session-1', terminals: [] })
    stop()
    expect(await client.next()).toEqual({ t: 'closed', reason: 'restarted' })
    expect(await within(client.closed)).toEqual({ code: 1000, reason: 'restarted' })
  })

  it('streams a terminal opened after the attach', async () => {
    const { hub, port } = boot()
    const client = await connectTerminalSocket({ port, headers: WEB })
    client.send(attachOf([]))
    expect(await client.next()).toEqual({ t: 'ready', sessionId: 'session-1', terminals: [] })
    const terminal = openFakeTerminal({ hub, terminalId: 'term-2' })
    terminal.write('late')
    expect(await client.next()).toEqual({
      t: 'output',
      terminalId: 'term-2',
      offset: 0,
      data: Buffer.from('late').toString('base64'),
    })
    terminal.write('!')
    expect(await client.next()).toEqual({
      t: 'output',
      terminalId: 'term-2',
      offset: 4,
      data: Buffer.from('!').toString('base64'),
    })
    client.close()
  })

  it('caps the attached sockets at four and replaces the oldest', async () => {
    const { port } = boot()
    const clients = []
    for (let index = 0; index < 4; index += 1) {
      const client = await connectTerminalSocket({ port, headers: WEB })
      client.send(attachOf([]))
      expect(await client.next()).toEqual({ t: 'ready', sessionId: 'session-1', terminals: [] })
      clients.push(client)
    }
    const fifth = await connectTerminalSocket({ port, headers: WEB })
    fifth.send(attachOf([]))
    const oldest = clients[0]
    if (oldest === undefined) throw new Error('the first socket is missing')
    expect(await within(oldest.closed)).toEqual({
      code: TERMINAL_SOCKET_CLOSE.replaced,
      reason: 'replaced',
    })
    expect((await fifth.next()).t).toBe('ready')
    for (const client of [...clients.slice(1), fifth]) client.close()
  })

  it('does not count unauthenticated sockets against the cap', async () => {
    const { port } = boot()
    const attached = await connectTerminalSocket({ port, headers: WEB })
    attached.send(attachOf([]))
    expect(await attached.next()).toEqual({ t: 'ready', sessionId: 'session-1', terminals: [] })
    const idle = []
    for (let index = 0; index < 5; index += 1) {
      idle.push(await connectTerminalSocket({ port, headers: WEB }))
    }
    attached.send({ t: 'ping' })
    expect((await attached.next()).t).toBe('pong')
    for (const client of idle) client.close()
    attached.close()
  })
})
