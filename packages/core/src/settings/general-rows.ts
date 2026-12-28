import {
  CONTEXT_DANGER_PERCENT,
  CONTEXT_WARN_PERCENT,
  DEFAULT_CONTEXT_DANGER_AT_K,
  DEFAULT_CONTEXT_WARN_AT_K,
} from '../models/context-tone'
import { ESettingPage, ESettingStorage, type SettingDefinition } from './definition'
import type { SettingsResolution } from './resolve'
import { ESettingId } from './setting-id'
import { ESettingKind } from './value'

const toggleOn = (args: {
  resolution: SettingsResolution
  id: ESettingId
  fallback: boolean
}): boolean => {
  const held = args.resolution.settings.get(args.id)
  return typeof held?.value === 'boolean' ? held.value : args.fallback
}

const autoSummaryOn = ({ resolution }: { resolution: SettingsResolution }): boolean =>
  toggleOn({ resolution, id: ESettingId.AutoSummary, fallback: true })

const autoRotateOn = ({ resolution }: { resolution: SettingsResolution }): boolean =>
  toggleOn({ resolution, id: ESettingId.AutoRotateEnabled, fallback: false })

export const GENERAL_ROWS: readonly SettingDefinition[] = [
  {
    id: ESettingId.ImageRows,
    storage: ESettingStorage.Local,
    page: ESettingPage.General,
    group: 'Transcript',
    label: 'Tallest image',
    description:
      'How many rows a picture in the transcript may fill. In a terminal that draws real pixels this is the resolution knob, not just the size one — the image is transmitted at the pixel size of the cell box it is given, so a taller box is a sharper picture. Tall images push the text around them further apart, which is the trade.',
    kind: ESettingKind.Range,
    fallback: 30,
    minimum: 8,
    maximum: 80,
    step: 2,
    unit: ' rows',
  },
  {
    id: ESettingId.FenceWrap,
    storage: ESettingStorage.Local,
    page: ESettingPage.General,
    group: 'Transcript',
    label: 'Soft-wrap fences',
    description:
      'What a fenced block does with a line that runs past the panel. Never gives every fence a sideways pan on alt+wheel, keeping each line whole. Text wraps the fences that hold prose — markdown, plain text and shell commands, the shape a quoted answer or a long one-liner takes — and leaves code alone, because a wrapped line of code reads as two lines that were never written. All wraps every fence, code included.',
    kind: ESettingKind.Choice,
    fallback: 'text',
    options: [
      { value: 'text', label: 'text', detail: 'shipped' },
      { value: 'never', label: 'never', detail: 'pan instead' },
      { value: 'all', label: 'all', detail: 'code too' },
    ],
  },
  {
    id: ESettingId.SidebarWidth,
    storage: ESettingStorage.Local,
    page: ESettingPage.General,
    group: 'Layout',
    label: 'Sidebar width',
    description:
      'How many columns every side pane takes: the transcript sidebar, the model picker, and the explanation beside these settings.',
    kind: ESettingKind.Range,
    fallback: 42,
    minimum: 30,
    maximum: 64,
    step: 2,
    unit: ' cols',
  },
  {
    id: ESettingId.SkillSuggest,
    page: ESettingPage.General,
    group: 'Skills',
    label: 'Suggest a skill per turn',
    description:
      'Before each turn, the classifier from the Classifier settings page reads the last three messages and replies of the thread, asks one yes/no question per likely skill, and names at most one to the agent with its score, as a hint it is free to ignore. It stays quiet when nothing scores high enough or two skills are too close. Off whenever the classifier is off: no request is made and turns cost nothing extra.',
    kind: ESettingKind.Toggle,
    fallback: true,
  },
  {
    id: ESettingId.AutoSummary,
    page: ESettingPage.General,
    group: 'Context window',
    label: 'Summarize older context automatically',
    description:
      "When the context passes the size below, the thread summarizes its older history in the background while the agent keeps working: one summary replaces that range, and the newest part, the agent's last reply and the operator's latest message stay word for word. The session's own model writes it between two steps or at a turn end. It never pauses the agent, except when the context has nearly filled the window. Earlier summaries stay, and the next one covers the next chapter. A failure leaves the history alone and is not retried until the context has grown by 50k tokens. Sub-agents are not summarised.",
    kind: ESettingKind.Toggle,
    fallback: true,
  },
  {
    id: ESettingId.SummaryAt,
    page: ESettingPage.General,
    group: 'Context window',
    label: 'Summarize at',
    description:
      "Thousands of context tokens at which Atlas summarizes the older part of a thread automatically. The point is chosen so roughly the oldest 30 to 70 percent becomes one summary and the tail stays fresh; a classifier from the Classifier settings page picks where a new piece of work begins. Capped at 70% of the model's window, so a small window is summarized earlier. Zero turns it off without touching the toggle above.",
    kind: ESettingKind.Range,
    fallback: 400,
    minimum: 0,
    maximum: 1000,
    step: 50,
    unit: 'k',
    visibleWhen: autoSummaryOn,
  },
  {
    id: ESettingId.AutoRotateEnabled,
    page: ESettingPage.General,
    group: 'Context window',
    label: 'Rotate the context automatically',
    description:
      'Off by default. When on, a main thread rotates itself at the percentage and the token thresholds below, and asks the agent to rotate when a threshold is near. When off, a main thread gets no context nudges and no automatic rotation of any kind; /rotate, the rotate_context tool and a summary still work. Sub-agents rotate as before whatever this says.',
    kind: ESettingKind.Toggle,
    fallback: false,
  },
  {
    id: ESettingId.AutoRotate,
    page: ESettingPage.General,
    group: 'Context window',
    label: 'Rotate automatically at',
    description:
      'How full the context window may get before Atlas rotates the thread by itself: one model call writes a handoff brief, a marker goes into the transcript, and the next step of the turn starts from the brief. It checks before each model step and when a turn ends, so the turn goes on from the brief. Applies only while "Rotate the context automatically" is on. Zero turns off only this percentage; the token thresholds below still rotate. Rotation is the backstop after a summary.',
    kind: ESettingKind.Range,
    fallback: 85,
    minimum: 0,
    maximum: 100,
    step: 5,
    unit: '%',
    visibleWhen: autoRotateOn,
  },
  {
    id: ESettingId.SubAgentNudgeAt,
    page: ESettingPage.General,
    group: 'Context window',
    label: 'Nudge a sub-agent at',
    description:
      'Thousands of context tokens at which a system notice asks a sub-agent to finish the piece of its brief it is on and then rotate itself with the rotate_context tool before the next piece: a handoff brief replaces its history and it goes on from the brief. It is reminded once, halfway to the rotation limit below. Zero never tells it.',
    kind: ESettingKind.Range,
    fallback: 300,
    minimum: 0,
    maximum: 1000,
    step: 50,
    unit: 'k',
  },
  {
    id: ESettingId.SubAgentRotateAt,
    page: ESettingPage.General,
    group: 'Context window',
    label: 'Rotate a sub-agent at',
    description:
      'Thousands of context tokens at which Atlas rotates a sub-agent by itself before its next model step, even while other sub-agents run: one model call writes a handoff brief and the sub-agent goes on from it. Zero leaves only the percentage above.',
    kind: ESettingKind.Range,
    fallback: 500,
    minimum: 0,
    maximum: 1000,
    step: 50,
    unit: 'k',
  },
  {
    id: ESettingId.TeammateNudgeAt,
    page: ESettingPage.General,
    group: 'Context window',
    label: 'Nudge a teammate at',
    description:
      'Thousands of context tokens at which a system notice asks a teammate session to deliver its current request and then rotate itself with the rotate_context tool before it starts a different one: a handoff brief replaces its history and it goes on from the brief. It is reminded twice, at one half and at three quarters of the way to the rotation limit below. Zero never tells it.',
    kind: ESettingKind.Range,
    fallback: 300,
    minimum: 0,
    maximum: 1000,
    step: 50,
    unit: 'k',
    visibleWhen: autoRotateOn,
  },
  {
    id: ESettingId.TeammateRotateAt,
    page: ESettingPage.General,
    group: 'Context window',
    label: 'Rotate a teammate at',
    description:
      'Thousands of context tokens at which Atlas rotates a teammate session by itself before its next model step: one model call writes a handoff brief and the teammate goes on from it. Its own running sub-agents do not hold the rotation back. Zero leaves only the percentage above.',
    kind: ESettingKind.Range,
    fallback: 500,
    minimum: 0,
    maximum: 1000,
    step: 50,
    unit: 'k',
    visibleWhen: autoRotateOn,
  },
  {
    id: ESettingId.MainNudgeAt,
    page: ESettingPage.General,
    group: 'Context window',
    label: 'Nudge a main thread at',
    description:
      'At this many thousand tokens, ask the main thread to deliver its current request and then rotate before it starts a different one. It is reminded twice, at one half and at three quarters of the way to the rotation limit below. Applies to top-level, spawned and routine sessions. Zero turns off the request.',
    kind: ESettingKind.Range,
    fallback: 300,
    minimum: 0,
    maximum: 1000,
    step: 50,
    unit: 'k',
    visibleWhen: autoRotateOn,
  },
  {
    id: ESettingId.MainRotateAt,
    page: ESettingPage.General,
    group: 'Context window',
    label: 'Rotate a main thread at',
    description:
      'Rotate the main thread at this many thousand tokens, even while sub-agents run. Applies to top-level, spawned and routine sessions. Zero leaves only the percentage above.',
    kind: ESettingKind.Range,
    fallback: 500,
    minimum: 0,
    maximum: 1000,
    step: 50,
    unit: 'k',
    visibleWhen: autoRotateOn,
  },
  {
    id: ESettingId.ContextWarnAt,
    page: ESettingPage.General,
    group: 'Context window',
    label: 'Context ring yellow at',
    description: `Thousands of context tokens at which the context ring of a thread turns yellow, so a large context, which makes every call cost more, is seen before it grows further. The ring also turns yellow at ${CONTEXT_WARN_PERCENT}% of the model's window, whichever comes first. Zero leaves only the percentage.`,
    kind: ESettingKind.Range,
    fallback: DEFAULT_CONTEXT_WARN_AT_K,
    minimum: 0,
    maximum: 1000,
    step: 50,
    unit: 'k',
  },
  {
    id: ESettingId.ContextDangerAt,
    page: ESettingPage.General,
    group: 'Context window',
    label: 'Context ring red at',
    description: `Thousands of context tokens at which the context ring of a thread turns red: time to /summarise or /rotate. The ring also turns red at ${CONTEXT_DANGER_PERCENT}% of the model's window, whichever comes first. Keep it above the yellow size; a lower value turns the ring straight from neutral to red. Zero leaves only the percentage.`,
    kind: ESettingKind.Range,
    fallback: DEFAULT_CONTEXT_DANGER_AT_K,
    minimum: 0,
    maximum: 1000,
    step: 50,
    unit: 'k',
  },
]
