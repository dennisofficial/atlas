import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'

import { ERightTab } from '../right-tab'
import { recallThreadPanel, rememberThreadPanel, THREAD_PANELS_KEY } from '../thread-panel-memory'

beforeAll(() => {
  registerDom()
})

afterAll(async () => {
  await unregisterDom()
})

afterEach(() => {
  window.localStorage.clear()
})

describe('thread panel memory', () => {
  it('recalls nothing for a thread it never saw', () => {
    expect(recallThreadPanel('thr_a')).toEqual({})
  })

  it('merges each patch into what the thread already remembers', () => {
    rememberThreadPanel({
      threadId: 'thr_a',
      patch: { tab: ERightTab.Files, openFolders: ['src'] },
    })
    rememberThreadPanel({ threadId: 'thr_a', patch: { selectedFile: 'src/a.ts' } })
    rememberThreadPanel({ threadId: 'thr_b', patch: { changesExpanded: ['b.ts'] } })
    expect(recallThreadPanel('thr_a')).toEqual({
      tab: ERightTab.Files,
      openFolders: ['src'],
      selectedFile: 'src/a.ts',
    })
    expect(recallThreadPanel('thr_b')).toEqual({ changesExpanded: ['b.ts'] })
  })

  it('reads what an earlier page load stored', () => {
    window.localStorage.setItem(
      THREAD_PANELS_KEY,
      JSON.stringify({ thr_a: { filePath: 'README.md', agentId: 'thr_child' } }),
    )
    expect(recallThreadPanel('thr_a')).toEqual({ filePath: 'README.md', agentId: 'thr_child' })
  })
})
