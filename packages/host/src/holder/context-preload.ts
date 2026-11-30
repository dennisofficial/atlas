import type { RecordCache } from './record/record-cache'

export const preloadModelContext = (cache: Pick<RecordCache, 'loopsReady'> | undefined): void => {
  void cache?.loopsReady().catch(() => undefined)
}
