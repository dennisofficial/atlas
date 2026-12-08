import { createSign } from 'node:crypto'
import { z } from 'zod'

export const ATLAS_APPLE_APP_ID = '6830310759'
const TOKEN_LIFETIME_S = 900
const TOKEN_REFRESH_MARGIN_S = 60
const TESTER_BUILD_STATE = 'IN_BETA_TESTING'

export type FetchLike = (
  url: string,
  init: { headers: Record<string, string> },
) => Promise<Response>

export interface IAppStoreConnectCredentials {
  keyId: string
  issuerId: string
  privateKey: string
}

export const BUILDS_URL =
  `https://api.appstoreconnect.apple.com/v1/builds?filter[app]=${ATLAS_APPLE_APP_ID}` +
  '&filter[processingState]=VALID&filter[expired]=false&sort=-uploadedDate&limit=20' +
  '&include=buildBetaDetail&fields[builds]=version,uploadedDate,processingState,expired,buildBetaDetail' +
  '&fields[buildBetaDetails]=externalBuildState,internalBuildState'

const buildsResponseSchema = z.object({
  data: z.array(
    z.object({
      attributes: z.object({ version: z.string() }),
      relationships: z
        .object({
          buildBetaDetail: z.object({ data: z.object({ id: z.string() }).nullable() }).optional(),
        })
        .optional(),
    }),
  ),
  included: z
    .array(
      z.object({
        type: z.string(),
        id: z.string(),
        attributes: z.object({ externalBuildState: z.string().optional() }).optional(),
      }),
    )
    .optional(),
})

export const compareVersions = ({ left, right }: { left: string; right: string }): number => {
  const leftParts = left.split('.').map(Number)
  const rightParts = right.split('.').map(Number)
  for (let index = 0; index < Math.max(leftParts.length, rightParts.length); index++) {
    const difference = (leftParts[index] ?? 0) - (rightParts[index] ?? 0)
    if (difference !== 0) return difference
  }
  return 0
}

export const newestTesterBuildOf = (body: unknown): string | null => {
  const parsed = buildsResponseSchema.parse(body)
  const testerDetailIds = new Set(
    (parsed.included ?? [])
      .filter(
        (item) =>
          item.type === 'buildBetaDetails' &&
          item.attributes?.externalBuildState === TESTER_BUILD_STATE,
      )
      .map((item) => item.id),
  )
  const versions = parsed.data
    .filter((build) => {
      const detailId = build.relationships?.buildBetaDetail?.data?.id
      return detailId !== undefined && testerDetailIds.has(detailId)
    })
    .map((build) => build.attributes.version)
  return versions.reduce<string | null>(
    (newest, version) =>
      newest === null || compareVersions({ left: version, right: newest }) > 0 ? version : newest,
    null,
  )
}

const base64url = (value: string | Buffer): string => Buffer.from(value).toString('base64url')

export const signAppStoreConnectToken = (args: {
  credentials: IAppStoreConnectCredentials
  nowS: number
}): string => {
  const header = base64url(
    JSON.stringify({ alg: 'ES256', kid: args.credentials.keyId, typ: 'JWT' }),
  )
  const payload = base64url(
    JSON.stringify({
      iss: args.credentials.issuerId,
      iat: args.nowS,
      exp: args.nowS + TOKEN_LIFETIME_S,
      aud: 'appstoreconnect-v1',
    }),
  )
  const signature = createSign('SHA256')
    .update(`${header}.${payload}`)
    .sign({ key: args.credentials.privateKey.replace(/\\n/g, '\n'), dsaEncoding: 'ieee-p1363' })
  return `${header}.${payload}.${base64url(signature)}`
}

export class AppStoreConnectClient {
  private token: { value: string; expiresAtS: number } | null = null

  constructor(
    private readonly deps: {
      credentials: IAppStoreConnectCredentials
      fetch: FetchLike
      now: () => number
    },
  ) {}

  async newestTesterBuild(): Promise<string | null> {
    const response = await this.deps.fetch(BUILDS_URL, {
      headers: { Authorization: `Bearer ${this.currentToken()}` },
    })
    if (!response.ok) throw new Error(`App Store Connect answered ${response.status}`)
    return newestTesterBuildOf(await response.json())
  }

  private currentToken(): string {
    const nowS = Math.floor(this.deps.now() / 1000)
    if (this.token !== null && nowS < this.token.expiresAtS - TOKEN_REFRESH_MARGIN_S) {
      return this.token.value
    }
    const value = signAppStoreConnectToken({ credentials: this.deps.credentials, nowS })
    this.token = { value, expiresAtS: nowS + TOKEN_LIFETIME_S }
    return value
  }
}
