import { startLoopWatchdogFromEnv } from '../../index'

startLoopWatchdogFromEnv(process.env)
setTimeout(() => {
  while (true);
}, 300)
