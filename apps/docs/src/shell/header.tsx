'use client'

import { cn } from '@dltech/atlas-ui'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@dltech/atlas-ui/components/sheet'
import { ArrowUpRight, Menu } from 'lucide-react'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import logo from '../../../../assets/brand/atlas-icon.png'
import { GlobalSearch } from '../search'
import { PRODUCTS, productOf } from './products'
import { ThemeToggle } from './theme-toggle'

export function Header() {
  const active = productOf(usePathname())

  return (
    <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/85">
      <div className="relative mx-auto flex h-16 max-w-7xl items-center gap-x-3 px-5 md:px-10 xl:gap-x-7">
        <a
          href="/"
          className="flex items-center gap-1.5 text-xl font-semibold tracking-tight whitespace-nowrap"
        >
          <Image className="dark:invert" src={logo} width={30} height={30} alt="" priority />
          Atlas <span className="font-normal text-muted-foreground">Docs</span>
        </a>
        <nav aria-label="Products" className="hidden h-16 items-center gap-5 lg:flex">
          {PRODUCTS.map(({ name, href, icon: Icon }) => {
            const current = name === active
            return (
              <a
                key={name}
                href={href}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'flex h-full items-center gap-2 border-b-2 text-sm font-medium hover:text-foreground',
                  current
                    ? 'border-foreground text-foreground'
                    : 'border-transparent text-muted-foreground',
                )}
              >
                <Icon aria-hidden className="size-4" />
                {name}
              </a>
            )
          })}
        </nav>
        <div className="ml-auto w-11 sm:absolute sm:left-1/2 sm:w-56 sm:-translate-x-1/2 lg:w-44 xl:w-80">
          <GlobalSearch />
        </div>
        <div className="flex shrink-0 items-center gap-1 sm:ml-auto sm:gap-3">
          <a
            href="https://byatlas.io"
            className="hidden items-center gap-1 text-sm text-muted-foreground hover:text-foreground sm:flex"
          >
            Open Atlas <ArrowUpRight aria-hidden className="size-4" />
          </a>
          <ThemeToggle />
          <MobileMenu active={active} />
        </div>
      </div>
    </header>
  )
}

function MobileMenu({ active }: { active: string | null }) {
  return (
    <Sheet>
      <SheetTrigger
        aria-label="Open menu"
        className="flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground lg:hidden"
      >
        <Menu aria-hidden className="size-5" />
      </SheetTrigger>
      <SheetContent side="left" className="w-72">
        <SheetHeader>
          <SheetTitle>Documentation</SheetTitle>
        </SheetHeader>
        <nav aria-label="Products" className="flex flex-col gap-1">
          {PRODUCTS.map(({ name, href, icon: Icon }) => {
            const current = name === active
            return (
              <a
                key={name}
                href={href}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium',
                  current
                    ? 'bg-muted text-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Icon aria-hidden className="size-4" />
                {name}
              </a>
            )
          })}
          <a
            href="https://byatlas.io"
            className="mt-6 flex items-center gap-1 px-3 py-2 text-sm text-muted-foreground hover:text-foreground"
          >
            Open Atlas <ArrowUpRight aria-hidden className="size-4" />
          </a>
        </nav>
      </SheetContent>
    </Sheet>
  )
}
