import { EJobKind, type ToolOutcome } from '@dltech/atlas-core'
import type { PluginPodContext, PodFactory, PodFactoryAddJobInput } from '@dltech/atlas-plugin-sdk'
import type { FactoryView } from '@dltech/atlas-protocol'

import { done, routineRefusal } from '../outcome'
import type { FactoryInput } from './schema'
import { factoryTextOf } from './text'

type FactoryRun = { ctx: PluginPodContext; input: FactoryInput }

const withFactory = async (
  args: FactoryRun & { run: (factory: PodFactory) => Promise<ToolOutcome> },
): Promise<ToolOutcome> => {
  try {
    return await args.run(args.ctx.control.routines.factory)
  } catch (error) {
    return routineRefusal(error)
  }
}

const shown = (view: FactoryView): ToolOutcome =>
  done({
    text: factoryTextOf(view),
    output: {
      factory: view.factory,
      repositories: view.repositories,
      openWorkLimit: view.openWorkLimit,
      jobs: view.jobs.map(({ routine }) => ({
        routineId: routine.routineId,
        kind: routine.jobKind,
        name: routine.name,
        enabled: routine.enabled,
      })),
      missingSources: view.missingSources,
    },
  })

const settingsOf = ({ repositories, openWorkLimit }: FactoryInput) => ({
  ...(repositories === undefined ? {} : { repositories }),
  ...(openWorkLimit === undefined ? {} : { openWorkLimit }),
})

export const readFactory = (args: FactoryRun): Promise<ToolOutcome> =>
  withFactory({ ...args, run: async (factory) => shown(await factory.read()) })

export const turnOnFactory = (args: FactoryRun): Promise<ToolOutcome> =>
  withFactory({
    ...args,
    run: async (factory) =>
      shown(
        await factory.turnOn({
          timezone: args.input.timezone ?? '',
          ...(args.input.jobs === undefined ? {} : { jobs: args.input.jobs }),
          ...settingsOf(args.input),
        }),
      ),
  })

export const turnOffFactory = (args: FactoryRun): Promise<ToolOutcome> =>
  withFactory({ ...args, run: async (factory) => shown(await factory.turnOff()) })

export const changeFactory = (args: FactoryRun): Promise<ToolOutcome> =>
  withFactory({
    ...args,
    run: async (factory) => shown(await factory.change(settingsOf(args.input))),
  })

const newJobOf = ({
  action,
  jobs,
  repositories,
  openWorkLimit,
  timezone = '',
  kind = EJobKind.Custom,
  ...job
}: FactoryInput): PodFactoryAddJobInput => ({ ...job, timezone, kind })

export const addFactoryJob = (args: FactoryRun): Promise<ToolOutcome> =>
  withFactory({
    ...args,
    run: async (factory) => {
      const routine = await factory.addJob(newJobOf(args.input))
      return done({
        text: `Added the ${routine.name} job as routine ${routine.routineId}: "${routine.cron}" in ${routine.timezone}${
          routine.enabled ? `, next run ${routine.nextRunAt}` : ', paused'
        }.`,
        output: routine,
      })
    },
  })
