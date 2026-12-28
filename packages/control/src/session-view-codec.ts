import type { SessionViewState } from '@dltech/atlas-core'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isViewState = (value: unknown): value is SessionViewState =>
  isRecord(value) &&
  typeof value.at === 'number' &&
  isRecord(value.facts) &&
  isRecord(value.meter) &&
  isRecord(value.checkouts) &&
  isRecord(value.spend) &&
  isRecord(value.failure) &&
  isRecord(value.pluginViews)

export const encodeViewState = (state: SessionViewState): string => JSON.stringify(state)

const withoutPluginViews = (parsed: Record<string, unknown>): string =>
  JSON.stringify({ ...parsed, pluginViews: {} })

export const digestViewStateOf = (text: string): string => {
  try {
    const parsed: unknown = JSON.parse(text)
    return isRecord(parsed) && isRecord(parsed.pluginViews) ? withoutPluginViews(parsed) : text
  } catch {
    return text
  }
}

export const decodeViewState = (text: string): SessionViewState | undefined => {
  try {
    const parsed: unknown = JSON.parse(text)
    return isViewState(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}
