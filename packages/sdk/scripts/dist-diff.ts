export type FileDigests = Readonly<Record<string, string>>

export function changedDistFiles(args: {
  published: FileDigests
  built: FileDigests
}): readonly string[] {
  const paths = new Set([...Object.keys(args.published), ...Object.keys(args.built)])
  return [...paths].filter((path) => args.published[path] !== args.built[path]).sort()
}
