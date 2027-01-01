import { afterEach, describe, expect, it, spyOn } from 'bun:test'

import { listProcesses, terminate, type PodProcess } from '../processes'
import { isRunning } from './browser-rig'

const MARKER = 'atlas-processes-spec'

describe.skipIf(process.platform !== 'linux')('terminate', () => {
  const children: Bun.Subprocess[] = []

  const start = async (script: string): Promise<PodProcess> => {
    const child = Bun.spawn({
      cmd: ['/bin/sh', '-c', script, MARKER],
      detached: true,
      stdout: 'ignore',
    })
    children.push(child)
    const deadline = Date.now() + 3_000
    for (;;) {
      const entry = (await listProcesses()).find(
        (found) => found.pid === child.pid && found.argv.includes(MARKER),
      )
      if (entry !== undefined) return entry
      if (Date.now() > deadline) throw new Error('the child did not appear')
      await Bun.sleep(10)
    }
  }

  const signalsTo = (kill: ReturnType<typeof spyOn<typeof process, 'kill'>>): unknown[] =>
    kill.mock.calls.filter(([, signal]) => signal !== 0).map(([, signal]) => signal)

  afterEach(() => {
    for (const child of children.splice(0)) child.kill('SIGKILL')
  })

  it('does not signal a process id that now belongs to another process', async () => {
    const entry = await start('sleep 30; true')
    const kill = spyOn(process, 'kill')
    let asked = false

    await terminate({
      entry: { ...entry, startTime: '1' },
      graceMs: 100,
      ask: async () => {
        asked = true
      },
    })

    expect(signalsTo(kill)).toEqual([])
    expect(asked).toBe(false)
    expect(await isRunning(entry.pid)).toBe(true)
    kill.mockRestore()
  })

  it('sends no kill when the process left on its own after being asked', async () => {
    const entry = await start('trap "exit 0" TERM; while :; do sleep 0.05; done')
    await Bun.sleep(100)
    const kill = spyOn(process, 'kill')

    await terminate({
      entry,
      graceMs: 2_000,
      ask: async () => {
        process.kill(entry.pid, 'SIGTERM')
      },
    })

    expect(signalsTo(kill)).toEqual(['SIGTERM'])
    expect(await isRunning(entry.pid)).toBe(false)
    kill.mockRestore()
  })

  it('kills every process of the group that ignores the request', async () => {
    const entry = await start('trap "" TERM; sleep 30 & sleep 30; true')
    await Bun.sleep(100)
    const members = (await listProcesses()).filter((found) => found.group === entry.pid)
    expect(members.length).toBeGreaterThan(1)

    await terminate({ entry, graceMs: 100, ask: async () => undefined })

    expect(await Promise.all(members.map((member) => isRunning(member.pid)))).not.toContain(true)
  })
})
