'use client'

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

enum EScrollState {
  Fits,
  More,
  End,
}

export function NoticeMarkdown({ label, children }: { label: string; children: ReactNode }) {
  const viewport = useRef<HTMLElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const [scroll, setScroll] = useState(EScrollState.Fits)

  useLayoutEffect(() => {
    const box = viewport.current
    const text = content.current
    if (box === null || text === null) return
    const handleScroll = () => {
      const limit = box.scrollHeight - box.clientHeight
      if (limit <= 0) return setScroll(EScrollState.Fits)
      setScroll(limit - box.scrollTop > 0.5 ? EScrollState.More : EScrollState.End)
    }
    const observer = new ResizeObserver(handleScroll)
    observer.observe(box)
    observer.observe(text)
    box.addEventListener('scroll', handleScroll)
    handleScroll()
    return () => {
      box.removeEventListener('scroll', handleScroll)
      observer.disconnect()
    }
  }, [])

  return (
    <div className="relative rounded-md bg-muted text-foreground">
      <section
        ref={viewport}
        aria-label={label}
        tabIndex={scroll === EScrollState.Fits ? undefined : 0}
        className="max-h-64 scroll-pb-12 overflow-auto rounded-md p-2 text-sm leading-relaxed wrap-anywhere outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div ref={content} className="[&_:is(h1,h2,h3,h4,h5,h6)]:text-sm">
          {children}
        </div>
      </section>
      {scroll === EScrollState.More ? (
        <div
          aria-hidden
          data-slot="notice-scroll-fade"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-12 rounded-b-md bg-linear-to-b from-muted/0 to-muted"
        />
      ) : null}
    </div>
  )
}
