import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import { ContextMirrorBody } from '../details/context-section'

const noop = () => undefined
const HIGHLIGHT = [
  'bg-accent',
  'font-medium',
  'text-foreground',
  'hover:bg-accent',
  'focus-within:bg-accent',
  'dark:hover:bg-accent',
  'dark:focus-within:bg-accent',
]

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

const buttonOf = ({ container, label }: { container: HTMLElement; label: string }): Element => {
  const button = container.querySelector(`[aria-label="${label}"]`)
  if (button === null) throw new Error(`no row button labelled ${label}`)
  return button
}

const rowOf = ({ container, label }: { container: HTMLElement; label: string }): Element => {
  const row = buttonOf({ container, label }).closest('[data-pane-row]')
  if (row === null) throw new Error(`no row for ${label}`)
  return row
}

const classesOf = (row: Element): string[] => Array.from(row.classList)

const expectHighlighted = (classes: readonly string[]): void => {
  for (const name of HIGHLIGHT) expect(classes).toContain(name)
  expect(classes.filter((name) => name.includes('bg-muted'))).toEqual([])
}

const expectNeutral = (classes: readonly string[]): void => {
  expect(classes).not.toContain('bg-accent')
  expect(classes).not.toContain('font-medium')
  expect(classes).toContain('hover:bg-muted')
  expect(classes).toContain('dark:hover:bg-muted/50')
}

describe('context folders', () => {
  it('highlights an open folder exactly as a selected file', () => {
    const container = renderTree({
      paths: ['sections/01-store.md', 'plan.md'],
      open: ['sections'],
      selectedPath: 'plan.md',
    })

    const folder = classesOf(rowOf({ container, label: 'Expand sections' }))
    const file = classesOf(rowOf({ container, label: 'Open plan.md' }))

    expectHighlighted(folder)
    expectHighlighted(file)
    expect([...folder].sort()).toEqual([...file].sort())
  })

  it('leaves a closed folder neutral and expanded only', () => {
    const container = renderTree({ paths: ['sections/01-store.md', 'plan.md'], open: [] })

    const folder = buttonOf({ container, label: 'Expand sections' })
    expectNeutral(classesOf(rowOf({ container, label: 'Expand sections' })))
    expect(folder.getAttribute('aria-expanded')).toBe('false')
    expect(folder.getAttribute('aria-current')).toBeNull()
    expect(buttonOf({ container, label: 'Open plan.md' }).getAttribute('aria-expanded')).toBeNull()
  })

  it('highlights a nested open folder', () => {
    const container = renderTree({
      paths: ['sections/deep/note.md'],
      open: ['sections', 'sections/deep'],
    })

    expect(buttonOf({ container, label: 'Expand sections' }).getAttribute('aria-expanded')).toBe(
      'true',
    )
    expect(buttonOf({ container, label: 'Expand deep' }).getAttribute('aria-expanded')).toBe('true')
    expectHighlighted(classesOf(rowOf({ container, label: 'Expand sections' })))
    expectHighlighted(classesOf(rowOf({ container, label: 'Expand deep' })))
  })

  it('keeps one current file while a folder is open', () => {
    const container = renderTree({
      paths: ['sections/01-store.md', 'plan.md'],
      open: ['sections'],
      selectedPath: 'sections/01-store.md',
    })

    const current = container.querySelectorAll('[aria-current="true"]')
    expect(current).toHaveLength(1)
    expect(current[0]?.getAttribute('aria-label')).toBe('Open 01-store.md')
    expect(
      buttonOf({ container, label: 'Expand sections' }).getAttribute('aria-current'),
    ).toBeNull()
    expect(
      buttonOf({ container, label: 'Open 01-store.md' }).getAttribute('aria-expanded'),
    ).toBeNull()
  })

  it('drops the fill when the folder closes and shows a toggled path', async () => {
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
    expectHighlighted(classesOf(rowOf({ container, label: 'Expand sections' })))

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
    expectNeutral(classesOf(rowOf({ container, label: 'Expand sections' })))
    expect(buttonOf({ container, label: 'Expand sections' }).getAttribute('aria-expanded')).toBe(
      'false',
    )
    expect(container.querySelector('[aria-label="Open 01-store.md"]')).toBeNull()

    await act(async () =>
      buttonOf({ container, label: 'Expand sections' }).dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true }),
      ),
    )
    expect(toggled).toEqual(['sections'])
  })
})
