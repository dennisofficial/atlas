import { expect } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ECallStatus, type CallOp, type CallResult, type DaemonFrame } from '@dltech/atlas-protocol'
import type { DaemonSession } from '@dltech/atlas-protocol/testing'

import { shutdownKeeper } from '../keeper/connect'
import { connectWebSocket, daemonTestEnv, daemonTestToken, spawnDaemon } from '../testing'

const ENTRY = join(import.meta.dir, '../index.ts')

type Running = Awaited<ReturnType<typeof spawnDaemon>>

export type Rig = {
  home: string
  daemon(): Running
  session(): DaemonSession
  bootId(): string
  send(args: { key: string; op: CallOp; fromOffset?: number }): void
  call(op: CallOp): Promise<CallResult>
  value(op: CallOp): Promise<unknown>
  result(key: string): Promise<CallResult>
  outputOf(key: string): string
  replace(whileAway?: () => Promise<void>): Promise<number>
  crash(whileAway?: () => Promise<void>): Promise<void>
  crashUnattended(): Promise<number>
  terminate(): Promise<void>
  close(): Promise<void>
}

export const freePort = (): number => {
  const probe = Bun.serve({ port: 0, fetch: () => new Response() })
  const { port } = probe
  void probe.stop(true)
  if (port === undefined) throw new Error('no free port')
  return port
}

export const startRig = async (args?: { entry?: string }): Promise<Rig> => {
  const entry = args?.entry ?? ENTRY
  const home = mkdtempSync(join(tmpdir(), 'atlas-keeper-'))
  const env = daemonTestEnv(home)
  let running = await spawnDaemon({ entry, env })
  let session: DaemonSession
  let epoch = 0
  let calls = 0
  let seen: DaemonFrame[] = []

  const connect = async (): Promise<void> => {
    epoch += 1
    session = await connectWebSocket(running.port)
    session.send({ kind: 'hello', sessionId: 'keeper', epoch, token: daemonTestToken() })
    await session.until((frame) => frame.kind === 'hello-reply', { label: 'hello-reply' })
  }
  await connect()

  const leave = (): void => {
    seen = [...seen, ...session.frames()]
    session.close()
  }

  const send: Rig['send'] = (args) =>
    session.send({
      kind: 'run',
      key: args.key,
      epoch,
      op: args.op,
      ...(args.fromOffset === undefined ? {} : { fromOffset: args.fromOffset }),
    })

  const result: Rig['result'] = async (key) => {
    const frame = await session.until((next) => next.kind === 'result' && next.key === key, {
      timeoutMs: 20_000,
      label: `result ${key}`,
    })
    if (frame.kind !== 'result') throw new Error('unreachable')
    return frame.result
  }

  const call: Rig['call'] = (op) => {
    calls += 1
    const key = `keeper-call-${calls}`
    send({ key, op })
    return result(key)
  }

  const boot = async (): Promise<void> => {
    running = await spawnDaemon({ entry, env })
    await connect()
  }

  const stop = async (signal: 'SIGKILL' | 'SIGTERM'): Promise<void> => {
    leave()
    running.child.kill(signal)
    await running.child.exited
  }

  return {
    home,
    daemon: () => running,
    session: () => session,
    bootId: () => running.bootId,
    send,
    call,
    value: async (op) => {
      const answer = await call(op)
      if (answer.status !== ECallStatus.Ok) {
        throw new Error(`${op.op} failed: ${JSON.stringify(answer.error)}`)
      }
      return answer.value
    },
    result,
    outputOf: (key) => {
      const chunks = [...seen, ...session.frames()].flatMap((frame) =>
        frame.kind === 'output' && frame.key === key ? [frame] : [],
      )
      let text = ''
      for (const chunk of chunks) {
        expect(chunk.offset).toBe(Buffer.byteLength(text))
        text += Buffer.from(chunk.bytes, 'base64').toString()
      }
      return text
    },
    replace: async (whileAway) => {
      const startedAt = performance.now()
      const exiting = running.child
      const accepted = await fetch(`http://127.0.0.1:${running.port}/restart`, {
        method: 'POST',
        headers: { authorization: `Bearer ${daemonTestToken()}` },
      })
      expect(accepted.status).toBe(202)
      expect(await exiting.exited).toBe(0)
      leave()
      await whileAway?.()
      await boot()
      return performance.now() - startedAt
    },
    crash: async (whileAway) => {
      await stop('SIGKILL')
      await whileAway?.()
      await boot()
    },
    crashUnattended: async () => {
      await stop('SIGKILL')
      running = await spawnDaemon({ entry, env })
      return running.port
    },
    terminate: async () => {
      await stop('SIGTERM')
      await boot()
    },
    close: async () => {
      await stop('SIGTERM')
      await shutdownKeeper(join(home, 'daemon'))
      rmSync(home, { recursive: true, force: true })
    },
  }
}
