import { describe, expect, it } from 'bun:test'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { browserInputSchema, EBrowserAction } from '@dltech/atlas-protocol/mac-link'
import type { BrowserInput, BrowserResult } from '@dltech/atlas-protocol/mac-link'
import { ELane, EToolEffect, TAKES_NO_PATHS, toThreadId } from '@dltech/atlas-core'
import { files } from '@dltech/atlas-tools/__tests__/support'
import { z } from 'zod'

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

const invoke = (actor: BrowserActor, input: BrowserInput = { action: EBrowserAction.Tabs }) =>
  new BrowserTool({ actor, files }).invoke({
    input,
    signal: new AbortController().signal,
    idempotencyKey: 'run-1:call-1',
    projectDirectory: '/workspace',
    threadId,
  })

describe('the browser tool', () => {
  it('is a destructive first-party tool named browser', () => {
    const tool = new BrowserTool({ actor: new RecordingActor({ ok: true, message: 'ok' }), files })

    expect(tool.name).toBe('browser')
    expect(tool.effect).toBe(EToolEffect.Destructive)
    expect(tool.pathFields).toBe(TAKES_NO_PATHS)
    expect(tool.description).toContain('tabId')
    expect(tool.description).toContain('open')
    expect(tool.description).toContain('snapshot')
    expect(tool.description).toContain('ref')
    expect(tool.description).not.toContain('inspect')
  })

  it('converts to an object JSON schema a provider accepts', () => {
    const schema = z.toJSONSchema(browserInputSchema, { io: 'input' }) as Record<string, unknown>

    expect(schema['type']).toBe('object')
    expect(schema['required']).toEqual(['action'])
    expect(schema['additionalProperties']).toBe(false)
  })

  it('passes the model input and the call id through to the actor', async () => {
    const actor = new RecordingActor({ ok: true, message: 'done' })

    const outcome = await invoke(actor, {
      action: EBrowserAction.Click,
      tabId: 'tab-1',
      x: 10,
      y: 20,
    })

    expect(outcome.ok).toBe(true)
    expect(actor.runs).toHaveLength(1)
    expect(actor.runs[0]?.callId).toBe('run-1:call-1')
    expect(actor.runs[0]?.input).toEqual({
      action: EBrowserAction.Click,
      tabId: 'tab-1',
      x: 10,
      y: 20,
    })
  })

  it('emits one parseable activity line when the action starts', async () => {
    const chunks: string[] = []
    const actor = new RecordingActor({ ok: true, message: 'done' })

    await new BrowserTool({ actor, files }).invoke({
      input: { action: EBrowserAction.Tabs },
      signal: new AbortController().signal,
      idempotencyKey: 'run-1:call-1',
      projectDirectory: '/workspace',
      threadId,
      onOutput: (chunk) => chunks.push(`${chunk.stream}:${chunk.text}`),
    })

    expect(chunks).toEqual(['stdout:{"tabId":"tab-1","host":"example.com"}'])
    expect(JSON.parse(chunks[0]?.slice('stdout:'.length) ?? '')).toEqual({
      tabId: 'tab-1',
      host: 'example.com',
    })
  })

  it('returns the result without the screenshot bytes', async () => {
    const actor = new RecordingActor({
      ok: true,
      message: 'Captured the visible page of example.com',
      tabId: 'tab-1',
      host: 'example.com',
      jpeg: 'QUJD',
    })

    const outcome = await invoke(actor, { action: EBrowserAction.Screenshot, tabId: 'tab-1' })

    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.output).toEqual({
      ok: true,
      message: 'Captured the visible page of example.com',
      tabId: 'tab-1',
      host: 'example.com',
    })
    expect(outcome.modelText).toBe('Captured the visible page as a JPEG.')
    expect(outcome.envelope).toBeUndefined()
    expect(outcome.modelParts).toEqual([
      { type: 'text', text: 'Captured the visible page as a JPEG.' },
      {
        type: 'image',
        bytes: { kind: 'inline', data: 'QUJD' },
        mediaType: 'image/jpeg',
        source: 'example.com',
      },
    ])
  })

  it('quotes what changed after a click as untrusted data', async () => {
    const actor = new RecordingActor({
      ok: true,
      message: 'Clicked e7 (button "Sign in").\nNew on the page:\n- button "Continue" @e12',
      tabId: 'tab-1',
      host: 'example.com',
    })

    const outcome = await invoke(actor, {
      action: EBrowserAction.Click,
      tabId: 'tab-1',
      ref: 'e7',
    })

    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.modelParts).toBeUndefined()
    expect(outcome.envelope).toEqual({
      lane: ELane.Untrusted,
      source: 'example.com',
      body: 'Clicked e7 (button "Sign in").\nNew on the page:\n- button "Continue" @e12',
    })
    expect(outcome.spanDetail).toEqual({ 'browser.action': EBrowserAction.Click })
  })

  it('quotes a snapshot as untrusted data', async () => {
    const actor = new RecordingActor({
      ok: true,
      message: 'Page: Sign in\n- button "Sign in" @e2',
      tabId: 'tab-1',
      host: 'example.com',
    })

    const outcome = await invoke(actor, { action: EBrowserAction.Snapshot, tabId: 'tab-1' })

    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.envelope).toEqual({
      lane: ELane.Untrusted,
      source: 'example.com',
      body: 'Page: Sign in\n- button "Sign in" @e2',
    })
    expect(outcome.modelText.startsWith('The page snapshot')).toBe(true)
    expect(outcome.modelText).toContain('button "Sign in" @e2')
  })

  it('quotes the inspect alias with the snapshot heading', async () => {
    const actor = new RecordingActor({ ok: true, message: 'Page: old', host: 'example.com' })

    const outcome = await invoke(actor, { action: EBrowserAction.Inspect, tabId: 'tab-1' })

    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.modelText.startsWith('The page snapshot')).toBe(true)
  })

  it('quotes the tab list as untrusted data when the host is unknown', async () => {
    const actor = new RecordingActor({ ok: true, message: '1. Inbox (tab-1)' })

    const outcome = await invoke(actor, { action: EBrowserAction.Tabs })

    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.envelope).toEqual({
      lane: ELane.Untrusted,
      source: 'browser tabs',
      body: '1. Inbox (tab-1)',
    })
    expect(outcome.modelText.startsWith('The loaded tabs')).toBe(true)
  })

  it('fails the call with the safe message the Mac sent', async () => {
    const actor = new RecordingActor({
      ok: false,
      message: 'the presented tab is not tab-1, so the action was not run',
    })

    const outcome = await invoke(actor, { action: EBrowserAction.Inspect, tabId: 'tab-1' })

    expect(outcome).toEqual({
      ok: false,
      reason: 'the presented tab is not tab-1, so the action was not run',
      spanDetail: { 'browser.action': EBrowserAction.Inspect },
    })
  })
})

describe('uploading from the pod workspace', () => {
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
