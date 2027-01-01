import { describe, expect, test } from 'bun:test'

import { signInFileSchema } from '@dltech/atlas-protocol/mac-link'

import { runElectron } from './run-electron.js'

const MAIN = `${import.meta.dirname}/sign-in-main.js`
const ENABLED = process.env.ATLAS_BROWSER_E2E === '1'

const RESTORED = 'Could not apply the sign-ins on this Mac. The cookies from before were restored.'

const UNSTABLE =
  'The cookies of these sites did not stay as the file has them, so an open page may be changing them. The cookies from before were restored.'

const comparable = (signIns) =>
  signIns.cookies.map((cookie) => JSON.stringify(cookie)).sort((a, b) => a.localeCompare(b))

describe.skipIf(!ENABLED)('native sign-in copy', () => {
  test('copies a live sign-in and puts it back after a sign-out', async () => {
    const result = await runElectron(MAIN)
    if (result.error !== undefined) throw new Error(result.error)

    expect(result.before).toBe('Signed in')
    expect(result.copy.ok).toBe(true)
    const signIns = signInFileSchema.parse(result.copy.signIns)
    const byName = new Map(signIns.cookies.map((cookie) => [cookie.name, cookie]))
    expect([...byName.keys()].sort()).toEqual(['__Host-csrf', 'chip', 'remember', 'sid'])
    expect(byName.get('sid')).toMatchObject({
      value: result.token,
      domain: 'shop.test',
      httpOnly: true,
      secure: true,
      sameSite: 'Lax',
    })
    expect(byName.get('sid').expires).toBeUndefined()
    expect(byName.get('__Host-csrf')).toMatchObject({ domain: 'shop.test', sameSite: 'Strict' })
    expect(byName.get('remember')).toMatchObject({ domain: '.shop.test', priority: 'High' })
    expect(byName.get('remember').expires).toBeGreaterThan(Date.now() / 1000)
    expect(byName.get('chip').partitionKey).toEqual({
      topLevelSite: 'https://partner.test',
      hasCrossSiteAncestor: true,
    })

    expect(result.signedOut).toBe('Signed out')
    expect(result.chipAfterSignOut).toBe(false)
    expect(result.apply).toEqual({ ok: true, message: 'Applied sign-ins for shop.test' })
    expect(result.reloadedTitle).toBe('Signed in')
    expect(result.signedInAgain).toBe('Signed in')
    expect(result.chipAfterApply).toBe(true)
    expect(result.otherKept).toBe(true)
    expect(comparable(result.restored)).toEqual(comparable(signIns))

    expect(result.rejected).toEqual({ ok: false, message: RESTORED })
    expect(result.dropped).toEqual({ ok: false, message: UNSTABLE })
    expect(comparable(result.afterRejected)).toEqual(comparable(signIns))
    expect(comparable(result.afterDropped)).toEqual(comparable(signIns))

    expect(result.cancelled).toEqual({
      ok: false,
      message: 'The browser action was cancelled. The cookies from before were restored.',
    })
    expect(comparable(result.afterCancelled)).toEqual(comparable(signIns))

    expect(result.signedInMidway).toEqual({
      ok: false,
      message:
        'The browser action was cancelled. The cookies from before were restored, except ones the site changed in the meantime.',
    })
    const midway = new Map(
      result.afterSignedInMidway.cookies.map((cookie) => [cookie.name, cookie.value]),
    )
    expect(midway.get('sid')).toBe(`fresh-${result.token}`)
    expect(midway.get('fresh')).toBe(result.token)
    const untouched = (cookies) => cookies.filter(({ name }) => !['sid', 'fresh'].includes(name))
    expect(comparable({ cookies: untouched(result.afterSignedInMidway.cookies) })).toEqual(
      comparable({ cookies: untouched(signIns.cookies) }),
    )
    expect(result.resetAfterSignIn.ok).toBe(true)

    expect(result.live).toEqual({ ok: false, message: UNSTABLE })
    const afterLive = result.afterLive.cookies.filter((cookie) => cookie.name !== 'live')
    expect(comparable({ cookies: afterLive })).toEqual(comparable(signIns))

    expect(result.emptied.ok).toBe(true)
    expect(result.afterEmptied.cookies).toEqual([])
    expect(result.appliedWithoutTab.ok).toBe(true)
    expect(comparable(result.copiedWithoutTab)).toEqual(comparable(signIns))
    expect(result.tabs).toBe(0)
    expect(result.otherWithoutTab).toBe(result.token)

    expect(result.refusedCopy.message).toContain('did not allow')
    expect(result.refusedApply.message).toContain('did not allow')
    expect(comparable(result.afterRefused)).toEqual(comparable(signIns))
    expect(result.hidden.message).toContain('not on screen')
    expect(result.askedWhileHidden).toBe(0)
    expect(result.cancelledQuestion).toEqual({
      ok: false,
      message: 'The browser action was cancelled',
    })
    expect(result.unanswered.message).toContain('Nobody answered')
    expect(result.asked.map((question) => question.message)).toEqual([
      'Copy your sign-ins for shop.test to a cloud sandbox?',
      'Replace your sign-ins for shop.test on this Mac?',
    ])
    for (const question of result.asked) {
      expect(question).toMatchObject({
        parented: true,
        buttons: ["Don't Allow", 'Allow'],
        defaultId: 0,
        cancelId: 0,
      })
    }
  }, 150_000)
})
