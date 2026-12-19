import { refOf, sleep, valueOf } from './browser-action-support.js'

export const runFormChecks = async ({ url, webContents, runOne }) => {
  await runOne({ action: 'navigate', url })
  webContents.focus()
  await sleep(150)
  const snapshot = await runOne({ action: 'snapshot' })
  const business = refOf(snapshot.message, 'combobox "Business Type" @(e\\d+)')
  const country = refOf(snapshot.message, 'combobox "Country" @(e\\d+)')
  const next = refOf(snapshot.message, 'button "Next" @(e\\d+)')
  const scoped = await runOne({ action: 'snapshot', ref: country })
  const guessed = await runOne({ action: 'select', ref: business, text: 'self-employed' })
  const ambiguous = await runOne({ action: 'select', ref: business, text: 'babysitting' })
  const partial = await runOne({ action: 'select', ref: business, text: 'farming' })
  const businessValue = await valueOf(webContents, 'document.getElementById("business").value')
  const clicked = await runOne({ action: 'click', ref: next })
  return {
    snapshot: snapshot.message,
    scoped: scoped.message,
    business,
    country,
    guessed,
    ambiguous,
    partial,
    businessValue,
    clicked,
  }
}
