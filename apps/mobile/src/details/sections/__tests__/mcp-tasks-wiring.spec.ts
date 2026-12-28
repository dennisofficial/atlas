import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const SRC = join(import.meta.dir, '..', '..', '..')
const read = (path: string) => readFileSync(join(SRC, path), 'utf8')

describe('the MCP tasks wiring', () => {
  it('sits directly under Background in the details body', () => {
    const body = read('details/details-body.tsx')
    expect(body).toMatch(/<BackgroundSection[\s\S]*?\/>\s*<McpTasksSection/)
  })

  it('gives the transcript the open task call ids of the session view', () => {
    const screen = read('app/(app)/(tabs)/sessions/[id].tsx')
    expect(screen).toContain('openTaskCallIdsOf(session.view?.mcpTasks ?? [])')
    expect(screen).toContain('OpenTaskCallIdsProvider ids={openTaskCallIds}')
    const provider = screen.indexOf('<OpenTaskCallIdsProvider')
    const transcript = screen.indexOf('<Transcript')
    expect(provider).toBeGreaterThan(-1)
    expect(transcript).toBeGreaterThan(provider)
  })

  it('keeps the tool row on the open task set through a boolean so other rows stay put', () => {
    const row = read('thread/components/tool-row.tsx')
    expect(row).toContain('useOpenTaskCallIds')
    expect(row).toContain('prev.serverTask === next.serverTask')
  })
})
