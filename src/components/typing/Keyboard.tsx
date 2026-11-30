import type { CSSProperties } from "react";

import type { TypingState } from "@/lib/typing/types";

/** [id, label, width class] per key, in rows. */
const ROWS: Array<Array<[string, string?, string?]>> = [
  [["`"], ["1"], ["2"], ["3"], ["4"], ["5"], ["6"], ["7"], ["8"], ["9"], ["0"], ["-"], ["="], ["Backspace", "⌫", "w2"]],
  [["Tab", "tab", "w15"], ["q"], ["w"], ["e"], ["r"], ["t"], ["y"], ["u"], ["i"], ["o"], ["p"], ["["], ["]"], ["\\", "\\", "w15"]],
  [["Caps", "caps", "w175"], ["a"], ["s"], ["d"], ["f"], ["g"], ["h"], ["j"], ["k"], ["l"], [";"], ["'"], ["Enter", "enter", "w2"]],
  [["ShiftL", "shift", "w225"], ["z"], ["x"], ["c"], ["v"], ["b"], ["n"], ["m"], [","], ["."], ["/"], ["ShiftR", "shift", "w225"]],
  [[" ", "space", "sp"]],
];

/** Key to finger: 0-3 left little..index, 4-7 right index..little, 8 thumb. */
const FING: Record<string, number> = {
  "`": 0, "1": 0, q: 0, a: 0, z: 0, Tab: 0, Caps: 0, ShiftL: 0,
  "2": 1, w: 1, s: 1, x: 1,
  "3": 2, e: 2, d: 2, c: 2,
  "4": 3, r: 3, f: 3, v: 3, "5": 3, t: 3, g: 3, b: 3,
  "6": 4, y: 4, h: 4, n: 4, "7": 4, u: 4, j: 4, m: 4,
  "8": 5, i: 5, k: 5, ",": 5,
  "9": 6, o: 6, l: 6, ".": 6,
  "0": 7, p: 7, ";": 7, "/": 7, "-": 7, "[": 7, "'": 7, "=": 7, "]": 7, "\\": 7, Enter: 7, ShiftR: 7, Backspace: 7,
  " ": 8,
};
const FCOL = ["#d6457e", "#8b5cf6", "#2f6fe4", "#119e72", "#119e72", "#2f6fe4", "#8b5cf6", "#d6457e", "#c98a0a"];
const FLEG: Array<[string, string]> = [
  ["#d6457e", "little finger"],
  ["#8b5cf6", "ring finger"],
  ["#2f6fe4", "middle finger"],
  ["#119e72", "index finger"],
  ["#c98a0a", "thumb"],
];

const FNAME = ["little", "ring", "middle", "index", "index", "middle", "ring", "little", "thumb"];

/** The finger for a key, in words and in its colour on the keyboard. */
export function fingerOf(key: string): { name: string; color: string } {
  const f = FING[key] ?? FING[key.toLowerCase()];
  if (f === undefined) return { name: "", color: "#999" };
  if (f === 8) return { name: "thumb", color: FCOL[8] };
  return { name: `${f < 4 ? "left" : "right"} ${FNAME[f]} finger`, color: FCOL[f] };
}

/** Shifted character to the key it is on. */
export const SHIFTMAP: Record<string, string> = {
  "!": "1", "@": "2", "#": "3", $: "4", "%": "5", "^": "6", "&": "7", "*": "8", "(": "9", ")": "0",
  _: "-", "+": "=", "{": "[", "}": "]", "|": "\\", ":": ";", '"': "'", "<": ",", ">": ".", "?": "/", "~": "`",
};
/** Keys typed by the left hand: their capitals take the right Shift. */
const LEFT = "`12345qwertasdfgzxcvb";

export type KeyboardDim = { letters: string; shift: boolean; punct: boolean };

/** The keys to light for the next character: its key and, if shifted, the opposite Shift. */
function nextKeys(ch: string | null | undefined): Set<string> {
  const out = new Set<string>();
  if (ch === undefined || ch === null) return out;
  let base = ch;
  let shift = false;
  if (SHIFTMAP[ch]) {
    base = SHIFTMAP[ch];
    shift = true;
  } else if (/[A-Z]/.test(ch)) {
    base = ch.toLowerCase();
    shift = true;
  }
  out.add(base);
  if (shift) out.add(LEFT.includes(base) ? "ShiftR" : "ShiftL");
  return out;
}

export function Keyboard({
  next,
  dim,
  heat,
  small,
}: {
  next?: string | null;
  dim?: KeyboardDim | null;
  /** Colour keys by error rate instead of finger. */
  heat?: TypingState["keys"];
  small?: boolean;
}) {
  const lit = nextKeys(next);

  return (
    <div className={`dnt-kb${small ? " dnt-kb-sm" : ""}`} aria-hidden>
      {ROWS.map((row, r) => (
        <div key={r} className="dnt-kr">
          {row.map(([id, label, width]) => {
            const classes = ["dnt-key"];
            if (width) classes.push(width);
            if (id === "f" || id === "j") classes.push("bump");
            let title: string | undefined;

            if (heat) {
              const v = heat[id];
              if (v && v[0] + v[1] >= 15) {
                const rate = v[1] / (v[0] + v[1]);
                classes.push("heat", rate < 0.03 ? "h0" : rate < 0.08 ? "h1" : "h2");
                title = `${id.toUpperCase()}: ${Math.round(rate * 100)}% mistakes`;
              }
            }
            if (dim) {
              const on =
                dim.letters.includes(id) ||
                id === " " ||
                id === "Backspace" ||
                (dim.shift && (id === "ShiftL" || id === "ShiftR")) ||
                (dim.punct && (id === "," || id === "." || id === "/"));
              if (!on) classes.push("dim");
            }
            if (lit.has(id)) classes.push("next");

            const finger = FING[id];
            const style = { "--f": finger === undefined ? "#999" : FCOL[finger] } as CSSProperties;

            return (
              <div key={id} className={classes.join(" ")} style={style} title={title}>
                {label ?? id.toUpperCase()}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

export function FingerLegend() {
  return (
    <div className="dnt-legend">
      {FLEG.map(([color, name]) => (
        <span key={name}>
          <i style={{ background: color }} />
          {name}
        </span>
      ))}
    </div>
  );
}
