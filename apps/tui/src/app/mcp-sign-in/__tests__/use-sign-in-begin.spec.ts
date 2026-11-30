import { cardOutcomeOf, ECardBeginOutcome, ECardSurface } from '@dltech/atlas-client/browser-return'
import { EReturnResult } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import type { OpenBrowserReturn } from '../../browser-return/open'
import { beginSignIn, type SignInBeginApi } from '../use-sign-in-begin'

type Answer = Awaited<ReturnType<SignInBeginApi['mcpOauthBeginForSession']>>

const startLinkOf = (state: string): string => `https://atlas.example/return/start/${state}`

const harness = (answer: Answer) => {
  const asked: Parameters<SignInBeginApi['mcpOauthBeginForSession']>[0][] = []
  const opened: OpenBrowserReturn[] = []
  const run = (key: string) =>
    beginSignIn({
      api: {
        mcpOauthBeginForSession: async (input) => {
          asked.push(input)
          return answer
        },
      },
      entry: { key, sessionId: 'ses_tui', subject: 'linear', title: 'Linear' },
      open: (args) => opened.push(args),
      launch: () => undefined,
    })
  return { asked, opened, run }
}

describe('beginning an MCP sign-in from a TUI card', () => {
  it('begins for the session on the tui surface and hands the fresh link to the opener', async () => {
    const { asked, opened, run } = harness({
      outcome: ECardBeginOutcome.Redirect,
      authorizationUrl: startLinkOf('st_tui'),
    })

    await run('tui-card-1')

    expect(asked).toEqual([{ sessionId: 'ses_tui', server: 'linear', surface: ECardSurface.Tui }])
    expect(opened.map((entry) => entry.url)).toEqual([startLinkOf('st_tui')])
    expect(opened[0]?.copy.connected).toBe('Signed in to Linear')
    expect(opened[0]?.copy.failed('denied')).toBe('Could not sign in to Linear: denied')
  })

  it('shows a connected card without opening anything', async () => {
    const { opened, run } = harness({ outcome: ECardBeginOutcome.Connected })

    await run('tui-card-2')

    expect(opened).toEqual([])
    expect(cardOutcomeOf({ key: 'tui-card-2', durable: undefined })).toEqual({
      result: EReturnResult.Connected,
    })
  })

  it('fails the card with the reason an unsupported answer carries', async () => {
    const { run } = harness({
      outcome: ECardBeginOutcome.Unsupported,
      reason: 'linear is not set up',
    })

    await run('tui-card-3')

    expect(cardOutcomeOf({ key: 'tui-card-3', durable: undefined })).toEqual({
      result: EReturnResult.Failed,
      reason: 'linear is not set up',
    })
  })
})
