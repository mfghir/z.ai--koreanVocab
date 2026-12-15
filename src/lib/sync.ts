"use client";

/**
 * Cross-device sync of all flashcard data (progress, quiz history, custom
 * decks, activity, settings) through one shared Supabase row.
 *
 * Strategy: MERGE, never overwrite.
 * - Every localStorage write schedules a debounced push.
 * - On boot, and whenever the tab becomes visible again, the remote row is
 *   fetched and merged with the local one (per-card newest wins, quizzes and
 *   decks are unioned, activity days take the max), then the merged snapshot
 *   is pushed back so both sides converge.
 * - `updated_at` is sent by the client on every push, because a Postgres
 *   DEFAULT-now() column is NOT refreshed on UPDATE — without this, other
 *   devices would never detect new remote changes.
 */

import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, PROGRESS_TABLE, USER_KEY } from "./supabase";
import type { CardProgress, CustomDeck, QuizRecord, Settings, UserLang } from "./types";

const TOLERANCE_MS = 2000;

const K = {
  progress: "kv:progress:v1",
  quiz: "kv:quiz:v1",
  decks: "kv:decks:v1",
  activity: "kv:activity:v1",
  settings: "kv:settings:v1",
  langs: "kv:langs:v1",
  sync: "kv:sync:v1",
};

/** Timestamp of the last successful push, used to detect remote changes. */
interface SyncMirror {
  pushedAt: string;
}

interface CloudData {
  progress?: Record<string, CardProgress>;
  quiz?: QuizRecord[];
  decks?: CustomDeck[];
  activity?: Record<string, number>;
  settings?: Settings | null;
  langs?: UserLang[];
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
    progress: load<Record<string, CardProgress>>(K.progress, {}),
    quiz: load<QuizRecord[]>(K.quiz, []),
    decks: load<CustomDeck[]>(K.decks, []),
    activity: load<Record<string, number>>(K.activity, {}),
    settings: load<Settings | null>(K.settings, null),
    langs: load<UserLang[]>(K.langs, []),
  };
}

function jsonEq(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/* ---------------- merge helpers (per-field union — nothing is lost) ---------------- */

function mergeProgress(
  a: Record<string, CardProgress>,
  b: Record<string, CardProgress>
): Record<string, CardProgress> {
  const out: Record<string, CardProgress> = { ...a };
  for (const [key, rec] of Object.entries(b)) {
    const cur = out[key];
    if (!cur || rec.t > cur.t) out[key] = rec;
  }
  return out;
}

function mergeQuiz(a: QuizRecord[], b: QuizRecord[]): QuizRecord[] {
  const seen = new Set<string>();
  const out: QuizRecord[] = [];
  for (const r of [...a, ...b]) {
    const id = `${r.ts}|${r.deckName}|${r.score}|${r.total}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(r);
  }
  out.sort((x, y) => y.ts - x.ts);
  return out.slice(0, 100);
}

function mergeDecks(a: CustomDeck[], b: CustomDeck[]): CustomDeck[] {
  const out = [...a];
  for (const d of b) {
    const i = out.findIndex((x) => x.id === d.id);
    if (i < 0) out.push(d);
    else if (d.createdAt > out[i].createdAt) out[i] = d;
  }
  return out;
}

function mergeActivity(
  a: Record<string, number>,
  b: Record<string, number>
): Record<string, number> {
  const out: Record<string, number> = { ...a };
  for (const [day, n] of Object.entries(b)) {
    out[day] = Math.max(out[day] ?? 0, n);
  }
  return out;
}

function mergeLangs(a: UserLang[], b: UserLang[]): UserLang[] {
  const out = [...a];
  for (const l of b) {
    if (!out.some((x) => x.code === l.code)) out.push(l);
  }
  return out;
}

interface MergeResult {
  merged: CloudData;
  localChanged: boolean;
  remoteChanged: boolean;
}

function mergeSnapshots(local: CloudData, remote: CloudData, remoteNewer: boolean): MergeResult {
  const langs = mergeLangs(local.langs ?? [], remote.langs ?? []);
  const merged: CloudData = {
    progress: mergeProgress(local.progress ?? {}, remote.progress ?? {}),
    quiz: mergeQuiz(local.quiz ?? [], remote.quiz ?? []),
    decks: mergeDecks(local.decks ?? [], remote.decks ?? []),
    activity: mergeActivity(local.activity ?? {}, remote.activity ?? {}),
    settings: remoteNewer
      ? remote.settings ?? local.settings ?? null
      : local.settings ?? remote.settings ?? null,
    langs,
  };
  return {
    merged,
    localChanged:
      !jsonEq(merged.progress, local.progress) ||
      !jsonEq(merged.quiz, local.quiz) ||
      !jsonEq(merged.decks, local.decks) ||
      !jsonEq(merged.activity, local.activity) ||
      !jsonEq(merged.settings, local.settings) ||
      !jsonEq(merged.langs, local.langs ?? []),
    remoteChanged:
      !jsonEq(merged.progress, remote.progress) ||
      !jsonEq(merged.quiz, remote.quiz) ||
      !jsonEq(merged.decks, remote.decks) ||
      !jsonEq(merged.activity, remote.activity) ||
      !jsonEq(merged.settings, remote.settings) ||
      !jsonEq(merged.langs, remote.langs ?? []),
  };
}

function writeSnapshot(d: CloudData, mirrorAt: string) {
  if (d.progress) store(K.progress, d.progress);
  if (d.quiz) store(K.quiz, d.quiz);
  if (d.decks) store(K.decks, d.decks);
  if (d.activity) store(K.activity, d.activity);
  if (d.settings != null) store(K.settings, d.settings);
  store(K.langs, d.langs ?? []);
  store(K.sync, { pushedAt: mirrorAt } satisfies SyncMirror);
}

async function pushSnapshot(): Promise<void> {
  // `updated_at` must be sent explicitly: a DEFAULT-now() column is NOT
  // refreshed on UPDATE, and other devices rely on it to detect changes.
  const payload = {
    user_key: USER_KEY,
    updated_at: new Date().toISOString(),
    data: readSnapshot(),
  };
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

/** Merge the remote row into local state (and push back); reload if local changed. */
export async function initCloudSync(): Promise<void> {
  if (booted || typeof window === "undefined") return;
  booted = true;

  const syncOnce = async (): Promise<void> => {
    const remote = await fetchRemote();
    if (!remote || !remote.data) {
      // First ever sync: this device seeds the cloud (harmless if empty).
      await pushSnapshot();
      return;
    }
    const mirror = load<SyncMirror | null>(K.sync, null);
    const remoteNewer =
      !!mirror &&
      new Date(remote.updated_at).getTime() - new Date(mirror.pushedAt).getTime() > TOLERANCE_MS;
    const { merged, localChanged, remoteChanged } = mergeSnapshots(
      readSnapshot(),
      remote.data,
      remoteNewer
    );
    if (localChanged) {
      writeSnapshot(merged, remote.updated_at);
      window.location.reload(); // re-render all views with the merged data
      return;
    }
    if (remoteChanged) {
      await pushSnapshot(); // converge the cloud (also refreshes the mirror)
    }
  };

  try {
    await syncOnce();
  } catch {
    /* offline or table unavailable — localStorage keeps working */
  }

  // Re-check when the tab becomes visible again (phone <-> laptop switching).
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      void syncOnce().catch(() => {});
    }
  });
}
