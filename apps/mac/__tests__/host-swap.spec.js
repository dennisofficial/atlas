import { describe, expect, test } from 'bun:test'

import { swapHost } from '../host-swap.js'

function fakeHosts({ failing = [] } = {}) {
  const events = []
  const start = (webRoot) => {
    events.push(`start ${webRoot}`)
    const page = failing.includes(webRoot)
      ? Promise.reject(new Error(`${webRoot} did not start`))
      : Promise.resolve({ url: `https://127.0.0.1:4000/${webRoot}` })
    page.catch(() => undefined)
    return {
      webRoot,
      page,
      stop: async () => {
        events.push(`stop ${webRoot}`)
      },
    }
  }
  const show = async (page) => {
    events.push(`show ${page.url}`)
  }
  return { events, start, show }
}

describe('swapHost', () => {
  test('stops the running host before the new one starts so it can bind the same origin', async () => {
    const hosts = fakeHosts()
    const current = hosts.start('old')
    hosts.events.length = 0

    const swap = await swapHost({ current, webRoot: 'new', start: hosts.start, show: hosts.show })

    expect(swap.swapped).toBe(true)
    expect(swap.host.webRoot).toBe('new')
    expect(hosts.events).toEqual(['stop old', 'start new', 'show https://127.0.0.1:4000/new'])
  })

  test('starts the previous interface again when the new one fails', async () => {
    const hosts = fakeHosts({ failing: ['new'] })
    const current = hosts.start('old')
    hosts.events.length = 0

    const swap = await swapHost({ current, webRoot: 'new', start: hosts.start, show: hosts.show })

    expect(swap.swapped).toBe(false)
    expect(swap.host.webRoot).toBe('old')
    expect(hosts.events).toEqual([
      'stop old',
      'start new',
      'stop new',
      'start old',
      'show https://127.0.0.1:4000/old',
    ])
  })

  test('reports the failure when neither interface starts', async () => {
    const hosts = fakeHosts({ failing: ['new', 'old'] })
    const current = { webRoot: 'old', stop: async () => undefined }

    await expect(
      swapHost({ current, webRoot: 'new', start: hosts.start, show: hosts.show }),
    ).rejects.toThrow('old did not start')
  })
})
