import { schedules } from '@trigger.dev/sdk'
import { runPodKeepWarm } from '@dltech/atlas-pods'
import '../init'
import { buildPodKeepWarmGraph } from './pod-keep-warm-graph'

export const podKeepWarmTask = schedules.task({
  id: 'pod-keep-warm',
  cron: { pattern: '35 * * * *', window: '0m' },
  retry: { maxAttempts: 1 },
  maxDuration: 1800,
  run: async () => runPodKeepWarm({ deps: buildPodKeepWarmGraph().deps, now: new Date() }),
})
