import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'bun:test'

import {
  EShellRunStatus,
  type CallOp,
  type DaemonFrame,
  type ServiceInfo,
  type ShellInfo,
} from '@dltech/atlas-protocol'

import { freePort, startRig, type Rig } from './keeper-rig'

const rigs: Rig[] = []

afterEach(async () => {
  for (const rig of rigs.splice(0)) await rig.close()
})

const boot = async (): Promise<Rig> => {
  const rig = await startRig()
  rigs.push(rig)
  return rig
}

const COUNTER = 'i=0; while true; do i=$((i+1)); echo $i; sleep 0.02; done'

const serviceCommand = `exec ${process.execPath} -e "Bun.serve({port:Number(process.env.PORT),fetch:()=>new Response(String(process.pid))}); console.log('up')"`

const shellsOf = async (rig: Rig): Promise<Map<string, ShellInfo>> => {
  const list = (await rig.value({ op: 'shells.list' })) as ShellInfo[]
  return new Map(list.map((info) => [info.shellId, info]))
}

const serviceOf = async (rig: Rig, serviceId: string): Promise<ServiceInfo | undefined> => {
  const list = (await rig.value({ op: 'services.list' })) as ServiceInfo[]
  return list.find((info) => info.serviceId === serviceId)
}

const textOf = async (rig: Rig, shellId: string): Promise<string> => {
  const read = (await rig.value({
    op: 'shells.read',
    shellId,
    offset: 0,
    limit: 1024 * 1024,
  })) as { bytes: string }
  return Buffer.from(read.bytes, 'base64').toString()
}

const countedLines = async (rig: Rig): Promise<number> => {
  const lines = (await textOf(rig, 'counter')).split('\n').slice(0, -1)
  expect(lines).toEqual(lines.map((_, index) => String(index + 1)))
  return lines.length
}

const outputArrived = (key: string) => (frame: DaemonFrame) =>
  frame.kind === 'output' && frame.key === key

const shellEnded = (rig: Rig, shellId: string) =>
  rig
    .session()
    .until(
      (frame) =>
        frame.kind === 'event' &&
        frame.event.type === 'shells.ended' &&
        frame.event.shellId === shellId,
      { timeoutMs: 20_000, label: `the end of ${shellId}` },
    )

const endings = (rig: Rig): string[] =>
  rig
    .session()
    .frames()
    .flatMap((frame) => {
      if (frame.kind !== 'event') return []
      if (frame.event.type === 'shells.ended') return [frame.event.shellId]
      if (frame.event.type === 'services.ended') return [frame.event.serviceId]
      return []
    })

const startForeground = async (rig: Rig, key: string): Promise<CallOp> => {
  const gate = join(rig.home, `${key}.gate`)
  const runs = join(rig.home, `${key}.runs`)
  const op: CallOp = {
    op: 'exec',
    argv: [
      '/bin/sh',
      '-c',
      `echo run >> ${runs}; echo start; while [ ! -f ${gate} ]; do sleep 0.02; done; echo end; exit 7`,
    ],
  }
  rig.send({ key, op })
  await rig.session().until(outputArrived(key), { timeoutMs: 20_000 })
  return op
}

const finishForeground = async (rig: Rig, key: string, op: CallOp): Promise<void> => {
  rig.send({ key, op, fromOffset: Buffer.byteLength('start\n') })
  writeFileSync(join(rig.home, `${key}.gate`), '')
  expect(await rig.result(key)).toMatchObject({
    status: 'ok',
    value: { exitCode: 7, outcome: 'exited', outputBytes: 10 },
  })
  expect(rig.outputOf(key)).toBe('start\nend\n')
  expect(readFileSync(join(rig.home, `${key}.runs`), 'utf8')).toBe('run\n')
}

const alive = (pid: number): boolean => existsSync(`/proc/${pid}/stat`)

describe('replacing the daemon', () => {
  it('keeps shells, services and a foreground call running with the same ids', async () => {
    const rig = await boot()
    const port = freePort()
    await rig.value({ op: 'shells.launch', shellId: 'counter', command: COUNTER, cwd: rig.home })
    await rig.value({
      op: 'shells.launch',
      shellId: 'reader',
      command: 'cat; echo done',
      cwd: rig.home,
      input: true,
    })
    await rig.value({
      op: 'shells.launch',
      shellId: 'timed',
      command: 'sleep 60',
      cwd: rig.home,
      timeoutMs: 3_000,
    })
    await rig.value({
      op: 'services.start',
      serviceId: 'web',
      command: serviceCommand,
      cwd: rig.home,
      port,
    })
    await rig.value({ op: 'shells.write', shellId: 'reader', data: 'before\n' })
    const op = await startForeground(rig, 'fg')
    const counterBefore = await countedLines(rig)
    const shellsBefore = await shellsOf(rig)
    const serviceBefore = await serviceOf(rig, 'web')
    const answerBefore = await (await fetch(`http://127.0.0.1:${port}`)).text()
    const bootId = rig.bootId()

    const pauseMs = await rig.replace()
    console.log(`replacement pause ${Math.round(pauseMs)} ms`)

    expect(rig.bootId()).toBe(bootId)
    const shellsAfter = await shellsOf(rig)
    for (const shellId of ['counter', 'reader']) {
      expect(shellsAfter.get(shellId)).toMatchObject({
        status: 'running',
        pid: shellsBefore.get(shellId)?.pid,
        startedAt: shellsBefore.get(shellId)?.startedAt,
      })
    }
    expect(await serviceOf(rig, 'web')).toMatchObject({
      status: 'ready',
      pid: serviceBefore?.pid,
      port,
    })
    expect(await (await fetch(`http://127.0.0.1:${port}`)).text()).toBe(answerBefore)
    await finishForeground(rig, 'fg', op)

    await rig.value({ op: 'shells.write', shellId: 'reader', data: 'after\n', end: true })
    expect(await shellEnded(rig, 'reader')).toMatchObject({
      event: { info: { status: 'exited', exitCode: 0 } },
    })
    expect(await textOf(rig, 'reader')).toBe('before\nafter\ndone\n')

    const timed = (await shellsOf(rig)).get('timed')
    if (timed?.status === EShellRunStatus.Running) await shellEnded(rig, 'timed')
    expect((await shellsOf(rig)).get('timed')?.status).toBe(EShellRunStatus.TimedOut)

    expect(await countedLines(rig)).toBeGreaterThan(counterBefore)
    expect(endings(rig).filter((id) => id === 'counter' || id === 'web')).toEqual([])
    expect(await rig.value({ op: 'shells.kill', shellId: 'counter' })).toMatchObject({
      status: 'killed',
    })
    expect(await rig.value({ op: 'services.stop', serviceId: 'web' })).toMatchObject({
      status: 'stopped',
    })
  }, 60_000)

  it('settles what ended while no daemon was there', async () => {
    const rig = await boot()
    const gate = join(rig.home, 'short.gate')
    await rig.value({
      op: 'shells.launch',
      shellId: 'short',
      command: `while [ ! -f ${gate} ]; do sleep 0.02; done; echo bye; exit 3`,
      cwd: rig.home,
    })
    const pid = (await shellsOf(rig)).get('short')?.pid ?? 0
    const op = await startForeground(rig, 'away')

    await rig.replace(async () => {
      writeFileSync(gate, '')
      writeFileSync(join(rig.home, 'away.gate'), '')
      while (alive(pid)) await Bun.sleep(10)
    })

    expect((await shellsOf(rig)).get('short')).toMatchObject({ status: 'exited', exitCode: 3 })
    expect(await textOf(rig, 'short')).toBe('bye\n')
    await finishForeground(rig, 'away', op)
  }, 60_000)

  it('resumes after a daemon crash without running anything twice', async () => {
    const rig = await boot()
    await rig.value({ op: 'shells.launch', shellId: 'counter', command: COUNTER, cwd: rig.home })
    const op = await startForeground(rig, 'crashed')
    const before = (await shellsOf(rig)).get('counter')
    const bootId = rig.bootId()

    await rig.crash()

    expect(rig.bootId()).toBe(bootId)
    expect((await shellsOf(rig)).get('counter')).toMatchObject({
      status: 'running',
      pid: before?.pid,
    })
    await finishForeground(rig, 'crashed', op)
  }, 60_000)

  it('stops the work and reports a new boot when the daemon is told to terminate', async () => {
    const rig = await boot()
    await rig.value({ op: 'shells.launch', shellId: 'counter', command: COUNTER, cwd: rig.home })
    const pid = (await shellsOf(rig)).get('counter')?.pid ?? 0
    const bootId = rig.bootId()

    await rig.terminate()

    expect(rig.bootId()).not.toBe(bootId)
    expect(alive(pid)).toBe(false)
    expect(await shellsOf(rig)).toEqual(new Map())
  }, 60_000)
})
