import { create } from 'zustand'
import AsyncStorage from '@react-native-async-storage/async-storage'
import type { ClearMode } from '../api/board'
import { patternKey } from './useLibrary'
import type { HubTable } from '../lib/tableSize'

const KEY = 'dw_prefs_v1'

/** The round of the "Get notified about new patterns?" ask. Raise it to ask everyone still
 * without notifications once more, a "Not now" included. Round 1 (1.5.0, 1.5.1) saved `true`. */
export const HUB_ASK_ROUND = 2

export type PauseUnit = 'sec' | 'min' | 'hr'

/** Per-playlist playback options, remembered locally (the firmware only holds a
 * single global set, so we re-apply the right one when each playlist runs). */
export interface PlaylistPref {
  loop: boolean
  shuffle: boolean
  pauseTime: number
  pauseUnit: PauseUnit
  clearMode: ClearMode
}

/** Storage key for a playlist's options ON A GIVEN TABLE — so the same-named
 * playlist can have different shuffle/pause/etc. per table. The `\u001F` unit
 * separator never appears in a base URL or a playlist filename. */
export function playlistPrefKey(base: string, name: string): string {
  return `${base}\u001F${name}`
}


/** One file of a hub pattern: its tagKey and the table size it's for (null = any). */
export interface HubFile {
  key: string
  table: HubTable | null
}
interface Persisted {
  clearMode: ClearMode
  playlistPrefs: Record<string, PlaylistPref>
  favorites: string[]
  favSynced?: Record<string, string[]>
  previewNagDismissedCount?: number
  showPrereleaseFirmware?: boolean
  hubAuto?: boolean
  hubSeen?: string[]
  hubShown?: string[]
  hubTags?: Record<string, string[]>
  hubPreviews?: Record<string, string>
  hubVersions?: Record<string, HubFile[]>
  hubLaunched?: boolean
  createHintSeen?: boolean
  notifyHub?: boolean
  notifyFw?: boolean
  hubNotified?: string[]
  fwNotified?: string
  hubNotifyAsked?: boolean | number
}

interface PrefsStore {
  /** Remembered before-drawing clear for running a pattern (Browse detail sheet). */
  clearMode: ClearMode
  setClearMode: (m: ClearMode) => void
  /** Saved playback preferences, keyed per table + playlist filename
   * (playlistPrefKey). Legacy entries keyed by bare filename (pre per-table)
   * remain as a fallback — see playlistPref. */
  playlistPrefs: Record<string, PlaylistPref>
  setPlaylistPref: (base: string, name: string, pref: PlaylistPref) => void
  /** This table's saved options for a playlist, falling back to the legacy
   * global-by-name pref (pre per-table keying) so nothing is lost on update. */
  playlistPref: (base: string | null, name: string) => PlaylistPref | undefined
  /** Favorited patterns, keyed by patternKey (subfolder kept, e.g.
   * "custom_patterns/x.thr"). Local to this app — a FluidNC table has no
   * backend to hold them — and shared across tables, like previews. */
  favorites: Record<string, true>
  toggleFavorite: (name: string) => void
  /** Per saved-board id: the favorites snapshot last reconciled into that
   * table's Favorites playlist (lib/favoritesPlaylist.ts). The baseline that
   * distinguishes "newly favorited here" from "removed on the table". */
  favSynced: Record<string, string[]>
  setFavSynced: (boardId: string, keys: string[]) => void
  /** How many patterns were missing a thumbnail when the user last dismissed
   * Browse's "sync previews" banner (0 = never dismissed). The banner only comes
   * back if MORE patterns lose their thumbnails — a sync that fills in some but
   * not all of them lowers the count, so the nag stays gone. Global, like the
   * previews themselves. */
  previewNagDismissedCount: number
  dismissPreviewNag: (missing: number) => void
  /** Show -rc/-pre firmware builds in the version picker. Off by default —
   * betas are for testers — but the picker always shows the build that's
   * actually on the table, so a tester on an rc can still see where they are. */
  showPrereleaseFirmware: boolean
  setShowPrereleaseFirmware: (v: boolean) => void
  /** Download new Pattern Hub patterns to this phone on their own
   * (lib/patternHub.ts useHubAutoSync). Off by default: it spends data. */
  hubAuto: boolean
  setHubAuto: (v: boolean) => void
  /** Hub pattern ids the auto-download won't fetch: the whole catalog when it
   * was switched on (it's for patterns added after that), plus each one it has
   * put on the phone. "Seen", not "on the phone", so one deleted from the phone
   * isn't downloaded again. */
  hubSeen: string[]
  setHubSeen: (ids: string[]) => void
  /** Hub pattern ids already announced as new (the Browse tab's red badge and the
   * Pattern Hub segment's dot): the hub tab was opened. Apart from hubSeen, so
   * looking never stops an auto-download. */
  hubShown: string[]
  setHubShown: (ids: string[]) => void
  /** The Pattern Hub's tags, keyed by tagKey (file name, lowercased), saved from
   * each catalog read. App-side only: nothing is written to a table. They apply
   * to the bundled set, hub downloads and the table's copies alike, since all
   * share the hub's file names. */
  hubTags: Record<string, string[]>
  /** The Pattern Hub's preview of each file, keyed by tagKey like hubTags, as a
   * bucket path (`previews/<id>[-<version>].webp`): where its sand previews are
   * (patternHub's sandPreviewUrl). Saved from each catalog read, so the bundled
   * set, hub downloads and the card's copies show the hub's sand previews. */
  hubPreviews: Record<string, string>
  /** Hub patterns made in versions per table size: id → its files (tagKey) and the
   * size each is for, main file first. Browse shows only the one the active table
   * takes (patternHub's forTable rule). Saved from each catalog read, like hubTags. */
  hubVersions: Record<string, HubFile[]>
  /** The last catalog read's `launched` (the website's PATTERN_HUB_PUBLIC). Saved, so
   * Browse keeps its Pattern Hub tab through a launch that can't reach the hub
   * (table-only Wi-Fi), signed in or not. */
  hubLaunched: boolean
  setHubCatalogData: (tags: Record<string, string[]>, previews: Record<string, string>, versions: Record<string, HubFile[]>, launched: boolean) => void
  /** Browse's one-time callout on its "+" (Create from text, once it ships: CREATE_TEXT) was seen: the
   * "+" was tapped or the callout closed. True until prefs load, so it never flashes. */
  createHintSeen: boolean
  markCreateHintSeen: () => void
  /** Notifications (lib/notify.ts, off by default): new Pattern Hub patterns, new firmware. */
  notifyHub: boolean
  notifyFw: boolean
  setNotify: (kind: 'hub' | 'fw', on: boolean) => void
  /** Hub pattern ids already in a notification (or out when it was switched on).
   * Apart from hubShown and hubSeen: a notification neither clears the red mark
   * nor stops an auto-download. */
  hubNotified: string[]
  setHubNotified: (ids: string[]) => void
  /** The firmware release last notified (or out when it was switched on). */
  fwNotified: string | null
  setFwNotified: (version: string) => void
  /** A plan owner was asked this round (HUB_ASK_ROUND) whether to get new-pattern notifications (lib/notify.ts
   * useAskHubNotify). True until prefs load, so it never asks before they have. */
  hubNotifyAsked: boolean
  setHubNotifyAsked: () => void
  hydrate: () => Promise<void>
}

export const usePrefs = create<PrefsStore>((set, get) => {
  let askedRound = 0 // the last round answered, as saved
  const save = () => {
    const { clearMode, playlistPrefs, favorites, favSynced, previewNagDismissedCount, showPrereleaseFirmware, hubAuto, hubSeen, hubShown, hubTags, hubPreviews, hubVersions, hubLaunched, createHintSeen, notifyHub, notifyFw, hubNotified, fwNotified, hubNotifyAsked } = get()
    AsyncStorage.setItem(
      KEY,
      JSON.stringify({
        clearMode,
        playlistPrefs,
        favorites: Object.keys(favorites),
        favSynced,
        previewNagDismissedCount,
        showPrereleaseFirmware,
        hubAuto,
        hubSeen,
        hubShown,
        hubTags,
        hubPreviews,
        hubVersions,
        hubLaunched,
        createHintSeen,
        notifyHub,
        notifyFw,
        hubNotified,
        fwNotified: fwNotified ?? undefined,
        hubNotifyAsked: hubNotifyAsked ? HUB_ASK_ROUND : askedRound,
      } satisfies Persisted),
    ).catch(() => {})
  }
  return {
    clearMode: 'adaptive',
    playlistPrefs: {},
    favorites: {},
    favSynced: {},
    previewNagDismissedCount: 0,
    showPrereleaseFirmware: false,
    hubAuto: false,
    hubSeen: [],
    hubShown: [],
    hubTags: {},
    hubPreviews: {},
    hubVersions: {},
    hubLaunched: false,
    createHintSeen: true,
    notifyHub: false,
    notifyFw: false,
    hubNotified: [],
    fwNotified: null,
    hubNotifyAsked: true,
    setHubNotifyAsked: () => {
      if (get().hubNotifyAsked) return
      set({ hubNotifyAsked: true })
      save()
    },
    setNotify: (kind, on) => {
      set(kind === 'hub' ? { notifyHub: on } : { notifyFw: on })
      save()
    },
    setHubNotified: (hubNotified) => {
      set({ hubNotified })
      save()
    },
    setFwNotified: (fwNotified) => {
      set({ fwNotified })
      save()
    },
    markCreateHintSeen: () => {
      if (get().createHintSeen) return
      set({ createHintSeen: true })
      save()
    },
    setClearMode: (clearMode) => {
      set({ clearMode })
      save()
    },
    setPlaylistPref: (base, name, pref) => {
      set({ playlistPrefs: { ...get().playlistPrefs, [playlistPrefKey(base, name)]: pref } })
      save()
    },
    playlistPref: (base, name) => {
      const prefs = get().playlistPrefs
      // Per-table key first; fall back to the legacy global-by-name entry.
      return (base ? prefs[playlistPrefKey(base, name)] : undefined) ?? prefs[name]
    },
    toggleFavorite: (name) => {
      const key = patternKey(name)
      const favorites = { ...get().favorites }
      if (favorites[key]) delete favorites[key]
      else favorites[key] = true
      set({ favorites })
      save()
    },
    setFavSynced: (boardId, keys) => {
      set({ favSynced: { ...get().favSynced, [boardId]: keys } })
      save()
    },
    dismissPreviewNag: (missing) => {
      set({ previewNagDismissedCount: Math.max(0, missing) })
      save()
    },
    setShowPrereleaseFirmware: (showPrereleaseFirmware) => {
      set({ showPrereleaseFirmware })
      save()
    },
    setHubAuto: (hubAuto) => {
      set({ hubAuto })
      save()
    },
    setHubSeen: (hubSeen) => {
      set({ hubSeen })
      save()
    },
    setHubShown: (hubShown) => {
      set({ hubShown })
      save()
    },
    setHubCatalogData: (hubTags, hubPreviews, hubVersions, hubLaunched) => {
      set({ hubTags, hubPreviews, hubVersions, hubLaunched })
      save()
    },
    hydrate: async () => {
      try {
        const raw = await AsyncStorage.getItem(KEY)
        if (raw) {
          const data: Partial<Persisted> = JSON.parse(raw)
          askedRound = Number(data.hubNotifyAsked ?? 0)
          set({
            clearMode: data.clearMode ?? 'adaptive',
            playlistPrefs: data.playlistPrefs ?? {},
            favorites: Object.fromEntries((data.favorites ?? []).map((k) => [k, true as const])),
            favSynced: data.favSynced ?? {},
            previewNagDismissedCount: data.previewNagDismissedCount ?? 0,
            showPrereleaseFirmware: data.showPrereleaseFirmware ?? false,
            hubAuto: data.hubAuto ?? false,
            hubSeen: data.hubSeen ?? [],
            hubShown: data.hubShown ?? [],
            hubTags: data.hubTags ?? {},
            hubPreviews: data.hubPreviews ?? {},
            hubVersions: data.hubVersions ?? {},
            hubLaunched: data.hubLaunched ?? false,
            createHintSeen: data.createHintSeen ?? false,
            notifyHub: data.notifyHub ?? false,
            notifyFw: data.notifyFw ?? false,
            hubNotified: data.hubNotified ?? [],
            fwNotified: data.fwNotified ?? null,
            hubNotifyAsked: askedRound >= HUB_ASK_ROUND,
          })
        } else set({ createHintSeen: false, hubNotifyAsked: false })
      } catch {
        // keep defaults
      }
    },
  }
})
