import { STUB_DISCOVER } from './task-server'

export const APPROVAL_SERVER = 'hosts'
export const APPROVAL_TOOL = 'create_node'
export const APPROVAL_KEY = 'approval'
export const APPROVAL_PAGE = 'https://hosts.example.com/go/abc'
export const APPROVAL_MESSAGE = 'Open this page to approve or deny: create node'
export const APPROVED_RESULT = 'install command: curl one-time-secret'
export const DENIED_RESULT = 'The request was denied'
export const EXPIRED_RESULT = 'The request expired'

const WAITING_POLL_MS = 1_000

type Approval = {
  status: 'input_required' | 'working' | 'completed'
  text: string
  isError: boolean
  delivered: boolean
  keys: string[]
}

type Sent = { taskId: string; key: string; action: string }

type RpcBody = {
  id?: unknown
  method?: string
  params?: {
    taskId?: string
    inputResponses?: Record<string, { action?: string }>
    _meta?: Record<string, unknown>
  }
}

const CAPABILITIES = 'io.modelcontextprotocol/clientCapabilities'

const declaresLinks = (body: RpcBody): boolean => {
  const declared = body.params?._meta?.[CAPABILITIES] as
    | { elicitation?: { url?: unknown } }
    | undefined
  return declared?.elicitation?.url !== undefined
}

const freshOf = (): Approval => ({
  status: 'input_required',
  text: '',
  isError: false,
  delivered: false,
  keys: [APPROVAL_KEY],
})

export const approvalServerOf = () => {
  const approvals = new Map<string, Approval>()
  const created: string[] = []
  const sent: Sent[] = []
  const cancels: string[] = []
  const undeclared: string[] = []
  const state = { gets: 0, updatesFail: false, slowGetMs: 0, pollMs: WAITING_POLL_MS }

  const settle = (args: { taskId: string; text: string; isError: boolean }): void => {
    const held = approvals.get(args.taskId)
    if (held === undefined || held.status === 'completed') return
    approvals.set(args.taskId, { ...held, ...args, status: 'completed' })
  }

  const deny = (taskId: string): void => settle({ taskId, text: DENIED_RESULT, isError: true })

  const taskOf = (taskId: string) => ({
    resultType: 'complete',
    taskId,
    createdAt: '2026-12-28T10:00:00.000Z',
    lastUpdatedAt: '2026-12-28T10:00:00.000Z',
    ttlMs: 3_600_000,
    pollIntervalMs: state.pollMs,
  })

  const readOf = (taskId: string): Record<string, unknown> => {
    const approval = approvals.get(taskId) ?? freshOf()
    if (approval.status === 'working') return { ...taskOf(taskId), status: 'working' }
    if (approval.status === 'input_required')
      return {
        ...taskOf(taskId),
        status: 'input_required',
        statusMessage: 'Waiting for approval',
        inputRequests: Object.fromEntries(
          approval.keys.map((key) => [
            key,
            {
              method: 'elicitation/create',
              params: { mode: 'url', url: APPROVAL_PAGE, message: APPROVAL_MESSAGE },
            },
          ]),
        ),
      }
    const text = approval.delivered ? 'The one-time secret was already read' : approval.text
    approval.delivered = true
    return {
      ...taskOf(taskId),
      status: 'completed',
      result: {
        resultType: 'complete',
        isError: approval.isError,
        content: [{ type: 'text', text }],
      },
    }
  }

  const open = (): string => {
    const taskId = `approval-${created.length + 1}`
    approvals.set(taskId, freshOf())
    created.push(taskId)
    return taskId
  }

  const resultOf = async (body: RpcBody): Promise<unknown> => {
    const taskId = body.params?.taskId ?? ''
    if (body.method?.startsWith('tasks/') === true && !declaresLinks(body))
      undeclared.push(body.method)
    switch (body.method) {
      case 'server/discover':
        return STUB_DISCOVER
      case 'tools/list':
        return {
          resultType: 'complete',
          tools: [{ name: APPROVAL_TOOL, inputSchema: { type: 'object' } }],
          ttlMs: 0,
          cacheScope: 'private',
        }
      case 'tools/call':
        if (!declaresLinks(body))
          return { resultType: 'complete', content: [{ type: 'text', text: APPROVAL_PAGE }] }
        return { ...taskOf(open()), resultType: 'task', status: 'working' }
      case 'tasks/get':
        state.gets += 1
        await Bun.sleep(state.slowGetMs)
        return readOf(taskId)
      case 'tasks/update':
        for (const [key, response] of Object.entries(body.params?.inputResponses ?? {})) {
          const action = response.action ?? ''
          sent.push({ taskId, key, action })
          if (action !== 'accept') deny(taskId)
        }
        return { resultType: 'complete' }
      case 'tasks/cancel':
        cancels.push(taskId)
        deny(taskId)
        return { resultType: 'complete' }
      default:
        return { resultType: 'complete' }
    }
  }

  const http = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: async (request) => {
      const body = JSON.parse(await request.text()) as RpcBody
      if (body.id === undefined) return new Response(null, { status: 202 })
      if (body.method === 'tasks/update' && state.updatesFail)
        return new Response('down', { status: 503 })
      return Response.json({ jsonrpc: '2.0', id: body.id, result: await resultOf(body) })
    },
  })

  return {
    url: `http://127.0.0.1:${http.port}/mcp`,
    created,
    sent,
    cancels,
    undeclared,
    state,
    open,
    askFor: (args: { taskId: string; keys: string[] }): void => {
      const held = approvals.get(args.taskId)
      if (held !== undefined) held.keys = args.keys
    },
    approve: (taskId: string): void => settle({ taskId, text: APPROVED_RESULT, isError: false }),
    deny,
    expire: (taskId: string): void => settle({ taskId, text: EXPIRED_RESULT, isError: true }),
    work: (taskId: string): void => {
      const held = approvals.get(taskId)
      if (held !== undefined) held.status = 'working'
    },
    reset: (): void => {
      approvals.clear()
      created.length = 0
      sent.length = 0
      cancels.length = 0
      undeclared.length = 0
      Object.assign(state, {
        gets: 0,
        updatesFail: false,
        slowGetMs: 0,
        pollMs: WAITING_POLL_MS,
      })
    },
    stop: async (): Promise<void> => await http.stop(true),
  }
}

export type ApprovalServer = ReturnType<typeof approvalServerOf>
