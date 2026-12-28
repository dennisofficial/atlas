import type { BeforeApplicationShutdown, OnApplicationBootstrap } from '@nestjs/common'
import { Logger } from '@nestjs/common'
import type { ControlPlane, McpTaskRow } from '@dltech/atlas-control'
import type { McpConfigPort } from '@dltech/atlas-plugin-mcp/pod'
import type { LogPort } from '@dltech/atlas-observability'

import type { McpControlPort } from '../config/mcp-control'
import { checkMcpTask, type McpTaskCheckDeps } from './check'
import { mcpTaskRing } from './ring'

export const MCP_TASK_LEASE_MS = 60_000

export const MCP_TASK_CLAIM_LIMIT = 10

export const MCP_TASK_MAX_SLEEP_MS = 20_000

const MIN_SLEEP_MS = 1_000

export class McpTaskPoller implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly owner = `mcp-tasks:${crypto.randomUUID()}`
  private readonly logger = new Logger(McpTaskPoller.name)
  private readonly plane: ControlPlane
  private readonly deps: McpTaskCheckDeps
  private readonly off: () => void
  private stopped = false
  private timer: ReturnType<typeof setTimeout> | undefined
  private wake: (() => void) | undefined
  private running: Promise<void> | undefined

  constructor(args: {
    plane: ControlPlane
    config: McpConfigPort
    mcp: McpControlPort
    log: LogPort
  }) {
    this.plane = args.plane
    this.deps = { ...args, now: () => Date.now() }
    this.off = mcpTaskRing.on(() => this.wake?.())
  }

  onApplicationBootstrap(): void {
    this.running = this.loop()
  }

  async beforeApplicationShutdown(): Promise<void> {
    this.stopped = true
    this.wake?.()
    this.off()
    await this.running?.catch(() => undefined)
    try {
      await this.plane.releaseMcpTasks({ owner: this.owner })
    } catch (error) {
      this.logger.error(error)
    }
  }

  private async loop(): Promise<void> {
    while (!this.stopped) {
      await this.tick()
      if (this.stopped) return
      await this.sleep(await this.delayOf())
    }
  }

  private async tick(): Promise<void> {
    try {
      const tasks = await this.plane.claimMcpTasks({
        owner: this.owner,
        leaseMs: MCP_TASK_LEASE_MS,
        limit: MCP_TASK_CLAIM_LIMIT,
      })
      await Promise.all(tasks.map((task) => this.checkOne(task)))
    } catch (error) {
      this.logger.error(error)
    }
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
