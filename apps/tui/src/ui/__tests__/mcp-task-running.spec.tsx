import { toCallId } from '@dltech/atlas-core'
import { testRender } from '@opentui/react/test-utils'
import { beforeEach, describe, expect, it } from 'bun:test'

import { ECallState, type ToolCall, type ToolRun } from '../../store'
import { ToolRunBlock } from '../components/blocks/tool-run-block'
import { elapsedCellsOf } from '../components/blocks/tool-elapsed'
import { applyImageRows, SHIPPED_IMAGE_ROWS } from '../image-rows-store'
import { teardown } from '../markdown/__tests__/harness'
import { applyTranscriptCovered } from '../covered-store'
import { applyTranscriptRows } from '../viewport-rows-store'

beforeEach(() => {
  applyTranscriptRows(HEIGHT)
  applyImageRows(SHIPPED_IMAGE_ROWS)
  applyTranscriptCovered(false)
})

const WIDTH = 100

const HEIGHT = 12

const CWD = '/repo'

const STARTED_AT = '2026-12-28T12:00:00.000Z'

const mcpCall = (over: Partial<ToolCall> = {}): ToolCall => ({
  callId: toCallId('call-1'),
  name: 'mcp__cubix__check_request',
  input: {},
  output: undefined,
  modelText: 'Check the player limit',
  state: ECallState.Pending,
  note: null,
  at: STARTED_AT,
  settledAt: null,
  attachments: [],
  ...over,
})

const runOf = (calls: readonly ToolCall[]): ToolRun => ({
  key: 'tools:call-1',
  openedBy: calls[0]?.callId ?? toCallId('call-0'),
  calls,
})

async function frameOf(args: {
  run: ToolRun
  openTaskCallIds?: ReadonlySet<string>
}): Promise<string> {
  const setup = await testRender(
    <ToolRunBlock
      run={args.run}
      width={WIDTH}
      cwd={CWD}
      {...(args.openTaskCallIds === undefined ? {} : { openTaskCallIds: args.openTaskCallIds })}
    />,
    { width: WIDTH, height: HEIGHT },
  )

  try {
    await setup.flush()
    return setup.captureCharFrame()
  } finally {
    await teardown(setup)
  }
}

describe('a tool call whose work is running on an MCP server', () => {
  it('says Running on the server instead of counting time', async () => {
    const call = mcpCall()
    const frame = await frameOf({ run: runOf([call]), openTaskCallIds: new Set([call.callId]) })

    expect(frame).toContain('Running on the server')
  })

  it('counts time as usual once no task holds the call open', async () => {
    const frame = await frameOf({ run: runOf([mcpCall()]), openTaskCallIds: new Set() })

    expect(frame).not.toContain('Running on the server')
  })

  it('stops saying it once the task left the set, and reads its duration again', async () => {
    const call = mcpCall({ state: ECallState.Ok, settledAt: STARTED_AT })
    const frame = await frameOf({ run: runOf([call]), openTaskCallIds: new Set() })

    expect(frame).not.toContain('Running on the server')
  })

  it('holds its reading without a ticker, so a quiet second changes nothing', async () => {
    const call = mcpCall()
    const setup = await testRender(
      <ToolRunBlock
        run={runOf([call])}
        width={WIDTH}
        cwd={CWD}
        openTaskCallIds={new Set([call.callId])}
      />,
      { width: WIDTH, height: HEIGHT },
    )

    try {
      await setup.flush()
      const first = setup.captureCharFrame().split('\n')[0] ?? ''
      await new Promise((resolve) => setTimeout(resolve, 1100))
      await setup.flush()
      const second = setup.captureCharFrame().split('\n')[0] ?? ''

      expect(first.slice(1)).toBe(second.slice(1))
      expect(second).toContain('Running on the server')
    } finally {
      await teardown(setup)
    }
  }, 30_000)

  it('reserves the cells of the note rather than the widest time reading', () => {
    const call = mcpCall()

    expect(elapsedCellsOf({ call, separator: '   ', serverTask: true })).toBe(
      '   '.length + 'Running on the server'.length,
    )
    expect(elapsedCellsOf({ call, separator: '   ' })).toBe('   '.length + '999h 59m'.length)
  })
})
