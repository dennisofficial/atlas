import { describe, expect, it } from 'bun:test'

import { imagePartOf, PNG } from './skill-fixtures'
import { fakeCloud, fakeDaemon, invoke, textOf } from './support'

describe('the skill tool sending a picture', () => {
  it('sends a built-in picture to the model as an image part', async () => {
    const { ctx } = fakeDaemon({})
    const cloud = fakeCloud({ entries: [] })
    const outcome = await invoke({
      ctx,
      cloud,
      name: 'skill',
      input: { name: 'ui-design', path: 'assets/book-page-195.jpg' },
    })
    expect(outcome.ok).toBe(true)
    const image = imagePartOf(outcome)
    expect(image?.type).toBe('image')
    expect(image?.type === 'image' ? image.mediaType : '').toBe('image/jpeg')
    expect(textOf(outcome)).toContain('assets/book-page-195.jpg — image/jpeg')
  })

  it('sends a cloud picture to the model as an image part and refuses another binary', async () => {
    const { ctx } = fakeDaemon({})
    const cloud = fakeCloud({
      entries: [{ name: 'pic', description: 'd', scope: 'user' }],
      texts: { 'user:pic': '---\nname: pic\n---\n\nbody' },
      binary: {
        'user:pic:assets/logo.png': new Uint8Array(PNG),
        'user:pic:assets/report.pdf': new TextEncoder().encode('%PDF-1.4 binary body'),
      },
    })

    const picture = await invoke({
      ctx,
      cloud,
      name: 'skill',
      input: { name: 'pic', path: 'assets/logo.png' },
    })
    expect(picture.ok).toBe(true)
    expect(imagePartOf(picture)?.type).toBe('image')

    const pdf = await invoke({
      ctx,
      cloud,
      name: 'skill',
      input: { name: 'pic', path: 'assets/report.pdf' },
    })
    expect(pdf.ok).toBe(false)
    expect(textOf(pdf)).toContain('is a PDF file in the pic skill')
    expect(textOf(pdf)).toContain('cannot read it as text or send it as a picture')
  })

  it('never decodes a binary cloud row as text', async () => {
    const { ctx } = fakeDaemon({})
    const cloud = fakeCloud({
      entries: [{ name: 'bin', description: 'd', scope: 'user' }],
      texts: { 'user:bin': '---\nname: bin\n---\n\nbody' },
      binary: { 'user:bin:assets/data.bin': new Uint8Array([0xff, 0xfe, 0x00, 0x01]) },
    })
    const outcome = await invoke({
      ctx,
      cloud,
      name: 'skill',
      input: { name: 'bin', path: 'assets/data.bin' },
    })
    expect(outcome.ok).toBe(false)
    expect(textOf(outcome)).not.toContain('\uFFFD')
    expect(textOf(outcome)).toContain('is a bin binary file in the bin skill (4 B)')
  })
})
