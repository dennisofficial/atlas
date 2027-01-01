import { Injectable, NotFoundException } from '@nestjs/common'
import {
  ControlPlane,
  RoutineInvalidError,
  RoutineNotFoundError,
  routineCreateOf,
  routineGetOf,
  routineListOf,
  routineRemoveOf,
  routineRunNowOf,
  routineRunsOf,
  routineUpdateOf,
} from '@dltech/atlas-control'
import {
  type Routine,
  type RoutineCreateInput,
  type RoutineKpiRemoveOutput,
  type RoutineListOutput,
  type RoutinePromptOutput,
  type RoutineRunOutput,
  type RoutineRunsOutput,
  type RoutineUpdateInput,
} from '@dltech/atlas-protocol'
import { TRPCError } from '@trpc/server'
import { ProjectAccess } from './project-access'
import { routinesWithKpis, routineWithKpis } from './routine-kpi-views'

const refused = (failure: unknown): never => {
  if (failure instanceof RoutineInvalidError) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: failure.message })
  }
  if (failure instanceof RoutineNotFoundError) throw new NotFoundException('routine not found')
  throw failure
}

@Injectable()
export class RoutinesService {
  constructor(
    private readonly plane: ControlPlane,
    private readonly projects: ProjectAccess,
  ) {}

  private async accessibleProject(args: { userId: string; projectId: string }): Promise<void> {
    const owner = await this.projects.ownerOf({ projectId: args.projectId })
    if (owner !== args.userId) throw new NotFoundException('project not found')
  }

  async list(args: { userId: string; projectId?: string | undefined }): Promise<RoutineListOutput> {
    const { routines } = await routineListOf({
      plane: this.plane,
      userId: args.userId,
      projectId: args.projectId,
    })
    return { routines: await routinesWithKpis({ plane: this.plane, routines }) }
  }

  async get(args: {
    userId: string
    routineId: string
    projectId?: string | undefined
  }): Promise<Routine> {
    try {
      const routine = await routineGetOf({
        plane: this.plane,
        userId: args.userId,
        routineId: args.routineId,
        projectId: args.projectId,
      })
      return await routineWithKpis({ plane: this.plane, routine })
    } catch (failure) {
      return refused(failure)
    }
  }

  async removeKpi(args: {
    userId: string
    routineId: string
    key: string
  }): Promise<RoutineKpiRemoveOutput> {
    try {
      const { removed } = await this.plane.routineKpis.remove({
        userId: args.userId,
        routineId: args.routineId,
        key: args.key,
      })
      return { removed }
    } catch (failure) {
      return refused(failure)
    }
  }

  async create(args: { userId: string; input: RoutineCreateInput }): Promise<Routine> {
    await this.accessibleProject({ userId: args.userId, projectId: args.input.projectId })
    try {
      return await routineCreateOf({
        plane: this.plane,
        userId: args.userId,
        input: args.input,
      })
    } catch (failure) {
      return refused(failure)
    }
  }

  async update(args: { userId: string; input: RoutineUpdateInput }): Promise<Routine> {
    try {
      return await routineUpdateOf({
        plane: this.plane,
        userId: args.userId,
        input: args.input,
      })
    } catch (failure) {
      return refused(failure)
    }
  }

  async remove(args: { userId: string; routineId: string }): Promise<{ removed: boolean }> {
    return await routineRemoveOf({
      plane: this.plane,
      userId: args.userId,
      routineId: args.routineId,
    })
  }

  async runs(args: {
    userId: string
    routineId: string
    limit?: number | undefined
  }): Promise<RoutineRunsOutput> {
    try {
      return await routineRunsOf({
        plane: this.plane,
        userId: args.userId,
        routineId: args.routineId,
        limit: args.limit,
      })
    } catch (failure) {
      return refused(failure)
    }
  }

  async runPrompt(args: { userId: string; routineId: string }): Promise<RoutinePromptOutput> {
    try {
      return await this.plane.factory.runPrompt(args)
    } catch (failure) {
      return refused(failure)
    }
  }

  async runNow(args: { userId: string; routineId: string }): Promise<RoutineRunOutput> {
    try {
      return await routineRunNowOf({
        plane: this.plane,
        userId: args.userId,
        routineId: args.routineId,
      })
    } catch (failure) {
      return refused(failure)
    }
  }
}
