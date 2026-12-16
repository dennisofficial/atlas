import { expect, it } from 'bun:test'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { ECompactionAnchor, toCallId, toRunId, toThreadId } from '@dltech/atlas-core'

import { childRecordOf, type ChildRunArgs } from '../child-record'
import { PARENT, SESSION, depsOf, ofType, rigOf, runtimeOf } from './spawn-step-rig'

const agentId = toThreadId('child')
const patch = (path: string) => `--- a/${path}\n+++ b/${path}\n@@ -1 +1,2 @@\n-old\n+new\n+line`
const result = (id: string, diff?: string) => ({
  type: 'tool-result' as const,
  callId: toCallId(id),
  name: 'edit',
  output: { diff },
})

it('pushes cumulative totals to the parent only after committed edits, including on takeover', async () => {
  const { plane, parent, epoch } = await rigOf()
  await plane.createThread({ threadId: agentId, sessionId: SESSION })
  const args: ChildRunArgs = {
    deps: depsOf(plane),
    runtime: runtimeOf(new ScriptedModel([])),
    parentRecord: parent.record,
    parentThreadId: PARENT,
    epoch,
    agentType: 'builder',
    intent: 'edit',
    signal: new AbortController().signal,
    onLeaseLost: () => undefined,
    saySibling: async () => undefined,
  }
  const open = () => childRecordOf({ args, agentId, onLeaseLost: args.onLeaseLost })
  const scope = { threadId: agentId, runId: toRunId('r1') }
  const child = await open()
  await child.append({ ...scope, drafts: [result('a'), result('b', 'not a diff')] })
  expect(parent.events).toHaveLength(0)
  const largePatch = `${patch('one.ts')}${'x'.repeat(300_000)}`
  await child.append({ ...scope, drafts: [result('c', largePatch)] })
  expect(parent.events).toMatchObject([
    { type: 'agent-files-changed', agentId, filesChanged: { count: 1, added: 2, removed: 1 } },
  ])
  await child.append({
    ...scope,
    drafts: [
      {
        type: 'history-summarised',
        fromSeq: 1,
        throughSeq: 3,
        anchor: ECompactionAnchor.Prefix,
        summary: 'edited one',
      },
    ],
  })
  const adopted = await open()
  await adopted.append({
    ...scope,
    drafts: [result('d', patch('two.ts')), result('e', patch('two.ts'))],
  })
  const updates = ofType(parent.events, 'agent-files-changed')
  expect(updates.map((event) => event.filesChanged)).toEqual([
    { count: 1, added: 2, removed: 1 },
    { count: 2, added: 6, removed: 3 },
  ])
})
