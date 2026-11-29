'use client'

import { useCallback } from 'react'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@dltech/atlas-ui/components/alert-dialog'
import { Button } from '@dltech/atlas-ui/components/button'

import { signedInDevicesOf, type ISignedInDevice } from '@dltech/atlas-client/settings'
import { useCloudQuery } from '@/lib/use-cloud-query'

import {
  fetchCurrentSession,
  fetchSessions,
  revokeOtherSessions,
  revokeSession,
} from '../data/personal/auth-session-api'
import { QuerySection } from '../data/personal/query-boundary'
import { SecurityDevicesSkeleton } from '../skeletons/library-skeletons'
import { useSaveAction } from '../data/personal/use-save-action'
import { DeviceRow } from '../parts/security-device-row'
import { SettingsPage } from '../settings-layout'

async function loadDevices(): Promise<ISignedInDevice[]> {
  const [sessions, current] = await Promise.all([fetchSessions(), fetchCurrentSession()])
  return signedInDevicesOf({ sessions, currentToken: current.session?.token ?? null })
}

export function SecurityPage() {
  const devicesQuery = useCloudQuery({
    key: 'security-sessions',
    load: loadDevices,
  })
  const { reload } = devicesQuery
  const { saving, run } = useSaveAction()

  const handleRevoke = useCallback(
    (token: string) =>
      void run({
        work: async () => {
          await revokeSession(token)
          reload()
        },
        success: 'Session revoked',
      }),
    [run, reload],
  )
  const handleRevokeOthers = useCallback(
    () =>
      void run({
        work: async () => {
          await revokeOtherSessions()
          reload()
        },
        success: 'Signed out of other devices',
      }),
    [run, reload],
  )

  return (
    <SettingsPage
      actions={
        <AlertDialog>
          <AlertDialogTrigger render={<Button variant="outline" size="sm" disabled={saving} />}>
            Sign out of all other devices
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Sign out of all other devices?</AlertDialogTitle>
              <AlertDialogDescription>
                Every browser, CLI, TUI, and sandbox session except this one is revoked. Each will
                need to sign in again.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={() => handleRevokeOthers()}>
                Sign out others
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      }
    >
      <QuerySection
        query={devicesQuery}
        title="Signed-in devices"
        description="Browsers, terminals, and sandboxes holding a session for your account."
        skeleton={<SecurityDevicesSkeleton />}
      >
        {(devices) => (
          <>
            {devices.map((device) => (
              <DeviceRow key={device.id} device={device} onRevoke={handleRevoke} />
            ))}
          </>
        )}
      </QuerySection>
    </SettingsPage>
  )
}
