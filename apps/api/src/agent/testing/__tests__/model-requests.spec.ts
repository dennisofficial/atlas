import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, it } from 'bun:test'

import { EToolEffect, type Assembled, type ToolDeclaration } from '@dltech/atlas-core'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { z } from 'zod'

import { recordedRequestsOf, recordingModelOf } from '../model-requests'

const assembled: Assembled = { system: [], messages: [] }

const declarationOf = (name: string): ToolDeclaration => ({
  name,
  description: `${name} on demand`,
  effect: EToolEffect.Read,
  inputSchema: z.object({}),
})

describe('the recording model', () => {
  it('writes the declarations it was handed, beside the host, session and assembled context', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'atlas-model-requests-'))
    try {
      const path = join(dir, 'requests.jsonl')
      const model = recordingModelOf({
        inner: new ScriptedModel([{ text: 'answered' }]),
        path,
        host: 'host-a',
        sessionId: 'session-1',
      })

      await model.step({
        assembled,
        tools: [declarationOf('bash'), declarationOf('tool_search')],
        signal: new AbortController().signal,
      })

      expect(recordedRequestsOf(path)).toEqual([
        {
          host: 'host-a',
          sessionId: 'session-1',
          toolNames: ['bash', 'tool_search'],
          assembled,
        },
      ])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
