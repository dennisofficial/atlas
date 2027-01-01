import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { EPromptAttachmentStatus, PromptInput, canSend } from '../prompt-input'

describe('PromptInput', () => {
  it('disables send when the field is empty', () => {
    const html = renderToStaticMarkup(<PromptInput />)

    expect(html.match(/<button[^>]*aria-label="Send"[^>]*>/)?.[0]).toContain(' disabled=""')
  })

  it('enables send when there is text', () => {
    const html = renderToStaticMarkup(<PromptInput defaultValue="fix the build" />)
    const send = html.match(/<button[^>]*aria-label="Send"[^>]*>/)?.[0] ?? ''

    expect(send).not.toContain(' disabled=""')
  })

  it('swaps send for stop while busy', () => {
    const html = renderToStaticMarkup(<PromptInput defaultValue="x" busy />)

    expect(html).toContain('aria-label="Stop"')
    expect(html).not.toContain('aria-label="Send"')
  })

  it('defaults to autocorrect off during server rendering without disabling spellcheck', () => {
    const field = renderToStaticMarkup(<PromptInput />).match(/<textarea[^>]*>/)?.[0] ?? ''

    expect(field).not.toContain('spellCheck="false"')
    expect(field).toContain('autoCorrect="off"')
  })

  it('keeps the text in a read-only field with a spinner while sending', () => {
    const html = renderToStaticMarkup(<PromptInput defaultValue="fix the build" sending />)
    const send = html.match(/<button[^>]*aria-label="Sending"[^>]*>/)?.[0] ?? ''

    expect(html).toContain('fix the build')
    expect(html.match(/<textarea[^>]*>/)?.[0]).toContain('readOnly=""')
    expect(send).toContain(' disabled=""')
    expect(html).toContain('data-slot="spinner"')
  })

  it('offers no attach button to a caller that takes no files', () => {
    const html = renderToStaticMarkup(<PromptInput />)

    expect(html).not.toContain('Attach files')
    expect(html).not.toContain('type="file"')
  })

  it('disables attaching while sending, with no extra status line', () => {
    const html = renderToStaticMarkup(
      <PromptInput defaultValue="fix the build" sending onAttachFiles={() => undefined} />,
    )
    const attach = html.match(/<button[^>]*aria-label="Attach files"[^>]*>/)?.[0] ?? ''

    expect(attach).toContain(' disabled=""')
    expect(html).not.toContain('Sending…')
  })

  it('takes input again once not sending', () => {
    const html = renderToStaticMarkup(<PromptInput defaultValue="fix the build" />)

    expect(html.match(/<textarea[^>]*>/)?.[0]).not.toContain('readOnly=""')
  })

  it('renders attachment chips with a remove button', () => {
    const html = renderToStaticMarkup(
      <PromptInput attachments={[{ id: '1', name: 'trace.log' }]} />,
    )

    expect(html).toContain('trace.log')
    expect(html).toContain('aria-label="Remove trace.log"')
  })

  it('canSend rejects whitespace and busy states', () => {
    expect(canSend({ text: '   ', busy: false })).toBe(false)
    expect(canSend({ text: 'go', busy: true })).toBe(false)
    expect(canSend({ text: 'go', busy: false })).toBe(true)
  })

  it('canSend allows a busy submit only when queueing is on', () => {
    expect(canSend({ text: 'go', busy: true, queueWhileBusy: true })).toBe(true)
    expect(canSend({ text: '  ', busy: true, queueWhileBusy: true })).toBe(false)
    expect(canSend({ text: 'go', busy: true, queueWhileBusy: false })).toBe(false)
  })

  it('canSend lets an attachment stand in for text, but not while sending or blocked', () => {
    expect(canSend({ text: '', busy: false, attached: true })).toBe(true)
    expect(canSend({ text: '  ', busy: false, attached: false })).toBe(false)
    expect(canSend({ text: '', busy: false, attached: true, sending: true })).toBe(false)
    expect(canSend({ text: '', busy: true, attached: true })).toBe(false)
  })

  it('does not send a ready attachment alone by default', () => {
    const html = renderToStaticMarkup(
      <PromptInput
        attachments={[{ id: '1', name: 'a.png', status: EPromptAttachmentStatus.Ready }]}
      />,
    )
    const send = html.match(/<button[^>]*aria-label="Send"[^>]*>/)?.[0] ?? ''

    expect(send).toContain(' disabled=""')
  })

  it('sends a ready attachment alone only when opted in', () => {
    const sendOf = (status: EPromptAttachmentStatus) =>
      renderToStaticMarkup(
        <PromptInput sendsAttachmentsAlone attachments={[{ id: '1', name: 'a.png', status }]} />,
      ).match(/<button[^>]*aria-label="Send"[^>]*>/)?.[0] ?? ''

    expect(sendOf(EPromptAttachmentStatus.Ready)).not.toContain(' disabled=""')
    expect(sendOf(EPromptAttachmentStatus.Uploading)).toContain(' disabled=""')
    expect(sendOf(EPromptAttachmentStatus.Failed)).toContain(' disabled=""')
  })

  it('keeps the field editable but blocks send while an attachment uploads', () => {
    const html = renderToStaticMarkup(
      <PromptInput
        defaultValue="fix the build"
        attachments={[{ id: '1', name: 'a.png', status: EPromptAttachmentStatus.Uploading }]}
      />,
    )
    const send = html.match(/<button[^>]*aria-label="Send"[^>]*>/)?.[0] ?? ''
    const attach = html.match(/<button[^>]*aria-label="Attach files"[^>]*>/)?.[0] ?? ''

    expect(html.match(/<textarea[^>]*>/)?.[0]).not.toContain('readOnly=""')
    expect(send).toContain(' disabled=""')
    expect(attach).not.toContain(' disabled=""')
  })

  it('canSend never allows a send while an attachment uploads', () => {
    expect(canSend({ text: 'go', busy: false, uploading: true })).toBe(false)
    expect(canSend({ text: 'go', busy: false, uploading: false })).toBe(true)
  })

  it('canSend never allows a send while sending', () => {
    expect(canSend({ text: 'go', busy: false, sending: true, queueWhileBusy: true })).toBe(false)
  })

  it('turns stop into send once a draft is typed while queueing', () => {
    const html = renderToStaticMarkup(<PromptInput defaultValue="x" busy queueWhileBusy />)
    const send = html.match(/<button[^>]*aria-label="Send"[^>]*>/)?.[0] ?? ''

    expect(html).not.toContain('aria-label="Stop"')
    expect(send).not.toContain(' disabled=""')
  })

  it('shows only stop while queueing with an empty draft', () => {
    const html = renderToStaticMarkup(<PromptInput defaultValue="  " busy queueWhileBusy />)

    expect(html).toContain('aria-label="Stop"')
    expect(html).not.toContain('aria-label="Send"')
  })
})
