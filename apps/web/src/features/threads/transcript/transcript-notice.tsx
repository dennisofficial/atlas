import { ENoticeTone as EUiTone, HarnessNotice } from '@dltech/atlas-ui/ai/harness-notice'

import { wakingLabelOf } from '@dltech/atlas-client/transcript'

import {
  ENoticeAction,
  ENoticeTone,
  type NoticeContext,
  type NoticeItem,
} from '../data/transcript-items'

const SUPERSEDED = 'superseded'

const REMOVED = 'removed'

const TONE: Record<ENoticeTone, EUiTone> = {
  [ENoticeTone.Ok]: EUiTone.Ok,
  [ENoticeTone.Failed]: EUiTone.Failed,
  [ENoticeTone.Attention]: EUiTone.Attention,
  [ENoticeTone.Quiet]: EUiTone.Quiet,
}

const ACTION_LABEL: Record<ENoticeAction, string> = {
  [ENoticeAction.ChangePodSize]: 'Change pod size',
}

const noteOf = (context: NoticeContext): { note?: string } => {
  if (context.removed) return { note: REMOVED }
  if (context.note !== undefined) return { note: context.note }
  return context.superseded ? { note: SUPERSEDED } : {}
}

const writeToClipboard = (text: string): void => {
  void navigator.clipboard?.writeText(text)?.catch(() => undefined)
}

function actionOf(args: {
  item: NoticeItem
  onChangePodSize: (() => void) | null
}): { label: string; onClick: () => void } | undefined {
  const { copy } = args.item
  if (copy !== undefined) return { label: copy.label, onClick: () => writeToClipboard(copy.text) }
  const action = args.item.action
  if (action === undefined || args.onChangePodSize === null) return undefined
  return { label: ACTION_LABEL[action], onClick: args.onChangePodSize }
}

export function TranscriptNotice({
  item,
  now,
  onChangePodSize,
}: {
  item: NoticeItem
  now: number
  onChangePodSize?: (() => void) | null
}) {
  const action = actionOf({ item, onChangePodSize: onChangePodSize ?? null })
  const title =
    item.wakeStartedAt === undefined
      ? item.title
      : wakingLabelOf({ label: item.title, startedAt: item.wakeStartedAt, now })
  return (
    <HarnessNotice
      title={title}
      tone={TONE[item.tone]}
      body={item.body}
      emptyNote={item.emptyNote}
      working={item.working === true}
      sections={item.contexts?.map((context) => ({
        id: context.id,
        label: context.label,
        content: context.content,
        ...noteOf(context),
      }))}
      {...(action === undefined ? {} : { action })}
    />
  )
}
