import { describe, expect, it } from 'bun:test'

import { sessionHooksOf } from '../session-hooks'

const access = { read: async () => Promise.reject(new Error('unused')) }

const base = {
  access: undefined,
  userId: 'user-1',
  projectId: null,
  mounted: () => [],
  refusal: () => undefined,
}

describe('sessionHooksOf', () => {
  it('registers nothing for an operator session without cloud access', () => {
    expect(sessionHooksOf({ ...base, bot: false })).toBeUndefined()
  })

  it('tells a bot session why its token was taken away', () => {
    const hooks = sessionHooksOf({ ...base, bot: true })

    expect(hooks?.afterTool?.map((hook) => hook.name)).toEqual(['github-refusal'])
    expect(hooks?.beforeTurn).toBeUndefined()
  })

  it('keeps the access notice beside it', () => {
    const hooks = sessionHooksOf({ ...base, access, bot: true })

    expect(hooks?.beforeTurn?.map((hook) => hook.name)).toEqual(['access'])
    expect(hooks?.afterTool?.map((hook) => hook.name)).toEqual(['github-refusal'])
  })
})
