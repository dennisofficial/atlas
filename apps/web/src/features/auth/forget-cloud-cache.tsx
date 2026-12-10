'use client'

import { useEffect } from 'react'

import { forgetCloudCache } from '@/lib/cloud-cache'

export function ForgetCloudCache() {
  useEffect(() => forgetCloudCache(), [])
  return null
}
