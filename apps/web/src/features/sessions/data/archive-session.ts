export async function archiveSessionWithBrowser<T>(args: {
  sessionId: string
  archived: boolean
  archive: () => Promise<T>
  closeBrowser: (args: { sessionId: string }) => Promise<boolean>
}): Promise<T> {
  const result = await args.archive()
  if (args.archived) await args.closeBrowser({ sessionId: args.sessionId })
  return result
}
