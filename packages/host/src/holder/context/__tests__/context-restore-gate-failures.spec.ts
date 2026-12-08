import { describe, expect, it } from 'bun:test'

import { EContextRestoreOutcome } from '../context-restore-gate'
import { rig, rowsOf, settle, SESSION } from './context-mirror-rig'
import {
  commitFiles,
  countMarkerReads,
  createSession,
  FILES,
  gateOf,
  isOpen,
  recordingTarget,
  REPLACED_AT,
  replaced,
  textAt,
} from './context-restore-gate.fixture'

const PEER = 'session-peer'

const reportedTexts = (appended: ReturnType<typeof recordingTarget>['appended']): string[] =>
  appended.flatMap((append) =>
    append.drafts.flatMap((draft) => (draft.type === 'sandbox-setup-reported' ? [draft.text] : [])),
  )

describe('ContextRestoreGate failures', () => {
  it('skips a file whose stored object is gone, consumes the marker and reports it once', async () => {
    const context = await rig({})
    const digests = await replaced(context)
    const lostDigest = digests['evidence/run.log']
    if (lostDigest === undefined) throw new Error('no digest')
    await context.content.removing([lostDigest])
    const gate = gateOf({ context })
    const { appended, target } = recordingTarget()

    gate.afterWorkspace({ gate: undefined, target })
    await gate.opened()
    await settle(10)

    expect(await context.plane.readContextRestorePending({ sessionId: SESSION })).toBeUndefined()
    expect(textAt({ context, path: 'plan.md' })).toBe(FILES['plan.md'])
    const texts = reportedTexts(appended)
    expect(texts).toHaveLength(1)
    expect(texts[0]).toContain('- evidence/run.log')
    expect(texts[0]).toContain('stored copy is gone')
  })

  it('keeps the gate shut on a transient failure, reports it, and recovers at the next turn', async () => {
    const context = await rig({})
    await replaced(context)
    const download = context.fs.download
    context.fs.download = async () => null
    const gate = gateOf({ context })
    const { appended, target } = recordingTarget()

    gate.afterWorkspace({ gate: undefined, target })
    await settle(10)
    expect(await isOpen(gate)).toBe(false)
    expect(await context.plane.readContextRestorePending({ sessionId: SESSION })).toBe(REPLACED_AT)
    expect(reportedTexts(appended)[0]).toContain('retries at the next turn')

    context.fs.download = download
    gate.retryAtTurnStart()
    await gate.opened()

    expect(await context.plane.readContextRestorePending({ sessionId: SESSION })).toBeUndefined()
    for (const [path, text] of Object.entries(FILES)) {
      expect(textAt({ context, path })).toBe(text)
    }
    expect(reportedTexts(appended)).toHaveLength(1)
  })
})

describe('ContextRestoreGate marker reads', () => {
  it('reads the marker once per hold when none is pending', async () => {
    const context = await rig({})
    await createSession({ context, sessionId: SESSION })
    const counter = countMarkerReads(context)
    const gate = gateOf({ context })

    await gate.opened()
    expect(await gate.restore()).toBe(EContextRestoreOutcome.Nothing)
    gate.retryAtTurnStart()
    await gate.restore()

    expect(counter.reads).toBe(1)
  })

  it('reads the marker once and consumes it when the session has no rows', async () => {
    const context = await rig({})
    await createSession({ context, sessionId: SESSION })
    await context.plane.markContextRestorePending({ sessionId: SESSION, at: REPLACED_AT })
    const counter = countMarkerReads(context)
    const gate = gateOf({ context })

    const opened = gate.opened()
    expect(await gate.restore()).toBe(EContextRestoreOutcome.Restored)
    await opened
    await gate.restore()

    expect(counter.reads).toBe(1)
    expect(await context.plane.readContextRestorePending({ sessionId: SESSION })).toBeUndefined()
  })
})

describe('ContextRestoreGate on a shared pod', () => {
  it('keeps a peer shut until it restores its own rows, and leaves the owner rows alone', async () => {
    const context = await rig({})
    await replaced(context)
    await createSession({ context, sessionId: PEER })
    await commitFiles({ context, sessionId: PEER, files: { 'peer.md': 'the peer notes' } })
    await context.plane.markContextRestorePending({ sessionId: PEER, at: REPLACED_AT })
    const peer = gateOf({ context, sessionId: PEER })
    const owner = gateOf({ context })

    expect(await isOpen(peer)).toBe(false)
    expect(await peer.restore()).toBe(EContextRestoreOutcome.Restored)
    expect(textAt({ context, path: 'peer.md' })).toBe('the peer notes')
    expect(textAt({ context, path: 'plan.md' })).toBeUndefined()
    expect(await isOpen(owner)).toBe(false)

    expect(await owner.restore()).toBe(EContextRestoreOutcome.Restored)
    expect((await rowsOf({ plane: context.plane })).map((row) => row.path).sort()).toEqual(
      Object.keys(FILES).sort(),
    )
    expect(
      (await rowsOf({ plane: context.plane, sessionId: PEER })).map((row) => row.path),
    ).toEqual(['peer.md'])
    for (const [path, text] of Object.entries(FILES)) {
      expect(textAt({ context, path })).toBe(text)
    }
  })
})
