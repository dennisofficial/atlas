import { renameSession } from '@dltech/atlas-client/session'
import { useState } from 'react'

import { useAuth } from '../auth/auth-provider'
import { askRenameName } from './rename-alert'
import { askRename } from './rename-prompt'
import type { ISessionEntry } from './session-groups'

export type THandleRename = (entry: ISessionEntry) => void

export const useRenameSession = ({
  reload,
}: {
  reload: () => Promise<void>
}): { handleRename: THandleRename; failure: string | null } => {
  const { api } = useAuth()
  const [failure, setFailure] = useState<string | null>(null)

  const handleSave = async ({
    entry,
    name,
  }: {
    entry: ISessionEntry
    name: string
  }): Promise<void> => {
    setFailure(null)
    if (api === undefined) {
      setFailure(`Could not rename ${entry.title}.`)
      return
    }
    try {
      await renameSession({
        api: { command: (input) => api.sessions.command.mutate(input) },
        sessionId: entry.id,
        name,
      })
    } catch (cause) {
      setFailure(
        cause instanceof Error && cause.message.length > 0
          ? cause.message
          : `Could not rename ${entry.title}.`,
      )
      return
    }
    await reload()
  }

  const handleRename: THandleRename = (entry) => {
    askRename({
      rawName: entry.name,
      ask: askRenameName,
      onSave: (name) => void handleSave({ entry, name }),
    })
  }

  return { handleRename, failure }
}
