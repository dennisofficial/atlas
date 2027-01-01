import { describe, expect, test } from 'bun:test'

import { createActivityRoutes, MAC_ACTIVITY_PATH } from '../activity-routes'

const routesOf = () => {
  const reported: { sessionId?: string | undefined }[] = []
  const handler = createActivityRoutes({ report: (activity) => reported.push(activity) })
  const post = (body: unknown, method = 'POST') =>
    handler(
      new Request(`http://127.0.0.1${MAC_ACTIVITY_PATH}`, {
        method,
        ...(method === 'GET' ? {} : { body: JSON.stringify(body) }),
      }),
      MAC_ACTIVITY_PATH,
    )
  return { handler, post, reported }
}

describe('the operator activity route', () => {
  test('hands the report to the mac link', async () => {
    const { post, reported } = routesOf()

    expect((await post({ sessionId: 's1' }))?.status).toBe(200)
    expect((await post({}))?.status).toBe(200)

    expect(reported).toEqual([{ sessionId: 's1' }, {}])
  })

  test('refuses anything but a well formed post', async () => {
    const { post, reported } = routesOf()

    expect((await post({ sessionId: '' }))?.status).toBe(400)
    expect((await post(undefined, 'GET'))?.status).toBe(405)
    expect(reported).toEqual([])
  })

  test('leaves other paths alone', async () => {
    const { handler } = routesOf()

    expect(
      await handler(new Request('http://127.0.0.1/desktop/health'), '/desktop/health'),
    ).toBeUndefined()
  })
})
