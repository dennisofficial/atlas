import { readResource } from '@dltech/atlas-plugin-sdk'
import type { CallOp } from '@dltech/atlas-protocol'
import { describe, expect, it } from 'bun:test'

import { rig, skillsOf } from './plugin-resources-rig'

type Gate = { readonly opened: Promise<void>; open(): void }

const gateOf = (): Gate => {
  let open: () => void = () => undefined
  const opened = new Promise<void>((resolve) => {
    open = resolve
  })
  return { opened, open }
}

const flush = async (): Promise<void> => {
  for (let tick = 0; tick < 20; tick += 1) await Promise.resolve()
}

const heldOn = (args: { op: CallOp['op']; gate: Gate; issued: string[] }) => ({
  beforeCall: async (op: CallOp): Promise<void> => {
    args.issued.push(op.op)
    if (op.op === args.op) await args.gate.opened
  },
})

describe('the first refresh arms the watches beside the watch status call', () => {
  it('starts the watch before the status call answers', async () => {
    const loads: string[] = []
    const resource = skillsOf(loads)
    const status = gateOf()
    const issued: string[] = []
    const turn = rig({
      resources: [resource],
      ...heldOn({ op: 'watch.status', gate: status, issued }),
    })

    turn.start()
    await flush()

    expect(issued).toEqual(['watch.status', 'watch.start'])
    expect(loads).toEqual([])

    status.open()
    await turn.run()

    expect(loads).toEqual(['skills'])
    expect(turn.calls.map((call) => call.op).sort()).toEqual(['watch.start', 'watch.status'])
    expect(readResource({ ctx: turn.ctx, resource })).toBe('one')
  })

  it('loads only after the watch is armed', async () => {
    const loads: string[] = []
    const resource = skillsOf(loads)
    const arm = gateOf()
    const issued: string[] = []
    const turn = rig({ resources: [resource], ...heldOn({ op: 'watch.start', gate: arm, issued }) })

    turn.start()
    await flush()

    expect(turn.calls.map((call) => call.op)).toEqual(['watch.status'])
    expect(loads).toEqual([])

    arm.open()
    await turn.run()

    expect(loads).toEqual(['skills'])
  })

  it('arms nothing ahead for a resource the thread already recorded', async () => {
    const previous = rig({ resources: [skillsOf([])] })
    await previous.run()
    previous.sync.stop()
    previous.daemon.setInstance('instance-2')

    const loads: string[] = []
    const status = gateOf()
    const issued: string[] = []
    const turn = rig({
      resources: [skillsOf(loads)],
      daemon: previous.daemon,
      ...heldOn({ op: 'watch.status', gate: status, issued }),
    })
    turn.events.push(...structuredClone(previous.events))

    turn.start()
    await flush()

    expect(issued).toEqual(['watch.status'])
    status.open()
    await turn.run()
    expect(issued).toEqual(['watch.status', 'watch.start'])
    expect(loads).toEqual(['skills'])
  })

  it('arms nothing ahead on the refresh after a turn', async () => {
    const loads: string[] = []
    const turn = rig({ resources: [skillsOf(loads)] })
    await turn.run()
    turn.calls.length = 0

    await turn.closed()

    expect(turn.calls.map((call) => call.op)).toEqual(['watch.status'])
    expect(loads).toEqual(['skills'])
  })
})
