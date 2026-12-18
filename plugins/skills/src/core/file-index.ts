export enum ESkillFileKind {
  Text = 'text',
  Image = 'image',
  Binary = 'binary',
}

export type SkillFileEntry = { path: string; kind: ESkillFileKind; sizeBytes: number }

export const SKILL_INDEX_MAX_LINES = 200

const COLLAPSED_RUN_MIN = 5

const IMAGE_EXTENSIONS: ReadonlySet<string> = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp'])

const KILOBYTE = 1024

const extensionOf = (path: string): string => {
  const dot = path.lastIndexOf('.')
  const slash = path.lastIndexOf('/')
  return dot > slash ? path.slice(dot + 1).toLowerCase() : ''
}

export const skillFileKindOf = (args: { path: string; isText: boolean }): ESkillFileKind => {
  if (IMAGE_EXTENSIONS.has(extensionOf(args.path))) return ESkillFileKind.Image
  return args.isText ? ESkillFileKind.Text : ESkillFileKind.Binary
}

export const skillFileSizeOf = (byteLength: number): string => {
  if (byteLength < KILOBYTE) return `${byteLength} B`
  if (byteLength < KILOBYTE * KILOBYTE) return `${Math.round(byteLength / KILOBYTE)} KB`
  return `${(byteLength / KILOBYTE / KILOBYTE).toFixed(1)} MB`
}

const labelOf = (args: { kind: ESkillFileKind; count: number }): string => {
  const { kind, count } = args
  if (kind === ESkillFileKind.Image) return count === 1 ? 'image' : 'images'
  if (kind === ESkillFileKind.Text) return count === 1 ? 'text file' : 'text files'
  return count === 1 ? 'binary file' : 'binary files'
}

const byPath = (left: SkillFileEntry, right: SkillFileEntry): number =>
  left.path < right.path ? -1 : left.path > right.path ? 1 : 0

type NumberedName = { folder: string; stem: string; extension: string; number: number }

const numberedNameOf = (path: string): NumberedName | null => {
  const slash = path.lastIndexOf('/')
  const folder = slash < 0 ? '' : path.slice(0, slash + 1)
  const name = path.slice(slash + 1)
  const match = /^(.*?)(\d+)\.([A-Za-z0-9]+)$/.exec(name)
  if (match === null) return null
  return {
    folder,
    stem: match[1] ?? '',
    extension: (match[3] ?? '').toLowerCase(),
    number: Number.parseInt(match[2] ?? '', 10),
  }
}

type IndexLine = { text: string; files: number }

const singleLineOf = (entry: SkillFileEntry): IndexLine => ({
  text: `${entry.path} (${entry.kind}, ${skillFileSizeOf(entry.sizeBytes)})`,
  files: 1,
})

type CollapsedRun = {
  kind: ESkillFileKind
  members: readonly SkillFileEntry[]
  last: SkillFileEntry
  lastName: NumberedName
  sizeBytes: number
}

const collapsedLineOf = (run: CollapsedRun): IndexLine => {
  const first = run.members[0] ?? run.last
  const count = run.members.length
  const lastPath = run.last.path.slice(run.last.path.lastIndexOf('/') + 1)
  return {
    text: `${first.path} … ${lastPath} (${count} ${labelOf({ kind: run.kind, count })}, ${skillFileSizeOf(run.sizeBytes)} total)`,
    files: count,
  }
}

const runExtends = (args: { run: CollapsedRun; entry: SkillFileEntry }): NumberedName | null => {
  if (args.entry.kind !== args.run.kind) return null
  const name = numberedNameOf(args.entry.path)
  if (name === null) return null
  const last = args.run.lastName
  if (name.folder !== last.folder || name.stem !== last.stem || name.extension !== last.extension)
    return null
  return name.number === last.number + 1 ? name : null
}

export const skillFileIndexLinesOf = (
  files: readonly SkillFileEntry[],
): { lines: readonly string[]; elidedFiles: number } => {
  const sorted = [...files].sort(byPath)
  const indexLines: IndexLine[] = []
  let active: CollapsedRun | null = null

  const flush = (): void => {
    if (active === null) return
    const run = active
    if (run.members.length >= COLLAPSED_RUN_MIN) indexLines.push(collapsedLineOf(run))
    else indexLines.push(...run.members.map(singleLineOf))
    active = null
  }

  for (const entry of sorted) {
    if (active !== null) {
      const name = runExtends({ run: active, entry })
      if (name !== null) {
        active = {
          kind: active.kind,
          members: [...active.members, entry],
          last: entry,
          lastName: name,
          sizeBytes: active.sizeBytes + entry.sizeBytes,
        }
        continue
      }
    }
    flush()
    const name = numberedNameOf(entry.path)
    if (name === null) {
      indexLines.push(singleLineOf(entry))
      continue
    }
    active = {
      kind: entry.kind,
      members: [entry],
      last: entry,
      lastName: name,
      sizeBytes: entry.sizeBytes,
    }
  }
  flush()

  const kept = indexLines.slice(0, SKILL_INDEX_MAX_LINES)
  const elidedFiles = indexLines
    .slice(SKILL_INDEX_MAX_LINES)
    .reduce((total, line) => total + line.files, 0)
  return { lines: kept.map((line) => line.text), elidedFiles }
}
