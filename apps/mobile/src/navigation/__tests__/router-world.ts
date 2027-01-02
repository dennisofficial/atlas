const load = (path: string) => require(`expo-router/build/${path}`)

const { resolveNavigationDestination } = load('global-state/resolveNavigationDestination')
const { createNavigatorStateKey, createRouteKeyMinter, getChainFromRouteKey, ROOT_CHAIN } = load(
  'react-navigation/routers/stateKeys',
)
const { indexNavigationTree, reduceNavigationTree, resolveOrigin } = load(
  'global-state/reduceNavigationTree',
)
const { StackRouter } = load('react-navigation/routers/StackRouter')
const { TabRouter } = load('react-navigation/routers/TabRouter')

type TPartialRoute = { name: string; params?: Record<string, string>; state?: TPartialState }
type TPartialState = { routes: TPartialRoute[]; index?: number; routeNames?: string[] }
type TRoute = { key: string; name: string; params?: { id?: string }; state?: TState }
type TState = {
  key: string
  stale: boolean
  routeKeySeq: number
  index: number
  routes: TRoute[]
  routeNames: string[]
}
type TRouteNode = {
  route: string
  type: string
  contextKey: string
  dynamic: { name: string; deep: boolean }[] | null
  children: TRouteNode[]
  loadRoute: () => object
}
type TAction = { type: string; payload?: unknown }

const nodeOf = (route: string, children: TRouteNode[] = []): TRouteNode => {
  const dynamic = /^\[([^\]]+)\]$/.exec(route)?.[1]
  return {
    route,
    type: children.length > 0 ? 'layout' : 'route',
    contextKey: route,
    dynamic: dynamic === undefined ? null : [{ name: dynamic, deep: false }],
    children,
    loadRoute: () => ({}),
  }
}

const SESSION_ROUTES = ['index', '[id]', '[id]/file', '[id]/service', '[id]/shell']
const TAB_ROUTES = ['sessions', 'routines', 'factory', 'projects', 'artifacts']
const ABOVE_ROUTES = ['backlog/[projectId]/[number]', 'session-info/[id]', 'new-project', 'new']
const NEW_PROJECT_ROUTES = ['index', 'repository']

const APP_NODE = nodeOf('(app)', [
  nodeOf('(tabs)', [
    nodeOf(
      'sessions',
      SESSION_ROUTES.map((name) => nodeOf(name)),
    ),
    ...TAB_ROUTES.slice(1).map((name) => nodeOf(name, [nodeOf('index')])),
  ]),
  ...ABOVE_ROUTES.map((name) =>
    nodeOf(name, name === 'new-project' ? NEW_PROJECT_ROUTES.map((child) => nodeOf(child)) : []),
  ),
])
const ROOT_NODE = nodeOf('', [APP_NODE])

const stackRouter = StackRouter({})
const tabRouter = TabRouter({})

const completed = (partial: TPartialState, chain: unknown): TState => {
  const key: string = createNavigatorStateKey(chain)
  const minter = createRouteKeyMinter({ key, routeKeySeq: 0 })
  const routes = partial.routes.map((route) => {
    const routeKey: string = minter.mint(route.name)
    return {
      name: route.name,
      key: routeKey,
      ...(route.params === undefined ? {} : { params: route.params }),
      ...(route.state === undefined
        ? {}
        : { state: completed(route.state, getChainFromRouteKey(routeKey)) }),
    }
  })
  return {
    key,
    stale: false,
    routeKeySeq: minter.routeKeySeq,
    index: partial.index ?? routes.length - 1,
    routeNames: partial.routeNames ?? routes.map((route) => route.name),
    routes,
  }
}

const registryOf = (root: TState) => {
  const registry = new Map()
  const walk = (state: TState) => {
    const router = state.routeNames.includes(TAB_ROUTES[0] ?? '') ? tabRouter : stackRouter
    registry.set(state.key, {
      reduce: (current: TState, action: TAction) =>
        router.getStateForAction(current, action, {
          routeNames: current.routeNames,
          routeParamList: {},
          routeGetIdList: {},
        }),
      shouldActionChangeFocus: router.shouldActionChangeFocus,
      getStateForRouteFocus: (current: TState, key: string) =>
        router.getStateForRouteFocus(current, key),
    })
    for (const route of state.routes) if (route.state !== undefined) walk(route.state)
  }
  walk(root)
  return registry
}

const wrapped = (app: TPartialState): TPartialState => ({
  routes: [
    {
      name: '__root',
      state: { routeNames: ['(app)'], routes: [{ name: '(app)', state: app }] },
    },
  ],
})

const targetOf = (href: string): TPartialState => {
  const id = /^\/sessions\/([^/]+)$/.exec(href)?.[1]
  const params = id === undefined ? undefined : { id: decodeURIComponent(id) }
  const leaf: TPartialRoute =
    params === undefined ? { name: 'index' } : { name: '[id]', params: { ...params } }
  return wrapped({
    routes: [
      { name: '(tabs)', state: { routes: [{ name: 'sessions', state: { routes: [leaf] } }] } },
    ],
  })
}

export enum ETab {
  Sessions = 'sessions',
  Routines = 'routines',
  Factory = 'factory',
  Projects = 'projects',
  Artifacts = 'artifacts',
}

export type TWorldStart = {
  tab: ETab
  sessions: { name: string; id?: string }[]
  above?: { name: string; nested?: string[] }[]
}

const startOf = ({ tab, sessions, above = [] }: TWorldStart): TPartialState =>
  wrapped({
    routeNames: ['(tabs)', ...ABOVE_ROUTES],
    routes: [
      {
        name: '(tabs)',
        state: {
          index: TAB_ROUTES.indexOf(tab),
          routeNames: TAB_ROUTES,
          routes: TAB_ROUTES.map((name) => ({
            name,
            state:
              name === ETab.Sessions
                ? {
                    routeNames: SESSION_ROUTES,
                    routes: sessions.map((entry) => ({
                      name: entry.name,
                      ...(entry.id === undefined ? {} : { params: { id: entry.id } }),
                    })),
                  }
                : { routeNames: ['index'], routes: [{ name: 'index' }] },
          })),
        },
      },
      ...above.map(({ name, nested }) => ({
        name,
        ...(nested === undefined
          ? {}
          : {
              state: {
                routeNames: NEW_PROJECT_ROUTES,
                routes: nested.map((child) => ({ name: child })),
              },
            }),
      })),
    ],
  })

export const routerWorldOf = (start: TWorldStart) => {
  let state = completed(startOf(start), ROOT_CHAIN)
  const unhandled: string[] = []

  const dispatch = (action: TAction) => {
    const registry = registryOf(state)
    const tree = indexNavigationTree(state)
    const origin = resolveOrigin(tree.rootNode, tree.nodes, registry, undefined)
    const reduction = reduceNavigationTree(action, registry, { origin, tree })
    if (!reduction.handled) unhandled.push(action.type)
    else state = reduction.nextState
  }

  const linkTo = (type: string) => (href: unknown) =>
    dispatch(
      resolveNavigationDestination({
        targetState: targetOf(String(href)),
        navigationState: state,
        routeNode: ROOT_NODE,
        registry: registryOf(state),
        action: { type, payload: {} },
      }),
    )

  const childOf = (name: string, from: TState | undefined) =>
    from?.routes.find((route) => route.name === name)?.state

  const app = () => childOf('(app)', childOf('__root', state))
  const tabs = () => childOf('(tabs)', app())
  const describeRoute = (route: TRoute) =>
    route.params?.id === undefined ? route.name : `${route.name} ${route.params.id}`

  return {
    router: {
      replace: linkTo('REPLACE'),
      dismissTo: linkTo('POP_TO'),
      dismissAll: () => dispatch({ type: 'POP_TO_TOP' }),
    },
    unhandled,
    screens: () => app()?.routes.map((route) => route.name),
    tab: () => tabs()?.routes[tabs()?.index ?? 0]?.name,
    sessions: () => childOf('sessions', tabs())?.routes.map(describeRoute),
    sessionKeys: () => childOf('sessions', tabs())?.routes.map((route) => route.key) ?? [],
    pathname: (): string => {
      const focused = app()?.routes[app()?.index ?? 0]
      if (focused === undefined) return '/'
      if (focused.name !== '(tabs)') return `/${focused.name.replace(/\[[^\]]+\]/g, '1')}`
      const tab = tabs()?.routes[tabs()?.index ?? 0]
      const leaf = tab?.state?.routes[tab.state.index]
      if (leaf === undefined || leaf.name === 'index') return `/${tab?.name}`
      return `/${tab?.name}/${leaf.name.replace('[id]', leaf.params?.id ?? '')}`
    },
  }
}
