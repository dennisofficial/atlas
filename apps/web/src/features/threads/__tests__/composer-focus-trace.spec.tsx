import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'

import {
  COMPOSER_FOCUS_LOST_EVENT,
  EComposerFocusLossReason,
  startComposerFocusTrace,
  type ComposerFocusReport,
} from '../data/composer-focus-trace'

const DRAFT = 'SENSITIVE-DRAFT-SENTINEL'
const SECRET_ID = 'focus-secret-id'
const SECRET_CLASS = 'focus-secret-class'
const SECRET_LABEL = 'focus secret label'

beforeAll(() => {
  registerDom()
})

afterAll(async () => {
  await unregisterDom()
})

afterEach(() => {
  document.body.innerHTML = ''
})

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

const reportAt = ({
  reports,
  index,
}: {
  reports: readonly ComposerFocusReport[]
  index: number
}): ComposerFocusReport => {
  const report = reports[index]
  if (report === undefined) throw new Error(`no report at ${index}`)
  return report
}

const setup = (value: string = DRAFT) => {
  const textarea = document.createElement('textarea')
  textarea.id = SECRET_ID
  textarea.className = SECRET_CLASS
  textarea.setAttribute('aria-label', SECRET_LABEL)
  textarea.value = value
  const other = document.createElement('button')
  other.setAttribute('role', 'button')
  other.setAttribute('data-slot', 'toolbar-action')
  other.textContent = 'elsewhere'
  document.body.append(textarea, other)
  textarea.focus()
  const reports: ComposerFocusReport[] = []
  const stop = startComposerFocusTrace({
    textarea,
    report: (report) => reports.push(report),
  })
  return { textarea, other, reports, stop }
}

const serialized = (reports: readonly ComposerFocusReport[]): string => JSON.stringify(reports)

const expectNoContent = (reports: readonly ComposerFocusReport[]): void => {
  const text = serialized(reports)
  expect(text).not.toContain(DRAFT)
  expect(text).not.toContain(SECRET_ID)
  expect(text).not.toContain(SECRET_CLASS)
  expect(text).not.toContain(SECRET_LABEL)
}

describe('startComposerFocusTrace', () => {
  it('records a blur to another element with its description and no draft content', async () => {
    const { textarea, other, reports, stop } = setup()

    textarea.dispatchEvent(new FocusEvent('blur', { relatedTarget: other }))
    other.focus()
    await settle()

    const report = reportAt({ reports, index: 0 })
    expect(reports).toHaveLength(1)
    expect(report.event).toBe(COMPOSER_FOCUS_LOST_EVENT)
    expect(report.atUnload).toBe(false)
    expect(report.props.reason).toBe(EComposerFocusLossReason.ElementBlur)
    expect(report.props.related_target).toEqual({
      tag: 'button',
      role: 'button',
      slot: 'toolbar-action',
    })
    expect(report.props.active_after).toEqual({
      tag: 'button',
      role: 'button',
      slot: 'toolbar-action',
    })
    expectNoContent(reports)
    stop()
  })

  it('records a window blur while the composer stays active', () => {
    const { textarea, reports, stop } = setup()

    window.dispatchEvent(new Event('blur'))

    const report = reportAt({ reports, index: 0 })
    expect(reports).toHaveLength(1)
    expect(report.props.reason).toBe(EComposerFocusLossReason.WindowBlur)
    expect(document.activeElement).toBe(textarea)
    stop()
  })

  it('reports a disconnected textarea once when a focused trace is stopped', () => {
    const { textarea, reports, stop } = setup()

    textarea.remove()
    stop()
    stop()

    const report = reportAt({ reports, index: 0 })
    expect(reports).toHaveLength(1)
    expect(report.props.reason).toBe(EComposerFocusLossReason.Unmount)
    expect(report.props.textarea_connected).toBe(false)
    stop()
  })

  it('sends pagehide as an unload report and coalesces later losses', async () => {
    const { textarea, other, reports, stop } = setup()

    window.dispatchEvent(new Event('pagehide'))
    window.dispatchEvent(new Event('pagehide'))
    textarea.dispatchEvent(new FocusEvent('blur', { relatedTarget: other }))
    window.dispatchEvent(new Event('blur'))
    await settle()

    const report = reportAt({ reports, index: 0 })
    expect(reports).toHaveLength(1)
    expect(report.atUnload).toBe(true)
    expect(report.props.reason).toBe(EComposerFocusLossReason.PageHide)
    stop()
  })

  it('keeps recent pointer age and target so an intentional transition is distinguishable', async () => {
    const { textarea, other, reports, stop } = setup()

    other.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    textarea.dispatchEvent(new FocusEvent('blur', { relatedTarget: other }))
    other.focus()
    await settle()

    const report = reportAt({ reports, index: 0 })
    expect(report.props.related_target).toEqual({
      tag: 'button',
      role: 'button',
      slot: 'toolbar-action',
    })
    expect(report.props.pointer_target).toEqual({
      tag: 'button',
      role: 'button',
      slot: 'toolbar-action',
    })
    expect(typeof report.props.ms_since_pointer).toBe('number')
    stop()
  })

  it('rearms on window focus so the next window blur is a second loss', () => {
    const { textarea, reports, stop } = setup()

    window.dispatchEvent(new Event('blur'))
    window.dispatchEvent(new Event('focus'))
    window.dispatchEvent(new Event('blur'))

    expect(reports).toHaveLength(2)
    expect(reportAt({ reports, index: 0 }).props.reason).toBe(EComposerFocusLossReason.WindowBlur)
    expect(reportAt({ reports, index: 1 }).props.reason).toBe(EComposerFocusLossReason.WindowBlur)
    expect(document.activeElement).toBe(textarea)
    stop()
  })

  it('reports pagehide once after a window blur while the composer stays active', () => {
    const { textarea, reports, stop } = setup()

    window.dispatchEvent(new Event('blur'))
    window.dispatchEvent(new Event('pagehide'))
    window.dispatchEvent(new Event('pagehide'))

    expect(reports).toHaveLength(2)
    expect(reportAt({ reports, index: 0 }).props.reason).toBe(EComposerFocusLossReason.WindowBlur)
    expect(reportAt({ reports, index: 0 }).atUnload).toBe(false)
    expect(reportAt({ reports, index: 1 }).props.reason).toBe(EComposerFocusLossReason.PageHide)
    expect(reportAt({ reports, index: 1 }).atUnload).toBe(true)
    expect(document.activeElement).toBe(textarea)
    stop()
  })

  it('reports pagehide while an element blur sample is still pending', async () => {
    const { textarea, other, reports, stop } = setup()

    textarea.dispatchEvent(new FocusEvent('blur', { relatedTarget: other }))
    other.focus()
    window.dispatchEvent(new Event('pagehide'))
    await settle()

    expect(reports).toHaveLength(1)
    expect(reportAt({ reports, index: 0 }).props.reason).toBe(EComposerFocusLossReason.PageHide)
    expect(reportAt({ reports, index: 0 }).atUnload).toBe(true)
    stop()
  })

  it('ignores pagehide long after focus moved to another control', async () => {
    const { textarea, other, reports, stop } = setup()

    textarea.dispatchEvent(new FocusEvent('blur', { relatedTarget: other }))
    other.focus()
    await settle()
    window.dispatchEvent(new Event('pagehide'))

    expect(reports).toHaveLength(1)
    expect(reportAt({ reports, index: 0 }).props.reason).toBe(EComposerFocusLossReason.ElementBlur)
    stop()
  })

  it('drops a stale pending blur sample when the composer refocuses', async () => {
    const { textarea, other, reports, stop } = setup()
    const third = document.createElement('a')
    third.setAttribute('data-slot', 'third-target')
    document.body.append(third)

    textarea.dispatchEvent(new FocusEvent('blur', { relatedTarget: other }))
    textarea.dispatchEvent(new FocusEvent('focus'))
    textarea.dispatchEvent(new FocusEvent('blur', { relatedTarget: third }))
    await settle()

    expect(reports).toHaveLength(1)
    const report = reportAt({ reports, index: 0 })
    expect(report.props.reason).toBe(EComposerFocusLossReason.ElementBlur)
    expect(report.props.related_target).toEqual({ tag: 'a', role: null, slot: 'third-target' })
    stop()
    await settle()
    expect(reports).toHaveLength(1)
  })

  it('starts a new interval on refocus and does not duplicate a reported loss', async () => {
    const { textarea, other, reports, stop } = setup()

    textarea.dispatchEvent(new FocusEvent('blur', { relatedTarget: other }))
    await settle()
    textarea.dispatchEvent(new FocusEvent('focus'))
    textarea.dispatchEvent(new FocusEvent('blur', { relatedTarget: other }))
    await settle()

    expect(reports).toHaveLength(2)
    expect(reportAt({ reports, index: 1 }).props.reason).toBe(EComposerFocusLossReason.ElementBlur)
    stop()
  })

  it('ignores events after cleanup and reports an empty composer without content', async () => {
    const empty = setup('')
    empty.stop()

    window.dispatchEvent(new Event('blur'))
    window.dispatchEvent(new Event('pagehide'))
    empty.textarea.focus()
    await settle()

    expect(empty.reports).toHaveLength(1)
    expect(reportAt({ reports: empty.reports, index: 0 }).props.reason).toBe(
      EComposerFocusLossReason.Unmount,
    )
    expectNoContent(empty.reports)
    expect(serialized(empty.reports)).not.toContain('value')
  })
})
