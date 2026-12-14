import { describe, expect, it } from 'bun:test'

import { EAuthKind } from '../../credentials/account'
import { toThreadId } from '../../events/ids'
import { ERunFailureKind, type RunFailureAgent } from '../../events/run-failure'
import { EWaitEpisodeKind, type WaitingForModel } from '../../model-recovery/waiting'
import { waitEpisodeGroupKey } from '../../model-recovery/waiting-projector'
import { EProviderFailureKind } from '../../models/provider-failure'
import * as repairEpisode from '../repair-episode'
import {
  type CredentialRepair,
  ERepairAction,
  ERepairSource,
  type OpenStop,
  repairActionsOf,
  repairOfStops,
  waitStopsFrom,
} from '../repair-episode'
import { CHILD, credentialEpisode, credentialWait, MAIN } from './repair-fixtures'

const agentOf = (agentId: string): RunFailureAgent => ({
  agentId,
  agentType: 'explore',
  intent: `run ${agentId}`,
})

const stopOf = (overrides: Partial<OpenStop> = {}): OpenStop => ({
  seq: 1,
  at: '2026-12-14T00:00:01.000Z',
  source: ERepairSource.Failure,
  providerId: 'anthropic',
  accountId: 'a1',
  modelId: null,
  kind: ERunFailureKind.Auth,
  reason: null,
  resetAt: null,
  main: false,
  agent: null,
  ...overrides,
})

const repairOf = (overrides: Partial<CredentialRepair> = {}): CredentialRepair => ({
  source: ERepairSource.Failure,
  providerId: 'anthropic',
  modelId: null,
  accountId: 'a1',
  kind: ERunFailureKind.Auth,
  reason: null,
  resetAt: null,
  since: '2026-12-14T00:00:01.000Z',
  seq: 1,
  main: true,
  agents: [],
  ...overrides,
})

describe('repair-episode surface', () => {
  it('exports the same names it did before the split', () => {
    expect(Object.keys(repairEpisode).sort()).toEqual([
      'ERepairAction',
      'ERepairSource',
      'REPAIRABLE_FAILURE_KINDS',
      'credentialRepairOf',
      'repairActionsOf',
      'repairOfStops',
      'stopOfEnding',
      'stopOfFailure',
      'waitStopsFrom',
    ])
  })
})

describe('repairOfStops', () => {
  it('returns null for no stops', () => {
    expect(repairOfStops([])).toBeNull()
  })

  it('takes the newest stop by seq whatever the input order', () => {
    const repair = repairOfStops([
      stopOf({ seq: 9, at: 'late', accountId: 'a2', kind: ERunFailureKind.Quota }),
      stopOf({ seq: 3, at: 'early' }),
    ])
    expect(repair).toEqual({
      source: ERepairSource.Failure,
      providerId: 'anthropic',
      modelId: null,
      accountId: 'a2',
      kind: ERunFailureKind.Quota,
      reason: null,
      resetAt: null,
      since: 'late',
      seq: 9,
      main: false,
      agents: [],
    })
  })

  it('groups the stops of the newest account, keeps each agent once and in seq order', () => {
    const repair = repairOfStops([
      stopOf({ seq: 5, agent: agentOf('c2') }),
      stopOf({ seq: 2, agent: agentOf('c1') }),
      stopOf({ seq: 4, agent: agentOf('c1') }),
      stopOf({ seq: 3, accountId: 'other', main: true, agent: agentOf('c3') }),
      stopOf({ seq: 1, main: true }),
    ])
    expect(repair?.main).toBe(true)
    expect(repair?.agents).toEqual([agentOf('c1'), agentOf('c2')])
  })

  it('keys a group by provider as well as account', () => {
    const repair = repairOfStops([
      stopOf({ seq: 1, providerId: 'openai', main: true }),
      stopOf({ seq: 2, agent: agentOf('c1') }),
    ])
    expect(repair?.main).toBe(false)
  })
})

describe('waitStopsFrom', () => {
  const episode = credentialEpisode()
  const latest = new Map([[waitEpisodeGroupKey(episode), { seq: 7, at: 'opened' }]])

  it('opens one stop per affected thread, naming children from their spawn', () => {
    const stops = waitStopsFrom({
      mainThreadId: MAIN,
      spawned: new Map([[CHILD, agentOf(CHILD)]]),
      latest,
      waiting: [
        credentialWait({
          episode,
          reason: EProviderFailureKind.Quota,
          resetAt: 'reset',
          affectedThreadIds: [MAIN, CHILD, toThreadId('unknown')],
        }),
      ],
    })
    const common = {
      seq: 7,
      at: 'opened',
      source: ERepairSource.Waiting,
      providerId: 'anthropic',
      accountId: 'a1',
      modelId: null,
      kind: ERunFailureKind.Quota,
      reason: EProviderFailureKind.Quota,
      resetAt: 'reset',
    }
    expect(stops).toEqual([
      { ...common, main: true, agent: null },
      { ...common, main: false, agent: agentOf(CHILD) },
      { ...common, main: false, agent: { agentId: 'unknown', agentType: '', intent: '' } },
    ])
  })

  it('reads a wait with no reason as another kind', () => {
    const [stop] = waitStopsFrom({
      mainThreadId: MAIN,
      spawned: new Map(),
      latest,
      waiting: [credentialWait({ episode, reason: null })],
    })
    expect(stop?.kind).toBe(ERunFailureKind.Other)
  })

  it('skips a wait with no opening event and a control-plane wait', () => {
    const controlPlane: WaitingForModel = {
      ...credentialWait(),
      episode: {
        kind: EWaitEpisodeKind.ControlPlane,
        code: 'overloaded',
        providerId: 'anthropic',
        modelId: null,
      },
    }
    const stops = waitStopsFrom({
      mainThreadId: MAIN,
      spawned: new Map(),
      latest,
      waiting: [credentialWait({ episode: credentialEpisode({ accountId: 'a9' }) }), controlPlane],
    })
    expect(stops).toEqual([])
  })
})

describe('repairActionsOf for the kinds the spec does not name', () => {
  const actionsOf = (kind: ERunFailureKind, accountKind: EAuthKind | null) =>
    repairActionsOf({ repair: repairOf({ kind }), accountKind, otherAccountsOfProvider: 0 })

  it('offers sign-in but no model swap for a delivery failure', () => {
    expect(actionsOf(ERunFailureKind.Delivery, EAuthKind.Oauth)).toEqual([ERepairAction.ReSignIn])
    expect(actionsOf(ERunFailureKind.Delivery, EAuthKind.ApiKey)).toEqual([
      ERepairAction.ReplaceKey,
    ])
  })

  it('offers a key but no sign-in for a missing credential', () => {
    expect(actionsOf(ERunFailureKind.MissingCredential, EAuthKind.Oauth)).toEqual([
      ERepairAction.SwapModel,
    ])
    expect(actionsOf(ERunFailureKind.MissingCredential, EAuthKind.ApiKey)).toEqual([
      ERepairAction.ReplaceKey,
      ERepairAction.SwapModel,
    ])
  })

  it('offers no key for a quota on an api key', () => {
    expect(actionsOf(ERunFailureKind.Quota, EAuthKind.ApiKey)).toEqual([ERepairAction.SwapModel])
  })
})
