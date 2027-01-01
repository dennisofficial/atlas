import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common'
import {
  BacklogInvalidError,
  BacklogItemNotFoundError,
  BacklogNotFoundError,
  backlogChangesOf,
  ControlPlane,
} from '@dltech/atlas-control'
import { type BacklogActor, EBacklogActor, EBacklogChange } from '@dltech/atlas-core'
import type { ProductAnalytics } from '@dltech/atlas-observability'
import type {
  BacklogAddInput,
  BacklogAnswerInput,
  BacklogItemView,
  BacklogListInput,
  BacklogListOutput,
  BacklogOutcome,
  BacklogReadInput,
  BacklogReadOutput,
  BacklogReleaseInput,
  BacklogStartInput,
  BacklogStartOutput,
  BacklogUpdateInput,
} from '@dltech/atlas-protocol'
import { randomUUID } from 'node:crypto'

import { PRODUCT_ANALYTICS } from '../../../agent'
import { badRequestOnUnknownModelRef } from './unknown-model-ref'

const OPERATOR: BacklogActor = { kind: EBacklogActor.Operator }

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
    const { projectId, title, routineId = null, problem, evidence = '', place } = input
    return this.plane.backlog
      .add({
        userId,
        projectId,
        by: OPERATOR,
        draft: { title, routineId, problem, evidence },
        place,
      })
      .catch(refused)
  }

  update({ userId, input }: By<BacklogUpdateInput>): Promise<BacklogOutcome> {
    const { projectId, number, place, ...update } = input
    return this.plane.backlog
      .change({
        userId,
        projectId,
        number,
        by: OPERATOR,
        changes: backlogChangesOf(update),
        place,
      })
      .catch(refused)
  }

  answer({ userId, input }: By<BacklogAnswerInput>): Promise<BacklogOutcome> {
    const { projectId, number, option, text } = input
    const change = { type: EBacklogChange.Answer as const, option, text }
    return this.plane.backlog
      .change({ userId, projectId, number, by: OPERATOR, changes: [change] })
      .catch(refused)
  }

  release({ userId, input }: By<BacklogReleaseInput>): Promise<BacklogOutcome> {
    const { projectId, number, note } = input
    const change = { type: EBacklogChange.Release as const, note }
    return this.plane.backlog
      .change({ userId, projectId, number, by: OPERATOR, changes: [change] })
      .catch(refused)
  }

  async start({ userId, input }: By<BacklogStartInput>): Promise<BacklogStartOutput> {
    const { projectId, number, answer, text, model, effort, fast } = input
    const session = { sessionId: randomUUID(), mainThreadId: randomUUID() }
    const { outcome, modelRef } = await badRequestOnUnknownModelRef(() =>
      this.plane.backlog.start({
        userId,
        projectId,
        number,
        by: OPERATOR,
        answer,
        text,
        model: { ref: model, effort, fast },
        ...session,
      }),
    ).catch(refused)
    if (!outcome.ok) return outcome
    this.analytics.capture({
      userId,
      event: 'session_created',
      properties: {
        session_id: session.sessionId,
        project_id: projectId,
        model: modelRef,
        has_first_message: true,
      },
    })
    return { ...outcome, ...session }
  }
}
