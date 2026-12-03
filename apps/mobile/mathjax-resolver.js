const path = require('node:path')

const PACKAGE_IMPORTS = {
  '#default-font/': '@mathjax/mathjax-newcm-font/mjs/',
  '#mhchem/': 'mhchemparser/esm/',
  '#menu/': 'mj-context-menu/js/',
  '#root/': '@mathjax/src/mjs/components/mjs/',
  '#source/': '@mathjax/src/components/mjs/',
  '#sre/': 'speech-rule-engine/js/',
}

// MathJax's util/context.js reads window.navigator.appVersion at import. React Native sets
// window = global and a navigator without appVersion, so the import throws under Hermes (#3428).
const MATHJAX_CONTEXT = /[\\/]@mathjax[\\/]src[\\/](mjs|cjs)[\\/]util[\\/]context\.js$/

const MATHJAX_CONTEXT_SHIM = path.join(__dirname, 'src', 'thread', 'math', 'mathjax-context.ts')

const targetOfImport = (moduleName) => {
  for (const [prefix, target] of Object.entries(PACKAGE_IMPORTS)) {
    if (moduleName.startsWith(prefix)) return `${target}${moduleName.slice(prefix.length)}`
  }
  return undefined
}

const resolveMathJax = (context, moduleName, platform) => {
  const resolution = context.resolveRequest(
    context,
    targetOfImport(moduleName) ?? moduleName,
    platform,
  )
  if (resolution?.type !== 'sourceFile' || !MATHJAX_CONTEXT.test(resolution.filePath)) {
    return resolution
  }
  return { type: 'sourceFile', filePath: MATHJAX_CONTEXT_SHIM }
}

module.exports = { MATHJAX_CONTEXT_SHIM, resolveMathJax }
