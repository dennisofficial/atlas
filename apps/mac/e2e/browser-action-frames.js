import { sleep } from './browser-action-support.js'

const refInside = (message, frameTitle, pattern) => {
  const lines = message.split('\n')
  const start = lines.findIndex((line) => line.includes(`iframe "${frameTitle}" @e`))
  if (start < 0) throw new Error(`snapshot did not list iframe "${frameTitle}"`)
  for (const line of lines.slice(start + 1)) {
    const match = new RegExp(pattern).exec(line)
    if (match !== null) return match[1]
  }
  throw new Error(`snapshot did not list ${pattern} inside "${frameTitle}"`)
}

const buttonRef = (message, frameTitle, label) =>
  refInside(message, frameTitle, `button "${label}" @(e\\d+)`)

const fieldRef = (message, frameTitle) =>
  refInside(message, frameTitle, 'textbox "Frame field" @(e\\d+)')

const staleMessage = (ref) => `Ref ${ref} is no longer on the page. Take a new snapshot.`

export const runFrameChecks = async ({ webContents, runOne, nextUrl }) => {
  webContents.focus()
  await sleep(150)
  const first = await runOne({ action: 'snapshot' })
  const second = await runOne({ action: 'snapshot' })
  const sameButton = buttonRef(first.message, 'Same frame', 'Same action')
  const crossButton = buttonRef(first.message, 'Cross frame', 'Cross action')
  const sameAgain = buttonRef(second.message, 'Same frame', 'Same action')
  const crossAgain = buttonRef(second.message, 'Cross frame', 'Cross action')
  const sameField = fieldRef(first.message, 'Same frame')
  const crossField = fieldRef(first.message, 'Cross frame')

  const sameClick = await runOne({ action: 'click', ref: sameButton })
  await sleep(120)
  const sameAfter = await runOne({ action: 'snapshot' })
  const crossClick = await runOne({ action: 'click', ref: crossButton })
  await sleep(120)
  const crossAfter = await runOne({ action: 'snapshot' })

  const sameFill = await runOne({ action: 'fill', ref: sameField, text: 'same words' })
  const crossFill = await runOne({ action: 'fill', ref: crossField, text: 'cross words' })
  const crossType = await runOne({ action: 'type', text: '!' })

  webContents.debugger.detach()
  const detached = webContents.debugger.isAttached()
  const recovered = await runOne({ action: 'snapshot' })
  const recoveredButton = buttonRef(recovered.message, 'Same frame', 'Same clicked 1')
  const recoveredClick = await runOne({ action: 'click', ref: recoveredButton })

  await runOne({ action: 'navigate', url: nextUrl })
  const stale = await runOne({ action: 'click', ref: sameButton })

  return {
    snapshot: first.message,
    sameButton,
    crossButton,
    sameField,
    crossField,
    stable:
      sameButton === sameAgain && crossButton === crossAgain && first.message === second.message,
    sameClick: { ok: sameClick.ok, message: sameClick.message },
    crossClick: { ok: crossClick.ok, message: crossClick.message },
    sameAfterHasClick: sameAfter.message.includes('button "Same clicked 1"'),
    crossAfterHasClick: crossAfter.message.includes('button "Cross clicked 1"'),
    sameFill: { ok: sameFill.ok, message: sameFill.message },
    crossFill: { ok: crossFill.ok, message: crossFill.message },
    crossType: { ok: crossType.ok, message: crossType.message },
    detached,
    recovered: {
      ok: recovered.ok,
      hasFrame: recovered.message.includes('iframe "Same frame" @e'),
      click: { ok: recoveredClick.ok, message: recoveredClick.message },
    },
    stale: { ok: stale.ok, message: stale.message },
    staleExpected: staleMessage(sameButton),
  }
}
