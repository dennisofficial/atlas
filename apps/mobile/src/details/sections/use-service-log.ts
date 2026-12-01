import type { ServicesLogOutput } from '@dltech/atlas-protocol'
import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '../../auth/auth-provider'

const SIGNED_OUT = new Error('Signed out')

export type ServiceLogState = {
  log: ServicesLogOutput | undefined
  failure: unknown
  loading: boolean
  refresh: () => void
}

export const useServiceLog = (args: { sessionId: string; serviceId: string }): ServiceLogState => {
  const { api } = useAuth()
  const { sessionId, serviceId } = args
  const [log, setLog] = useState<ServicesLogOutput | undefined>(undefined)
  const [failure, setFailure] = useState<unknown>(undefined)
  const [loading, setLoading] = useState(true)
  const [reads, setReads] = useState(0)

  useEffect(() => {
    if (api === undefined) {
      setFailure(SIGNED_OUT)
      setLoading(false)
      return
    }
    let current = true
    setLoading(true)
    api.services.log
      .query({ sessionId, serviceId })
      .then((output) => {
        if (!current) return
        setLog(output)
        setFailure(undefined)
      })
      .catch((error: unknown) => {
        if (current) setFailure(error)
      })
      .finally(() => {
        if (current) setLoading(false)
      })
    return () => {
      current = false
    }
  }, [api, sessionId, serviceId, reads])

  const refresh = useCallback(() => setReads((held) => held + 1), [])
  return { log, failure, loading, refresh }
}
