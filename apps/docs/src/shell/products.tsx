import { Cloud, CodeXml, FileText, type LucideIcon } from 'lucide-react'

export const CLOUD_PRODUCT = 'Atlas Cloud'
export const SDK_PRODUCT = 'Agent SDK'

export const PRODUCTS: { name: string; href: string; icon: LucideIcon }[] = [
  { name: CLOUD_PRODUCT, href: '/cloud', icon: Cloud },
  { name: SDK_PRODUCT, href: '/sdk', icon: CodeXml },
]

export function productOf(pathname: string | null): string | null {
  if (pathname === null) return null
  if (pathname.startsWith('/cloud')) return CLOUD_PRODUCT
  if (pathname.startsWith('/sdk')) return SDK_PRODUCT
  return null
}

export function productHref(product: string): string {
  return PRODUCTS.find((item) => item.name === product)?.href ?? '/'
}

export function productIcon(product: string): LucideIcon {
  return PRODUCTS.find((item) => item.name === product)?.icon ?? FileText
}

export function sectionTitle(product: string): string {
  return product === CLOUD_PRODUCT ? 'Working in Cloud' : 'Build with the SDK'
}

export function resourceFor(product: string): { label: string; href: string } {
  return product === CLOUD_PRODUCT
    ? { label: 'Open Cloud', href: 'https://byatlas.io' }
    : { label: 'SDK on npm', href: 'https://www.npmjs.com/package/@byatlas/agent-sdk' }
}
