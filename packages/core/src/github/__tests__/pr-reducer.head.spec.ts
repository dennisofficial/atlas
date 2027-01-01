import { describe, expect, it } from 'bun:test'

import type { PrFoldState } from '../pr-fold-state'
import {
  EPrSource,
  EPrState,
  pullSampleOfPayload,
  withHeadAttestation,
  type PrObservation,
  type PullSample,
} from '../pr-observation'
import { foldPrObservations } from '../pr-reducer'

const OLD = '6958789ee0000000000000000000000000000000'
const NEW = '27114018c0000000000000000000000000000000'
const SECOND = '2027-01-01T11:13:15Z'
const NEXT_SECOND = '2027-01-01T11:13:16Z'
const JUST_AFTER = '2027-01-01T11:13:16.680Z'
const A_LITTLE_LATER = '2027-01-01T11:13:18.000Z'
const HOURS_LATER = '2027-01-01T13:08:00.000Z'

const pull = (overrides: Partial<PullSample> = {}): PullSample => ({
  repoFullName: 'dennisofficial/atlas',
  prNumber: 4040,
  title: 'give each routine a folder',
  url: 'https://github.com/dennisofficial/atlas/pull/4040',
  state: EPrState.Open,
  headBranch: 'dennis/routine-folder',
  headSha: OLD,
  headRepoFullName: 'dennisofficial/atlas',
  baseBranch: 'main',
  pullUpdatedAt: SECOND,
  closedAt: null,
  mergedAt: null,
  ...overrides,
})

const webhook = (sample: PullSample): PrObservation => ({
  kind: 'pull',
  source: EPrSource.WebhookPull,
  observedAt: JUST_AFTER,
  sample,
})

const pushed = (overrides: Partial<PullSample> = {}): PrObservation => {
  const sample = pull({ headSha: NEW, ...overrides })

  return webhook({ ...sample, headAttestedAt: sample.pullUpdatedAt })
}

const restRead = (args: { observedAt: string; sample?: Partial<PullSample> }): PrObservation => ({
  kind: 'pull',
  source: EPrSource.Poll,
  observedAt: args.observedAt,
  sample: pull({ ...args.sample, headAttestedAt: args.observedAt }),
})

const fold = (observations: readonly PrObservation[], state: PrFoldState | null = null) =>
  foldPrObservations({ observations: observations.flatMap(withHeadAttestation), state }).state

function permutationsOf<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) return [[...items]]

  return items.flatMap((item, index) =>
    permutationsOf([...items.slice(0, index), ...items.slice(index + 1)]).map((rest) => [
      item,
      ...rest,
    ]),
  )
}

const headsInEveryOrder = (observations: readonly PrObservation[]) => [
  ...new Set(permutationsOf(observations).map((order) => fold(order)?.pull?.headSha)),
]

describe('a push and another change in the same second', () => {
  const readyForReview = webhook(pull())

  it('takes the pushed head when the replaced sha is greater as text, in both orders', () => {
    expect(OLD > NEW).toBe(true)
    expect(fold([readyForReview, pushed()])?.pull?.headSha).toBe(NEW)
    expect(fold([pushed(), readyForReview])?.pull?.headSha).toBe(NEW)
  })

  it('reads the replacement off a synchronize payload', () => {
    const payloadOf = (extra: Record<string, unknown>) => ({
      ...extra,
      pull_request: {
        number: 4040,
        title: 'give each routine a folder',
        html_url: 'https://github.com/dennisofficial/atlas/pull/4040',
        state: 'open',
        draft: false,
        merged_at: null,
        closed_at: null,
        updated_at: SECOND,
        base: { ref: 'main', repo: { full_name: 'dennisofficial/atlas' } },
        head: { ref: 'dennis/routine-folder', sha: NEW, repo: null },
      },
    })
    const attestedBy = (extra: Record<string, unknown>) =>
      pullSampleOfPayload(payloadOf(extra))?.headAttestedAt ?? null

    expect(attestedBy({ action: 'synchronize', before: OLD, after: NEW })).toBe(SECOND)
    expect(attestedBy({ action: 'synchronize', before: NEW, after: OLD })).toBeNull()
    expect(attestedBy({ action: 'ready_for_review' })).toBeNull()
  })

  it('refuses a read of the replaced head made before GitHub moved it', () => {
    const early = restRead({ observedAt: JUST_AFTER })

    expect(headsInEveryOrder([early, pushed(), readyForReview])).toEqual([NEW])
  })

  it('keeps the draft flag of the second whichever head wins', () => {
    const converted = webhook(pull({ state: EPrState.Draft }))

    for (const order of permutationsOf([converted, pushed()])) {
      const state = fold(order)
      expect(state?.pull?.headSha).toBe(NEW)
      expect(state?.pull?.state).toBe(EPrState.Draft)
    }
  })

  it('lets a merge of the second beat a push of the second', () => {
    const merged = webhook(pull({ state: EPrState.Merged, closedAt: SECOND, mergedAt: SECOND }))

    for (const order of permutationsOf([merged, pushed()])) {
      expect(fold(order)?.pull?.state).toBe(EPrState.Merged)
      expect(fold(order)?.pull?.headSha).toBe(OLD)
    }
  })

  it('folds one state from every order of the samples of one second', () => {
    const observations = [
      readyForReview,
      pushed(),
      restRead({ observedAt: JUST_AFTER }),
      restRead({ observedAt: A_LITTLE_LATER, sample: { headSha: NEW } }),
      webhook(pull({ headSha: NEW, title: 'renamed' })),
    ]
    const states = permutationsOf(observations).map((order) => JSON.stringify(fold(order)))

    expect(new Set(states).size).toBe(1)
    expect(headsInEveryOrder(observations)).toEqual([NEW])
  })

  it('lets a force-push back to the earlier commit land', () => {
    const back = pushed({ headSha: OLD, pullUpdatedAt: NEXT_SECOND })

    expect(headsInEveryOrder([readyForReview, pushed(), back])).toEqual([OLD])
  })
})

describe('a pull request stuck on the replaced head', () => {
  const stuck = () => fold([webhook(pull())])

  it('moves to the head that a later read reports for the same second', () => {
    const read = restRead({ observedAt: HOURS_LATER, sample: { headSha: NEW } })

    expect(fold([read], stuck())?.pull?.headSha).toBe(NEW)
  })

  it('moves to it from an early read as well', () => {
    const read = restRead({ observedAt: A_LITTLE_LATER, sample: { headSha: NEW } })

    expect(fold([read], stuck())?.pull?.headSha).toBe(NEW)
  })

  it('stays moved when the delayed sample of the replaced head arrives', () => {
    const read = restRead({ observedAt: HOURS_LATER, sample: { headSha: NEW } })
    const repaired = fold([read], stuck())

    expect(fold([webhook(pull())], repaired)?.pull?.headSha).toBe(NEW)
    expect(fold([restRead({ observedAt: JUST_AFTER })], repaired)?.pull?.headSha).toBe(NEW)
  })

  it('lets a read made well after the second settle two pushes inside it', () => {
    const between = pushed({ headSha: OLD })
    const read = restRead({ observedAt: HOURS_LATER, sample: { headSha: NEW } })

    expect(headsInEveryOrder([between, pushed(), read])).toEqual([NEW])
  })
})

describe('the time a head was attested', () => {
  const head = (observedAt: string): PrObservation => ({
    kind: 'mergeability',
    source: EPrSource.Poll,
    observedAt,
    sample: {
      headSha: NEW,
      baseBranch: 'main',
      mergeable: null,
      mergeClean: null,
      observedAt,
    },
  })

  it('keeps the latest of the unknown mergeability samples in any order', () => {
    const held = fold([webhook(pull({ headSha: NEW }))])

    for (const order of permutationsOf([head(JUST_AFTER), head(A_LITTLE_LATER)])) {
      expect(fold(order, held)?.mergeability?.observedAt).toBe(A_LITTLE_LATER)
    }
  })
})
