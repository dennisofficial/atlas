const path = require('node:path')
const { getPostHogExpoConfig } = require('posthog-react-native/metro')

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

// MathJax 4 points its `#name/*` imports at bare specifiers, which Metro rejects.
const packageImports = {
  '#default-font/': '@mathjax/mathjax-newcm-font/mjs/',
  '#mhchem/': 'mhchemparser/esm/',
  '#menu/': 'mj-context-menu/js/',
  '#root/': '@mathjax/src/mjs/components/mjs/',
  '#source/': '@mathjax/src/components/mjs/',
  '#sre/': 'speech-rule-engine/js/',
}

const targetOfImport = (moduleName) => {
  for (const [prefix, target] of Object.entries(packageImports)) {
    if (moduleName.startsWith(prefix)) return `${target}${moduleName.slice(prefix.length)}`
  }
  return undefined
}

config.resolver.resolveRequest = (context, moduleName, platform) =>
  context.resolveRequest(context, targetOfImport(moduleName) ?? moduleName, platform)

module.exports = config
