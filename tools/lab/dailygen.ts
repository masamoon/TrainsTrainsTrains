// Generates block-signal Daily Wye boards, one per day, with the campaign's block-signal
// generator and gates (recipe gate, person model, deadline at best run + 2):
//   tools/campaign/run.sh ../lab/dailygen <first day> <last day> [<workers> <worker>]
// With workers, this process takes every <workers>th day (start one per core).
// Writes tools/lab/out/daily/<day>.json. dailyfreeze.ts packs them into src/core/dailies.ts.
//
// Boards are open ground split by a band (never a corridor), at most 8 wide so they fit a
// phone. The week climbs like Zip: Monday is small and gentle, the weekend is hardest.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { BLOCK_FROM, dayOfWeek } from "../../src/core/daily";
import { Puzzle } from "../../src/core/puzzle";
import { generate } from "./blockgen";
import { daySpec, easier } from "./dailyspec";

// Room to build: at least half as many free squares again as par, so the answer isn't the
// only track that fits.
function roomy(data: Parameters<typeof Puzzle.fromData>[0]): boolean {
  const pz = Puzzle.fromData(data);
  let free = 0;
  for (let y = 0; y < pz.h; y++) for (let x = 0; x < pz.w; x++) if (pz.buildable({ x, y })) free++;
  return free >= 1.5 * (data.par ?? 0);
}

const [from, to, workers = 1, worker = 0] = process.argv.slice(2).map(Number);
if (!from || !to || from < BLOCK_FROM) throw new Error(`usage: dailygen <first day ≥ ${BLOCK_FROM}> <last day>`);
const dir = "tools/lab/out/daily";
if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
const tries = 25;
for (let day = from + worker; day <= to; day += workers) {
  if (existsSync(`${dir}/${day}.json`)) continue;
  const t0 = Date.now();
  let sp = daySpec(day);
  let found = null;
  let relaxed = 0;
  for (let k = 0; !found && k < 200; k++) {
    if (k > 0 && k % tries === 0 && relaxed < 2) {
      sp = easier(sp);
      relaxed++;
    }
    const c = generate(sp, day * 7919 + k * 104729 + 13);
    if ("data" in c && roomy(c.data)) found = { ...c, relaxed };
  }
  if (!found) {
    console.log(`day ${day}: NONE`);
    continue;
  }
  writeFileSync(`${dir}/${day}.json`, JSON.stringify(found));
  console.log(
    `day ${day} (${"SMTWTFS"[dayOfWeek(day)]}): ${((Date.now() - t0) / 1000).toFixed(0)}s deadline ${found.deadline} par ${found.data.par} answers ${found.answers} fewest ${found.fewest} model ${found.model}${relaxed ? ` relaxed ${relaxed}` : ""}`,
  );
}
