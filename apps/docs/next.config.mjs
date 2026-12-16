import { createMDX } from 'fumadocs-mdx/next'

const withDocs = createMDX()

export default withDocs({
  output: 'export',
  devIndicators: false,
  allowedDevOrigins: ['*.byatlas.dev'],
  images: { unoptimized: true },
  transpilePackages: ['@dltech/atlas-ui'],
})
