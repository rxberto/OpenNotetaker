import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import es from "../../messages/es.json";

type Node = string | Node[] | { [k: string]: Node };
type Tree = { [k: string]: Node };

function leaves(t: Tree, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(t)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") out.set(key, v);
    else {
      const sub: Tree = Array.isArray(v) ? Object.fromEntries(v.entries()) : v;
      for (const [kk, vv] of leaves(sub, key)) out.set(kk, vv);
    }
  }
  return out;
}

/** Top-level ICU argument names: "{count, plural, ...}" → count; "{when}" → when. */
function args(s: string): string[] {
  const names = new Set<string>();
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "{") {
      if (depth === 0) names.add(/^\{\s*([a-zA-Z_][\w]*)/.exec(s.slice(i))?.[1] ?? "");
      depth++;
    } else if (s[i] === "}") depth--;
  }
  names.delete("");
  return [...names].sort();
}

describe("UI messages", () => {
  const e = leaves(es as unknown as Tree);
  const n = leaves(en as unknown as Tree);

  it("English has exactly the same keys as Spanish", () => {
    expect([...n.keys()].sort()).toEqual([...e.keys()].sort());
  });

  it("every translation keeps the same ICU arguments", () => {
    const mismatches = [...e].filter(([k, v]) => args(v).join() !== args(n.get(k) ?? "").join());
    expect(mismatches.map(([k]) => k)).toEqual([]);
  });
});

describe("settings sections", () => {
  it("every settings tab has its label and hint in both languages", async () => {
    const { SETTINGS_TABS } = await import("./settings-tabs");
    for (const lang of [es, en] as unknown as Tree[]) {
      const m = leaves(lang);
      for (const tab of SETTINGS_TABS) {
        expect(m.has(`settings.nav.${tab}`), `settings.nav.${tab}`).toBe(true);
        expect(m.has(`settings.nav.${tab}Hint`), `settings.nav.${tab}Hint`).toBe(true);
      }
    }
  });
});
