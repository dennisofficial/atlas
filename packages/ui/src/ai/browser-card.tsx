import { CircleCheckIcon, CircleIcon, CircleXIcon, GlobeIcon, LoaderCircleIcon } from 'lucide-react'

import { Trace } from '#components/trace'
import { Step, StepLine } from './internal/step'

export enum EBrowserActionState {
  Done = 'done',
  Running = 'running',
  Pending = 'pending',
  Failed = 'failed',
}

export type BrowserActionView = {
  id: string
  label: string
  state: EBrowserActionState
}

export interface BrowserCardProps {
  title: string
  actions: readonly BrowserActionView[]
  open: boolean
}

function ActionIcon({ state }: { state: EBrowserActionState }) {
  if (state === EBrowserActionState.Running) return <LoaderCircleIcon className="animate-spin" />
  if (state === EBrowserActionState.Failed) return <CircleXIcon />
  if (state === EBrowserActionState.Pending) return <CircleIcon />
  return <CircleCheckIcon />
}

function ActionRow({ action }: { action: BrowserActionView }) {
  const failed = action.state === EBrowserActionState.Failed
  return (
    <StepLine
      icon={<ActionIcon state={action.state} />}
      title={action.label}
      status={failed ? 'error' : undefined}
    />
  )
}

export function BrowserCard({ title, actions, open }: BrowserCardProps) {
  const last = actions.at(-1)
  const running = actions.some((action) => action.state === EBrowserActionState.Running)
  const failed = actions.some((action) => action.state === EBrowserActionState.Failed)

  return (
    <div
      data-slot="browser-card"
      className="min-w-0 max-w-full rounded-[1.125rem] bg-foreground/[0.03] px-3 py-2"
    >
      <Trace>
        <Step
          icon={running ? <LoaderCircleIcon className="animate-spin" /> : <GlobeIcon />}
          title={title}
          {...(last === undefined ? {} : { description: last.label })}
          status={failed ? 'error' : running ? 'running' : undefined}
          autoOpen={open}
          contentClassName="flex flex-col gap-1 py-1"
        >
          {actions.map((action) => (
            <ActionRow key={action.id} action={action} />
          ))}
        </Step>
      </Trace>
    </div>
  )
}
