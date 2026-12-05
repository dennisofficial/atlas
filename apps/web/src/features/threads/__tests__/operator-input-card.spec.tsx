import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import {
  OPERATOR_INPUT_PRIVACY,
  OperatorInputCard,
  type OperatorInputCardProps,
} from '../operator-input-card'

const ask = {
  description: 'Paste the login code',
}

const render = (props: Partial<OperatorInputCardProps> = {}) =>
  renderToStaticMarkup(
    <OperatorInputCard {...ask} submitting={false} onSubmit={() => undefined} {...props} />,
  )

describe('OperatorInputCard', () => {
  it('shows what the agent asked for and the privacy note', () => {
    const html = render()
    expect(html).toContain('Atlas needs you')
    expect(html).toContain('Paste the login code')
    expect(html).toContain(OPERATOR_INPUT_PRIVACY)
  })

  it('links the url when the request carries one', () => {
    expect(render()).not.toContain('<a ')
    expect(render({ url: 'https://example.com/login' })).toContain(
      'href="https://example.com/login"',
    )
  })

  it('always renders the plain textarea, never a masked field', () => {
    const html = render()
    expect(html).toContain('<textarea')
    expect(html).not.toContain('autofocus')
    expect(html).not.toContain('type="password"')
  })

  it('starts with Send disabled and locks the field while submitting', () => {
    expect(render()).toContain('disabled=""')
    const html = render({ submitting: true, progress: 'Sending…' })
    expect(html.match(/disabled=""/g)?.length).toBeGreaterThanOrEqual(2)
    expect(html).toContain('Sending…')
    expect(html).not.toContain(OPERATOR_INPUT_PRIVACY)
  })

  it('labels Cancel while the cancel is in flight', () => {
    const html = render({ submitting: true, cancelling: true, onCancel: () => undefined })
    expect(html).toContain('Cancelling…')
  })

  it('shows an error line only when the host refused the answer', () => {
    expect(render()).not.toContain('role="alert"')
    expect(render({ error: 'the agent host refused the answer (400)' })).toContain(
      'the agent host refused the answer (400)',
    )
  })

  it('ties the refusal alert to the field it belongs to', () => {
    const html = render({ error: 'the agent host refused the answer (400)' })
    const describedBy = html.match(/aria-describedby="([^"]+)"/)?.[1]

    expect(describedBy).toBeDefined()
    expect(html).toContain('aria-invalid="true"')
    expect(html).toContain(`id="${describedBy}"`)
    expect(render()).not.toContain('aria-invalid="')
    expect(render()).not.toContain('aria-describedby=')
  })

  it('offers Cancel only when the caller can cancel', () => {
    expect(render()).not.toContain('Cancel')
    expect(render({ onCancel: () => undefined })).toContain('Cancel')
  })
})
