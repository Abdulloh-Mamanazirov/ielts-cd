"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import type { SpeedConfig } from "@/lib/typing/engine";
import type { TypingState } from "@/lib/typing/types";

export const VIEWS = ["bosh", "reja", "dars", "mashq", "natija", "hisobot", "qollanma", "tekshir"] as const;
export type View = (typeof VIEWS)[number];

export type SaveStatus = "idle" | "saving" | "saved" | "error";

type Store = {
  S: TypingState;
  /** Applies a change to a copy of the state; the change is then saved to the account. */
  update: (fn: (draft: TypingState) => void) => void;
  /** The teacher unlock, as the server reports it. */
  setUnlock: (unlock: boolean) => void;
  /** A key press against the expected key; folded into the state on the next update. */
  addKey: (key: string, ok: boolean) => void;
  addTime: (ms: number) => void;
  /** Resolves once the server holds everything done so far. */
  flush: () => Promise<boolean>;
  saveStatus: SaveStatus;

  fullName: string;
  isAdmin: boolean;
  view: View;
  go: (view: View) => void;
  /** The lesson day open in "Bugungi dars". */
  cur: number;
  setCur: (day: number) => void;
  /** The day shown on the report card. */
  repDay: number | null;
  setRepDay: (day: number | null) => void;
  speed: SpeedConfig;
  setSpeed: (cfg: SpeedConfig) => void;
};

const Ctx = createContext<Store | null>(null);

export function useTyping(): Store {
  const store = useContext(Ctx);
  if (!store) throw new Error("useTyping outside TypingStore");
  return store;
}

function viewFromHash(isAdmin: boolean): View {
  const h = window.location.hash.replace("#", "") as View;
  if (!VIEWS.includes(h)) return "bosh";
  if (h === "tekshir" && !isAdmin) return "bosh";
  return h;
}

/** Fresh key counts merged into a state's totals. */
function mergeKeys(state: TypingState, pending: Map<string, [number, number]>): TypingState {
  if (!pending.size) return state;
  const keys = { ...state.keys };
  for (const [k, [ok, bad]] of pending) {
    const cur = keys[k] ?? [0, 0];
    keys[k] = [cur[0] + ok, cur[1] + bad];
  }
  return { ...state, keys };
}

export function TypingStore({
  initial,
  initialDay,
  fullName,
  isAdmin,
  children,
}: {
  initial: TypingState;
  initialDay: number;
  fullName: string;
  isAdmin: boolean;
  children: ReactNode;
}) {
  const [S, setS] = useState<TypingState>(initial);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [view, setView] = useState<View>("bosh");
  const [cur, setCur] = useState(initialDay);
  const [repDay, setRepDay] = useState<number | null>(null);
  const [speed, setSpeed] = useState<SpeedConfig>({ dur: 60, set: "common", punct: false, nums: false });

  const pendingKeys = useRef(new Map<string, [number, number]>());
  const latest = useRef(S);
  const inflight = useRef<Promise<boolean> | null>(null);
  const again = useRef(false);
  const mounted = useRef(false);

  // --- saving -----------------------------------------------------------------

  const send = useCallback(async (state: TypingState, keepalive = false): Promise<boolean> => {
    try {
      const response = await fetch("/api/typing/progress", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ state }),
        keepalive,
      });
      return response.ok;
    } catch {
      return false;
    }
  }, []);

  /** Saves the latest state; calls made while a save runs fold into one more. */
  const persist = useCallback((): Promise<boolean> => {
    if (inflight.current) {
      again.current = true;
      return inflight.current;
    }
    const run = async () => {
      let ok = true;
      setSaveStatus("saving");
      do {
        again.current = false;
        ok = await send(latest.current);
      } while (again.current);
      setSaveStatus(ok ? "saved" : "error");
      inflight.current = null;
      return ok;
    };
    inflight.current = run();
    return inflight.current;
  }, [send]);

  // Every change to the state is a change to save — except the first render,
  // which is what the server just sent.
  useEffect(() => {
    latest.current = S;
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    void persist();
  }, [S, persist]);

  // Key counts from an abandoned attempt would otherwise be lost on leaving.
  useEffect(() => {
    const onHide = () => {
      if (!pendingKeys.current.size) return;
      const state = mergeKeys(latest.current, pendingKeys.current);
      const body = JSON.stringify({ state });
      // keepalive requests are capped at 64 KB; a larger state waits for the next save.
      if (body.length < 60_000) void send(state, true);
    };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [send]);

  const update = useCallback((fn: (draft: TypingState) => void) => {
    const pending = new Map(pendingKeys.current);
    pendingKeys.current.clear();
    setS((prev) => {
      const draft = structuredClone(mergeKeys(prev, pending));
      fn(draft);
      return draft;
    });
  }, []);

  const addKey = useCallback((key: string, ok: boolean) => {
    const cur = pendingKeys.current.get(key) ?? [0, 0];
    pendingKeys.current.set(key, ok ? [cur[0] + 1, cur[1]] : [cur[0], cur[1] + 1]);
  }, []);

  const addTime = useCallback(
    (ms: number) =>
      update((d) => {
        d.timeMs += Math.round(ms);
      }),
    [update],
  );

  const setUnlock = useCallback((unlock: boolean) => setS((prev) => ({ ...prev, unlock })), []);

  const flush = useCallback(async () => {
    // Let a just-queued state change reach `latest` before saving.
    await new Promise((resolve) => setTimeout(resolve, 0));
    return persist();
  }, [persist]);

  // --- navigation: the section lives in the URL hash, so Back works --------------

  useEffect(() => {
    const sync = () => {
      setView(viewFromHash(isAdmin));
      window.scrollTo(0, 0);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [isAdmin]);

  const go = useCallback((next: View) => {
    if (window.location.hash === `#${next}`) setView(next);
    else window.location.hash = next;
  }, []);

  const value = useMemo<Store>(
    () => ({
      S,
      update,
      setUnlock,
      addKey,
      addTime,
      flush,
      saveStatus,
      fullName,
      isAdmin,
      view,
      go,
      cur,
      setCur,
      repDay,
      setRepDay,
      speed,
      setSpeed,
    }),
    [S, update, setUnlock, addKey, addTime, flush, saveStatus, fullName, isAdmin, view, go, cur, repDay, speed],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
