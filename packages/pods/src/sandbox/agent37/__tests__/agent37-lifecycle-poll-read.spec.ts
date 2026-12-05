import { describe, expect, it } from 'bun:test'

import { Agent37Error, type Agent37Client } from '../agent37-client'
import { settleAgent37Instance } from '../agent37-lifecycle'
import { clientOf } from './agent37-lifecycle.fixtures'

describe('settleAgent37Instance on a read that fails', () => {
  it('reads again after a read that times out or cannot reach Agent37', async () => {
    const failures: unknown[] = [
      new DOMException('The operation timed out', 'TimeoutError'),
      Object.assign(new TypeError('ECONNREFUSED: Unable to connect'), { code: 'ECONNREFUSED' }),
      new Agent37Error({ status: 503, code: 'unknown', retryable: true }),
    ]
    const lines: string[] = []
    const get: Agent37Client['get'] = async ({ id }) => {
      const failure = failures.shift()
      if (failure !== undefined) throw failure
      return { id, status: 'running', url: '' }
    }
    const { client } = clientOf({ get })

    const instance = await settleAgent37Instance({
      client,
      id: 'inst-1',
      pollMs: 1,
      log: (line) => lines.push(line),
    })

    expect(instance.status).toBe('running')
    expect(lines.filter((line) => line.includes('reading it again'))).toHaveLength(3)
  })

  it('fails on a refusal that another read cannot change', async () => {
    const get: Agent37Client['get'] = async () => {
      throw new Agent37Error({ status: 401, code: 'unauthorized', retryable: false })
    }
    const { client } = clientOf({ get })

    await expect(settleAgent37Instance({ client, id: 'inst-1', pollMs: 1 })).rejects.toThrow(
      '401 unauthorized',
    )
  })

  it.each([
    ['a TypeError not from fetch', new TypeError('instance.status is not a function')],
    ['a parse error', new SyntaxError('Unexpected token <')],
    [
      'a coded error that is not a network failure',
      Object.assign(new Error('bad'), { code: 'ERR_INVALID_ARG_VALUE' }),
    ],
    ['an abort', new DOMException('aborted', 'AbortError')],
  ])('fails on %s instead of reading again', async (_name, thrown) => {
    let reads = 0
    const get: Agent37Client['get'] = async () => {
      reads += 1
      throw thrown
    }
    const { client } = clientOf({ get })

    await expect(settleAgent37Instance({ client, id: 'inst-1', pollMs: 1 })).rejects.toBe(thrown)
    expect(reads).toBe(1)
  })
})
