import { describe, expect, it } from 'bun:test'
import { imageMediaType, pngSize } from '@dltech/atlas-core'

import { bytesOfDataUri, sanitiseIcon } from '../icon-image'
import { rasteriseSvg, withoutExternalReferences } from '../svg-raster'
import { dataUriOf, pngOf, svgOf } from './icon-fixtures'

const encode = (text: string) => new TextEncoder().encode(text)

describe('sanitiseIcon', () => {
  it('stores a png of a good size under its content hash', () => {
    const stored = sanitiseIcon(pngOf(64))
    expect(stored?.file).toMatch(/^[0-9a-f]{64}\.png$/)
    expect<string | undefined>(stored?.mediaType).toBe('image/png')
  })

  it('rejects an html page, a gif, an empty body and random bytes', () => {
    expect(sanitiseIcon(encode('<!doctype html><html><body>hi</body></html>'))).toBeUndefined()
    expect(sanitiseIcon(encode('GIF89a\u0001\u0000\u0001\u0000'))).toBeUndefined()
    expect(sanitiseIcon(new Uint8Array())).toBeUndefined()
    expect(sanitiseIcon(new Uint8Array(64).fill(7))).toBeUndefined()
  })

  it('rejects a raster outside 16 to 1024 px', () => {
    expect(sanitiseIcon(pngOf(8))).toBeUndefined()
    expect(sanitiseIcon(pngOf(1100))).toBeUndefined()
  })

  it('rejects a body past 256 KB', () => {
    expect(sanitiseIcon(new Uint8Array(256 * 1024 + 1))).toBeUndefined()
  })

  it('turns an svg into a 128 px png and never keeps svg', () => {
    const stored = sanitiseIcon(encode(svgOf({ edge: 24 })))
    expect<string | undefined>(stored?.mediaType).toBe('image/png')
    expect(stored === undefined ? null : imageMediaType(stored.bytes)).toBe('image/png')
    expect(pngSize(stored?.bytes ?? new Uint8Array())).toEqual({ width: 128, height: 128 })
  })

  it('rasterises an svg with a script and an external image into a valid png', () => {
    const hostile = svgOf({
      body: `<script>fetch('https://evil.test/x')</script><image href="https://evil.test/a.png" width="64" height="64"/><rect width="64" height="64" fill="#36c"/>`,
    })
    const stored = sanitiseIcon(encode(hostile))
    expect(stored?.file).toMatch(/\.png$/)
    expect(stored === undefined ? null : imageMediaType(stored.bytes)).toBe('image/png')
  })

  it('renders an svg that points at a local file exactly as if the image were absent', () => {
    const withFile = svgOf({
      body: '<image href="/etc/hostname" width="64" height="64"/><rect width="64" height="64" fill="#36c"/>',
    })
    const without = svgOf({ body: '<rect width="64" height="64" fill="#36c"/>' })
    expect(Buffer.from(rasteriseSvg(withFile) ?? [])).toEqual(
      Buffer.from(rasteriseSvg(without) ?? []),
    )
    expect(withoutExternalReferences(withFile)).not.toContain('/etc/hostname')
  })

  it('keeps an internal fragment reference and an embedded data image', () => {
    const svg = '<use xlink:href="#a"/><image href="data:image/png;base64,AAAA"/>'
    expect(withoutExternalReferences(svg)).toBe(svg)
  })

  it('rejects an svg that does not parse', () => {
    expect(sanitiseIcon(encode('<svg xmlns="http://www.w3.org/2000/svg"><rect'))).toBeUndefined()
  })
})

describe('bytesOfDataUri', () => {
  it('decodes a base64 data uri', () => {
    const bytes = pngOf(32)
    expect(bytesOfDataUri(dataUriOf({ bytes, mediaType: 'image/png' }))).toEqual(bytes)
  })

  it('decodes a percent-encoded svg data uri', () => {
    const uri = `data:image/svg+xml,${encodeURIComponent(svgOf())}`
    expect(new TextDecoder().decode(bytesOfDataUri(uri))).toBe(svgOf())
  })

  it('refuses a payload past the cap and a malformed uri', () => {
    expect(bytesOfDataUri(`data:image/png;base64,${'A'.repeat(600_000)}`)).toBeUndefined()
    expect(bytesOfDataUri('data:image/png')).toBeUndefined()
  })
})
