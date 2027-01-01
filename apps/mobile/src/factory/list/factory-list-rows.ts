import {
  EFactoryProjectState,
  factoryProjectLineOf,
  factoryProjectStateOf,
  hasFactoryRunOf,
  orderedFactoryProjectsOf,
  withLiveProjectRuns,
} from '@dltech/atlas-client/factory'
import type { FactoryProjectSummary, Routine, SessionSummary } from '@dltech/atlas-protocol'

import type { TFactoryProjectRow } from './factory-project-rows'
import { factoryRowLabelOf, factoryRowTrailingOf } from './factory-row-words'

export const factoryProjectRowsOf = ({
  projects,
  routines,
  sessions,
  now,
  timeZone,
}: {
  projects: readonly FactoryProjectSummary[]
  routines: readonly Routine[]
  sessions: readonly SessionSummary[]
  now: number
  timeZone: string
}): TFactoryProjectRow[] =>
  orderedFactoryProjectsOf(withLiveProjectRuns({ projects, sessions })).map((summary) => {
    const line = factoryProjectLineOf({
      summary,
      hasRun: hasFactoryRunOf({ routines, projectId: summary.projectId }),
    })
    const trailing = factoryRowTrailingOf({ summary, now, timeZone })
    return {
      projectId: summary.projectId,
      name: summary.projectName,
      line,
      trailing,
      label: factoryRowLabelOf({ summary, line, trailing }),
      failed:
        factoryProjectStateOf(summary) === EFactoryProjectState.On && summary.failedJobs.length > 0,
    }
  })
