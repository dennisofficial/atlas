import { testRender } from '@opentui/react/test-utils'
import { describe, expect, test } from 'bun:test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ANSWER_POSTING_TEXT, ANSWER_SENT_TEXT } from '@dltech/atlas-plugin-operator/client'
import type { StreamSessionRow } from '@dltech/atlas-protocol'
import { toCallId } from '@dltech/atlas-core'
import { mintEvents } from '@dltech/atlas-client/stream-fixture'

import { OPERATOR_INPUT_HEADING } from '../../ui/components/operator-input'
import { frameShowing, frameWhen } from '../../ui/__tests__/waiting'
import { teardown } from '../../ui/markdown/__tests__/harness'
import { ACCOUNT_FILE_VERSION, writeAccount, type AccountFile } from '../account/account-file'
import { AppNext, type SessionClientFactory } from '../app-next'
import { fakeSessionClient, type FakeSessionClient } from './fake-session-client'

const API_URL = 'https://api.example.test'

const SESSION_ID = 'session-one'

const WITHIN = 15_000

const ACCOUNT: AccountFile = {
  version: ACCOUNT_FILE_VERSION,
  apiUrl: API_URL,
  email: 'dennis@example.test',
  token: 'token-1',
  preferences: {},
}

const ROW: StreamSessionRow = {
  sessionId: SESSION_ID,
  projectId: null,
  title: 'the open session',
  naming: false,
  mainThreadId: 'thread-1',
  createdAt: '2026-11-20T00:00:00.000Z',
  updatedAt: '2026-11-20T00:00:00.000Z',
  archivedAt: null,
  model: { ref: 'claude-sonnet-4-5', effort: 'high', fast: false },
}

const PROMPT = 'paste the token'

const PARKED = [
  {
    type: 'tool-parked',
    callId: toCallId('call-1'),
    name: 'operator_input',
    request: { kind: 'input', prompt: PROMPT },
  },
]

type Mounted = {
  client: () => FakeSessionClient | null
  setup: Awaited<ReturnType<typeof testRender>>
}

const open = async (): Promise<Mounted> => {
  const home = mkdtempSync(join(tmpdir(), 'atlas-app-chat-operator-'))
  const accountPath = join(home, 'account.json')
  writeAccount({ path: accountPath, account: ACCOUNT })

  let held: FakeSessionClient | null = null
  const createClient: SessionClientFactory = (clientArgs) => {
    held = fakeSessionClient({ onAuthLost: clientArgs.onAuthLost })
    return held
  }

  const setup = await testRender(
    <AppNext
      accountPath={accountPath}
      initialAccount={ACCOUNT}
      apiUrl={API_URL}
      clientVersion="test"
      openUrl={() => undefined}
      createClient={createClient}
      onQuit={() => undefined}
    />,
    { width: 100, height: 30 },
  )

  await frameShowing({ setup, text: 'listing…', within: WITHIN })
  const client = held as FakeSessionClient | null
  client?.pushRows([ROW])
  await frameShowing({ setup, text: ROW.title ?? SESSION_ID, within: WITHIN })
  setup.mockInput.pressEnter()
  await frameShowing({ setup, text: 'esc back', within: WITHIN })

  return { client: () => held, setup }
}

const clientOf = (mounted: Mounted): FakeSessionClient => {
  const client = mounted.client()
  if (client === null) throw new Error('the client never arrived')
  return client
}

const park = (mounted: Mounted): void => {
  clientOf(mounted).pushEvents({
    sessionId: SESSION_ID,
    events: mintEvents({ bodies: PARKED as never }),
    live: true,
  })
}

const parkReceived = (mounted: Mounted): void => {
  clientOf(mounted).pushEvents({
    sessionId: SESSION_ID,
    events: mintEvents({
      bodies: [
        ...PARKED,
        {
          type: 'input-posted',
          inboxId: 3,
          kind: 'operator-answer',
          postedAt: '2026-12-05T00:00:00.000Z',
          callId: 'call-1',
        },
      ] as never,
    }),
    live: true,
  })
}

const holdAnswers = (client: FakeSessionClient): void => {
  client.api.answerOperator = async (input) => {
    client.calls.answerOperator.push(input)
    await new Promise<never>(() => undefined)
  }
}

describe('a parked operator request in a v2 session', () => {
  test('the drawer shows the prompt and return answers it', async () => {
    const mounted = await open()
    const client = clientOf(mounted)

    try {
      park(mounted)
      await frameShowing({ setup: mounted.setup, text: OPERATOR_INPUT_HEADING, within: WITHIN })
      await frameShowing({ setup: mounted.setup, text: PROMPT, within: WITHIN })

      await mounted.setup.mockInput.typeText('s3cret')
      mounted.setup.mockInput.pressEnter()

      await frameWhen({
        setup: mounted.setup,
        holds: () => client.calls.answerOperator.length === 1,
        within: WITHIN,
      })

      expect(client.calls.answerOperator[0]).toEqual({
        sessionId: SESSION_ID,
        callId: 'call-1',
        value: 's3cret',
      })
    } finally {
      await teardown(mounted.setup)
    }
  }, 30_000)

  test('escape cancels the request', async () => {
    const mounted = await open()
    const client = clientOf(mounted)

    try {
      park(mounted)
      await frameShowing({ setup: mounted.setup, text: PROMPT, within: WITHIN })

      mounted.setup.mockInput.pressEscape()

      await frameWhen({
        setup: mounted.setup,
        holds: () => client.calls.answerOperator.length === 1,
        within: WITHIN,
      })

      expect(client.calls.answerOperator[0]).toEqual({
        sessionId: SESSION_ID,
        callId: 'call-1',
        cancel: true,
      })
    } finally {
      await teardown(mounted.setup)
    }
  }, 30_000)

  test('an answer in flight says Sending and offers no dead escape hint', async () => {
    const mounted = await open()
    const client = clientOf(mounted)
    holdAnswers(client)

    try {
      park(mounted)
      await frameShowing({ setup: mounted.setup, text: PROMPT, within: WITHIN })
      await mounted.setup.mockInput.typeText('s3cret')
      mounted.setup.mockInput.pressEnter()

      const frame = await frameShowing({
        setup: mounted.setup,
        text: ANSWER_POSTING_TEXT,
        within: WITHIN,
      })
      expect(frame).not.toContain('cancel the request')
    } finally {
      await teardown(mounted.setup)
    }
  }, 30_000)

  test('a posted answer without a receipt says it was sent, like web and iOS', async () => {
    const mounted = await open()

    try {
      park(mounted)
      await frameShowing({ setup: mounted.setup, text: PROMPT, within: WITHIN })
      await mounted.setup.mockInput.typeText('s3cret')
      mounted.setup.mockInput.pressEnter()

      await frameShowing({ setup: mounted.setup, text: ANSWER_SENT_TEXT, within: WITHIN })
    } finally {
      await teardown(mounted.setup)
    }
  }, 30_000)

  test('escape shows Sending and a second escape posts nothing more', async () => {
    const mounted = await open()
    const client = clientOf(mounted)
    holdAnswers(client)

    try {
      park(mounted)
      await frameShowing({ setup: mounted.setup, text: PROMPT, within: WITHIN })
      mounted.setup.mockInput.pressEscape()
      await frameShowing({ setup: mounted.setup, text: ANSWER_POSTING_TEXT, within: WITHIN })
      mounted.setup.mockInput.pressEscape()
      mounted.setup.mockInput.pressEnter()
      await mounted.setup.renderOnce()

      expect(client.calls.answerOperator).toHaveLength(1)
    } finally {
      await teardown(mounted.setup)
    }
  }, 30_000)

  test('a receipt in the log shows the answer as received without a local post', async () => {
    const mounted = await open()
    const client = clientOf(mounted)

    try {
      parkReceived(mounted)
      await frameShowing({
        setup: mounted.setup,
        text: 'Answer received. Delivering it to the session.',
        within: WITHIN,
      })
      mounted.setup.mockInput.pressEscape()
      await mounted.setup.renderOnce()

      expect(client.calls.answerOperator).toHaveLength(0)
    } finally {
      await teardown(mounted.setup)
    }
  }, 30_000)

  test('a failed post shows the reason on the card and answers again', async () => {
    const mounted = await open()
    const client = clientOf(mounted)
    client.api.answerOperator = async (input) => {
      client.calls.answerOperator.push(input)
      throw new Error('fetch failed')
    }

    try {
      park(mounted)
      await frameShowing({ setup: mounted.setup, text: PROMPT, within: WITHIN })
      mounted.setup.mockInput.pressEscape()
      await frameShowing({
        setup: mounted.setup,
        text: 'the agent host could not be reached',
        within: WITHIN,
      })
      mounted.setup.mockInput.pressEscape()

      await frameWhen({
        setup: mounted.setup,
        holds: () => client.calls.answerOperator.length === 2,
        within: WITHIN,
      })
    } finally {
      await teardown(mounted.setup)
    }
  }, 30_000)
})
