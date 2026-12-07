import {
  DEFAULT_CONTEXT_DANGER_AT_K,
  DEFAULT_CONTEXT_WARN_AT_K,
  type QualityPolicyDescriptor,
} from '@dltech/atlas-core'
import { EVerdictTiming } from '@dltech/atlas-wire/web'

import { ESettingFieldKind, type ISettingField } from './setting-fields'

const toggle = (args: {
  key: string
  title: string
  description: string
  fallback: boolean
}): ISettingField => ({
  kind: ESettingFieldKind.Toggle,
  ...args,
})

export const CONTEXT_FIELDS: ISettingField[] = [
  toggle({
    key: 'skills.suggest',
    title: 'Suggest a skill per turn',
    description:
      'Before each turn, the classifier scores the likely skills against the thread and names at most one to the agent as a hint it can ignore. Off when the classifier is off.',
    fallback: true,
  }),
  {
    kind: ESettingFieldKind.Range,
    key: 'context.autoRotate',
    title: 'Rotate the context automatically at',
    description:
      'How full the context window may get before Atlas rotates the thread by itself: one model call writes a handoff brief, a marker goes into the transcript, and the thread goes on from the brief. Checked before each model step and when a turn ends. Zero turns off only this percentage: /rotate, rotate_context and the token thresholds below still rotate.',
    fallback: 85,
    min: 0,
    max: 100,
    step: 5,
    unit: '%',
  },
  {
    kind: ESettingFieldKind.Range,
    key: 'context.subAgentNudgeAt',
    title: 'Invite a sub-agent to rotate at',
    description:
      'Thousands of context tokens at which a sub-agent is told once that it may rotate itself with rotate_context. Told again only after a rotation. Zero never tells it.',
    fallback: 300,
    min: 0,
    max: 1000,
    step: 50,
    unit: 'k',
  },
  {
    kind: ESettingFieldKind.Range,
    key: 'context.subAgentRotateAt',
    title: 'Rotate a sub-agent at',
    description:
      'Thousands of context tokens at which Atlas rotates a sub-agent by itself before its next model step, even while other sub-agents run. Zero leaves only the percentage above.',
    fallback: 500,
    min: 0,
    max: 1000,
    step: 50,
    unit: 'k',
  },
  {
    kind: ESettingFieldKind.Range,
    key: 'context.teammateNudgeAt',
    title: 'Invite a teammate to rotate at',
    description:
      'Thousands of context tokens at which a teammate session is told once that it may rotate itself with rotate_context. Told again only after a rotation. Zero never tells it.',
    fallback: 300,
    min: 0,
    max: 1000,
    step: 50,
    unit: 'k',
  },
  {
    kind: ESettingFieldKind.Range,
    key: 'context.teammateRotateAt',
    title: 'Rotate a teammate at',
    description:
      'Thousands of context tokens at which Atlas rotates a teammate session by itself before its next model step. Its own running sub-agents do not hold it back. Zero leaves only the percentage above.',
    fallback: 500,
    min: 0,
    max: 1000,
    step: 50,
    unit: 'k',
  },
  {
    kind: ESettingFieldKind.Range,
    key: 'context.warnAt',
    title: 'Turn the context ring yellow at',
    description:
      'Thousands of context tokens at which the context ring turns yellow, so a large context, which makes every call cost more, is seen early. It also turns yellow at 70% of the window, whichever comes first. Zero leaves only the percentage.',
    fallback: DEFAULT_CONTEXT_WARN_AT_K,
    min: 0,
    max: 1000,
    step: 50,
    unit: 'k',
  },
  {
    kind: ESettingFieldKind.Range,
    key: 'context.dangerAt',
    title: 'Turn the context ring red at',
    description:
      'Thousands of context tokens at which the context ring turns red: time to summarise or rotate. It also turns red at 90% of the window, whichever comes first. Keep it above the yellow size. Zero leaves only the percentage.',
    fallback: DEFAULT_CONTEXT_DANGER_AT_K,
    min: 0,
    max: 1000,
    step: 50,
    unit: 'k',
  },
]

export const EXPERIMENTAL_FIELDS: ISettingField[] = [
  toggle({
    key: 'experimental.grillingCeremony',
    title: 'Grilling ceremony',
    description:
      'Plan feature-sized work by interviewing you first: one question at a time, with a recommended answer, capturing each decision as it settles.',
    fallback: false,
  }),
  {
    kind: ESettingFieldKind.Choice,
    key: 'github.prEvents.verdictTiming',
    title: 'CI verdict timing',
    description:
      'When a pull request’s checks count as a verdict that wakes a parked sandbox. Fail fast reports the first failed check; settled waits for every check.',
    fallback: EVerdictTiming.FailFast,
    options: [
      { value: EVerdictTiming.FailFast, label: 'Fail fast' },
      { value: EVerdictTiming.Settled, label: 'Settled' },
    ],
  },
]

export const QUALITY_FIELDS: ISettingField[] = [
  toggle({
    key: 'quality.enabled',
    title: 'Code quality review',
    description:
      'Runs whenever a classifier is set in the Classifier section of Behaviour, and is off without one. After a file write, the classifier reviews the changed scope against the enabled policies and may leave the agent a one-time nudge. It never blocks or reverts a write. A review sends metadata to PostHog for every account, with a hashed session link and no conversation text.',
    fallback: true,
  }),
]

export const policyFieldOf = (policy: QualityPolicyDescriptor): ISettingField => ({
  kind: ESettingFieldKind.Toggle,
  key: policy.settingKey,
  title: policy.title,
  description: policy.description,
  fallback: policy.defaultEnabled,
})

export const qualityFieldsOf = (policies: readonly QualityPolicyDescriptor[]): ISettingField[] => [
  ...QUALITY_FIELDS,
  ...policies.map(policyFieldOf),
]
