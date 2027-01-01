import { httpUrlOf } from '@dltech/atlas-browser-engine'

import { pageUrlOf } from './browser-page-url.js'
import { sessionIdOfPane } from './pane-command.js'
import { partitionOfProfile } from './pane-profile.js'
import { tabIdOf } from './pane-state.js'
import { unlessAborted } from './sign-in-abort.js'
import { CONSENT, askSignInConsent } from './sign-in-consent.js'
import { openCookieJar } from './sign-in-jar.js'
import { cookiesInSites } from './sign-in-match.js'
import { replaceSignIns } from './sign-in-replace.js'
import { COOKIES_LEFT } from './sign-in-rollback.js'
import { hostInSites, siteListOf } from './sign-in-sites.js'

export const SIGN_IN_BUDGET_MS = 50_000

const FILE_VERSION = 1

const MAX_FILE_BYTES = 6 * 1024 * 1024

const CANCELLED = 'The browser action was cancelled'

const OUT_OF_TIME = 'The Mac ran out of time for this sign-in request'

const NOT_APPLIED = 'Could not apply the sign-ins on this Mac'

const UNSTABLE =
  'The cookies of these sites did not stay as the file has them, so an open page may be changing them'

const LEFT_ENDINGS = {
  [COOKIES_LEFT.Untouched]: '. Nothing was changed.',
  [COOKIES_LEFT.Restored]: '. The cookies from before were restored.',
  [COOKIES_LEFT.RestoredAroundChanges]:
    '. The cookies from before were restored, except ones the site changed in the meantime.',
  [COOKIES_LEFT.Mixed]:
    ', and the cookies from before could not all be restored. Tell the operator to check these sites.',
  [COOKIES_LEFT.Unknown]:
    ', and a cookie change did not finish, so the state of these cookies is not known. Tell the operator to check these sites.',
}

const BAD_SITES = 'Use host names such as stripe.com, not a public suffix or an IP address.'

const BAD_FILE = 'That is not a sign-in file this Mac can apply'

const NO_PROFILE =
  "Open this session's Browser pane once on this Mac so Atlas knows which browser profile it uses, then try again."

const BUSY = 'Another sign-in request is already waiting on this Mac'

const CONSENT_FAILURES = {
  [CONSENT.Refused]: 'The operator did not allow it. Nothing was changed.',
  [CONSENT.Unanswered]:
    'Nobody answered the question on the Mac in time. Nothing was changed. Ask the operator to be at the Mac, then try again.',
  [CONSENT.Hidden]:
    'The Atlas window is not on screen on the Mac, so the operator could not be asked. Nothing was changed. Ask the operator to bring Atlas to the front, then try again.',
}

const failureOf = (message) => ({ ok: false, message })

const copyQuestionOf = ({ sessionId, sites, profile }) => ({
  message: `Copy your sign-ins for ${sites.join(', ')} to a cloud sandbox?`,
  detail: `Session ${sessionId} wants to copy the cookies of these sites and their subdomains from the “${profile.name}” browser profile on this Mac into a file in its cloud sandbox. Anyone who reads that file can act as you on these sites.`,
})

const replacementOf = (count) =>
  count === 0
    ? 'an empty file from its cloud sandbox, which signs you out there'
    : `${count} ${count === 1 ? 'cookie' : 'cookies'} from a file in its cloud sandbox`

const applyQuestionOf = ({ sessionId, sites, profile, count }) => ({
  message: `Replace your sign-ins for ${sites.join(', ')} on this Mac?`,
  detail: `Session ${sessionId} wants to replace the cookies of these sites and their subdomains in the “${profile.name}” browser profile on this Mac with ${replacementOf(count)}. Open tabs on these sites reload.`,
})

const textFields = ['name', 'value', 'domain', 'path']

const signInsOf = (file) => {
  if (file?.version !== FILE_VERSION || !Array.isArray(file.cookies)) return undefined
  const sites = siteListOf(file.sites)
  if (sites === undefined) return undefined
  const belongs = (cookie) =>
    textFields.every((field) => typeof cookie?.[field] === 'string') &&
    hostInSites({ host: cookie.domain, sites })
  return file.cookies.every(belongs) ? { sites, cookies: file.cookies } : undefined
}

const liveEntriesOf = (panes) =>
  panes.ids().flatMap((id) => {
    const sessionId = sessionIdOfPane(id)
    if (sessionId === undefined) return []
    const target = panes.targetOf({ sessionId, tabId: tabIdOf(id) })
    return target === undefined ? [] : [target.entry]
  })

const liveProfileOf = ({ panes, sessionId }) =>
  liveEntriesOf(panes).find((entry) => sessionIdOfPane(entry.id) === sessionId)?.profileId

const reloadEntry = ({ panes, entry }) => {
  try {
    panes.apply({ kind: 'reload', id: entry.id })
  } catch {
    return
  }
}

const reloadTabs = ({ panes, profileId, sites }) => {
  for (const entry of liveEntriesOf(panes)) {
    if (entry.profileId !== profileId) continue
    const url = pageUrlOf(entry.pane.view.webContents)
    if (url === undefined || httpUrlOf(url.href) === undefined) continue
    if (hostInSites({ host: url.hostname, sites })) reloadEntry({ panes, entry })
  }
}

export function createSignInCall({
  dialog,
  createCookiePage,
  profileOf,
  prepareProfile,
  panes,
  windowNow,
  takenOver,
  consentTimeoutMs,
  budgetMs = SIGN_IN_BUDGET_MS,
  rollbackMs,
  now = Date.now,
}) {
  let busy = false

  const profileFor = (sessionId) =>
    profileOf({ sessionId, liveProfileId: liveProfileOf({ panes, sessionId }) })

  const ask = ({ question, signal }) =>
    askSignInConsent({
      dialog,
      win: windowNow(),
      ...question,
      signal,
      timeoutMs: consentTimeoutMs,
    })

  const withJar = async ({ profile, signal, use }) => {
    const partition = partitionOfProfile(profile.id)
    prepareProfile({ profileId: profile.id, partition })
    const jar = await openCookieJar({ createCookiePage, partition, signal })
    try {
      return await use(jar)
    } finally {
      jar.close()
    }
  }

  const consentFailureOf = ({ consent, stoppedBy }) =>
    failureOf(consent === CONSENT.Cancelled ? stoppedBy() : CONSENT_FAILURES[consent])

  const copy = async ({ sessionId, input, signal, stoppedBy }) => {
    const sites = siteListOf(input.sites)
    if (sites === undefined) return failureOf(BAD_SITES)
    const profile = profileFor(sessionId)
    if (profile === undefined) return failureOf(NO_PROFILE)
    const consent = await ask({ question: copyQuestionOf({ sessionId, sites, profile }), signal })
    if (consent !== CONSENT.Allowed) return consentFailureOf({ consent, stoppedBy })
    const cookies = await withJar({
      profile,
      signal,
      use: (jar) => unlessAborted({ signal, work: () => cookiesInSites({ jar, sites }) }),
    })
    const signIns = {
      version: FILE_VERSION,
      copiedAt: new Date(now()).toISOString(),
      profileId: profile.id,
      sites,
      cookies,
    }
    if (Buffer.byteLength(JSON.stringify(signIns)) > MAX_FILE_BYTES) {
      return failureOf('These sites hold too many cookies to copy at once. Copy fewer sites.')
    }
    if (signal.aborted) return failureOf(stoppedBy())
    return { ok: true, message: `Copied sign-ins for ${sites.join(', ')}`, signIns }
  }

  const apply = async ({ sessionId, file, signal, stoppedBy }) => {
    const signIns = signInsOf(file)
    if (signIns === undefined) return failureOf(BAD_FILE)
    const { sites, cookies } = signIns
    const profile = profileFor(sessionId)
    if (profile === undefined) return failureOf(NO_PROFILE)
    const question = applyQuestionOf({ sessionId, sites, profile, count: cookies.length })
    const consent = await ask({ question, signal })
    if (consent !== CONSENT.Allowed) return consentFailureOf({ consent, stoppedBy })
    const replaced = await withJar({
      profile,
      signal,
      use: (jar) => replaceSignIns({ jar, sites, cookies, now, signal, rollbackMs }),
    })
    if (!replaced.ok) {
      const why = signal.aborted ? stoppedBy() : replaced.unstable ? UNSTABLE : NOT_APPLIED
      return failureOf(`${why}${LEFT_ENDINGS[replaced.left]}`)
    }
    reloadTabs({ panes, profileId: profile.id, sites })
    return { ok: true, message: `Applied sign-ins for ${sites.join(', ')}` }
  }

  return async ({ request, signal: cancelled, reasonNow = () => undefined }) => {
    const { sessionId, input, signIns: file } = request
    const taken = takenOver(sessionId)
    if (taken !== undefined) return failureOf(taken)
    if (busy) return failureOf(BUSY)
    busy = true
    const deadline = new AbortController()
    const timer = setTimeout(() => deadline.abort(), budgetMs)
    const signal = AbortSignal.any([cancelled, deadline.signal])
    const stoppedBy = () => (cancelled.aborted ? (reasonNow() ?? CANCELLED) : OUT_OF_TIME)
    try {
      return input.action === 'copySignIns'
        ? await copy({ sessionId, input, signal, stoppedBy })
        : await apply({ sessionId, file, signal, stoppedBy })
    } catch {
      if (input.action === 'copySignIns') {
        return failureOf(signal.aborted ? stoppedBy() : 'Could not read the cookies on this Mac.')
      }
      return failureOf(
        signal.aborted
          ? `${stoppedBy()}${LEFT_ENDINGS[COOKIES_LEFT.Untouched]}`
          : 'Could not change the cookies on this Mac. Nothing was changed.',
      )
    } finally {
      clearTimeout(timer)
      busy = false
    }
  }
}
