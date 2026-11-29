import { writeSync } from 'node:fs'
import { parentPort, workerData } from 'node:worker_threads'
import { countBeatsInWindow, ELoopVerdict, judgeLoop, type LoopPolicy } from './loop-judge'

const policy = workerData as LoopPolicy
const startedAt = Date.now()
let beats: number[] = []

parentPort?.on('message', () => {
  beats.push(Date.now())
})

setInterval(() => {
  const now = Date.now()
  beats = beats.filter((beat) => beat > now - policy.windowMs)
  const verdict = judgeLoop({ beats, now, startedAt, policy })
  if (verdict === ELoopVerdict.Healthy) return
  const lastBeat = beats.reduce((latest, beat) => Math.max(latest, beat), startedAt)
  const line = JSON.stringify({
    level: 'error',
    source: 'loop-watchdog',
    message: 'event loop is not running, killing the process so its sessions fail over',
    verdict,
    lastBeatAgoMs: now - lastBeat,
    beatsInWindow: countBeatsInWindow({ beats, now, windowMs: policy.windowMs }),
    rssBytes: process.memoryUsage().rss,
  })
  writeSync(2, `${line}\n`)
  process.kill(process.pid, 'SIGKILL')
}, policy.beatEveryMs)
