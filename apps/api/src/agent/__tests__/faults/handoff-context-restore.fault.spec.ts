import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { changeHashOf } from '@dltech/atlas-control'
import { EContextFileKind } from '@dltech/atlas-core'
import { expect } from 'bun:test'

import type { HostProcess } from '../../testing/fault-rig'
import { DiskContextContentStore } from '../../testing/disk-context-content-store'
import { describeHandoff, waitUntil, type HandoffContext } from '../../testing/handoff-suite'

const CONTENT_DIR = mkdtempSync(join(tmpdir(), 'atlas-context-restore-objects-'))
const KNOBS = { contextMirrorDir: CONTENT_DIR }
const REPLACED_AT = '2026-12-08T10:00:00.000Z'
const HELD = 'c-held.md'
const FILES: Record<string, string> = {
  'a.md': 'the plan the old pod kept',
  'b/nested.md': 'a nested section',
  [HELD]: 'the file the restore waits on',
}

const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text)

const holdOf = (): string =>
  DiskContextContentStore.holdOf({
    root: CONTENT_DIR,
    hash: changeHashOf(bytesOf(FILES[HELD] ?? '')),
  })

const contextDirOf = (ctx: HandoffContext): string =>
  `${ctx.rig.sandboxHomeOf(ctx.sessionId)}/context`

const pendingOf = (ctx: HandoffContext) =>
  ctx.rig.plane.readContextRestorePending({ sessionId: ctx.sessionId })

const seedReplacedSession = async (ctx: HandoffContext): Promise<void> => {
  const store = new DiskContextContentStore({ root: CONTENT_DIR })
  for (const [path, text] of Object.entries(FILES)) {
    const bytes = bytesOf(text)
    await store.put({ hash: changeHashOf(bytes), bytes })
    await ctx.rig.plane.commitContextFile({
      sessionId: ctx.sessionId,
      write: {
        path,
        digest: changeHashOf(bytes),
        size: bytes.byteLength,
        mime: 'text/markdown',
        kind: EContextFileKind.Text,
        mtimeMs: Date.parse(REPLACED_AT),
      },
      content: store,
    })
  }
  await ctx.rig.plane.markContextRestorePending({ sessionId: ctx.sessionId, at: REPLACED_AT })
  mkdirSync(dirname(holdOf()), { recursive: true })
  rmSync(`${holdOf()}.asked`, { force: true })
  writeFileSync(holdOf(), '')
}

const textAt = (args: { ctx: HandoffContext; path: string }): string | undefined => {
  const file = join(contextDirOf(args.ctx), args.path)
  return existsSync(file) ? readFileSync(file, 'utf8') : undefined
}

describeHandoff({
  name: 'the context folder restored onto a replaced pod',
  prompt: 'carry on',
  knobs: KNOBS,

  async start(ctx): Promise<HostProcess> {
    await seedReplacedSession(ctx)
    const hostA = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      knobs: KNOBS,
      scripts: {
        [ctx.sessionId]: [
          {
            calls: [
              {
                callId: 'c1',
                name: 'bash',
                input: { description: 'read the plan', command: `cat ${contextDirOf(ctx)}/a.md` },
              },
            ],
          },
          { text: 'host a finished' },
        ],
      },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await waitUntil({
      what: 'the restore to reach the held file',
      check: async () => existsSync(`${holdOf()}.asked`),
    })
    return hostA
  },

  async inFlight(ctx) {
    expect(await pendingOf(ctx)).toBe(REPLACED_AT)
    expect(textAt({ ctx, path: HELD })).toBeUndefined()
  },

  async release() {
    rmSync(holdOf(), { force: true })
  },

  async settled(ctx) {
    await waitUntil({
      what: 'the restore to consume the marker',
      check: async () => (await pendingOf(ctx)) === undefined,
      timeoutMs: 60_000,
    })
    for (const [path, text] of Object.entries(FILES)) {
      expect(textAt({ ctx, path })).toBe(text)
    }
    const rows = await ctx.rig.plane.listContextFiles({ sessionId: ctx.sessionId })
    expect(rows.map((row) => row.path).sort()).toEqual(Object.keys(FILES).sort())
  },

  async runs(ctx) {
    return (await pendingOf(ctx)) === undefined ? 1 : 0
  },

  podRestart: 'survives',
})
