import { describe, expect, it } from 'bun:test'

import { DIRECTORY, rig, skillsOf, stringResource } from './plugin-resources-rig'

const WORKTREE = `${DIRECTORY}/.atlas/worktrees/fix`

const fingerprintsOf = (events: readonly { type: string }[]): string[] =>
  events.flatMap((event) =>
    event.type === 'resource-loaded' &&
    'fingerprint' in event &&
    typeof event.fingerprint === 'string'
      ? [event.fingerprint]
      : [],
  )

describe('a project directory that moves during a turn', () => {
  it('refreshes the snapshots under the new directory in the background', async () => {
    const loads: string[] = []
    const main = rig({ resources: [skillsOf(loads)] })
    await main.run()

    await main.moved(WORKTREE)
    await main.settled()

    expect(loads).toEqual(['skills', 'skills'])
    expect(fingerprintsOf(main.events).at(-1)).toBe(`instance-1:0::${WORKTREE}`)
  })

  it('lets a sub-agent spawned after the move adopt instead of loading', async () => {
    const main = rig({
      resources: [skillsOf([]), stringResource({ name: 'memory', loads: [], value: () => 'm' })],
    })
    await main.run()
    await main.moved(WORKTREE)
    await main.settled()

    const childLoads: string[] = []
    const child = rig({
      resources: [
        skillsOf(childLoads),
        stringResource({ name: 'memory', loads: childLoads, value: () => 'm' }),
      ],
      daemon: main.daemon,
      shared: () => main.events,
    })
    await child.run(WORKTREE)

    expect(childLoads).toEqual([])
    expect(child.calls.map((call) => call.op)).toEqual(['watch.status'])
  })

  it('does not refresh when the directory stayed the same', async () => {
    const loads: string[] = []
    const main = rig({ resources: [skillsOf(loads)] })
    await main.run()
    const calls = main.calls.length

    await main.moved(DIRECTORY)
    await main.settled()

    expect(loads).toEqual(['skills'])
    expect(main.calls.length).toBe(calls)
  })

  it('does not refresh before the sync has started', async () => {
    const loads: string[] = []
    const main = rig({ resources: [skillsOf(loads)] })

    await main.moved(WORKTREE)
    await main.settled()

    expect(loads).toEqual([])
    expect(main.calls).toEqual([])
  })

  it('refreshes again when the directory moved while a refresh was running', async () => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const loads: string[] = []
    const main = rig({
      resources: [skillsOf(loads)],
      beforeCall: async (op) => {
        if (op.op === 'watch.status' && loads.length === 0) await gate
      },
    })
    main.start()
    await main.moved(WORKTREE)
    release()
    await main.settled()
    await main.moved(WORKTREE)
    await main.settled()

    expect(fingerprintsOf(main.events).at(-1)).toBe(`instance-1:0::${WORKTREE}`)
  })
})
