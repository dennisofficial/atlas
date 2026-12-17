import { describe, expect, it } from 'bun:test'

import { EEffort, EModelRole, refKey } from '@dltech/atlas-core'

import {
  ADVISOR_MODEL,
  FALLBACK_MODEL,
  MAIN_MODEL,
  optionsFixture,
  STALE_MODEL,
} from './model-catalog-fixture'
import {
  choiceOf,
  followNoteOf,
  ownsModel,
  PAGE_ROLES,
  resolveRoles,
  roleTipOf,
  roleTitleOf,
  staleOwnerOf,
} from '../model-roles'
import { modelsDraftFrom, type IModelsDraft } from '../models-settings'

const saved = () => modelsDraftFrom(new Map())

const teammate = 'agent-type:teammate'

describe('resolveRoles', () => {
  it('shows a follower the model, effort and fast it inherits', () => {
    const draft = { ...saved(), main: { model: MAIN_MODEL, effort: 'high', fast: true } }
    const choices = resolveRoles({ draft, models: optionsFixture() })
    const subagents = choiceOf({ choices, role: EModelRole.Subagents })
    expect(refKey(subagents.ref)).toBe(MAIN_MODEL)
    expect(subagents.effort).toBe(EEffort.High)
    expect(subagents.fast).toBe(true)
    expect(subagents.follows).toBe(EModelRole.Main)
    expect(subagents.stale).toBe(false)
  })

  it.each(['researcher', 'ci', 'designer'])(
    'offers %s a model that follows subagents',
    (agentType) => {
      const draft = {
        ...saved(),
        subagents: { model: MAIN_MODEL, effort: 'medium', fast: false },
      }
      const choices = resolveRoles({ draft, models: optionsFixture() })
      const choice = choiceOf({ choices, role: { agentType } })
      expect(PAGE_ROLES).toContainEqual({ agentType })
      expect(roleTitleOf({ agentType })).toBe(agentType)
      expect(roleTipOf({ agentType })).not.toBe('')
      expect(refKey(choice.ref)).toBe(MAIN_MODEL)
      expect(choice.follows).toBe(EModelRole.Subagents)
    },
  )

  it('lets an agent type follow subagents unless it has its own model', () => {
    const draft: IModelsDraft = {
      ...saved(),
      subagents: { model: MAIN_MODEL, effort: 'medium', fast: false },
    }
    const choices = resolveRoles({ draft, models: optionsFixture() })
    const builder = choiceOf({ choices, role: { agentType: 'builder' } })
    expect(refKey(builder.ref)).toBe(MAIN_MODEL)
    expect(builder.follows).toBe(EModelRole.Subagents)
    expect(draft[teammate]?.model).toBe('')
  })

  it('shows the fallback model for main when nothing is stored', () => {
    const choices = resolveRoles({ draft: saved(), models: optionsFixture() })
    expect(refKey(choiceOf({ choices, role: EModelRole.Main }).ref)).toBe(FALLBACK_MODEL)
  })

  it('runs the advisor on Fable 5.2 when nothing is stored', () => {
    const choices = resolveRoles({ draft: saved(), models: optionsFixture() })
    const advisor = choiceOf({ choices, role: EModelRole.Advisor })

    expect(refKey(advisor.ref)).toBe(ADVISOR_MODEL)
    expect(advisor.follows).toBeUndefined()
    expect(ownsModel(advisor)).toBe(true)
    expect(advisor.stale).toBe(false)
  })

  it('lets a stored advisor model replace the default', () => {
    const draft = { ...saved(), advisor: { model: MAIN_MODEL, effort: 'high', fast: false } }
    const choices = resolveRoles({ draft, models: optionsFixture() })
    const advisor = choiceOf({ choices, role: EModelRole.Advisor })

    expect(refKey(advisor.ref)).toBe(MAIN_MODEL)
    expect(advisor.effort).toBe(EEffort.High)
  })
})

describe('followNoteOf', () => {
  it('names the role a row follows, and none for a role on a default of its own', () => {
    expect(followNoteOf(EModelRole.Compaction)).toBe('Follows main agent')
    expect(followNoteOf({ agentType: 'builder' })).toBe('Follows subagents')
    expect(followNoteOf(EModelRole.Advisor)).toBeUndefined()
  })
})

describe('staleOwnerOf', () => {
  it('names the first role in row order that owns an unreachable model', () => {
    const draft = {
      ...saved(),
      main: { model: STALE_MODEL, effort: '', fast: false },
    }
    const choices = resolveRoles({ draft, models: optionsFixture() })
    expect(choiceOf({ choices, role: EModelRole.Main }).stale).toBe(true)
    expect(staleOwnerOf(choices)?.role).toBe(EModelRole.Main)
  })

  it('leaves followers of a stale model without a warning of their own', () => {
    const draft = { ...saved(), main: { model: STALE_MODEL, effort: '', fast: false } }
    const choices = resolveRoles({ draft, models: optionsFixture() })
    for (const role of [EModelRole.Subagents, EModelRole.Quick] as const) {
      expect(choiceOf({ choices, role }).stale).toBe(false)
    }
    expect(staleOwnerOf(choices)?.role).toBe(EModelRole.Main)
  })

  it('reports no owner when every stored model is reachable', () => {
    const draft = { ...saved(), main: { model: MAIN_MODEL, effort: '', fast: false } }
    expect(staleOwnerOf(resolveRoles({ draft, models: optionsFixture() }))).toBeUndefined()
  })
})
