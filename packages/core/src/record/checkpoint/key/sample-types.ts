import type { EventDraft, EventType } from '../../../events/body'

export type SampleOf<K extends EventType> = Extract<EventDraft, { type: K }>

export type CoreSamples = { readonly [K in EventType]: SampleOf<K> }
