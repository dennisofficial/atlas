import { describe, expect, it } from 'bun:test'

import { toThreadId } from '../../../events/ids'
import type { Event } from '../../../events/envelope'
import { projectWaiting } from '../../../model-recovery/waiting-projector'
import { credentialRepairOf } from '../../../repair/repair-episode'
import { failedRunHoldsResume } from '../../../repair/repair-resume'
import { stepStatusFacts, initialStatusFacts } from '../../views/status-facts'
import { foldableEvents } from '../../visibility'
import { unfinishedCommandIdsOf } from '../../command-entries'
import { owedStopScopesOf, stopDebtMarkOf, type StopDebtMark } from '../../stop-debts'
import { meterOf, rebuildMeter, initialMeterState } from '../../views/meter-state'
import { stepReadingOf } from '../../views/step-reading'
import type { RecordEvent } from '../../event'
import { callScopeKeyOf } from '../scope-key'
import { foldHostState, initialHostState, type HostState } from '../host-state'
import * as f14 from '../folds/f14-waits'
import { answeredCallIdsOf, firstPostedMessageOf, spawnedChildrenOf } from '../oracles'
import {
  crewChildrenOf,
  failedRunHoldsResumeOfState,
  repairHoldsResumeOfState,
  unfinishedCommandIdsOfState,
  owedStopScopesOfState,
} from '../projections'
import { credentialRepairOfFold } from '../folds/f08-repair'
import { generateLog } from './log-corpus'
import { cachedOf, survivingLoopOf, visibleOf } from './oracle-views'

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

describe('each late fold equals its batch oracle', () => {
  it('F8 credential repair', () => {
    eachLog(({ log, state }) => {
      const cached = cachedOf(log)
      expect(credentialRepairOfFold({ fold: state.repair, mainThreadId: THREAD })).toEqual(
        credentialRepairOf({ mainThreadId: THREAD, events: cached }),
      )
      expect(repairHoldsResumeOfState(state)).toBe(
        credentialRepairOf({ mainThreadId: THREAD, events: cached })?.main === true,
      )
      expect(failedRunHoldsResumeOfState(state)).toBe(
        failedRunHoldsResume({ mainThreadId: THREAD, events: cached }),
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
