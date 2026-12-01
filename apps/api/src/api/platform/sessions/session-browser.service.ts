import { Inject, Injectable, NotFoundException } from '@nestjs/common'
import { ControlPlane } from '@dltech/atlas-control'
import { db } from '@dltech/atlas-db'
import {
  browserWorkspaceStateSchema,
  type BrowserWorkspaceState,
  type SessionBrowser,
  type SessionBrowserGetInput,
  type SessionBrowserPutInput,
} from '@dltech/atlas-protocol'

type BrowserRow = {
  sessionId: string
  state: string
  updatedAt: Date
}

const stateOf = (raw: string): BrowserWorkspaceState | null => {
  try {
    const parsed = browserWorkspaceStateSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

@Injectable()
export class SessionBrowserService {
  constructor(@Inject(ControlPlane) private readonly plane: ControlPlane) {}

  async get(args: {
    userId: string
    input: SessionBrowserGetInput
  }): Promise<SessionBrowser | null> {
    const { userId, input } = args
    await this.requireOwnedSession({ userId, sessionId: input.sessionId })
    const row = await db.orm.public.SessionBrowser.where({ sessionId: input.sessionId }).first()
    return row === null ? null : this.browserOf(row)
  }

  async put(args: { userId: string; input: SessionBrowserPutInput }): Promise<SessionBrowser> {
    const { userId, input } = args
    await this.requireOwnedSession({ userId, sessionId: input.sessionId })
    const state = JSON.stringify(input.state)
    const updatedAt = new Date()
    await db.orm.public.SessionBrowser.upsert({
      conflictOn: { sessionId: input.sessionId },
      create: { sessionId: input.sessionId, state, updatedAt },
      update: { state, updatedAt },
    })
    return { state: input.state, updatedAt: updatedAt.toISOString() }
  }

  private browserOf(row: BrowserRow): SessionBrowser | null {
    const state = stateOf(row.state)
    return state === null ? null : { state, updatedAt: row.updatedAt.toISOString() }
  }

  private async requireOwnedSession(args: { userId: string; sessionId: string }): Promise<void> {
    const session = await this.plane.readSession({ sessionId: args.sessionId })
    if (session === undefined || session.userId !== args.userId || session.deletedAt !== null) {
      throw new NotFoundException('session not found')
    }
  }
}
