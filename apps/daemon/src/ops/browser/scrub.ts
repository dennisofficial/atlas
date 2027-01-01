export const withoutDebuggerUrls = (text: string): string =>
  text.replaceAll(/wss?:\/\/[^\s"']+/gu, '[debugger address]')
