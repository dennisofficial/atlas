import { describe, expect, test } from 'bun:test'

import { ESandboxType } from '@dltech/atlas-core'

import { podPillOf } from '../pod-pill'

type Pod = Parameters<typeof podPillOf>[0]['pod']

const textOf = (pod: Pod): string =>
  (podPillOf({ pod, sandbox: undefined, now: 0 })?.spans ?? []).map((span) => span.text).join('')

describe('the pod pill', () => {
  test('names the vCPUs of a VM pod', () => {
    expect(textOf({ phase: 'steady', actualVcpus: 2 })).toBe(' 2 vCPU ')
  })

  test('says performance for a performance pod', () => {
    expect(textOf({ phase: 'steady', actualVcpus: 4, sandboxType: ESandboxType.Performance })).toBe(
      ' 4 vCPU performance ',
    )
  })

  test('leaves a pod whose type is unknown unflavoured', () => {
    expect(textOf({ phase: 'steady', actualVcpus: 4, sandboxType: ESandboxType.Vm })).toBe(
      ' 4 vCPU ',
    )
    expect(textOf({ phase: 'waiting' })).toBe(' pod ')
  })

  test('draws no pill without a pod', () => {
    expect(podPillOf({ pod: undefined, sandbox: undefined, now: 0 })).toBeNull()
  })
})
