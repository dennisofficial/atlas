import { describe, expect, it } from 'bun:test'

import { openFileUri, openResolvedUri } from '../files/file-open'

describe('openFileUri', () => {
  it('opens the stored download URL the source resolved', () => {
    const opened: string[] = []
    const handled = openFileUri({
      uri: 'https://blob/report.pdf',
      open: async (target) => {
        opened.push(target)
      },
    })
    expect(handled).toBe(true)
    expect(opened).toEqual(['https://blob/report.pdf'])
  })

  it('does not claim success without a URL', () => {
    const opened: string[] = []
    const handled = openFileUri({
      uri: undefined,
      open: async (target) => {
        opened.push(target)
      },
    })
    expect(handled).toBe(false)
    expect(opened).toEqual([])
  })
})

describe('openResolvedUri', () => {
  it('opens the URL downloaded at press time, not the URL the preview loaded', async () => {
    const opened: string[] = []
    let signed = 'https://blob/report.pdf?expires=preview'
    const preview = signed
    signed = 'https://blob/report.pdf?expires=fresh'

    const handled = await openResolvedUri({
      resolve: async () => signed,
      open: async (target) => {
        opened.push(target)
      },
    })

    expect(handled).toBe(true)
    expect(opened).toEqual(['https://blob/report.pdf?expires=fresh'])
    expect(opened).not.toContain(preview)
  })

  it('opens nothing and claims no success when the fresh download finds no file', async () => {
    const opened: string[] = []
    const handled = await openResolvedUri({
      resolve: async () => undefined,
      open: async (target) => {
        opened.push(target)
      },
    })
    expect(handled).toBe(false)
    expect(opened).toEqual([])
  })

  it('opens nothing when the fresh download fails', async () => {
    const opened: string[] = []
    const handled = await openResolvedUri({
      resolve: async () => {
        throw new Error('expired')
      },
      open: async (target) => {
        opened.push(target)
      },
    })
    expect(handled).toBe(false)
    expect(opened).toEqual([])
  })
})
