// Desktop (web): no notifications or background tasks; the Settings toggles hide (NOTIFY_SUPPORTED).
import type { NotifyKind } from './notify'

export const NOTIFY_SUPPORTED = false
export const setNotify = async (_kind: NotifyKind, _on: boolean): Promise<'ok' | 'denied' | 'restricted'> => 'restricted'
export const testNotify = async (_kind: NotifyKind): Promise<boolean> => false
export const syncNotifyTask = async (): Promise<void> => {}
export const useNotificationTaps = (_navReady: boolean): void => {}
export const useAskHubNotify = (_active: boolean): void => {}
export const explainRestricted = (): void => {}
