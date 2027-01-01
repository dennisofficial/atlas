export const pageUrlOf = (webContents) => {
  try {
    return new URL(webContents.getURL())
  } catch {
    return undefined
  }
}

export const hostOf = (webContents) => pageUrlOf(webContents)?.hostname ?? ''
