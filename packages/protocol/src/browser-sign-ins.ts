import { z } from 'zod'

export enum ECookieSameSite {
  Strict = 'Strict',
  Lax = 'Lax',
  None = 'None',
}

export enum ECookiePriority {
  Low = 'Low',
  Medium = 'Medium',
  High = 'High',
}

export enum ECookieSourceScheme {
  Unset = 'Unset',
  NonSecure = 'NonSecure',
  Secure = 'Secure',
}

export const SIGN_IN_FILE_VERSION = 1

export const SIGN_IN_FILE_MAX_BYTES = 6 * 1024 * 1024

export const SIGN_IN_MAX_SITES = 10

const HOST_NAME =
  /^(?=.{1,253}$)([a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?\.)+[a-z]([a-z0-9-]*[a-z0-9])?$/

export const signInSiteSchema = z
  .string()
  .overwrite((value) => value.trim().toLowerCase())
  .regex(HOST_NAME, 'Use a host name such as stripe.com.')

export const isHostInSites = ({
  host,
  sites,
}: {
  host: string
  sites: readonly string[]
}): boolean => {
  const bare = host.replace(/^\./, '').toLowerCase()
  return sites.some((site) => bare === site || bare.endsWith(`.${site}`))
}

export const signInCookieSchema = z.strictObject({
  name: z.string(),
  value: z.string(),
  domain: z.string().min(1),
  path: z.string().min(1),
  expires: z.number().positive().optional(),
  httpOnly: z.boolean(),
  secure: z.boolean(),
  sameSite: z.enum(ECookieSameSite).optional(),
  priority: z.enum(ECookiePriority),
  sourceScheme: z.enum(ECookieSourceScheme),
  sourcePort: z.int().min(-1).max(65_535),
  partitionKey: z
    .strictObject({ topLevelSite: z.string().min(1), hasCrossSiteAncestor: z.boolean() })
    .optional(),
})

export const signInFileSchema = z
  .strictObject({
    version: z.literal(SIGN_IN_FILE_VERSION),
    copiedAt: z.iso.datetime(),
    profileId: z.string().min(1),
    sites: z.array(signInSiteSchema).min(1).max(SIGN_IN_MAX_SITES),
    cookies: z.array(signInCookieSchema),
  })
  .superRefine((file, context) => {
    if (file.cookies.every((cookie) => isHostInSites({ host: cookie.domain, sites: file.sites })))
      return
    context.addIssue({
      code: 'custom',
      message: 'The sign-in file holds a cookie outside its sites.',
    })
  })

export type SignInCookie = z.infer<typeof signInCookieSchema>
export type SignInFile = z.infer<typeof signInFileSchema>
