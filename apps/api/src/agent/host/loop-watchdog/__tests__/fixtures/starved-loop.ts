import { startLoopWatchdogFromEnv } from '../../index'

const blockFor = (ms: number): void => {
  const until = Date.now() + ms
  while (Date.now() < until);
}

startLoopWatchdogFromEnv(process.env)
setInterval(() => blockFor(900), 50)
