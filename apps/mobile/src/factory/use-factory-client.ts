import { useMemo } from 'react'

import { useAuth } from '../auth/auth-provider'
import { type FactoryApi, factoryApi } from './factory-api'

export const useFactoryClient = (): FactoryApi | null => {
  const { api } = useAuth()
  return useMemo(() => (api === undefined ? null : factoryApi({ api })), [api])
}
