import { describeHandoff } from '../../testing/handoff-suite'
import { EHostFault } from '../../testing/host-faults'
import {
  expectOneFailedTurn,
  expectReportedOnceAndPaid,
  relayRowsOf,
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

  async release() {},

  settled: expectReportedOnceAndPaid,

  async runs(ctx) {
    return (await relayRowsOf(ctx)).length
  },
})
