import { Worker } from 'node:worker_threads'
import type { LoopPolicy } from './loop-judge'

export function startLoopWatchdog({ policy }: { policy: LoopPolicy }): () => void {
  const worker = new Worker(new URL('./loop-watchdog.worker.ts', import.meta.url), {
    workerData: policy,
  })
  worker.unref()
  const beat = setInterval(() => worker.postMessage(0), policy.beatEveryMs)
  beat.unref()
  return () => {
    clearInterval(beat)
    void worker.terminate()
  }
}
