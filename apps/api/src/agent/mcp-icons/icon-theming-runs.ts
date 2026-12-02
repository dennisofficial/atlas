import type { McpIconRow } from './mcp-icon-rows'

export type ThemingWork = (row: McpIconRow) => Promise<void>

const versionOf = (row: McpIconRow): number => row.resolvedAt.getTime()

export class IconThemingRuns {
  private readonly running = new Map<string, Promise<void>>()

  private readonly done = new Map<string, number>()

  constructor(private readonly work: ThemingWork) {}

  request(row: McpIconRow): Promise<void> | undefined {
    if (row.themedAt !== null) return undefined
    if (row.lightFile === null && row.darkFile === null) return undefined
    if (this.running.has(row.host)) return undefined
    if (this.done.get(row.host) === versionOf(row)) return undefined
    const run = this.work(row)
      .then(() => {
        this.done.set(row.host, versionOf(row))
      })
      .catch(() => undefined)
      .finally(() => this.running.delete(row.host))
    this.running.set(row.host, run)
    return run
  }
}
