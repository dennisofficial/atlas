const hermesPrint = globalThis.print

const stubOf = (path) =>
  new Proxy(function nativeStub() {}, {
    get: (_target, key) => {
      if (key === Symbol.toPrimitive)
        return (hint) => (hint === 'number' ? 0 : 'https://native.stub')
      if (typeof key === 'symbol') return undefined
      if (key === 'manifestString') return '{}'
      if (key === 'then') return (resolve, reject) => Promise.resolve().then(resolve, reject)
      if (key === '__esModule') return false
      if (key === 'length') return 0
      if (key === 'toString') return () => `[native stub ${path}]`
      if (key === 'getConstants') return () => stubOf(`${path}.constants`)
      return stubOf(`${path}.${key}`)
    },
    apply: () => stubOf(`${path}()`),
    construct: () => stubOf(`new ${path}`),
    has: () => true,
  })

const quiet = () => {}

globalThis.console = {
  log: quiet,
  info: quiet,
  warn: quiet,
  debug: quiet,
  trace: quiet,
  group: quiet,
  groupEnd: quiet,
  groupCollapsed: quiet,
  table: quiet,
  assert: quiet,
  time: quiet,
  timeEnd: quiet,
  error: (...args) => hermesPrint(`console.error ${args.map(String).join(' ')}`),
}
globalThis.RN$Bridgeless = true
globalThis.RN$registerCallableModule = quiet
globalThis.__turboModuleProxy = (name) => stubOf(`TurboModule ${name}`)
globalThis.nativeModuleProxy = stubOf('NativeModules')
globalThis.nativeFabricUIManager = stubOf('Fabric')
globalThis.__workletsModuleProxy = stubOf('Worklets')
globalThis.__reanimatedModuleProxy = stubOf('Reanimated')
globalThis.nativePerformanceNow = () => Date.now()
globalThis.expo = stubOf('expo')
