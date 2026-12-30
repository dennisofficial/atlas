import { createApiClient, type ApiClient } from '@dltech/atlas-api-router'

export const answered = (data: unknown): Response => Response.json({ result: { data } })

export const refused = ({
  status,
  message,
  code,
}: {
  status: number
  message: string
  code?: string | undefined
}): Response =>
  Response.json(
    {
      error: {
        message,
        code: -32603,
        data: {
          httpStatus: status,
          ...(code === undefined ? {} : { details: { code, message } }),
        },
      },
    },
    { status },
  )

export const apiAnswering = (replies: Record<string, () => Response>): ApiClient =>
  createApiClient({
    baseUrl: 'https://api.atlas.test',
    fetchFn: Object.assign(
      async (input: string | URL | Request) => {
        const procedure = new URL(String(input)).pathname.split('/').at(-1) ?? ''
        const reply = replies[procedure]
        if (reply === undefined) throw new Error(`no reply for ${procedure}`)
        return reply()
      },
      { preconnect: () => undefined },
    ),
  })
