import { describe, expect, it } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'

import { toCallId } from '@dltech/atlas-core'
import { ECallState, type ToolCall } from '@dltech/atlas-client/transcript'

import { toolCallItemOf } from '../../data/transcript-tools'
import { ToolRow } from '../transcript-tool-row'

const worktree = resolve(import.meta.dir, '../../../../../../..')

const shellCall = (): ToolCall => ({
  callId: toCallId('b'),
  name: 'bash',
  input: { command: 'printf hello' },
  output: { exitCode: 0, stdout: 'hello\nworld' },
  modelText: 'hello\nworld',
  state: ECallState.Ok,
  note: null,
  at: '2026-12-21T10:00:00.000Z',
  settledAt: '2026-12-21T10:00:01.000Z',
  attachments: [],
})

const rowOf = (): string =>
  renderToStaticMarkup(
    <ToolRow call={toolCallItemOf(shellCall())} onOpenChanges={null} onDecision={undefined} />,
  )

const contentChildClasses = (html: string): readonly string[] => {
  const panel = html.indexOf('data-part="content"')
  const child = html.slice(panel)
  const tagEnd = child.indexOf('>')
  const match = /^\s*<div[^>]*class="([^"]*)"/.exec(child.slice(tagEnd + 1))
  return match?.[1]?.split(/\s+/).filter((name) => name.length > 0) ?? []
}

const hasBrowser = spawnSync('agent-browser', ['--version'], { encoding: 'utf8' }).status === 0

async function disclosureGeometry(): Promise<{ start: number; end: number }> {
  const html = rowOf()
  const uiRequire = createRequire(`${worktree}/packages/ui/package.json`)
  const { compile } = uiRequire('tailwindcss')
  const compiler = await compile('@theme { --spacing: 0.25rem; } @tailwind utilities;')
  const candidates = [...html.matchAll(/class="([^"]+)"/g)].flatMap((match) =>
    match[1].split(/\s+/),
  )
  const preflight = await Bun.file(uiRequire.resolve('tailwindcss/preflight.css')).text()
  const css = `${preflight}\n${compiler.build(candidates)}`
  const script = `(() => {
    document.head.innerHTML = ${JSON.stringify(`<style>${css}</style>`)};
    document.body.innerHTML = ${JSON.stringify(html)};
    const panel = document.querySelector('[data-part="content"]');
    panel.hidden = false;
    panel.style.transition = 'none';
    panel.style.gridTemplateRows = '0fr';
    const start = panel.getBoundingClientRect().height;
    panel.style.gridTemplateRows = '1fr';
    const end = panel.getBoundingClientRect().height;
    return { start, end }; })()`
  const opened = spawnSync(
    'agent-browser',
    ['--session', 'tool-row-motion', 'open', 'about:blank'],
    {
      encoding: 'utf8',
    },
  )
  expect(opened.status).toBe(0)
  const result = spawnSync('agent-browser', ['--session', 'tool-row-motion', 'eval', script], {
    encoding: 'utf8',
  })
  expect(result.status).toBe(0)
  return JSON.parse(result.stdout)
}

describe('the opened tool body', () => {
  it('gives the grid child a zero minimum height it can clip', () => {
    const classes = contentChildClasses(rowOf())
    expect(classes).toContain('min-h-0')
    expect(classes).toContain('overflow-hidden')
  })

  it.skipIf(!hasBrowser)('reveals height from its 0fr track to its 1fr track', async () => {
    const geometry = await disclosureGeometry()
    expect(geometry.end).toBeGreaterThan(0)
    expect(geometry.start).toBeLessThan(geometry.end)
  })
})
