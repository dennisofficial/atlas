import type { SessionSummary } from '@dltech/atlas-protocol'

export type SessionSummaryApi = {
  sessions: {
    list: {
      query(input: { sessionId: string }): Promise<{ sessions: readonly SessionSummary[] }>
    }
  }
}

export const resolveSessionSummary = async ({
  api,
  sessionId,
}: {
  api: SessionSummaryApi
  sessionId: string
}): Promise<SessionSummary | undefined> => {
  const listed = await api.sessions.list.query({ sessionId })
  return listed.sessions[0]
}
