import { waitUntil } from './browser-action-support.js'

export const runFrameDialogChecks = async ({ webContents, call, clickRun, refs }) => {
  const alert = await clickRun(call, refs.frameAlert)
  const confirm = await clickRun(call, refs.frameConfirm)
  const blocked = await call({ action: 'snapshot' })
  const answered = await call({ action: 'dialog', accept: false })
  return {
    alert: { ok: alert.ok, message: alert.message, elapsedMs: alert.elapsedMs },
    confirm: { ok: confirm.ok, message: confirm.message },
    blocked: { ok: blocked.ok, message: blocked.message },
    answered: { ok: answered.ok, message: answered.message },
    outcome: await waitUntil({
      webContents,
      script: 'window.frameDialog ?? null',
      accept: (value) => value !== null,
    }),
  }
}
