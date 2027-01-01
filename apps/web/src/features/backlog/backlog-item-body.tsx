import { ArrowUpRight } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'

import {
  backlogAnswerLineOf,
  backlogEntryLineOf,
  backlogPullRequestUrlOf,
  backlogSessionsOf,
  EBacklogSessionRole,
} from '@dltech/atlas-client/backlog'
import { type BacklogBasis, EBacklogState, pullRequestNameOf } from '@dltech/atlas-core'
import type { BacklogEntryView, BacklogItemView } from '@dltech/atlas-protocol'
import { MessageResponse } from '@dltech/atlas-ui/ai/message-response'

import { relativeTime } from '@/features/settings/data/personal/relative-time'
import { sessionHref } from '@/features/shell/session-rows'

const ROLE_WORD: Record<EBacklogSessionRole, string> = {
  [EBacklogSessionRole.Worked]: 'worked on it',
  [EBacklogSessionRole.Asked]: 'asked',
  [EBacklogSessionRole.Found]: 'found it',
}

const LINK_CLASS =
  'rounded-sm underline-offset-2 outline-hidden hover:underline focus-visible:ring-2 focus-visible:ring-ring'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="text-xs text-muted-foreground">{title}</h3>
      {children}
    </section>
  )
}

function Sessions({ item }: { item: BacklogItemView }) {
  const sessions = backlogSessionsOf(item)
  if (sessions.length === 0) return null
  return (
    <Section title="Sessions">
      <ul className="flex flex-col gap-1">
        {sessions.map((session) => (
          <li key={session.sessionId} className="flex min-w-0 items-baseline gap-2 text-sm">
            <Link
              href={sessionHref(session.sessionId)}
              className={`min-w-0 truncate ${LINK_CLASS}`}
            >
              {session.title}
            </Link>
            <span className="shrink-0 text-xs text-muted-foreground">
              {session.roles.map((role) => ROLE_WORD[role]).join(', ')}
            </span>
          </li>
        ))}
      </ul>
    </Section>
  )
}

function History({ entries }: { entries: readonly BacklogEntryView[] }) {
  return (
    <Section title="History">
      <ol className="flex flex-col gap-2">
        {entries.toReversed().map((entry, index) => {
          const line = backlogEntryLineOf(entry)
          return (
            <li key={`${entry.at}-${entries.length - index}`} className="text-sm leading-snug">
              {entry.sessionId === null ? (
                <span>{line.actor}</span>
              ) : (
                <Link href={sessionHref(entry.sessionId)} className={LINK_CLASS}>
                  {line.actor}
                </Link>
              )}{' '}
              <span className="text-muted-foreground">{line.action}</span>{' '}
              {line.note === null ? null : (
                <span className="whitespace-pre-wrap wrap-break-word">{line.note}</span>
              )}{' '}
              <time dateTime={entry.at} className="text-xs text-muted-foreground">
                {relativeTime({ from: entry.at })}
              </time>
            </li>
          )
        })}
      </ol>
    </Section>
  )
}

function Basis({ basis }: { basis: BacklogBasis }) {
  return (
    <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
      <p>
        Depends on these files
        {basis.commit === null ? null : (
          <>
            {' '}
            at <span className="font-mono">{basis.commit.slice(0, 9)}</span>
          </>
        )}
      </p>
      <ul className="font-mono wrap-anywhere">
        {basis.files.map((file) => (
          <li key={file}>{file}</li>
        ))}
      </ul>
    </div>
  )
}

export function BacklogItemBody({
  item,
  entries,
}: {
  item: BacklogItemView
  entries: readonly BacklogEntryView[]
}) {
  const { pullRequest, decision } = item
  const answer = backlogAnswerLineOf(decision)
  return (
    <div className="flex flex-col gap-5">
      {item.state === EBacklogState.Dropped && item.reason !== null ? (
        <Section title="Why it was dropped">
          <p className="text-sm whitespace-pre-wrap wrap-break-word">{item.reason}</p>
          {item.basis ? <Basis basis={item.basis} /> : null}
        </Section>
      ) : null}
      <Section title="What is wrong">
        <p className="text-sm leading-relaxed whitespace-pre-wrap wrap-break-word">
          {item.problem}
        </p>
      </Section>
      {item.evidence === '' ? null : (
        <Section title="Evidence">
          <pre className="rounded-lg bg-muted/50 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap wrap-break-word">
            {item.evidence}
          </pre>
        </Section>
      )}
      {item.report ? (
        <details className="group/report flex flex-col gap-2">
          <summary className="w-fit cursor-pointer rounded-sm text-xs text-muted-foreground outline-hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
            Report
          </summary>
          <div className="mt-2 text-sm">
            <MessageResponse>{item.report}</MessageResponse>
          </div>
        </details>
      ) : null}
      {decision === null || answer === null ? null : (
        <Section title="Last decision">
          <p className="text-sm">{decision.question}</p>
          <p className="text-sm font-medium whitespace-pre-wrap wrap-break-word">{answer}</p>
        </Section>
      )}
      {pullRequest === null ? null : (
        <Section title="Pull request">
          <p className="flex items-baseline gap-2 text-sm">
            <a
              href={backlogPullRequestUrlOf(pullRequest)}
              target="_blank"
              rel="noreferrer"
              className={`inline-flex items-center gap-1 ${LINK_CLASS}`}
            >
              {pullRequestNameOf(pullRequest)}
              <ArrowUpRight className="size-3.5 text-muted-foreground" aria-hidden />
            </a>
            <span className="text-xs text-muted-foreground">{pullRequest.state}</span>
          </p>
        </Section>
      )}
      {item.area.length === 0 ? null : (
        <Section title="Files it changes">
          <ul className="flex flex-col gap-0.5 font-mono text-xs wrap-anywhere">
            {item.area.map((path) => (
              <li key={path}>{path}</li>
            ))}
          </ul>
        </Section>
      )}
      <Sessions item={item} />
      <History entries={entries} />
    </div>
  )
}
