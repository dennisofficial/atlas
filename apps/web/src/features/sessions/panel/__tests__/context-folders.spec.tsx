import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import { ContextMirrorBody } from '../details/context-section'

const noop = () => undefined
const TREE_ROW = ['hover:bg-muted', 'aria-[current=true]:bg-muted', 'dark:hover:bg-muted/50']
const OPEN_FILL = 'aria-expanded:bg-muted'

const mounted: Array<() => void> = []

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
})

afterEach(async () => {
  for (const unmount of mounted.splice(0)) await act(async () => unmount())
})

const fileOf = (path: string) => ({ path })

const renderTree = (args: {
  paths: readonly string[]
  open: readonly string[]
  selectedPath?: string | undefined
}): HTMLDivElement => {
  const container = document.createElement('div')
  container.innerHTML = renderToStaticMarkup(
    <ContextMirrorBody
      state="ready"
      files={args.paths.map(fileOf)}
      open={args.open}
      selectedPath={args.selectedPath}
      onToggle={noop}
      onOpenFile={noop}
    />,
  )
  return container
}

const rowOf = ({ container, name }: { container: Element; name: string }): Element => {
  const row = [...container.querySelectorAll('button')].find(
    (held) => held.textContent?.trim() === name,
  )
  if (row === undefined) throw new Error(`no tree row named ${name}`)
  return row
}

const classesOf = (row: Element): string[] => Array.from(row.classList)

const expectTreeRow = (classes: readonly string[]): void => {
  for (const name of TREE_ROW) expect(classes).toContain(name)
  expect(classes).not.toContain(OPEN_FILL)
}

describe('context folders', () => {
  it('keeps an open folder neutral while the selected file alone is current', () => {
    const container = renderTree({
      paths: ['sections/01-store.md', 'plan.md'],
      open: ['sections'],
      selectedPath: 'plan.md',
    })

    const folder = rowOf({ container, name: 'sections' })
    const file = rowOf({ container, name: 'plan.md' })

    expect([...classesOf(folder)].sort()).toEqual([...classesOf(file)].sort())
    expectTreeRow(classesOf(folder))
    expect(folder.getAttribute('aria-expanded')).toBe('true')
    expect(folder.getAttribute('aria-current')).toBeNull()
    expect(file.getAttribute('aria-current')).toBe('true')
    expect(file.getAttribute('aria-expanded')).toBeNull()
  })

  it('leaves a closed folder collapsed and neutral', () => {
    const container = renderTree({ paths: ['sections/01-store.md', 'plan.md'], open: [] })

    const folder = rowOf({ container, name: 'sections' })
    expectTreeRow(classesOf(folder))
    expect(folder.getAttribute('aria-expanded')).toBe('false')
    expect(folder.getAttribute('aria-current')).toBeNull()
    expect(rowOf({ container, name: 'plan.md' }).getAttribute('aria-expanded')).toBeNull()
  })

  it('expands a nested folder without a highlight', () => {
    const container = renderTree({
      paths: ['sections/deep/note.md'],
      open: ['sections', 'sections/deep'],
    })

    const outer = rowOf({ container, name: 'sections' })
    const inner = rowOf({ container, name: 'deep' })

    expect(outer.getAttribute('aria-expanded')).toBe('true')
    expect(inner.getAttribute('aria-expanded')).toBe('true')
    expect(outer.getAttribute('aria-current')).toBeNull()
    expect(inner.getAttribute('aria-current')).toBeNull()
    expectTreeRow(classesOf(outer))
    expectTreeRow(classesOf(inner))
  })

  it('keeps one current file while a folder is open', () => {
    const container = renderTree({
      paths: ['sections/01-store.md', 'plan.md'],
      open: ['sections'],
      selectedPath: 'sections/01-store.md',
    })

    const current = container.querySelectorAll('[aria-current="true"]')
    expect(current).toHaveLength(1)
    expect(current[0]?.textContent?.trim()).toBe('01-store.md')
    expect(rowOf({ container, name: 'sections' }).getAttribute('aria-current')).toBeNull()
    expect(rowOf({ container, name: '01-store.md' }).getAttribute('aria-expanded')).toBeNull()
  })

  it('collapses an open folder, hides its files and reports the toggled path', async () => {
    const toggled: string[] = []
    const props = {
      state: 'ready' as const,
      files: ['sections/01-store.md', 'plan.md'].map(fileOf),
    }
    const { createRoot } = await import('react-dom/client')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    mounted.push(() => {
      root.unmount()
      container.remove()
    })

    await act(async () =>
      root.render(
        <ContextMirrorBody {...props} open={['sections']} onToggle={noop} onOpenFile={noop} />,
      ),
    )
    expect(rowOf({ container, name: 'sections' }).getAttribute('aria-expanded')).toBe('true')

    await act(async () =>
      root.render(
        <ContextMirrorBody
          {...props}
          open={[]}
          onToggle={(path) => toggled.push(path)}
          onOpenFile={noop}
        />,
      ),
    )
    const folder = rowOf({ container, name: 'sections' })
    expect(folder.getAttribute('aria-expanded')).toBe('false')
    expectTreeRow(classesOf(folder))
    expect(container.querySelector('[data-context-file]')).toBeNull()
    expect(
      [...container.querySelectorAll('button')].some(
        (held) => held.textContent?.trim() === '01-store.md',
      ),
    ).toBe(false)

    await act(async () =>
      folder.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })),
    )
    expect(toggled).toEqual(['sections'])
  })
})
