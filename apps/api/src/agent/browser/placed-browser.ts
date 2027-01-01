import { EBrowserAction, EBrowserPlace } from '@dltech/atlas-protocol/mac-link'

import { browserRouteOf, EBrowserRoute } from './browser-place'
import type { BrowserActor, BrowserRunArgs, BrowserRunResult, SandboxActor } from './browser-port'

export const MAC_FALLBACK_REACH_MS = 8_000

export const SANDBOX_FALLBACK_NOTICE =
  "Note: the Mac was not available, so this opened in the sandbox browser, which is signed out: the operator's sign-ins are only on the Mac."

export const SANDBOX_UNAVAILABLE_MESSAGE =
  'this session has no sandbox browser, so nothing was run there. Use open without a place to use the Mac.'

const MAC_AWAY = 'the Mac is not available, so its tabs are not listed.'

const NO_SANDBOX_TAB = 'no tab is open.'

type Places = { mac: BrowserActor; sandbox: SandboxActor }

const placed = ({
  result,
  place,
}: {
  result: BrowserRunResult
  place: EBrowserPlace
}): BrowserRunResult => {
  const { unreached: _unreached, ...reached } = result
  return { ...reached, place }
}

const onMacAlone = async ({
  mac,
  run,
}: {
  mac: BrowserActor
  run: BrowserRunArgs
}): Promise<BrowserRunResult> => {
  const { unreached: _unreached, ...result } = await mac.run(run)
  return result
}

const sandboxOnly = async ({
  mac,
  sandbox,
  run,
}: Places & { run: BrowserRunArgs }): Promise<BrowserRunResult> => {
  if (await sandbox.isAvailable(run))
    return placed({ result: await sandbox.run(run), place: EBrowserPlace.Sandbox })
  const opensLocalAddress =
    run.input.action === EBrowserAction.Open && run.input.place === undefined
  if (opensLocalAddress) return onMacAlone({ mac, run })
  return { ok: false, message: SANDBOX_UNAVAILABLE_MESSAGE, place: EBrowserPlace.Sandbox }
}

const macThenSandbox = async ({
  mac,
  sandbox,
  run,
}: Places & { run: BrowserRunArgs }): Promise<BrowserRunResult> => {
  if (!(await sandbox.isAvailable(run))) return onMacAlone({ mac, run })
  const first = await mac.run({ ...run, reachWithinMs: MAC_FALLBACK_REACH_MS })
  if (first.unreached !== true) return placed({ result: first, place: EBrowserPlace.Mac })
  const second = await sandbox.run(run)
  return {
    ...placed({ result: second, place: EBrowserPlace.Sandbox }),
    notice: SANDBOX_FALLBACK_NOTICE,
  }
}

const sandboxLineOf = ({
  sandbox,
  macAway,
}: {
  sandbox: BrowserRunResult
  macAway: boolean
}): readonly string[] => {
  if (sandbox.message !== '') return [`In the sandbox: ${sandbox.message}`]
  return macAway ? [`In the sandbox: ${NO_SANDBOX_TAB}`] : []
}

const bothTabLists = async ({
  mac,
  sandbox,
  run,
}: Places & { run: BrowserRunArgs }): Promise<BrowserRunResult> => {
  if (!(await sandbox.isAvailable(run))) return onMacAlone({ mac, run })
  const [fromMac, fromSandbox] = await Promise.all([
    mac.run({ ...run, reachWithinMs: MAC_FALLBACK_REACH_MS }),
    sandbox.run(run),
  ])
  const macAway = fromMac.unreached === true
  return {
    ok: fromMac.ok || fromSandbox.ok,
    message: [
      `On the Mac: ${macAway ? MAC_AWAY : fromMac.message}`,
      ...sandboxLineOf({ sandbox: fromSandbox, macAway }),
    ].join('\n'),
  }
}

export const placedBrowserOf = ({ mac, sandbox }: Places): BrowserActor => ({
  async run(run) {
    const route = browserRouteOf(run.input)
    if (route === EBrowserRoute.Both) return bothTabLists({ mac, sandbox, run })
    if (route === EBrowserRoute.Sandbox) return sandboxOnly({ mac, sandbox, run })
    if (route === EBrowserRoute.MacThenSandbox) return macThenSandbox({ mac, sandbox, run })
    return placed({ result: await mac.run(run), place: EBrowserPlace.Mac })
  },
})
