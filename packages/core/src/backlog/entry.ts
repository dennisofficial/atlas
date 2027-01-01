import { z } from 'zod'

export enum EBacklogActor {
  Operator = 'operator',
  Session = 'session',
  Github = 'github',
  Atlas = 'atlas',
}

export type BacklogActor =
  | { kind: EBacklogActor.Operator }
  | { kind: EBacklogActor.Session; sessionId: string }
  | { kind: EBacklogActor.Github }
  | { kind: EBacklogActor.Atlas }

export enum EBacklogEntryKind {
  Added = 'added',
  Edited = 'edited',
  Moved = 'moved',
  Claimed = 'claimed',
  Released = 'released',
  ClaimEnded = 'claim-ended',
  PullRequestLinked = 'pull-request-linked',
  PullRequestReopened = 'pull-request-reopened',
  PullRequestClosed = 'pull-request-closed',
  Shipped = 'shipped',
  Discussed = 'discussed',
  Dropped = 'dropped',
  Reopened = 'reopened',
  Asked = 'asked',
  Answered = 'answered',
}

export const backlogEntrySchema = z.strictObject({
  kind: z.enum(EBacklogEntryKind),
  actor: z.enum(EBacklogActor),
  sessionId: z.string().min(1).nullable(),
  note: z.string().nullable(),
  at: z.string().min(1),
})

export type BacklogEntry = z.infer<typeof backlogEntrySchema>

export const backlogEntryOf = (args: {
  kind: EBacklogEntryKind
  by: BacklogActor
  sessionId?: string | null | undefined
  note?: string | null | undefined
  at: string
}): BacklogEntry => ({
  kind: args.kind,
  actor: args.by.kind,
  sessionId: args.sessionId ?? (args.by.kind === EBacklogActor.Session ? args.by.sessionId : null),
  note: args.note ?? null,
  at: args.at,
})
