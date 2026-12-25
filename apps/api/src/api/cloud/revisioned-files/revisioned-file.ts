import { createHash } from 'node:crypto'
import { BadRequestException, ConflictException } from '@nestjs/common'
import { violatedConstraint } from '@dltech/atlas-db'

const MAX_PATH_LENGTH = 500
const BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/

export type FileRevision = { revision: number; contentHash: string }

type ReadCurrent = () => Promise<FileRevision | null>

export function assertRevisionedPath(path: string): void {
  if (path.length === 0 || path.length > MAX_PATH_LENGTH) {
    throw new BadRequestException(
      `a path must be a non-empty string of at most ${MAX_PATH_LENGTH} characters`,
    )
  }
  if (path.startsWith('/')) throw new BadRequestException('a path must be relative')
  if (path.includes('\\') || path.includes('\0')) {
    throw new BadRequestException('a path must not contain backslashes or NUL')
  }
  for (const segment of path.split('/')) {
    if (segment.length === 0 || segment === '.' || segment === '..') {
      throw new BadRequestException('a path must not contain empty, `.` or `..` segments')
    }
    if (segment !== segment.trim()) {
      throw new BadRequestException('a path segment must not have surrounding whitespace')
    }
  }
}

export function verifiedContentOf(args: { content: string; contentHash: string }): {
  content: Uint8Array<ArrayBuffer>
  contentHash: string
} {
  if (!BASE64_PATTERN.test(args.content)) {
    throw new BadRequestException('content must be base64')
  }
  const content = new Uint8Array(Buffer.from(args.content, 'base64'))
  const contentHash = createHash('sha256').update(content).digest('hex')
  if (contentHash !== args.contentHash.toLowerCase()) {
    throw new BadRequestException('contentHash does not match the content')
  }
  return { content, contentHash }
}

function conflictOf(current: FileRevision | null): ConflictException {
  return new ConflictException({
    statusCode: 409,
    message: 'the file changed since baseRevision',
    currentRevision: current?.revision ?? 0,
    contentHash: current?.contentHash ?? '',
  })
}

export async function createFirstRevision(args: {
  baseRevision: number
  keyConstraint: string
  create: () => Promise<unknown>
  readCurrent: ReadCurrent
}): Promise<void> {
  if (args.baseRevision !== 0) throw conflictOf(null)
  try {
    await args.create()
  } catch (failure) {
    if (violatedConstraint(failure) !== args.keyConstraint) throw failure
    throw conflictOf(await args.readCurrent())
  }
}

export async function changeRevision(args: {
  baseRevision: number
  existing: FileRevision
  changeAndCount: () => Promise<number>
  readCurrent: ReadCurrent
}): Promise<void> {
  if (args.existing.revision !== args.baseRevision) throw conflictOf(args.existing)
  const changed = await args.changeAndCount()
  if (changed === 0) throw conflictOf(await args.readCurrent())
}
