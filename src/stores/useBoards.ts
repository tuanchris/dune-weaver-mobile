import { create } from 'zustand'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { normalizeBase, registerKeyLookup } from '../api/board'
import { DEMO_BASE, isDemoBase } from '../api/demoBoard'
import type { HubTable } from '../lib/tableSize'

const KEY = 'dw_boards_v1'

export interface Board {
  id: string
  name: string
  base: string // normalized http://host[:port]
  /** mDNS instance name (= firmware hostname, e.g. "DWG") when added via
   * discovery — identity fallback for firmware that doesn't report a MAC.
   * Also backfilled from /sand_status on newer firmware. */
  hostname?: string
  /** Lowercase STA MAC ("a0:b1:c2:d3:e4:f5") — the table's stable hardware
   * identity (firmware > v0.1.7; from the mDNS TXT record or /sand_status).
   * Preferred over hostname for dedupe and DHCP auto-relocate. */
  mac?: string
  /** $Sand/Password key for a locked table (firmware ≥ v0.1.11) — attached to
   * every request as X-Sand-Key (see registerKeyLookup in board.ts). Stored
   * locally on this phone only. */
  key?: string
  /** A rectangular table's size in mm ([x, y] travel), read off the board
   * (board.travel) and kept so the table draws right before the first read —
   * e.g. when the app opens mid-pattern, when the read is refused. Only
   * rectangular tables have one. */
  travel?: [number, number]
  /** The table's config name (`$/name`, "Dune Weaver Gold ThetaRho"), read off the
   * board: which model a round table is, for its size (lib/tableSize.ts). */
  model?: string
  /** The firmware version the table last reported (status.fw), kept so the
   * background update check (lib/notify.ts) knows which tables are behind. */
  fw?: string
  /** A round table's size set by hand (Settings › Table size), mm; unset = its model's. */
  size?: { diameter: number; ball: number }
  /** Which Pattern Hub versions a table between the hub's sizes (a DW Gold) takes:
   * `table` for every pattern (unset = Mini Pro), `picks` per pattern id (lib/tableSize.ts hubTable). */
  hub?: { table?: HubTable; picks?: Record<string, HubTable> }
  /**
   * The Pattern Hub revision of each hub file this app sent to the table (bare
   * file name → catalog `rev`), so an updated pattern is sent again over the
   * old copy (lib/patternHub.ts). A file sent before revs gets the phone's
   * revision when the phone's copy is updated (the table had what the phone had).
   */
  hubSent?: Record<string, string>
}

interface Persisted {
  boards: Board[]
  activeId: string | null
}

interface BoardsStore {
  boards: Board[]
  activeId: string | null
  hydrated: boolean
  hydrate: () => Promise<void>
  addBoard: (name: string, host: string, hostname?: string, mac?: string) => Board
  /** Add (or re-select) the in-app demo table — no hardware needed. */
  addDemoBoard: () => Board
  removeBoard: (id: string) => void
  renameBoard: (id: string, name: string) => void
  /** Point an existing board at a new address (DHCP gave the table a new IP). */
  updateBase: (id: string, host: string, hostname?: string, mac?: string) => void
  /** Save (or clear, with undefined) a table's $Sand/Password key. */
  setKey: (id: string, key: string | undefined) => void
  /** Backfill identity learned from a live /sand_status poll onto the board
   * with this base — lets manually-added (IP-only) boards gain the stable
   * hardware ID so discovery dedupe and auto-relocate work for them too. */
  noteIdentity: (base: string, mac?: string | null, hostname?: string | null) => void
  /** Remember a rectangular table's size (no-op when unchanged). */
  setTravel: (base: string, travel: [number, number]) => void
  setModel: (base: string, model: string) => void
  setFw: (base: string, fw: string) => void
  /** null = back to the model's size. */
  setSize: (id: string, size: { diameter: number; ball: number } | null) => void
  /** Hub versions: with a pattern id, that pattern's (mix and match); without, every pattern's (drops the per-pattern picks). */
  setHubTable: (id: string, table: HubTable, patternId?: string) => void
  /** Record (or, with null, forget) the hub revision of files on the table at `base`. */
  setHubSent: (base: string, revs: Record<string, string | null>) => void
  setActive: (id: string) => void
  getActive: () => Board | null
  getActiveBase: () => string | null
}

function persist(boards: Board[], activeId: string | null) {
  const data: Persisted = { boards, activeId }
  AsyncStorage.setItem(KEY, JSON.stringify(data)).catch(() => {})
}

function makeId(): string {
  return `b_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
}

export const useBoards = create<BoardsStore>((set, get) => ({
  boards: [],
  activeId: null,
  hydrated: false,

  hydrate: async () => {
    try {
      const raw = await AsyncStorage.getItem(KEY)
      if (raw) {
        const data: Persisted = JSON.parse(raw)
        const boards = data.boards || []
        const activeId = data.activeId && boards.some((b) => b.id === data.activeId) ? data.activeId : boards[0]?.id ?? null
        set({ boards, activeId, hydrated: true })
        return
      }
    } catch {
      // ignore
    }
    set({ hydrated: true })
  },

  addBoard: (name, host, hostname, mac) => {
    const board: Board = { id: makeId(), name: name.trim() || host.trim(), base: normalizeBase(host), hostname, mac: mac?.toLowerCase() }
    const boards = [...get().boards, board]
    const activeId = get().activeId ?? board.id
    set({ boards, activeId })
    persist(boards, activeId)
    return board
  },

  addDemoBoard: () => {
    // Reuse the existing demo board if one's already present; never normalize
    // the sentinel base (normalizeBase would turn it into http://demo://…).
    const existing = get().boards.find((b) => isDemoBase(b.base))
    if (existing) {
      get().setActive(existing.id)
      return existing
    }
    const board: Board = { id: makeId(), name: 'Demo Table', base: DEMO_BASE }
    const boards = [...get().boards, board]
    set({ boards, activeId: board.id })
    persist(boards, board.id)
    return board
  },

  removeBoard: (id) => {
    const boards = get().boards.filter((b) => b.id !== id)
    let activeId = get().activeId
    if (activeId === id) activeId = boards[0]?.id ?? null
    set({ boards, activeId })
    persist(boards, activeId)
  },

  renameBoard: (id, name) => {
    const boards = get().boards.map((b) => (b.id === id ? { ...b, name: name.trim() || b.name } : b))
    set({ boards })
    persist(boards, get().activeId)
  },

  updateBase: (id, host, hostname, mac) => {
    const boards = get().boards.map((b) =>
      b.id === id ? { ...b, base: normalizeBase(host), hostname: hostname ?? b.hostname, mac: mac?.toLowerCase() ?? b.mac } : b
    )
    set({ boards })
    persist(boards, get().activeId)
  },

  setKey: (id, key) => {
    const boards = get().boards.map((b) => (b.id === id ? { ...b, key: key || undefined } : b))
    set({ boards })
    persist(boards, get().activeId)
  },

  noteIdentity: (base, mac, hostname) => {
    const m = mac?.toLowerCase()
    const boards = get().boards.map((b) => {
      if (b.base !== base) return b
      if ((!m || b.mac === m) && (!hostname || b.hostname === hostname)) return b
      return { ...b, mac: m ?? b.mac, hostname: hostname ?? b.hostname }
    })
    if (boards.some((b, i) => b !== get().boards[i])) {
      set({ boards })
      persist(boards, get().activeId)
    }
  },

  setModel: (base, model) => {
    const boards = get().boards.map((b) => (b.base === base && b.model !== model ? { ...b, model } : b))
    if (boards.some((b, i) => b !== get().boards[i])) {
      set({ boards })
      persist(boards, get().activeId)
    }
  },

  setFw: (base, fw) => {
    const boards = get().boards.map((b) => (b.base === base && b.fw !== fw ? { ...b, fw } : b))
    if (boards.some((b, i) => b !== get().boards[i])) {
      set({ boards })
      persist(boards, get().activeId)
    }
  },

  setSize: (id, size) => {
    const boards = get().boards.map((b) => {
      if (b.id !== id) return b
      if (!size) {
        if (!b.size) return b
        const { size: _drop, ...rest } = b
        return rest
      }
      return b.size?.diameter === size.diameter && b.size?.ball === size.ball ? b : { ...b, size }
    })
    if (boards.some((b, i) => b !== get().boards[i])) {
      set({ boards })
      persist(boards, get().activeId)
    }
  },

  setHubTable: (id, table, patternId) => {
    const boards = get().boards.map((b) =>
      b.id !== id ? b
      : patternId ? { ...b, hub: { ...b.hub, picks: { ...b.hub?.picks, [patternId]: table } } }
      : { ...b, hub: { table } },
    )
    set({ boards })
    persist(boards, get().activeId)
  },

  setTravel: (base, travel) => {
    const boards = get().boards.map((b) =>
      b.base === base && (b.travel?.[0] !== travel[0] || b.travel?.[1] !== travel[1]) ? { ...b, travel } : b,
    )
    if (boards.some((b, i) => b !== get().boards[i])) {
      set({ boards })
      persist(boards, get().activeId)
    }
  },

  setHubSent: (base, revs) => {
    const boards = get().boards.map((b) => {
      if (b.base !== base) return b
      const sent = { ...b.hubSent }
      for (const [name, rev] of Object.entries(revs)) {
        if (rev) sent[name] = rev
        else delete sent[name]
      }
      return { ...b, hubSent: sent }
    })
    set({ boards })
    persist(boards, get().activeId)
  },

  setActive: (id) => {
    set({ activeId: id })
    persist(get().boards, id)
  },

  getActive: () => {
    const { boards, activeId } = get()
    return boards.find((b) => b.id === activeId) ?? null
  },

  getActiveBase: () => get().getActive()?.base ?? null,
}))

// Give the HTTP client access to saved keys without a store↔client import
// cycle (this module already imports normalizeBase from board.ts).
registerKeyLookup((base) => useBoards.getState().boards.find((b) => b.base === base)?.key)
