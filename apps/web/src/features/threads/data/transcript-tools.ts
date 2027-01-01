import {
  cloudElapsedOf,
  cloudTextOf,
  commandViewOf,
  ECallKind,
  ECallState,
  EDetail,
  ETargetKind,
  ETone,
  EToolClass,
  imageOf,
  inputOf,
  isMemoryTool,
  isOpenTaskCall,
  labelOf,
  NO_MEASURE,
  str,
  targetOf,
  toolViewOf,
  type ToolApproval,
  type ToolCall,
  type ToolPicture,
  type ToolView,
  type WorkCall,
  workCallOf,
  type CommandView,
} from '@dltech/atlas-client/transcript'
import { EToolKind, EToolState } from '@dltech/atlas-ui/ai/tool'

import { editBodyOf, type EditBody } from './transcript-edit-body'

const OUTPUT_LIMIT = 4_000
export const FAILED_FALLBACK = 'The run failed.'

export enum EToolFamily {
  Agent = 'agent',
  Plan = 'plan',
  Memory = 'memory',
  Other = 'other',
}

export type ToolPictureItem = {
  id: string
  picture: ToolPicture
  alt: string
  path?: string | undefined
  width?: number | undefined
  height?: number | undefined
}

export type ToolCallItem = {
  id: string
  name?: string
  kind: EToolKind
  state: EToolState
  label: string
  work: WorkCall
  title?: string
  /** The server and tool an MCP call belongs to, when the row can draw them apart. */
  mcp?: { server: string; key: string; tool: string }
  family?: EToolFamily
  path?: string
  change?: EditBody
  image?: ToolPictureItem
  command?: CommandView
  at?: string
  settledAt?: string
  output?: string
  errorText?: string
  elapsed?: string
  approval?: ToolApproval
  view?: ToolView
}

const TOOL_KIND_OF_CALL: Partial<Record<ECallKind, EToolKind>> = {
  [ECallKind.Shell]: EToolKind.Shell,
  [ECallKind.Read]: EToolKind.Read,
  [ECallKind.Search]: EToolKind.Search,
  [ECallKind.Edit]: EToolKind.Edit,
  [ECallKind.Web]: EToolKind.Web,
  [ECallKind.Skill]: EToolKind.Skill,
}

const FAMILY_OF_CALL: Partial<Record<ECallKind, EToolFamily>> = {
  [ECallKind.Agent]: EToolFamily.Agent,
  [ECallKind.Plan]: EToolFamily.Plan,
}

const familyOf = (kind: ECallKind): EToolFamily => FAMILY_OF_CALL[kind] ?? EToolFamily.Other

const TITLED_STATES: readonly EToolState[] = [EToolState.Done, EToolState.Error, EToolState.Denied]

const STATE_OF_CALL: Record<ECallState, EToolState> = {
  [ECallState.Pending]: EToolState.Running,
  [ECallState.AwaitingApproval]: EToolState.AwaitingApproval,
  [ECallState.Ok]: EToolState.Done,
  [ECallState.Failed]: EToolState.Error,
  [ECallState.Denied]: EToolState.Denied,
}

const CALL_OF_STATE: Record<EToolState, ECallState> = {
  [EToolState.Running]: ECallState.Pending,
  [EToolState.AwaitingApproval]: ECallState.AwaitingApproval,
  [EToolState.Done]: ECallState.Ok,
  [EToolState.Error]: ECallState.Failed,
  [EToolState.Denied]: ECallState.Denied,
}

const CALL_KIND_OF_TOOL: Record<EToolKind, ECallKind> = {
  [EToolKind.Shell]: ECallKind.Shell,
  [EToolKind.Read]: ECallKind.Read,
  [EToolKind.Search]: ECallKind.Search,
  [EToolKind.Edit]: ECallKind.Edit,
  [EToolKind.Web]: ECallKind.Web,
  [EToolKind.Skill]: ECallKind.Skill,
}

const TONE_OF_STATE: Record<EToolState, ETone> = {
  [EToolState.Running]: ETone.Running,
  [EToolState.AwaitingApproval]: ETone.Running,
  [EToolState.Done]: ETone.Ok,
  [EToolState.Error]: ETone.Error,
  [EToolState.Denied]: ETone.Denied,
}

/** The view the headless parts read, for a row built by a test or a story without a stored call. */
export function viewOfItem(call: ToolCallItem): ToolView {
  return {
    callId: call.id,
    threadId: undefined,
    name: call.name ?? '',
    kind: CALL_KIND_OF_TOOL[call.kind],
    class: EToolClass.External,
    gather: null,
    state: CALL_OF_STATE[call.state],
    tone: TONE_OF_STATE[call.state],
    target: { kind: ETargetKind.Text, value: call.label },
    label: call.label,
    path: call.path,
    measure: call.elapsed === undefined ? NO_MEASURE : labelOf(call.elapsed),
    failed: call.state === EToolState.Error,
    metric: null,
    detail: { kind: EDetail.None, lines: [] },
    mcp: call.mcp,
    approval:
      call.approval ??
      (call.state === EToolState.AwaitingApproval
        ? { approvalId: call.id, callId: call.id, input: undefined }
        : undefined),
    elapsedMs: null,
    live: call.state === EToolState.Running,
  }
}

const clipped = (text: string): string | undefined => {
  if (text.length === 0) return undefined
  return text.length <= OUTPUT_LIMIT ? text : `…${text.slice(-OUTPUT_LIMIT)}`
}

export function editPathOf(call: ToolCall): string | undefined {
  return toolViewOf({ call: call, cwd: call.cwd ?? '' }).path
}

const fileNameOf = (path: string): string => path.split('/').at(-1) || path

const naturalSizeOf = (
  picture: ToolPicture,
): { width?: number | undefined; height?: number | undefined } => ({
  width: picture.media.width,
  height: picture.media.height,
})

function pictureOf(call: ToolCall): ToolPictureItem | undefined {
  const read = imageOf(call)
  if (call.image === undefined || read === null) return undefined
  const natural = naturalSizeOf(call.image)
  const width = natural.width ?? read.width ?? undefined
  const height = natural.height ?? read.height ?? undefined
  return {
    id: `${call.callId}#image`,
    picture: call.image,
    alt: fileNameOf(read.path),
    path: read.path,
    ...(width === undefined ? {} : { width }),
    ...(height === undefined ? {} : { height }),
  }
}

const toolItems = new WeakMap<ToolCall, ToolCallItem>()
const openTaskItems = new WeakMap<ToolCall, ToolCallItem>()

export const toolCallItemOf = (call: ToolCall): ToolCallItem => cachedToolItem({ call })

export const toolCallItemsOf = ({
  calls,
  openTaskCallIds,
}: {
  calls: readonly ToolCall[]
  openTaskCallIds: ReadonlySet<string> | undefined
}): ToolCallItem[] => calls.map((call) => cachedToolItem({ call, openTaskCallIds }))

type ToolItemInput = { call: ToolCall; openTaskCallIds?: ReadonlySet<string> | undefined }

function cachedToolItem(args: ToolItemInput): ToolCallItem {
  const { call, openTaskCallIds } = args
  const items = isOpenTaskCall({ callId: call.callId, openTaskCallIds }) ? openTaskItems : toolItems
  const cached = items.get(call)
  if (cached !== undefined) return cached
  const item = buildToolItem(args)
  items.set(call, item)
  return item
}

function buildToolItem({ call, openTaskCallIds }: ToolItemInput): ToolCallItem {
  const state = STATE_OF_CALL[call.state]
  const note = call.note === null ? undefined : clipped(call.note)
  const view = toolViewOf({ call, cwd: call.cwd ?? '', openTaskCallIds })
  const elapsed = cloudElapsedOf(view) ?? undefined
  const kind = TOOL_KIND_OF_CALL[view.kind]
  const path = kind === EToolKind.Edit ? view.path : undefined
  const change = kind === EToolKind.Edit ? editBodyOf({ call, state }) : undefined
  const image = pictureOf(call)
  const command = commandViewOf(call)
  return {
    id: call.callId,
    name: call.name,
    kind: kind ?? EToolKind.Shell,
    state,
    ...(kind === undefined
      ? { family: isMemoryTool(call.name) ? EToolFamily.Memory : familyOf(view.kind) }
      : {}),
    ...(view.mcp === undefined ? {} : { mcp: view.mcp }),
    ...(kind === undefined && TITLED_STATES.includes(state)
      ? { title: cloudTextOf(view).line }
      : {}),
    label: targetOf({ call, cwd: call.cwd ?? '' }) ?? str(inputOf(call).url) ?? call.name,
    work: workCallOf({ call, cwd: call.cwd ?? '' }),
    ...(path === undefined ? {} : { path }),
    ...(change === undefined ? {} : { change }),
    ...(image === undefined ? {} : { image }),
    ...(command === undefined ? {} : { command }),
    ...(state === EToolState.Done && clipped(call.modelText) !== undefined
      ? { output: clipped(call.modelText) }
      : {}),
    ...(state === EToolState.Denied && note !== undefined ? { output: note } : {}),
    ...(state === EToolState.Error ? { errorText: note ?? FAILED_FALLBACK } : {}),
    ...(elapsed === undefined ? {} : { elapsed }),
    ...(view.approval === undefined ? {} : { approval: view.approval }),
    view,
    ...(call.at === null ? {} : { at: call.at }),
    ...(call.settledAt === null ? {} : { settledAt: call.settledAt }),
  }
}
