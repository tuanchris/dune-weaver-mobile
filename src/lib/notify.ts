// Notifications, phone only (no server, no push token): new Pattern Hub patterns
// and new firmware. A background task (expo-background-task: BGTaskScheduler on
// iOS, WorkManager on Android) reads the hub's public catalog and GitHub's latest
// firmware release and posts a LOCAL notification. The system picks when it runs
// (on iOS often overnight, and never once the app is swiped away), so the in-app
// red marks stay the reliable signal; this reaches people who don't open the app.
// It never touches a table: the phone may be anywhere, and no UI is up.
// Desktop (web) has none of it: notify.web.ts.

import { useEffect } from 'react'
import { Alert, Platform } from 'react-native'
import * as Notifications from 'expo-notifications'
import * as BackgroundTask from 'expo-background-task'
import * as TaskManager from 'expo-task-manager'
import { useBoards } from '../stores/useBoards'
import { useLibrary } from '../stores/useLibrary'
import { usePrefs } from '../stores/usePrefs'
import { fwUpdateAvailable } from '../stores/useUpdates'
import { initAppLog, log } from '../stores/useAppLog'
import { isDemoBase } from '../api/demoBoard'
import { fetchLatestFirmware } from './updates'
import { fetchHubCatalog, newHubPatterns } from './patternHub'
import { restore as restoreAccount, useHubAccount } from './hubAuth'
import { navigationRef } from '../navigation'
import { tr, trn, useLang } from '../i18n'

export const NOTIFY_SUPPORTED = true
export type NotifyKind = 'hub' | 'fw'

const TASK = 'dw-notify-check'
const CHANNEL = 'updates'
/** Minutes; a floor the system treats as a hint (Android's minimum is 15). */
const EVERY_MIN = 4 * 60

type Open = 'hub' | 'firmware'

// Shown in the foreground too: the checks run in the background, but one that
// finishes as the app opens (or a __DEV__ test) would otherwise be dropped.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
})

// Defined at startup (index.ts imports this file): the system may launch the app just to run it.
TaskManager.defineTask(TASK, async () => {
  try {
    await runChecks()
    return BackgroundTask.BackgroundTaskResult.Success
  } catch (e) {
    log.warn('notify', `Background check failed: ${(e as Error)?.message ?? e}`)
    return BackgroundTask.BackgroundTaskResult.Failed
  }
})

async function runChecks(): Promise<void> {
  await initAppLog()
  if (!useLang.getState().hydrated) await useLang.getState().hydrate()
  // Launched just for this task, nothing has loaded (App.tsx waits for the
  // foreground). Already running, the stores are live: leave them.
  if (!useBoards.getState().hydrated) {
    await Promise.all([useBoards.getState().hydrate(), useLibrary.getState().hydrate(), usePrefs.getState().hydrate()])
  }
  await restoreAccount()
  const { notifyHub, notifyFw } = usePrefs.getState()
  const [hub, fw] = await Promise.allSettled([notifyHub && checkHub(), notifyFw && checkFirmware()])
  const said = (on: boolean, r: PromiseSettledResult<boolean>): string =>
    !on ? 'off' : r.status === 'rejected' ? `failed (${(r.reason as Error)?.message ?? r.reason})` : r.value ? 'notified' : 'nothing new'
  // One line per run in Settings › Diagnostics: the only sign the system ran it.
  log.info('notify', `Background check: patterns ${said(notifyHub, hub)}, firmware ${said(notifyFw, fw)}`)
}

/** New hub patterns, by the red mark's rule: a plan owner, where Browse shows the hub, on a round table.
 * `test` (testNotify) counts every pattern the phone lacks as new. Resolves whether it posted. */
async function checkHub(test = false): Promise<boolean> {
  const account = useHubAccount.getState()
  const board = useBoards.getState().getActive()
  // useIsRect reads live status, which a background task has none of; a saved travel is a rectangle's.
  if (account.state !== 'member' || board?.travel) return false
  const { patterns, launched } = await fetchHubCatalog()
  if (!launched && !account.admin) return false
  const prefs = usePrefs.getState()
  const fresh = newHubPatterns(patterns, board, test ? [] : [...prefs.hubSeen, ...prefs.hubShown, ...prefs.hubNotified])
  if (!fresh.length) return false
  const names = fresh.slice(0, 2).map((p) => p.title)
  const rest = fresh.length - names.length
  await post(
    trn(fresh.length, 'New on the Pattern Hub', '{n} new patterns on the Pattern Hub'),
    rest > 0 ? tr('{names} and {rest} more.', { names: names.join(', '), rest }) : `${listOf(names)}.`,
    'hub',
  )
  usePrefs.getState().setHubNotified([...new Set([...usePrefs.getState().hubNotified, ...fresh.map((p) => p.id)])])
  return true
}

/** "A", "A and B", "A, B and C". */
const listOf = (names: string[]): string =>
  names.length < 2 ? (names[0] ?? '') : tr('{names} and {last}', { names: names.slice(0, -1).join(', '), last: names[names.length - 1] })

/** A new firmware release (the same check as the Settings badge), once, naming every saved table that's behind.
 * `test` (testNotify) names every real table, behind or not. Resolves whether it posted. */
async function checkFirmware(test = false): Promise<boolean> {
  const latest = await fetchLatestFirmware()
  if (!latest || (!test && usePrefs.getState().fwNotified === latest.version)) return false
  const behind = useBoards.getState().boards.filter((b) => !isDemoBase(b.base) && (test || fwUpdateAvailable(latest, b.fw)))
  if (!behind.length) return false
  const names = behind.map((b) => b.name)
    await post(tr('Firmware {version} is out', { version: latest.version }), tr('Update {who} in Settings › Firmware.', { who: listOf(names) }), 'firmware')
  usePrefs.getState().setFwNotified(latest.version)
  return true
}

async function ensureChannel(): Promise<void> {
  if (Platform.OS !== 'android') return
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: tr('New patterns and updates'),
    importance: Notifications.AndroidImportance.DEFAULT,
  })
}

async function post(title: string, body: string, open: Open): Promise<void> {
  await ensureChannel()
  await Notifications.scheduleNotificationAsync({
    content: { title, body, data: { open } },
    trigger: Platform.OS === 'android' ? { channelId: CHANNEL } : null,
  })
}

async function askPermission(): Promise<boolean> {
  await ensureChannel()
  const { granted } = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: false, allowSound: false } })
  return granted
}

/**
 * Switch one kind on or off. On asks for permission first; 'denied' (no
 * notifications: the caller points to the system Settings) and 'restricted'
 * (no background tasks at all, which on iOS means the simulator) leave it off. What's out now counts as notified (the hub's
 * catalog, the latest firmware): the in-app marks already show it, and a
 * notification is for what comes next.
 */
export async function setNotify(kind: NotifyKind, on: boolean): Promise<'ok' | 'denied' | 'restricted'> {
  if (on) {
    if (!(await askPermission())) return 'denied'
    if ((await BackgroundTask.getStatusAsync()) !== BackgroundTask.BackgroundTaskStatus.Available) return 'restricted'
    const prefs = usePrefs.getState()
    if (kind === 'hub') {
      const { patterns } = await fetchHubCatalog()
      prefs.setHubNotified([...new Set([...prefs.hubNotified, ...patterns.map((p) => p.id)])])
    } else {
      const latest = await fetchLatestFirmware().catch(() => null)
      if (latest) prefs.setFwNotified(latest.version)
    }
  }
  usePrefs.getState().setNotify(kind, on)
  await syncNotifyTask()
  return 'ok'
}

/** __DEV__ (NotifyToggle's test button): run one check now, in the foreground, as if nothing had been announced yet. */
export async function testNotify(kind: NotifyKind): Promise<boolean> {
  if (!(await askPermission())) return false
  await restoreAccount()
  return kind === 'hub' ? checkHub(true) : checkFirmware(true)
}

/** Register the background task while any kind is on, drop it when none is. At launch too, to self-heal. */
export async function syncNotifyTask(): Promise<void> {
  const { notifyHub, notifyFw } = usePrefs.getState()
  const registered = await TaskManager.isTaskRegisteredAsync(TASK)
  if ((notifyHub || notifyFw) && !registered) await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: EVERY_MIN })
  else if (!notifyHub && !notifyFw && registered) await BackgroundTask.unregisterTaskAsync(TASK)
}

/** What a 'restricted' answer from setNotify means, said to the user. */
export function explainRestricted(): void {
  Alert.alert(tr('Can’t check in the background'), tr('This device doesn’t run background tasks (the iOS simulator never does).'))
}

/**
 * Ask once a round (usePrefs.hubNotifyAsked, HUB_ASK_ROUND) whether to turn on new-pattern
 * notifications, at a plan owner's first launch with the hub reachable, or just
 * after signing in (`active`, App.tsx). Through 1.5.1 it waited for the Pattern
 * Hub tab or the account page. Our question comes first
 * because the system's can be asked only once; "Notify me" then asks it. A beat
 * late, so a finished sign-in's window is gone before the alert.
 */
export function useAskHubNotify(active: boolean): void {
  const asked = usePrefs((s) => s.hubNotifyAsked)
  const on = usePrefs((s) => s.notifyHub)
  useEffect(() => {
    if (!active || asked || on) return
    const t = setTimeout(() => void askHubNotify(), 800)
    return () => clearTimeout(t)
  }, [active, asked, on])
}

async function askHubNotify(): Promise<void> {
  const prefs = usePrefs.getState()
  if (prefs.hubNotifyAsked || prefs.notifyHub) return
  prefs.setHubNotifyAsked() // first: shown once a round, whatever the answer
  const perm = await Notifications.getPermissionsAsync()
  // Refused in the system's Settings: asking would do nothing. The switch still says how.
  if (!perm.granted && !perm.canAskAgain) return
  Alert.alert(tr('Get notified about new patterns?'), tr('Dune Weaver can let you know when patterns are added to the Pattern Hub. You can change this in Settings › duneweaver.com.'), [
    { text: tr('Not now'), style: 'cancel' },
    {
      text: tr('Notify me'),
      onPress: () =>
        void setNotify('hub', true)
          .then((r) => r === 'restricted' && explainRestricted())
          .catch((e: unknown) => log.warn('notify', `Turning on failed: ${(e as Error)?.message ?? e}`)),
    },
  ])
}

/** A tap on one of these notifications opens what it's about, once the navigator is up. */
export function useNotificationTaps(navReady: boolean): void {
  const response = Notifications.useLastNotificationResponse()
  useEffect(() => {
    if (!navReady || !navigationRef.isReady() || !response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return
    const open = response.notification.request.content.data?.open
    if (open === 'hub') navigationRef.navigate('Browse', { tab: 'hub' })
    else if (open === 'firmware') navigationRef.navigate('Settings', { screen: 'Firmware', initial: false })
    Notifications.clearLastNotificationResponse()
  }, [navReady, response])
}
