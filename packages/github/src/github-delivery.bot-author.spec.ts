import { useTestDatabase } from '@dltech/atlas-db/testing'
import { beforeEach, describe, expect, it } from 'bun:test'

import {
  prepareDelivery,
  PULL_REQUEST_PAYLOAD,
  seedSubscription,
  serviceWith,
} from './github-delivery.fixture'
import { prEventRows } from './testing/github-seed'

const BOT = 'atlas-by-dl[bot]'
const PR_URL = 'https://github.com/compai/app/pull/42'

const envelope = { sender: { login: BOT }, repository: { full_name: 'compai/app' } }

const deliveries = [
  {
    kind: 'comment',
    event: 'issue_comment',
    payload: {
      ...envelope,
      action: 'created',
      issue: { number: 42, html_url: PR_URL, pull_request: { html_url: PR_URL } },
      comment: { id: 1, body: 'from the bot', html_url: `${PR_URL}#issuecomment-1` },
    },
  },
  {
    kind: 'review',
    event: 'pull_request_review',
    payload: {
      ...envelope,
      action: 'submitted',
      pull_request: PULL_REQUEST_PAYLOAD.pull_request,
      review: {
        state: 'commented',
        body: 'from the bot',
        html_url: `${PR_URL}#pullrequestreview-2`,
      },
    },
  },
  {
    kind: 'review-comment',
    event: 'pull_request_review_comment',
    payload: {
      ...envelope,
      action: 'created',
      pull_request: PULL_REQUEST_PAYLOAD.pull_request,
      comment: {
        id: 3,
        body: 'from the bot',
        html_url: `${PR_URL}#discussion_r3`,
        path: 'src/index.ts',
        line: 1,
      },
    },
  },
] as const

describe('GithubDeliveryService what the Atlas bot writes', () => {
  useTestDatabase()

  beforeEach(prepareDelivery)

  it.each(deliveries)(
    'delivers a $kind by the bot to the subscriber, named as its author',
    async ({ kind, event, payload }) => {
      const { service } = serviceWith({ tokens: {} })
      await seedSubscription({ userId: 'usr-a', prNumber: 42 })

      await service.handle({ event, payload })

      const rows = await prEventRows()
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({
        userId: 'usr-a',
        kind,
        payload: { authorLogin: BOT, body: 'from the bot' },
      })
    },
  )
})
