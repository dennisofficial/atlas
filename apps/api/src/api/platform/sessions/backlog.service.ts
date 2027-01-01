import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common'
import {
  BacklogInvalidError,
  BacklogItemNotFoundError,
  BacklogNotFoundError,
  backlogChangesOf,
  type BacklogScope,
  ControlPlane,
} from '@dltech/atlas-control'
import { type BacklogActor, EBacklogActor, EBacklogChange } from '@dltech/atlas-core'
import type { ProductAnalytics } from '@dltech/atlas-observability'
import type {
  BacklogAddInput,
  BacklogAnswerInput,
  BacklogAnswerOutput,
  BacklogDecisionsOutput,
  BacklogItemView,
  BacklogListInput,
  BacklogListOutput,
  BacklogOutcome,
  BacklogReadInput,
  BacklogReadOutput,
  BacklogReleaseInput,
  BacklogStartInput,
  BacklogStartOutput,
  BacklogTalkInput,
  BacklogUpdateInput,
} from '@dltech/atlas-protocol'
import { randomUUID } from 'node:crypto'

import { PRODUCT_ANALYTICS } from '../../../agent'
import { PreviewTeardownService } from '../previews/preview-teardown.service'
import { badRequestOnUnknownModelRef } from './unknown-model-ref'

const OPERATOR: BacklogActor = { kind: EBacklogActor.Operator }

type FreshSession = { sessionId: string; mainThreadId: string }

const freshSession = (): FreshSession => ({
  sessionId: randomUUID(),
  mainThreadId: randomUUID(),
})

const refused = (failure: unknown): never => {
  if (failure instanceof BacklogInvalidError) throw new BadRequestException(failure.message)
  if (failure instanceof BacklogNotFoundError) throw new NotFoundException('project not found')
  if (failure instanceof BacklogItemNotFoundError) throw new NotFoundException(failure.message)
  throw failure
}

type By<T> = { userId: string; input: T }

@Injectable()
export class BacklogService {
  constructor(
    @Inject(ControlPlane) private readonly plane: ControlPlane,
    @Inject(PRODUCT_ANALYTICS) private readonly analytics: ProductAnalytics,
    @Optional()
    @Inject(PreviewTeardownService)
    private readonly previews: PreviewTeardownService | null = null,
  ) {}

  list({ userId, input }: By<BacklogListInput>): Promise<BacklogListOutput> {
    return this.plane.backlog.list({ userId, ...input }).catch(refused)
  }

  async read({ userId, input }: By<BacklogReadInput>): Promise<BacklogReadOutput> {
    const found = await this.plane.backlog.read({ userId, ...input }).catch(refused)
    if (found === undefined) throw new NotFoundException('backlog item not found')
    return found
  }

  add({ userId, input }: By<BacklogAddInput>): Promise<BacklogItemView> {
    const { projectId, title, routineId = null, problem, evidence = '', report, place } = input
    return this.plane.backlog
      .add({
        userId,
        projectId,
        by: OPERATOR,
        draft: { title, routineId, problem, evidence, report },
        place,
      })
      .catch(refused)
  }

  update({ userId, input }: By<BacklogUpdateInput>): Promise<BacklogOutcome> {
    const { projectId, number, place, pullRequest, ...update } = input
    return this.plane.backlog
      .change({
        userId,
        projectId,
        number,
        by: OPERATOR,
        changes: backlogChangesOf(update),
        place,
        pullRequest,
      })
      .catch(refused)
  }

  async answer({ userId, input }: By<BacklogAnswerInput>): Promise<BacklogAnswerOutput> {
    const { projectId, number, askedAt, option, text } = input
    const { outcome, delivery } = await this.plane.backlog
      .answer({
        scope: { userId, projectId },
        by: OPERATOR,
        request: { number, askedAt, answer: { option, text }, fresh: freshSession() },
      })
      .catch(refused)
    if (!outcome.ok) return outcome
    if (delivery === null) return { ...outcome, sessionId: outcome.item.sessionId }
    const { sessionId, restoredSessionIds, newSessionModelRef } = delivery
    for (const restored of restoredSessionIds) await this.keepPreviews(restored)
    if (restoredSessionIds.length > 0) {
      this.analytics.capture({
        userId,
        event: 'session_unarchived',
        properties: { session_id: sessionId },
      })
    }
    if (newSessionModelRef !== null) {
      this.reportCreated({ userId, projectId, sessionId, modelRef: newSessionModelRef })
    }
    return { ...outcome, sessionId }
  }

  release({ userId, input }: By<BacklogReleaseInput>): Promise<BacklogOutcome> {
    const { projectId, number, note } = input
    const change = { type: EBacklogChange.Release as const, note }
    return this.plane.backlog
      .change({ userId, projectId, number, by: OPERATOR, changes: [change] })
      .catch(refused)
  }

  start({ userId, input }: By<BacklogStartInput>): Promise<BacklogStartOutput> {
    const { projectId, number, text, model, effort, fast } = input
    return this.opened({
      scope: { userId, projectId },
      open: (scope, session) =>
        this.plane.backlog.start({
          scope,
          by: OPERATOR,
          request: { ...session, number, text, model: { ref: model, effort, fast } },
        }),
    })
  }

  talk({ userId, input }: By<BacklogTalkInput>): Promise<BacklogStartOutput> {
    const { projectId, number, text, model, effort, fast } = input
    return this.opened({
      scope: { userId, projectId },
      open: (scope, session) =>
        this.plane.backlog.talk({
          scope,
          by: OPERATOR,
          request: { ...session, number, text, model: { ref: model, effort, fast } },
        }),
    })
  }

  decisions({ userId }: { userId: string }): Promise<BacklogDecisionsOutput> {
    return this.plane.backlog.decisions({ userId })
  }

  private async opened(args: {
    scope: BacklogScope
    open: (
      scope: BacklogScope,
      session: FreshSession,
    ) => Promise<{ outcome: BacklogOutcome; modelRef: string | null }>
  }): Promise<BacklogStartOutput> {
    const { scope, open } = args
    const session = freshSession()
    const { outcome, modelRef } = await badRequestOnUnknownModelRef(() =>
      open(scope, session),
    ).catch(refused)
    if (!outcome.ok) return outcome
    this.reportCreated({ ...scope, sessionId: session.sessionId, modelRef })
    return { ...outcome, ...session }
  }

  private reportCreated(args: BacklogScope & { sessionId: string; modelRef: string | null }): void {
    this.analytics.capture({
      userId: args.userId,
      event: 'session_created',
      properties: {
        session_id: args.sessionId,
        project_id: args.projectId,
        model: args.modelRef,
        has_first_message: true,
      },
    })
  }

  private async keepPreviews(sessionId: string): Promise<void> {
    const session = await this.plane.readSession({ sessionId })
    await this.previews?.clearDeleting({ podSessionId: session?.podSessionId ?? sessionId })
  }
}
