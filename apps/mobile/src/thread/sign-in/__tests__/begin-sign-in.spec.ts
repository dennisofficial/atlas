import { cardOutcomeOf, ECardBeginOutcome } from '@dltech/atlas-client/browser-return'
import { EReturnResult } from '@dltech/atlas-core'
import { afterEach, describe, expect, it, mock } from 'bun:test'

const opened: string[] = []

mock.module('expo-web-browser', () => ({
  openAuthSessionAsync: async (startLink: string) => {
    opened.push(startLink)
    return { type: 'cancel' }
  },
  openBrowserAsync: async () => undefined,
}))

const { beginSignIn } = await import('../begin-sign-in')

const startLinkOf = (state: string): string => `https://api.byatlas.io/return/start/${state}`

type Input = { sessionId: string; server: string; surface: string }
type Answer =
  | { outcome: ECardBeginOutcome.Redirect; authorizationUrl: string }
  | { outcome: ECardBeginOutcome.Connected }
  | { outcome: ECardBeginOutcome.Unsupported; reason: string }

const apiAnswering = (answer: Answer) => {
  const begun: Input[] = []
  return {
    begun,
    api: {
      mcpOauth: {
        beginForSession: {
          mutate: async (input: Input) => {
            begun.push(input)
            return answer
          },
        },
      },
    },
  }
}

const rowOf = (id: string) => ({ id, sessionId: 'ses_1', subject: 'linear' })

afterEach(() => {
  opened.length = 0
})

describe('beginning an MCP sign-in from a card on iOS', () => {
  it('begins for the session and opens the fresh link on the ios surface', async () => {
    const { api, begun } = apiAnswering({
      outcome: ECardBeginOutcome.Redirect,
      authorizationUrl: startLinkOf('st_ios'),
    })

    await beginSignIn({ api, row: rowOf('row-ios') })

    expect(begun).toEqual([{ sessionId: 'ses_1', server: 'linear', surface: 'ios' }])
    expect(new URL(opened[0] ?? '').pathname).toBe('/return/start/st_ios')
    expect(new URL(opened[0] ?? '').searchParams.get('surface')).toBe('ios')
  })

  it('ignores any link the row was stored with', async () => {
    const { api } = apiAnswering({
      outcome: ECardBeginOutcome.Redirect,
      authorizationUrl: startLinkOf('st_new'),
    })

    const row = { ...rowOf('row-stale'), url: startLinkOf('st_old') }

    await beginSignIn({ api, row })

    expect(opened.join(' ')).not.toContain('st_old')
  })

  it('shows the row as signed in when the session already holds a sign-in', async () => {
    const { api } = apiAnswering({ outcome: ECardBeginOutcome.Connected })

    await beginSignIn({ api, row: rowOf('row-connected') })

    expect(opened).toEqual([])
    expect(cardOutcomeOf({ key: 'row-connected', durable: undefined })).toEqual({
      result: EReturnResult.Connected,
    })
  })

  it('shows the reason an unsupported answer carries', async () => {
    const { api } = apiAnswering({
      outcome: ECardBeginOutcome.Unsupported,
      reason: 'linear is not set up for this session',
    })

    await beginSignIn({ api, row: rowOf('row-unsupported') })

    expect(cardOutcomeOf({ key: 'row-unsupported', durable: undefined })).toEqual({
      result: EReturnResult.Failed,
      reason: 'linear is not set up for this session',
    })
  })

  it('fails the row when the app is signed out', async () => {
    await beginSignIn({ api: undefined, row: rowOf('row-signed-out') })

    expect(cardOutcomeOf({ key: 'row-signed-out', durable: undefined })?.result).toBe(
      EReturnResult.Failed,
    )
  })
})
