import type {
  FactoryAddJobInput,
  FactoryTurnOnInput,
  FactoryUpdateInput,
  FactoryView,
  Routine,
} from '@dltech/atlas-protocol'

export type PodFactoryTurnOnInput = Omit<FactoryTurnOnInput, 'projectId'>
export type PodFactoryChangeInput = Omit<FactoryUpdateInput, 'projectId'>
export type PodFactoryAddJobInput = Omit<FactoryAddJobInput, 'projectId'>

export type PodFactory = {
  read(): Promise<FactoryView>
  turnOn(input: PodFactoryTurnOnInput): Promise<FactoryView>
  turnOff(): Promise<FactoryView>
  change(input: PodFactoryChangeInput): Promise<FactoryView>
  addJob(input: PodFactoryAddJobInput): Promise<Routine>
}

const noFactory = (): never => {
  throw new Error('this session cannot reach the software factory of a project')
}

export const EMPTY_FACTORY: PodFactory = Object.freeze({
  read: async () => noFactory(),
  turnOn: async () => noFactory(),
  turnOff: async () => noFactory(),
  change: async () => noFactory(),
  addJob: async () => noFactory(),
})
