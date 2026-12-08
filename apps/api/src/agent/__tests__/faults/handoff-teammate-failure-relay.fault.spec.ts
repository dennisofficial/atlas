import { describeHandoff } from '../../testing/handoff-suite'
import { EHostFault } from '../../testing/host-faults'
import {
  expectOneFailedTurn,
  expectReportedOnceAndPaid,
  holdTakeOver,
  relayRowsOf,
  releaseTakeOver,
  startFailingTeammate,
} from './teammate-relay-support'

describeHandoff({
  name: 'a failed teammate turn relayed to its spawner',
  prompt: 'fail this teammate turn',
  teammate: true,
  podRestart: 'survives',

  start: (ctx) =>
    startFailingTeammate({
      ctx,
      fault: EHostFault.ReportToSpawnerHangs,
      marker: 'fault: report to spawner hangs',
    }),

  inFlight: expectOneFailedTurn,

  beforeClaim: holdTakeOver,

  release: releaseTakeOver,

  settled: expectReportedOnceAndPaid,

  async runs(ctx) {
    return (await relayRowsOf(ctx)).length
  },
})
