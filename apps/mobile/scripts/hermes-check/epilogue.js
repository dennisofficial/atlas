;(() => {
  const { startIds, contextId, mathId } = globalThis.__hermesCheck
  const describe = (error) => (error?.stack ? error.stack : String(error))
  const reported = []

  for (const id of startIds) {
    try {
      __r(id)
    } catch (error) {
      print(`START FAIL ${id}: ${describe(error)}`)
    }
  }
  globalThis.ErrorUtils?.setGlobalHandler((error) => reported.push(describe(error)))

  const routes = __r(contextId)
  for (const key of routes.keys()) {
    reported.length = 0
    try {
      const route = routes(key)
      if (route == null || reported.length > 0) {
        print(`ROUTE FAIL ${key}: ${reported[0] ?? 'the module loaded as undefined'}`)
      } else {
        print(`ROUTE OK ${key}`)
      }
    } catch (error) {
      print(`ROUTE FAIL ${key}: ${describe(error)}`)
    }
  }

  const formulas = [
    { source: 'E = mc^2', display: false },
    { source: '\\frac{a}{b} + \\sum_{i=1}^{n} i', display: true },
    { source: '\\mathbb{R} \\mathfrak{g} \\mathcal{L} \\mathscr{F} \\ell', display: false },
  ]
  for (const formula of formulas) {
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
  print(`DONE ${routes.keys().length}`)
})()
