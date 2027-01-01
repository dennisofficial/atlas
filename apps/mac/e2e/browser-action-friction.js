import { refOf, sleep, valueOf } from './browser-action-support.js'

export const runFrictionChecks = async ({ url, webContents, runOne }) => {
  await runOne({ action: 'navigate', url })
  webContents.focus()
  await sleep(150)
  const hanging = await runOne({ action: 'wait', networkIdle: true, timeoutMs: 8000 })
  const snapshot = await runOne({ action: 'snapshot' })
  const behind = refOf(snapshot.message, 'button "Behind" @(e\\d+)')
  const veiled = refOf(snapshot.message, 'button "Veiled" @(e\\d+)')
  const country = refOf(snapshot.message, 'combobox "Country" @(e\\d+)')
  const native = await runOne({ action: 'click', role: 'option', name: 'Canada' })
  const inline = await runOne({ action: 'click', role: 'option', name: 'Olives' })
  const toppings = await valueOf(webContents, 'document.getElementById("toppings").value')
  const veil = await runOne({ action: 'click', ref: veiled })
  const opened = await runOne({ action: 'click', role: 'button', name: 'Choose account' })
  const listed = await runOne({ action: 'snapshot' })
  const listbox = refOf(listed.message, 'listbox "Accounts" @(e\\d+)')
  const covered = await runOne({ action: 'click', ref: behind })
  const picked = await runOne({ action: 'click', role: 'option', name: 'someone@example.com' })
  const account = await valueOf(webContents, 'window.picked ?? ""')
  await runOne({ action: 'click', role: 'button', name: 'Start chatter' })
  const busy = await runOne({ action: 'wait', networkIdle: true, timeoutMs: 1500 })
  return {
    hanging,
    behind,
    veiled,
    country,
    native,
    inline,
    toppings,
    veil,
    opened,
    listed: listed.message,
    listbox,
    covered,
    picked,
    account,
    busy,
  }
}
