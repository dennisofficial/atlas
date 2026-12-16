import { expect, test } from 'bun:test'
import { cloudGuide, sdkGuide, validateOrder } from '../content'

test('preserves offline Markdown and routes guide links without editing examples', () => {
  const markdown =
    '# Models\n\nSee [tools](./tools.md#abort) or [all guides](./README.md).\n\n```text\n[tools](./tools.md)\n```\n'
  const guide = sdkGuide({ markdown, labels: ['Choose a provider', 'Select a model', 'model'] })
  expect(guide.markdown).toBe(markdown)
  expect(guide.expanded).toContain('See [tools](/sdk/tools#abort) or [all guides](/sdk).')
  expect(guide.expanded).toContain('```text\n[tools](./tools.md)')
  expect(guide.expanded).toContain('task: Select a model')
})

test('derives install tabs from npm instructions', () => {
  const markdown = '# First agent\n\n```sh\nnpm i @byatlas/agent-sdk ai@7\n```'
  expect(sdkGuide({ markdown, labels: [] }).expanded).toContain(
    '<PackageInstall packages={["@byatlas/agent-sdk","ai@7"]} />',
  )
})

test('converts Cloud guide elements without rewriting a fenced example', () => {
  const source =
    '---\ntitle: Settings\ndescription: Choose a model\ntask: Set up a provider\n---\n<Steps>\n\n### Connect\n\n<Callout type="tip">\nSee [models](/cloud/models).\n</Callout>\n\n```md\n<Steps>\n```\n\n</Steps>'
  const { markdown } = cloudGuide(source)
  expect(markdown).toContain('> **TIP**: See [models](https://docs.byatlas.io/cloud/models).')
  expect(markdown.match(/<Steps>/g)).toHaveLength(1)
})

test('rejects guides missing from the navigation', () => {
  expect(() => validateOrder({ pages: ['index'], files: ['index', 'new-guide'] })).toThrow(
    'navigation',
  )
})
