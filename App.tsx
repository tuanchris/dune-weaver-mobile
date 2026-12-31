import React, { useEffect, useRef, useState } from 'react'
import { StatusBar } from 'expo-status-bar'
import { AppState, Platform, View } from 'react-native'
import { NavigationContainer, DefaultTheme, DarkTheme, type InitialState, type Theme } from '@react-navigation/native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { useFonts } from 'expo-font'
import { BricolageGrotesque_600SemiBold, BricolageGrotesque_700Bold } from '@expo-google-fonts/bricolage-grotesque'
import { IBMPlexMono_400Regular, IBMPlexMono_500Medium } from '@expo-google-fonts/ibm-plex-mono'

import { AppTabs } from './src/components/AppTabs'
import { NowPlayingPane, NowPlayingSheet } from './src/components/NowPlayingBar'
import { useAnySheetOpen } from './src/components/Sheet'
import { Toaster } from './src/components/Toaster'
import { Onboarding } from './src/components/Onboarding'
import { PreviewGenerator } from './src/components/PreviewGenerator'
import { SandPreviewGenerator } from './src/components/SandPreviewGenerator'
import { useBoards } from './src/stores/useBoards'
import { useStatus } from './src/stores/useStatus'
import { useTheme } from './src/stores/useTheme'
import { useLibrary } from './src/stores/useLibrary'
import { usePrefs } from './src/stores/usePrefs'
import { useBranding } from './src/stores/useBranding'
import { usePreviews } from './src/stores/usePreviews'
import { useUpdates, appUpdateAvailable, fwUpdateAvailable } from './src/stores/useUpdates'
import { syncClock } from './src/lib/clock'
import { useAutoRelocate } from './src/lib/relocate'
import { useTableLogSync } from './src/lib/tableLogSync'
import { useFavoritesPlaylistSync } from './src/lib/favoritesPlaylist'
import { useCatalogRefreshOnIdle } from './src/lib/catalogRefresh'
import { useHubAutoSync, useHubOwnerOnline, useNewHubPatterns, useSettlePendingTableSync } from './src/lib/patternHub'
import { useHubAuthLinks } from './src/lib/hubAuth'
import { initAppLog, log } from './src/stores/useAppLog'
import { syncNotifyTask, useAskHubNotify, useNotificationTaps } from './src/lib/notify'
import { navigationRef } from './src/navigation'
import { useLang } from './src/i18n'

/**
 * The system may launch the app in the background just to run a task
 * (lib/notify.ts's check, a finished background upload). Nothing of the app
 * starts until it's first in the foreground: no launch burst at the table, no
 * account read, no hub download while nobody is looking.
 */
export default function Root(): React.JSX.Element | null {
  // Web (desktop): 'background' only means a hidden window, which still starts.
  const [awake, setAwake] = useState(Platform.OS === 'web' || AppState.currentState !== 'background')
  useEffect(() => {
    if (awake) return
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') setAwake(true)
    })
    // The startup state can be corrected before this subscribes (no change event then).
    if (AppState.currentState !== 'background') setAwake(true)
    return () => sub.remove()
  }, [awake])
  return awake ? <App /> : null
}

function App() {
  // Display + telemetry faces (body text stays the system font). Gate render on
  // this alongside hydration — Android silently drops unknown fontFamily names.
  const [fontsLoaded] = useFonts({
    BricolageGrotesque_600SemiBold,
    BricolageGrotesque_700Bold,
    IBMPlexMono_400Regular,
    IBMPlexMono_500Medium,
  })
  const hydrateBoards = useBoards((s) => s.hydrate)
  const hydrateLibrary = useLibrary((s) => s.hydrate)
  const hydratePrefs = usePrefs((s) => s.hydrate)
  const hydrateBranding = useBranding((s) => s.hydrate)
  const hydratePreviews = usePreviews((s) => s.hydrate)
  const hydrated = useBoards((s) => s.hydrated)
  const hydrateLang = useLang((s) => s.hydrate)
  const langReady = useLang((s) => s.hydrated)
  const lang = useLang((s) => s.lang)
  // tr() reads the language when it renders, so a change remounts the screens (the
  // `key`s below); the navigator starts again where it was.
  const navState = useRef<InitialState | undefined>(undefined)
  const boards = useBoards((s) => s.boards)
  // The active board's base URL. A stable string selector: it does NOT change
  // when the poller backfills MAC/hostname onto the board (noteIdentity), so the
  // launch effect below fires ONCE instead of a second full burst ~1s in.
  const activeBase = useBoards((s) => s.getActiveBase())
  const setBase = useStatus((s) => s.setBase)
  const colors = useTheme((s) => s.colors)
  const mode = useTheme((s) => s.mode)

  // Follow the active table to a new IP when DHCP moves it (mDNS re-scan).
  useAutoRelocate()

  // NOTE: preview-bundle sync is MANUAL only (Settings → "Sync previews from
  // table"). It used to run automatically once per table per session; the owner
  // wants it explicit so the app never reads the card's bundle on its own.
  useTableLogSync()
  useFavoritesPlaylistSync()
  useCatalogRefreshOnIdle()
  // Opt-in (Browse › Pattern Hub): new hub patterns download to this phone.
  useHubAutoSync()
  useSettlePendingTableSync()
  // duneweaver.com sign-in: reads the account, finishes sign-ins from a link.
  useHubAuthLinks()

  // Count badge on the Settings tab: a newer app in the store, and/or a newer
  // firmware release than what the active table reports (0–2).
  const appLatest = useUpdates((s) => s.appLatest)
  const fwLatest = useUpdates((s) => s.fwLatest)
  const tableFw = useStatus((s) => s.status?.fw ?? null)
  const updateCount = Number(appUpdateAvailable(appLatest)) + Number(fwUpdateAvailable(fwLatest, tableFw))
  // Count badge on Browse: Pattern Hub patterns new to this phone.
  const newPatterns = useNewHubPatterns().length
  // A tap on a notification (lib/notify.ts) opens what it's about.
  const [navReady, setNavReady] = useState(false)
  useNotificationTaps(navReady)
  // Plan owners are asked once a round about new-pattern notifications: at launch, or on signing in.
  const hubOwner = useHubOwnerOnline()
  const sheetOpen = useAnySheetOpen()
  useAskHubNotify(navReady && hubOwner && !sheetOpen)

  // Hydrate persisted state on launch.
  useEffect(() => {
    void initAppLog() // diagnostics ring buffer + uncaught-error hook
    void hydrateLang()
    hydrateBoards()
    hydrateLibrary()
    // The notification check's background task follows the saved switches.
    hydratePrefs().then(() => syncNotifyTask().catch((e: unknown) => log.warn('notify', `Task sync failed: ${(e as Error)?.message ?? e}`)))
    hydrateBranding()
    hydratePreviews()
    useUpdates.getState().check() // best-effort; silently stays unknown offline
  }, [hydrateLang, hydrateBoards, hydrateLibrary, hydratePrefs, hydrateBranding, hydratePreviews])

  // Point the status poller at the active board whenever it changes, and select
  // that board's on-table view (patterns + playlists) from the persisted cache.
  // loadTable is now stale-while-revalidate: it shows the cached catalog and
  // only hits the board on the first-ever load — a heavy SD read no longer runs
  // on every launch (pull-to-refresh in Browse re-reads on demand).
  useEffect(() => {
    setBase(activeBase)
    useLibrary.getState().loadTable(activeBase)
    useLibrary.getState().loadPlaylists(activeBase)
    // Keep the table's clock correct so Still Sands fires on schedule: push the
    // device time/timezone if they differ (best-effort, once per active board).
    if (activeBase) syncClock(activeBase)
  }, [activeBase, setBase])

  // Pause the 1 Hz status poll while the app is backgrounded (no point hitting
  // the board when nothing's on screen), and snap back with an immediate poll on
  // foreground so the UI is fresh instead of waiting up to a second.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        useStatus.getState().resume()
        useLang.getState().followDevice() // the phone's language may have changed meanwhile
      } else useStatus.getState().suspend()
    })
    return () => sub.remove()
  }, [])

  // `notification` deliberately stays the base theme's red: it colours the
  // Settings update badge, and ember means destructive/error only.
  const navTheme: Theme = {
    ...(mode === 'dark' ? DarkTheme : DefaultTheme),
    colors: {
      ...(mode === 'dark' ? DarkTheme : DefaultTheme).colors,
      primary: colors.primary,
      background: colors.background,
      card: colors.card,
      text: colors.foreground,
      border: colors.border,
    },
  }

  if (!hydrated || !langReady || !fontsLoaded) {
    return <View style={{ flex: 1, backgroundColor: colors.background }} />
  }

  return (
    <SafeAreaProvider>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      {boards.length === 0 ? (
        <Onboarding key={lang} />
      ) : (
        <NavigationContainer
          key={lang}
          ref={navigationRef}
          theme={navTheme}
          initialState={navState.current}
          onStateChange={(s) => (navState.current = s)}
          onReady={() => setNavReady(true)}
        >
          <AppTabs updateCount={updateCount} newPatterns={newPatterns} />
          {/* Unfolded iPhone Duo (and other roomy windows): the table's half, over the tabs' content. */}
          <NowPlayingPane />
          {/* The expanded player sheet, mounted once (the mini player lives in the tabs). */}
          <NowPlayingSheet />
        </NavigationContainer>
      )}
      <Toaster />
      <PreviewGenerator />
      <SandPreviewGenerator />
    </SafeAreaProvider>
  )
}
