import { beforeEach, describe, expect, it, mock } from 'bun:test'

import {
  alerts,
  downloadFailures,
  downloads,
  expoFileSystemMock,
  reactNativeMock,
  resetNativeRecords,
  shared,
  written,
} from '../../__tests__/react-native-mock'

mock.module('react-native', reactNativeMock)
mock.module('expo-file-system', expoFileSystemMock)

const { saveFile } = await import('../save-file')

const URL_OF_REPORT = 'https://files.example/blob-9f2?download=1'
const report = async () => ({ url: URL_OF_REPORT, name: 'report.pdf' })

beforeEach(resetNativeRecords)

describe('saveFile', () => {
  it('downloads under the real name and opens the share sheet', async () => {
    await saveFile(report)

    expect(downloads).toHaveLength(1)
    expect(downloads[0]?.url).toBe(URL_OF_REPORT)
    expect(downloads[0]?.uri).toMatch(/^file:\/\/\/cache\/save-\d+-\d+\/report\.pdf$/)
    expect(shared).toEqual([{ url: downloads[0]?.uri ?? '' }])
    expect(alerts).toEqual([])
  })

  it('puts each save in its own directory', async () => {
    await saveFile(report)
    await saveFile(report)

    expect(downloads[0]?.uri).not.toBe(downloads[1]?.uri)
  })

  it('writes the bytes of a data uri instead of downloading', async () => {
    await saveFile(async () => ({ url: 'data:image/png;base64,AQID', name: 'a.png' }))

    expect(downloads).toEqual([])
    expect(written[0]?.bytes).toEqual(new Uint8Array([1, 2, 3]))
    expect(shared[0]?.url.endsWith('/a.png')).toBe(true)
  })

  it('tells the reason when the address cannot be fetched', async () => {
    await saveFile(async () => {
      throw new Error('this file is over the 100 MB download limit')
    })

    expect(alerts).toEqual([
      { title: 'Save failed', message: 'this file is over the 100 MB download limit' },
    ])
    expect(shared).toEqual([])
  })

  it('tells the reason when the download fails', async () => {
    downloadFailures.push(new Error('Unable to download a file: response has status 403'))
    await saveFile(report)

    expect(alerts).toEqual([
      { title: 'Save failed', message: 'Unable to download a file: response has status 403' },
    ])
    expect(shared).toEqual([])
  })
})
