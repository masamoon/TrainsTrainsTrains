import { describe, expect, it } from "vitest";
import { BLOCK_FROM, FLOOR_FROM, dateLabel, dayOfWeek, generate, meetsFloor, today } from "../src/core/daily";
import { DAILIES } from "../src/core/dailies";
import { Layout } from "../src/core/layout";
import { LAB } from "../src/core/lab";
import { FREE_STOPS, LEVELS, loadLevel } from "../src/core/levels";
import { E, type LevelData, N, Puzzle, S, W, cell, ckey, dirBetween, edgeCells, edgeKey } from "../src/core/puzzle";
import { Save, shareText } from "../src/core/save";
import { blocks, run } from "../src/core/sim";

function puzzle(rows: string[], depots: LevelData["depots"], stations: LevelData["stations"], extra: Partial<LevelData> = {}): Puzzle {
  return Puzzle.fromData({ rows, depots, stations, par: 1, ...extra });
}

function draw(pz: Puzzle, lay: Layout, cells: [number, number][]): void {
  for (let i = 0; i < cells.length - 1; i++) {
    lay.connect(pz, cell(...cells[i]), cell(...cells[i + 1]));
  }
}

// Draws one stroke the way a drag does, then faces the switches it made.
function stroke(pz: Puzzle, lay: Layout, cells: [number, number][]): void {
  const path = cells.map(([x, y]) => cell(x, y));
  const laid = new Set<string>();
  for (let i = 0; i < path.length - 1; i++) {
    if (lay.connect(pz, path[i], path[i + 1])) laid.add(edgeKey(path[i], dirBetween(path[i], path[i + 1]) as 0));
  }
  lay.faceStroke(pz, path, laid);
}

describe("stroke facing", () => {
  const open = () => puzzle([".......", ".......", "......."], [], []);

  it("keeps the odd side out when a branch just touches a line", () => {
    const pz = open();
    const lay = new Layout();
    stroke(pz, lay, [[0, 1], [1, 1], [2, 1], [3, 1], [4, 1]]);
    stroke(pz, lay, [[2, 0], [2, 1]]);
    expect(lay.stemAt(pz, cell(2, 1))).toBe(N);
  });

  it("merges a branch onto the line in the direction it was drawn", () => {
    const pz = open();
    const lay = new Layout();
    stroke(pz, lay, [[0, 1], [1, 1], [2, 1], [3, 1], [4, 1]]);
    // Heading east along the top row, then down onto the line: it should merge eastbound.
    stroke(pz, lay, [[0, 0], [1, 0], [2, 0], [2, 1]]);
    expect(lay.stemAt(pz, cell(2, 1))).toBe(E);
    // Its lever starts on the old line, so trains already running it are not diverted.
    expect(lay.leverBranch(pz, cell(2, 1))).toBe(W);
  });

  it("uses the stroke's last turn even a few squares back", () => {
    const pz = puzzle([".......", ".......", ".......", "......."], [], []);
    const lay = new Layout();
    stroke(pz, lay, [[0, 3], [1, 3], [2, 3], [3, 3], [4, 3], [5, 3], [6, 3]]);
    stroke(pz, lay, [[5, 0], [4, 0], [3, 0], [3, 1], [3, 2], [3, 3]]);
    expect(lay.stemAt(pz, cell(3, 3))).toBe(W);
  });

  it("faces a switch by the line the stroke follows through it", () => {
    const pz = open();
    const lay = new Layout();
    stroke(pz, lay, [[0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1], [6, 1]]);
    // Running west along the line, then peeling off up at (2,1).
    stroke(pz, lay, [[3, 1], [2, 1], [2, 0]]);
    expect(lay.stemAt(pz, cell(2, 1))).toBe(E);
    // Coming down onto the line and carrying on west.
    stroke(pz, lay, [[5, 0], [5, 1], [4, 1]]);
    expect(lay.stemAt(pz, cell(5, 1))).toBe(W);
  });

  it("keeps a chosen facing through save and undo", () => {
    const pz = open();
    const lay = new Layout();
    stroke(pz, lay, [[0, 1], [1, 1], [2, 1], [3, 1], [4, 1]]);
    stroke(pz, lay, [[0, 0], [1, 0], [2, 0], [2, 1]]);
    const copy = Layout.fromData(JSON.parse(JSON.stringify(lay.toData())));
    expect(copy.stemAt(pz, cell(2, 1))).toBe(E);
    copy.clearCell(pz, cell(2, 0));
    expect(copy.stems.size).toBe(0);
  });
});

describe("rules", () => {
  it("delivers a train along a straight line and counts pieces", () => {
    const pz = puzzle(["....."], [{ at: [0, 0], dir: "E", trains: [0] }], [{ at: [4, 0], dir: "W", color: 0 }]);
    const lay = new Layout();
    draw(pz, lay, [[1, 0], [2, 0], [3, 0]]);
    expect(lay.trackCount(pz)).toBe(3);
    expect(run(pz, lay).success).toBe(true);
  });

  it("derails at a gap", () => {
    const pz = puzzle(["....."], [{ at: [0, 0], dir: "E", trains: [0] }], [{ at: [4, 0], dir: "W", color: 0 }]);
    const lay = new Layout();
    draw(pz, lay, [[1, 0], [2, 0]]);
    const res = run(pz, lay);
    expect(res.success).toBe(false);
    expect(res.outcomes[0].result).toBe("crashed");
  });

  it("flags a wrong platform", () => {
    const pz = puzzle(["....."], [{ at: [0, 0], dir: "E", trains: [1] }], [{ at: [4, 0], dir: "W", color: 0 }]);
    const lay = new Layout();
    draw(pz, lay, [[1, 0], [2, 0], [3, 0]]);
    expect(run(pz, lay).outcomes[0].result).toBe("wrong");
  });

  it("crashes head-on trains", () => {
    const pz = puzzle(
      [".....", "....."],
      [
        { at: [0, 0], dir: "E", trains: [0] },
        { at: [4, 0], dir: "W", trains: [1] },
      ],
      [
        { at: [0, 1], dir: "E", color: 1 },
        { at: [4, 1], dir: "W", color: 0 },
      ],
    );
    const lay = new Layout();
    draw(pz, lay, [[1, 0], [2, 0], [3, 0]]);
    expect(run(pz, lay).success).toBe(false);
  });

  it("uses the odd side out as a switch stem and sorts by colour lamp", () => {
    const pz = puzzle(
      [".....", ".....", "....."],
      [{ at: [0, 1], dir: "E", trains: [0, 1], every: 3 }],
      [
        { at: [4, 0], dir: "W", color: 0 },
        { at: [4, 2], dir: "W", color: 1 },
      ],
    );
    const lay = new Layout();
    draw(pz, lay, [[1, 1], [2, 1], [3, 1], [3, 0]]);
    draw(pz, lay, [[3, 1], [3, 2]]);
    expect(Layout.switchStem(lay.dirsAt(pz, cell(3, 1)))).toBe(W);
    lay.levers.set("3,1", 0);
    expect(run(pz, lay).success).toBe(false);
    lay.lamps.set("3,1", 0);
    expect(run(pz, lay).success).toBe(true);
  });

  it("ends a loop early instead of running forever", () => {
    const pz = puzzle(["....", "....", "...."], [{ at: [0, 0], dir: "E", trains: [0] }], [{ at: [3, 2], dir: "N", color: 0 }]);
    const lay = new Layout();
    draw(pz, lay, [[1, 0], [2, 0], [2, 1], [1, 1], [1, 0]]);
    const res = run(pz, lay);
    expect(res.success).toBe(false);
    expect(res.beats).toBeLessThan(30);
  });

  it("queues a train behind one held at a stop signal", () => {
    const pz = puzzle(["......"], [{ at: [0, 0], dir: "E", trains: [0, 0], every: 1 }], [{ at: [5, 0], dir: "W", color: 0 }]);
    const lay = new Layout();
    draw(pz, lay, [[1, 0], [2, 0], [3, 0], [4, 0]]);
    lay.stops.add("3,0");
    expect(run(pz, lay).success).toBe(true);
    const copy = Layout.fromData(JSON.parse(JSON.stringify(lay.toData())));
    expect(copy.edges.size).toBe(lay.edges.size);
    expect(copy.stops.size).toBe(1);
  });
});

describe("tunnels, existing track and goods trains", () => {
  // A ridge of hills with a tunnel through the middle row.
  const ridge = (depots: LevelData["depots"]) =>
    puzzle([".......", "..^^^..", "......."], depots, [{ at: [6, 1], dir: "W", color: 0 }], { tunnels: [[[2, 1], [4, 1]]] });

  it("runs trains straight through a tunnel", () => {
    const pz = ridge([{ at: [0, 1], dir: "E", trains: [0, 0] }]);
    // Depot and platform sit right outside the mouths, so no track is needed.
    const res = run(pz, new Layout());
    expect(res.success).toBe(true);
    expect(res.frames.some((f) => f.some((t) => pz.inTunnel(t.pos)))).toBe(true);
  });

  it("won't take track on tunnel cells and crashes trains meeting inside", () => {
    const pz = ridge([
      { at: [0, 1], dir: "E", trains: [0] },
      { at: [5, 0], dir: "S", trains: [1] },
    ]);
    const lay = new Layout();
    expect(lay.connect(pz, cell(2, 1), cell(2, 0))).toBe(false);
    // The teal train comes down beside the east mouth and is switched west into the tunnel.
    lay.levers.set("5,1", W);
    const res = run(pz, lay);
    const crash = res.events.find((e) => e.kind === "crash");
    expect(crash && pz.inTunnel(crash.pos)).toBe(true);
  });

  it("rejects a tunnel that isn't under blocked ground", () => {
    expect(() => puzzle(["....."], [], [], { tunnels: [[[1, 0], [3, 0]]] })).toThrow();
  });

  it("moves goods trains every other beat", () => {
    const line = (goods: boolean) => puzzle(["......"], [{ at: [0, 0], dir: "E", trains: [0], goods }], [{ at: [5, 0], dir: "W", color: 0 }]);
    const fast = line(false);
    const slow = line(true);
    const lay = new Layout();
    draw(fast, lay, [[1, 0], [2, 0], [3, 0], [4, 0]]);
    expect(run(fast, lay).beats).toBe(5);
    const res = run(slow, lay);
    expect(res.success).toBe(true);
    expect(res.beats).toBe(9);
  });

  it("builds onto existing track without counting or erasing it", () => {
    const pz = puzzle(
      [".....", "....."],
      [{ at: [0, 0], dir: "E", trains: [0] }],
      [{ at: [4, 1], dir: "W", color: 0 }],
      { fixed: [[[0, 0], [1, 0], [2, 0]]] },
    );
    const lay = new Layout();
    draw(pz, lay, [[2, 0], [3, 0], [3, 1]]);
    expect(lay.trackCount(pz)).toBe(3); // (2,0) gained a piece; (1,0) is untouched
    expect(lay.clearCell(pz, cell(1, 0))).toBe(false);
    expect(lay.dirsAt(pz, cell(1, 0)).length).toBe(2);
    expect(run(pz, lay).success).toBe(true);
  });
});

describe("timed platforms", () => {
  const line = (opens: number) => puzzle(["......"], [{ at: [0, 0], dir: "E", trains: [0] }], [{ at: [5, 0], dir: "W", color: 0, opens }], { allowStop: true });

  it("turns away a train that arrives before the platform opens", () => {
    const pz = line(7);
    const lay = new Layout();
    draw(pz, lay, [[1, 0], [2, 0], [3, 0], [4, 0]]);
    const res = run(pz, lay);
    expect(res.outcomes[0].result).toBe("wrong");
    expect(res.events[0].kind).toBe("early");
    lay.stops.add("2,0");
    expect(run(pz, lay).success).toBe(true);
  });

  it("accepts a train arriving on the opening beat", () => {
    const pz = line(5);
    const lay = new Layout();
    draw(pz, lay, [[1, 0], [2, 0], [3, 0], [4, 0]]);
    expect(run(pz, lay).success).toBe(true);
  });
});

describe("campaign", () => {
  it("uses block signals everywhere and has no timed platforms", () => {
    for (const lv of LEVELS) {
      expect(lv.signals, lv.id).toBe("block");
      expect(lv.stations.some((st) => st.opens), lv.id).toBe(false);
    }
  });

  LEVELS.forEach((data, i) => {
    it(`${data.id} ${data.name}: reference solution solves for three stars`, () => {
      const pz = loadLevel(i);
      const lay = pz.solutionLayout();
      // Every piece of the reference solution is one a player could draw.
      for (const key of lay.edges) for (const c of edgeCells(key)) expect(pz.buildable(c), `${data.id} ${key}`).toBe(true);
      const res = run(pz, lay);
      expect(res.outcomes).toEqual(res.outcomes.map((o) => ({ ...o, result: "arrived" })));
      expect(pz.starsFor(lay.trackCount(pz))).toBe(3);
      if (pz.solution.stops.length || pz.solution.lamps.length) {
        const bare = lay.clone();
        bare.stops.clear();
        bare.lamps.clear();
        expect(run(pz, bare).success).toBe(false);
      }
    });
  });
});

describe("lab prototypes", () => {
  LAB.forEach((data) => {
    it(`${data.id} ${data.name}: reference solution solves for three stars`, () => {
      const pz = Puzzle.fromData(data);
      const lay = pz.solutionLayout();
      for (const key of lay.edges) for (const c of edgeCells(key)) expect(pz.buildable(c), `${data.id} ${key}`).toBe(true);
      expect(run(pz, lay).success).toBe(true);
      expect(pz.starsFor(lay.trackCount(pz))).toBe(3);
      const bare = lay.clone();
      bare.stops.clear();
      expect(run(pz, bare).success).toBe(false);
    });
  });

  it("builds the passing loop of Waiting Room by drawing it", () => {
    const pz = Puzzle.fromData(LAB[0]);
    const lay = new Layout();
    stroke(pz, lay, [[1, 1], [1, 2], [2, 2], [3, 2], [4, 2], [5, 2], [6, 2], [7, 2], [7, 1]]);
    stroke(pz, lay, [[1, 2], [1, 3]]);
    stroke(pz, lay, [[7, 2], [7, 3]]);
    stroke(pz, lay, [[3, 2], [3, 1], [4, 1], [5, 1], [5, 2]]);
    lay.levers.set("3,2", N);
    lay.levers.set("5,2", W);
    lay.levers.set("1,2", 2);
    lay.levers.set("7,2", N);
    lay.stops.add("3,1");
    lay.stops.add("4,1");
    expect(run(pz, lay).success).toBe(true);
  });
});

describe("block signals (lab)", () => {
  const section = LAB.find((l) => l.id === "lab-5")!;

  it("holds a train until the block ahead is empty", () => {
    const pz = Puzzle.fromData({ ...section, deadline: undefined });
    const lay = pz.solutionLayout();
    lay.stops.clear();
    expect(run(pz, lay).success).toBe(false);
    // One signal where the teal line joins: teal waits until the whole line is clear.
    lay.stops.add("7,3");
    expect(run(pz, lay).success).toBe(true);
  });

  it("splits the track into blocks at signals", () => {
    const pz = Puzzle.fromData(section);
    const lay = pz.solutionLayout();
    const list = blocks(pz, lay).map((b) => [...b].sort());
    // West of the signals and east of them. A one-way signal's square joins the block
    // behind it, so a train waiting there still occupies that block.
    expect(list.length).toBe(2);
    const west = list.find((b) => b.includes("3,2"))!;
    expect(west).toContain("5,1");
    expect(west).toContain("4,2");
    lay.stops.clear();
    expect(blocks(pz, lay).length).toBe(1);
  });

  it("holds only trains heading the way a one-way signal faces", () => {
    const pz = Puzzle.fromData(section);
    const lay = pz.solutionLayout();
    expect(lay.facing.get("5,1")).toBe(S);
    expect(lay.facing.get("4,2")).toBe(E);
    const res = run(pz, lay);
    expect(res.success).toBe(true);
    const held = (k: string) => res.frames.some((f) => f.some((t) => t.hold > 0 && ckey(t.pos) === k));
    // Rose waits in the loop; teal runs west past the eastward signal without stopping.
    expect(held("5,1")).toBe(true);
    expect(held("4,2")).toBe(false);
    lay.facing.set("4,2", W);
    expect(run(pz, lay).success).toBe(false);
  });

  it("turns away trains that miss the deadline", () => {
    const pz = Puzzle.fromData(section);
    const lay = pz.solutionLayout();
    lay.stops.clear();
    lay.stops.add("7,3");
    const res = run(pz, lay);
    expect(res.success).toBe(false);
    expect(res.events.some((e) => e.kind === "late")).toBe(true);
  });
});

describe("lines", () => {
  it("gives every stop a unique id", () => {
    expect(new Set(LEVELS.map((lv) => lv.id)).size).toBe(LEVELS.length);
  });

  it("has at least 100 stops, the first 20 free", () => {
    expect(LEVELS.length).toBeGreaterThanOrEqual(100);
    expect(LEVELS.filter((lv) => lv.free).map((lv) => lv.id)).toEqual(LEVELS.slice(0, FREE_STOPS).map((lv) => lv.id));
    expect(FREE_STOPS).toBe(20);
  });

  it("numbers stops in order along each line", () => {
    LEVELS.forEach((lv) => expect(lv.id).toBe(`${lv.line + 1}-${lv.stop + 1}`));
  });
});

describe("daily wye", () => {
  it("generates a solvable puzzle for every day of a year", () => {
    for (let day = 1; day <= 400; day++) {
      const pz = generate(day, false);
      expect(run(pz, pz.solutionLayout()).success, `day ${day}`).toBe(true);
      expect(pz.par).toBeGreaterThan(0);
    }
  }, 60_000);

  it("needs at least one stop signal every day from No. 0003 to the switch", () => {
    for (let day = FLOOR_FROM; day < BLOCK_FROM; day++) {
      const pz = generate(day); // cached by the test above
      // The generator's own track crashes without its stop signal.
      const bare = pz.solutionLayout();
      bare.stops.clear();
      expect(pz.solution.stops.length, `day ${day}`).toBeGreaterThan(0);
      expect(run(pz, bare).success, `day ${day}`).toBe(false);
      // And the solver finds no track-only layout near par.
      expect(meetsFloor(pz), `day ${day}`).toBe(true);
      expect(pz.trainCount(), `day ${day}`).toBeGreaterThanOrEqual(5);
    }
  }, 60_000);

  it("uses one-way block signals and a deadline from No. 0094", () => {
    expect(DAILIES.length % 7).toBe(0);
    expect(DAILIES.length).toBeGreaterThanOrEqual(7 * 12);
    for (let day = BLOCK_FROM; day < BLOCK_FROM + DAILIES.length; day++) {
      const pz = generate(day);
      expect(pz.blockSignals, `day ${day}`).toBe(true);
      expect(pz.deadline, `day ${day}`).toBeGreaterThan(0);
      expect(pz.w, `day ${day}`).toBeLessThanOrEqual(8); // fits a phone
      // The reference answer gets everyone home on time, and fails with its signals taken out.
      const lay = pz.solutionLayout();
      expect(run(pz, lay).success, `day ${day}`).toBe(true);
      expect(lay.stops.size, `day ${day}`).toBeGreaterThan(0);
      lay.stops.clear();
      lay.facing.clear();
      expect(run(pz, lay).success, `day ${day}`).toBe(false);
      // Open ground, not a corridor: at least half as many free squares again as par.
      let free = 0;
      for (let y = 0; y < pz.h; y++) for (let x = 0; x < pz.w; x++) if (pz.buildable({ x, y })) free++;
      expect(free, `day ${day}`).toBeGreaterThanOrEqual(1.5 * pz.par);
      // The week: tunnel Thursday, goods Friday, colour sorting at the weekend.
      const wd = dayOfWeek(day);
      if (wd === 4) expect(pz.tunnels.length, `day ${day}`).toBe(1);
      if (wd === 5) expect(pz.depots.some((d) => d.goods), `day ${day}`).toBe(true);
      if (wd === 0 || wd === 6) expect(pz.depots.some((d) => new Set(d.trains).size > 1), `day ${day}`).toBe(true);
    }
  });

  it("starts the block-signal table over on the same weekday when it runs out", () => {
    const later = BLOCK_FROM + DAILIES.length + 3;
    expect(dayOfWeek(later)).toBe(dayOfWeek(BLOCK_FROM + 3));
    expect(generate(later, false).depots).toEqual(generate(BLOCK_FROM + 3, false).depots);
  });

  it("keeps No. 0001 and No. 0002 as they were released", () => {
    const one = generate(1, false);
    const two = generate(2, false);
    expect([one.par, one.depots.map((d) => d.trains.join("")).join("|")]).toEqual([15, "0|1|2"]);
    expect([two.par, two.depots.map((d) => d.trains.join("")).join("|")]).toEqual([21, "00|1|2"]);
  });

  it("is deterministic", () => {
    const a = generate(42, false);
    const b = generate(42, false);
    expect([...a.blocked]).toEqual([...b.blocked]);
    expect(a.depots).toEqual(b.depots);
    expect(a.par).toBe(b.par);
  });

  it("numbers days from 30 Sep 2026", () => {
    expect(today(new Date(2026, 8, 30, 23, 59))).toBe(1);
    expect(today(new Date(2026, 9, 1, 0, 1))).toBe(2);
    expect(dateLabel(1)).toBe("WED 30 SEP");
  });
});

describe("save", () => {
  function memory() {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  }

  it("keeps the best stars and unlocks stops in order", () => {
    const s = new Save(memory());
    s.setStars("1-1", 2);
    s.setStars("1-1", 1);
    expect(s.stars("1-1")).toBe(2);
    expect(s.nextLevelIndex()).toBe(1);
  });

  it("records daily departures, streaks and the share grid", () => {
    const store = memory();
    const s = new Save(store);
    s.recordDaily(9, ["arrived"], true, 5, new Layout().toData());
    s.recordDaily(10, ["crashed", "arrived"], false, 0, new Layout().toData());
    s.recordDaily(10, ["arrived", "arrived"], true, 7, { ...new Layout().toData(), stops: ["2,3"], lamps: [["4,1", 0]] });
    s.recordDaily(10, ["arrived", "arrived"], true, 7, new Layout().toData()); // ignored once solved
    expect(s.daily(10).rows.length).toBe(2);
    expect(s.dailyStats(10)).toEqual({ played: 2, solved: 2, streak: 2, best: 2 });
    expect(new Save(store).daily(10).solved).toBe(true);
    expect(shareText(10, s.daily(10), 6)).toBe(
      "Wye No. 0010 · 2/6\n🟥🟩\n🟩🟩\ntrack 7 · par 6 · 2 signals\nhttps://masamoon.github.io/TrainsTrainsTrains/?ref=share",
    );
  });
});
