import { describe, expect, it } from 'bun:test'

import { memorySyncKv } from '../../storage/sync-kv'
import {
  createToggledSectionsStore,
  TOGGLED_SECTIONS_KEY,
  TOGGLED_SECTIONS_LIMIT,
} from '../toggled-sections'

describe('createToggledSectionsStore', () => {
  it('starts with nothing toggled', () => {
    expect(createToggledSectionsStore({ kv: memorySyncKv() }).get().size).toBe(0)
  })

  it('keeps a collapsed project across a relaunch', () => {
    const kv = memorySyncKv()
    createToggledSectionsStore({ kv }).toggle('project-a')
    expect([...createToggledSectionsStore({ kv }).get()]).toEqual(['project-a'])
  })

  it('forgets a project that is expanded again', () => {
    const kv = memorySyncKv()
    const store = createToggledSectionsStore({ kv })
    store.toggle('project-a')
    store.toggle('project-a')
    expect(createToggledSectionsStore({ kv }).get().size).toBe(0)
  })

  it('returns the same set until a toggle changes it', () => {
    const store = createToggledSectionsStore({ kv: memorySyncKv() })
    const before = store.get()
    expect(store.get()).toBe(before)
    store.toggle('project-a')
    expect(store.get()).not.toBe(before)
  })

  it('notifies subscribers on a toggle', () => {
    const store = createToggledSectionsStore({ kv: memorySyncKv() })
    let calls = 0
    const unsubscribe = store.subscribe(() => {
      calls += 1
    })
    store.toggle('project-a')
    unsubscribe()
    store.toggle('project-b')
    expect(calls).toBe(1)
  })

  it('reads unreadable stored state as nothing toggled', () => {
    const kv = memorySyncKv()
    kv.set({ key: TOGGLED_SECTIONS_KEY, value: '{not json' })
    expect(createToggledSectionsStore({ kv }).get().size).toBe(0)
    kv.set({ key: TOGGLED_SECTIONS_KEY, value: '{"a":1}' })
    expect(createToggledSectionsStore({ kv }).get().size).toBe(0)
  })

  it('keeps a store under its own key apart from the sessions sections', () => {
    const kv = memorySyncKv()
    createToggledSectionsStore({ kv, key: 'collapsed-routine-groups' }).toggle('project-a')
    expect(createToggledSectionsStore({ kv }).get().size).toBe(0)
    expect([...createToggledSectionsStore({ kv, key: 'collapsed-routine-groups' }).get()]).toEqual([
      'project-a',
    ])
  })

  it('keeps only the most recent toggles', () => {
    const kv = memorySyncKv()
    const store = createToggledSectionsStore({ kv })
    for (let index = 0; index <= TOGGLED_SECTIONS_LIMIT; index += 1) store.toggle(`p${index}`)
    const kept = createToggledSectionsStore({ kv }).get()
    expect(kept.size).toBe(TOGGLED_SECTIONS_LIMIT)
    expect(kept.has('p0')).toBe(false)
    expect(kept.has(`p${TOGGLED_SECTIONS_LIMIT}`)).toBe(true)
  })
})
