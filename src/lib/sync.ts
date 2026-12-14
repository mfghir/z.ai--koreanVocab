"use client";

/**
 * Cross-device sync of all flashcard data (progress, quiz history, custom
 * decks, activity, settings) through one shared Supabase row.
 *
 * Strategy: last write wins.
 * - Every localStorage write schedules a debounced push (see scheduleCloudPush).
 * - On boot, and whenever the tab becomes visible again, the remote row is
 *   fetched and adopted if it is newer than this device's last push.
 * - If the cloud is empty, the current device seeds it with its local data.
 * - Devices whose local data predates cloud sync (no sync mirror) seed the
 *   cloud too, so nothing is ever overwritten by an empty remote row.
 */

import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, PROGRESS_TABLE, USER_KEY } from "./supabase";

const TOLERANCE_MS = 2000;

const K = {
  progress: "kv:progress:v1",
  quiz: "kv:quiz:v1",
  decks: "kv:decks:v1",
  activity: "kv:activity:v1",
  settings: "kv:settings:v1",
  sync: "kv:sync:v1",
};

/** Timestamp of the last successful push, used to detect remote changes. */
interface SyncMirror {
  pushedAt: string;
}

interface CloudData {
  progress?: unknown;
  quiz?: unknown;
  decks?: unknown;
  activity?: unknown;
  settings?: unknown;
}

interface CloudRow {
  user_key: string;
  data: CloudData | null;
  updated_at: string;
}

/* Low-level localStorage helpers — duplicated from storage.ts on purpose to
   keep the dependency one-way (storage.ts -> sync.ts) and avoid a cycle. */

function load<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function store(key: string, value: unknown) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* quota exceeded — ignore */
  }
}

/* ---------------- Supabase REST (plain fetch, no dependency) ---------------- */

function apiHeaders(): Record<string, string> {
  return {
    apikey: SUPABASE_PUBLISHABLE_KEY,
    Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
    "Content-Type": "application/json",
  };
}

async function fetchRemote(): Promise<CloudRow | null> {
  const url = `${SUPABASE_URL}/rest/v1/${PROGRESS_TABLE}?user_key=eq.${USER_KEY}&select=user_key,data,updated_at&limit=1`;
  const res = await fetch(url, { headers: apiHeaders(), cache: "no-store" });
  if (!res.ok) throw new Error(`sync pull failed: ${res.status}`);
  const rows = (await res.json()) as CloudRow[];
  return rows.length > 0 ? rows[0] : null;
}

function readSnapshot(): CloudData {
  return {
    progress: load<unknown>(K.progress, {}),
    quiz: load<unknown>(K.quiz, []),
    decks: load<unknown>(K.decks, []),
    activity: load<unknown>(K.activity, {}),
    settings: load<unknown>(K.settings, null),
  };
}

function isEmptySnapshot(d: CloudData): boolean {
  const p = d.progress as Record<string, unknown> | null | undefined;
  const q = d.quiz as unknown[] | null | undefined;
  const decks = d.decks as unknown[] | null | undefined;
  const a = d.activity as Record<string, unknown> | null | undefined;
  const emptyP = !p || Object.keys(p).length === 0;
  const emptyQ = !q || q.length === 0;
  const emptyD = !decks || decks.length === 0;
  const emptyA = !a || Object.keys(a).length === 0;
  return emptyP && emptyQ && emptyD && emptyA;
}

function adoptSnapshot(d: CloudData, updatedAt: string) {
  if (d.progress != null) store(K.progress, d.progress);
  if (d.quiz != null) store(K.quiz, d.quiz);
  if (d.decks != null) store(K.decks, d.decks);
  if (d.activity != null) store(K.activity, d.activity);
  if (d.settings != null) store(K.settings, d.settings);
  store(K.sync, { pushedAt: updatedAt } satisfies SyncMirror);
}

async function pushSnapshot(): Promise<void> {
  const payload = { user_key: USER_KEY, data: readSnapshot() };
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${PROGRESS_TABLE}`, {
    method: "POST",
    headers: { ...apiHeaders(), Prefer: "resolution=merge-duplicates,return=representation" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`sync push failed: ${res.status}`);
  const rows = (await res.json()) as CloudRow[];
  const at = rows?.[0]?.updated_at;
  if (at) store(K.sync, { pushedAt: at } satisfies SyncMirror);
}

/* ---------------- scheduling ---------------- */

let pushTimer: ReturnType<typeof setTimeout> | null = null;

/** Debounced push — called after every localStorage write. */
export function scheduleCloudPush(delayMs = 1500) {
  if (typeof window === "undefined") return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    pushTimer = null;
    void pushSnapshot().catch(() => {
      /* offline — local data is still safe, retried on the next change */
    });
  }, delayMs);
}

let booted = false;

/** Pull remote state, adopt it if newer; otherwise seed the cloud from local. */
export async function initCloudSync(): Promise<void> {
  if (booted || typeof window === "undefined") return;
  booted = true;

  const refreshIfRemoteNewer = async () => {
    const remote = await fetchRemote();
    if (!remote?.data) return;
    const mirror = load<SyncMirror | null>(K.sync, null);
    if (mirror && new Date(remote.updated_at).getTime() - new Date(mirror.pushedAt).getTime() <= TOLERANCE_MS) {
      return;
    }
    adoptSnapshot(remote.data, remote.updated_at);
    window.location.reload();
  };

  try {
    const remote = await fetchRemote();
    if (!remote || !remote.data) {
      // First ever sync: this device seeds the cloud (harmless if empty).
      await pushSnapshot();
    } else if (isEmptySnapshot(readSnapshot())) {
      // Fresh device (or just after a reset): take everything from the cloud.
      adoptSnapshot(remote.data, remote.updated_at);
      window.location.reload();
    } else {
      const mirror = load<SyncMirror | null>(K.sync, null);
      if (!mirror) {
        // Local data predates cloud sync → local wins, seed the cloud.
        await pushSnapshot();
      } else {
        await refreshIfRemoteNewer();
      }
    }
  } catch {
    /* offline or table unavailable — localStorage keeps working */
  }

  // Re-check when the tab becomes visible again (phone <-> laptop switching).
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      void refreshIfRemoteNewer().catch(() => {});
    }
  });
}
