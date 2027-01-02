import { Database } from 'bun:sqlite'

import { keeperLockPathOf } from './protocol'

export type KeeperLock = { release(): void }

const isBusy = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && error.code === 'SQLITE_BUSY'

// SQLite takes a POSIX record lock, which the kernel drops when its holder dies and no child
// inherits: https://man7.org/linux/man-pages/man2/F_SETLK.2const.html
export const acquireKeeperLock = (home: string): KeeperLock | null => {
  const database = new Database(keeperLockPathOf(home), { create: true })
  try {
    database.run('PRAGMA locking_mode = EXCLUSIVE')
    database.run('BEGIN EXCLUSIVE')
  } catch (error) {
    database.close()
    if (isBusy(error)) return null
    throw error
  }
  return { release: () => database.close() }
}
