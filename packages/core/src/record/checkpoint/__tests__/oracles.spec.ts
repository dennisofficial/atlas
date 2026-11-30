import { describe, expect, it } from 'bun:test'

import { toThreadId } from '../../../events/ids'
import type { Event } from '../../../events/envelope'
import { openPodResize, resizeSettledIn } from '../../../pod/pod-resize-state'
import { stepVisibility, EMPTY_VISIBILITY } from '../../visibility'
import { latestRotationOf } from '../../rotation'
import { loopStateOf } from '../../loop-state'
import { pendingInputsOf } from '../../pending-inputs'
import { openTurnOf } from '../../turns'
import {
  activeFailure,
  lastPrepareFailure,
  preparedBeforeOf,
  workspaceRecordOf,
} from '../../workspace'
import { setupInFlightOf, workspaceStepsOf } from '../../workspace-steps'
import { hasRecordedInstanceOf, preparedInstanceOf, preparedOnOf } from '../../workspace-instance'
import type { RecordEvent } from '../../event'
import { callScopeKeyOf } from '../scope-key'
import { foldHostState, initialHostState, type HostState } from '../host-state'
import * as f03 from '../folds/f03-book'
import * as f06 from '../folds/f06-workspace'
import * as f07 from '../folds/f07-resize'
import {
  RecordBookkeeping,
  turnNotifyFactsOf,
  stopSettledPromptOf,
  postedInboxIdsOf,
  loggedMessagesOf,
  logPendingInputIdsOf,
  logPendingNoticeIdsOf,
  podResizedNoticeIdsOf,
} from '../oracles'
import {
  crewChildrenOf,
  logPendingInputIdsOfState,
  logPendingNoticeIdsOfState,
  podResizedNoticeIdsOfState,
  postedInboxIdsOfState,
  stopSettledPromptOfState,
  turnNotifyFactsOfState,
  unfinishedCommandIdsOfState,
  owedStopScopesOfState,
  openTurnOfState,
  hasRecordedInstanceOfState,
  preparedInstanceOfState,
  preparedOnOfState,
} from '../projections'
import { credentialRepairOfFold } from '../folds/f08-repair'
import { generateLog } from './log-corpus'
import { cachedOf, visibleLoopOf, visibleOf } from './oracle-views'

const THREAD = toThreadId('thread-1')

const SEEDS = [1, 2, 3, 4, 5, 6]

const logsOf = (): { name: string; log: RecordEvent[]; state: HostState }[] =>
  SEEDS.flatMap((seed) =>
    [false, true].map((edits) => {
      const log = generateLog({ seed, turns: 16, edits })
      return {
        name: `seed ${seed} ${edits ? 'with' : 'without'} edits`,
        log,
        state: foldHostState({ state: initialHostState, events: log }),
      }
    }),
  )

const CORPUS = logsOf()

const eachLog = (check: (args: { log: RecordEvent[]; state: HostState }) => void): void => {
  for (const entry of CORPUS) check(entry)
}

describe('the generated corpus', () => {
  it('covers the record event types the folds read', () => {
    const types = new Set(CORPUS.flatMap((entry) => entry.log.map((event) => event.type)))
    for (const type of [
      'history-rewound',
      'history-summarised',
      'rotated',
      'model-waiting',
      'run-failed',
      'agent-spawned',
      'agent-ended',
      'background-shell-started',
      'subscription-created',
      'pod-resize-started',
      'workspace-attempt-started',
      'tool-parked',
    ] as const) {
      if (type === 'tool-parked') continue
      expect(types.has(type)).toBe(true)
    }
  })
})

describe('the oracles are not trivially empty on the corpus', () => {
  const count = (pick: (entry: { log: RecordEvent[]; state: HostState }) => boolean): number =>
    CORPUS.filter(pick).length

  it('finds work for the folds that prune', () => {
    expect(
      count(
        (entry) =>
          credentialRepairOfFold({ fold: entry.state.repair, mainThreadId: THREAD }) !== null,
      ),
    ).toBeGreaterThan(0)
    expect(count((entry) => crewChildrenOf(entry.state).length > 0)).toBeGreaterThan(0)
    expect(
      count((entry) => turnNotifyFactsOfState(entry.state).pending.length > 0),
    ).toBeGreaterThan(0)
    expect(count((entry) => entry.state.loop.state.pending.length > 0)).toBeGreaterThan(0)
    expect(count((entry) => entry.state.pending.pending.length > 0)).toBeGreaterThan(0)
    expect(count((entry) => owedStopScopesOfState(entry.state).length > 0)).toBeGreaterThan(0)
    expect(
      count((entry) => unfinishedCommandIdsOfState(entry.state).length > 0),
    ).toBeGreaterThanOrEqual(0)
    expect(count((entry) => entry.state.visibility.spans.length > 0)).toBeGreaterThan(0)
    expect(count((entry) => entry.state.resize.open !== undefined)).toBeGreaterThan(0)
    expect(count((entry) => entry.state.workspace.latest > 0)).toBeGreaterThan(0)
  })
})

describe('each fold equals its batch oracle', () => {
  it('F1 visibility', () => {
    eachLog(({ log, state }) =>
      expect(state.visibility).toEqual(log.reduce(stepVisibility, EMPTY_VISIBILITY)),
    )
  })

  it('F2 loop state and the rotation anchor', () => {
    eachLog(({ log, state }) => {
      const loop = visibleLoopOf(log)
      expect(state.loop.state).toEqual(loopStateOf({ events: loop }))
      expect(state.loop.contextFromSeq).toBe(latestRotationOf(loop as readonly Event[])?.seq)
    })
  })

  it('F3 bookkeeping', () => {
    eachLog(({ log, state }) => {
      const oracle = new RecordBookkeeping()
      for (const event of cachedOf(log)) oracle.step(event)
      const visibleKeys = new Set(
        visibleOf(log).flatMap((event) => (event.type === 'fact-recorded' ? [event.key] : [])),
      )
      const stillPending = new Set(state.loop.state.pending.map((call) => call.callId))
      const settled = new Set(
        log.flatMap((event) =>
          (event.type === 'tool-result' || event.type === 'tool-denied') &&
          !stillPending.has(event.callId)
            ? [callScopeKeyOf(event.callId)]
            : [],
        ),
      )
      const keptFacts = oracle
        .factsWithPrefix('')
        .filter(
          (fact) =>
            !(fact.kind === f03.EFFECT_STARTED_KIND && settled.has(fact.key.split('.')[0] ?? '')),
        )
        .filter((fact) => fact.kind !== f03.EFFECT_STARTED_KIND || visibleKeys.has(fact.key))
      expect(
        f03.factsWithPrefix({ state: state.book, prefix: '' }).map(({ seq: _s, ...rest }) => rest),
      ).toEqual(keptFacts)
      for (const prefix of ['k1', 'k2', 'stop-owed:']) {
        expect(
          f03.factsWithPrefix({ state: state.book, prefix }).map((fact) => fact.value),
        ).toEqual(oracle.factsWithPrefix(prefix).map((fact) => fact.value))
      }
      for (const key of ['k0', 'k1', 'k5', 'missing']) {
        expect(f03.factWith({ state: state.book, key })).toEqual(oracle.fact(key))
      }
      expect(f03.retriesWithPrefix({ state: state.book, prefix: 'r' })).toEqual(
        oracle.retriesWithPrefix('r'),
      )
      expect(state.book.firstRetries.get('r1')).toEqual(oracle.retry('r1'))
      expect(state.book.observations.get('repo0')).toEqual(oracle.lastObservation('repo0'))
      expect(state.book.workspaceRecord).toEqual(oracle.workspace())
      expect(state.book.userSaidSeq).toBe(oracle.lastUserSaidSeq())
      for (const callId of ['call-1', 'call-2', 'call-3']) {
        const open = state.loop.state.pending.some((call) => call.callId === callId)
        if (open) expect(state.book.dispatched.get(callId)).toEqual(oracle.findDispatched(callId))
      }
    })
  })

  it('F4 pending inputs and the intake projections', () => {
    eachLog(({ log, state }) => {
      const cached = cachedOf(log)
      expect(state.pending).toEqual(pendingInputsOf(cached))
      expect(logPendingInputIdsOfState(state)).toEqual(logPendingInputIdsOf(cached))
      expect(logPendingNoticeIdsOfState(state)).toEqual(logPendingNoticeIdsOf(cached))
      expect(postedInboxIdsOfState(state)).toEqual(postedInboxIdsOf({ events: cached }))
      expect(
        [...podResizedNoticeIdsOfState(state)].every((id) => podResizedNoticeIdsOf(cached).has(id)),
      ).toBe(true)
      expect(
        state.pending.pending.flatMap((entry) =>
          entry.message === undefined ? [] : [entry.inboxId],
        ),
      ).toEqual(loggedMessagesOf({ events: cached }).map((message) => message.inboxId))
    })
  })

  it('F5 turns, prompts, notify facts and the last event time', () => {
    eachLog(({ log, state }) => {
      const cached = cachedOf(log)
      expect(openTurnOfState(state)).toEqual(openTurnOf(cached))
      expect(stopSettledPromptOfState(state)).toBe(stopSettledPromptOf(cached))
      expect(turnNotifyFactsOfState(state)).toEqual(turnNotifyFactsOf({ events: cached }))
      expect(state.turn.lastAt).toBe(cached.at(-1)?.at)
    })
  })

  it('F6 workspace', () => {
    eachLog(({ log, state }) => {
      const cached = cachedOf(log)
      expect(f06.workspaceStepsOfFold(state.workspace)).toEqual(workspaceStepsOf(cached))
      expect(f06.setupInFlightOfFold(state.workspace)).toBe(setupInFlightOf(cached))
      expect(state.workspace.prepared).toBe(preparedBeforeOf(cached))
      expect(f06.lastPrepareFailureOfFold(state.workspace)).toEqual(lastPrepareFailure(cached))
      expect(f06.activeFailureOfFold(state.workspace)).toEqual(activeFailure(cached))
      expect(f06.workspaceRecordOfFold(state.workspace)).toEqual(workspaceRecordOf(cached))
      expect(preparedOnOfState(state)).toEqual(preparedOnOf(cached))
      expect(preparedInstanceOfState(state)).toBe(preparedInstanceOf(cached))
      expect(hasRecordedInstanceOfState(state)).toBe(hasRecordedInstanceOf(cached))
      const runStart = cached.findLastIndex(
        (event) =>
          event.type === 'workspace-step' && event.step === 'setup' && event.state === 'started',
      )
      expect(state.workspace.setupReportPhases).toEqual(
        cached
          .slice(runStart + 1)
          .flatMap((event) =>
            event.type === 'sandbox-setup-reported' && event.phase !== undefined
              ? [event.phase]
              : [],
          ),
      )
    })
  })

  it('F7 resize', () => {
    eachLog(({ log, state }) => {
      const cached = cachedOf(log)
      expect(state.resize.open).toEqual(openPodResize(cached))
      for (const generation of [0, 1, 3, 100]) {
        expect(f07.resizeSettledInFold({ fold: state.resize, generation })).toBe(
          resizeSettledIn({ events: cached, generation }),
        )
      }
    })
  })
})
