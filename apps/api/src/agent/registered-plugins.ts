import { backlogClient } from '@dltech/atlas-plugin-backlog/client'
import { backlogControl } from '@dltech/atlas-plugin-backlog/control'
import { backlogCoreSlots } from '@dltech/atlas-plugin-backlog/core'
import { backlogPod } from '@dltech/atlas-plugin-backlog/pod'
import {
  composePlugins,
  definePlugin,
  EMPTY_CONTROL,
  eventSchemaOf,
  hostViewsOf,
  type ComposedPlugins,
  type Plugin,
} from '@dltech/atlas-plugin-sdk'
import { githubControl } from '@dltech/atlas-plugin-github/control'
import { githubCoreSlots } from '@dltech/atlas-plugin-github/core'
import { githubPod } from '@dltech/atlas-plugin-github/pod'
import { mcpClient } from '@dltech/atlas-plugin-mcp/client'
import { mcpControl } from '@dltech/atlas-plugin-mcp/control'
import { mcpCoreSlots } from '@dltech/atlas-plugin-mcp/core'
import { operatorClient } from '@dltech/atlas-plugin-operator/client'
import { operatorControl } from '@dltech/atlas-plugin-operator/control'
import { operatorCoreSlots } from '@dltech/atlas-plugin-operator/core'
import { operatorPod } from '@dltech/atlas-plugin-operator/pod'
import { instructionsCoreSlots } from '@dltech/atlas-plugin-instructions/core'
import {
  configuredPodsOf,
  EVENT_SCHEMA_PODS,
  type ConfiguredPods,
  type PluginHostEnv,
} from './configured-pods'
import { skillsClient } from '@dltech/atlas-plugin-skills/client'
import { skillsCoreSlots } from '@dltech/atlas-plugin-skills/core'
import { memoryClient } from '@dltech/atlas-plugin-memory/client'
import { memoryControl } from '@dltech/atlas-plugin-memory/control'
import { memoryCoreSlots } from '@dltech/atlas-plugin-memory/core'
import { memoryPod } from '@dltech/atlas-plugin-memory/pod'
import { routinesClient } from '@dltech/atlas-plugin-routines/client'
import { routinesControl } from '@dltech/atlas-plugin-routines/control'
import { routinesCoreSlots } from '@dltech/atlas-plugin-routines/core'
import { routinesPod } from '@dltech/atlas-plugin-routines/pod'
import { servicesClient } from '@dltech/atlas-plugin-services/client'
import { servicesControl } from '@dltech/atlas-plugin-services/control'
import { servicesCoreSlots } from '@dltech/atlas-plugin-services/core'
import { servicesPod } from '@dltech/atlas-plugin-services/pod'
import { crewClient } from '@dltech/atlas-plugin-crew/client'
import { crewControl } from '@dltech/atlas-plugin-crew/control'
import { crewCoreSlots } from '@dltech/atlas-plugin-crew/core'
import { crewPod } from '@dltech/atlas-plugin-crew/pod'
import { shellsClient } from '@dltech/atlas-plugin-shells/client'
import { shellsControl } from '@dltech/atlas-plugin-shells/control'
import { shellsCoreSlots } from '@dltech/atlas-plugin-shells/core'
import { shellsPod } from '@dltech/atlas-plugin-shells/pod'
import { imagesClient } from '@dltech/atlas-plugin-images/client'
import { imagesControl } from '@dltech/atlas-plugin-images/control'
import { imagesCoreSlots } from '@dltech/atlas-plugin-images/core'
import { imagesPod } from '@dltech/atlas-plugin-images/pod'
import { artifactsClient } from '@dltech/atlas-plugin-artifacts/client'
import { artifactsControl } from '@dltech/atlas-plugin-artifacts/control'
import { artifactsCoreSlots } from '@dltech/atlas-plugin-artifacts/core'
import { artifactsPod } from '@dltech/atlas-plugin-artifacts/pod'
import { sessionsControl } from '@dltech/atlas-plugin-sessions/control'
import { sessionsCoreSlots } from '@dltech/atlas-plugin-sessions/core'
import { sessionsPod } from '@dltech/atlas-plugin-sessions/pod'
import { webClient } from '@dltech/atlas-plugin-web/client'
import { webControl } from '@dltech/atlas-plugin-web/control'
import { webCoreSlots } from '@dltech/atlas-plugin-web/core'

const pluginsOf = (pods: ConfiguredPods): readonly Plugin[] => [
  definePlugin({
    name: 'github',
    ...githubCoreSlots,
    pod: githubPod,
    control: githubControl,
    client: { hooks: [] },
    transport: 'stream',
  }),
  definePlugin({
    name: 'shells',
    ...shellsCoreSlots,
    pod: shellsPod,
    control: shellsControl,
    client: shellsClient,
    transport: 'stream',
  }),
  definePlugin({
    name: 'memory',
    ...memoryCoreSlots,
    pod: memoryPod,
    control: memoryControl,
    client: memoryClient,
    transport: 'none',
  }),
  definePlugin({
    name: 'crew',
    ...crewCoreSlots,
    pod: crewPod,
    control: crewControl,
    client: crewClient,
    transport: 'none',
  }),
  definePlugin({
    name: 'routines',
    ...routinesCoreSlots,
    pod: routinesPod,
    control: routinesControl,
    client: routinesClient,
    transport: 'none',
  }),
  definePlugin({
    name: 'backlog',
    ...backlogCoreSlots,
    pod: backlogPod,
    control: backlogControl,
    client: backlogClient,
    transport: 'none',
  }),
  definePlugin({
    name: 'services',
    ...servicesCoreSlots,
    pod: servicesPod,
    control: servicesControl,
    client: servicesClient,
    transport: 'stream',
  }),
  definePlugin({
    name: 'mcp',
    ...mcpCoreSlots,
    pod: pods.mcp,
    control: mcpControl,
    client: mcpClient,
    transport: 'stream',
  }),
  definePlugin({
    name: 'operator',
    ...operatorCoreSlots,
    pod: operatorPod,
    control: operatorControl,
    client: operatorClient,
    transport: 'none',
  }),
  definePlugin({
    name: 'instructions',
    ...instructionsCoreSlots,
    pod: pods.instructions,
    control: EMPTY_CONTROL,
    client: { hooks: [] },
    transport: 'none',
  }),
  definePlugin({
    name: 'skills',
    ...skillsCoreSlots,
    pod: pods.skills,
    control: EMPTY_CONTROL,
    client: skillsClient,
    transport: 'stream',
  }),
  definePlugin({
    name: 'sessions',
    ...sessionsCoreSlots,
    pod: sessionsPod,
    control: sessionsControl,
    client: { hooks: [] },
    transport: 'none',
  }),
  definePlugin({
    name: 'web',
    ...webCoreSlots,
    pod: pods.web,
    control: webControl,
    client: webClient,
    transport: 'none',
  }),
  definePlugin({
    name: 'images',
    ...imagesCoreSlots,
    pod: imagesPod,
    control: imagesControl,
    client: imagesClient,
    transport: 'none',
  }),
  definePlugin({
    name: 'artifacts',
    ...artifactsCoreSlots,
    pod: artifactsPod,
    control: artifactsControl,
    client: artifactsClient,
    transport: 'none',
  }),
]

export const composedPluginsOf = (env: PluginHostEnv): ComposedPlugins =>
  composePlugins(pluginsOf(configuredPodsOf(env)))

export const hostViewsOfComposed = (plugins: ComposedPlugins) =>
  hostViewsOf({ hostViews: plugins.hostViews, resources: plugins.pod.resources })

export const registeredPlugins = pluginsOf(EVENT_SCHEMA_PODS)

export const registeredHostViews = hostViewsOfComposed(composePlugins(registeredPlugins))

export const controlEventSchema = eventSchemaOf(registeredPlugins)
