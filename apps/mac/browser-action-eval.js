import { BrowserActionError, throwIfCancelled } from './browser-action-page.js'
import { frameStateOf } from './browser-cdp-frames.js'
import { oneLine } from './browser-line.js'

export const EVAL_CAP = 6000

const cappedOf = (text) => (text.length > EVAL_CAP ? `${text.slice(0, EVAL_CAP)}…` : text)

const exceptionOf = (details) => {
  const description =
    details?.exception?.description ?? details?.exception?.value ?? details?.text ?? ''
  const text = oneLine(String(description).split('\n')[0])
  const line = Number(details?.lineNumber)
  const where = Number.isFinite(line) && line >= 0 ? ` at line ${line + 1}` : ''
  return `Eval threw: ${text === '' ? 'the page refused the script' : text}${where}`
}

const renderedOf = (result) => {
  if (result === undefined || result === null) return 'undefined'
  if (result.type === 'undefined') return 'undefined'
  if (result.type === 'string' && typeof result.value === 'string')
    return JSON.stringify(result.value)
  if (result.value === undefined) return result.description ?? result.type ?? 'undefined'
  try {
    return JSON.stringify(result.value) ?? String(result.value)
  } catch {
    return String(result.value)
  }
}

export const evalAction = async ({ webContents, input, signal }) => {
  throwIfCancelled(signal)
  const frameState = await frameStateOf({ webContents })
  const frame = frameState.frames.get(frameState.mainFrameId)
  if (frame === undefined) throw new BrowserActionError('The page could not be read')
  let answer
  try {
    answer = await frameState.cdp.send(
      'Runtime.evaluate',
      {
        expression: input.script,
        returnByValue: true,
        awaitPromise: true,
        userGesture: true,
      },
      frame.sessionId,
    )
  } catch (error) {
    if (error instanceof BrowserActionError) throw error
    throw new BrowserActionError('The page could not run the script')
  }
  throwIfCancelled(signal)
  const details = answer?.exceptionDetails
  if (details !== undefined && details !== null) throw new BrowserActionError(exceptionOf(details))
  return { message: `Eval returned: ${cappedOf(oneLine(renderedOf(answer?.result)))}` }
}
