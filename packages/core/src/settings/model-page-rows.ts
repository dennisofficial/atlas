import { EFFORT_LADDER, EEffort } from '../models/effort-ladder'
import { ESettingPage, type SettingDefinition } from './definition'
import { EFFORT_OPTIONS_WITH_INHERIT, INHERIT_EFFORT } from './effort-rows'
import {
  advisorRoleRows,
  compactionRoleRows,
  quickRoleRows,
  subagentFastRow,
} from './model-role-rows'
import { ESettingId } from './setting-id'
import { ESettingKind, type SettingOption } from './value'

export const DEFAULT_EFFORT = EEffort.Medium

export const EFFORT_OPTIONS: readonly SettingOption[] = EFFORT_LADDER.map((effort) => ({
  value: effort,
  label: effort,
}))

export const MODEL_PAGE_ROWS: readonly SettingDefinition[] = [
  {
    id: ESettingId.ModelId,
    page: ESettingPage.Models,
    group: 'Model',
    label: 'Default model',
    description:
      'The model a session starts on when it has not been given one of its own. Every session remembers the model it was last switched to, so this is only what a new one begins with — which is why the switcher no longer writes it and this row does. --model outranks it for one launch.',
    kind: ESettingKind.Model,
    fallback: '',
    unsetLabel: 'automatic',
  },
  {
    id: ESettingId.ModelEffort,
    page: ESettingPage.Models,
    group: 'Model',
    label: 'Default effort',
    description:
      'How much thinking a model that takes a budget is given before it answers, for a session that has not been given an effort of its own. Choosing a default model beside this sets both at once; a model that offers no budget ignores it.',
    kind: ESettingKind.Choice,
    fallback: DEFAULT_EFFORT,
    options: EFFORT_OPTIONS,
  },
  {
    id: ESettingId.ModelFast,
    page: ESettingPage.Models,
    group: 'Model',
    label: 'Fast mode',
    description:
      'Start new sessions in fast mode on models that offer it: Claude Opus 5.5 and Opus 5, and the Codex models whose plan lists a fast tier. The same model answers faster at a higher price — a Claude plan pays for it from usage credits at twice the API rate, a ChatGPT plan spends its included usage 2.5 times as fast. Each session can still switch it on or off beside its effort.',
    kind: ESettingKind.Toggle,
    fallback: false,
  },
  {
    id: ESettingId.QuickModel,
    page: ESettingPage.Models,
    group: 'Background processes',
    label: 'Quick calls',
    description:
      'The model the quick background calls run on — tl;dr footers, session titles and the nudge judge — all of which pin a low effort and never read the session\u2019s own model. Left empty, they follow the default model. One choice serves them all: it is how you move the quick tier onto a cheaper model, or onto another provider when the usual one is having a bad day.',
    kind: ESettingKind.Model,
    fallback: '',
    unsetLabel: 'follow default',
  },
  ...quickRoleRows(),
  {
    id: ESettingId.CompactionModel,
    page: ESettingPage.Models,
    group: 'Background processes',
    label: 'Compaction',
    description:
      'The model that summarises older turns when the context window fills, both for the automatic compaction and for /compact. The summary is all the next turn sees of what it replaces, so a weak model here costs the thread its memory. Left empty, it follows the default model.',
    kind: ESettingKind.Model,
    fallback: '',
    unsetLabel: 'follow default',
  },
  ...compactionRoleRows(),
  {
    id: ESettingId.AdvisorModel,
    page: ESettingPage.Models,
    group: 'Background processes',
    label: 'Advisor',
    description:
      'The model the agent asks for a second opinion through the advisor tool. The advisor reads the thread as the main model does, answers once and runs no tools of its own. Left empty, it runs on Claude Fable 5.2, and an advisor that cannot run leaves the agent on its own model.',
    kind: ESettingKind.Model,
    fallback: '',
    unsetLabel: 'Claude Fable 5.2',
  },
  ...advisorRoleRows(),
  {
    id: ESettingId.SubagentModel,
    page: ESettingPage.Models,
    group: 'Background processes',
    label: 'Sub-agents',
    description:
      'The model every sub-agent runs on unless its own type is given one below or pins one in its definition. Left empty, a sub-agent runs on whatever model the thread that spawned it is on.',
    kind: ESettingKind.Model,
    fallback: '',
    unsetLabel: 'inherit thread',
  },
  {
    id: ESettingId.SubagentEffort,
    page: ESettingPage.Models,
    group: 'Background processes',
    label: 'Sub-agent effort',
    description:
      'How hard every sub-agent thinks before it answers, unless its own type is given an effort below. Left on inherit, a sub-agent thinks as hard as the agent that spawned it. A model that offers no budget ignores it.',
    kind: ESettingKind.Choice,
    fallback: INHERIT_EFFORT,
    options: EFFORT_OPTIONS_WITH_INHERIT,
  },
  subagentFastRow(),
  {
    id: ESettingId.ClassifierModel,
    page: ESettingPage.Models,
    group: 'Classifier',
    label: 'Classifier',
    description: 'The decision model behind skill suggestion. Never a chat model. Empty means off.',
    kind: ESettingKind.Model,
    fallback: '',
    unsetLabel: 'off',
  },
  {
    id: ESettingId.ModelFavourites,
    page: ESettingPage.Hidden,
    group: 'Model',
    label: 'Pinned models',
    description:
      'The models the switcher gathers into its own group at the top of the list, in the order they were pinned. Written by the switcher rather than set here. Expects a JSON array of model refs.',
    kind: ESettingKind.Text,
    fallback: '',
  },
]
