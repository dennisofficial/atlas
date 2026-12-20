import { BrowserActionError } from './browser-action-page.js'
import { answerDialog, cdpOf } from './browser-cdp.js'
import { eventLogOf } from './browser-cdp-events.js'

export const DIALOG_EXEMPT = new Set([
  'tabs',
  'dialog',
  'screenshot',
  'console',
  'network',
  'close',
])

export const NO_DIALOG_MESSAGE = 'No dialog is open.'

export const dialogLineOf = (dialog) =>
  `A ${dialog.type} dialog is open: "${dialog.message}". Answer it with dialog.`

export class DialogOpenError extends Error {
  constructor(line) {
    super(line)
    this.name = 'DialogOpenError'
    this.line = line
  }
}

const dialogOf = (params) => ({
  type: typeof params?.type === 'string' && params.type !== '' ? params.type : 'alert',
  message: typeof params?.message === 'string' ? params.message : '',
})

const guardOf = ({ webContents, log }) => {
  const alerts = []
  const waiters = new Set()
  let blocked
  const unsubscribe = log.subscribe(({ method, params }) => {
    if (method !== 'Page.javascriptDialogOpening') return
    const dialog = dialogOf(params)
    if (dialog.type === 'alert') {
      alerts.push(dialog.message)
      answerDialog({ webContents, accept: true }).catch(() => undefined)
      return
    }
    blocked = dialog
    for (const wake of [...waiters]) wake()
    waiters.clear()
  })
  const blockedLine = () => dialogLineOf(blocked)
  const race = (promise) =>
    new Promise((resolve, reject) => {
      let settled = false
      const finish = (settle, value) => {
        if (settled) return
        settled = true
        waiters.delete(onBlocked)
        settle(value)
      }
      const onBlocked = () => finish(reject, new DialogOpenError(blockedLine()))
      if (blocked !== undefined) {
        onBlocked()
        return
      }
      waiters.add(onBlocked)
      Promise.resolve(promise).then(
        (value) => finish(resolve, value),
        (error) => finish(reject, error),
      )
    })
  return {
    race,
    alerts: () => [...alerts],
    blocked: () => blocked,
    blockedLine,
    release: () => unsubscribe(),
  }
}

export const dialogGuardOf = async ({ webContents }) => {
  try {
    await cdpOf(webContents)
  } catch {}
  return guardOf({ webContents, log: eventLogOf({ webContents }) })
}

export const openDialogOf = ({ webContents }) => {
  const dialog = eventLogOf({ webContents }).dialog()
  if (dialog === null || dialog.open !== true) return undefined
  return dialog
}

export const answerDialogAction = async ({ webContents, input }) => {
  const log = eventLogOf({ webContents })
  const dialog = log.dialog()
  if (dialog === null || dialog.open !== true) throw new BrowserActionError(NO_DIALOG_MESSAGE)
  const accept = input?.accept === true
  const text = typeof input?.text === 'string' ? input.text : ''
  const answered = await answerDialog({ webContents, accept, text })
  if (answered !== true) throw new BrowserActionError('The dialog is no longer open')
  if (dialog.type === 'prompt' && accept && text !== '')
    return `Accepted the prompt dialog with "${text}".`
  return accept ? `Accepted the ${dialog.type} dialog.` : `Dismissed the ${dialog.type} dialog.`
}
