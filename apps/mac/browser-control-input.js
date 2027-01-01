const ACTIONS = new Set([
  'snapshot',
  'inspect',
  'read',
  'screenshot',
  'navigate',
  'open',
  'click',
  'hover',
  'fill',
  'type',
  'select',
  'press',
  'scroll',
  'drag',
  'back',
  'forward',
  'reload',
  'close',
  'wait',
  'eval',
  'console',
  'network',
  'dialog',
  'upload',
  'batch',
  'copySignIns',
  'applySignIns',
])

export const SIGN_IN_ACTIONS = new Set(['copySignIns', 'applySignIns'])

export const httpUrlOf = (value) => {
  if (typeof value !== 'string') return undefined
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : undefined
  } catch {
    return undefined
  }
}

export const pageUrlOf = (webContents) => {
  try {
    return new URL(webContents.getURL())
  } catch {
    return undefined
  }
}

export const hostOf = (webContents) => pageUrlOf(webContents)?.hostname ?? ''

export const inputProblemOf = (input) => {
  if (typeof input !== 'object' || input === null) return 'The browser input is missing'
  const { action } = input
  if (action === 'tabs') return undefined
  if (typeof action !== 'string' || !ACTIONS.has(action))
    return 'That browser action is not supported'
  if (SIGN_IN_ACTIONS.has(action)) return undefined
  if (action === 'open') {
    return httpUrlOf(input.url) === undefined
      ? 'Atlas can only open an http or https page'
      : undefined
  }
  if (typeof input.tabId !== 'string' || input.tabId === '') return 'Choose a browser tab first'
  if (action === 'navigate' && httpUrlOf(input.url) === undefined) {
    return 'Atlas can only open an http or https page'
  }
  return undefined
}
