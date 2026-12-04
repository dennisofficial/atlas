import { z } from 'zod'

import { dimensionSchema, terminalExitSchema, terminalIdSchema } from './ops/terminal'

const ticketSchema = z.string().min(1)
const sessionIdSchema = z.string().min(1)
const reqIdSchema = z.string().min(1)
const offsetSchema = z.number().int().min(0)
const totalBytesSchema = z.number().int().min(0)

export const terminalSocketCloseReasonSchema = z.enum(['restarted', 'draining', 'replaced'])
export type TerminalSocketCloseReason = z.infer<typeof terminalSocketCloseReasonSchema>

export const terminalSocketCursorSchema = z.strictObject({
  terminalId: terminalIdSchema,
  offset: offsetSchema,
})
export type TerminalSocketCursor = z.infer<typeof terminalSocketCursorSchema>

export const terminalSocketClientFrameSchema = z.discriminatedUnion('t', [
  z.strictObject({
    t: z.literal('attach'),
    v: z.literal(1),
    ticket: ticketSchema,
    cursors: z.array(terminalSocketCursorSchema),
  }),
  z.strictObject({ t: z.literal('input'), terminalId: terminalIdSchema, data: z.string() }),
  z.strictObject({
    t: z.literal('resize'),
    terminalId: terminalIdSchema,
    cols: dimensionSchema,
    rows: dimensionSchema,
  }),
  z.strictObject({
    t: z.literal('read'),
    terminalId: terminalIdSchema,
    offset: offsetSchema,
    reqId: reqIdSchema,
  }),
  z.strictObject({ t: z.literal('ping') }),
])
export type TerminalSocketClientFrame = z.infer<typeof terminalSocketClientFrameSchema>

export const terminalSocketReadyTerminalSchema = z.strictObject({
  terminalId: terminalIdSchema,
  offset: offsetSchema,
  totalBytes: totalBytesSchema,
  exited: terminalExitSchema.nullable(),
})
export type TerminalSocketReadyTerminal = z.infer<typeof terminalSocketReadyTerminalSchema>

export const terminalSocketServerFrameSchema = z.discriminatedUnion('t', [
  z.strictObject({
    t: z.literal('ready'),
    sessionId: sessionIdSchema,
    terminals: z.array(terminalSocketReadyTerminalSchema),
  }),
  z.strictObject({
    t: z.literal('output'),
    terminalId: terminalIdSchema,
    offset: offsetSchema,
    data: z.base64(),
  }),
  z.strictObject({
    t: z.literal('exit'),
    terminalId: terminalIdSchema,
    ...terminalExitSchema.shape,
  }),
  z.strictObject({
    t: z.literal('read'),
    terminalId: terminalIdSchema,
    reqId: reqIdSchema,
    offset: offsetSchema,
    data: z.base64(),
    totalBytes: totalBytesSchema,
    exited: terminalExitSchema.nullable(),
  }),
  z.strictObject({ t: z.literal('lost'), terminalId: terminalIdSchema }),
  z.strictObject({ t: z.literal('gap'), terminalId: terminalIdSchema, offset: offsetSchema }),
  z.strictObject({ t: z.literal('closed'), reason: terminalSocketCloseReasonSchema }),
  z.strictObject({ t: z.literal('pong'), now: z.number().int().min(0) }),
])
export type TerminalSocketServerFrame = z.infer<typeof terminalSocketServerFrameSchema>

export const TERMINAL_SOCKET_CLOSE = {
  unauthorized: 4401,
  replaced: 4409,
} as const
