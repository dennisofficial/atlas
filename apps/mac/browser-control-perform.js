const throttlingOf = (webContents) =>
  typeof webContents.getBackgroundThrottling === 'function'
    ? webContents.getBackgroundThrottling()
    : true

export const createPerform =
  ({ run }) =>
  async ({ webContents, presented, input, signal, onPointer }) => {
    if (presented) return run({ webContents, input, signal, onPointer, animate: true })
    const restore = throttlingOf(webContents)
    webContents.setBackgroundThrottling?.(false)
    try {
      return await run({ webContents, input, signal, animate: false })
    } finally {
      webContents.setBackgroundThrottling?.(restore)
    }
  }
