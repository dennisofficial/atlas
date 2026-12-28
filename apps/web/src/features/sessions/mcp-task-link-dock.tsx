'use client'

import { ExternalLinkIcon } from 'lucide-react'
import { type MouseEvent, useId, useRef, useState } from 'react'

import {
  answerMcpTaskLink,
  EMcpTaskLinkStep,
  type McpTaskLinkApi,
  type McpTaskLinkCard,
  mcpTaskLinkCardKeyOf,
  mcpTaskLinkCardsOf,
  mcpTaskLinkViewOf,
} from '@dltech/atlas-client/session'
import { EMcpTaskLinkAction } from '@dltech/atlas-core'
import type { SessionMcpTask } from '@dltech/atlas-protocol'
import { Button, buttonVariants } from '@dltech/atlas-ui/components/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@dltech/atlas-ui/components/card'

import { sessionsApi } from './data/sessions-api'
import { useSessionPaneValue } from './panel/pane-value'

const ACTION_LAYOUT = 'max-md:min-h-11 motion-reduce:transition-none'

function TaskLinkCard({
  api,
  sessionId,
  card,
}: {
  api: McpTaskLinkApi
  sessionId: string
  card: McpTaskLinkCard
}) {
  const destinationId = useId()
  const [step, setStep] = useState(EMcpTaskLinkStep.Idle)
  const latest = useRef(0)
  const view = mcpTaskLinkViewOf({ card, step })

  const answer = async (action: EMcpTaskLinkAction) => {
    if (view.busy) return
    const request = ++latest.current
    setStep(
      action === EMcpTaskLinkAction.Decline ? EMcpTaskLinkStep.Declining : EMcpTaskLinkStep.Idle,
    )
    const next = await answerMcpTaskLink({ api, sessionId, card, action })
    if (latest.current === request) setStep(next)
  }
  const handleOpen = () => void answer(EMcpTaskLinkAction.Accept)
  const handleAuxClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button === 1) handleOpen()
  }
  const handleDecline = () => void answer(EMcpTaskLinkAction.Decline)
  const openLabel = (
    <>
      {view.openLabel}
      <ExternalLinkIcon aria-hidden data-icon="inline-end" />
    </>
  )

  return (
    <Card size="sm" role="group" aria-label={view.title} className="wrap-anywhere">
      <CardHeader>
        <CardTitle>
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span>{view.title}</span>
            <code className="font-mono text-xs text-foreground/70">{card.tool}</code>
          </div>
        </CardTitle>
        <CardDescription dir="auto" className="max-h-22 overflow-y-auto whitespace-pre-wrap">
          <p className="text-pretty text-foreground/80">{card.message}</p>
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div dir="ltr" className="flex flex-col gap-0.5">
          <strong id={destinationId} className="font-semibold">
            {card.host}
          </strong>
          <span className="font-mono text-xs text-foreground/75">{card.url}</span>
        </div>
        {view.error === undefined ? null : (
          <p role="alert" className="mt-2 text-xs text-destructive">
            {view.error}
          </p>
        )}
      </CardContent>
      <CardFooter className="flex-wrap">
        <p className="min-w-0 flex-1 basis-56 text-pretty text-xs text-foreground/70">
          {view.note}
        </p>
        <div className="ms-auto flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className={ACTION_LAYOUT}
            disabled={view.busy}
            aria-busy={view.busy}
            aria-describedby={destinationId}
            onClick={handleDecline}
          >
            {view.declineLabel}
          </Button>
          {view.busy ? (
            <Button type="button" size="sm" className={ACTION_LAYOUT} disabled>
              {openLabel}
            </Button>
          ) : (
            <a
              className={buttonVariants({ size: 'sm', className: ACTION_LAYOUT })}
              aria-describedby={destinationId}
              href={card.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleOpen}
              onAuxClick={handleAuxClick}
            >
              {openLabel}
            </a>
          )}
        </div>
      </CardFooter>
    </Card>
  )
}

export function McpTaskLinkDock({
  tasks,
  api = sessionsApi,
}: {
  tasks: readonly SessionMcpTask[] | undefined
  api?: McpTaskLinkApi | undefined
}) {
  const { sessionId, readOnly } = useSessionPaneValue()
  if (readOnly) return null
  return mcpTaskLinkCardsOf(tasks).map((card) => (
    <TaskLinkCard key={mcpTaskLinkCardKeyOf(card)} card={card} api={api} sessionId={sessionId} />
  ))
}
