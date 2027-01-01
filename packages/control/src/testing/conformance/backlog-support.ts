import {
  type BacklogActor,
  type BacklogPlace,
  EBacklogActor,
  EPublisher,
  toRunId,
  toThreadId,
  chainEvents,
  type RecordEventBody,
} from '@dltech/atlas-core'
import { INBOX_KIND_MESSAGE, inboxMessageSchema } from '@dltech/atlas-protocol'

import type { BacklogEditChange } from '../../backlog-ops'
import type { ControlPlane } from '../../control-plane'
import type { RoutineRow } from '../../port'
import { PROJECT, T0, USER } from './support'

export const SCOPE = { userId: USER, projectId: PROJECT }
export const OPERATOR: BacklogActor = { kind: EBacklogActor.Operator }

export const sessionActor = (sessionId: string): BacklogActor => ({
  kind: EBacklogActor.Session,
  sessionId,
})

export const backlogRoutine = (routineId: string): RoutineRow => ({
  routineId,
  userId: USER,
  projectId: PROJECT,
  name: `Routine ${routineId}`,
  prompt: 'look for work',
  cron: '0 5 * * *',
  timezone: 'UTC',
  once: false,
  publisher: EPublisher.Operator,
  jobKind: null,
  enabled: true,
  modelRef: null,
  modelEffort: null,
  modelFast: null,
  nextRunAt: T0,
  lastRunAt: null,
  lastSessionId: null,
  createdAt: T0,
  updatedAt: T0,
})

export const backlogHelpers = (plane: ControlPlane) => ({
  add: (
    title: string,
    extra: { routineId?: string; place?: BacklogPlace; evidence?: string } = {},
  ) =>
    plane.backlog.add({
      ...SCOPE,
      by: OPERATOR,
      place: extra.place,
      draft: {
        title,
        routineId: extra.routineId ?? null,
        problem: `${title} is wrong`,
        evidence: extra.evidence ?? '',
      },
    }),
  claim: (number: number, sessionId: string, area: readonly string[] = []) =>
    plane.backlog.claim({ ...SCOPE, by: sessionActor(sessionId), number, sessionId, area }),
  change: (number: number, change: BacklogEditChange, by: BacklogActor = OPERATOR) =>
    plane.backlog.change({ ...SCOPE, by, number, changes: [change] }),
  link: (number: number, by: BacklogActor = OPERATOR) =>
    plane.backlog.change({
      ...SCOPE,
      by,
      number,
      changes: [],
      pullRequest: { repo: 'github.com/Acme/App', number: 7 },
    }),
  titles: async () => {
    const { items } = await plane.backlog.list(SCOPE)
    return items.map((item) => item.title)
  },
  read: async (number: number) => {
    const found = await plane.backlog.read({ ...SCOPE, number })
    if (found === undefined) throw new Error(`no item #${number}`)
    return found
  },
  messages: async (sessionId: string): Promise<string[]> => {
    const inbox = await plane.readInbox({ sessionId, afterId: 0, limit: 20, forThread: null })
    return inbox
      .filter((entry) => entry.kind === INBOX_KIND_MESSAGE)
      .map((entry) => inboxMessageSchema.parse(JSON.parse(entry.payload)).text)
  },
  openSession: async (
    sessionId: string,
    extra: { routineId?: string } = {},
  ): Promise<{ threadId: string; epoch: number }> => {
    const threadId = `${sessionId}-thread`
    await plane.createSession({
      sessionId,
      ...SCOPE,
      ...extra,
      title: `Title ${sessionId}`,
      mainThreadId: threadId,
    })
    const lease = await plane.grant({ sessionId, hostId: 9001 })
    return { threadId, epoch: lease.epoch }
  },
  append: async (args: {
    threadId: string
    epoch: number
    bodies: readonly RecordEventBody[]
  }): Promise<void> => {
    const events = chainEvents({
      threadId: toThreadId(args.threadId),
      runId: toRunId('run-1'),
      epoch: args.epoch,
      at: T0,
      bodies: args.bodies,
      from: await plane.head({ threadId: args.threadId }),
    })
    const outcome = await plane.append({ threadId: args.threadId, epoch: args.epoch, events })
    if (!outcome.ok) throw new Error(`append refused: ${JSON.stringify(outcome.refusal)}`)
  },
})
