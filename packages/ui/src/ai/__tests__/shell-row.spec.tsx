import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { EShellRowTone, ShellRow } from '../shell-row'

describe('ShellRow markup', () => {
  it('leads with the state mark and shows the terminal after the command', () => {
    const html = renderToStaticMarkup(
      <ShellRow title="bun run dev" tone={EShellRowTone.Running} elapsed="12s" />,
    )

    expect(html).toContain('bun run dev')
    expect(html).toContain('12s')
    expect(html).toContain('animate-spin')
    expect(html.indexOf('lucide-terminal')).toBeGreaterThan(html.indexOf('bun run dev'))
    expect(html.indexOf('animate-spin')).toBeLessThan(html.indexOf('bun run dev'))
  })

  it('shows a check for a done shell and a failure mark for a failed one', () => {
    const done = renderToStaticMarkup(
      <ShellRow title="bun run build" tone={EShellRowTone.Done} elapsed="9s" />,
    )
    const failed = renderToStaticMarkup(
      <ShellRow title="bun run build" tone={EShellRowTone.Failed} elapsed="9s" />,
    )

    expect(done).toContain('text-success')
    expect(failed).toContain('text-destructive')
    expect(done.indexOf('text-success')).toBeLessThan(done.indexOf('bun run build'))
  })

  it('indents a description under the command', () => {
    const html = renderToStaticMarkup(
      <ShellRow title="bun run dev" tone={EShellRowTone.Done} elapsed="9s" detail="serves 3000" />,
    )

    expect(html).toContain('serves 3000')
  })
})
