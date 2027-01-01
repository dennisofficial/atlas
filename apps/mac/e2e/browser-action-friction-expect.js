import { expect } from 'bun:test'

export const expectFrictionReport = (friction) => {
  expect(friction.hanging.ok).toBe(true)
  expect(friction.hanging.message).toMatch(/^Waited \d+ ms for the network to go quiet\./)

  expect(friction.native).toEqual({
    ok: false,
    message: `That option is in a native select, so it cannot be clicked. Use select with ref ${friction.country} (combobox "Country") and text "Canada".`,
  })
  expect(friction.inline.ok).toBe(true)
  expect(friction.toppings).toBe('Olives')

  expect(friction.veil).toEqual({
    ok: false,
    message: `Ref ${friction.veiled} is covered by div#veil.backdrop. Close or use that element first.`,
  })

  expect(friction.opened.ok).toBe(true)
  expect(friction.opened.message).toMatch(/option "someone@example\.com" @e\d+/)
  expect(friction.listed).toMatch(/option "other@example\.com" @e\d+/)
  expect(friction.listed).toContain('- option "France" selected')
  expect(friction.covered).toEqual({
    ok: false,
    message: `Ref ${friction.behind} is covered by listbox "Accounts" @${friction.listbox}. Close or use that element first.`,
  })
  expect(friction.picked.ok).toBe(true)
  expect(friction.account).toBe('someone@example.com')

  expect(friction.busy.ok).toBe(true)
  expect(friction.busy.message).toMatch(
    /^Waited 1500 ms; the network was still busy: 127\.0\.0\.1:\d+\/beat\./,
  )
}
