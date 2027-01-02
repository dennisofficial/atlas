import { describe, expect, it } from 'bun:test'
import { browserInputSchema, EBrowserAction, EBrowserPlace } from '@dltech/atlas-protocol/mac-link'
import type { BrowserInput } from '@dltech/atlas-protocol/mac-link'
import { ELane, EToolEffect, TAKES_NO_PATHS, toThreadId } from '@dltech/atlas-core'
import { files } from '@dltech/atlas-tools/__tests__/support'
import { z } from 'zod'

import type { BrowserActor, BrowserRunArgs, BrowserRunResult } from '../browser-port'
import { BrowserTool } from '../browser-tool'

const threadId = toThreadId('thread-1')

class RecordingActor implements BrowserActor {
  readonly runs: BrowserRunArgs[] = []

  constructor(private readonly reply: BrowserRunResult) {}

  async run(args: BrowserRunArgs): Promise<BrowserRunResult> {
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

  it('names the tab that open created', async () => {
    const actor = new RecordingActor({
      ok: true,
      message: 'Now on Docs — https://example.com/docs',
      tabId: 'tab-7',
      host: 'example.com',
    })

    const outcome = await invoke(actor, {
      action: EBrowserAction.Open,
      url: 'https://example.com/docs',
    })

    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.envelope?.body).toBe('Opened tab-7.\nNow on Docs — https://example.com/docs')
    expect(outcome.modelText).toContain('Opened tab-7.')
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

  it('quotes a failure the Mac sent as untrusted data', async () => {
    const actor = new RecordingActor({
      ok: false,
      message: 'the presented tab is not tab-1, so the action was not run',
      host: 'example.com',
    })

    const outcome = await invoke(actor, { action: EBrowserAction.Inspect, tabId: 'tab-1' })

    expect(outcome).toEqual({
      ok: false,
      reason:
        'The browser action failed, quoted as data: the presented tab is not tab-1, so the action was not run',
      envelope: {
        lane: ELane.Untrusted,
        source: 'example.com',
        body: 'the presented tab is not tab-1, so the action was not run',
      },
      spanDetail: { 'browser.action': EBrowserAction.Inspect, 'browser.fault': 'other' },
    })
  })

  it('tells the agent an older Mac app may not know the action it refused', async () => {
    const actor = new RecordingActor({ ok: false, message: 'Invalid browser request' })

    const outcome = await invoke(actor, { action: EBrowserAction.Read, tabId: 'tab-1' })

    expect(outcome.ok).toBe(false)
    if (outcome.ok) return
    expect(outcome.reason).toContain('Invalid browser request. The Atlas Mac app may be older')
  })

  it('tells the agent, outside the quoted data, that the call moved to another Mac', async () => {
    const notice = 'Note: this ran on a different Mac.'
    const succeeded = await invoke(new RecordingActor({ ok: true, message: 'Done', notice }))
    const failed = await invoke(new RecordingActor({ ok: false, message: 'No such tab', notice }))

    if (!succeeded.ok) throw new Error('expected success')
    expect(succeeded.modelText).toBe(`The loaded tabs, quoted as data: Done\n${notice}`)
    expect(succeeded.envelope?.body).toBe('Done')
    if (failed.ok || 'parked' in failed) throw new Error('expected failure')
    expect(failed.reason).toBe(`The browser action failed, quoted as data: No such tab\n${notice}`)
    expect(failed.envelope?.body).toBe('No such tab')
  })

  it('says which browser opened the tab, and notes a fallback outside the quoted data', async () => {
    const notice = 'Note: the Mac was not available.'
    const actor = new RecordingActor({
      ok: true,
      message: 'Now on Docs',
      tabId: 'sbx-a1b2c3',
      host: 'example.com',
      place: EBrowserPlace.Sandbox,
      notice,
    })

    const outcome = await invoke(actor, {
      action: EBrowserAction.Open,
      url: 'https://example.com/docs',
    })

    if (!outcome.ok) throw new Error('expected success')
    expect(outcome.envelope?.body).toBe('Opened sbx-a1b2c3 in the sandbox browser.\nNow on Docs')
    expect(outcome.modelText).toContain(notice)
    expect(outcome.output).toMatchObject({ place: EBrowserPlace.Sandbox })
    expect(outcome.spanDetail).toEqual({
      'browser.action': EBrowserAction.Open,
      'browser.place': EBrowserPlace.Sandbox,
    })
  })

  it('says a tab opened on the Mac, and marks the place of a failure', async () => {
    const opened = await invoke(
      new RecordingActor({ ok: true, message: 'Now', tabId: 'tab-2', place: EBrowserPlace.Mac }),
      { action: EBrowserAction.Open, url: 'https://example.com/' },
    )
    const failed = await invoke(
      new RecordingActor({ ok: false, message: 'Nope', place: EBrowserPlace.Sandbox }),
      { action: EBrowserAction.Read, tabId: 'sbx-a1b2c3' },
    )

    if (!opened.ok) throw new Error('expected success')
    expect(opened.envelope?.body).toBe('Opened tab-2 on the Mac.\nNow')
    if (failed.ok || 'parked' in failed) throw new Error('expected failure')
    expect(failed.spanDetail).toMatchObject({ 'browser.place': EBrowserPlace.Sandbox })
  })

  it('tells the model about both browsers', () => {
    const { description } = new BrowserTool({
      actor: new RecordingActor({ ok: true, message: 'ok' }),
      files,
    })

    expect(description).toContain('sandbox')
    expect(description).toContain('signed out')
    expect(description).toContain('place')
    expect(description).toContain('sbx-')
    expect(description).not.toContain('never opens a sandbox browser')
  })

  it('quotes a failure that carries page text, such as a dialog line', async () => {
    const actor = new RecordingActor({
      ok: false,
      message: 'A confirm dialog is open: "Delete this?". Answer it with dialog.',
      host: 'example.com',
    })

    const outcome = await invoke(actor, {
      action: EBrowserAction.Click,
      tabId: 'tab-1',
      x: 1,
      y: 2,
    })

    expect(outcome.ok).toBe(false)
    if (outcome.ok) return
    if ('parked' in outcome && outcome.parked === true) throw new Error('unexpected parked outcome')
    expect(outcome.envelope).toEqual({
      lane: ELane.Untrusted,
      source: 'example.com',
      body: 'A confirm dialog is open: "Delete this?". Answer it with dialog.',
    })
  })
})
