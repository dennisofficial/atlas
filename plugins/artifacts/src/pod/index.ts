import { EMPTY_POD, type PodSlot } from '@dltech/atlas-plugin-sdk'

import { ArtifactCreateTool } from './create'
import { ArtifactDataTool } from './data'
import { ArtifactDeleteTool } from './delete'
import { ArtifactsFragment } from './fragment'
import { ArtifactListTool } from './list'
import { ArtifactPullTool } from './pull'
import { ArtifactPushTool } from './push'

export { ARTIFACT_LOG_MAX_CHARS, runBuild } from './build'
export type { Build, BuildOutcome } from './build'
export { ArtifactCreateTool } from './create'
export { ArtifactDataTool } from './data'
export { ArtifactDeleteTool } from './delete'
export { ArtifactsFragment } from './fragment'
export { ArtifactListTool } from './list'
export { ArtifactPullTool } from './pull'
export { ArtifactPushTool } from './push'
export { pushArtifact } from './publish'
export type { PushOutcome } from './publish'
export { UPLOAD_CONCURRENCY } from './source'
export {
  ARTIFACT_DATA_KEY_MAX_CHARS,
  ARTIFACT_NAME_PATTERN,
  artifactNameSchema,
  EArtifactDataAction,
} from './schema'
export { ARTIFACTS_DIRECTORY, artifactFolderOf, artifactsRootOf, WORKSPACES_PATH } from './root'

export const ARTIFACT_TOOLS = [
  'artifact_create',
  'artifact_push',
  'artifact_pull',
  'artifact_list',
  'artifact_data',
  'artifact_delete',
] as const

export const artifactsPod: PodSlot = {
  ...EMPTY_POD,
  tools: (ctx) => [
    new ArtifactCreateTool(ctx),
    new ArtifactPushTool(ctx),
    new ArtifactPullTool(ctx),
    new ArtifactListTool(ctx),
    new ArtifactDataTool(ctx),
    new ArtifactDeleteTool(ctx),
  ],
  prompts: [new ArtifactsFragment()],
}
