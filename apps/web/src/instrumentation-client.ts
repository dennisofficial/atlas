import type { RouterTransitionType } from 'next'

import { notifySessionNavigation } from '@/features/sessions/session-navigation'

import {
  markRouteNavigationStart,
  startRouteNavigationTracking,
} from '@/lib/analytics/route-navigation-runtime'

startRouteNavigationTracking()

export function onRouterTransitionStart(url: string, navigationType: RouterTransitionType): void {
  notifySessionNavigation(url)
  markRouteNavigationStart({ url, navigationType })
}
