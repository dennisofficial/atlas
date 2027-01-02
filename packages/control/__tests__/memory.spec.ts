import type { PrStateRow } from '../src/port'
import type { RoutineRow } from '../src/port'
import { InMemoryControlStore } from '../src/testing/memory'
import {
  describeControlPlaneBacklog,
  describeControlPlaneBacklogAnswers,
  describeControlPlaneBacklogPullRequests,
  describeControlPlaneBacklogClaimEnds,
  describeControlPlaneBacklogClaims,
  describeControlPlaneBacklogReceipts,
  describeControlPlaneBacklogStart,
  describeControlPlaneBlobs,
  describeControlPlaneCheckpoints,
  describeControlPlaneChanges,
  describeControlPlaneContextFiles,
  describeControlPlaneContextRestore,
  describeControlPlaneFactory,
  describeControlPlaneFactoryReads,
  describeControlPlaneFactoryRepeats,
  describeControlPlaneFactoryRuns,
  describeControlPlaneClaimCommands,
  describeControlPlaneClaimNext,
  describeControlPlaneClaims,
  describeControlPlaneConformance,
  describeControlPlanePeerMessages,
  describeControlPlanePeers,
  describeControlPlanePresence,
  describeControlPlaneBoundedReads,
  describeControlPlaneReads,
  describeControlPlaneMcpTaskLinks,
  describeControlPlaneMcpTasks,
  describeControlPlaneRoutineKpis,
  describeControlPlaneRoutines,
  describeControlPlaneSessionBuckets,
  describeControlPlaneSessionArchive,
  describeControlPlaneSessionArchiveStop,
  describeControlPlaneSessions,
  describeControlPlaneSpawnedArchive,
  describeControlPlaneSessionTitles,
  describeControlPlaneFirstMessageText,
  describeControlPlaneTailBase,
  describeControlPlaneViews,
  describeControlPlaneWakes,
  describeControlPlaneWorktreeChanges,
} from '../src/testing/conformance'

let store = new InMemoryControlStore()

const conformanceParams = {
  name: 'in-memory',
  makeStore: () => store,
  reset: async () => {
    store = new InMemoryControlStore()
  },
  wakes: async (sessionId: string) => store.wakeCount(sessionId),
  changes: async (sessionId: string) => store.changesOf(sessionId),
  seedPrState: async (row: PrStateRow) => store.setPrState(row),
  seedProject: async (project: { projectId: string; name: string }) =>
    store.setProject({ ...project, ownerUserId: 'user-1' }),
  forgetSession: async (sessionId: string) => store.forgetSession(sessionId),
  backlogChanges: async (projectId: string) => store.backlogChanges(projectId),
  routineChanges: async (projectId: string) => store.routineChanges(projectId),
  setBacklogLimit: async (params: { projectId: string; limit: number }) =>
    store.setBacklogLimit(params),
  nextHostId: async () => store.nextHostId(),
  holdPresence: async (hostId: number) => {
    store.markHostPresent(hostId)
    return async () => store.markHostAbsent(hostId)
  },
}

describeControlPlaneConformance(conformanceParams)
describeControlPlaneBacklog(conformanceParams)
describeControlPlaneBacklogClaims(conformanceParams)
describeControlPlaneBacklogAnswers(conformanceParams)
describeControlPlaneBacklogPullRequests(conformanceParams)
describeControlPlaneBacklogClaimEnds(conformanceParams)
describeControlPlaneBacklogReceipts(conformanceParams)
describeControlPlaneBacklogStart(conformanceParams)
describeControlPlaneRoutineKpis(conformanceParams)
describeControlPlaneSessions(conformanceParams)
describeControlPlaneSessionBuckets(conformanceParams)
describeControlPlaneSessionArchive(conformanceParams)
describeControlPlaneSessionArchiveStop(conformanceParams)
describeControlPlaneMcpTasks(conformanceParams)
describeControlPlaneMcpTaskLinks(conformanceParams)
describeControlPlaneSpawnedArchive(conformanceParams)
describeControlPlanePeers(conformanceParams)
describeControlPlanePeerMessages(conformanceParams)
describeControlPlaneSessionTitles(conformanceParams)
describeControlPlaneFirstMessageText(conformanceParams)
describeControlPlaneReads(conformanceParams)
describeControlPlaneBoundedReads(conformanceParams)
describeControlPlaneTailBase(conformanceParams)
describeControlPlaneClaims(conformanceParams)
describeControlPlaneClaimNext(conformanceParams)
describeControlPlaneClaimCommands(conformanceParams)
describeControlPlaneBlobs(conformanceParams)
describeControlPlaneCheckpoints(conformanceParams)
describeControlPlaneWakes(conformanceParams)
describeControlPlaneChanges(conformanceParams)
describeControlPlaneContextFiles(conformanceParams)
describeControlPlaneContextRestore(conformanceParams)
describeControlPlaneViews(conformanceParams)
describeControlPlaneWorktreeChanges(conformanceParams)

const factoryParams = {
  ...conformanceParams,
  setProjectRepos: async (params: { projectId: string; repos: string[] }) =>
    store.setProjectRepos(params),
  addAccessName: async (params: { projectId: string; name: string }) => store.addAccessName(params),
  setUserSetting: async (params: { userId: string; key: string; value: string }) =>
    store.setUserSetting(params),
}

describeControlPlaneFactory(factoryParams)
describeControlPlaneFactoryReads(factoryParams)
describeControlPlaneFactoryRepeats(factoryParams)
describeControlPlaneFactoryRuns(factoryParams)

describeControlPlaneRoutines({
  ...conformanceParams,
  seedRoutine: async (row: RoutineRow) => store.setRoutine(row),
})

describeControlPlanePresence({
  ...conformanceParams,
  holdShared: async () => async () => undefined,
})
