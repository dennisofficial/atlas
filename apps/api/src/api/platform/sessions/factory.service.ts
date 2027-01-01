import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common'
import {
  ControlPlane,
  FactoryNotFoundError,
  FactoryRefusedError,
  RoutineInvalidError,
} from '@dltech/atlas-control'
import type {
  FactoryAddJobInput,
  FactoryListInput,
  FactoryListOutput,
  FactoryProjectInput,
  FactoryReadInput,
  FactoryTurnOnInput,
  FactoryUpdateInput,
  FactoryView,
  Routine,
} from '@dltech/atlas-protocol'

const refused = (failure: unknown): never => {
  if (failure instanceof FactoryRefusedError || failure instanceof RoutineInvalidError) {
    throw new BadRequestException(failure.message)
  }
  if (failure instanceof FactoryNotFoundError) throw new NotFoundException(failure.message)
  throw failure
}

type By<T> = { userId: string; input: T }

@Injectable()
export class FactoryService {
  constructor(@Inject(ControlPlane) private readonly plane: ControlPlane) {}

  list({ userId, input }: By<FactoryListInput>): Promise<FactoryListOutput> {
    return this.plane.factory.overview({ userId, ...input }).catch(refused)
  }

  read({ userId, input }: By<FactoryReadInput>): Promise<FactoryView> {
    return this.plane.factory.read({ userId, ...input }).catch(refused)
  }

  turnOn({ userId, input }: By<FactoryTurnOnInput>): Promise<FactoryView> {
    return this.plane.factory.turnOn({ userId, ...input }).catch(refused)
  }

  turnOff({ userId, input }: By<FactoryProjectInput>): Promise<FactoryView> {
    return this.plane.factory.turnOff({ userId, ...input }).catch(refused)
  }

  update({ userId, input }: By<FactoryUpdateInput>): Promise<FactoryView> {
    return this.plane.factory.change({ userId, ...input }).catch(refused)
  }

  addJob({ userId, input }: By<FactoryAddJobInput>): Promise<Routine> {
    const { projectId, timezone, ...job } = input
    return this.plane.factory.addJob({ userId, projectId, timezone, job }).catch(refused)
  }
}
