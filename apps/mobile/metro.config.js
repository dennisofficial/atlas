const path = require('node:path')
const { getPostHogExpoConfig } = require('posthog-react-native/metro')
const { resolveMathJax } = require('./mathjax-resolver')

const config = getPostHogExpoConfig(__dirname)

const duplicated = [
  'expo-constants',
  'expo-font',
  'expo-glass-effect',
  'expo-linking',
  'expo-status-bar',
]
for (const name of duplicated) {
  config.resolver.extraNodeModules[name] = path.dirname(
    require.resolve(`${name}/package.json`, { paths: [__dirname] }),
  )
}

config.resolver.resolveRequest = resolveMathJax

module.exports = config
