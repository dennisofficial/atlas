import { describe, expect, it } from 'bun:test'

import { catalogueOf } from '../catalogue-source'
import { fakeCloud, fakeDaemon } from './support'

describe('a catalogue built without a snapshot', () => {
  it.each([
    { label: 'an Error', thrown: new TypeError('cloud is down'), detail: 'cloud is down' },
    {
      label: 'an object with a message',
      thrown: { message: 'cloud is down' },
      detail: '[object Object]',
    },
  ])('logs why it is missing when the cloud throws $label', async ({ thrown, detail }) => {
    const logged: string[] = []
    const cloud = {
      ...fakeCloud({ entries: [] }),
      entries: () => {
        throw thrown
      },
    }

    const catalogue = await catalogueOf({
      ctx: { ...fakeDaemon({}).ctx, log: (line) => logged.push(line) },
      options: { cloud: () => cloud },
      directory: '/repo',
    })

    expect(catalogue).toBeNull()
    expect(logged).toEqual([`skills could not be read: ${detail}`])
  })
})
