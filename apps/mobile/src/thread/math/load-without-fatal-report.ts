interface IErrorUtilsScope {
  ErrorUtils?: unknown
}

// Metro's guardedLoadModule reports any throw at import as fatal through global.ErrorUtils and
// returns undefined, and React Native's fatal handler ends the app. It skips the guard when
// ErrorUtils is unset, so the throw reaches the caller instead.
// https://github.com/facebook/metro/blob/main/packages/metro-runtime/src/polyfills/require.js
export const loadWithoutFatalReport = <T>(load: () => T): T => {
  const scope = globalThis as IErrorUtilsScope
  const errorUtils = scope.ErrorUtils
  scope.ErrorUtils = undefined
  try {
    return load()
  } finally {
    scope.ErrorUtils = errorUtils
  }
}
