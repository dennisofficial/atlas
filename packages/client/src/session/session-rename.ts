import type { SessionCommandInput, SessionCommandOutput } from '@dltech/atlas-protocol'

export type RenameApi = {
  command(input: SessionCommandInput): Promise<SessionCommandOutput>
}

export const EMPTY_SESSION_NAME = 'A session needs a name'

export const renameSession = async ({
  api,
  sessionId,
  name,
}: {
  api: RenameApi
  sessionId: string
  name: string
}): Promise<void> => {
  const trimmed = name.trim()
  if (trimmed.length === 0) throw new Error(EMPTY_SESSION_NAME)
  await api.command({ sessionId, name: 'rename', args: { name: trimmed } })
}
