import { describe, expect, it } from 'bun:test'
import { SESSION_ARCHIVED_MESSAGE } from '@dltech/atlas-protocol'
import { renderToStaticMarkup } from 'react-dom/server'

import type { PodWakeState } from '../../data/use-pod-wake'
import { PodDisconnected } from '../pod-disconnected'

const html = (state: PodWakeState): string =>
  renderToStaticMarkup(<PodDisconnected tab="Files" state={state} onWake={() => undefined} />)

describe('PodDisconnected', () => {
  it('offers Wake pod while asleep', () => {
    expect(html('asleep')).toContain('Disconnected')
    expect(html('asleep')).toContain('Files live in the pod, which is asleep')
    expect(html('asleep')).toContain('Wake pod')
  })

  it('shows a spinner while waking, with no failure and no button', () => {
    const markup = html('waking')
    expect(markup).toContain('Waking the pod…')
    expect(markup).not.toContain('Wake pod')
    expect(markup).not.toContain('Try again')
    expect(markup).not.toContain('Could not')
  })

  it('shows the Agent37 status line while waking when the session status has one', () => {
    const line = 'Agent37 reports the pod waking for 27 min 0 s. This is taking longer than usual.'
    const markup = renderToStaticMarkup(
      <PodDisconnected tab="Files" state="waking" wakingLine={line} onWake={() => undefined} />,
    )
    expect(markup).toContain(line)
    expect(markup).not.toContain('Try again')
  })

  it('offers Try again when the wake request itself failed', () => {
    const markup = html('failed')
    expect(markup).toContain('Could not ask Agent37 to start the pod')
    expect(markup).toContain('Try again')
  })

  it('says why a wake was refused when the API gives a reason', () => {
    const markup = renderToStaticMarkup(
      <PodDisconnected
        tab="Files"
        state="failed"
        message={SESSION_ARCHIVED_MESSAGE}
        onWake={() => undefined}
      />,
    )
    expect(markup).toContain('Could not ask Agent37 to start the pod')
    expect(markup).toContain(SESSION_ARCHIVED_MESSAGE)
    expect(markup).toContain('Try again')
  })

  it('offers no button when another instance holds the pod', () => {
    const markup = html('elsewhere')
    expect(markup).toContain('This pod is held by another instance')
    expect(markup).not.toContain('Wake pod')
  })
})
