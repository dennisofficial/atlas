import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { POD_SECTION_SHAPES, POD_SERIES_WITH_DISK } from '../pod-metrics.fixtures'
import { PodSection, type PodSectionProps } from '../pod-section'
import { EPodState } from '../pod-status'

const SMALL_SHAPE = { vcpus: 2, memoryGb: 4 }
const GROW_REASON = 'Needs 4 vCPU, 8 GB or larger. 2 vCPU, 4 GB holds at most 60 GB.'

const BASE: PodSectionProps = {
  state: EPodState.Running,
  shape: SMALL_SHAPE,
  shapes: POD_SECTION_SHAPES,
  series: POD_SERIES_WITH_DISK,
  diskLimitGb: 40,
  diskGrow: true,
  diskUnavailableReasonOf: (diskGb) => (diskGb > 60 ? GROW_REASON : undefined),
}

const triggerOf = ({ html, label }: { html: string; label: string }): string => {
  const button = html.match(new RegExp(`<button[^>]*aria-label="${label}"[^>]*>`))?.[0]
  if (button === undefined) throw new Error(`no ${label} control rendered`)
  return button
}

describe('pod section after a failed resize', () => {
  const failed = {
    resizeError: 'Disk for the 2 vCPU / 4 GB shape must be a whole number between 2 and 60 GB.',
    retryShape: { vcpus: 4, memoryGb: 8 },
  }

  it('keeps the size and disk controls enabled and the error on screen', () => {
    const html = renderToStaticMarkup(<PodSection {...BASE} {...failed} />)
    expect(triggerOf({ html, label: 'Pod size' })).not.toContain(' disabled=""')
    expect(triggerOf({ html, label: 'Disk size' })).not.toContain(' disabled=""')
    expect(html).toContain('Could not resize the pod.')
    expect(html).toContain('between 2 and 60 GB')
    expect(html).toContain('Retry')
  })

  it('locks the controls while a resize is in flight', () => {
    const html = renderToStaticMarkup(
      <PodSection {...BASE} pendingShape={{ vcpus: 4, memoryGb: 8 }} />,
    )
    expect(triggerOf({ html, label: 'Pod size' })).toContain(' disabled=""')
  })
})

describe('pod option reasons', () => {
  beforeAll(() => {
    GlobalRegistrator.register()
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  })

  afterAll(async () => {
    await GlobalRegistrator.unregister()
  })

  const mount = async (props: Partial<PodSectionProps> = {}) => {
    const { createRoot } = await import('react-dom/client')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => root.render(<PodSection {...BASE} {...props} />))
    return () => act(async () => root.unmount())
  }

  const optionsOf = () => [...document.querySelectorAll('[role="option"]')]
  const optionNamed = (name: string) => optionsOf().find((option) => option.textContent === name)
  const isDisabled = (option: Element | undefined) =>
    option?.hasAttribute('data-disabled') === true ||
    option?.getAttribute('aria-disabled') === 'true'

  it('lists every disk size and disables the ones the shape cannot hold', async () => {
    const unmount = await mount()
    const trigger = document.querySelector('[aria-label="Disk size"]')
    await act(async () => {
      trigger?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
      trigger?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    expect(optionsOf().map((option) => option.textContent)).toEqual([
      '40 GB',
      '60 GB',
      '80 GB',
      '100 GB',
    ])
    expect(isDisabled(optionNamed('60 GB'))).toBe(false)
    expect(isDisabled(optionNamed('80 GB'))).toBe(true)
    expect(isDisabled(optionNamed('100 GB'))).toBe(true)
    await unmount()
  })

  it('lists a shape that cannot hold the disk as disabled in the size menu', async () => {
    const unmount = await mount({
      shape: { vcpus: 4, memoryGb: 8 },
      diskLimitGb: 80,
      unavailable: [{ shape: SMALL_SHAPE, reason: 'Holds at most 60 GB of disk.' }],
      defaultSizeMenuOpen: true,
    })
    expect(isDisabled(optionNamed('2 vCPU, 4 GB'))).toBe(true)
    expect(isDisabled(optionNamed('4 vCPU, 8 GB'))).toBe(false)
    await unmount()
  })
})
