export enum ESettingFieldKind {
  Toggle = 'toggle',
  Choice = 'choice',
  Range = 'range',
}

type FieldBase = {
  key: string
  title: string
  description: string
}

export type SettingScalar = boolean | number | string

export type SettingField =
  | (FieldBase & { kind: ESettingFieldKind.Toggle; fallback: boolean })
  | (FieldBase & {
      kind: ESettingFieldKind.Choice
      fallback: string
      options: ReadonlyArray<{ value: string; label: string }>
    })
  | (FieldBase & {
      kind: ESettingFieldKind.Range
      fallback: number
      min: number
      max: number
      step: number
      unit: string
    })

export type FieldValues = Record<string, SettingScalar>

export function defaultsOf(fields: readonly SettingField[]): FieldValues {
  return Object.fromEntries(fields.map((field) => [field.key, field.fallback]))
}

function toggle(args: {
  key: string
  title: string
  description: string
  fallback: boolean
}): SettingField {
  return { kind: ESettingFieldKind.Toggle, ...args }
}

export const CONTEXT_FIELDS: SettingField[] = [
  toggle({
    key: 'context.projectInstructions',
    title: 'Project instructions',
    description:
      'Load the instruction files a repository carries for its agents. A deeper file overrides a shallower one.',
    fallback: true,
  }),
  toggle({
    key: 'context.userInstructions',
    title: 'Personal instructions',
    description:
      'Also load your own ATLAS.md, which applies to every project. The repository wins any disagreement with it.',
    fallback: true,
  }),
  {
    kind: ESettingFieldKind.Choice,
    key: 'context.filenames',
    title: 'Borrowed instruction files',
    description:
      'Which instruction files from other harnesses a repository is read for. ATLAS.md is always read and loaded last.',
    fallback: 'both',
    options: [
      { value: 'both', label: 'AGENTS.md + CLAUDE.md' },
      { value: 'claude', label: 'CLAUDE.md' },
      { value: 'agents', label: 'AGENTS.md' },
      { value: 'none', label: 'Neither' },
    ],
  },
  toggle({
    key: 'context.reload',
    title: 'Reload on change',
    description:
      'Re-read the instruction files every turn, so an edit takes effect in the conversation you are already in. Off freezes them as they were when it opened.',
    fallback: true,
  }),
  toggle({
    key: 'skills.suggest',
    title: 'Suggest a skill per turn',
    description:
      'Before each turn, the decision model ranks every skill against your message and names at most one to the agent as a hint it can ignore.',
    fallback: true,
  }),
  {
    kind: ESettingFieldKind.Range,
    key: 'context.autoCompact',
    title: 'Compact automatically at',
    description:
      'How full the context window may get before Atlas summarises older turns. Checked when a turn ends. Zero compacts only on /compact.',
    fallback: 90,
    min: 0,
    max: 100,
    step: 5,
    unit: '%',
  },
]

export const EXPERIMENTAL_FIELDS: SettingField[] = [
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
    fallback: 'fail-fast',
    options: [
      { value: 'fail-fast', label: 'Fail fast' },
      { value: 'settled', label: 'Settled' },
    ],
  },
]
