import { EPublisher, type ToolOutcome } from '@dltech/atlas-core'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'
import { isRoutineFinished, type Routine } from '@dltech/atlas-protocol'

import { done, failed, routineRefusal } from './outcome'
import type { RoutineInput } from './schema'

const stateOf = (routine: Routine): string => {
  if (isRoutineFinished(routine)) return 'finished'
  return routine.enabled ? 'enabled' : 'paused'
}

const nextRunOf = (routine: Routine): string =>
  isRoutineFinished(routine) ? 'none' : routine.nextRunAt

const onceOf = (routine: Routine): string => (routine.once ? ', one time' : '')

const jobOf = (routine: Routine): string =>
  routine.jobKind ? `, factory job ${routine.jobKind}` : ''

const publishedByOf = (routine: Routine): string =>
  routine.publisher === EPublisher.AtlasBot ? ', published by the Atlas bot' : ''

const lineFor = (routine: Routine): string =>
  `${routine.routineId}  ${routine.name}  ${routine.cron} in ${routine.timezone}${onceOf(routine)}  ${stateOf(
    routine,
  )}${jobOf(routine)}${publishedByOf(routine)}  next ${nextRunOf(routine)}  last session ${routine.lastSessionId ?? 'none'}`

const summaryOf = (routine: Routine) => ({
  routineId: routine.routineId,
  name: routine.name,
  cron: routine.cron,
  timezone: routine.timezone,
  once: routine.once,
  publisher: routine.publisher,
  ...(routine.jobKind ? { jobKind: routine.jobKind } : {}),
  enabled: routine.enabled,
  nextRunAt: routine.nextRunAt,
  lastSessionId: routine.lastSessionId,
})

const settingsOf = (routine: Routine): string =>
  `model ${routine.model ?? 'from the project default'}, effort ${
    routine.effort ?? 'from the project default'
  }, fast ${routine.fast === null ? 'from the project default' : String(routine.fast)}, publisher ${
    routine.publisher === EPublisher.AtlasBot ? 'Atlas bot' : 'operator'
  }`

const detailOf = (routine: Routine): ToolOutcome =>
  done({
    text: [
      `Routine ${routine.name} (${routine.routineId}): "${routine.cron}" in ${routine.timezone}${onceOf(
        routine,
      )}, ${stateOf(routine)}, next run ${nextRunOf(routine)}, last session ${
        routine.lastSessionId ?? 'none'
      }.`,
      `Settings: ${settingsOf(routine)}.`,
      ...(routine.jobKind
        ? [
            `Factory job ${routine.jobKind}: a run is told more than the prompt below, which holds only the operator's instructions.`,
          ]
        : []),
      `Prompt:\n${routine.prompt}`,
    ].join('\n'),
    output: routine,
  })

export const listRoutines = async (ctx: PluginPodContext): Promise<ToolOutcome> => {
  try {
    const routines = await ctx.control.routines.list()
    return done({
      text:
        routines.length === 0
          ? 'This project has no routines.'
          : `Routines:\n${routines.map(lineFor).join('\n')}`,
      output: { routines: routines.map(summaryOf) },
    })
  } catch (error) {
    return routineRefusal(error)
  }
}

export const getRoutine = async (args: {
  ctx: PluginPodContext
  input: RoutineInput
}): Promise<ToolOutcome> => {
  try {
    return detailOf(await args.ctx.control.routines.get({ routineId: args.input.routineId ?? '' }))
  } catch (error) {
    return routineRefusal(error)
  }
}

export const createRoutine = async (args: {
  ctx: PluginPodContext
  input: RoutineInput
}): Promise<ToolOutcome> => {
  const { input } = args
  try {
    const routine = await args.ctx.control.routines.create({
      name: input.name ?? '',
      prompt: input.prompt ?? '',
      cron: input.cron ?? '',
      timezone: input.timezone ?? '',
      ...(input.model === undefined || input.model === null ? {} : { model: input.model }),
      ...(input.effort === undefined || input.effort === null ? {} : { effort: input.effort }),
      ...(input.fast === undefined || input.fast === null ? {} : { fast: input.fast }),
      ...(input.once === undefined ? {} : { once: input.once }),
      ...(input.publisher === undefined ? {} : { publisher: input.publisher }),
      ...(input.enabled === undefined ? {} : { enabled: input.enabled }),
    })
    return done({
      text: `Created routine ${routine.name} (${routine.routineId}): "${routine.cron}" in ${routine.timezone}${onceOf(routine)}, next run ${routine.nextRunAt}${routine.enabled ? '' : ', paused'}.`,
      output: routine,
    })
  } catch (error) {
    return routineRefusal(error)
  }
}

export const updateRoutine = async (args: {
  ctx: PluginPodContext
  input: RoutineInput
}): Promise<ToolOutcome> => {
  const { input } = args
  try {
    const routine = await args.ctx.control.routines.update({
      routineId: input.routineId ?? '',
      ...(input.name === undefined ? {} : { name: input.name }),
      ...(input.prompt === undefined ? {} : { prompt: input.prompt }),
      ...(input.cron === undefined ? {} : { cron: input.cron }),
      ...(input.timezone === undefined ? {} : { timezone: input.timezone }),
      ...(input.once === undefined ? {} : { once: input.once }),
      ...(input.publisher === undefined ? {} : { publisher: input.publisher }),
      ...(input.enabled === undefined ? {} : { enabled: input.enabled }),
      ...(input.model === undefined ? {} : { model: input.model }),
      ...(input.effort === undefined ? {} : { effort: input.effort }),
      ...(input.fast === undefined ? {} : { fast: input.fast }),
    })
    return done({
      text: `Updated routine ${routine.name} (${routine.routineId}): "${routine.cron}" in ${routine.timezone}${onceOf(routine)}, ${stateOf(routine)}, next run ${nextRunOf(routine)}.`,
      output: routine,
    })
  } catch (error) {
    return routineRefusal(error)
  }
}

export const deleteRoutine = async (args: {
  ctx: PluginPodContext
  input: RoutineInput
}): Promise<ToolOutcome> => {
  const routineId = args.input.routineId ?? ''
  try {
    const body = await args.ctx.control.routines.remove({ routineId })
    if (!body.removed) {
      return failed(`there is no routine "${routineId}" in this session's project`)
    }
    return done({ text: `Deleted routine ${routineId}.`, output: body })
  } catch (error) {
    return routineRefusal(error)
  }
}

export const runRoutine = async (args: {
  ctx: PluginPodContext
  input: RoutineInput
}): Promise<ToolOutcome> => {
  const routineId = args.input.routineId ?? ''
  try {
    const body = await args.ctx.control.routines.run({ routineId })
    return done({
      text: `Started routine ${routineId} now in session ${body.sessionId}.`,
      output: body,
    })
  } catch (error) {
    return routineRefusal(error)
  }
}
