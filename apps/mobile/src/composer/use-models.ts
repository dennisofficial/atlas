import { useEffect, useMemo, useState } from 'react'

import { useAuth } from '../auth/auth-provider'
import { type IModelOption, modelOptionsOf } from './model-options'
import { warmModelsOf } from './warm-models'

export const useModels = (): {
  models: readonly IModelOption[]
  ready: boolean
  failed: boolean
} => {
  const { api, user } = useAuth()
  const warm = useMemo(() => warmModelsOf(user?.id), [user?.id])
  const [models, setModels] = useState<readonly IModelOption[]>(() => {
    const stored = warm?.read()
    return stored === undefined ? [] : modelOptionsOf(stored)
  })
  const [ready, setReady] = useState(models.length > 0)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (api === undefined) return
    let cancelled = false
    void api.models.list
      .query()
      .then((response) => {
        if (cancelled) return
        warm?.write(response)
        setModels(modelOptionsOf(response))
        setReady(true)
      })
      .catch(() => {
        if (cancelled) return
        setFailed(true)
        setReady(true)
      })
    return () => {
      cancelled = true
    }
  }, [api, warm])

  return { models, ready, failed }
}
