import { describe, expect, it } from 'bun:test'
import type { PastedFilePayload } from 'expo-paste-input'

import { pastedFilesOf } from '../pasted-files'

const pasted = (file: Partial<PastedFilePayload>): PastedFilePayload => ({
  uri: 'file:///tmp/A1B2.cer',
  extensions: ['cer', 'der', 'crt'],
  mediaType: 'application/x-x509-ca-cert',
  ...file,
})

const namesOf = (...files: PastedFilePayload[]): string[] =>
  pastedFilesOf({ payload: { type: 'files', files }, at: 7 }).map((file) => file.name)

describe('pastedFilesOf', () => {
  it('attaches a pasted certificate under its own name, with the extension iOS leaves out', () => {
    const files = [pasted({ name: 'developerID_application' })]
    expect(pastedFilesOf({ payload: { type: 'files', files }, at: 7 })).toEqual([
      {
        name: 'developerID_application.cer',
        size: 0,
        mediaType: 'application/x-x509-ca-cert',
        uri: 'file:///tmp/A1B2.cer',
      },
    ])
  })

  it('keeps a name that already ends with any extension of its type', () => {
    expect(namesOf(pasted({ name: 'root.CRT' }))).toEqual(['root.CRT'])
  })

  it('completes a compound extension', () => {
    expect(namesOf(pasted({ name: 'logs.tar', extensions: ['gz'] }))).toEqual(['logs.tar.gz'])
  })

  it('keeps the name of a file whose type has no extension', () => {
    expect(namesOf(pasted({ name: 'LICENSE', extensions: [] }))).toEqual(['LICENSE'])
  })

  it('keeps a Makefile a Makefile, although iOS gives its type an extension', () => {
    expect(namesOf(pasted({ name: 'Makefile', extensions: ['make'] }))).toEqual(['Makefile'])
  })

  it('sends a file of an unknown type as plain bytes, because an empty media type stalls the upload', () => {
    const files = [pasted({ name: 'data.xyzzy', extensions: ['xyzzy'], mediaType: '' })]
    const [file] = pastedFilesOf({ payload: { type: 'files', files }, at: 7 })
    expect(file?.mediaType).toBe('application/octet-stream')
  })

  it('numbers the files that come without a name', () => {
    expect(namesOf(pasted({}), pasted({ name: '' }))).toEqual(['pasted-7.cer', 'pasted-7-2.cer'])
  })

  it('still attaches pasted images', () => {
    const payload = { type: 'images' as const, uris: ['file:///tmp/A.png'] }
    expect(pastedFilesOf({ payload, at: 7 }).map((file) => file.name)).toEqual(['pasted-7.png'])
  })

  it('attaches nothing for pasted text', () => {
    expect(pastedFilesOf({ payload: { type: 'text', value: 'hello' }, at: 7 })).toEqual([])
  })
})
