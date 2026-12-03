;(() => {
  const { startIds, contextId, mathId } = globalThis.__hermesCheck
  const describe = (error) => (error?.stack ? error.stack : String(error))
  const reports = []
  let phase = 'setup'
  const errorUtils = globalThis.ErrorUtils
  if (errorUtils === undefined) {
    print('FATAL setup: the bundle installed no ErrorUtils, so fatal reports cannot be seen')
    return
  }
  errorUtils.setGlobalHandler((error, isFatal) => {
    reports.push(describe(error))
    if (isFatal) print(`FATAL ${phase}: ${describe(error)}`)
  })
  errorUtils.setGlobalHandler = () => {}

  for (const id of startIds) {
    phase = `start ${id}`
    try {
      __r(id)
    } catch (error) {
      print(`START FAIL ${id}: ${describe(error)}`)
    }
  }

  const routes = __r(contextId)
  for (const key of routes.keys()) {
    phase = `route ${key}`
    reports.length = 0
    try {
      const route = routes(key)
      if (route == null || reports.length > 0) {
        print(`ROUTE FAIL ${key}: ${reports[0] ?? 'the module loaded as undefined'}`)
      } else {
        print(`ROUTE OK ${key}`)
      }
    } catch (error) {
      print(`ROUTE FAIL ${key}: ${describe(error)}`)
    }
  }
  reports.length = 0

  const formulas = [
    { source: 'E = mc^2', display: false },
    { source: '\\frac{a}{b} + \\sum_{i=1}^{n} i', display: true },
    { source: '\\mathbb{R} \\mathfrak{g} \\mathcal{L} \\mathscr{F} \\ell', display: false },
  ]
  for (const formula of formulas) {
    phase = `formula ${formula.source}`
    try {
      const drawing = __r(mathId).mathSvgOf(formula)
      if (drawing?.inner.includes('<path')) {
        print(`FORMULA OK ${formula.source} (${drawing.widthEx}ex x ${drawing.heightEx}ex)`)
      } else {
        print(`FORMULA FAIL ${formula.source}: no drawing`)
      }
    } catch (error) {
      print(`FORMULA FAIL ${formula.source}: ${describe(error)}`)
    }
  }
  phase = 'after the check'
  print(`DONE ${routes.keys().length}`)
})()
