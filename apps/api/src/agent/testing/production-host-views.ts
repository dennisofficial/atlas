import { composedPluginsOf, hostViewsOfComposed } from '../registered-plugins'

export const productionHostViews = hostViewsOfComposed(
  composedPluginsOf({
    jinaApiKey: undefined,
    databaseUrl: 'postgresql://unused',
    secretsEncryptionKey: 'unused',
  }),
)
