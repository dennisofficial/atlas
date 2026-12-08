import { describeHandoff } from '../../testing/handoff-suite'
import { EHostFault } from '../../testing/host-faults'
import {
  expectOneFailedTurn,
  expectReportedOnceAndPaid,
  relayRowsOf,
  startFailingTeammate,
} from './teammate-relay-support'

describeHandoff({
  name: 'a teammate failure the spawner got before the host died',
  prompt: 'fail this teammate turn',
  teammate: true,
  podRestart: 'survives',

  start: (ctx) =>
    startFailingTeammate({
      ctx,
      fault: EHostFault.RelayPaidHangs,
      marker: 'fault: relay paid append hangs',
    }),

  inFlight: expectOneFailedTurn,

  async release() {},

  settled: expectReportedOnceAndPaid,

  async runs(ctx) {
    return (await relayRowsOf(ctx)).length
  },
})
