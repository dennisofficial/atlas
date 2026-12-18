import { describe, expect, it } from 'bun:test'

import { EContextRestoreOutcome } from '../context-restore-gate'
import { fakeFs, putFile, rig, ROOT, rowsOf, SESSION, settle, until } from './context-mirror-rig'
import {
  FILES,
  gateOf,
  isOpen,
  REPLACED_AT,
  replaced,
  textAt,
  type ContextRig,
} from './context-restore-gate.fixture'

const pathsOf = async (context: ContextRig) =>
  (await rowsOf({ plane: context.plane })).map((row) => row.path).sort()

describe('ContextRestoreGate after a replace', () => {
  it('restores every file before the mirror starts, and the rows survive', async () => {
    const context = await rig({})
    await replaced(context)
    const gate = gateOf({ context })

    expect(await isOpen(gate)).toBe(false)
    expect(await gate.restore()).toBe(EContextRestoreOutcome.Restored)
    await gate.opened()
    context.mirror.start()
    await until(() => context.fs.scans > 0)
    await context.mirror.rescanNow()

    expect(await pathsOf(context)).toEqual(Object.keys(FILES).sort())
    for (const [path, text] of Object.entries(FILES)) {
      expect(textAt({ context, path })).toBe(text)
    }
    expect(await context.plane.readContextRestorePending({ sessionId: SESSION })).toBeUndefined()
    await context.mirror.stop()
  })

  it('does no restore work once the marker is consumed', async () => {
    const context = await rig({})
    await replaced(context)
    await gateOf({ context }).restore()
    const fetched = context.fs.fetches.length

    const next = gateOf({ context })
    expect(await next.restore()).toBe(EContextRestoreOutcome.Nothing)
    expect(await isOpen(next)).toBe(true)
    expect(context.fs.fetches).toHaveLength(fetched)
  })

  it('keeps a file already on the new pod', async () => {
    const fs = fakeFs()
    putFile({ fs, path: 'plan.md', text: 'written on the new pod' })
    const context = await rig({ fs })
    await replaced(context)

    expect(await gateOf({ context }).restore()).toBe(EContextRestoreOutcome.Restored)

    expect(textAt({ context, path: 'plan.md' })).toBe('written on the new pod')
    expect(textAt({ context, path: 'sections/01-auth.md' })).toBe('the auth section')
  })

  it('lets the next holder finish a restore the first one was killed in', async () => {
    const context = await rig({})
    await replaced(context)
    const killed = gateOf({ context, stopped: () => context.fs.fetches.length >= 1 })

    expect(await killed.restore()).toBe(EContextRestoreOutcome.Incomplete)
    expect(await isOpen(killed)).toBe(false)
    expect(await context.plane.readContextRestorePending({ sessionId: SESSION })).toBe(REPLACED_AT)

    const next = gateOf({ context })
    expect(await next.restore()).toBe(EContextRestoreOutcome.Restored)
    expect(await gateOf({ context }).restore()).toBe(EContextRestoreOutcome.Nothing)

    const fetchedPaths = context.fs.fetches.map((path) => path.slice(ROOT.length + 1))
    expect(new Set(fetchedPaths)).toEqual(new Set(Object.keys(FILES)))
    for (const [path, text] of Object.entries(FILES)) {
      expect(textAt({ context, path })).toBe(text)
    }
    expect(await pathsOf(context)).toEqual(Object.keys(FILES).sort())
  })

  it('keeps the marker and the gate shut when a file cannot be fetched', async () => {
    const context = await rig({})
    await replaced(context)
    context.fs.download = async () => null
    const gate = gateOf({ context })

    expect(await gate.restore()).toBe(EContextRestoreOutcome.Incomplete)
    expect(await isOpen(gate)).toBe(false)
    expect(await context.plane.readContextRestorePending({ sessionId: SESSION })).toBe(REPLACED_AT)
    expect(await pathsOf(context)).toEqual(Object.keys(FILES).sort())
  })

  it('opens at once when no restore is pending', async () => {
    const context = await rig({})
    expect(await isOpen(gateOf({ context }))).toBe(true)
  })

  it('settles only after the restore running now has finished', async () => {
    const context = await rig({})
    await replaced(context)
    const download = context.fs.download
    if (download === undefined) throw new Error('the rig has no download')
    let release!: () => void
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    let blocking = true
    context.fs.download = async (url) => {
      if (blocking) {
        blocking = false
        await held
      }
      return download(url)
    }
    const gate = gateOf({ context })
    const restoring = gate.restore()
    let settled = false
    void gate.untilSettled().then(() => {
      settled = true
    })

    await until(() => context.fs.fetches.length > 0)
    await settle(10)
    expect(settled).toBe(false)

    release()
    expect(await restoring).toBe(EContextRestoreOutcome.Restored)
    await until(() => settled)
  })

  it('settles quietly when the restore running now fails', async () => {
    const context = await rig({})
    await replaced(context)
    context.plane.listContextFiles = async () => {
      throw new Error('the plane is down')
    }
    const gate = gateOf({ context })
    const restoring = gate.restore().then(
      () => 'restored',
      () => 'failed',
    )

    await gate.untilSettled()
    expect(await restoring).toBe('failed')
  })

  it('settles at once when no restore is running', async () => {
    const context = await rig({})

    await gateOf({ context }).untilSettled()
    expect(await rowsOf({ plane: context.plane })).toHaveLength(0)
  })
})
