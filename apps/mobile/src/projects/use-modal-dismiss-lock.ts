import { useNavigation } from 'expo-router'
import { useEffect } from 'react'

export const useModalDismissLock = (locked: boolean) => {
  const navigation = useNavigation()
  useEffect(() => {
    navigation.getParent()?.setOptions({ gestureEnabled: !locked })
  }, [navigation, locked])
}
