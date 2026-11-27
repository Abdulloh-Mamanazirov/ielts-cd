import { z } from "zod";

import { HIST_LIMIT, TOTAL_DAYS } from "./engine";

/**
 * What a client may store as its Typing Pro state. Loose about values, strict
 * about size and shape: it is the student's own record, but it must not grow
 * without bound or carry anything that breaks the page when read back.
 */
// Large enough for epoch milliseconds (~1.8e12), small enough to refuse nonsense.
const num = z.number().finite().min(0).max(1e14);

const dayStatSchema = z.object({
  reps: num,
  done: z.boolean(),
  doneAt: num.optional(),
  best: num,
  accSum: num,
  n: num,
  ms: num,
  words: num,
  rate: num.optional(),
  wms: num.optional(),
});

const histSchema = z.object({
  d: num,
  m: z.string().max(200),
  w: num,
  a: num,
  ms: num,
  day: z.number().int().min(0).max(TOTAL_DAYS - 1).nullable(),
  k: z.enum(["type", "lesson", "free", "write"]),
});

export const typingStateSchema = z.object({
  days: z
    .record(z.string().regex(/^\d{1,2}$/), dayStatSchema)
    .refine((d) => Object.keys(d).every((k) => Number(k) < TOTAL_DAYS), "unknown day"),
  hist: z.array(histSchema).max(HIST_LIMIT),
  keys: z
    .record(z.string().min(1).max(12), z.tuple([num, num]))
    .refine((k) => Object.keys(k).length <= 120, "too many keys"),
  unlock: z.boolean(),
  timeMs: num,
});
