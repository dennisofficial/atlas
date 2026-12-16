import { describe, expect, test } from 'bun:test'

import { tutorialFiles } from '../tutorial'

describe('tutorialFiles', () => {
  test('collects every TypeScript block into the single file a tutorial names', () => {
    const markdown = [
      '# Cookbook: chat',
      '',
      'Create `chat.ts` and add each block.',
      '',
      '```ts',
      'const one = 1',
      '```',
      '',
      '```sh',
      'bun chat.ts',
      '```',
      '',
      '```ts',
      'const two = 2',
      '```',
    ].join('\n')

    expect([...tutorialFiles({ markdown, slug: 'chat' })]).toEqual([
      ['chat.ts', 'const one = 1\nconst two = 2\n'],
    ])
  })

  test('routes blocks to the file named above them and concatenates repeats', () => {
    const markdown = [
      '# Cookbook: web chat',
      '',
      '## 1. The route',
      '',
      '`app/api/chat/route.ts`',
      '',
      '```ts',
      'export const POST = 1',
      '```',
      '',
      'More of the route.',
      '',
      '```ts',
      'export const GET = 2',
      '```',
      '',
      '## 2. The page',
      '',
      '`app/page.tsx`',
      '',
      '```tsx',
      'export default function Page() {',
      '  return null',
      '}',
      '```',
      '',
      '`next.config.ts`',
      '',
      '```ts',
      'export default {}',
      '```',
    ].join('\n')

    expect([...tutorialFiles({ markdown, slug: 'web-chat' })]).toEqual([
      ['web-chat/app/api/chat/route.ts', 'export const POST = 1\nexport const GET = 2\n'],
      [
        'web-chat/app/page.tsx',
        ['export default function Page() {', '  return null', '}', ''].join('\n'),
      ],
      ['web-chat/next.config.ts', 'export default {}\n'],
    ])
  })

  test('keeps a longer fence and the code it wraps', () => {
    const markdown = ['````ts', '```ts', 'const nested = true', '```', '````'].join('\n')

    expect([...tutorialFiles({ markdown, slug: 'chat' })]).toEqual([
      ['chat.ts', ['```ts', 'const nested = true', '```', ''].join('\n')],
    ])
  })

  test('ignores a filename that is not alone on its line', () => {
    const markdown = [
      'Create `chat.ts` and add the block.',
      '',
      '```ts',
      'const one = 1',
      '```',
    ].join('\n')

    expect([...tutorialFiles({ markdown, slug: 'other' })]).toEqual([
      ['other.ts', 'const one = 1\n'],
    ])
  })
})
