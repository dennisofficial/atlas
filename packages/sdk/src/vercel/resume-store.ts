export type { RemoteStoredEvent } from '../remote/types'
export {
  appendProjection,
  snapshotBefore,
  startOfSnapshot,
  storeFingerprintOf,
  type StoreProjectionOptions,
} from './resume-projection'
export {
  messagesBefore,
  messagesFrom,
  resumePointOfStore,
  type StoreResumePoint,
} from './resume-pages'
export {
  parseResumeToken as storeTokenOfParsed,
  resumeTokenOf as storeTokenOf,
} from './resume-token'
