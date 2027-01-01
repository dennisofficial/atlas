'use client'

import { oneRunAtATime } from '@dltech/atlas-client/routines'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'

import { sessionHref } from '@/features/shell/session-rows'
import { messageOf } from '@/features/threads/data/message-of'

import { useRunFactoryJob } from './data/factory-api'

export function useRunJobNow() {
  const router = useRouter()
  const run = useRunFactoryJob()
  const [guard] = useState(oneRunAtATime)

  const handleRun = (routineId: string) => {
    void guard({
      key: routineId,
      request: () =>
        run
          .mutateAsync(routineId)
          .then(({ sessionId }) => {
            toast.success('Run started.', {
              action: {
                label: 'Open session',
                onClick: () => router.push(sessionHref(sessionId)),
              },
            })
          })
          .catch((failure: unknown) => void toast.error(messageOf(failure))),
    })
  }

  return { runNow: handleRun, starting: run.isPending }
}
