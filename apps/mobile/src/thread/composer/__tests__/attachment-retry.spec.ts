import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'

const read = (name: string): { path: string; source: string } => {
  const path = join(import.meta.dir, '..', name)
  return { path, source: readFileSync(path, 'utf8') }
}

const jsxInitializersOf = ({
  file,
  tag,
}: {
  file: string
  tag: string
}): Record<string, string> => {
  const { path, source } = read(file)
  const parsed = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const found: Record<string, string> = {}
  const visit = (node: ts.Node) => {
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      node.tagName.getText() === tag
    )
      for (const attribute of node.attributes.properties)
        if (ts.isJsxAttribute(attribute))
          found[attribute.name.getText()] = attribute.initializer?.getText() ?? ''
    ts.forEachChild(node, visit)
  }
  visit(parsed)
  return found
}

describe('composer attachment retry', () => {
  it('connects the hook retry and suppresses it while sending', () => {
    const attributes = jsxInitializersOf({ file: 'composer.tsx', tag: 'AttachmentChips' })
    expect(attributes.onRetry).toBe('{attachments.retry}')
    expect(attributes.onRemove).toBe('{attachments.remove}')
    expect(attributes.retryDisabled).toBe('{sending}')
  })

  it('exposes retry on the attachments the composer hands over', () => {
    const { source } = read('use-attachments.ts')
    expect(source).toContain('retry: (id: string) => void')
    expect(source).toContain('    retry,\n')
  })

  it('offers a labelled retry on a failed chip beside the independent remove', () => {
    const chips = read('attachment-chips.tsx').source
    expect(chips).toContain('label={`Retry ${entry.name}`}')
    expect(chips).toContain('accessibilityLabel={`Remove ${entry.name}`}')
    expect(read('attachment-retry.tsx').source).toContain('accessibilityLabel={label}')
  })
})
