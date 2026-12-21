'use client'

import { useQueryClient } from '@tanstack/react-query'
import { ArrowUpRight, ClockArrowDown, X } from 'lucide-react'
import { toast } from 'sonner'

import { messageOf } from '@/features/threads/data/message-of'
import { dismissAppInstallNotice } from './repo-tracking-source'

export function PollingNotice({
  repoFullName,
  installUrl,
}: {
  repoFullName: string
  installUrl: string
}) {
  const queryClient = useQueryClient()
  const label = `Dismiss the polling notice for ${repoFullName}`

  const handleDismiss = async () => {
    try {
      await dismissAppInstallNotice({ queryClient, repoFullName })
    } catch (failure) {
      toast.error(messageOf(failure))
    }
  }

  return (
    <aside
      aria-label={`Polling for ${repoFullName}`}
      className="flex items-start gap-2 py-1.5 pr-2 pl-2 text-xs text-muted-foreground"
    >
      <ClockArrowDown aria-hidden className="mt-0.5 size-3.5 shrink-0 text-warning" />
      <div className="min-w-0 flex-1">
        <p>Polling: up to 5 min for PR updates</p>
        <a
          href={installUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-6 items-center gap-1 font-medium text-foreground outline-hidden hover:underline hover:underline-offset-4 focus-visible:ring-1 focus-visible:ring-ring"
        >
          Install Atlas GitHub App
          <ArrowUpRight aria-hidden className="size-3.5" />
        </a>
      </div>
      <button
        type="button"
        aria-label={label}
        title={label}
        onClick={() => void handleDismiss()}
        className="-mt-1 grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground outline-hidden hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
      >
        <X aria-hidden className="size-3.5" />
      </button>
    </aside>
  )
}
