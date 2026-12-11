import { testRender } from '@opentui/react/test-utils'
import { describe, expect, it } from 'bun:test'
import React from 'react'

import { EAgentStatus } from '@dltech/atlas-core'
import type { SpawnItem } from '@dltech/atlas-client/transcript'

import { letTimersRun } from '../../../__tests__/ticking'
import { frameShowing } from '../../../__tests__/waiting'
import { teardown } from '../../../markdown/__tests__/harness'
import { SpawnRowBlock } from '../spawn-row-block'

const WIDTH = 100

const HEIGHT = 10

const elapsedIn = (frame: string): number | null => {
  const found = / {2}(\d+)s/.exec(frame)
  return found === null ? null : Number(found[1])
}

const runningOf = (): SpawnItem => ({
  id: 'evt_1',
  agentId: 'thr_child',
  agentType: 'builder',
  intent: 'Build the workspace',
  status: EAgentStatus.Running,
  at: new Date().toISOString(),
})

describe('a running spawn row', () => {
  it('advances its elapsed reading without a React commit', async () => {
    let commits = 0
    const setup = await testRender(
      <box flexDirection="column" width={WIDTH} height={HEIGHT}>
        <React.Profiler
          id="spawn-row"
          onRender={() => {
            commits += 1
          }}
        >
          <SpawnRowBlock item={runningOf()} cells={WIDTH} now={Date.now()} />
        </React.Profiler>
      </box>,
      { width: WIDTH, height: HEIGHT },
    )
    globalThis.IS_REACT_ACT_ENVIRONMENT = false
    try {
      await frameShowing({ setup, text: 'Build the workspace' })
      const before = commits
      const first = elapsedIn(setup.captureCharFrame())
      expect(first).not.toBeNull()

      await letTimersRun({ setup, ms: 1_500 })

      expect(commits).toBe(before)
      const second = elapsedIn(setup.captureCharFrame())
      expect(second).not.toBeNull()
      expect(second ?? 0).toBeGreaterThan(first ?? 0)
    } finally {
      await teardown(setup)
    }
  }, 30_000)
})
