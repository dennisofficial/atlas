import { describe, expect, it } from 'bun:test'
import { imageMediaType, pngSize } from '@dltech/atlas-core'

import { bytesOfDataUri, sanitiseIcon } from '../icon-image'
import { rasteriseSvg } from '../svg-raster'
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

  it('rejects an svg whose prefixed href reads a local file', () => {
    const hostile = svgOf({
      body: '<image x:href="/tmp/local.png" width="64" height="64"/><rect width="64" height="64" fill="#36c"/>',
    }).replace('<svg ', '<svg xmlns:x="http://www.w3.org/1999/xlink" ')
    expect(rasteriseSvg(hostile)).toBeUndefined()
    expect(sanitiseIcon(encode(hostile))).toBeUndefined()
  })

  it('rejects an svg with an unprefixed or external href', () => {
    for (const href of ['/etc/hostname', 'https://evil.test/a.png', 'data:image/png;base64,AAAA']) {
      const hostile = svgOf({ body: `<image href="${href}" width="64" height="64"/>` })
      expect(sanitiseIcon(encode(hostile))).toBeUndefined()
    }
  })

  it('rejects an svg with a doctype or an entity', () => {
    const entity = `<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x "y">]>${svgOf({ body: '<text>&x;</text>' })}`
    expect(sanitiseIcon(encode(entity))).toBeUndefined()
    expect(rasteriseSvg(entity)).toBeUndefined()
    expect(rasteriseSvg(`<!doctype svg>${svgOf()}`)).toBeUndefined()
  })

  it('rejects an svg with a url that is not a fragment', () => {
    const style = svgOf({ body: '<rect width="64" height="64" style="fill:url(/etc/x)"/>' })
    const attribute = svgOf({
      body: '<rect width="64" height="64" fill="url(https://evil.test/x)"/>',
    })
    const escaped = svgOf({ body: '<rect width="64" height="64" fill="u&#114;l(/etc/x)"/>' })
    for (const hostile of [style, attribute, escaped]) {
      expect(rasteriseSvg(hostile)).toBeUndefined()
    }
  })

  it('still rasterises an svg with fragment references', () => {
    const clean = svgOf({
      body: '<defs><linearGradient id="g"><stop offset="0" stop-color="#36c"/><stop offset="1" stop-color="#c33"/></linearGradient></defs><rect id="a" width="64" height="64" fill="url(#g)"/><use xlink:href="#a" xmlns:xlink="http://www.w3.org/1999/xlink"/>',
    })
    const stored = sanitiseIcon(encode(clean))
    expect(stored?.file).toMatch(/\.png$/)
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
