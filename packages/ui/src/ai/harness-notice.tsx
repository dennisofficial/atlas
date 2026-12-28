import type { ComponentType, ReactNode } from 'react'
import {
  BellIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  CircleXIcon,
  LoaderCircleIcon,
} from 'lucide-react'

import { Button } from '#components/button'
import { Trace } from '#components/trace'
import { NoticeMarkdown } from './internal/notice-markdown'
import { Step } from './internal/step'

export enum ENoticeTone {
  Ok = 'ok',
  Failed = 'failed',
  Attention = 'attention',
  Quiet = 'quiet',
}

export interface HarnessNoticeSection {
  id: string
  label: string
  content: string
  note?: string
}

export interface HarnessNoticeAction {
  label: string
  onClick: () => void
}

export interface HarnessNoticeProps {
  title: string
  tone: ENoticeTone
  body?: string
  markdown?: ComponentType<{ children: string }> | undefined
  emptyNote?: string
  sections?: HarnessNoticeSection[]
  action?: HarnessNoticeAction | undefined
  actions?: HarnessNoticeAction[] | undefined
  working?: boolean
}

const ICON_OF_TONE: Record<ENoticeTone, ReactNode> = {
  [ENoticeTone.Ok]: <CircleCheckIcon />,
  [ENoticeTone.Failed]: <CircleXIcon />,
  [ENoticeTone.Attention]: <CircleAlertIcon className="text-warning" />,
  [ENoticeTone.Quiet]: <BellIcon />,
}

const WORKING_ICON = <LoaderCircleIcon className="animate-spin" />

function Mono({ children }: { children: string }) {
  return (
    <pre className="max-h-64 overflow-auto rounded-md bg-muted p-2 font-mono text-xs whitespace-pre-wrap text-foreground">
      {children}
    </pre>
  )
}

function SectionStep({ section }: { section: HarnessNoticeSection }) {
  return (
    <Step
      icon={<BellIcon />}
      title={section.label}
      description={section.note}
      contentClassName="pt-1 pl-6"
    >
      {section.content.trim().length === 0 ? undefined : <Mono>{section.content}</Mono>}
    </Step>
  )
}

function statusOf(args: { tone: ENoticeTone; working: boolean | undefined }) {
  if (args.working === true) return 'running'
  return args.tone === ENoticeTone.Failed ? 'error' : undefined
}

function hasText(text: string | undefined): text is string {
  return text !== undefined && text.trim().length > 0
}

function SingleSectionNotice({
  title,
  tone,
  emptyNote,
  section,
}: Omit<HarnessNoticeProps, 'sections' | 'body' | 'action'> & { section: HarnessNoticeSection }) {
  const hasContent = hasText(section.content)
  return (
    <Trace data-tone={tone}>
      <Step
        icon={ICON_OF_TONE[tone]}
        title={title}
        description={section.note ?? (hasContent ? undefined : emptyNote)}
        status={tone === ENoticeTone.Failed ? 'error' : undefined}
        contentClassName="pt-1 pl-6"
      >
        {hasContent ? <Mono>{section.content}</Mono> : undefined}
      </Step>
    </Trace>
  )
}

function NoticeAction({ action }: { action: HarnessNoticeAction }) {
  return (
    <Button variant="outline" size="xs" onClick={action.onClick}>
      {action.label}
    </Button>
  )
}

export function HarnessNotice({
  title,
  tone,
  body,
  markdown: Markdown,
  emptyNote,
  sections,
  action,
  actions,
  working,
}: HarnessNoticeProps) {
  const hasBody = hasText(body)
  const hasSections = sections !== undefined && sections.length > 0
  const [onlySection] = sections ?? []
  const content =
    hasBody || hasSections ? (
      <>
        {!hasBody ? null : Markdown === undefined ? (
          <Mono>{body}</Mono>
        ) : (
          <NoticeMarkdown label={title}>
            <Markdown>{body}</Markdown>
          </NoticeMarkdown>
        )}
        {hasSections
          ? sections.map((section) => <SectionStep key={section.id} section={section} />)
          : null}
      </>
    ) : undefined
  const notice =
    !hasBody && sections?.length === 1 && onlySection !== undefined ? (
      <SingleSectionNotice title={title} tone={tone} emptyNote={emptyNote} section={onlySection} />
    ) : (
      <Trace data-tone={tone}>
        <Step
          icon={working === true ? WORKING_ICON : ICON_OF_TONE[tone]}
          title={title}
          description={hasBody || hasSections ? undefined : emptyNote}
          status={statusOf({ tone, working })}
          contentClassName="pt-1 pl-6"
        >
          {content}
        </Step>
      </Trace>
    )
  if (action === undefined && (actions === undefined || actions.length === 0)) return notice
  const list = actions ?? (action === undefined ? [] : [action])
  return (
    <div className="flex flex-col items-start gap-1.5">
      {notice}
      <div className="ml-6 flex flex-wrap items-center gap-1.5">
        {list.map((entry, index) => (
          <NoticeAction key={`${entry.label}:${index}`} action={entry} />
        ))}
      </div>
    </div>
  )
}
