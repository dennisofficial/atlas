import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { EPromptAttachmentStatus, type PromptAttachment, PromptInput } from '../prompt-input'

beforeAll(() => {
  GlobalRegistrator.register()
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
})

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

const mount = async (element: React.ReactElement) => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => root.render(element))
  const form = container.querySelector('form')
  if (form === null) throw new Error('composer form did not render')
  return { container, form, unmount: () => act(async () => root.unmount()) }
}

const failed = (id = '1', name = 'shot.png'): PromptAttachment => ({
  id,
  name,
  status: EPromptAttachmentStatus.Failed,
})

const retryOf = (container: HTMLElement, name: string) =>
  container.querySelector<HTMLElement>(`[aria-label="Retry ${name}"]`)

describe('PromptInput attachment retry', () => {
  it('retries a failed attachment once with its id, without removing or submitting', async () => {
    const retried: string[] = []
    const removed: string[] = []
    const submitted: string[] = []
    const { container, unmount } = await mount(
      <PromptInput
        defaultValue="explain this"
        attachments={[failed('a1')]}
        onRetryAttachment={(id) => retried.push(id)}
        onRemoveAttachment={(id) => removed.push(id)}
        onSubmit={(text) => submitted.push(text)}
      />,
    )

    await act(async () => retryOf(container, 'shot.png')?.click())

    expect(retried).toEqual(['a1'])
    expect(removed).toEqual([])
    expect(submitted).toEqual([])
    await unmount()
  })

  it('names the retry action after its file', async () => {
    const { container, unmount } = await mount(
      <PromptInput attachments={[failed('a2', 'huge.zip')]} onRetryAttachment={() => {}} />,
    )

    const retry = retryOf(container, 'huge.zip')
    expect(retry?.textContent).toContain('Retry')
    await unmount()
  })

  it('says the upload failed, not only in colour', async () => {
    const { container, unmount } = await mount(
      <PromptInput attachments={[failed()]} onRetryAttachment={() => {}} />,
    )

    expect(container.textContent).toContain('Upload failed')
    expect(container.querySelector('[data-slot="attachment-description"]')?.textContent).toBe(
      'Upload failed',
    )
    await unmount()
  })

  it('offers no retry for a ready or uploading attachment', async () => {
    const { container, unmount } = await mount(
      <PromptInput
        attachments={[
          { id: 'r1', name: 'ready.png', status: EPromptAttachmentStatus.Ready },
          { id: 'u1', name: 'busy.png', status: EPromptAttachmentStatus.Uploading },
        ]}
        onRetryAttachment={() => {}}
      />,
    )

    expect(container.querySelectorAll('[data-slot="attachment"]')).toHaveLength(2)
    expect(retryOf(container, 'ready.png')).toBeNull()
    expect(retryOf(container, 'busy.png')).toBeNull()
    await unmount()
  })

  it('offers no retry without a handler', async () => {
    const { container, unmount } = await mount(<PromptInput attachments={[failed()]} />)

    expect(container.querySelectorAll('[data-slot="attachment"]')).toHaveLength(1)
    expect(retryOf(container, 'shot.png')).toBeNull()
    await unmount()
  })

  it('cannot retry while sending, like the attach control', async () => {
    const retried: string[] = []
    const { container, unmount } = await mount(
      <PromptInput sending attachments={[failed()]} onRetryAttachment={(id) => retried.push(id)} />,
    )

    expect(retryOf(container, 'shot.png')).toBeNull()
    await unmount()
    expect(retried).toEqual([])
  })

  it('keeps removal available while sending', async () => {
    const removed: string[] = []
    const { container, unmount } = await mount(
      <PromptInput
        sending
        attachments={[failed()]}
        onRemoveAttachment={(id) => removed.push(id)}
      />,
    )

    await act(async () =>
      container.querySelector<HTMLElement>('[aria-label="Remove shot.png"]')?.click(),
    )

    expect(removed).toEqual(['1'])
    await unmount()
  })
})
