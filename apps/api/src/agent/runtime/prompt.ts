import {
  ALL_PROMPT_GROUPS,
  EExecutionLocation,
  ERunner,
  type EPromptGroup,
  promptContextFor,
  type PromptFragment,
  type PromptSource,
  type PromptSpawner,
  type ProviderIdentity,
} from '@dltech/atlas-core'

import { FeaturesFragment } from './prompt-fragments/features'
import { AtlasIdentityFragment } from './prompt-fragments/identity'
import { AdvisorFragment } from './prompt-fragments/advisor'
import { DelegationFragment } from './prompt-fragments/agents'
import { EnvelopeContractFragment } from './prompt-fragments/envelope-contract'
import { ContextFolderFragment } from './prompt-fragments/context-folder'
import { AnswerInTextFragment } from './prompt-fragments/models'
import { CiteFileAndLineFragment, OutputShapeFragment } from './prompt-fragments/output'
import { TaskListFragment } from './prompt-fragments/plan'
import { DestructiveActionsFragment, GitEtiquetteFragment } from './prompt-fragments/safety'
import {
  AnswerHonestlyFragment,
  EndTurnMessageFragment,
  InvestigateThenExplainFragment,
  WorkLoopFragment,
} from './prompt-fragments/scope'
import {
  ParallelToolCallsFragment,
  PathEnvironmentFragment,
  PreferDedicatedToolsFragment,
} from './prompt-fragments/tools'
import { PromptFragmentRegistry } from './prompt-registry'

const registryOf = (extraFragments: readonly PromptFragment[]): PromptFragmentRegistry =>
  new PromptFragmentRegistry([
    new AtlasIdentityFragment(),
    new EnvelopeContractFragment(),
    new AnswerHonestlyFragment(),
    new InvestigateThenExplainFragment(),
    new WorkLoopFragment(),
    new EndTurnMessageFragment(),
    new ContextFolderFragment(),
    new PreferDedicatedToolsFragment(),
    new PathEnvironmentFragment(),
    new ParallelToolCallsFragment(),
    new DelegationFragment(),
    new DestructiveActionsFragment(),
    new GitEtiquetteFragment(),
    new OutputShapeFragment(),
    new CiteFileAndLineFragment(),
    new AnswerInTextFragment(),
    new FeaturesFragment(),
    new TaskListFragment(),
    new AdvisorFragment(),
    ...extraFragments,
  ])

export const agentHostPrompt = (args: {
  identity: () => ProviderIdentity
  extraFragments?: readonly PromptFragment[] | undefined
  spawner?: PromptSpawner | undefined
  groups?: readonly EPromptGroup[] | undefined
}): PromptSource => {
  const registry = registryOf(args.extraFragments ?? [])
  return ({ projectDirectory }) =>
    registry.compile(
      promptContextFor({
        groups: args.groups ?? ALL_PROMPT_GROUPS,
        provider: args.identity(),
        projectDirectory,
        placement: EExecutionLocation.Cloud,
        runner: ERunner.Cloud,
        spawner: args.spawner,
      }),
    )
}
