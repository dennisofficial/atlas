import { describe, expect, it } from 'bun:test'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { EBrowserAction } from '@dltech/atlas-protocol/mac-link'
import type { BrowserInput, BrowserResult } from '@dltech/atlas-protocol/mac-link'
import { toThreadId } from '@dltech/atlas-core'
import { files } from '@dltech/atlas-tools/__tests__/support'

import type { BrowserActor, BrowserRunArgs } from '../browser-port'
import { BrowserTool } from '../browser-tool'

const threadId = toThreadId('thread-1')

class RecordingActor implements BrowserActor {
  readonly runs: BrowserRunArgs[] = []

  constructor(private readonly reply: BrowserResult) {}

  async run(args: BrowserRunArgs): Promise<BrowserResult> {
    this.runs.push(args)
    args.onStarted({ tabId: 'tab-1', host: 'example.com' })
    return this.reply
  }
}

const invokeAt = (args: {
  actor: BrowserActor
  input: BrowserInput
  projectDirectory: string
}): ReturnType<BrowserTool['invoke']> =>
  new BrowserTool({ actor: args.actor, files }).invoke({
    input: args.input,
    signal: new AbortController().signal,
    idempotencyKey: 'run-1:call-1',
    projectDirectory: args.projectDirectory,
    threadId,
  })

describe('uploading from the pod workspace', () => {
  it('reads the files, resolves relative paths and sends their bytes as base64', async () => {
    const root = await mkdtemp(join(tmpdir(), 'atlas-browser-upload-'))
    await writeFile(join(root, 'report.pdf'), new Uint8Array([1, 2, 3]))
    const actor = new RecordingActor({ ok: true, message: 'Uploaded report.pdf' })

    const outcome = await invokeAt({
      actor,
      input: {
        action: EBrowserAction.Upload,
        tabId: 'tab-1',
        ref: 'e4',
        paths: ['report.pdf'],
      },
      projectDirectory: root,
    })

    expect(outcome.ok).toBe(true)
    expect(actor.runs[0]?.files).toEqual([
      { name: 'report.pdf', mimeType: 'application/pdf', base64: 'AQID' },
    ])
    if (!outcome.ok) return
    expect(JSON.stringify(outcome.output)).not.toContain('AQID')
    expect(outcome.modelText).toContain('Uploaded report.pdf')
  })

  it('refuses a missing file and more than 4 MiB', async () => {
    const root = await mkdtemp(join(tmpdir(), 'atlas-browser-upload-'))
    await writeFile(join(root, 'big.png'), new Uint8Array(4 * 1024 * 1024 + 1))
    const actor = new RecordingActor({ ok: true, message: 'Uploaded' })
    const upload = (paths: string[]) => ({
      action: EBrowserAction.Upload as const,
      tabId: 'tab-1',
      ref: 'e4',
      paths,
    })

    const missing = await invokeAt({
      actor,
      input: upload(['missing.pdf']),
      projectDirectory: root,
    })
    expect(missing.ok).toBe(false)
    if (missing.ok) return
    expect(missing.reason).toContain('is not a file')

    const tooBig = await invokeAt({
      actor,
      input: upload(['big.png']),
      projectDirectory: root,
    })
    expect(tooBig.ok).toBe(false)
    if (tooBig.ok) return
    expect(tooBig.reason).toContain('more than 4 MiB')
    expect(actor.runs).toHaveLength(0)
  })
})
