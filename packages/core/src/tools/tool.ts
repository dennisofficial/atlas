import { z, type ZodType } from 'zod'

import type { Assembled } from '../assembly/assembled'
import type { Envelope } from '../context/envelope'
import { EWorktreeExit } from '../events/body'
import type { StepReading } from '../events/body'
import type { CallId, ThreadId } from '../events/ids'
import type { ImageCapabilities } from '../images/delivery'
import type { JsonValue } from '../json/value'
import type { UserContentPart } from '../message/parts'
import type { ProviderIdentity } from '../provider'
import type { EDeed, DeedTarget } from '../policy/classifier/deed'
import type { FileSystemPort } from '../ports/filesystem.port'
import type { ProcessPort } from '../ports/process.port'
import type { ActiveWorktree } from '../workspace/worktree'
import type { ECloudSetting } from './cloud-edits'

export enum EToolEffect {
  Read = 'read',
  Write = 'write',
  Destructive = 'destructive',
}

export enum EPathPresence {
  Required = 'required',
  Optional = 'optional',
}

export enum EPathForm {
  Absolute = 'absolute',
  RelativeToBase = 'relative-to-base',
}

export enum EContentAccess {
  None = 'none',
  Reads = 'reads',
  Amends = 'amends',
  Overwrites = 'overwrites',
}

export type DeclaredPathField = {
  field: string
  presence: EPathPresence
  form: EPathForm
  content: EContentAccess
}

export enum EPathClaim {
  TouchesNoPaths = 'touches-no-paths',
  PathsItCannotName = 'paths-it-cannot-name',
}

export type PathFieldClaim = EPathClaim | readonly DeclaredPathField[]

export type ClaimedDeed = { action: EDeed; targets: readonly DeedTarget[]; summary: string }

export type DeedClaim = (args: {
  input: unknown
  projectDirectory: string
}) => readonly ClaimedDeed[] | undefined

export const TAKES_NO_PATHS = EPathClaim.TouchesNoPaths

export const TOUCHES_PATHS_IT_CANNOT_NAME = EPathClaim.PathsItCannotName

export function declaredFieldsOf({
  claim,
}: {
  claim: PathFieldClaim | undefined
}): readonly DeclaredPathField[] {
  if (claim === undefined || typeof claim === 'string') return []
  return claim
}

export type ToolCall = {
  callId: CallId
  name: string
  input: unknown
  effect: EToolEffect
  threadId: ThreadId
}

export type ModelPart = UserContentPart

export type LaneText = { text: string; envelope?: Envelope | undefined }

/** Names, ids and counts only: a tool's span detail is never sent to the model. */
export type ToolSpanDetail = Readonly<Record<string, string | number | boolean>>

export type ParkedToolOutcome = {
  ok: false
  reason: string
  parked: true
  request?: JsonValue | undefined
}

export type ToolOutcome =
  | {
      ok: true
      output: unknown
      modelText: string
      envelope?: Envelope | undefined
      modelParts?: readonly ModelPart[] | undefined
      spanDetail?: ToolSpanDetail | undefined
      discoveredTools?: readonly string[] | undefined
      usage?: StepReading | undefined
    }
  | {
      ok: false
      reason: string
      parked?: false | undefined
      spanDetail?: ToolSpanDetail | undefined
      usage?: StepReading | undefined
    }
  | ParkedToolOutcome

export const isParkedOutcome = (outcome: ToolOutcome): outcome is ParkedToolOutcome =>
  !outcome.ok && outcome.parked === true

export const parkedOutcomeOf = (args: {
  reason: string
  request?: JsonValue | undefined
}): ParkedToolOutcome => ({
  ok: false,
  reason: args.reason,
  parked: true,
  ...(args.request === undefined ? {} : { request: args.request }),
})

export type WorktreeEntry = {
  path: string
  branch: string
  base?: string | undefined
  adopted?: boolean | undefined
}

export type WorktreeEntered = { enteredWorktree: WorktreeEntry }

export type WorktreeExited = {
  exitedWorktree: { path: string; action: EWorktreeExit; returnTo?: string | undefined }
}

export function enteredWorktreeOf(output: unknown): WorktreeEntry | undefined {
  if (typeof output !== 'object' || output === null) return undefined

  const entered = (output as Partial<WorktreeEntered>).enteredWorktree
  if (entered === undefined) return undefined

  const { path, branch, base, adopted } = entered
  if (typeof path !== 'string' || path.length === 0) return undefined
  if (typeof branch !== 'string' || branch.length === 0) return undefined
  if (base !== undefined && (typeof base !== 'string' || base.length === 0)) return undefined
  if (adopted !== undefined && typeof adopted !== 'boolean') return undefined

  return {
    path,
    branch,
    ...(base === undefined ? {} : { base }),
    ...(adopted === undefined ? {} : { adopted }),
  }
}

export function exitedWorktreeOf(output: unknown): WorktreeExited['exitedWorktree'] | undefined {
  if (typeof output !== 'object' || output === null) return undefined

  const exited = (output as Partial<WorktreeExited>).exitedWorktree
  if (exited === undefined) return undefined

  const { path, action, returnTo } = exited
  if (typeof path !== 'string' || path.length === 0) return undefined
  if (action !== EWorktreeExit.Keep && action !== EWorktreeExit.Remove) return undefined
  if (returnTo !== undefined && (typeof returnTo !== 'string' || returnTo.length === 0)) {
    return undefined
  }

  return { path, action, ...(returnTo === undefined ? {} : { returnTo }) }
}

export type WholeFileClaim<TInput> = { input: TInput; output: unknown }

export type RevealedLines<TInput> = { input: TInput; output: unknown }

export type ToolDeclaration = {
  name: string
  description: string
  effect: EToolEffect
  deferred?: true | undefined
  inputSchema: ZodType
  jsonSchema?: unknown
  pathFields?: PathFieldClaim
  claimsDeeds?: DeedClaim | undefined
  isConcurrencySafe?(input: unknown): boolean
  revealsWholeFile?(args: WholeFileClaim<unknown>): boolean
  revealsLinesOf?(args: RevealedLines<unknown>): readonly string[]
  cloudSettingsChangedBy?(input: unknown): readonly ECloudSetting[]
}

export type ToolOutputChunk = { stream: 'stdout' | 'stderr'; text: string }

export type OnToolOutput = (chunk: ToolOutputChunk) => void

export type ThreadRequest = {
  assembled: Assembled
  tools: readonly ToolDeclaration[]
}

export type ThreadRequestArgs = {
  threadId: ThreadId
  provider: ProviderIdentity
  imageCapabilities?: ImageCapabilities | undefined
  beforeAnnotators?: ((assembled: Assembled) => Assembled) | undefined
}

export type ThreadRequestPort = (args: ThreadRequestArgs) => Promise<ThreadRequest>

/** The sandbox a tool may use when its call needs files or processes. */
export type ToolSandboxPort = {
  files(): Promise<FileSystemPort>
  processes(): Promise<ProcessPort>
  workspaceRoot(): Promise<string>
}

export type ToolInvocation = {
  input: unknown
  signal: AbortSignal
  idempotencyKey: string
  projectDirectory: string
  homeDirectory?: string | undefined
  activeWorktree?: ActiveWorktree | undefined
  threadId: ThreadId
  onOutput?: OnToolOutput | undefined
  threadRequest?: ThreadRequestPort | undefined
  sandbox?: ToolSandboxPort | undefined
}

export type ToolRun<TSchema extends ZodType> = {
  input: z.output<TSchema>
  signal: AbortSignal
  idempotencyKey: string
  projectDirectory: string
  homeDirectory?: string | undefined
  activeWorktree: ActiveWorktree | undefined
  threadId: ThreadId
  onOutput?: OnToolOutput | undefined
  threadRequest?: ThreadRequestPort | undefined
  sandbox?: ToolSandboxPort | undefined
}

export abstract class ToolDefinition<TSchema extends ZodType = ZodType> {
  abstract readonly name: string
  abstract readonly description: string
  abstract readonly effect: EToolEffect
  abstract readonly inputSchema: TSchema
  readonly pathFields?: PathFieldClaim
  readonly claimsDeeds?: DeedClaim | undefined
  isConcurrencySafe?(input: z.output<TSchema>): boolean
  revealsWholeFile?(args: WholeFileClaim<z.output<TSchema>>): boolean
  revealsLinesOf?(args: RevealedLines<z.output<TSchema>>): readonly string[]
  cloudSettingsChangedBy?(input: unknown): readonly ECloudSetting[]

  abstract invoke(args: ToolInvocation): Promise<ToolOutcome>
}

export abstract class SchemaTool<
  TSchema extends ZodType = ZodType,
> extends ToolDefinition<TSchema> {
  abstract override readonly pathFields: PathFieldClaim

  protected abstract run(args: ToolRun<TSchema>): Promise<ToolOutcome>

  override async invoke({
    input,
    signal,
    idempotencyKey,
    projectDirectory,
    homeDirectory,
    activeWorktree,
    threadId,
    onOutput,
    threadRequest,
    sandbox,
  }: ToolInvocation): Promise<ToolOutcome> {
    const parsed = this.inputSchema.safeParse(input)
    if (!parsed.success) {
      return {
        ok: false,
        reason: `${this.name} was called with invalid input: ${z.prettifyError(parsed.error)}`,
      }
    }

    return await this.run({
      input: parsed.data,
      signal,
      idempotencyKey,
      projectDirectory,
      homeDirectory,
      activeWorktree,
      threadId,
      onOutput,
      threadRequest,
      ...(sandbox === undefined ? {} : { sandbox }),
    })
  }
}
