import { createHash } from 'node:crypto'
import type { EDefinitionOrigin } from '@dltech/atlas-core'
import type { Db } from '@dltech/atlas-db'
import type { MediaStore } from '@dltech/atlas-media'
import {
  EMcpIconFreshness,
  EMcpIconOutcome,
  iconFreshness,
  iconHostOf,
  serverIconCandidatesOf,
  type McpIconCandidates,
} from '@dltech/atlas-plugin-mcp/core'
import type { PodMcpIcon, PodMcpServerInfo } from '@dltech/atlas-plugin-sdk'

import { guardedFetch, type HostResolver } from '../mcp-oauth/ssrf'
import type { OAuthFetch } from '../mcp-oauth/types'
import { brandDomainOf, isRegistrableHost } from './brand-domain'
import { EBrandLookup, type BrandLookup } from './context-dev'
import { IconBytesCache, IconMissCache } from './icon-bytes-cache'
import { iconMediaTypeOfFile, iconPathnameOf, iconUrlOf, type EIconMediaType } from './icon-files'
import {
  gatherBrandIcons,
  gatherServerIcons,
  hasIcons,
  type GatheredIcons,
  type SlotIcons,
} from './icon-sources'
import { IconThrottle, MAX_BACKGROUND_REFRESHES } from './icon-throttle'
import { themedFilesOf, type IconBytesLoader } from './icon-theming'
import { McpIconRows, type IconOwner, type McpIconRow } from './mcp-icon-rows'

export type McpIconServiceArgs = {
  db: Db
  media: MediaStore | undefined
  fetch: OAuthFetch
  brand: BrandLookup
  publicUrl: string
  background: { keepAlive(work: Promise<unknown>): void }
  now?: (() => Date) | undefined
  resolveHost?: HostResolver | undefined
  allowLocalTargets?: boolean | undefined
}

export type McpIconRequest = {
  name: string
  owner: IconOwner
  layer?: EDefinitionOrigin | undefined
  url?: string | undefined
  serverInfo?: PodMcpServerInfo | undefined
}

type Resolution = { row: McpIconRow | undefined; transient?: boolean }

type ResolveArgs = {
  host: string
  owner: string
  candidates: McpIconCandidates
  serverRef: string | undefined
  known: McpIconRow | undefined
}

const BACKGROUND_OWNER = 'background'

export type IconsOfHostsOptions = { ownerKey?: string | undefined }

const refOf = (src: string): string =>
  src.startsWith('data:') ? `data:${createHash('sha256').update(src).digest('hex')}` : src

const firstRefOf = (candidates: McpIconCandidates): string | undefined => {
  const first = candidates.light[0] ?? candidates.dark[0]
  return first === undefined ? undefined : refOf(first.src)
}

export class McpIconService {
  private readonly rows: McpIconRows

  private readonly guarded: OAuthFetch

  private readonly inflight = new Map<string, Promise<Resolution>>()

  private readonly theming = new Map<string, Promise<void>>()

  private readonly bytes = new IconBytesCache()

  private readonly misses = new IconMissCache(() => this.now().getTime())

  private readonly throttle: IconThrottle

  constructor(private readonly args: McpIconServiceArgs) {
    this.rows = new McpIconRows(args.db)
    this.throttle = new IconThrottle(() => this.now().getTime())
    this.guarded = guardedFetch({
      fetch: args.fetch,
      allowLocalTargets: args.allowLocalTargets ?? false,
      resolveHost: args.resolveHost,
    })
  }

  async resolve(request: McpIconRequest): Promise<PodMcpIcon | undefined> {
    if (this.args.media === undefined) return undefined
    const host = iconHostOf(request)
    if (host === undefined || !isRegistrableHost(host)) return undefined
    const candidates = serverIconCandidatesOf({
      serverInfo: request.serverInfo,
      serverUrl: request.url,
    })
    const serverRef = firstRefOf(candidates)
    const known = await this.rows.read(host)
    const settled =
      (known !== undefined && this.isCurrent({ row: known, serverRef })) ||
      this.throttle.isCooling(host)
        ? { row: known }
        : await this.resolveOnce({
            host,
            owner: request.owner.userId,
            candidates,
            serverRef,
            known,
          })
    await this.rows.markServer({
      owner: request.owner,
      layer: request.layer,
      name: request.name,
      host,
    })
    this.themeInBackground(settled.row)
    return this.urlsOf(settled.row)
  }

  async iconsOfHosts(
    hosts: readonly string[],
    options: IconsOfHostsOptions = {},
  ): Promise<Map<string, PodMcpIcon>> {
    const wanted = [...new Set(hosts)].filter(isRegistrableHost)
    const found = new Map<string, McpIconRow>()
    for (const row of await this.rows.readMany(wanted)) {
      found.set(row.host, row)
      this.themeInBackground(row)
    }
    let started = 0
    for (const host of wanted) {
      if (started >= MAX_BACKGROUND_REFRESHES) break
      const row = found.get(host)
      if (row !== undefined && this.isFresh(row)) continue
      if (row?.outcome === EMcpIconOutcome.Server) continue
      if (this.throttle.isCooling(host)) continue
      started += 1
      this.args.background.keepAlive(
        this.resolveOnce({
          host,
          owner: options.ownerKey ?? BACKGROUND_OWNER,
          candidates: { light: [], dark: [] },
          serverRef: undefined,
          known: row,
        }),
      )
    }
    const icons = new Map<string, PodMcpIcon>()
    for (const [host, row] of found) {
      const urls = this.urlsOf(row)
      if (urls !== undefined) icons.set(host, urls)
    }
    return icons
  }

  async bytesOf(
    file: string,
  ): Promise<{ bytes: Uint8Array; mediaType: EIconMediaType } | undefined> {
    const mediaType = iconMediaTypeOfFile(file)
    if (mediaType === undefined || this.args.media === undefined) return undefined
    const cached = this.bytes.get(file)
    if (cached !== undefined) return { bytes: cached, mediaType }
    if (this.misses.has(file)) return undefined
    const stored = await this.args.media.read({ pathname: iconPathnameOf(file) })
    if (stored === null) {
      this.misses.add(file)
      return undefined
    }
    this.bytes.set({ file, bytes: stored })
    return { bytes: stored, mediaType }
  }

  private now(): Date {
    return this.args.now?.() ?? new Date()
  }

  private isFresh(row: McpIconRow): boolean {
    return (
      iconFreshness({
        resolvedAt: row.resolvedAt,
        outcome: row.outcome as EMcpIconOutcome,
        now: this.now(),
      }) === EMcpIconFreshness.Fresh
    )
  }

  private isCurrent(args: { row: McpIconRow; serverRef: string | undefined }): boolean {
    if (!this.isFresh(args.row)) return false
    return args.serverRef === undefined || args.row.sourceRef === args.serverRef
  }

  private urlsOf(row: McpIconRow | undefined): PodMcpIcon | undefined {
    if (row === undefined) return undefined
    const light = row.lightFile === null ? undefined : this.urlOf(row.lightFile)
    const dark = row.darkFile === null ? undefined : this.urlOf(row.darkFile)
    if (light === undefined && dark === undefined) return undefined
    return {
      ...(light === undefined ? {} : { light }),
      ...(dark === undefined ? {} : { dark }),
      ...(row.lightEdge === true ? { lightEdge: true } : {}),
      ...(row.darkEdge === true ? { darkEdge: true } : {}),
    }
  }

  private themeInBackground(row: McpIconRow | undefined): void {
    if (row === undefined || row.themedAt !== null) return
    if (row.lightFile === null && row.darkFile === null) return
    if (this.theming.has(row.host)) return
    const work = this.themeStored(row)
      .catch(() => undefined)
      .finally(() => this.theming.delete(row.host))
    this.theming.set(row.host, work)
    this.args.background.keepAlive(work)
  }

  private async themeStored(row: McpIconRow): Promise<void> {
    const themed = await themedFilesOf({
      light: row.lightFile,
      dark: row.darkFile,
      load: (file) => this.bytesOf(file),
    })
    if (themed === undefined) return
    await this.rows.writeTheming({
      host: row.host,
      lightFile: themed.light,
      darkFile: themed.dark,
      lightEdge: themed.lightEdge === true,
      darkEdge: themed.darkEdge === true,
      themedAt: this.now(),
    })
  }

  private urlOf(file: string): string {
    return iconUrlOf({ publicUrl: this.args.publicUrl, file })
  }

  private resolveOnce(args: ResolveArgs): Promise<Resolution> {
    const running = this.inflight.get(args.host)
    if (running !== undefined) return running
    const work = this.resolveUnlessSettled(args)
      .then((resolution) => {
        if (resolution.transient === true) this.throttle.cool(args.host)
        return resolution
      })
      .finally(() => this.inflight.delete(args.host))
    this.inflight.set(args.host, work)
    return work
  }

  private async resolveUnlessSettled(args: ResolveArgs): Promise<Resolution> {
    const latest = await this.rows.read(args.host)
    if (latest !== undefined && this.isCurrent({ row: latest, serverRef: args.serverRef })) {
      return { row: latest }
    }
    return await this.resolveFresh({ ...args, known: latest ?? args.known })
  }

  private async resolveFresh(args: ResolveArgs): Promise<Resolution> {
    try {
      const server = await gatherServerIcons({ candidates: args.candidates, fetch: this.guarded })
      if (hasIcons(server.icons)) {
        return await this.store({ ...args, outcome: EMcpIconOutcome.Server, icons: server.icons })
      }
      const brand = await this.gatherBrand({
        host: args.host,
        owner: args.owner,
        serverTransient: server.transient,
      })
      if (brand === undefined) return { row: args.known, transient: true }
      if (hasIcons(brand.icons)) {
        return await this.store({ ...args, outcome: EMcpIconOutcome.Brand, icons: brand.icons })
      }
      return await this.store({ ...args, outcome: EMcpIconOutcome.None, icons: {} })
    } catch {
      return { row: args.known, transient: true }
    }
  }

  private async gatherBrand(args: {
    host: string
    owner: string
    serverTransient: boolean
  }): Promise<GatheredIcons | undefined> {
    if (args.serverTransient || !this.args.brand.isConfigured()) return undefined
    const domain = brandDomainOf(args.host)
    if (domain === undefined) return { icons: {}, transient: false }
    if (!this.throttle.allowLookup(args.owner)) return undefined
    const lookup = await this.args.brand.lookup(domain)
    if (lookup.kind === EBrandLookup.Transient) return undefined
    if (lookup.kind === EBrandLookup.None) return { icons: {}, transient: false }
    const gathered = await gatherBrandIcons({ pick: lookup.pick, fetch: this.guarded })
    return gathered.transient && !hasIcons(gathered.icons) ? undefined : gathered
  }

  private async store(args: {
    host: string
    serverRef: string | undefined
    outcome: EMcpIconOutcome
    icons: SlotIcons
  }): Promise<Resolution> {
    const media = this.args.media
    if (media === undefined) return { row: undefined }
    const distinct = new Map<string, NonNullable<SlotIcons['light']>>()
    for (const icon of [args.icons.light, args.icons.dark]) {
      if (icon !== undefined) distinct.set(icon.file, icon)
    }
    for (const icon of distinct.values()) {
      await media.put({
        pathname: iconPathnameOf(icon.file),
        bytes: icon.bytes,
        mediaType: icon.mediaType,
      })
    }
    const load: IconBytesLoader = async (file) => distinct.get(file)
    const themed = await themedFilesOf({
      light: args.icons.light?.file ?? null,
      dark: args.icons.dark?.file ?? null,
      load,
    })
    const now = this.now()
    const row = {
      host: args.host,
      outcome: args.outcome,
      sourceRef: args.serverRef ?? null,
      lightFile: themed?.light ?? null,
      darkFile: themed?.dark ?? null,
      resolvedAt: now,
      lightEdge: themed?.lightEdge === true,
      darkEdge: themed?.darkEdge === true,
      themedAt: now,
    }
    await this.rows.write(row)
    return { row }
  }
}
