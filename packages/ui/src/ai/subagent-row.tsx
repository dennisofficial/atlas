'use client'

import {
  ChevronRightIcon,
  CircleCheckIcon,
  CircleStopIcon,
  CircleXIcon,
  LoaderCircleIcon,
} from 'lucide-react'
import { cn } from 'cn'

import { BrandMark, type EBrand } from '#components/brand-mark'

import { FilesChangedSummary, type FilesChanged } from './files-changed'

export enum ESubagentRowStatus {
  Running = 'running',
  Done = 'done',
  Stopped = 'stopped',
  Failed = 'failed',
}

export interface SubagentRowModel {
  brand?: EBrand
  label: string
}

export interface SubagentRowDetail {
  text: string
  error: boolean
  live: boolean
}

export interface SubagentRowProps {
  title: string
  status: ESubagentRowStatus
  model?: SubagentRowModel
  agentType: string
  elapsed: string
  files?: FilesChanged
  detail?: SubagentRowDetail
  onOpen?: () => void
  id?: string
}

function StatusIcon({ status }: { status: ESubagentRowStatus }) {
  if (status === ESubagentRowStatus.Running) {
    return <LoaderCircleIcon className="animate-spin text-muted-foreground" />
  }
  if (status === ESubagentRowStatus.Failed) return <CircleXIcon className="text-destructive" />
  if (status === ESubagentRowStatus.Stopped) {
    return <CircleStopIcon className="text-muted-foreground" />
  }
  return <CircleCheckIcon className="text-success" />
}

export function SubagentRow({
  title,
  status,
  model,
  agentType,
  elapsed,
  files,
  detail,
  onOpen,
  id,
}: SubagentRowProps) {
  const content = (
    <>
      <span className="flex min-w-0 items-center gap-2">
        <span className="flex size-4 shrink-0 items-center justify-center [&_svg]:size-4">
          <StatusIcon status={status} />
        </span>
        <span className="min-w-0 truncate text-sm text-foreground">{title}</span>
        {model === undefined ? null : (
          <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground/70">
            {model.brand === undefined ? null : <BrandMark brand={model.brand} size="sm" />}
            <span className="hidden @min-[32rem]:inline">{model.label}</span>
          </span>
        )}
        <span className="hidden shrink-0 text-xs text-muted-foreground/50 @min-[32rem]:inline">
          {agentType}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-2 pl-2 text-xs tabular-nums text-muted-foreground">
          <span>{elapsed}</span>
          {files === undefined ? null : (
            <span className="hidden @min-[24rem]:inline-flex">
              <FilesChangedSummary {...files} />
            </span>
          )}
          <ChevronRightIcon className="size-3.5 shrink-0 text-muted-foreground/50" />
        </span>
      </span>
      {detail === undefined ? null : (
        <span
          className={cn(
            'block truncate pl-6 text-xs',
            detail.error ? 'text-destructive' : 'text-muted-foreground',
            detail.live && 'animate-pulse',
          )}
        >
          {detail.text}
        </span>
      )}
    </>
  )

  if (onOpen === undefined) {
    return (
      <div id={id} className="@container flex w-full flex-col gap-0.5 rounded-md px-1 py-1">
        {content}
      </div>
    )
  }

  return (
    <button
      id={id}
      type="button"
      onClick={onOpen}
      className="@container flex w-full flex-col gap-0.5 rounded-md px-1 py-1 text-left outline-none hover:bg-foreground/[0.04] focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {content}
    </button>
  )
}
