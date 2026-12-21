import { expect } from 'bun:test'

export const expectToolReport = (tools) => {
  expect(tools.navigate.ok).toBe(true)
  expect(tools.navigate.message.startsWith('Now on Tool fixture — ')).toBe(true)
  for (const ref of Object.values(tools.refs)) expect(ref).toMatch(/^e\d+$/)

  expect(tools.diag.viaCall).toBe(1)
  expect(tools.diag.viaRunOne).toBe(2)

  expect(tools.right.ok).toBe(true)
  expect(
    tools.right.message.startsWith(`Right-clicked ${tools.refs.menu} (button "Menu box").`),
  ).toBe(true)
  expect(tools.right.message).toContain('menu opened')
  expect(tools.right.menu).toMatchObject({ button: 2 })

  expect(tools.dbl.ok).toBe(true)
  expect(tools.dbl.message.startsWith(`Double-clicked ${tools.refs.dbl} (button "Double").`)).toBe(
    true,
  )
  expect(tools.dbl.clicks).toBe(1)

  expect(tools.selectAll.ok).toBe(true)
  expect(tools.selectAll.selection).toEqual({ start: 0, end: 6, length: 6 })
  expect(tools.meta.last).toMatchObject({ key: 'a', meta: true })
  expect(tools.shiftTab.active).toBe('before')
  expect(tools.shiftTab.last).toMatchObject({ key: 'Tab', shift: true })

  expect(tools.drag.ok).toBe(true)
  expect(tools.drag.message.startsWith(`Dragged ${tools.refs.slider}`)).toBe(true)
  expect(tools.drag.value).toBeGreaterThan(0)
  expect(tools.html5.ok).toBe(true)
  expect(tools.html5.dropped).toBe(true)
  expect(tools.html5.text).toBe('dropped card')
  expect(tools.html5.message).toContain('dropped card')

  expect(tools.wait.text.ok).toBe(true)
  expect(tools.wait.text.message).toMatch(/^Waited \d+ ms for text "Arrived later"\./)
  expect(tools.wait.gone.ok).toBe(true)
  expect(tools.wait.gone.message).toMatch(
    new RegExp(`^Waited \\d+ ms for ${tools.refs.removable} to leave\\.`),
  )
  expect(tools.wait.url.ok).toBe(true)
  expect(tools.wait.timeout).toEqual({
    ok: false,
    message: 'Timed out after 300 ms waiting for text "Never appears".',
  })

  expect(tools.eval.ok).toBe(true)
  expect(tools.eval.message).toContain('"title":"Tool fixture"')

  expect(tools.observe.message).toContain('Console errors:')
  expect(tools.observe.message).toContain('- [error] boom from the page')
  expect(tools.observe.console).toContain('boom from the page')
  expect(tools.network.message).toContain('404')
  expect(tools.network.message).toContain('/missing')

  expect(tools.dialogs.alert.ok).toBe(true)
  expect(tools.dialogs.alert.message).toContain('An alert said: "Hello alert"')
  expect(tools.dialogs.alert.elapsedMs).toBeLessThan(5000)
  expect(tools.dialogs.confirm.message).toBe(
    'A confirm dialog is open: "Proceed?". Answer it with dialog.',
  )
  expect(tools.dialogs.confirm.elapsedMs).toBeLessThan(5000)
  expect(tools.dialogs.blocked).toEqual({
    ok: false,
    message: 'A confirm dialog is open: "Proceed?". Answer it with dialog.',
  })
  expect(tools.dialogs.dismissed.message).toBe('Dismissed the confirm dialog.')
  expect(tools.dialogs.afterDismiss).toEqual({ ok: true, outcome: 'dismissed' })
  expect(tools.dialogs.accepted.message).toBe('Accepted the confirm dialog.')
  expect(tools.dialogs.accepted.outcome).toBe('confirmed')
  expect(tools.dialogs.prompt.message).toContain('prompt() is not supported')
  expect(tools.dialogs.promptDialog).toEqual({ ok: false, message: 'No dialog is open.' })

  expect(tools.frameDialogs.alert.ok).toBe(true)
  expect(tools.frameDialogs.alert.message).toContain('An alert said: "Frame alert said"')
  expect(tools.frameDialogs.alert.elapsedMs).toBeLessThan(5000)
  expect(tools.frameDialogs.confirm).toEqual({
    ok: false,
    message: 'A confirm dialog is open: "Frame confirm?". Answer it with dialog.',
  })
  expect(tools.frameDialogs.blocked).toEqual({
    ok: false,
    message: 'A confirm dialog is open: "Frame confirm?". Answer it with dialog.',
  })
  expect(tools.frameDialogs.answered.message).toBe('Dismissed the confirm dialog.')
  expect(tools.frameDialogs.outcome).toBe(false)

  expect(tools.upload.message.startsWith(`Uploaded a.txt to ${tools.refs.file}.`)).toBe(true)
  expect(tools.upload.files).toEqual(['a.txt:5'])
  expect(tools.upload.frame.ok).toBe(true)
  expect(tools.upload.frame.message.startsWith(`Uploaded b.txt to ${tools.refs.frameFile}.`)).toBe(
    true,
  )
  expect(tools.upload.frame.files).toEqual(['b.txt:2'])

  expect(tools.batch.ok).toBe(true)
  expect(
    tools.batch.message.startsWith(`1. Clicked ${tools.refs.counter} (button "Counter").`),
  ).toBe(true)
  expect(tools.batch.message).toContain('\n2. Clicked ')
  expect(tools.batch.delta).toBe(2)
  expect(tools.batchFailure.ok).toBe(false)
  expect(tools.batchFailure.message).toBe(
    [
      `1. Clicked ${tools.refs.counter} (button "Counter").`,
      'Step 2 failed: Ref e99999 is no longer on the page. Take a new snapshot.',
    ].join('\n'),
  )

  expect(tools.download.message).toContain('Downloads:')
  expect(tools.download.message).toMatch(/- Download(ed| started:) report\.csv/)

  expect(tools.history.back.ok).toBe(true)
  expect(tools.history.back.message.startsWith('Now on Large page — ')).toBe(true)
  expect(tools.history.forward.ok).toBe(true)
  expect(tools.history.forward.message.startsWith('Now on Tool fixture — ')).toBe(true)
  expect(tools.history.reload.ok).toBe(true)
  expect(tools.history.reload.message.startsWith('Now on Tool fixture — ')).toBe(true)

  expect(tools.close).toEqual({ ok: true, message: 'Closed the tab (127.0.0.1).' })
}
