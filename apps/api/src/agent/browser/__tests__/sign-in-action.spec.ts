import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import {
  EBrowserAction,
  ECookiePriority,
  ECookieSameSite,
  ECookieSourceScheme,
  SIGN_IN_FILE_MAX_BYTES,
  type BrowserInput,
  type BrowserResult,
  type SignInFile,
} from '@dltech/atlas-protocol/mac-link'
import { toThreadId, type AgentFileSystemPort } from '@dltech/atlas-core'
import { files } from '@dltech/atlas-tools/__tests__/support'
import { LocalFileSystemPort } from '@dltech/atlas-tools/__tests__/support-filesystem'

import type { BrowserActor, BrowserRunArgs } from '../browser-port'
import { BrowserTool } from '../browser-tool'

const SECRET = 'sk_live_cookie_value_9f31'

const signIns: SignInFile = {
  version: 1,
  copiedAt: '2027-01-01T00:00:00.000Z',
  profileId: 'default',
  sites: ['stripe.com'],
  cookies: [
    {
      name: '__Host-session',
      value: SECRET,
      domain: 'dashboard.stripe.com',
      path: '/',
      httpOnly: true,
      secure: true,
      sameSite: ECookieSameSite.Lax,
      priority: ECookiePriority.Medium,
      sourceScheme: ECookieSourceScheme.Secure,
      sourcePort: 443,
    },
  ],
}

class RecordingActor implements BrowserActor {
  readonly runs: BrowserRunArgs[] = []

  constructor(private readonly reply: BrowserResult) {}

  async run(args: BrowserRunArgs): Promise<BrowserResult> {
    this.runs.push(args)
    return this.reply
  }
}

class LeakyWriteFiles extends LocalFileSystemPort {
  override async writeFile(args: { content: string | Uint8Array }): Promise<void> {
    throw new Error(`could not write ${String(args.content)}`)
  }
}

let directory = ''

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'atlas-sign-ins-'))
})

afterEach(() => rmSync(directory, { recursive: true, force: true }))

const invoke = async (args: {
  actor: BrowserActor
  input: BrowserInput
  port?: AgentFileSystemPort
}) => {
  const chunks: string[] = []
  const outcome = await new BrowserTool({ actor: args.actor, files: args.port ?? files }).invoke({
    input: args.input,
    signal: new AbortController().signal,
    idempotencyKey: 'run-1:call-1',
    projectDirectory: directory,
    threadId: toThreadId('thread-1'),
    onOutput: (chunk) => chunks.push(chunk.text),
  })
  expect(JSON.stringify({ outcome, chunks })).not.toContain(SECRET)
  return outcome
}

const reasonOf = (outcome: Awaited<ReturnType<typeof invoke>>): string =>
  outcome.ok ? '' : outcome.reason

const copy: BrowserInput = {
  action: EBrowserAction.CopySignIns,
  sites: ['stripe.com'],
  path: 'secrets/signins.json',
}

const apply: BrowserInput = { action: EBrowserAction.ApplySignIns, path: 'signins.json' }

const copied: BrowserResult = { ok: true, message: 'Copied sign-ins', signIns }

const save = (content: string): void => writeFileSync(join(directory, 'signins.json'), content)

describe('copySignIns', () => {
  it('writes the file for the owner only and reports sites, counts and path', async () => {
    const actor = new RecordingActor(copied)

    const outcome = await invoke({ actor, input: copy })

    const path = join(directory, 'secrets/signins.json')
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual(signIns)
    expect(statSync(path).mode & 0o777).toBe(0o600)
    expect(readdirSync(join(directory, 'secrets'))).toEqual(['signins.json'])
    expect(outcome).toMatchObject({
      ok: true,
      output: {
        sites: ['stripe.com'],
        counts: [{ site: 'stripe.com', cookies: 1 }],
        path,
      },
      modelText: `Copied 1 sign-in cookie for stripe.com (1) to ${path}. The file holds secrets: never read or print it.`,
    })
    expect(actor.runs[0]?.signIns).toBeUndefined()
  })

  it('tightens the mode of a file that already exists', async () => {
    const path = join(directory, 'signins.json')
    writeFileSync(path, 'old', { mode: 0o644 })

    await invoke({ actor: new RecordingActor(copied), input: { ...copy, path } })

    expect(statSync(path).mode & 0o777).toBe(0o600)
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual(signIns)
  })

  it('says when a site had no cookies', async () => {
    const empty: BrowserResult = { ...copied, signIns: { ...signIns, cookies: [] } }

    const outcome = await invoke({ actor: new RecordingActor(empty), input: copy })

    expect(outcome.ok && outcome.modelText).toContain(
      'The Mac holds no cookies for stripe.com, so applying this file signs the Mac out there.',
    )
  })

  it('writes nothing when the operator refuses', async () => {
    const actor = new RecordingActor({ ok: false, message: 'The operator did not allow it.' })

    const outcome = await invoke({ actor, input: copy })

    expect(reasonOf(outcome)).toContain('The operator did not allow it.')
    expect(readdirSync(directory)).toEqual([])
  })

  it('fails when the Mac answers without sign-ins', async () => {
    const actor = new RecordingActor({ ok: true, message: 'ok' })

    const outcome = await invoke({ actor, input: copy })

    expect(reasonOf(outcome)).toContain('update the Mac app')
    expect(readdirSync(directory)).toEqual([])
  })

  it('tells the agent to update an older Mac app', async () => {
    const actor = new RecordingActor({ ok: false, message: 'Invalid browser request' })

    const outcome = await invoke({ actor, input: copy })

    expect(reasonOf(outcome)).toContain('Ask the operator to update the Mac app')
  })

  it('keeps a file error that echoes the cookies out of the result', async () => {
    const actor = new RecordingActor(copied)

    const outcome = await invoke({ actor, input: copy, port: new LeakyWriteFiles() })

    expect(reasonOf(outcome)).toBe(
      `Could not write the sign-in file at ${join(directory, 'secrets/signins.json')}.`,
    )
  })

  it('removes its temporary file and leaves the target when the rename fails', async () => {
    const target = join(directory, 'folder')
    await files.mkdir({ path: join(target, 'kept') })

    const outcome = await invoke({
      actor: new RecordingActor(copied),
      input: { ...copy, path: target },
    })

    expect(outcome.ok).toBe(false)
    expect(readdirSync(directory)).toEqual(['folder'])
    expect(readdirSync(target)).toEqual(['kept'])
  })
})

describe('applySignIns', () => {
  it('sends the file to the Mac and reports sites, counts and path', async () => {
    save(JSON.stringify(signIns))
    const actor = new RecordingActor({ ok: true, message: 'Applied', signIns })

    const outcome = await invoke({ actor, input: apply })

    expect(actor.runs[0]?.signIns).toEqual(signIns)
    expect(outcome).toMatchObject({
      ok: true,
      output: { counts: [{ site: 'stripe.com', cookies: 1 }] },
    })
  })

  it('passes a Mac failure on', async () => {
    save(JSON.stringify(signIns))
    const actor = new RecordingActor({ ok: false, message: 'The sign-ins were restored.' })

    const outcome = await invoke({ actor, input: apply })

    expect(reasonOf(outcome)).toContain('The sign-ins were restored.')
  })

  it.each([
    ['text that is not JSON', `{"cookies": "${SECRET}`],
    ['a bare value', SECRET],
    ['another version', JSON.stringify({ ...signIns, version: 2 })],
    ['a cookie outside the sites', JSON.stringify({ ...signIns, sites: ['other.com'] })],
    ['an unknown cookie field', JSON.stringify({ ...signIns, [SECRET]: SECRET })],
  ])('refuses %s without asking the Mac', async (_label, content) => {
    save(content)
    const actor = new RecordingActor({ ok: true, message: 'ok' })

    const outcome = await invoke({ actor, input: apply })

    expect(reasonOf(outcome)).toContain('is not a sign-in file')
    expect(actor.runs).toHaveLength(0)
  })

  it('refuses a missing file, a directory and an oversized file', async () => {
    const actor = new RecordingActor({ ok: true, message: 'ok' })

    expect(reasonOf(await invoke({ actor, input: apply }))).toContain('is not a file')
    expect(reasonOf(await invoke({ actor, input: { ...apply, path: '.' } }))).toContain(
      'is not a file',
    )
    save('x'.repeat(SIGN_IN_FILE_MAX_BYTES + 1))
    expect(reasonOf(await invoke({ actor, input: apply }))).toContain('too large')
    expect(actor.runs).toHaveLength(0)
  })
})

describe('the other browser actions', () => {
  it('drop sign-ins a Mac sends by mistake', async () => {
    const actor = new RecordingActor({ ok: true, message: 'Listed the tabs', signIns })

    const outcome = await invoke({ actor, input: { action: EBrowserAction.Tabs } })

    expect(outcome).toMatchObject({ ok: true, output: { ok: true, message: 'Listed the tabs' } })
  })
})
