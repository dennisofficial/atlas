import type { DaemonGroupFactory } from '@dltech/atlas-protocol/engine'

import type { DaemonOpsDeps } from './deps'
import { browserGroup } from './browser'
import { changesGroup } from './changes'
import { execGroup } from './exec'
import { filesGroup } from './files'
import { folderGroup } from './folder'
import { gitGroup } from './git'
import { mcpGroup } from './mcp'
import { metricsGroup } from './metrics'
import { oomGroup } from './oom'
import { previewsGroup } from './previews'
import { servicesGroup } from './services'
import { terminalGroup } from './terminal'
import { shellsGroup } from './shells'
import { watchGroup } from './watch'

export const daemonGroups = (deps: DaemonOpsDeps): readonly DaemonGroupFactory[] => [
  browserGroup(deps),
  changesGroup(deps),
  execGroup(deps),
  filesGroup(deps),
  folderGroup(deps),
  gitGroup(deps),
  mcpGroup(deps),
  metricsGroup(deps),
  oomGroup(deps),
  previewsGroup(deps),
  servicesGroup(deps),
  terminalGroup(deps),
  shellsGroup(deps),
  watchGroup(deps),
]

export type { DaemonOpsDeps } from './deps'
