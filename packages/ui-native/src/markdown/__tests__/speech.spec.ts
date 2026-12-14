import { createSpeechKeyer, splitSentences, speechSegmentsOf } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { speechKeysOf } from '../speech'

const fixture = `## Why the tunnel dropped

The tunnel dropped because the pod slept while cloudflared still held the old connection. When the pod woke, the agent started a second tunnel instead of reusing the first. Cloudflare then routed traffic to the stale one for about forty seconds.

I found three places that matter:

- \`tunnel-supervisor.ts\` restarts the process but never waits for the old one to exit.
- The health check treats a registered tunnel as ready, even when it has no live connector.
  - This is the second-level detail on nesting.
- The wake path skips the cleanup step that a normal restart runs.

\`\`\`ts
await supervisor.stop({ graceMs: 5_000 })
\`\`\`

\`\`\`mermaid
graph TD
A-->B
\`\`\`

| Place | Problem |
| --- | --- |
| supervisor | no wait |

> A tunnel counts as ready only after its first live connection.

See the [docs](https://example.com/x) for more. Do you want me to open the pull request, or first run the live wake test?`

describe('speechKeysOf', () => {
  it('renders the same keys in the same order as the core segments', () => {
    const keys = speechKeysOf({
      markdown: fixture,
      split: splitSentences,
      createKeyer: createSpeechKeyer,
    })
    expect(keys).toEqual(speechSegmentsOf(fixture).map((segment) => segment.key))
  })

  it('keeps bold and link text inside its sentence', () => {
    const keys = speechKeysOf({
      markdown: 'The **big** drop. The [docs](https://example.com) agree.',
      split: splitSentences,
      createKeyer: createSpeechKeyer,
    })
    expect(keys).toEqual(
      speechSegmentsOf('The **big** drop. The [docs](https://example.com) agree.').map(
        (segment) => segment.key,
      ),
    )
  })
})
