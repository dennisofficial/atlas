import { db } from '@dltech/atlas-db'
import { vi } from 'bun:test'

import {
  checkRunPayload,
  prepareDelivery,
  PULL_REQUEST_PAYLOAD,
  REST_FIELDS,
  seedHook,
  seedSubscription,
  serviceWith,
} from './github-delivery.fixture'
import { observationReadOf } from './github-pr-read.fixture'
import { prStateRows } from './testing/github-seed'

export const OLD = '6958789ee0000000000000000000000000000000'
export const NEW = '27114018c0000000000000000000000000000000'

const FIRST_SECOND = Math.floor(Date.now() / 1_000) * 1_000

export const secondAt = (after = 0): string => new Date(FIRST_SECOND + after * 1_000).toISOString()

export type PullShape = { sha: string; draft?: boolean; base?: string; after?: number }

export function webhookOf(args: { action: string } & PullShape) {
  const pull = PULL_REQUEST_PAYLOAD.pull_request

  return {
    ...PULL_REQUEST_PAYLOAD,
    action: args.action,
    pull_request: {
      ...pull,
      updated_at: secondAt(args.after),
      draft: args.draft ?? false,
      base: { ...pull.base, ref: args.base ?? 'main' },
      head: { ...pull.head, sha: args.sha },
    },
  }
}

function answerOf(args: { shape: PullShape; number: number }) {
  const base = args.shape.base ?? 'main'
  const held = observationReadOf({
    fields: {
      ...REST_FIELDS,
      headSha: args.shape.sha,
      state: args.shape.draft === true ? 'draft' : 'open',
    },
    number: args.number,
  })

  return {
    ...held,
    pull: { ...held.pull, updated_at: secondAt(args.shape.after), base: { ref: base } },
    mergeability: { ...held.mergeability, baseBranch: base },
    protection: { ...held.protection, baseBranch: base },
  }
}

export async function githubHolding(initial: PullShape) {
  await prepareDelivery()
  await seedSubscription({ userId: 'usr-a', prNumber: 42 })
  await seedHook({ createdBy: 'usr-creator' })
  const github = { holds: initial, staleAnswers: [] as PullShape[] }
  const read = vi.fn(async (input: { number: number }) =>
    answerOf({ shape: github.staleAnswers.shift() ?? github.holds, number: input.number }),
  )
  const { service, dispatcher } = serviceWith({
    tokens: { 'usr-creator': 'ghu_creator' },
    readPullRequestObservation: read,
  })

  return {
    github,
    read,
    service,
    notify: (args: { action: string } & PullShape) =>
      service.handle({ event: 'pull_request', payload: webhookOf(args) }),
    check: (args: { sha: string; id?: number }) => {
      const payload = checkRunPayload({
        head_sha: args.sha,
        id: args.id ?? 1,
        name: `job-${args.id ?? 1}`,
      })

      return service.handle({
        event: 'check_run',
        payload: {
          ...payload,
          check_run: { ...payload.check_run, pull_requests: [{ number: 42 }] },
        },
      })
    },
    runDelayedReads: async () => {
      await db.orm.public.GithubPrOutbox.where((row) =>
        row.nextAttemptAt.isNotNull(),
      ).updateAndCount({ nextAttemptAt: new Date(0) })
      await dispatcher.drain()
    },
  }
}

export const storedPull = async () => {
  const row = (await prStateRows())[0]

  return { headSha: row?.headSha, state: row?.state, baseBranch: row?.baseBranch }
}

export const storedHead = async () => (await storedPull()).headSha
