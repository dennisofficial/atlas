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

export const wakeNoticeFieldsOf = (entry: SandboxWakeEntry): Omit<NoticeItem, 'kind' | 'id'> => ({
  title: entry.text,
  body: '',
  tone: TONE[entry.state],
  wake: entry,
  ...(entry.report === undefined || entry.report === ''
    ? {}
    : { copy: { label: COPY_REPORT, text: entry.report } }),
})
