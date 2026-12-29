import { useTestDatabase } from '@dltech/atlas-db/testing'
import { beforeEach, describe, expect, it } from 'bun:test'
import {
  FILLED_PR_STATE,
  prepareDelivery,
  PULL_REQUEST_PAYLOAD,
  seedSubscription,
  serviceWith,
} from './github-delivery.fixture'
import { prEventRows, seedPrState } from './testing/github-seed'

const PR_URL = 'https://github.com/CompAI/App/pull/42'

const envelope = {
  sender: { login: 'augmentcode[bot]' },
  repository: { full_name: 'CompAI/App' },
}

const issueComment = {
  event: 'issue_comment',
  payload: {
    ...envelope,
    action: 'created',
    issue: { number: 42, html_url: PR_URL, pull_request: { html_url: PR_URL } },
    comment: { id: 1, body: 'a summary', html_url: `${PR_URL}#issuecomment-1` },
  },
}

const review = {
  event: 'pull_request_review',
  payload: {
    ...envelope,
    action: 'submitted',
    pull_request: PULL_REQUEST_PAYLOAD.pull_request,
    review: {
      state: 'commented',
      body: 'Review completed. No suggestions at this time.',
      html_url: `${PR_URL}#pullrequestreview-1`,
    },
  },
}

const reviewComment = {
  event: 'pull_request_review_comment',
  payload: {
    ...envelope,
    action: 'created',
    pull_request: PULL_REQUEST_PAYLOAD.pull_request,
    comment: { id: 2, body: 'rename this', html_url: `${PR_URL}#discussion_r2` },
  },
}

describe('GithubDeliveryService discussion on a repo GitHub spells with capitals', () => {
  useTestDatabase()

  beforeEach(prepareDelivery)

  it.each([
    { kind: 'comment', delivery: issueComment },
    { kind: 'review', delivery: review },
    { kind: 'review-comment', delivery: reviewComment },
  ])('records a $kind for a subscriber of that pull request', async ({ kind, delivery }) => {
    const { service } = serviceWith({ tokens: {} })
    await seedSubscription({ userId: 'usr-a', prNumber: 42 })

    await service.handle(delivery)

    const rows = await prEventRows()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      userId: 'usr-a',
      repoFullName: 'compai/app',
      prNumber: 42,
      kind,
    })
  })

  it('records a review for a subscriber of the head branch', async () => {
    const { service } = serviceWith({ tokens: {} })
    await seedSubscription({ userId: 'usr-branch', prNumber: null, branch: 'dennis/add-the-thing' })
    await seedPrState({ ...FILLED_PR_STATE })

    await service.handle(review)

    const rows = await prEventRows()
    expect(rows.map((row) => row.userId)).toEqual(['usr-branch'])
  })
})
