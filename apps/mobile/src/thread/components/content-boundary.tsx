import { Component, type ReactNode } from 'react'

interface IContentBoundaryProps {
  fallback: ReactNode
  children: ReactNode
}

export class ContentBoundary extends Component<IContentBoundaryProps, { failed: boolean }> {
  override state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}
