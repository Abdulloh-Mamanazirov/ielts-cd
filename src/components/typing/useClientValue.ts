import { useSyncExternalStore } from "react";

const noSubscribe = () => () => {};

/**
 * A value only the browser can know (pointer type, share support), read
 * without a hydration mismatch: the server render uses `serverValue`.
 */
export function useClientValue<T>(read: () => T, serverValue: T): T {
  return useSyncExternalStore(noSubscribe, read, () => serverValue);
}
