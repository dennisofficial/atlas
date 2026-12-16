import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { EPackageManager, GuideCode, GuideCodeGroup, GuidePackageInstall } from '../guide-code'

const agent = `const agent = createAgent({
  model,
})`

describe('GuideCode', () => {
  it('shows the file name and a copy button with the whole snippet', () => {
    const html = renderToStaticMarkup(<GuideCode code={agent} language="ts" title="agent.ts" />)

    expect(html).toContain('agent.ts')
    expect(html).toContain('data-slot="code-block-copy-button"')
    expect(html).toContain('data-slot="code-block-content"')
  })

  it('renders every line of the snippet', () => {
    const html = renderToStaticMarkup(<GuideCode code={agent} language="ts" />)

    expect(html).toContain('createAgent')
    expect(html.match(/data-slot="code-block-line"/g)?.length).toBe(3)
  })

  it('puts the copy button in the header when it has a title', () => {
    const html = renderToStaticMarkup(<GuideCode code="bun agent.ts" title="Terminal" />)

    expect(html).toContain('data-slot="code-block-header"')
    expect(html).toContain('data-slot="code-block-title"')
  })
})

describe('GuidePackageInstall', () => {
  it('offers one tab per package manager', () => {
    const html = renderToStaticMarkup(<GuidePackageInstall packages={['@byatlas/agent-sdk']} />)

    for (const manager of Object.values(EPackageManager)) {
      expect(html).toContain(`role="tab"`)
      expect(html).toContain(`>${manager}</button>`)
    }
  })

  it('writes the bun command with every package', () => {
    const html = renderToStaticMarkup(
      <GuidePackageInstall packages={['@byatlas/agent-sdk', 'ai@7']} />,
    )

    expect(html).toContain('bun add @byatlas/agent-sdk ai@7')
  })

  it('adds the dev flag when the packages are dev dependencies', () => {
    const html = renderToStaticMarkup(<GuidePackageInstall packages={['typescript']} dev />)

    expect(html).toContain('bun add -d typescript')
  })
})

describe('GuideCodeGroup', () => {
  it('renders a tab per snippet with the first one selected', () => {
    const html = renderToStaticMarkup(
      <GuideCodeGroup
        items={[
          { label: 'TypeScript', code: agent, language: 'ts', title: 'agent.ts' },
          { label: 'Shell', code: 'bun agent.ts', language: 'bash' },
        ]}
      />,
    )

    expect(html).toContain('>TypeScript<')
    expect(html).toContain('>Shell<')
    expect(html).toContain('createAgent')
  })

  it('renders nothing without items', () => {
    expect(renderToStaticMarkup(<GuideCodeGroup items={[]} />)).toBe('')
  })
})
