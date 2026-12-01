export type UrlOpener = (uri: string) => Promise<unknown>
export type UrlResolver = () => Promise<string | undefined>

export function openFileUri(args: { uri: string | undefined; open: UrlOpener }): boolean {
  if (args.uri === undefined) return false
  args.open(args.uri).catch(() => undefined)
  return true
}

export async function openResolvedUri(args: {
  resolve: UrlResolver
  open: UrlOpener
}): Promise<boolean> {
  const uri = await args.resolve().catch(() => undefined)
  if (uri === undefined) return false
  args.open(uri).catch(() => undefined)
  return true
}
