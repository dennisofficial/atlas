import { describe, expect, it } from 'bun:test'
import { ECallStatus, type CallOp, type CallResult } from '@dltech/atlas-protocol'

import type { RemoteCalls } from '../remote-calls'
import { DaemonFileSystemPort } from '../ports/filesystem'

const portWith = () => {
  const sent: CallOp[] = []
  const calls = {
    invoke: ({ op }: { key: string; op: CallOp }): Promise<CallResult> => {
      sent.push(op)
      return Promise.resolve({ status: ECallStatus.Ok, op: 'writeFile', value: null })
    },
  }
  return { sent, files: new DaemonFileSystemPort({ calls: calls as unknown as RemoteCalls }) }
}

describe('DaemonFileSystemPort.writeFile', () => {
  it('forwards atomic on one write op', async () => {
    const { sent, files } = portWith()

    await files.writeFile({ path: '/repo/.env', content: 'A=1', mode: 0o600, atomic: true })

    expect(sent).toEqual([
      { op: 'writeFile', path: '/repo/.env', content: 'A=1', mode: 0o600, atomic: true },
    ])
  })

  it('sends a plain write with no atomic key', async () => {
    const { sent, files } = portWith()

    await files.writeFile({ path: '/repo/notes.md', content: 'x' })

    expect(sent).toEqual([{ op: 'writeFile', path: '/repo/notes.md', content: 'x' }])
  })
})
