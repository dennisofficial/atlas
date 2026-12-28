import type { BeforeApplicationShutdown, OnApplicationBootstrap } from '@nestjs/common'
import { Logger } from '@nestjs/common'
import type { ControlPlane, McpTaskRow } from '@dltech/atlas-control'
import type { McpConfigPort } from '@dltech/atlas-plugin-mcp/pod'
import type { LogPort } from '@dltech/atlas-observability'

import type { McpControlPort } from '../config/mcp-control'
import { checkMcpTask, type McpTaskCheckDeps } from './check'
import type { McpTaskLinkNotice } from './link-notice'
import { mcpTaskRing } from './ring'

export const MCP_TASK_LEASE_MS = 60_000

export const MCP_TASK_CLAIM_LIMIT = 10

export const MCP_TASK_MAX_CHECKS = 8

export const MCP_TASK_MAX_SLEEP_MS = 20_000

const MIN_SLEEP_MS = 1_000

export class McpTaskPoller implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly owner = `mcp-tasks:${crypto.randomUUID()}`
  private readonly logger = new Logger(McpTaskPoller.name)
  private readonly plane: ControlPlane
  private readonly deps: McpTaskCheckDeps
  private readonly off: () => void
  private readonly running = new Set<Promise<void>>()
  private stopped = false
  private timer: ReturnType<typeof setTimeout> | undefined
  private wake: (() => void) | undefined
  private ringed = false
  private loop: Promise<void> | undefined

  constructor(args: {
    plane: ControlPlane
    config: McpConfigPort
    mcp: McpControlPort
    log: LogPort
    linkNotice?: McpTaskLinkNotice | undefined
  }) {
    this.plane = args.plane
    this.deps = { ...args, now: () => Date.now() }
    this.off = mcpTaskRing.on(() => this.ring())
  }

  onApplicationBootstrap(): void {
    this.loop = this.main()
  }

  async beforeApplicationShutdown(): Promise<void> {
    this.stopped = true
    this.ring()
    this.off()
    await this.loop?.catch(() => undefined)
    await Promise.allSettled([...this.running])
    try {
      await this.plane.releaseMcpTasks({ owner: this.owner })
    } catch (error) {
      this.logger.error(error)
    }
  }

  private ring(): void {
    const wake = this.wake
    if (wake !== undefined) {
      wake()
      return
    }
    this.ringed = true
  }

  private async main(): Promise<void> {
    while (!this.stopped) {
      this.ringed = false
      await this.tick()
      if (this.stopped) return
      if (this.ringed) continue
      const delayMs = await this.delayOf()
      if (this.stopped) return
      if (this.ringed) continue
      await this.sleep(delayMs)
    }
  }

  private async tick(): Promise<void> {
    const room = MCP_TASK_MAX_CHECKS - this.running.size
    if (room <= 0) return
    try {
      const tasks = await this.plane.claimMcpTasks({
        owner: this.owner,
        leaseMs: MCP_TASK_LEASE_MS,
        limit: Math.min(room, MCP_TASK_CLAIM_LIMIT),
      })
      for (const task of tasks) this.start(task)
    } catch (error) {
      this.logger.error(error)
    }
  }

  private start(task: McpTaskRow): void {
    const run = this.checkOne(task).finally(() => {
      this.running.delete(run)
      this.ring()
    })
    this.running.add(run)
  }

  private async checkOne(task: McpTaskRow): Promise<void> {
    try {
      await checkMcpTask({ task, owner: this.owner, deps: this.deps })
    } catch (error) {
      this.logger.error(error)
    }
  }

  private async delayOf(): Promise<number> {
    try {
      const next = await this.plane.nextMcpTaskPollAt()
      if (next === undefined) return MCP_TASK_MAX_SLEEP_MS
      return Math.min(MCP_TASK_MAX_SLEEP_MS, Math.max(MIN_SLEEP_MS, Date.parse(next) - Date.now()))
    } catch (error) {
      this.logger.error(error)
      return MCP_TASK_MAX_SLEEP_MS
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const done = (): void => {
        if (this.timer !== undefined) clearTimeout(this.timer)
        this.timer = undefined
        this.wake = undefined
        resolve()
      }
      this.wake = done
      this.timer = setTimeout(done, ms)
    })
  }
}
