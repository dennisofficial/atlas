import {
  EWakeRowAction,
  EWakeRowTone,
  type PodStartFacts,
  type WakeRowView,
  wakeRowViewOf,
} from '@dltech/atlas-client/transcript'
import { summaryPartsOf } from '@dltech/atlas-core'
import {
  ENoticeTone as EUiTone,
  HarnessNotice,
  type HarnessNoticeAction,
} from '@dltech/atlas-ui/ai/harness-notice'

import { ReplacePodDialog } from '@/features/pods/replace-pod-dialog'
import { useReplacePod } from '@/features/pods/use-replace-pod'

import {
  ENoticeAction,
  ENoticeTone,
  type NoticeContext,
  type NoticeItem,
} from '../data/transcript-items'
import { useToolPictureSession } from './tool-picture-session'
import { TranscriptMarkdown } from './transcript-markdown'

const SUPERSEDED = 'superseded'

const REMOVED = 'removed'

const TONE: Record<ENoticeTone, EUiTone> = {
  [ENoticeTone.Ok]: EUiTone.Ok,
  [ENoticeTone.Failed]: EUiTone.Failed,
  [ENoticeTone.Attention]: EUiTone.Attention,
  [ENoticeTone.Quiet]: EUiTone.Quiet,
}

const WAKE_TONE: Record<EWakeRowTone, EUiTone> = {
  [EWakeRowTone.Ok]: EUiTone.Ok,
  [EWakeRowTone.Failed]: EUiTone.Failed,
  [EWakeRowTone.Attention]: EUiTone.Attention,
  [EWakeRowTone.Quiet]: EUiTone.Quiet,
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
}): HarnessNoticeAction | undefined {
  const { copy } = args.item
  if (copy !== undefined) return { label: copy.label, onClick: () => writeToClipboard(copy.text) }
  const action = args.item.action
  if (action === undefined || args.onChangePodSize === null) return undefined
  return { label: ACTION_LABEL[action], onClick: args.onChangePodSize }
}

function actionsOf(args: {
  item: NoticeItem
  row: WakeRowView | undefined
  onChangePodSize: (() => void) | null
  onRetryWake: (() => void) | null
  onReplacePod: (() => void) | null
}): HarnessNoticeAction[] {
  const actions: HarnessNoticeAction[] = []
  if (args.row?.action === EWakeRowAction.Retry && args.onRetryWake !== null) {
    actions.push({ label: 'Retry', onClick: args.onRetryWake })
  }
  if (args.row?.replacePod === true && args.onReplacePod !== null) {
    actions.push({ label: 'Replace pod', onClick: args.onReplacePod })
  }
  const action = actionOf({ item: args.item, onChangePodSize: args.onChangePodSize })
  if (action !== undefined) actions.push(action)
  return actions
}

function SummaryMarkdown({ children }: { children: string }) {
  const { markdown, verbatim } = summaryPartsOf(children)
  return (
    <>
      <TranscriptMarkdown repairDiagrams={false}>{markdown}</TranscriptMarkdown>
      {verbatim === undefined ? null : <p className="mt-4 whitespace-pre-wrap">{verbatim}</p>}
    </>
  )
}

export function TranscriptNotice({
  item,
  now,
  pod,
  onChangePodSize,
  onRetryWake,
}: {
  item: NoticeItem
  now: number
  pod: PodStartFacts
  onChangePodSize?: (() => void) | null
  onRetryWake?: (() => void) | null
}) {
  const sessionId = useToolPictureSession()
  const replace = useReplacePod(sessionId ?? '')
  const row =
    item.wake === undefined
      ? undefined
      : wakeRowViewOf({
          entry: item.wake,
          latest: item.wakeLatest === true,
          pod,
          now,
        })
  const actions = actionsOf({
    item,
    row,
    onChangePodSize: onChangePodSize ?? null,
    onRetryWake: onRetryWake ?? null,
    onReplacePod: sessionId === null ? null : replace.handleRequest,
  })
  const body = row?.body ?? item.body
  return (
    <>
      <HarnessNotice
        title={row?.title ?? item.title}
        tone={row === undefined ? TONE[item.tone] : WAKE_TONE[row.tone]}
        body={replace.error === undefined ? body : [body, replace.error].filter(Boolean).join(' ')}
        markdown={item.markdown ? SummaryMarkdown : undefined}
        emptyNote={item.emptyNote}
        working={row?.working ?? item.working === true}
        sections={item.contexts?.map((context) => ({
          id: context.id,
          label: context.label,
          content: context.content,
          ...noteOf(context),
        }))}
        {...(actions.length === 0 ? {} : { actions })}
      />
      <ReplacePodDialog confirmation={replace} />
    </>
  )
}
