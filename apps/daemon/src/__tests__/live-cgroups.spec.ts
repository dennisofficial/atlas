import { describe, expect, it } from 'bun:test'

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { EExecOutcome, EProtection } from '@dltech/atlas-protocol'

import { realDaemonTarget } from '../testing'
import { waitUntil } from './box-rig'

const live = process.env.ATLAS_LIVE_SANDBOX === '1'

describe.skipIf(!live)('daemon on a real cgroup v2 sandbox', () => {
  const target = realDaemonTarget({
    name: 'live',
    entry: join(import.meta.dir, '../index.ts'),
    realCgroups: true,
  })

  it('reports applied protection, boxes each call, and reports an OOM kill', async () => {
    const handle = await target.start()
    try {
      const session = await handle.connect()
      session.send({ kind: 'hello', sessionId: 's', epoch: 1, token: handle.token })
      const health = await session.until((frame) => frame.kind === 'health')
      if (health.kind !== 'health') throw new Error('no health')
      expect(health.protection.cgroups.status).toBe(EProtection.Applied)
      expect(health.protection.oomScoreAdj.status).toBe(EProtection.Applied)

      session.send({
        kind: 'run',
        key: 'live-box',
        epoch: 1,
        op: { op: 'exec', argv: ['/bin/sh', '-c', 'cat /proc/self/cgroup'] },
      })
      await session.until((frame) => frame.kind === 'result' && frame.key === 'live-box')
      const box = session
        .frames()
        .filter((frame) => frame.kind === 'output' && frame.key === 'live-box')
        .map((frame) =>
          frame.kind === 'output' ? Buffer.from(frame.bytes, 'base64').toString() : '',
        )
        .join('')
      expect(box).toMatch(/atlas-work\/w-\d+-[0-9a-f]{12}/)
      expect(readFileSync('/proc/self/oom_score_adj', 'utf8').trim()).not.toBe('-900')

      session.send({
        kind: 'run',
        key: 'live-oom',
        epoch: 1,
        op: {
          op: 'exec',
          argv: [
            '/bin/sh',
            '-c',
            'echo 64M > "$(echo /sys/fs/cgroup/atlas-work/w-$$-*)/memory.max"; head -c 512M /dev/zero | tail',
          ],
        },
      })
      const oom = await session.until(
        (frame) => frame.kind === 'result' && frame.key === 'live-oom',
        {
          timeoutMs: 60_000,
        },
      )
      if (oom.kind !== 'result' || oom.result.status !== 'ok' || oom.result.op !== 'exec') {
        throw new Error(`unexpected ${JSON.stringify(oom)}`)
      }
      expect(oom.result.value.outcome).toBe(EExecOutcome.OomKilled)
      expect(
        session
          .frames()
          .some((frame) => frame.kind === 'event' && frame.event.type === 'exec.oom-kill'),
      ).toBe(true)
    } finally {
      await handle.stop()
    }
  }, 90_000)

  it('reports a grandchild killed by the kernel as the command running out of memory', async () => {
    const handle = await target.start()
    try {
      const session = await handle.connect()
      session.send({ kind: 'hello', sessionId: 's', epoch: 1, token: handle.token })
      await session.until((frame) => frame.kind === 'health')
      session.send({
        kind: 'run',
        key: 'live-grandchild-oom',
        epoch: 1,
        op: {
          op: 'exec',
          argv: [
            '/bin/sh',
            '-c',
            'echo 64M > "$(echo /sys/fs/cgroup/atlas-work/w-$$-*)/memory.max"; sh -c "head -c 512M /dev/zero | tail"',
          ],
        },
      })
      const oom = await session.until(
        (frame) => frame.kind === 'result' && frame.key === 'live-grandchild-oom',
        { timeoutMs: 60_000 },
      )
      if (oom.kind !== 'result' || oom.result.status !== 'ok' || oom.result.op !== 'exec') {
        throw new Error(`unexpected ${JSON.stringify(oom)}`)
      }
      expect(oom.result.value.outcome).toBe(EExecOutcome.OomKilled)
      expect(oom.result.value.memory?.commandLimitBytes).toBeGreaterThan(0)
      const incident = session
        .frames()
        .flatMap((frame) =>
          frame.kind === 'event' && frame.event.type === 'pod.oom' ? [frame.event.incident] : [],
        )
        .find((candidate) => candidate.scope === 'command')
      expect(incident?.processes).toBeGreaterThanOrEqual(1)
    } finally {
      await handle.stop()
    }
  }, 90_000)

  it('removes the box of a command that ended and never reports it as out of memory', async () => {
    const handle = await target.start()
    try {
      const session = await handle.connect()
      session.send({ kind: 'hello', sessionId: 's', epoch: 1, token: handle.token })
      await session.until((frame) => frame.kind === 'health')
      session.send({
        kind: 'run',
        key: 'live-cleanup',
        epoch: 1,
        op: { op: 'exec', argv: ['/bin/sh', '-c', 'cat /proc/self/cgroup'] },
      })
      const done = await session.until(
        (frame) => frame.kind === 'result' && frame.key === 'live-cleanup',
      )
      if (done.kind !== 'result' || done.result.status !== 'ok' || done.result.op !== 'exec') {
        throw new Error(`unexpected ${JSON.stringify(done)}`)
      }
      const printed = session
        .frames()
        .filter((frame) => frame.kind === 'output' && frame.key === 'live-cleanup')
        .map((frame) =>
          frame.kind === 'output' ? Buffer.from(frame.bytes, 'base64').toString() : '',
        )
        .join('')
      const name = /atlas-work\/(w-\d+-[0-9a-f]{12})/.exec(printed)?.[1]
      if (name === undefined) throw new Error(`no box in ${printed}`)

      expect(done.result.value.outcome).toBe(EExecOutcome.Exited)
      await waitUntil({ check: () => !existsSync(`/sys/fs/cgroup/atlas-work/${name}`) })
      expect(
        session.frames().some((frame) => frame.kind === 'event' && frame.event.type === 'pod.oom'),
      ).toBe(false)
    } finally {
      await handle.stop()
    }
  }, 30_000)
})
