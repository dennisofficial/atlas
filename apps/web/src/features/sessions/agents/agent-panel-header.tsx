import { ArrowLeftIcon } from 'lucide-react'

import { RESUMING_LABEL, RESUME_LABEL } from '@dltech/atlas-client/session'
import type { AgentModel } from '@dltech/atlas-core'
import { Alert, AlertDescription, AlertTitle } from '@dltech/atlas-ui/components/alert'
import { Button } from '@dltech/atlas-ui/components/button'

export type AgentIdentity = {
  agentType: string | undefined
  intent: string | undefined
  status: string | undefined
  working: boolean
  alive: boolean
  failure: string | undefined
  model?: AgentModel | undefined
}

export type BackLabel = { text: string; aria: string }

export function AgentPanelHeader({
  agentId,
  identity,
  backLabel,
  resume,
  onClose,
}: {
  agentId: string
  identity: AgentIdentity
  backLabel: BackLabel
  resume: { pending: boolean; onResume: () => void } | null
  onClose: () => void
}) {
  return (
    <div className="flex min-w-0 items-center gap-2 border-b px-2 py-1.5">
      <Button variant="ghost" size="xs" onClick={onClose} aria-label={backLabel.aria}>
        <ArrowLeftIcon className="size-3.5" aria-hidden />
        {backLabel.text}
      </Button>
      <span data-agent-type className="shrink-0 font-mono text-xs text-muted-foreground">
        {identity.agentType ?? agentId}
      </span>
      <span className="min-w-0 flex-1 truncate text-xs" title={identity.intent ?? agentId}>
        {identity.intent ?? agentId}
      </span>
      {identity.status === undefined ? null : (
        <span data-agent-status className="shrink-0 text-xs text-muted-foreground">
          {identity.status}
        </span>
      )}
      {resume === null ? null : (
        <Button
          data-slot="resume-agent"
          variant="ghost"
          size="xs"
          disabled={resume.pending}
          onClick={resume.onResume}
        >
          {resume.pending ? RESUMING_LABEL : RESUME_LABEL}
        </Button>
      )}
    </div>
  )
}

export function AgentFailureNotice({ failure }: { failure: string | undefined }) {
  if (failure === undefined) return null
  return (
    <Alert
      data-agent-failure
      variant="destructive"
      className="mx-auto mt-3 w-[calc(100%-1.5rem)] max-w-3xl"
    >
      <AlertTitle>This sub-agent failed</AlertTitle>
      <AlertDescription className="break-words whitespace-pre-wrap">{failure}</AlertDescription>
    </Alert>
  )
}
