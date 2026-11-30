import {
  EReturnResult,
  EReturnSurface,
  returnLinkOf,
  returnPortOf,
  returnSurfaceOf,
  returnTargetOf,
  startLinkOf,
  usableTargetOf,
  type ReturnOutcome,
} from '@dltech/atlas-core'
import type { Db } from '@dltech/atlas-db'
import { z } from 'zod'

import { clearedReturnCookie, returnCookieIn, returnCookieOf } from './cookie'
import { sealJson, unsealJson, type JsonCipher } from './seal'
import { BrowserReturnStore, recordedTargetOf, type BrowserReturnRow } from './store'

export type BrowserReturnServiceArgs = {
  db: Db
  cipher: JsonCipher
  publicUrl: string
  webOrigin: string
  now?: (() => Date) | undefined
}

export type BrowserReturnBeginRequest = {
  flow: string
  state: string
  userId?: string | undefined
  providerUrl: string
  callbackPath: string
  webPath: string
  ttlMs?: number | undefined
}

export type BrowserReturnBeginAnswer = { startUrl: string; expiresAt: Date }

export type BrowserReturnStartRequest = {
  state: string
  surface?: string | null | undefined
  port?: string | number | null | undefined
}

export type BrowserReturnStartAnswer =
  | { kind: 'redirect'; location: string; cookie: string }
  | { kind: 'expired'; location: string }

export type BrowserReturnAnswerRequest = {
  state: string
  cookieHeader: string | undefined
  outcome: ReturnOutcome
  fallbackWebPath: string
}

export type BrowserReturnClaim = { userId: string | undefined; row: BrowserReturnRow }

export type BrowserReturnCallbackAnswer = { location: string; clearCookie: string }

const DEFAULT_TTL_MS = 10 * 60_000

const UNKNOWN_PAGE_PATH = '/'

export const EXPIRED_START_REASON = 'That sign-in link expired. Tap Sign in again.'

const pendingSchema = z.object({ providerUrl: z.string() })

const providerUrlOf = (args: { cipher: JsonCipher; sealed: string }): string | undefined => {
  try {
    return unsealJson({ cipher: args.cipher, sealed: args.sealed, schema: pendingSchema })
      .providerUrl
  } catch {
    return undefined
  }
}

export class BrowserReturnService {
  private readonly store: BrowserReturnStore
  private readonly now: () => Date

  constructor(private readonly args: BrowserReturnServiceArgs) {
    this.store = new BrowserReturnStore(args.db)
    this.now = args.now ?? (() => new Date())
  }

  async begin(request: BrowserReturnBeginRequest): Promise<BrowserReturnBeginAnswer> {
    const expiresAt = new Date(this.now().getTime() + (request.ttlMs ?? DEFAULT_TTL_MS))
    await this.store.insert({
      state: request.state,
      flow: request.flow,
      userId: request.userId ?? null,
      surface: EReturnSurface.Web,
      port: null,
      providerUrlSealed: sealJson({
        cipher: this.args.cipher,
        value: { providerUrl: request.providerUrl },
      }),
      callbackPath: request.callbackPath,
      webPath: request.webPath,
      expiresAt,
    })
    return {
      startUrl: startLinkOf({ origin: this.args.publicUrl, state: request.state }),
      expiresAt,
    }
  }

  async claim(args: { state: string; flow: string }): Promise<BrowserReturnClaim | null> {
    const open = await this.store.findOpen({ state: args.state, now: this.now() })
    if (open === null || open.flow !== args.flow) return null
    const row = await this.store.take({ state: args.state, now: this.now() })
    return row === null ? null : { userId: row.userId ?? undefined, row }
  }

  async start(request: BrowserReturnStartRequest): Promise<BrowserReturnStartAnswer> {
    const known = await this.store.find({ state: request.state })
    const row = known !== null && known.expiresAt.getTime() > this.now().getTime() ? known : null
    const target = usableTargetOf({
      surface: returnSurfaceOf(request.surface) ?? EReturnSurface.Web,
      port: returnPortOf(request.port),
    })
    const providerUrl =
      row === null
        ? undefined
        : providerUrlOf({ cipher: this.args.cipher, sealed: row.providerUrlSealed })
    if (row === null || providerUrl === undefined)
      return {
        kind: 'expired',
        location: returnLinkOf({
          target,
          webOrigin: this.args.webOrigin,
          path: known?.webPath ?? UNKNOWN_PAGE_PATH,
          state: request.state,
          outcome: { result: EReturnResult.Failed, reason: EXPIRED_START_REASON },
        }),
      }
    await this.store.recordTarget({ state: row.state, target })
    return {
      kind: 'redirect',
      location: providerUrl,
      cookie: returnCookieOf({
        cipher: this.args.cipher,
        cookie: { state: row.state, ...target },
        path: row.callbackPath,
      }),
    }
  }

  async answer(request: BrowserReturnAnswerRequest): Promise<BrowserReturnCallbackAnswer> {
    const row = await this.store.take({ state: request.state, now: this.now() })
    return this.answerFor({ request, row })
  }

  answerClaimed(args: {
    claim: BrowserReturnClaim | null
    request: BrowserReturnAnswerRequest
  }): BrowserReturnCallbackAnswer {
    if (args.claim === null)
      return this.answerFor({
        request: { ...args.request, cookieHeader: undefined },
        row: null,
      })
    return this.answerFor({ request: args.request, row: args.claim.row })
  }

  private answerFor(args: {
    request: BrowserReturnAnswerRequest
    row: BrowserReturnRow | null
  }): BrowserReturnCallbackAnswer {
    const { request, row } = args
    const target = returnTargetOf({
      state: request.state,
      cookie: returnCookieIn({ cipher: this.args.cipher, header: request.cookieHeader }),
      recorded: recordedTargetOf(row),
    })
    const location = returnLinkOf({
      target,
      webOrigin: this.args.webOrigin,
      path: row?.webPath ?? request.fallbackWebPath,
      state: request.state,
      outcome: request.outcome,
    })
    const clearCookie = clearedReturnCookie({ path: row?.callbackPath ?? UNKNOWN_PAGE_PATH })
    return { location, clearCookie }
  }
}
