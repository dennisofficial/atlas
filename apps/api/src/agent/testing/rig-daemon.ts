import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readlinkSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { daemonTestEnv } from '@dltech/atlas-daemon/testing'
import { FaultProxy } from '@dltech/atlas-host/testing'
import { daemonToken } from '@dltech/atlas-protocol/engine'

import { sandboxNameOf } from '@dltech/atlas-pods/sandbox/sandbox-names'

const daemonEntry = join(import.meta.dir, '../../../../daemon/src/index.ts')

export type RigDaemon = {
  readonly url: string
  proxy: FaultProxy
  home: string
  readonly bootId: string
  drain(args?: { deadlineMs?: number }): Promise<void>
  restart(args: { keepHome: boolean }): Promise<void>
  /** a planned daemon replacement, as `/restart` does it in a pod: the keeper and its processes stay */
  replace(): Promise<void>
  relocate(args: { keepHome: true }): Promise<void>
  stop(): Promise<void>
}

type DaemonChild = Bun.Subprocess<'ignore', 'pipe', 'pipe'>

const LISTENING = /listening on (\d+) bootId=(\S+)/

const waitForListening = async (child: DaemonChild): Promise<{ port: number; bootId: string }> => {
  const reader = child.stdout.getReader()
  const decoder = new TextDecoder()
  let seen = ''
  const deadline = setTimeout(() => void reader.cancel(), 10_000)
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      seen += decoder.decode(value, { stream: true })
      const match = LISTENING.exec(seen)
      if (match?.[1] !== undefined && match[2] !== undefined) {
        return { port: Number(match[1]), bootId: match[2] }
      }
    }
  } finally {
    clearTimeout(deadline)
    reader.releaseLock()
  }
  const stderr = await new Response(child.stderr).text()
  throw new Error(`daemon did not start: ${seen}${stderr}`)
}

const pidsWithCwd = (root: string): number[] => {
  if (!existsSync('/proc')) return []
  const pids: number[] = []
  for (const entry of readdirSync('/proc')) {
    if (!/^\d+$/.test(entry)) continue
    const pid = Number(entry)
    if (pid === process.pid) continue
    try {
      const cwd = readlinkSync(`/proc/${entry}/cwd`)
      if (cwd === root || cwd.startsWith(`${root}/`)) pids.push(pid)
    } catch {
      // the process exited, or belongs to another user
    }
  }
  return pids
}

export const killProcessesUnder = (root: string): void => {
  spawnSync('pkill', ['-9', '-f', root])
  for (const pid of pidsWithCwd(root)) {
    try {
      process.kill(pid, 'SIGKILL')
    } catch {
      // the process exited between the scan and the kill
    }
  }
}

const killChild = async (child: DaemonChild, signal: 'SIGTERM' | 'SIGKILL'): Promise<void> => {
  if (signal === 'SIGKILL') {
    child.kill('SIGKILL')
  } else {
    child.kill('SIGTERM')
    const exited = await Promise.race([
      child.exited.then(() => true),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 2_000)),
    ])
    if (!exited) child.kill('SIGKILL')
  }
  await child.exited.catch(() => undefined)
  try {
    process.kill(-child.pid, 'SIGKILL')
  } catch {
    // the process group is already gone
  }
}

export const startDaemon = async (args: {
  sandboxSessionId: string
  secret: string
}): Promise<RigDaemon> => {
  const home = mkdtempSync(join(tmpdir(), 'atlas-fault-rig-daemon-'))
  const sandboxName = sandboxNameOf(args.sandboxSessionId)
  const token = daemonToken({ secret: args.secret, sandboxName })
  const env = {
    ...daemonTestEnv(home),
    PATH: `${join(home, 'bin')}:${process.env.PATH}`,
    DAEMON_TOKEN: token,
    ATLAS_SANDBOX_NAME: sandboxName,
    HOME: home,
  }

  let child: DaemonChild | undefined
  let proxy: FaultProxy | undefined
  let currentBootId = ''
  let currentPort = 0
  let stopped = false

  const spawn = async (): Promise<void> => {
    const next: DaemonChild = Bun.spawn({
      cmd: ['setsid', 'bun', daemonEntry],
      env,
      stdin: 'ignore',
      stdout: 'pipe',
      stderr: 'pipe',
    })
    child = next
    let listening: { port: number; bootId: string }
    try {
      listening = await waitForListening(next)
    } catch (error) {
      if (child === next) child = undefined
      await killChild(next, 'SIGKILL')
      throw error
    }
    if (stopped) {
      if (child === next) child = undefined
      await killChild(next, 'SIGKILL')
      return
    }
    currentBootId = listening.bootId
    currentPort = listening.port
    if (proxy === undefined) {
      proxy = await FaultProxy.start({ target: { host: '127.0.0.1', port: listening.port } })
      return
    }
    proxy.retarget({ host: '127.0.0.1', port: listening.port })
  }

  const stop = async (): Promise<void> => {
    if (stopped) return
    stopped = true
    const current = child
    child = undefined
    if (current !== undefined) await killChild(current, 'SIGTERM')
    killProcessesUnder(home)
    await proxy?.stop()
    rmSync(home, { recursive: true, force: true })
  }

  await spawn()
  const urlOf = (): string => {
    if (proxy === undefined) throw new Error('daemon proxy is stopped')
    return `ws://127.0.0.1:${proxy.port}`
  }
  urlOf()

  return {
    get url() {
      return urlOf()
    },
    get proxy() {
      if (proxy === undefined) throw new Error('daemon proxy is stopped')
      return proxy
    },
    home,
    get bootId() {
      return currentBootId
    },
    async drain(options) {
      if (stopped) throw new Error('cannot drain a stopped daemon')
      const current = child
      if (current === undefined) throw new Error('cannot drain a daemon that is not running')
      const deadlineMs = options?.deadlineMs ?? 60_000
      const response = await fetch(`http://127.0.0.1:${currentPort}/drain`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}` },
        body: JSON.stringify({ deadlineMs }),
      })
      if (response.status !== 202) throw new Error(`drain refused with ${response.status}`)
      const exited = await Promise.race([
        current.exited.then(() => true as const),
        new Promise<false>((resolve) => setTimeout(() => resolve(false), deadlineMs + 5_000)),
      ])
      if (!exited) throw new Error(`daemon did not exit within ${deadlineMs} ms of draining`)
      if (child === current) child = undefined
    },
    async restart({ keepHome }) {
      if (stopped) throw new Error('cannot restart a stopped daemon')
      const current = child
      child = undefined
      if (current !== undefined) await killChild(current, 'SIGKILL')
      killProcessesUnder(home)
      if (!keepHome) {
        rmSync(home, { recursive: true, force: true })
        mkdirSync(home, { recursive: true })
      }
      await spawn()
    },
    async replace() {
      if (stopped) throw new Error('cannot replace a stopped daemon')
      const current = child
      if (current === undefined) throw new Error('cannot replace a daemon that is not running')
      const response = await fetch(`http://127.0.0.1:${currentPort}/restart`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}` },
      })
      if (response.status !== 202) throw new Error(`restart refused with ${response.status}`)
      await current.exited
      if (child === current) child = undefined
      await spawn()
    },
    async relocate({ keepHome }) {
      if (stopped) throw new Error('cannot relocate a stopped daemon')
      if (!keepHome) throw new Error('relocate requires keepHome: true')
      const current = child
      child = undefined
      if (current !== undefined) await killChild(current, 'SIGKILL')
      killProcessesUnder(home)
      const previous = proxy
      proxy = undefined
      await previous?.stop()
      await spawn()
    },
    stop,
  }
}
