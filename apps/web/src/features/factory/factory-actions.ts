'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'

import { sessionHref } from '@/features/shell/session-rows'
import { messageOf } from '@/features/threads/data/message-of'

import { useRunFactoryJob } from './data/factory-api'

export function useRunJobNow() {
  const router = useRouter()
  const run = useRunFactoryJob()

  const handleRun = (routineId: string) => {
    run
      .mutateAsync(routineId)
      .then(({ sessionId }) => {
        toast.success('Run started.', {
          action: { label: 'Open session', onClick: () => router.push(sessionHref(sessionId)) },
        })
      })
      .catch((failure: unknown) => toast.error(messageOf(failure)))
  }

  return { runNow: handleRun, starting: run.isPending }
}

export function useOpenedItem() {
  const [opened, setOpened] = useState<number | null>(null)
  const [adding, setAdding] = useState(false)
  return {
    opened,
    adding,
    open: setOpened,
    close: () => setOpened(null),
    add: () => setAdding(true),
    stopAdding: () => setAdding(false),
  }
}
