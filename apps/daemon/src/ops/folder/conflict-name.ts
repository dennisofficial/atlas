const OTHER_RUN = /^(.*)\.other-run-[0-9a-f]{8,32}(\.[^./]*)?$/

const splitOf = (path: string): { stem: string; extension: string } => {
  const nameAt = path.lastIndexOf('/') + 1
  const dotAt = path.lastIndexOf('.')
  if (dotAt <= nameAt) return { stem: path, extension: '' }
  return { stem: path.slice(0, dotAt), extension: path.slice(dotAt) }
}

export const otherRunPathOf = (args: { path: string; etag: string; length: number }): string => {
  const { stem, extension } = splitOf(args.path)
  return `${stem}.other-run-${args.etag.slice(0, args.length)}${extension}`
}

export const conflictOf = (path: string): { path: string; other: string } | null => {
  const match = OTHER_RUN.exec(path)
  if (match?.[1] === undefined) return null
  return { path: `${match[1]}${match[2] ?? ''}`, other: path }
}
