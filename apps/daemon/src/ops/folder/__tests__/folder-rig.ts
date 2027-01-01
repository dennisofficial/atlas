import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import type { FolderSyncOp, FolderSyncResult } from '@dltech/atlas-protocol'

import type { FakeS3 } from '../../../testing/fake-s3'
import { FolderSync } from '../sync'

export const PREFIX = 'routine-folders/r1/'
export const LIVE = `${PREFIX}live/`

export const accessOf = (s3: FakeS3): FolderSyncOp['access'] => ({
  endpoint: s3.endpoint,
  region: 'auto',
  bucket: 'bucket',
  prefix: PREFIX,
  accessKeyId: 'key',
  secretAccessKey: 'secret',
  sessionToken: 'token',
})

export type FolderRun = {
  root: string
  home: string
  path(name: string): string
  read(name: string): Promise<string>
  write(name: string, text: string): Promise<void>
  pull(): Promise<FolderSyncResult>
  flush(waitMs?: number): Promise<FolderSyncResult>
  restart(): Promise<void>
  stop(): Promise<void>
}

export const folderRun = async (args: { s3: FakeS3; name: string }): Promise<FolderRun> => {
  const disk = await mkdtemp(join(tmpdir(), 'atlas-folder-'))
  const root = join(disk, 'routine')
  const home = join(disk, 'daemon')
  let sync = new FolderSync({ home })
  const call = (pull: boolean, waitMs: number): Promise<FolderSyncResult> =>
    sync.sync({
      op: 'folder.sync',
      root,
      access: accessOf(args.s3),
      snapshot: args.name,
      pull,
      waitMs,
    })
  const path = (name: string): string => join(root, name)
  return {
    root,
    home,
    path,
    read: (name) => readFile(path(name), 'utf8'),
    write: async (name, text) => {
      await mkdir(dirname(path(name)), { recursive: true })
      await writeFile(path(name), text)
    },
    pull: () => call(true, 10_000),
    flush: (waitMs = 10_000) => call(false, waitMs),
    restart: async () => {
      await sync.stop()
      sync = new FolderSync({ home })
    },
    stop: () => sync.stop(),
  }
}
