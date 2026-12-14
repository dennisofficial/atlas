import { describe, expect, it } from 'bun:test'

import { ESpeechSegment } from '../keyer'
import { plainInlineOf, speechSegmentsOf, type ISpeechSegment } from '../segments'

const fixture = `## Why the tunnel dropped

The tunnel dropped because the pod slept while cloudflared still held the old connection. When the pod woke, the agent started a second tunnel instead of reusing the first. Cloudflare then routed traffic to the stale one for about forty seconds.

I found three places that matter:

- \`tunnel-supervisor.ts\` restarts the process but never waits for the old one to exit.
- The health check treats a registered tunnel as ready, even when it has no live connector.
  - This is the second-level detail on nesting.
- The wake path skips the cleanup step that a normal restart runs.

\`\`\`ts
await supervisor.stop({ graceMs: 5_000 })
await waitForExit(previous.pid)
const tunnel = await supervisor.start(config)
await tunnel.connected()
\`\`\`

\`\`\`mermaid
graph TD
A-->B
\`\`\`

| Place | Problem |
| --- | --- |
| supervisor | no wait |
| health | not ready |

> A tunnel counts as ready only after its first live connection.

See the [docs](https://example.com/x) for more. Do you want me to open the pull request, or first run the live wake test?`

const prose = (key: string, display: string): ISpeechSegment => ({
  key,
  kind: ESpeechSegment.Prose,
  display,
  spoken: display,
})

const expected: ISpeechSegment[] = [
  prose('s:why the tunnel dropped#0', 'Why the tunnel dropped'),
  prose(
    's:the tunnel dropped because the pod slept while cloudflared still held the old connection.#0',
    'The tunnel dropped because the pod slept while cloudflared still held the old connection.',
  ),
  prose(
    's:when the pod woke, the agent started a second tunnel instead of reusing the first.#0',
    'When the pod woke, the agent started a second tunnel instead of reusing the first.',
  ),
  prose(
    's:cloudflare then routed traffic to the stale one for about forty seconds.#0',
    'Cloudflare then routed traffic to the stale one for about forty seconds.',
  ),
  prose('s:i found three places that matter:#0', 'I found three places that matter:'),
  prose(
    's:tunnel-supervisor.ts restarts the process but never waits for the old one to exit.#0',
    'tunnel-supervisor.ts restarts the process but never waits for the old one to exit.',
  ),
  prose(
    's:the health check treats a registered tunnel as ready, even when it has no live connector.#0',
    'The health check treats a registered tunnel as ready, even when it has no live connector.',
  ),
  prose(
    's:this is the second-level detail on nesting.#0',
    'This is the second-level detail on nesting.',
  ),
  prose(
    's:the wake path skips the cleanup step that a normal restart runs.#0',
    'The wake path skips the cleanup step that a normal restart runs.',
  ),
  {
    key: 'code#0',
    kind: ESpeechSegment.Code,
    display: 'Code block, four lines, skipped.',
    spoken: 'Code block, four lines, skipped.',
  },
  {
    key: 'diagram#0',
    kind: ESpeechSegment.Diagram,
    display: 'Diagram, skipped.',
    spoken: 'Diagram, skipped.',
  },
  {
    key: 'table#0',
    kind: ESpeechSegment.Table,
    display: 'Table, two rows, skipped.',
    spoken: 'Table, two rows, skipped.',
  },
  prose(
    's:a tunnel counts as ready only after its first live connection.#0',
    'A tunnel counts as ready only after its first live connection.',
  ),
  prose('s:see the docs for more.#0', 'See the docs for more.'),
  prose(
    's:do you want me to open the pull request, or first run the live wake test?#0',
    'Do you want me to open the pull request, or first run the live wake test?',
  ),
]

describe('speechSegmentsOf', () => {
  it('walks a reply into the exact segment list', () => {
    expect(speechSegmentsOf(fixture)).toEqual(expected)
  })

  it('uses singular words for one line and one row', () => {
    expect(speechSegmentsOf('```\nconst a = 1\n```')).toEqual([
      {
        key: 'code#0',
        kind: ESpeechSegment.Code,
        display: 'Code block, one line, skipped.',
        spoken: 'Code block, one line, skipped.',
      },
    ])
    const table = '| a | b |\n| --- | --- |\n| 1 | 2 |'
    expect(speechSegmentsOf(table)[0]).toEqual({
      key: 'table#0',
      kind: ESpeechSegment.Table,
      display: 'Table, one row, skipped.',
      spoken: 'Table, one row, skipped.',
    })
  })

  it('drops task boxes and horizontal rules', () => {
    expect(speechSegmentsOf('- [x] ship it.\n\n---\n\nDone.')).toEqual([
      prose('s:ship it.#0', 'ship it.'),
      prose('s:done.#0', 'Done.'),
    ])
  })
})

describe('plainInlineOf', () => {
  it('flattens emphasis, code, links and images to their text', () => {
    expect(plainInlineOf('**bold** _it_ `code` [text](https://x) ![alt](y.png)')).toBe(
      'bold it code text alt',
    )
  })

  it('unescapes and removes html tags', () => {
    expect(plainInlineOf('a \\* b <span>c</span>')).toBe('a * b c')
  })
})
