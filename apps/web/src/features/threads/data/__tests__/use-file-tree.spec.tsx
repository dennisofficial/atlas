import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

import type { FileSource } from '../file-source'
import { EFileTreeStatus, useFileTree, type FileTreeState } from '../use-file-tree'
import type { TreeEntry } from '../file-tree-source'

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})
afterAll(async () => {
  await unregisterDom()
})

const TREE: Record<string, TreeEntry[]> = {
  '': [{ name: 'src', isDirectory: true }],
  src: [{ name: 'a.ts', isDirectory: false }],
}

function sourceOf() {
  const asked: string[] = []
  const source: FileSource = {
    browse: async ({ directory }) => {
      asked.push(directory)
      return TREE[directory] ?? []
    },
    search: async () => {
      throw new Error('unexpected search')
    },
    read: async () => {
      throw new Error('unexpected read')
    },
  }
  return { source, asked }
}

let mounts = 0

function mount(args: {
  source: FileSource
  refreshKey: number
  latest: { current?: FileTreeState }
  threadId?: string
}) {
  const threadId = args.threadId ?? `tree-thread-${++mounts}`
  const { source } = args
  function Probe(props: { refreshKey: number }) {
    args.latest.current = useFileTree({
      source,
      refreshKey: props.refreshKey,
      threadId,
    })
    return null
  }
  const root = createRoot(document.createElement('div'))
  const render = (refreshKey: number) =>
    act(async () => root.render(<Probe refreshKey={refreshKey} />))
  return { render, unmount: () => act(async () => root.unmount()) }
}

describe('useFileTree', () => {
  it('lists only the root until a folder opens, then lists it once', async () => {
    const { source, asked } = sourceOf()
    const latest: { current?: FileTreeState } = {}
    const tree = mount({ source, refreshKey: 0, latest })
    await tree.render(0)
    expect(latest.current?.view.status).toBe(EFileTreeStatus.Ready)
    expect(asked).toEqual([''])

    await act(async () => latest.current?.setOpen({ directory: 'src', open: true }))
    await act(async () => latest.current?.setOpen({ directory: 'src', open: false }))
    await act(async () => latest.current?.setOpen({ directory: 'src', open: true }))
    expect(asked).toEqual(['', 'src'])
    expect(latest.current?.open).toEqual(['src'])
    await tree.unmount()
  })

  it('re-lists the root and open folders on refresh', async () => {
    const { source, asked } = sourceOf()
    const latest: { current?: FileTreeState } = {}
    const tree = mount({ source, refreshKey: 0, latest })
    await tree.render(0)
    await act(async () => latest.current?.setOpen({ directory: 'src', open: true }))
    await tree.render(1)
    expect(asked).toEqual(['', 'src', '', 'src'])
    await tree.unmount()
  })

  it('reopens and lists the folders left open when the same thread mounts again', async () => {
    const first = sourceOf()
    const latest: { current?: FileTreeState } = {}
    const before = mount({ source: first.source, refreshKey: 0, latest, threadId: 'tree-kept' })
    await before.render(0)
    await act(async () => latest.current?.setOpen({ directory: 'src', open: true }))
    await before.unmount()

    const second = sourceOf()
    const after = mount({ source: second.source, refreshKey: 0, latest, threadId: 'tree-kept' })
    await after.render(0)
    expect(latest.current?.open).toEqual(['src'])
    expect(second.asked).toEqual(['', 'src'])
    await after.unmount()
  })

  it('forgets a folder closed before leaving', async () => {
    const { source } = sourceOf()
    const latest: { current?: FileTreeState } = {}
    const before = mount({ source, refreshKey: 0, latest, threadId: 'tree-closed' })
    await before.render(0)
    await act(async () => latest.current?.setOpen({ directory: 'src', open: true }))
    await act(async () => latest.current?.setOpen({ directory: 'src', open: false }))
    await before.unmount()

    const after = mount({ source, refreshKey: 0, latest, threadId: 'tree-closed' })
    await after.render(0)
    expect(latest.current?.open).toEqual([])
    await after.unmount()
  })
})
