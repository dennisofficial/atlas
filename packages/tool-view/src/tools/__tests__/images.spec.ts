import { describe, expect, it } from 'bun:test'

import { classify } from '../classify'
import { cloudImageReasonOf } from '../../format/cloud'
import { humanBytes, imageOf, imageSummary } from '../images'
import { EDetail, EGather, EToolClass } from '../kinds'
import { aCall, CWD } from './fixture'

const anImageRead = (output: Record<string, unknown>) =>
  aCall({
    name: 'read',
    input: { path: `${CWD}/docs/shot.png` },
    output,
    modelText: `${CWD}/docs/shot.png — image/png, 1024×768, 412 KB.`,
  })

const settled = anImageRead({
  path: `${CWD}/docs/shot.png`,
  mediaType: 'image/png',
  byteLength: 412 * 1024,
  width: 1024,
  height: 768,
  inlined: true,
})

describe('a read that came back as a picture', () => {
  it('gets its own renderer rather than the syntax-highlighted one', () => {
    const classified = classify({ call: settled, cwd: CWD })

    expect(classified.detail).toBe(EDetail.Image)
    expect(classified.klass).toBe(EToolClass.Gathered)
    expect(classified.gather).toBe(EGather.Read)
  })

  it('measures itself in pixels, since it has no lines to count', () => {
    const classified = classify({ call: settled, cwd: CWD })

    expect(classified.line).toBe('docs/shot.png')
    expect(classified.note).toBe('1024×768')
    expect(classified.metric).toBeNull()
    expect(classified.alone).toBe('Read docs/shot.png')
  })

  it('summarises as the path, its dimensions and its weight', () => {
    expect(imageSummary({ call: settled, cwd: CWD })).toBe('docs/shot.png, 1024×768, 412 KB')
    expect(imageSummary({ call: settled, cwd: CWD })).not.toContain('\u00b7')
  })

  it('leaves out what the tool could not tell it', () => {
    const unsized = anImageRead({
      path: `${CWD}/docs/shot.png`,
      mediaType: 'image/png',
      byteLength: 900,
    })

    expect(imageSummary({ call: unsized, cwd: CWD })).toBe('docs/shot.png, 900 B')
    expect(classify({ call: unsized, cwd: CWD }).note).toBe('900 B')
  })

  it('says so even when the picture was too big to send', () => {
    const declined = anImageRead({
      path: `${CWD}/docs/shot.png`,
      mediaType: 'image/png',
      byteLength: 20 * 1024 * 1024,
      width: 4000,
      height: 3000,
      inlined: false,
    })

    expect(classify({ call: declined, cwd: CWD }).detail).toBe(EDetail.Image)
    expect(imageSummary({ call: declined, cwd: CWD })).toBe('docs/shot.png, 4000×3000, 20.0 MB')
  })
})

describe('the bytes and the refusal a read carries', () => {
  it('reports that the result inlined the picture for the model', () => {
    expect(imageOf(settled)?.inlined).toBe(true)
    expect(imageOf(settled)?.notSentReason).toBeNull()
  })

  it('reads the refusal out of the sentence the model was handed', () => {
    const textOnly = aCall({
      name: 'read',
      input: { path: `${CWD}/docs/shot.png` },
      output: {
        path: `${CWD}/docs/shot.png`,
        mediaType: 'image/png',
        byteLength: 20 * 1024 * 1024,
        width: 4000,
        height: 3000,
        inlined: false,
      },
      modelText:
        '/repo/docs/shot.png — image/png, 4000×3000, 20.0 MB. It was not sent to you because 20.0 MB is too large to inline.',
    })

    expect(imageOf(textOnly)?.inlined).toBe(false)
    expect(imageOf(textOnly)?.notSentReason).toBe('20.0 MB is too large to inline')
  })

  it('keeps a missing reason out of the data', () => {
    const silent = aCall({
      name: 'read',
      input: { path: `${CWD}/docs/shot.png` },
      output: {
        path: `${CWD}/docs/shot.png`,
        mediaType: 'image/png',
        byteLength: 900,
        inlined: false,
      },
    })

    expect(imageOf(silent)?.notSentReason).toBeNull()
  })

  it('leaves the wording to the formatter', () => {
    const silent = aCall({
      name: 'read',
      input: { path: `${CWD}/docs/shot.png` },
      output: {
        path: `${CWD}/docs/shot.png`,
        mediaType: 'image/png',
        byteLength: 900,
        inlined: false,
      },
    })
    const image = imageOf(silent)
    if (image === null) throw new Error('expected an image')

    expect(cloudImageReasonOf(image)).toBe('the tool kept it text-only')
  })
})

describe('a generated picture', () => {
  const generated = aCall({
    name: 'image_generate',
    input: { prompt: 'a lighthouse at dusk' },
    output: {
      path: `${CWD}/generated-images/lighthouse.png`,
      mediaType: 'image/png',
      byteLength: 412 * 1024,
      width: 1306,
      height: 816,
      inlined: true,
      model: 'google/gemini-3.1-flash-image',
    },
    modelText: `${CWD}/generated-images/lighthouse.png — image/png, 1306×816, 412 KB.`,
  })

  it('gets the picture renderer with its own verb', () => {
    const classified = classify({ call: generated, cwd: CWD })

    expect(classified.detail).toBe(EDetail.Image)
    expect(classified.line).toBe('generated-images/lighthouse.png')
    expect(classified.alone).toBe('Generated generated-images/lighthouse.png')
    expect(classified.note).toBe('1306×816')
  })
})

describe('a read that came back as text', () => {
  const textRead = aCall({
    name: 'read',
    input: { path: `${CWD}/src/theme.ts` },
    output: { path: `${CWD}/src/theme.ts`, lines: 40, truncated: false },
  })

  it('is untouched by the image path', () => {
    expect(imageOf(textRead)).toBeNull()
    expect(imageSummary({ call: textRead, cwd: CWD })).toBeNull()
    expect(classify({ call: textRead, cwd: CWD }).detail).toBe(EDetail.File)
    expect(classify({ call: textRead, cwd: CWD }).note).toBe('40 l')
  })
})

describe('how a size reads', () => {
  it('grows a unit at a time', () => {
    expect(humanBytes(0)).toBe('0 B')
    expect(humanBytes(1023)).toBe('1023 B')
    expect(humanBytes(1024)).toBe('1 KB')
    expect(humanBytes(1024 * 1024 - 1)).toBe('1024 KB')
    expect(humanBytes(1024 * 1024)).toBe('1.0 MB')
  })
})
