import type { SessionFileLinkTarget } from '@dltech/atlas-core'
import { router } from 'expo-router'
import { useMemo } from 'react'
import { Alert } from 'react-native'

import { useAuth } from '../../auth/auth-provider'
import { sessionFileRootHrefOf } from '../../details/details-destination'
import { fileLinkPressOf } from './file-link-press'

const unavailableMessage = 'This link does not point to a file in this session'

export const useSessionFileLinkPress = (args: {
  sessionId: string | undefined
  base?: SessionFileLinkTarget | undefined
}): ((href: string) => boolean) | undefined => {
  const { api } = useAuth()
  const { sessionId, base } = args
  return useMemo(() => {
    if (api === undefined || sessionId === undefined) return undefined
    const open = (target: SessionFileLinkTarget) => {
      router.push(sessionFileRootHrefOf({ sessionId, target }))
    }
    return fileLinkPressOf({
      sessionId,
      base,
      readCheckouts: async () => {
        const output = await api.sessions.changes.query({ sessionId })
        return output.checkouts.map((checkout) => ({
          id: checkout.checkoutId,
          path: checkout.worktreePath,
          updatedAt: checkout.updatedAt,
        }))
      },
      open,
      unavailable: (message) => {
        Alert.alert('File unavailable', message ?? unavailableMessage)
      },
    })
  }, [api, sessionId, base])
}
