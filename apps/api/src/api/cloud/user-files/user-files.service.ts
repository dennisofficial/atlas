import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { db } from '@dltech/atlas-db'
import {
  assertRevisionedPath,
  changeRevision,
  createFirstRevision,
  type FileRevision,
  verifiedContentOf,
} from '../revisioned-files/revisioned-file'
import {
  USER_FILE_TREES,
  type UserFileDto,
  type UserFileTree,
  type UserFileWithContentDto,
} from './user-files.types'

const USER_FILE_KEY_CONSTRAINT = 'UserFile_userId_tree_path_key'

type MetaRow = {
  path: string
  revision: number
  contentHash: string
  tombstonedAt: Date | null
}

type ContentRow = MetaRow & { content: Uint8Array | null }

function assertValidTree(tree: string): UserFileTree {
  const known = USER_FILE_TREES.find((candidate) => candidate === tree)
  if (known === undefined) {
    throw new BadRequestException(`a tree must be one of ${USER_FILE_TREES.join(', ')}`)
  }
  return known
}

function assertWritableTree(tree: UserFileTree): void {
  if (tree === 'skills') {
    throw new BadRequestException('skills moved to the skills API')
  }
}

function toMetaDto(row: MetaRow): UserFileDto {
  return {
    path: row.path,
    revision: row.revision,
    contentHash: row.contentHash,
    tombstonedAt: row.tombstonedAt?.toISOString() ?? null,
  }
}

function toContentDto(row: ContentRow): UserFileWithContentDto {
  return {
    ...toMetaDto(row),
    content: row.content === null ? null : Buffer.from(row.content).toString('base64'),
  }
}

@Injectable()
export class UserFilesService {
  async list(args: {
    userId: string
    tree: string
    sinceRevision?: number | undefined
  }): Promise<UserFileDto[]> {
    const tree = assertValidTree(args.tree)
    if (tree === 'skills') return []
    const since = args.sinceRevision
    const files = db.orm.public.UserFile.select(
      'path',
      'revision',
      'contentHash',
      'tombstonedAt',
    ).where({
      userId: args.userId,
      tree,
    })
    const rows = await (since === undefined
      ? files
      : files.where((file) => file.revision.gt(since))
    )
      .orderBy((file) => file.revision.asc())
      .all()
    return rows.map((row) => toMetaDto(row))
  }

  async getMany(args: {
    userId: string
    tree: string
    paths: string[]
  }): Promise<UserFileWithContentDto[]> {
    const tree = assertValidTree(args.tree)
    if (tree === 'skills') return []
    for (const path of args.paths) assertRevisionedPath(path)
    const rows = await db.orm.public.UserFile.where({ userId: args.userId, tree })
      .where((file) => file.path.in(args.paths))
      .orderBy((file) => file.path.asc())
      .all()
    return rows.map((row) => toContentDto(row))
  }

  async put(args: {
    userId: string
    tree: string
    path: string
    content: string
    contentHash: string
    baseRevision: number
  }): Promise<{ revision: number }> {
    const tree = assertValidTree(args.tree)
    assertWritableTree(tree)
    assertRevisionedPath(args.path)
    const { content, contentHash } = verifiedContentOf(args)
    const { baseRevision } = args
    const key = { userId: args.userId, tree, path: args.path }
    const readCurrent = () => db.orm.public.UserFile.first(key)

    const existing = await readCurrent()
    if (existing === null) {
      await createFirstRevision({
        baseRevision,
        keyConstraint: USER_FILE_KEY_CONSTRAINT,
        create: () => db.orm.public.UserFile.create({ ...key, revision: 1, contentHash, content }),
        readCurrent,
      })
    } else {
      await this.replaceRevision({
        key,
        baseRevision,
        existing,
        data: { contentHash, content, tombstonedAt: null },
      })
    }
    return { revision: args.baseRevision + 1 }
  }

  async remove(args: {
    userId: string
    tree: string
    path: string
    baseRevision: number
  }): Promise<{ revision: number }> {
    const tree = assertValidTree(args.tree)
    assertWritableTree(tree)
    assertRevisionedPath(args.path)
    const key = { userId: args.userId, tree, path: args.path }

    const existing = await db.orm.public.UserFile.first(key)
    if (existing === null) throw new NotFoundException('no such file')
    await this.replaceRevision({
      key,
      baseRevision: args.baseRevision,
      existing,
      data: { contentHash: '', content: null, tombstonedAt: new Date() },
    })
    return { revision: args.baseRevision + 1 }
  }

  private async replaceRevision(args: {
    key: { userId: string; tree: string; path: string }
    baseRevision: number
    existing: FileRevision
    data: {
      contentHash: string
      content: Uint8Array<ArrayBuffer> | null
      tombstonedAt: Date | null
    }
  }): Promise<void> {
    const { key, baseRevision, existing } = args
    await changeRevision({
      baseRevision,
      existing,
      changeAndCount: () =>
        db.orm.public.UserFile.where({ ...key, revision: baseRevision }).updateAndCount({
          ...args.data,
          revision: baseRevision + 1,
        }),
      readCurrent: () => db.orm.public.UserFile.first(key),
    })
  }
}
