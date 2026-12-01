import { ESandboxWakeState } from '@dltech/atlas-core'
import type { SandboxWakeEntry } from '@dltech/atlas-client/transcript'

import { ENoticeTone } from './transcript-kind'
import type { NoticeItem } from './transcript-notices'

const COPY_REPORT = 'Copy report'

const TONE: Record<ESandboxWakeState, ENoticeTone> = {
  [ESandboxWakeState.Waking]: ENoticeTone.Quiet,
  [ESandboxWakeState.Ready]: ENoticeTone.Ok,
  [ESandboxWakeState.Failed]: ENoticeTone.Failed,
  [ESandboxWakeState.Interrupted]: ENoticeTone.Attention,
}

const bodyOf = (entry: SandboxWakeEntry): string =>
  [entry.reason, entry.report].filter((part) => part !== undefined && part !== '').join('\n\n')

export const wakeNoticeFieldsOf = (entry: SandboxWakeEntry): Omit<NoticeItem, 'kind' | 'id'> => ({
  title: entry.text,
  body: bodyOf(entry),
  tone: TONE[entry.state],
  ...(entry.state === ESandboxWakeState.Waking
    ? { working: true, wakeStartedAt: entry.startedAt }
    : {}),
  ...(entry.report === undefined || entry.report === ''
    ? {}
    : { copy: { label: COPY_REPORT, text: entry.report } }),
})
