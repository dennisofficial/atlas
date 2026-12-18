import {
  decodesAsImage,
  EImageDelivery,
  imageMediaType,
  imageSize,
  planInlineDelivery,
  type ModelPart,
  type ToolOutcome,
} from '@dltech/atlas-core'

import {
  ESkillFileKind,
  SKILL_TEXT_LINE_CHARS,
  skillFileSizeOf,
  skillTextWindowOf,
  type SkillTextWindow,
} from '../core'
import type { LoadedSkillFile } from './skill-file'

const extensionOf = (path: string): string => {
  const dot = path.lastIndexOf('.')
  const slash = path.lastIndexOf('/')
  return dot > slash ? path.slice(dot + 1).toLowerCase() : ''
}

const typeLabelOf = (args: { path: string; mediaType: string | null }): string => {
  if (args.mediaType !== null) return args.mediaType
  const extension = extensionOf(args.path)
  if (extension === 'pdf') return 'PDF'
  return extension === '' ? 'binary' : `${extension} binary`
}

const textNoticeOf = (window: SkillTextWindow): string => {
  const notes: string[] = []
  if (window.truncated)
    notes.push(
      `Stopped after ${window.linesShown} of ${window.totalLines} lines. Call this tool again with path and offset ${window.nextLine} to continue.`,
    )
  if (window.clippedLines === 1)
    notes.push(`1 line ran past ${SKILL_TEXT_LINE_CHARS} characters and was clipped.`)
  if (window.clippedLines > 1)
    notes.push(
      `${window.clippedLines} lines ran past ${SKILL_TEXT_LINE_CHARS} characters and were clipped.`,
    )
  return notes.join(' ')
}

const textOutcomeOf = (args: {
  name: string
  path: string
  file: Extract<LoadedSkillFile, { kind: ESkillFileKind.Text }>
  offset?: number | undefined
  limit?: number | undefined
}): ToolOutcome => {
  const window = skillTextWindowOf({
    text: args.file.text,
    offset: args.offset,
    limit: args.limit,
  })

  if (window.pastEnd)
    return {
      ok: false,
      reason: `"${args.path}" has ${window.totalLines} lines in the ${args.name} skill, so line ${String(args.offset ?? 1)} is past the end`,
    }

  if (window.totalLines === 0)
    return {
      ok: true,
      output: {
        name: args.name,
        path: args.path,
        text: '',
        revision: args.file.revision,
        hash: args.file.hash,
        truncated: false,
      },
      modelText: `"${args.path}" exists in the ${args.name} skill but is empty.`,
    }

  const notice = textNoticeOf(window)
  return {
    ok: true,
    output: {
      name: args.name,
      path: args.path,
      text: window.text,
      revision: args.file.revision,
      hash: args.file.hash,
      truncated: window.truncated,
      nextLine: window.nextLine,
    },
    modelText: notice === '' ? window.text : `${window.text}\n\n${notice}`,
  }
}

const imageOutcomeOf = (args: {
  name: string
  path: string
  bytes: Uint8Array
  revision: number
  hash: string
}): ToolOutcome | null => {
  const mediaType = imageMediaType(args.bytes)
  if (mediaType === null) return null

  const byteLength = args.bytes.byteLength
  const size = imageSize({ bytes: args.bytes, mediaType })
  const dimensions = size === null ? 'unknown dimensions' : `${size.width}×${size.height}`
  const summary = `${args.path} — ${mediaType}, ${dimensions}, ${skillFileSizeOf(byteLength)}.`
  const plan = planInlineDelivery({ byteLength, width: size?.width, height: size?.height })

  const notSent = (because: string): ToolOutcome => ({
    ok: true,
    output: {
      name: args.name,
      path: args.path,
      mediaType,
      byteLength,
      inlined: false,
      revision: args.revision,
      hash: args.hash,
    },
    modelText: `${summary} It was not sent to you because ${because}.`,
  })

  if (plan.delivery === EImageDelivery.PathOnly)
    return notSent(plan.reason ?? `${skillFileSizeOf(byteLength)} is too large to send`)
  if (!decodesAsImage({ bytes: args.bytes, mediaType }))
    return notSent('a model would reject the file, because it is not a valid image of its type')

  const parts: readonly ModelPart[] = [
    { type: 'text', text: summary },
    {
      type: 'image',
      bytes: { kind: 'inline', data: Buffer.from(args.bytes).toString('base64') },
      mediaType,
      source: args.path,
      width: size?.width,
      height: size?.height,
    },
  ]

  return {
    ok: true,
    output: {
      name: args.name,
      path: args.path,
      mediaType,
      byteLength,
      width: size?.width,
      height: size?.height,
      inlined: true,
      revision: args.revision,
      hash: args.hash,
    },
    modelText: summary,
    modelParts: parts,
  }
}

const refusalOf = (args: { name: string; path: string; bytes: Uint8Array }): ToolOutcome => {
  const label = typeLabelOf({ path: args.path, mediaType: null })
  const size = skillFileSizeOf(args.bytes.byteLength)
  return {
    ok: false,
    reason: `"${args.path}" is a ${label} file in the ${args.name} skill (${size}), so the skill tool cannot read it as text or send it as a picture. Read it in the skill's file viewer in Settings → Skills, or ask the operator to copy it into the project directory and open it with the read tool.`,
  }
}

export const skillFileOutcomeOf = (args: {
  name: string
  path: string
  file: LoadedSkillFile
  offset?: number | undefined
  limit?: number | undefined
}): ToolOutcome => {
  if (args.file.kind === ESkillFileKind.Text)
    return textOutcomeOf({
      name: args.name,
      path: args.path,
      file: args.file,
      offset: args.offset,
      limit: args.limit,
    })

  const image = imageOutcomeOf({
    name: args.name,
    path: args.path,
    bytes: args.file.bytes,
    revision: args.file.revision,
    hash: args.file.hash,
  })
  if (image !== null) return image

  return refusalOf({ name: args.name, path: args.path, bytes: args.file.bytes })
}
