import { peerParentOf } from '@dltech/atlas-core'
import { useSyncExternalStore } from 'react'

import type { ISessionEntry, ISessionPartition } from './session-groups'

const listeners = new Set<() => void>()
let current: ISessionPartition | null = null

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const snapshotOf = (): ISessionPartition | null => current

export const publishSessionPartition = (partition: ISessionPartition): void => {
  current = partition
  for (const listener of listeners) listener()
}

const entryOf = ({
  entries,
  id,
}: {
  entries: readonly ISessionEntry[]
  id: string
}): ISessionEntry | undefined => {
  for (const entry of entries) {
    if (entry.id === id) return entry
    const child = entryOf({ entries: entry.children, id })
    if (child !== undefined) return child
  }
  return undefined
}

export const findSessionEntry = ({
  partition,
  id,
}: {
  partition: ISessionPartition
  id: string
}): ISessionEntry | undefined => {
  for (const group of [...partition.groups, ...partition.archived]) {
    const found = entryOf({ entries: group.sessions, id })
    if (found !== undefined) return found
  }
  return undefined
}

export const findSessionParent = ({
  partition,
  id,
}: {
  partition: ISessionPartition
  id: string
}): ISessionEntry | undefined =>
  peerParentOf({
    roots: [...partition.groups, ...partition.archived].flatMap((group) => group.sessions),
    childrenOf: (entry) => entry.children,
    isTarget: (entry) => entry.id === id,
  })

export const useSessionInfoEntry = (id: string): ISessionEntry | undefined => {
  const read = (): ISessionEntry | undefined => {
    const partition = snapshotOf()
    return partition === null ? undefined : findSessionEntry({ partition, id })
  }
  return useSyncExternalStore(subscribe, read, read)
}

export const useSessionInfoParent = (id: string): ISessionEntry | undefined => {
  const read = (): ISessionEntry | undefined => {
    const partition = snapshotOf()
    return partition === null ? undefined : findSessionParent({ partition, id })
  }
  return useSyncExternalStore(subscribe, read, read)
}
