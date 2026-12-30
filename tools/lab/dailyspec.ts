// The Daily Wye's block-signal board specs, one per weekday (see dailygen.ts).
import { dayOfWeek } from "../../src/core/daily";
import type { Spec, Theme } from "./blockgen";

const r = 0;
const t = 1;
const v = 2;
const one = (c: number) => ({ trains: [c] });
const two = (c: number) => ({ trains: [c, c] });
const goods = (c: number) => ({ trains: [c], goods: true });
const stuck = 99;

// One spec per weekday (0 = Sunday). `model`: Departs the person model must need.
// Answers search up to two signals (the campaign searches three): on these boards the
// fewest on-time signals was never more than two, and it runs several times faster.
export function daySpec(day: number): Spec {
  const themes: Theme[] = ["water", "town", "woods"];
  const theme = themes[day % 3];
  const band = (w: number, h: number, depots: Spec["depots"], more: Partial<Spec> = {}): Spec => ({ family: "band", w, h, theme, gaps: [1, 1], depots, lamps: true, maxSignals: 2, ...more });
  switch (dayOfWeek(day)) {
    case 1:
      return band(7, 7, [two(r), one(t)], { model: 2 });
    case 2:
      return band(8, 7, [two(r), one(t), one(v)], { model: 2 });
    case 3:
      return band(8, 8, [two(r), two(t), one(v)], { gaps: [1, 2], model: 3 });
    case 4:
      return band(8, 8, [two(r), one(t), one(v)], { theme: "hill", tunnel: true, model: 3 });
    case 5:
      return band(8, 7, [goods(r), two(t), one(v)], { theme: theme === "town" ? "woods" : theme, model: stuck });
    case 6:
      return band(8, 8, [{ trains: [r, t] }, two(v)], { theme: theme === "water" ? "woods" : theme, lamps: true, model: stuck });
    default:
      return band(8, 8, [{ trains: [r, t, r] }, one(v)], { theme: theme === "water" ? "woods" : theme, lamps: true, model: stuck });
  }
}

// If a day's spec finds nothing in `tries` seeds, ask a little less of the person model.
export function easier(sp: Spec): Spec {
  return { ...sp, model: sp.model === stuck ? 3 : Math.max(2, (sp.model ?? 3) - 1) };
}

