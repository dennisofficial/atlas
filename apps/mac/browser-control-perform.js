const throttlingOf = (webContents) =>
  typeof webContents.getBackgroundThrottling === 'function'
    ? webContents.getBackgroundThrottling()
    : true

export const createPerform =
  ({ run }) =>
  async ({ webContents, presented, input, signal, onPointer, files, closeTab, budgetMs }) => {
    const args = { input, signal, files, closeTab, budgetMs }
    if (presented) return run({ webContents, ...args, onPointer, animate: true })
    const restore = throttlingOf(webContents)
    webContents.setBackgroundThrottling?.(false)
    try {
      return await run({ webContents, ...args, animate: false })
    } finally {
      webContents.setBackgroundThrottling?.(restore)
    }
  }
