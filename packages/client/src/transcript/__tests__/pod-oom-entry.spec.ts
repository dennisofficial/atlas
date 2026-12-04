import { describe, expect, it } from 'bun:test'

import { EOomScope } from '@dltech/atlas-core'

import { durableEntries } from '../durable-entries'
import { EAuthor, EEntryKind } from '../transcript-model'
import { log } from './fixture'

const MEMORY = { commandLimitBytes: 2.3 * 1024 ** 3, podBytes: 4 * 1024 ** 3 }
const BIGGER = { commandLimitBytes: 15.6 * 1024 ** 3, podBytes: 16 * 1024 ** 3 }

const commandKill = (args: { incidentId: string; command: string; memory?: typeof MEMORY }) => ({
  type: 'pod-ran-out-of-memory' as const,
  incidentId: args.incidentId,
  scope: EOomScope.Command,
  command: args.command,
  processes: 1,
  memory: args.memory ?? MEMORY,
})

const podKill = (args: { incidentId: string; processes: number }) => ({
  type: 'pod-ran-out-of-memory' as const,
  incidentId: args.incidentId,
  scope: EOomScope.Pod,
  processes: args.processes,
  memory: MEMORY,
})

describe('a pod-ran-out-of-memory event', () => {
  it('becomes a pod-oom entry titled by the program, with the full command to expand', () => {
    const events = log([
      {
        ...commandKill({ incidentId: 'incident-1', command: 'bunx turbo run typecheck' }),
        processes: 3,
      },
    ])

    expect(durableEntries({ events })).toEqual([
      {
        kind: EEntryKind.PodOom,
        author: EAuthor.Model,
        key: events[0]?.id ?? '',
        text: "Pod ran out of memory: the kernel killed `turbo run` (commands may use 2.3 GB of the pod's 4 GB)",
        command: 'bunx turbo run typecheck',
        kills: [
          {
            scope: EOomScope.Command,
            command: 'bunx turbo run typecheck',
            processes: 3,
            memory: MEMORY,
          },
        ],
      },
    ])
  })

  it('keeps a pod-wide kill with the processes the kernel killed', () => {
    const events = log([podKill({ incidentId: 'incident-2', processes: 2 })])

    const [entry] = durableEntries({ events })
    expect(entry?.text).toBe(
      "Pod ran out of memory: the kernel killed 2 processes (commands may use 2.3 GB of the pod's 4 GB)",
    )
    expect(entry?.kind === EEntryKind.PodOom && entry.command).toBeUndefined()
  })
})

describe('pod-ran-out-of-memory events in a row', () => {
  it('group into one entry that counts each program and the pod-wide kills', () => {
    const events = log([
      commandKill({ incidentId: 'a', command: 'cd apps/api && bun test' }),
      commandKill({ incidentId: 'b', command: 'bun test src/x.spec.ts' }),
      commandKill({ incidentId: 'c', command: 'bunx turbo run typecheck' }),
      commandKill({ incidentId: 'd', command: 'cd apps/api && bun test' }),
      { ...podKill({ incidentId: 'e', processes: 1 }), memory: BIGGER },
    ])

    const entries = durableEntries({ events })

    expect(entries).toHaveLength(1)
    const [entry] = entries
    expect(entry?.key).toBe(events[0]?.id ?? '')
    expect(entry?.text).toBe(
      "Pod ran out of memory 5 times: the kernel killed `bun test` 3 times, `turbo run` and 1 process (commands may use 15.6 GB of the pod's 16 GB)",
    )
    expect(entry?.kind === EEntryKind.PodOom && entry.command).toBe(
      'cd apps/api && bun test\nbun test src/x.spec.ts\nbunx turbo run typecheck',
    )
  })

  it('stay apart when something else was said between them', () => {
    const events = log([
      commandKill({ incidentId: 'a', command: 'bun test' }),
      { type: 'user-said', text: 'why the spam?' },
      commandKill({ incidentId: 'b', command: 'bun test' }),
    ])

    expect(durableEntries({ events }).map((entry) => entry.kind)).toEqual([
      EEntryKind.PodOom,
      EEntryKind.OperatorSaid,
      EEntryKind.PodOom,
    ])
  })
})
