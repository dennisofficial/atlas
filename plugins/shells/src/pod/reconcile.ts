import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'
import { EShellRunStatus } from '@dltech/atlas-protocol'

import { lostShellsIn, OPEN_SHELLS_VIEW, type OpenShellsState } from '../core'
import { listShells } from './daemon'
import { recordShellEnding } from './ending'
import { settleLostExecs } from './lost-exec'
import { ELostShell, recordQuietShellEnding } from './quiet-ending'
import type { ShellPodState } from './state'

export const reconcileShells = async (args: {
  ctx: PluginPodContext
  state: ShellPodState
  lost?: ELostShell | undefined
}): Promise<void> => {
  const { ctx, state } = args
  const started = ctx.view<OpenShellsState>(OPEN_SHELLS_VIEW)
  const open = lostShellsIn(started)
  if (open.length === 0) return
  const execs = await settleLostExecs({ ctx, open: started })
  const listed = await listShells({ ctx })
  if (!listed.ok) {
    ctx.log(`shells: reconcile skipped, the sandbox did not answer: ${listed.reason}`)
    return
  }
  const running = new Map(listed.value.map((info) => [info.shellId, info]))
  for (const shell of open) {
    const info = running.get(shell.shellId)
    if (info === undefined) {
      if (execs.unsettled.has(shell.shellId)) continue
      const lost = execs.ended.has(shell.shellId)
        ? ELostShell.LinkLost
        : (args.lost ?? ELostShell.PodRestarted)
      await recordQuietShellEnding({ ctx, state, shell, lost })
      continue
    }
    if (info.status === EShellRunStatus.Running) {
      state.live.note(shell.shellId)
      continue
    }
    await recordShellEnding({
      ctx,
      state,
      frame: { kind: 'event', event: { type: 'shells.ended', shellId: shell.shellId, info } },
    })
  }
}

export const reconcileAfterLinkLoss = async (args: {
  ctx: PluginPodContext
  state: ShellPodState
}): Promise<void> => {
  const { ctx, state } = args
  const { relist } = state
  relist.again = true
  if (relist.running) return
  relist.running = true
  try {
    while (relist.again) {
      relist.again = false
      await reconcileShells({ ctx, state, lost: ELostShell.LinkLost })
    }
  } catch (error) {
    ctx.log(`shells: reconcile after a lost link failed: ${String(error)}`)
  } finally {
    relist.running = false
  }
}
