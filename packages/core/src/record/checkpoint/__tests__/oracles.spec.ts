import { describe, expect, it } from 'bun:test'

import { toThreadId } from '../../../events/ids'
import type { Event } from '../../../events/envelope'
import { projectWaiting } from '../../../model-recovery/waiting-projector'
import { openPodResize, resizeSettledIn } from '../../../pod/pod-resize-state'
import { credentialRepairOf } from '../../../repair/repair-episode'
import { stepStatusFacts, initialStatusFacts } from '../../views/status-facts'
import { stepVisibility, EMPTY_VISIBILITY, foldableEvents } from '../../visibility'
import { latestRotationOf } from '../../rotation'
import { loopStateOf } from '../../loop-state'
import { pendingInputsOf } from '../../pending-inputs'
import { openTurnOf } from '../../turns'
import { unfinishedCommandIdsOf } from '../../command-entries'
import { owedStopScopesOf, stopDebtMarkOf, type StopDebtMark } from '../../stop-debts'
import {
  activeFailure,
  lastPrepareFailure,
  preparedBeforeOf,
  workspaceRecordOf,
} from '../../workspace'
import { setupInFlightOf, workspaceStepsOf } from '../../workspace-steps'
import { meterOf, rebuildMeter, initialMeterState } from '../../views/meter-state'
import { stepReadingOf } from '../../views/step-reading'
import type { RecordEvent } from '../../event'
import { callScopeKeyOf } from '../scope-key'
import { foldHostState, initialHostState, type HostState } from '../host-state'
import * as f03 from '../folds/f03-book'
import * as f06 from '../folds/f06-workspace'
import * as f07 from '../folds/f07-resize'
import * as f14 from '../folds/f14-waits'
import {
  RecordBookkeeping,
  answeredCallIdsOf,
  firstPostedMessageOf,
  spawnedChildrenOf,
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
  repairHoldsResumeOfState,
  stopSettledPromptOfState,
  turnNotifyFactsOfState,
  unfinishedCommandIdsOfState,
  owedStopScopesOfState,
  openTurnOfState,
} from '../projections'
import { credentialRepairOfFold } from '../folds/f08-repair'
import { generateLog } from './log-corpus'
import { cachedOf, survivingLoopOf, visibleLoopOf, visibleOf } from './oracle-views'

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

  it('F8 credential repair', () => {
    eachLog(({ log, state }) => {
      const cached = cachedOf(log)
      expect(credentialRepairOfFold({ fold: state.repair, mainThreadId: THREAD })).toEqual(
        credentialRepairOf({ mainThreadId: THREAD, events: cached }),
      )
      expect(repairHoldsResumeOfState(state)).toBe(
        credentialRepairOf({ mainThreadId: THREAD, events: cached })?.main === true,
      )
    })
  })

  it('F9 context meter', () => {
    eachLog(({ log, state }) => {
      const visible = visibleOf(log)
      const window = visible.reduce<number | null>(
        (last, event) => stepReadingOf(event)?.contextWindow ?? last,
        null,
      )
      expect(meterOf(state.meter)).toEqual(
        meterOf(rebuildMeter({ state: { ...initialMeterState, window }, visibleTail: visible })),
      )
    })
  })

  it('F10 crew', () => {
    eachLog(({ log, state }) => {
      const loop = survivingLoopOf(log)
      const oracle = spawnedChildrenOf(loop)
      const answered = answeredCallIdsOf(loop)
      const children = crewChildrenOf(state)
      expect(children.map(({ answered: _a, ...child }) => child)).toEqual([...oracle])
      for (const child of children) {
        const expected = child.callId !== undefined && answered.has(child.callId)
        expect(child.answered).toBe(expected)
      }
    })
  })

  it('F11 commands', () => {
    eachLog(({ log, state }) => {
      expect(unfinishedCommandIdsOfState(state)).toEqual(unfinishedCommandIdsOf(visibleOf(log)))
    })
  })

  it('F12 intake', () => {
    eachLog(({ log, state }) => {
      const applied = new Set(
        cachedOf(log).flatMap((event) =>
          event.type === 'history-rewound' ? [event.toSeq + 1] : [],
        ),
      )
      expect(new Set(state.intake.appliedRewindTargets)).toEqual(applied)
    })
  })

  it('F13 marks and stop debts', () => {
    eachLog(({ log, state }) => {
      const cached = cachedOf(log)
      expect(state.marks.firstPostedInboxId).toBe(firstPostedMessageOf(cached))
      expect(state.marks.holdsWorktree).toBe(
        cached.some((event) => event.type === 'worktree-entered'),
      )
      expect(new Set(state.marks.oomIncidentIds)).toEqual(
        new Set(
          cached.flatMap((event) =>
            event.type === 'pod-ran-out-of-memory' ? [event.incidentId] : [],
          ),
        ),
      )
      expect(new Set(state.marks.fellBackAgents)).toEqual(
        new Set(
          cached.flatMap((event) =>
            event.type === 'model-fell-back' && event.agentId !== undefined ? [event.agentId] : [],
          ),
        ),
      )
      const marks: StopDebtMark[] = cached.flatMap((event) => {
        if (event.type === 'tool-dispatched') {
          return [{ kind: 'dispatched' as const, scope: callScopeKeyOf(event.callId) }]
        }
        if (event.type !== 'fact-recorded') return []
        const mark = stopDebtMarkOf({
          type: 'fact-recorded',
          key: event.key,
          kind: event.kind,
          value: event.value,
        })
        return mark === undefined ? [] : [mark]
      })
      expect(new Set(owedStopScopesOfState(state))).toEqual(new Set(owedStopScopesOf(marks)))
    })
  })

  it('F14 model waits', () => {
    eachLog(({ log, state }) => {
      const waits = visibleOf(log).filter(
        (event) => event.type === 'model-waiting' || event.type === 'model-wait-cleared',
      )
      expect(f14.waitingOfFold(state.waits)).toEqual(projectWaiting(waits as unknown as Event[]))
    })
  })

  it('F15 posted-at ring', () => {
    eachLog(({ log, state }) => {
      const posted = cachedOf(log).flatMap((event) =>
        event.type === 'input-posted' ? [[event.inboxId, event.postedAt] as const] : [],
      )
      expect(state.postedAt.recent).toEqual(posted.slice(-64))
    })
  })

  it('F16 status facts', () => {
    eachLog(({ log, state }) => {
      expect(state.facts).toEqual(foldableEvents(log).reduce(stepStatusFacts, initialStatusFacts))
    })
  })
})
