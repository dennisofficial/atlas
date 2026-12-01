import { describe, expect, it } from 'bun:test'
import type { SessionCommandInput } from '@dltech/atlas-protocol'

import { EMPTY_SESSION_NAME, renameSession } from '../session-rename'

const inputsOf = () => {
  const inputs: SessionCommandInput[] = []
  return {
    inputs,
    api: {
      command: (input: SessionCommandInput) => {
        inputs.push(input)
        return Promise.resolve({})
      },
    },
  }
}

describe('renameSession', () => {
  it('posts the rename command with the name', async () => {
    const { api, inputs } = inputsOf()
    await renameSession({ api, sessionId: 's1', name: 'Fix login' })
    expect(inputs).toEqual([{ sessionId: 's1', name: 'rename', args: { name: 'Fix login' } }])
  })

  it('trims the name it posts', async () => {
    const { api, inputs } = inputsOf()
    await renameSession({ api, sessionId: 's1', name: '  Fix login  ' })
    expect(inputs).toEqual([{ sessionId: 's1', name: 'rename', args: { name: 'Fix login' } }])
  })

  it('does not post a name that is only whitespace', async () => {
    const { api, inputs } = inputsOf()
    expect(renameSession({ api, sessionId: 's1', name: '   ' })).rejects.toThrow(EMPTY_SESSION_NAME)
    expect(inputs).toEqual([])
  })

  it('sends the same command for an archived session', async () => {
    const { api, inputs } = inputsOf()
    await renameSession({ api, sessionId: 'archived', name: 'Kept' })
    expect(inputs).toEqual([{ sessionId: 'archived', name: 'rename', args: { name: 'Kept' } }])
  })

  it('passes the failure of the command back to the caller', async () => {
    const failure = new Error('unknown session s1')
    expect(
      renameSession({
        api: { command: () => Promise.reject(failure) },
        sessionId: 's1',
        name: 'x',
      }),
    ).rejects.toThrow('unknown session s1')
  })
})
