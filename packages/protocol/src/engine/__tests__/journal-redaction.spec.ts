import { describe, expect, it } from 'bun:test'

import { EBrowserAction } from '../../browser-action'
import { callOpSchema } from '../../ops'
import {
  CALL_JOURNAL_FORMAT,
  ECallJournalState,
  type CallJournal,
  journalOp,
  parseCallJournal,
} from '../call-store'

const SECRET = 'ghs_secret_value'
const REDACTED = '[redacted]'

const persists = (op: Parameters<typeof journalOp>[0]) => {
  const redacted = journalOp(op)
  expect(callOpSchema.safeParse(redacted).success).toBe(true)
  return redacted
}

describe('journalOp', () => {
  it('keeps a tunnel token out of the persisted previews.ensure op', () => {
    const persisted = journalOp({ op: 'previews.ensure', tunnelToken: 'secret' })
    expect(persisted).toEqual({ op: 'previews.ensure', tunnelToken: REDACTED })
    expect(persists({ op: 'previews.status' })).toEqual({ op: 'previews.status' })
  })

  it('redacts every exec env value and keeps the names', () => {
    expect(
      persists({ op: 'exec', argv: ['sh', '-c', 'true'], env: { GH_TOKEN: SECRET, CI: '1' } }),
    ).toEqual({ op: 'exec', argv: ['sh', '-c', 'true'], env: { GH_TOKEN: REDACTED, CI: REDACTED } })
  })

  it('redacts the env of every op that starts a long-lived process', () => {
    expect(
      persists({ op: 'mcp.spawn', serverId: 'm', command: 'node', env: { TOKEN: SECRET } }),
    ).toEqual({ op: 'mcp.spawn', serverId: 'm', command: 'node', env: { TOKEN: REDACTED } })
    expect(
      persists({
        op: 'services.start',
        serviceId: 's',
        command: 'x',
        cwd: '/',
        env: { A: SECRET },
      }),
    ).toEqual({
      op: 'services.start',
      serviceId: 's',
      command: 'x',
      cwd: '/',
      env: { A: REDACTED },
    })
    expect(
      persists({ op: 'shells.launch', shellId: 's', command: 'x', cwd: '/', env: { A: SECRET } }),
    ).toEqual({ op: 'shells.launch', shellId: 's', command: 'x', cwd: '/', env: { A: REDACTED } })
  })

  it('redacts writeFile content and keeps the path and mode', () => {
    const redacted = persists({
      op: 'writeFile',
      path: '/root/.atlas-agent/github-token',
      content: SECRET,
      mode: 0o600,
    })
    expect(redacted).toEqual({
      op: 'writeFile',
      path: '/root/.atlas-agent/github-token',
      content: REDACTED,
      mode: 0o600,
    })
  })

  it('redacts the folder credential and keeps the folder it belongs to', () => {
    const access = {
      endpoint: 'https://r2.test',
      region: 'auto',
      bucket: 'files',
      prefix: 'routine-folders/r1/',
      accessKeyId: 'key',
      secretAccessKey: SECRET,
      sessionToken: SECRET,
    }
    const op = {
      op: 'folder.sync',
      root: '/atlas/home/routine',
      snapshot: 'run-1',
      pull: true,
      waitMs: 1000,
    } as const
    expect(persists({ ...op, access })).toEqual({
      ...op,
      access: { ...access, secretAccessKey: REDACTED, sessionToken: REDACTED },
    })
  })

  it('redacts the credential of a folder copy', () => {
    const access = {
      endpoint: 'https://r2.test',
      region: 'auto',
      bucket: 'files',
      prefix: 'routine-folders/r1/',
      accessKeyId: 'key',
      secretAccessKey: SECRET,
      sessionToken: SECRET,
    }
    const op = { op: 'folder.copy', root: '/atlas/home/routine-copies/r1' } as const
    expect(persists({ ...op, access })).toEqual({
      ...op,
      access: { ...access, secretAccessKey: REDACTED, sessionToken: REDACTED },
    })
  })

  it('refuses to copy into a directory that is not a routine copy', () => {
    const access = {
      endpoint: 'https://r2.test',
      region: 'auto',
      bucket: 'files',
      prefix: 'routine-folders/r1/',
      accessKeyId: 'key',
      secretAccessKey: 'secret',
      sessionToken: 'token',
    }
    const accepts = (root: string): boolean =>
      callOpSchema.safeParse({ op: 'folder.copy', root, access }).success
    expect(accepts('/atlas/home/routine-copies/r1')).toBe(true)
    for (const root of [
      '/atlas/home',
      '/atlas/home/routine-copies',
      '/atlas/home/routine-copies/',
      '/atlas/home/routine-copies/..',
      '/atlas/home/routine-copies/r1/',
      'routine-copies/r1',
    ]) {
      expect({ root, accepted: accepts(root) }).toEqual({ root, accepted: false })
    }
  })

  it('keeps typed text, scripts and uploaded bytes out of a persisted browser action', () => {
    const persisted = persists({
      op: 'browser.act',
      sessionId: 's',
      input: {
        action: EBrowserAction.Batch,
        tabId: 'sbx-abc123',
        steps: [
          { action: EBrowserAction.Fill, ref: 'e1', text: SECRET },
          { action: EBrowserAction.Eval, script: SECRET },
          { action: EBrowserAction.Click, ref: 'e2' },
        ],
      },
    })
    expect(JSON.stringify(persisted)).not.toContain(SECRET)
    const upload = persists({
      op: 'browser.act',
      sessionId: 's',
      input: { action: EBrowserAction.Upload, tabId: 'sbx-abc123', ref: 'e1', paths: ['a.txt'] },
      files: [{ name: 'a.txt', mimeType: 'text/plain', base64: 'c2VjcmV0' }],
    })
    expect(JSON.stringify(upload)).not.toContain('c2VjcmV0')
  })

  it('leaves an op with nothing secret as it is', () => {
    const op = { op: 'services.list' } as const
    expect(journalOp(op)).toBe(op)
    const plain = { op: 'exec', argv: ['echo', 'hi'] } as const
    expect(journalOp(plain)).toBe(plain)
  })

  it('still parses a journal written from a redacted op', () => {
    const op = journalOp({ op: 'writeFile', path: '/tmp/a', content: SECRET, mode: 0o600 })
    const journal: CallJournal = {
      format: CALL_JOURNAL_FORMAT,
      state: ECallJournalState.Running,
      epoch: 1,
      op,
      outputBytes: 0,
    }
    expect(parseCallJournal(journal)).toEqual(journal)
  })
})
