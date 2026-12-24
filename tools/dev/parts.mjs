/**
 * The harness the part probes share (e2e-growth, e2e-rules, e2e-items, e2e-combat, e2e-builder): the chargen probe's
 * setup and cleanup, split out on 2026-12-24 when its 13,000 lines became those five files. Each part keeps its old
 * number, so a note naming "part 53" still finds it.
 *
 * Three browsers (the GM, Alice and Bob), two probe knaves ("Probe Alice PC", "Probe Bob PC"), probe Careers and Spells
 * tables in a world that has none, and the settings put back by withSettings. A part is a section: a throw or a hang
 * fails that part and the rest still run. Everything a part makes is named "Probe …" (or remembered in `made.tables`)
 * and deleted at the end.
 *
 *   await partProbe("e2e-builder.mjs", async ({ gm, alice, bob, ok, section, ... }) => {
 *     await section("52. The one-window builder…", async () => { … });
 *   });
 */
import fs from "node:fs";
import { chromium } from "playwright";
import { SHOTS, TIME_SCALE, VIEWPORT, joinAs, joinAsGM, watchErrors, watchdog, withSettings, writeInPage } from "./lib.mjs";

export async function partProbe(file, body) {
  const name = file.replace(/\.mjs$/, "");
  fs.mkdirSync(SHOTS, { recursive: true });
  let failures = 0;
  const ok = (cond, label, extra = "") => {
    if (cond) console.log(`  ok    ${label}`);
    else { failures++; console.error(`  FAIL  ${label} ${extra}`); }
  };
  const T = (ms) => ms * TIME_SCALE;
  const SYS = "/systems/base-knavery/module";

  const browser = await chromium.launch();
  watchdog(900000, name, () => browser.close()); // the old chargen probe, all of these parts, took about 5 minutes on the fleet
  const ctx = () => browser.newContext({ viewport: VIEWPORT });
  const gm = await (await ctx()).newPage();
  const alice = await (await ctx()).newPage();
  const bob = await (await ctx()).newPage();
  const errors = [gm, alice, bob].map(watchErrors);
  // Which page threw, and in which section (the "no console errors" check at the end names neither).
  let currentSection = "before the first section";
  for (const [who, page] of [["GM", gm], ["Alice", alice], ["Bob", bob]]) {
    page.on("pageerror", (e) => console.log(`  info  page error on ${who}'s page during ${currentSection.split(":")[0]}: ${String(e?.message ?? e).split("\n")[0]}`));
  }
  /**
   * Delete a world compendium a part made, once the players' pages have taken it in. Made and deleted in one second,
   * Alice's page still asked the server about the pack after it was gone, and Foundry's server threw
   * ("Cannot read properties of undefined (reading 'packData')", 14.369, 2026-12-13): a probe race, not the system's.
   */
  const dropProbePack = async (id) => {
    if (!id) return;
    for (const page of [alice, bob]) {
      await page.waitForFunction((x) => !!game.packs.get(x), id, { timeout: T(5000) }).catch(() => {});
    }
    await gm.waitForTimeout(T(1500));
    await writeInPage(gm, async (x) => { await game.packs.get(x)?.deleteCompendium(); }, id, { label: "the probe's compendium deleted" });
    for (const page of [alice, bob]) {
      await page.waitForFunction((x) => !game.packs.get(x), id, { timeout: T(5000) }).catch(() => {});
    }
  };
  const closeDialogs = async () => {
    for (const page of [gm, alice, bob]) {
      await page.evaluate(() => { for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DialogV2 || app.constructor.name === "KnaveryCharacterBuilder") app.close(); }).catch(() => {});
    }
  };
  /**
   * One part: a throw fails that part and the rest still run. So does a part still going after SECTION_MS (a page
   * call awaiting a window nobody answers never returns): it fails as a hang, and closing the dialogs lets the stuck
   * call finish in the page. The longest part takes well under a minute.
   */
  const SECTION_MS = T(240000);
  const here = new RegExp(`${name.replace(/[-.]/g, "\\$&")}\\.mjs:\\d+`);
  const section = async (title, fn) => {
    currentSection = title;
    let timer;
    const hang = new Promise((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error(`still going after ${SECTION_MS} ms: treated as a hang`), { hang: true })), SECTION_MS);
    });
    try { await Promise.race([fn(), hang]); } catch (e) {
      failures++;
      // Playwright appends the probe's own call sites to its errors' stacks: they name the call that threw (and, in a
      // Promise.all, the page by its column), so a flake that strikes once says where. A hang's error is the timer's own,
      // whose stack names only this line: none for it.
      const at = e?.hang ? "" : String(e?.stack ?? "").split("\n").filter((l) => here.test(l)).slice(0, 4)
        .map((l) => l.trim().replace(/^at /, "")).join(" <- ");
      console.error(`  FAIL  ${title}: threw ${String(e?.message ?? e).split("\n")[0]}${at ? `\n          at ${at}` : ""}`);
      await closeDialogs();
    } finally { clearTimeout(timer); }
  };
  // A setting written through writeInPage (lib.mjs): an evaluate awaiting the write could lose it (the collected-promise flake).
  const SET = (page, key, value) => writeInPage(page, ([k, v]) => game.settings.set("base-knavery", k, v), [key, value], { label: `the setting ${key}` });
  const sheet = ".knavery.sheet.actor";

  await joinAsGM(gm);
  const made = { tables: [] };
  await withSettings(gm, async () => {
    const ids = await writeInPage(gm, async () => {
      for (const a of game.actors.filter((x) => x.name.startsWith("Probe"))) await a.delete();
      for (const t of game.tables.filter((x) => x.name.startsWith("Probe"))) await t.delete();
      const A = game.users.getName("Alice"); const B = game.users.getName("Bob");
      const O = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
      const a = await Actor.create({ name: "Probe Alice PC", type: "character", ownership: { default: 0, [A.id]: O }, system: { hp: { value: 4, max: 4 } } });
      const b = await Actor.create({ name: "Probe Bob PC", type: "character", ownership: { default: 0, [B.id]: O } });
      // Creation draws from the world's Careers and Spells tables; a world with none gets probe rows for the run.
      const tables = [];
      const rows = (names) => names.map((n, i) => ({ type: "text", name: n, range: [i + 1, i + 1], weight: 1 }));
      if (!game.tables.getName("Careers")) {
        tables.push((await RollTable.create({ name: "Careers", formula: "1d3", results: rows(["Probe Lutist: Probe Lute, Probe Songbook", "Probe Baker: Probe Rolling Pin", "Probe Smith: Probe Hammer"]) })).id);
      }
      if (!game.tables.getName("Spells")) {
        tables.push((await RollTable.create({ name: "Spells", formula: "1d2", results: rows(["Probe Spark", "Probe Mist"]) })).id);
      }
      return { a: a.id, b: b.id, tables };
    }, null, { label: "the probe's actors and tables made" });
    made.tables.push(...ids.tables);
    await SET(gm, "allow-player-randomization", true);
    await SET(gm, "allow-player-level-xp", false);
    await SET(gm, "level-hp-rule", "reroll");
    await SET(gm, "first-level-hp", "1d6");
    await joinAs(alice, "Alice");
    await joinAs(bob, "Bob");
    const openAs = async (page, id) => {
      await writeInPage(page, (x) => game.actors.get(x).sheet.render(true), id, { label: "the sheet opened" });
      await page.waitForSelector(`${sheet}[id$="${id}"]`, { timeout: T(15000) });
    };
    const inputs = (page, id) => page.evaluate((x) => {
      const el = game.actors.get(x).sheet.element;
      return {
        str: el.querySelector('input[name="system.abilities.STR.value"]')?.disabled,
        // No field at all (Char Gen Mode off: plain text) counts as locked.
        level: el.querySelector('input[name="system.level"]')?.disabled ?? true,
        xp: el.querySelector('input[name="system.xp"]')?.disabled ?? true,
      };
    }, id);
    const settle = () => alice.waitForTimeout(T(700));

    await body({ gm, alice, bob, ok, T, SYS, SET, sheet, ids, made, openAs, inputs, settle, section, closeDialogs, dropProbePack });

    // Cleanup.
    await writeInPage(gm, async (tables) => {
      for (const app of [...foundry.applications.instances.values()]) if (app.id !== "sidebar") app.close?.();
      for (const a of game.actors.filter((x) => x.name.startsWith("Probe"))) await a.delete();
      for (const s of game.scenes.filter((x) => x.name.startsWith("Probe"))) await s.delete();
      for (const id of tables) await game.tables.get(id)?.delete();
      for (const m of game.messages.filter((x) => x.getFlag("base-knavery", "xpAward"))) await m.delete();
    }, made.tables, { label: "the final cleanup" });
  });

  // Part 21's write to the GM's notes as Alice is refused by the server on purpose, which core logs.
  const real = errors.flat().filter((e) => !/favicon|DEPRECATED/i.test(e) && !/may only be modified by a GM or Assistant GM user/.test(e));
  ok(real.length === 0, "no console errors", `\n    ${real.join("\n    ")}`);
  await browser.close();
  console.log(failures ? `\n${failures} failed.` : "\nall passed.");
  process.exit(failures ? 1 : 0);
}
