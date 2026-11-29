import { startLoopWatchdogFromEnv } from '../../index'

startLoopWatchdogFromEnv(process.env)
setTimeout(() => process.exit(0), 4_000)
