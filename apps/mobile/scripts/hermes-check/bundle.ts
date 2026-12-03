export enum EProbe {
  RouteOk = 'ROUTE OK',
  RouteFail = 'ROUTE FAIL',
  StartFail = 'START FAIL',
  FormulaOk = 'FORMULA OK',
  FormulaFail = 'FORMULA FAIL',
  Fatal = 'FATAL',
  Done = 'DONE',
}

export interface IHermesReport {
  routes: number
  failures: string[]
}

const START_CALL = /^__r\((\d+)\);$/
const ROUTE_CONTEXT =
  /^__d\(function\(g,r,i,a,m,e,d\)\{var t=Object\.defineProperties\(\{\},\{"\.\/.*\},(\d+),\[[\d,]*\]\);$/m
const MATH_MODULE = /^__d\(.*Object\.defineProperty\(e,"mathSvgOf",.*\},(\d+),\[[\d,]*\]\);$/m

const failingProbes: readonly string[] = [
  EProbe.RouteFail,
  EProbe.StartFail,
  EProbe.FormulaFail,
  EProbe.Fatal,
]

export const assembledBundleOf = ({
  bundle,
  prelude,
  epilogue,
}: {
  bundle: string
  prelude: string
  epilogue: string
}): string => {
  const lines = bundle.trimEnd().split('\n')
  const startIds: number[] = []
  for (let last = lines.at(-1); last !== undefined; last = lines.at(-1)) {
    const start = START_CALL.exec(last)
    if (start === null) break
    startIds.unshift(Number(start[1]))
    lines.pop()
  }
  const body = lines.join('\n')
  const context = ROUTE_CONTEXT.exec(body)
  if (context === null) throw new Error('no expo-router route context in the bundle')
  const math = MATH_MODULE.exec(body)
  if (math === null) throw new Error('no module exports mathSvgOf in the bundle')
  const ids = { startIds, contextId: Number(context[1]), mathId: Number(math[1]) }
  return `${prelude}\nglobalThis.__hermesCheck=${JSON.stringify(ids)};\n${body}\n${epilogue}\n`
}

const probeOf = (line: string): string | undefined =>
  Object.values(EProbe).find((probe) => line.startsWith(`${probe} `))

export const reportOf = ({
  output,
  exitCode,
}: {
  output: string
  exitCode: number | null
}): IHermesReport => {
  const lines = output.split('\n')
  const failures = lines.filter((line) => failingProbes.includes(probeOf(line) ?? ''))
  const routes = lines.filter((line) => probeOf(line) === EProbe.RouteOk).length
  if (exitCode !== 0) failures.push(`the Hermes VM exited with ${exitCode}`)
  else if (!lines.some((line) => probeOf(line) === EProbe.Done)) {
    failures.push('the check never finished')
  } else if (routes === 0) failures.push('no route loaded')
  else if (!lines.some((line) => probeOf(line) === EProbe.FormulaOk)) {
    failures.push('no formula rendered')
  }
  return { routes, failures }
}
