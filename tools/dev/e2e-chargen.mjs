#!/usr/bin/env node
/**
 * Char Gen Mode and growth: who may edit abilities, level and XP; the title-bar
 * Level Up arrow and its window; the HP rules; random creation from placed
 * ability points (one spellbook per STARTING point of INT); the GM's notes; the dashboard's XP tab; the ability
 * roll link's tooltip; no text-size setting; the footer; traits; changing careers at level 1;
 * the Knave 1e rule hacks (1000-XP levels, d8 HP, group initiative); the narrow
 * sheet, its Attack window and raised abilities; the welcome window's licence notice; random creation rolling by
 * default; a blank sheet held to its level's ability points, with HP, coin and career dice; the Attack window's
 * Target list; the narrow header; Rest by the book; red splats; compact attack cards; labels that fit; Create NPC;
 * spell items from the rulebook; weapons and armor first; rations per slot; the review #2 fixes; time and hazards; morale and wages; Backstory and the Knave-page traits; item badges;
 * the Knave 1e rules (part 26) and their second bundle: quality and wear, copper prices, coin slots, daily wages (part 27); the Party tab, treasure to XP, selling and free repair (part 28); generating a spell at the GM's request (part 29); the dashboard's button, rail and Player Tools (part 30). GM, Alice and Bob
 * in three browsers.
 *
 *   FOUNDRY_URL=http://<your-foundry-host>:30000 node tools/dev/e2e-chargen.mjs   (npm run dev:chargen)
 *
 * Runs on the probe fleet, never from the workstation (CLAUDE.md). Everything
 * it makes is named "Probe …" (or remembered, for the Careers and Spells tables
 * it adds to a world that has none) and deleted at the end; withSettings puts
 * the settings back.
 */
import fs from "node:fs";
import { chromium } from "playwright";
import { SHOTS, TIME_SCALE, VIEWPORT, dismissChrome, joinAs, joinAsGM, watchErrors, watchdog, withSettings, writeInPage } from "./lib.mjs";

fs.mkdirSync(SHOTS, { recursive: true });
let failures = 0;
const ok = (cond, label, extra = "") => {
  if (cond) console.log(`  ok    ${label}`);
  else { failures++; console.error(`  FAIL  ${label} ${extra}`); }
};
const T = (ms) => ms * TIME_SCALE;
const SYS = "/systems/base-knavery/module";

const browser = await chromium.launch();
watchdog(900000, "e2e-chargen", () => browser.close()); // the whole probe takes about 5 minutes on the fleet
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
const section = async (name, fn) => {
  currentSection = name;
  let timer;
  const hang = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error(`still going after ${SECTION_MS} ms: treated as a hang`), { hang: true })), SECTION_MS);
  });
  try { await Promise.race([fn(), hang]); } catch (e) {
    failures++;
    // Playwright appends the probe's own call sites to its errors' stacks: they name the call that threw (and, in a
    // Promise.all, the page by its column), so a flake that strikes once says where. A hang's error is the timer's own,
    // whose stack names only this line: none for it.
    const at = e?.hang ? "" : String(e?.stack ?? "").split("\n").filter((l) => /e2e-chargen\.mjs:\d+/.test(l)).slice(0, 4)
      .map((l) => l.trim().replace(/^at /, "")).join(" <- ");
    console.error(`  FAIL  ${name}: threw ${String(e?.message ?? e).split("\n")[0]}${at ? `\n          at ${at}` : ""}`);
    await closeDialogs();
  } finally { clearTimeout(timer); }
};
// A setting written through writeInPage (lib.mjs): an evaluate awaiting the write could lose it (the collected-promise flake).
const SET = (page, key, value) => writeInPage(page, ([k, v]) => game.settings.set("base-knavery", k, v), [key, value], { label: `the setting ${key}` });
const sheet = ".knavery.sheet.actor";

await joinAsGM(gm);
let made = { tables: [] };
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
    const rows = (names) => names.map((name, i) => ({ type: "text", name, range: [i + 1, i + 1], weight: 1 }));
    if (!game.tables.getName("Careers")) {
      tables.push((await RollTable.create({ name: "Careers", formula: "1d3", results: rows(["Probe Lutist: Probe Lute, Probe Songbook", "Probe Baker: Probe Rolling Pin", "Probe Smith: Probe Hammer"]) })).id);
    }
    if (!game.tables.getName("Spells")) {
      tables.push((await RollTable.create({ name: "Spells", formula: "1d2", results: rows(["Probe Spark", "Probe Mist"]) })).id);
    }
    return { a: a.id, b: b.id, tables };
  }, null, { label: "the probe's actors and tables made" });
  made = { tables: ids.tables };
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

  /* ------------------------------------------------------------------ */
  await section("1. Abilities, level and XP follow Char Gen Mode and the GM's switch.", async () => {
    await openAs(alice, ids.a);
    const off = await inputs(alice, ids.a);
    ok(off.str && off.level && off.xp, "Char Gen Mode off: Alice's abilities, level and XP are locked", JSON.stringify(off));
    await alice.locator(`${sheet}[id$="${ids.a}"]`).screenshot({ path: `${SHOTS}/abilities-locked.png` }).catch(() => {});
    await writeInPage(alice, (x) => game.actors.get(x).update({ "system.xp": 999, "system.abilities.STR.value": 5, "system.gmNotes": "<p>forged</p>" }), ids.a, { label: "Alice's forged update" });
    await settle();
    const forged = await gm.evaluate((x) => { const s = game.actors.get(x)._source.system; return { xp: s.xp, str: s.abilities.STR.value, notes: s.gmNotes }; }, ids.a);
    ok(forged.xp === 0 && forged.str === 0 && forged.notes === "", "a forged update from Alice changes none of them", JSON.stringify(forged));

    await writeInPage(gm, (x) => game.actors.get(x).update({ "system.generationEnabled": true }), ids.a, { label: "Char Gen Mode on" });
    await settle();
    const on = await inputs(alice, ids.a);
    ok(on.str === false && on.level && on.xp, "Char Gen Mode on: abilities open, level and XP still locked (switch off)", JSON.stringify(on));
    await writeInPage(alice, (x) => game.actors.get(x).update({ "system.abilities.STR.value": 2, "system.xp": 50 }), ids.a, { label: "Alice's STR and XP update" });
    await settle();
    const half = await gm.evaluate((x) => { const s = game.actors.get(x)._source.system; return { xp: s.xp, str: s.abilities.STR.value }; }, ids.a);
    ok(half.str === 2 && half.xp === 0, "Alice can set STR but not XP", JSON.stringify(half));

    await SET(gm, "allow-player-level-xp", true);
    await settle();
    const open = await inputs(alice, ids.a);
    ok(open.level === false && open.xp === false, "the GM's switch on: level and XP open too", JSON.stringify(open));
    await writeInPage(alice, (x) => game.actors.get(x).update({ "system.xp": 100, "system.gmNotes": "<p>forged</p>" }), ids.a, { label: "Alice's XP and notes update" });
    await settle();
    const now = await gm.evaluate((x) => { const s = game.actors.get(x)._source.system; return { xp: s.xp, notes: s.gmNotes }; }, ids.a);
    ok(now.xp === 100 && now.notes === "", "Alice changes her XP, never the GM's notes", JSON.stringify(now));
    await SET(gm, "allow-player-level-xp", false);
    await writeInPage(gm, (x) => game.actors.get(x).update({ "system.xp": 0, "system.abilities.STR.value": 0, "system.generationEnabled": false }), ids.a, { label: "Alice's knave reset" });
  });

  /* ------------------------------------------------------------------ */
  await section("2. The Level Up arrow and window.", async () => {
    // Level Up needs only the XP, Char Gen Mode on or off (user, 2026-12-12).
    await openAs(alice, ids.a);
    await settle();
    const arrow = `${sheet}[id$="${ids.a}"] .window-header button[data-action="levelUp"]`;
    const hiddenLow = await alice.evaluate((s) => document.querySelector(s)?.classList.contains("knavery-header-hidden"), arrow);
    await writeInPage(gm, (x) => game.actors.get(x).update({ "system.xp": 2000 }), ids.a, { label: "Alice's knave given 2000 XP" });
    await settle();
    const hiddenOff = await alice.evaluate((s) => document.querySelector(s)?.classList.contains("knavery-header-hidden"), arrow);
    const growthOff = await alice.evaluate((x) => !!game.actors.get(x).sheet.element.querySelector(".level-up-button"), ids.a);
    ok(hiddenLow === true && hiddenOff === false && growthOff, "the arrow and the Growth button show with the XP, Char Gen Mode off",
      JSON.stringify({ hiddenLow, hiddenOff, growthOff }));
    await alice.locator(arrow).click();
    await alice.waitForSelector(".kn-levelup", { timeout: T(10000) });
    for (const k of ["STR", "DEX", "CON"]) await alice.locator(`.kn-levelup input[name="pick"][value="${k}"]`).check();
    await alice.locator('.application:has(.kn-levelup) button[data-action="ok"]').click();
    await gm.waitForFunction((x) => game.actors.get(x).system.level === 2, ids.a, { timeout: T(15000) });
    const after = await gm.evaluate((x) => { const s = game.actors.get(x)._source.system; return { str: s.abilities.STR.value, dex: s.abilities.DEX.value, con: s.abilities.CON.value, int: s.abilities.INT.value, max: s.hp.max }; }, ids.a);
    ok(after.str === 1 && after.dex === 1 && after.con === 1 && after.int === 0, "the window raises the three abilities picked, with the level & XP switch off", JSON.stringify(after));
    ok(after.max >= 5 && after.max <= 12, "max HP follows the book: 2d6, or 4 + 1", JSON.stringify(after));
    await settle();
    const gone = await alice.evaluate((s) => document.querySelector(s)?.classList.contains("knavery-header-hidden"), arrow);
    ok(gone === true, "the arrow goes once the next level needs more XP", String(gone));
  });

  /* ------------------------------------------------------------------ */
  await section("3. The HP rules and the Growth line.", async () => {
    const r = await writeInPage(gm, async (sys) => {
      const lu = await import(`${sys}/level-up.js`);
      const set = (k, v) => game.settings.set("base-knavery", k, v);
      const out = {};
      await set("level-hp-rule", "add1d6");
      out.add = (await lu.rollLevelHp(3, 10)).max;
      await set("level-hp-rule", "rerollBest");
      out.bestKeep = (await lu.rollLevelHp(3, 30)).max;
      await set("level-hp-rule", "reroll");
      out.bookBump = (await lu.rollLevelHp(2, 30)).max;
      await set("first-level-hp", "1d4+2");
      out.formula = lu.levelHpFormula(3);
      const { buildCharacter } = await import(`${sys}/character-generator.js`);
      out.firstHp = (await buildCharacter({ level: 1 })).system.hp.max;
      return out;
    }, SYS, { label: "the HP rules rolled" });
    ok(r.add >= 11 && r.add <= 16, "Add 1d6: 10 becomes 11–16", JSON.stringify(r));
    ok(r.bestKeep === 30, "Reroll, keep the better: a low roll keeps 30", JSON.stringify(r));
    ok(r.bookBump === 31, "Knave 2e: a low roll adds 1", JSON.stringify(r));
    ok(r.formula === "1d4 + 2 + 2d6" && r.firstHp >= 3 && r.firstHp <= 6, "1d4+2 at first level, and as the first die of a reroll", JSON.stringify(r));
    await openAs(gm, ids.a);
    await gm.waitForTimeout(T(500));
    const line = await gm.evaluate((x) => game.actors.get(x).sheet.element.querySelector(".knavery-level-rule")?.textContent ?? "", ids.a);
    ok(line.includes("1d4 + 2 + 1d6") || line.includes("1d4 + 2 + 2d6"), "the Growth page says what the next level brings, by the GM's rule", line.trim());
    await SET(gm, "first-level-hp", "1d6");
    await writeInPage(gm, (x) => game.actors.get(x).sheet.close(), ids.a, { label: "the GM's sheet closed" });
  });

  /* ------------------------------------------------------------------ */
  await section("4. Random creation from placed points; spellbooks from the starting INT.", async () => {
    const r = await writeInPage(gm, async (sys) => {
      const { buildCharacter, createCharacter } = await import(`${sys}/character-generator.js`);
      const one = await buildCharacter({ level: 1, abilities: { STR: 2, INT: 1 } });
      // Placed points are the first level's 3; each later level adds 1 to three different abilities, the builder's picks
      // (Knave 2e p4, p6; user, 2026-12-23).
      const three = await buildCharacter({ level: 3, abilities: { STR: 1, INT: 2 }, picks: { raises: [["STR", "DEX", "CON"], ["DEX", "CON", "WIS"]] } });
      // The old whole-allowance placement (nine points at level 3) is no first-level spread: the dice decide.
      const nine = await buildCharacter({ level: 3, abilities: { STR: 3, DEX: 2, CON: 2, INT: 2 } });
      const sum = (s) => Object.values(s.abilities).reduce((n, x) => n + x.value, 0);
      const actor = await createCharacter({ mode: "random", level: 1, name: "Probe Gen", abilities: { STR: 2, INT: 1 } });
      await actor.sheet.close();
      const careers = actor.items.filter((i) => i.type === "career");
      return {
        oneVals: Object.fromEntries(Object.entries(one.system.abilities).map(([k, v]) => [k, v.value])),
        threeSum: sum(three.system), threeBooks: three.items.filter((i) => i.type === "spellbook").length,
        threeInt: three.system.abilities.INT.value,
        threeVals: Object.fromEntries(Object.entries(three.system.abilities).map(([k, x]) => [k, x.value])),
        nine: nine.notes[0],
        bad: (await buildCharacter({ level: 1, abilities: { STR: 9 } })).notes[0],
        actorStr: actor.system.abilities.STR.value, actorInt: actor.system.abilities.INT.value,
        careers: careers.length,
      };
    }, SYS, { label: "the random characters built" });
    const v = r.oneVals;
    ok(v.STR === 2 && v.INT === 1 && v.DEX === 0 && v.CON === 0 && v.WIS === 0 && v.CHA === 0, "level 1: exactly the points placed", JSON.stringify(v));
    ok(r.threeSum === 9 && r.threeBooks === 2 && r.threeInt === 2 && r.threeVals.STR === 2 && r.threeVals.DEX === 2 && r.threeVals.CON === 2 && r.threeVals.WIS === 1,
      "level 3: the first level's 3 placed points, then each level's three picks on top, and a spellbook per point of starting INT", JSON.stringify(r));
    ok(/roll|3d6|rolled/i.test(r.nine), "nine points placed at level 3 (the old whole allowance) are refused, and the dice decide", r.nine);
    ok(/roll|3d6|rolled/i.test(r.bad), "points that do not total 3 are refused, and the dice decide", r.bad);
    ok(r.actorStr === 2 && r.actorInt === 1 && r.careers === 2, "a created character carries its points and two careers", JSON.stringify(r));
  });

  /* ------------------------------------------------------------------ */
  await section("7. The GM's notes: the GM writes, the player reads.", async () => {
    await writeInPage(gm, (x) => game.actors.get(x).update({ "system.gmNotes": "<p>Probe owes the guild 40c.</p>" }), ids.a, { label: "the GM's notes written" });
    await openAs(gm, ids.a);
    await openAs(alice, ids.a);
    await settle();
    const gmSide = await gm.evaluate((x) => !!game.actors.get(x).sheet.element.querySelector('prose-mirror[name="system.gmNotes"]'), ids.a);
    const aliceSide = await alice.evaluate((x) => {
      const el = game.actors.get(x).sheet.element;
      return { editor: !!el.querySelector('prose-mirror[name="system.gmNotes"]'), text: el.querySelector(".knavery-gm-notes-text")?.textContent ?? "" };
    }, ids.a);
    ok(gmSide, "the GM gets an editor for them", String(gmSide));
    ok(!aliceSide.editor && aliceSide.text.includes("owes the guild"), "Alice reads them, with no editor", JSON.stringify(aliceSide));
    await writeInPage(gm, (x) => game.actors.get(x).sheet.close(), ids.a, { label: "the GM's sheet closed" });
  });

  /* ------------------------------------------------------------------ */
  await section("8. The dashboard's XP tab: same, split and individual.", async () => {
    await writeInPage(gm, (xs) => Promise.all(xs.map((x) => game.actors.get(x).update({ "system.xp": 0 }))), [ids.a, ids.b], { label: "both knaves' XP cleared" });
    await writeInPage(gm, () => game.knavery.openDashboard(), null, { label: "the dashboard opened" });
    await gm.waitForSelector("#knavery-gm-dashboard", { timeout: T(10000) });
    await gm.locator('#knavery-gm-dashboard nav [data-tab="xp"]').first().click();
    const D = "#knavery-gm-dashboard";
    const award = async (mode, fill) => {
      await gm.locator(`${D} select[name="xpMode"]`).selectOption(mode);
      await fill();
      await gm.locator(`${D} button[data-action="awardXp"]`).click();
      await gm.waitForTimeout(T(900));
    };
    const xp = () => gm.evaluate((xs) => xs.map((x) => game.actors.get(x).system.xp), [ids.a, ids.b]);
    const tick = async () => { for (const x of [ids.a, ids.b]) await gm.locator(`${D} input[name="xpPc"][value="${x}"]`).check(); };
    await award("each", async () => { await tick(); await gm.locator(`${D} input[name="xpAmount"]`).fill("100"); });
    const each = await xp();
    await award("split", async () => { await tick(); await gm.locator(`${D} input[name="xpAmount"]`).fill("301"); });
    const split = await xp();
    await award("individual", async () => { await gm.locator(`${D} input[name="xpFor.${ids.a}"]`).fill("7"); });
    const single = await xp();
    ok(each[0] === 100 && each[1] === 100, "same amount to each: +100 apiece", JSON.stringify(each));
    ok(split[0] === 250 && split[1] === 250, "301 split between two: +150 apiece, rounded down", JSON.stringify(split));
    ok(single[0] === 257 && single[1] === 250, "a different amount to each: only Alice's box", JSON.stringify(single));
    const card = await gm.evaluate(() => game.messages.contents.at(-1)?.getFlag("base-knavery", "xpAward"));
    ok(Array.isArray(card) && card.length === 1, "each award posts a card of who got what", JSON.stringify(card));
    await gm.screenshot({ path: `${SHOTS}/dashboard-xp.png` });
    await writeInPage(gm, () => foundry.applications.instances.get("knavery-gm-dashboard")?.close(), null, { label: "the dashboard closed" });
  });

  /* ------------------------------------------------------------------ */
  await section("9. The ability roll link: a big d20 with the name, and a tooltip.", async () => {
    await openAs(alice, ids.a);
    await alice.evaluate((x) => game.actors.get(x).sheet.changeTab("knave", "primary"), ids.a);
    await settle();
    const size = await alice.evaluate((x) => {
      const icon = game.actors.get(x).sheet.element.querySelector(".knavery-ability-name .roll-icon");
      return icon ? parseFloat(getComputedStyle(icon).fontSize) : 0;
    }, ids.a);
    ok(size >= 17, "the d20 is large (18px at the one text size)", String(size));
    await alice.locator(`${sheet}[id$="${ids.a}"] .knavery-ability.STR-ability .roll-icon`).hover();
    const tip = await alice.waitForFunction(() => {
      const t = document.querySelector("#tooltip");
      return t?.classList.contains("active") && t.textContent.trim() ? t.textContent.trim() : null;
    }, null, { timeout: T(5000) }).then((h) => h.jsonValue()).catch(() => "");
    ok(/Strength/i.test(tip), "hovering the d20 shows the ability's tooltip", tip);
    await alice.screenshot({ path: `${SHOTS}/chargen-sheet.png` });
    const ac = await alice.evaluate(() => game.i18n.localize("KNAVERY.ACAuto"));
    ok(ac === "AC = 11 plus 1 point for each piece of equipped armor.", "the AC tooltip states the rule", ac);
  });

  /* ------------------------------------------------------------------ */
  await section("10. No text-size setting; the short footer, the fist icon, the Hacks labels.", async () => {
    ok(!(await gm.evaluate(() => game.settings.settings.has("base-knavery.text-size"))), "the text-size setting is gone (0.3.0): one size for every window");

    await writeInPage(gm, async (id) => { await game.actors.get(id).sheet.render({ force: true }); await new Promise((r) => setTimeout(r, 600)); }, ids.a, { label: "the GM's sheet rendered for the footer" });
    const foot = await gm.evaluate((id) => game.actors.get(id).sheet.element.querySelector(".knavery-compat-caption")?.textContent.trim(), ids.a);
    ok(foot === "Base Knavery is an unofficial fan-made Foundry system for Knave (first and second editions) and is not affiliated with Questing Beast LLC.", "the sheet footer is the short line", foot);
    const welcome = await writeInPage(gm, async () => {
      await game.knavery.openWelcome();
      await new Promise((r) => setTimeout(r, 800));
      const t = document.querySelector(".knavery-welcome-disclaimer")?.textContent.trim() ?? "";
      for (const app of [...foundry.applications.instances.values()]) if (app.constructor.name === "WelcomeWindow") await app.close();
      return t;
    }, null, { label: "the welcome window opened and closed" });
    ok(welcome === (await gm.evaluate(() => game.i18n.localize("KNAVERY.Disclaimer"))), "the welcome window keeps the full disclaimer", welcome);

    const fist = await writeInPage(gm, async (id) => {
      const a = game.actors.get(id);
      await a.createEmbeddedDocuments("Item", [{ name: "Probe Club", type: "weapon", system: { damage: "d6" } }]);
      await a.sheet.render({ force: true });
      await new Promise((r) => setTimeout(r, 500));
      return !!a.sheet.element.querySelector(".item-toggle-equipped i.fa-hand-fist");
    }, ids.a, { label: "the Probe Club made and the sheet rendered" });
    ok(fist, "the equip toggle is a fist", String(fist));
    await writeInPage(gm, (id) => game.actors.get(id).sheet.close(), ids.a, { label: "the GM's sheet closed after the fist" });

    const labels = await writeInPage(gm, async () => {
      const menu = new (game.settings.menus.get("base-knavery.hacks").type)();
      await menu.render({ force: true });
      await new Promise((r) => setTimeout(r, 500));
      const rows = [...menu.element.querySelectorAll(".form-group > label")].map((l) => {
        const lh = parseFloat(getComputedStyle(l).lineHeight) || 20;
        return { text: l.textContent.trim(), lines: Math.round(l.getBoundingClientRect().height / lh) };
      });
      await menu.close();
      return rows;
    }, null, { label: "the Rules window's labels measured" });
    ok(labels.length >= 4 && labels.every((r) => r.lines <= 1), "every Rules label sits on one line", JSON.stringify(labels));
  });

  /* ------------------------------------------------------------------ */
  await section("11. Traits: expanded, rolled for a blank sheet, pick-lists in Char Gen Mode.", async () => {
    const r = await writeInPage(gm, async (sys) => {
      const made = [];
      const { createCharacter } = await import(`${sys}/character-generator.js`);
      const blank = await createCharacter({ mode: "blank", name: "Probe Blank" });
      await new Promise((res) => setTimeout(res, 600));
      const el = blank.sheet.element;
      const t = blank.system.traits;
      const out = {
        made, rows: el.querySelectorAll(".trait-row").length, groups: el.querySelectorAll(".trait-group-heading").length,
        // The ten Knave 1e traits come from the shipped tables (a world table of the same name would win, so only count, not compare).
        // Background (and Alignment) are rolled only while their Knave 1e switch is on (off by default).
        filled1e: ["physique", "face", "skin", "hair", "clothing", "virtue", "vice", "speech", "misfortune"].filter((k) => t[k]).length,
        hiddenBlank: !t.background && !t.alignment,
        own: ["Physique", "Face", "Skin", "Hair", "Clothing", "Virtue", "Vice", "Speech", "Background", "Misfortune"].filter((n) => game.tables.getName(n)).length,
      };
      await blank.sheet.close();
      return out;
    }, SYS, { label: "a blank character created" });
    made.tables.push(...r.made);
    ok(r.filled1e === 9 && r.hiddenBlank, "a Blank character starts with the nine shown Knave 1e traits rolled; hidden Background and Alignment stay blank", JSON.stringify(r));
    ok(r.rows === 11 && r.groups === 2, "the traits section opens expanded: the two 2e traits, then nine 1e ones (Alignment and Background live on the Knave page)", JSON.stringify(r));
    await writeInPage(gm, (x) => game.actors.get(x).update({ "system.generationEnabled": true }), ids.a, { label: "Char Gen Mode on for the trait pick-lists" });
    await openAs(alice, ids.a);
    await settle();
    const ctl = await alice.evaluate((x) => {
      const el = game.actors.get(x).sheet.element;
      return { picks: el.querySelectorAll(".trait-pick").length, all: !!el.querySelector(".trait-roll-all") };
    }, ids.a);
    ok(ctl.picks === 11 && ctl.all, "in Char Gen Mode Alice gets a pick-list per Description trait (Alignment and Background live on the Knave page) and Roll every trait", JSON.stringify(ctl));
  });

  /* ------------------------------------------------------------------ */
  await section("12. Careers change at level 1.", async () => {
    const setup = await writeInPage(gm, async ([sys, a]) => {
      const { addCareer } = await import(`${sys}/character-generator.js`);
      const actor = game.actors.get(a);
      for (const i of actor.items.contents) await i.delete();
      await actor.update({ "system.level": 1, "system.xp": 0, "system.generationEnabled": true });
      const baker = await addCareer(actor, { name: "Probe Baker", type: "career", system: { startingItems: ["Probe Rolling Pin"] } }, { grantItems: true });
      const pin = actor.items.find((i) => i.getFlag("base-knavery", "fromCareer") === baker.id);
      return { baker: baker.id, pin: pin?.id };
    }, [SYS, ids.a], { label: "the Probe Baker career added" });
    await openAs(alice, ids.a);
    await alice.evaluate((x) => game.actors.get(x).sheet.changeTab("growth", "primary"), ids.a);
    await settle();
    await alice.locator(`${sheet}[id$="${ids.a}"] .knavery-career[data-career-id="${setup.baker}"] .career-change[data-mode="roll"]`).click();
    await gm.waitForFunction(([x, id]) => !game.actors.get(x).items.get(id), [ids.a, setup.baker], { timeout: T(15000) });
    await settle();
    const after = await gm.evaluate(([x, pinId]) => {
      const a = game.actors.get(x);
      const careers = a.items.filter((i) => i.type === "career");
      const plain = careers[0];
      const from = (c) => a.items.filter((i) => i.getFlag("base-knavery", "fromCareer") === c?.id);
      return {
        // By id: a rerolled career may well be the other Probe career, carrying an item of the same name.
        careers: careers.length, pin: !!pinId && !!a.items.get(pinId), hadPin: !!pinId,
        plainItems: from(plain).length, plainWants: (plain?.system.startingItems ?? []).filter((e) => e.trim()).length,
      };
    }, [ids.a, setup.pin]);
    ok(after.hadPin && after.careers === 1 && !after.pin && after.plainItems === after.plainWants, "rerolling a career takes back its items and gives the new one's", JSON.stringify(after));

    await writeInPage(gm, (x) => game.actors.get(x).update({ "system.level": 2 }), ids.a, { label: "Probe Alice PC raised to level 2" });
    await settle();
    const locked = await writeInPage(alice, async ([sys, x]) => {
      const a = game.actors.get(x);
      const el = a.sheet.element;
      const out = { change: el.querySelectorAll(".career-change").length, roll: el.querySelectorAll('[data-action="rollCareer"]').length };
      const { replaceCareer } = await import(`${sys}/character-generator.js`);
      const c = a.items.find((i) => i.type === "career");
      await replaceCareer(a, c, { name: "Probe Forger", type: "career", system: {} });
      out.kept = !!a.items.get(c.id);
      return out;
    }, [SYS, ids.a], { label: "Alice's career change at level 2 refused" });
    ok(locked.change === 0 && locked.roll === 0 && locked.kept, "at level 2 Alice can no longer change careers", JSON.stringify(locked));
    const gmCan = await writeInPage(gm, async ([sys, x]) => {
      const a = game.actors.get(x);
      const { replaceCareer } = await import(`${sys}/character-generator.js`);
      const c = a.items.find((i) => i.type === "career");
      await replaceCareer(a, c, { name: "Probe Forger", type: "career", system: {} });
      return !!a.items.getName("Probe Forger");
    }, [SYS, ids.a], { label: "the GM's career change at level 2" });
    ok(gmCan, "the GM still can", String(gmCan));
  });

  /* ------------------------------------------------------------------ */
  await section("13. The chooser, the builder for a player, rolled names, coins, the portrait roll.", async () => {
    alice.evaluate(() => { game.knavery.createCharacterInteractive(); });
    await alice.waitForSelector('.knavery-create-chooser button[data-action="builder"]', { timeout: T(15000) });
    const chooser = await alice.evaluate(() => ({
      tiles: [...document.querySelectorAll(".knavery-create-chooser .form-footer button")].map((b) => b.dataset.action),
      subs: document.querySelectorAll(".knavery-create-chooser .kn-create-sub").length,
    }));
    await alice.locator('.knavery-create-chooser button[data-action="builder"]').click();
    await alice.waitForSelector(".knavery-builder .kn-builder-foot", { timeout: T(15000) });
    const win = await alice.evaluate(() => {
      const el = document.querySelector(".knavery-builder");
      return {
        sections: [...el.querySelectorAll(".kn-b-section")].map((s) => s.dataset.section),
        blank: !!el.querySelector('button[data-action="blank"]'),
        rollAll: !!el.querySelector('button[data-action="rollAll"]'),
        create: !!el.querySelector('button[data-action="create"]'),
        // Slots and Armor Class: two boxes atop the Kit (user, 2026-12-23); the footer holds only its buttons.
        capacity: [...el.querySelectorAll('[data-section="kit"] .kn-b-capacity .kn-b-cap-val')].map((v) => v.textContent.trim()),
        footLine: !!el.querySelector(".kn-builder-foot p"),
        locks: el.querySelectorAll(".kn-b-lock").length,
        named: (el.querySelector('input[name="first-name"]')?.value ?? "").length > 0,
        lists: el.querySelectorAll('button[data-action="pickNamePart"]').length === 2
          && el.querySelectorAll('button[data-action="rollNamePart"]').length === 2,
      };
    });
    await alice.evaluate(() => [...foundry.applications.instances.values()].find((a) => a.constructor.name === "KnaveryCharacterBuilder")?.close());
    await closeDialogs();
    // The chooser (user, 2026-12-22): a player gets Roll Everything and the builder, never the blank sheet.
    ok(JSON.stringify(chooser.tiles) === JSON.stringify(["roll", "builder"]) && chooser.subs === 2,
      "a player's Create Character asks Roll Everything or the Character Builder, a hint under each, no blank sheet", JSON.stringify(chooser));
    // The one-window builder (2026-12-22): every section with a lock, a rolled name in two pick fields.
    ok(["name", "abilities", "hp", "kit", "portrait"].every((s) => win.sections.includes(s))
      && !win.blank && win.rollAll && win.create && win.locks >= 5 && win.named && win.lists
      && win.capacity.length === 2 && /^\d+ \/ \d+$/.test(win.capacity[0]) && /^\d+$/.test(win.capacity[1]) && !win.footLine,
      "the builder: every section, a rolled first and last name with their pick lists, no Blank Sheet; Slots and Armor Class in two boxes atop the Kit, nothing but buttons in the footer",
      JSON.stringify(win));

    const names = await writeInPage(gm, async ([sys, x]) => {
      const made = [];
      const mk = async (name, rows) => {
        const t = await RollTable.create({ name, formula: `1d${rows.length}`, results: rows.map((r, i) => ({ type: "text", name: r, range: [i + 1, i + 1], weight: 1 })) });
        made.push(t.id);
        return t;
      };
      // Only when the world has none of its own: otherwise the world's rows are what get drawn.
      const own = ["Names", "Surnames", "Surname Endings"].some((n) => game.tables.getName(n));
      if (own) return { skipped: true, made };
      await mk("Names", ["Probe Wren"]); await mk("Surnames", ["Probe Adder-"]);
      const endings = await mk("Surname Endings", ["bald"]);
      const { rollFullName } = await import(`${sys}/character-generator.js`);
      const joined = await rollFullName();
      await endings.delete(); made.pop();
      const bare = await rollFullName();
      return { joined, bare, made };
    }, [SYS, ids.a], { label: "the probe name tables rolled" });
    made.tables.push(...names.made);
    ok(names.skipped || (names.joined === "Probe Wren Probe Adderbald" && names.bare === "Probe Wren Probe Adder"),
      "a rolled surname joins its ending, and never ends in a hyphen", JSON.stringify(names));

    await writeInPage(gm, (x) => game.actors.get(x).update({ "system.coins": 90, "system.level": 1, "system.generationEnabled": true }), ids.a, { label: "90 coins, level 1 and Char Gen Mode on" });
    await openAs(alice, ids.a);
    await settle();
    const page = await alice.evaluate((x) => {
      const el = game.actors.get(x).sheet.element;
      return {
        coins: el.querySelector(".summary-coins")?.textContent.trim() ?? "",
      };
    }, ids.a);
    ok(page.coins.startsWith("90 coins"), "the Inventory tab says how many coins", page.coins);

    const pic = await alice.evaluate(async (x) => {
      const a = game.actors.get(x);
      const before = a.img;
      a.sheet.element.querySelector('img.portrait[data-action="editPortrait"]').click();
      await new Promise((r) => setTimeout(r, 1500));
      const btn = document.querySelector(".knavery-portrait-roll");
      const has = !!btn;
      btn?.click();
      await new Promise((r) => setTimeout(r, 1500));
      return { has, changed: a.img !== before };
    }, ids.a);
    await writeInPage(gm, (x) => game.actors.get(x).update({ "system.generationEnabled": false }), ids.a, { label: "Char Gen Mode off for the portrait picker" });
    await settle();
    const offHas = await writeInPage(alice, async (x) => {
      game.actors.get(x).sheet.element.querySelector('img.portrait[data-action="editPortrait"]').click();
      await new Promise((r) => setTimeout(r, 1500));
      const has = !!document.querySelector(".knavery-portrait-roll");
      for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DialogV2) await app.close();
      return has;
    }, ids.a, { label: "Alice's portrait picker opened and closed" });
    ok(pic.has && pic.changed && !offHas, "the portrait picker rolls a portrait in Char Gen Mode only", JSON.stringify({ ...pic, offHas }));
  });

  /* ------------------------------------------------------------------ */
  await section("14. Knave 1e: the spell list and its switch, starting gear, reaction.", async () => {
    const r = await writeInPage(gm, async (sys) => {
      const { spellTableName, findTable, realResults } = await import(`${sys}/compendium.js`);
      const { buildCharacter } = await import(`${sys}/character-generator.js`);
      const set = (k, v) => game.settings.set("base-knavery", k, v);
      const pack1e = await findTable("Spells (Knave 1e)");
      const names1e = new Set(realResults(pack1e).map((x) => x.name));
      const out = { rows1e: names1e.size, hasWorldSpells: !!game.tables.getName("Spells") };
      await set("spell-list", "auto");
      out.auto = spellTableName();
      await set("spell-list", "1e");
      out.forced = spellTableName();
      const built = await buildCharacter({ level: 1, abilities: { INT: 3 } });
      const books = built.items.filter((i) => i.type === "spellbook");
      out.books = books.length;
      out.booksFrom1e = books.filter((b) => names1e.has(b.name)).length;
      out.withEffect = books.filter((b) => (b.system?.description ?? "").length > 10).length;
      await set("spell-list", "auto");
      // The old starting-gear hack is the starting kit "careers plus the 1e gear tables" since 0.2.0.
      await set("starting-kit", "careers-1e-gear");
      const geared = await buildCharacter({ level: 1, abilities: { STR: 3 } });
      out.gearNote = geared.notes.find((n) => n.startsWith("Knave 1e starting gear")) ?? "";
      await set("starting-kit", "careers");
      const reaction = await findTable("Reaction");
      out.reactionRows = realResults(reaction).length;
      out.reactionWorld = !!game.tables.getName("Reaction");
      return out;
    }, SYS, { label: "the Knave 1e spell list and gear built" });
    ok(r.rows1e === 100, "Knave 1e's 100 level-less spells ship", JSON.stringify(r));
    ok(r.auto === (r.hasWorldSpells ? "Spells" : "Spells (Knave 1e)") && r.forced === "Spells (Knave 1e)",
      "the world's own Spells table wins, and the GM can switch back to 1e", JSON.stringify(r));
    ok(r.books === 3 && r.booksFrom1e === 3 && r.withEffect === 3, "on 1e, three INT draw three 1e spellbooks, each with its effect", JSON.stringify(r));
    ok(r.gearNote.split(",").length >= 4, "careers plus the 1e gear tables roll Knave 1e gear at creation", r.gearNote);
    ok(r.reactionWorld || r.reactionRows === 5, "Reaction ships filled from Knave 1e", JSON.stringify(r));
  });

  /* ------------------------------------------------------------------ */
  await section("15. Knave 1e rule hacks: 1000-XP levels, d8 HP, group initiative.", async () => {
    const r = await writeInPage(gm, async ([sys, pcId]) => {
      const lu = await import(`${sys}/level-up.js`);
      const { buildCharacter } = await import(`${sys}/character-generator.js`);
      const set = (k, v) => game.settings.set("base-knavery", k, v);
      const pc = game.actors.get(pcId);
      const out = {};

      // Advancement: Knave 2e's ladder, then a level every 1000 XP.
      await pc.update({ "system.level": 1, "system.xp": 1000 }, { knCreation: true });
      out.off = { next: pc.system.nextXp, can: pc.system.canLevelUp };
      await set("knave1e-xp", true);
      pc.prepareData();
      out.on = { next: pc.system.nextXp, can: pc.system.canLevelUp };
      await pc.sheet.render({ force: true });
      await new Promise((res) => setTimeout(res, 800));
      out.ladder = [...pc.sheet.element.querySelectorAll(".ladder-xp")].map((e) => parseInt(e.textContent.replace(/\D/g, ""), 10)); // "1,000 XP": digits only (0.4.0 formats numbers)
      await pc.sheet.close();
      out.built3 = (await buildCharacter({ level: 3, abilities: { STR: 3 } })).system?.xp;
      await set("knave1e-xp", false);

      // HP: one d8 per level; below the old max, old max + 1.
      await set("level-hp-rule", "knave1e");
      await set("first-level-hp", "1d8");
      out.first = lu.firstLevelHpFormula();
      out.formula4 = lu.levelHpFormula(4);
      out.low = (await lu.rollLevelHp(3, 30)).max;
      const up = await lu.rollLevelHp(2, 1);
      out.up = { max: up.max, rolled: up.rolled };
      out.hint = lu.hpRuleHint(4, 12);
      await set("level-hp-rule", "reroll");
      await set("first-level-hp", "1d6");

      // Random raises (removed 2026-11-15): the switch is gone and Random picks at random.
      out.raisesGone = !game.settings.settings.has("base-knavery.knave1e-random-raises");

      // Group initiative: one d6 a round orders the sides.
      await set("initiative-rule", "1e-d6");
      const npc = await Actor.create({ name: "Probe Goblin", type: "npc" });
      const combat = await Combat.create({});
      await combat.createEmbeddedDocuments("Combatant", [{ actorId: pc.id }, { actorId: npc.id }]);
      const msgs = () => game.messages.filter((m) => m.getFlag("base-knavery", "groupInitiative") !== undefined && m.timestamp >= t0).length;
      const t0 = Date.now() - 1000;
      await combat.rollAll();
      out.preRoll = { flag: combat.getFlag("base-knavery", "groupInitiative"), inits: combat.combatants.map((c) => c.initiative).sort(), msgs: msgs() };
      await combat.startCombat();
      out.started = { round: combat.getFlag("base-knavery", "groupInitiative")?.round, msgs: msgs() };
      const rounds = [];
      for (let i = 0; i < 12; i++) {
        await combat.nextRound();
        const g = combat.getFlag("base-knavery", "groupInitiative");
        rounds.push({ round: combat.round, flagRound: g?.round, pcsFirst: g?.pcsFirst, firstIsPc: combat.combatant?.actor?.type === "character" });
      }
      out.rounds = rounds;
      out.roundMsgs = msgs();
      await set("initiative-rule", "individual");
      await combat.resetAll();
      await combat.rollAll();
      out.offFlag = combat.getFlag("base-knavery", "groupInitiative") ?? null;
      out.offRolled = combat.combatants.every((c) => Number.isFinite(c.initiative));
      await combat.delete();
      await npc.delete();
      for (const m of game.messages.filter((x) => x.getFlag("base-knavery", "groupInitiative") !== undefined)) await m.delete();
      return out;
    }, [SYS, ids.a], { label: "the Knave 1e hacks tried" });
    ok(r.off.next === 2000 && !r.off.can && r.on.next === 1000 && r.on.can, "Knave 1e advancement: level 2 at 1000 XP", JSON.stringify({ off: r.off, on: r.on }));
    ok(r.ladder.join() === "0,1000,2000,3000,4000,5000,6000,7000,8000,9000" && r.built3 === 2000,
      "the Growth ladder and random creation follow the 1000-XP levels", JSON.stringify({ ladder: r.ladder, built3: r.built3 }));
    ok(r.first === "1d8" && r.formula4 === "4d8" && r.low === 31 && r.up.max === r.up.rolled && r.hint.includes("4d8"),
      "Knave 1e HP: 1d8 at first level, then a d8 per level, below the old max +1", JSON.stringify({ first: r.first, f: r.formula4, low: r.low, up: r.up, hint: r.hint }));
    ok(r.raisesGone, "the Knave 1e random-raises switch is gone (user ruling 2026-11-15)", JSON.stringify({ gone: r.raisesGone }));
    ok(r.preRoll.flag?.round === 0 && r.preRoll.inits.join() === "1,2" && r.preRoll.msgs === 1 && r.started.round === 1 && r.started.msgs === 1,
      "group initiative: one d6 lines up both sides, and Begin Combat keeps a roll made before it", JSON.stringify({ pre: r.preRoll, started: r.started }));
    const rounds = r.rounds ?? [];
    ok(rounds.length === 12 && rounds.every((x) => x.flagRound === x.round && x.firstIsPc === x.pcsFirst) && r.roundMsgs === 13,
      "each new round rerolls, and its first turn goes to the side that won", JSON.stringify({ rounds, msgs: r.roundMsgs }));
    ok(rounds.some((x) => x.pcsFirst) && rounds.some((x) => !x.pcsFirst), "over 12 rounds both sides win at least once", JSON.stringify(rounds.map((x) => x.pcsFirst)));
    ok(r.offFlag === null && r.offRolled, "with the hack off, initiative is core's roll again", JSON.stringify({ flag: r.offFlag, rolled: r.offRolled }));
  });

  /* ------------------------------------------------------------------ */
  await section("16. The narrow sheet, the Attack window, raised abilities, the welcome window, the footer.", async () => {
    const r = await writeInPage(gm, async (pcId) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const pc = game.actors.get(pcId);
      for (const s of [...foundry.applications.instances.values()]) if (s.document?.type) await s.close();
      await pc.update({ "system.abilities.DEX.value": 1, "system.abilities.STR.value": 0 }, { knCreation: true });
      for (const i of pc.items.filter((x) => x.type === "weapon")) await i.delete();
      const k = 1;
      await pc.sheet.render({ force: true });
      await wait(900);
      const el = pc.sheet.element;
      const out = {
        k, width: Math.round(el.getBoundingClientRect().width), height: Math.round(el.getBoundingClientRect().height), vh: window.innerHeight,
        // What of the Knave page is left below the window's bottom edge.
        over: (() => { const c = el.querySelector(".window-content"); return c ? c.scrollHeight - c.clientHeight : null; })(),
        playColumn: !!el.querySelector(".knavery-page-knave .knavery-play"),
        disabled: !!el.querySelector("#attack-button")?.disabled,
        dexRaised: el.querySelector(".DEX-ability")?.classList.contains("raised") ?? null,
        strRaised: el.querySelector(".STR-ability")?.classList.contains("raised") ?? null,
        footer: el.querySelector(".knavery-compat-caption")?.textContent ?? "",
      };
      // A sheet first opened with the fonts already in, the way a GM opens one mid-session: the fit once ran too
      // early there and left the window at its opening 660px (user, 2026-12-12). A copy of the character, since a
      // sheet reopened keeps the size it had.
      await document.fonts.ready;
      const twin = await Actor.create({ ...pc.toObject(), _id: undefined, name: "Probe Fit Twin" });
      await twin.sheet.render({ force: true });
      await wait(900);
      const again = twin.sheet.element;
      out.height2 = Math.round(again.getBoundingClientRect().height);
      out.over2 = (() => { const c = again.querySelector(".window-content"); return c ? c.scrollHeight - c.clientHeight : null; })();
      await twin.sheet.close();
      await twin.delete();
      const npc = await Actor.create({ name: "Probe Wolf", type: "npc" });
      await npc.sheet.render({ force: true });
      await wait(900);
      out.npcWidth = Math.round(npc.sheet.element.getBoundingClientRect().width);
      await npc.sheet.close();
      await npc.delete();
      // Two weapons: a sword (melee) and a bow (ranged).
      await pc.createEmbeddedDocuments("Item", [
        { name: "Probe Sword", type: "weapon", system: { equipped: true, attackType: "melee", damage: "d6" } },
        { name: "Probe Bow", type: "weapon", system: { equipped: true, attackType: "ranged", damage: "d6", range: "80ft" } },
      ]);
      await wait(600);
      out.enabled = !pc.sheet.element.querySelector("#attack-button")?.disabled;
      return out;
    }, ids.a, { label: "the narrow sheet measured" });
    const exp = 476 * r.k;
    ok(Math.abs(r.width - exp) < 30 && Math.abs(r.npcWidth - 640 * r.k) < 40, "a character sheet opens narrow (476px since 2026-12-23); an NPC's stays at 640", JSON.stringify(r));
    ok(r.height >= 660 * r.k - 40 && r.over !== null && (r.over <= 1 || r.height >= r.vh - 2),
      "and opens tall enough for the whole Knave page (or the whole screen)", JSON.stringify(r));
    ok(r.over2 !== null && r.height2 > 660 * r.k && (r.over2 <= 1 || r.height2 >= r.vh - 2),
      "and so does a sheet first opened with the fonts already loaded", JSON.stringify(r));
    ok(!r.playColumn && !r.disabled && r.enabled, "no attacks column; the Attack button is always there (an improvised attack needs no weapon)", JSON.stringify(r));
    ok(r.dexRaised === true && r.strRaised === false, "a score above 0 is marked raised, a 0 is not", JSON.stringify(r));
    ok(r.footer.includes("unofficial fan-made Foundry system for Knave (first and second editions)"), "the sheet footer reads the new sentence", r.footer);

    // The Attack window: both weapons, Power attack for the sword only, the bow rolls.
    const before = await gm.evaluate(() => game.messages.size);
    await gm.evaluate((x) => game.actors.get(x).sheet.element.querySelector("#attack-button").click(), ids.a);
    await gm.waitForSelector(".knavery-roll-prompt .kn-attack-weapons", { timeout: T(10000) });
    const win = await gm.evaluate(() => {
      const d = document.querySelector(".knavery-roll-prompt");
      const names = [...d.querySelectorAll(".kn-attack-weapon strong")].map((e) => e.textContent.trim());
      const power = () => !d.querySelector(".power-group")?.hidden;
      const pick = (n) => { const l = [...d.querySelectorAll(".kn-attack-weapon")].find((e) => e.textContent.includes(n)); const i = l.querySelector("input"); i.checked = true; i.dispatchEvent(new Event("change")); };
      pick("Probe Sword"); const swordPower = power();
      pick("Probe Bow"); const bowPower = power();
      pick("Improvised"); const improvisedPower = power();
      return { names, swordPower, bowPower, improvisedPower };
    });
    await gm.locator('.knavery-roll-prompt button[data-action="normal"]').click();
    await gm.waitForFunction((n) => game.messages.size > n, before, { timeout: T(10000) });
    const card = await gm.evaluate(() => {
      const m = game.messages.contents.at(-1);
      return { weapon: m.getFlag("base-knavery", "attack")?.weapon ?? null, damage: m.rolls[1]?.formula ?? "" };
    });
    ok(win.names.join() === "Probe Sword,Probe Bow,Improvised" && win.swordPower && !win.bowPower && win.improvisedPower,
      "the Attack window lists both weapons and Improvised; Power attack for the melee ones", JSON.stringify(win));
    ok(card.weapon === "Improvised" && /^1d4$/.test(card.damage), "the improvised attack rolls a d4 for damage", JSON.stringify(card));

    // The welcome window's licence notice, lighter intro and checkbox.
    const w = await writeInPage(gm, async () => {
      await game.knavery.openWelcome();
      await new Promise((res) => setTimeout(res, 900));
      const el = document.getElementById("knavery-welcome");
      const out = {
        // Knave 1e's notice, in Licensing (the art's licences fold in the AI disclosure above it).
        link: el?.querySelector(".knavery-welcome-small .knavery-welcome-license a")?.href ?? "",
        weight: el ? getComputedStyle(el.querySelector(".knavery-welcome-unofficial")).fontWeight : "",
        style: el ? getComputedStyle(el.querySelector(".knavery-welcome-unofficial")).fontStyle : "",
        align: el ? getComputedStyle(el.querySelector(".knavery-welcome-unofficial")).textAlign : "",
        // Two sentences, two lines: the second starts below the first.
        twoLines: (() => { const s = el?.querySelectorAll(".knavery-welcome-unofficial > span") ?? []; return s.length === 2 && s[1].getBoundingClientRect().top >= s[0].getBoundingClientRect().bottom - 1; })(),
        box: el?.querySelector(".knavery-welcome-onstart")?.textContent.trim() ?? "",
      };
      await foundry.applications.instances.get("knavery-welcome")?.close();
      return out;
    }, null, { label: "the welcome window read and closed" });
    ok(w.link.includes("creativecommons.org/licenses/by/4.0") && w.weight === "400" && w.style === "italic" && w.align === "center" && w.twoLines && !/rulebook/i.test(w.box),
      "the welcome window carries the Knave 1e licence, a centred italic notice and the new checkbox text", JSON.stringify(w));
  });

  /* ------------------------------------------------------------------ */
  await section("17. The Knave page: no failed career, the bottom band, HP and Wounds by + and −, the rail's Attack.", async () => {
    const r = await writeInPage(gm, async (pcId) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const pc = game.actors.get(pcId);
      await pc.update({ "system.generationEnabled": false, "system.hp.max": 3, "system.hp.value": 3, "system.wounds": 0 }, { knCreation: true });
      await pc.sheet.render({ force: true });
      await wait(900);
      const el = () => pc.sheet.element;
      const out = {
        // The third-career hack's key (added and removed 2026-11-13, before any release) is the Homebrew rule's since
        // 2026-12-23: what must be gone is the hack, so the setting must be that Boolean rule, off by default.
        hackGone: (() => {
          const s = game.settings.settings.get("base-knavery.failed-career");
          return !s || (s.type === Boolean && s.default === false && s.config === false);
        })(),
        failedLine: !!el().querySelector(".failed-career-line, .career-failed-band, [data-action=\"rollFailedCareer\"]"),
        band: [...el().querySelectorAll(".knavery-page-knave .knavery-band .band-label")].map((e) => e.textContent.trim()),
        xpBar: !!el().querySelector(".knavery-band .knavery-xp-bar"),
        coins: !!el().querySelector('.knavery-band input[name="system.coins"]'),
        levelInputOff: !!el().querySelector('input[name="system.level"]'),
        xpInputOff: !!el().querySelector('input[name="system.xp"]'),
        hpInput: !!el().querySelector('input[name="system.hp.value"]'),
        woundInput: !!el().querySelector('input[name="system.wounds"]'),
        healButton: !!el().querySelector("#heal-wound-button"),
      };
      const press = async (action) => { el().querySelector(`.knavery-page-knave [data-action="${action}"]`).click(); await wait(500); };
      out.upAtMax = !!el().querySelector('[data-action="hpUp"]')?.disabled;
      await press("hpDown"); await press("hpDown"); out.hpAfterTwoDown = pc.system.hp.value;
      await press("hpUp"); out.hpAfterUp = pc.system.hp.value;
      await press("hpDown"); await press("hpDown"); out.downAtZero = !!el().querySelector('[data-action="hpDown"]')?.disabled; out.hpZero = pc.system.hp.value;
      await press("addWound"); await press("addWound"); out.woundsTwo = pc.system.wounds;
      await press("healWound"); out.woundsOne = pc.system.wounds;
      await pc.update({ "system.generationEnabled": true });
      await wait(700);
      out.levelInputOn = !!el().querySelector('input[name="system.level"]');
      // The rail's Attack opens the window from the Inventory page.
      el().querySelector('nav.knavery-tab-rail button[data-tab="inventory"]').click();
      await wait(400);
      const railAttack = el().querySelector("nav.knavery-tab-rail .knavery-rail-attack");
      out.railAttack = !!railAttack && !railAttack.disabled;
      railAttack?.click();
      await wait(900);
      out.windowOpen = !!document.querySelector(".knavery-roll-prompt .kn-attack-weapons");
      for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DialogV2) await app.close();
      // The layout: Slots in the vitals, Level/XP/Coins in the abilities column, a half-width XP bar.
      el().querySelector('nav.knavery-tab-rail button[data-tab="knave"]').click();
      await wait(400);
      const left = el().querySelector(".knavery-page-knave .knavery-left");
      const bar = left?.querySelector(".knavery-band .knavery-xp-bar");
      out.slotsInVitals = !!el().querySelector(".knavery-vitals .knavery-slots-line");
      out.bandInLeft = !!left?.querySelector(".knavery-band");
      out.barShare = bar && left ? Math.round(100 * bar.getBoundingClientRect().width / left.getBoundingClientRect().width) : null;
      // Wounds: empty slots first, then the coin slot, then the lowest item, marked Unusable.
      await pc.deleteEmbeddedDocuments("Item", pc.items.filter((i) => i.type !== "career").map((i) => i.id));
      await pc.update({ "system.abilities.CON.value": 1, "system.coins": 500, "system.wounds": 0 }, { knCreation: true });
      // Rock 9 is a magic item, so a wounded row with a badge is measured too (a weapon would sort to the top).
      await pc.createEmbeddedDocuments("Item", Array.from({ length: 9 }, (_, i) => ({ name: `Probe Rock ${i + 1}`, type: "item", sort: (i + 1) * 1000, system: { slots: 1, quantity: 1, ...(i === 8 ? { kind: "magic" } : {}) } })));
      const marks = async (wounds) => {
        await pc.update({ "system.wounds": wounds });
        await wait(600);
        el().querySelector('nav.knavery-tab-rail button[data-tab="inventory"]').click();
        await wait(400);
        const inv = el().querySelector(".knavery-page-inventory");
        const all = [...inv.querySelectorAll(".knavery-items-list-row")];
        return {
          items: [...inv.querySelectorAll(".knavery-items-list-row.wounded-row:not(.gold-slot-row):not(.wound-slot-row) .knavery-item-title")].map((e) => e.textContent.trim()),
          // The broken heart's column (user, 2026-12-21, "Own column"): on every row while wounded, a heart on each
          // wounded slot, the Wound rows washed as the others, and every name at one left edge.
          hearts: all.filter((e) => e.querySelector(".kn-wound-mark .fa-heart-crack")).map((e) => e.querySelector(".knavery-slot-index")?.textContent.trim()).join(),
          column: `${all.filter((e) => e.querySelector(".kn-wound-mark")).length}/${all.length}`,
          washed: [...inv.querySelectorAll(".wound-slot-row")].every((e) => e.classList.contains("wounded-row")),
          lefts: [...new Set(all.map((e) => Math.round(e.querySelector(".knavery-item-title")?.getBoundingClientRect().left ?? -1)))],
          coin: inv.querySelectorAll(".gold-slot-row.wounded-row").length,
          tag: inv.querySelector(".wounded-tag")?.textContent.trim() ?? "",
          // A Wound row only for an empty wounded slot, numbered (user, 2026-12-21); the coin row numbered too.
          rows: [...inv.querySelectorAll(".wound-slot-row")].map((e) => `${e.dataset.slot}:${e.querySelector(".knavery-slot-index")?.textContent.trim()}`).join(),
          coinSlot: inv.querySelector(".gold-slot-row .knavery-slot-index")?.textContent.trim() ?? null,
        };
      };
      out.slotsMax = pc.system.slotsMax;
      out.noWound = await marks(0);
      out.oneWound = await marks(1);
      out.twoWounds = await marks(2);
      out.threeWounds = await marks(3);
      // A row whose tags wrap keeps them under its name, never under the slot number (the narrow sheet).
      {
        const rock9 = pc.items.find((i) => i.name === "Probe Rock 9");
        await rock9.update({ name: "Probe Rock 9 with a name long enough to wrap its tags", "system.broken": true });
        await wait(600);
        const row = el().querySelector(`.knavery-page-inventory [data-item-id="${rock9.id}"]`);
        const title = row?.querySelector(".knavery-item-title")?.getBoundingClientRect();
        const tags = [...(row?.querySelectorAll(".knavery-item-tag") ?? [])].map((t) => t.getBoundingClientRect());
        out.wrap = {
          title: title ? Math.round(title.left) : null,
          tagLeft: tags.length ? Math.round(Math.min(...tags.map((t) => t.left))) : null,
          tagRight: tags.length ? Math.round(Math.max(...tags.map((t) => t.right))) : null,
          rowRight: row ? Math.round(row.getBoundingClientRect().right) : null,
          wrapped: !!title && tags.some((t) => t.top >= title.bottom - 2),
        };
      }
      await pc.deleteEmbeddedDocuments("Item", pc.items.filter((i) => i.name.startsWith("Probe Rock")).map((i) => i.id));
      await pc.update({ "system.coins": 0, "system.abilities.CON.value": 0 }, { knCreation: true });
      await pc.update({ "system.wounds": 0, "system.hp.value": 3 });
      return out;
    }, ids.a, { label: "the Knave page's band, HP, wounds and rail tried" });
    ok(r.hackGone && !r.failedLine, "the failed-career hack is gone: no setting, no line, no die", JSON.stringify(r));
    ok(r.band.join() === "Level,XP,Coins" && r.xpBar && r.coins, "the bottom band holds Level, the XP bar and Coins", JSON.stringify(r.band));
    ok(!r.levelInputOff && !r.xpInputOff && r.levelInputOn, "Level and XP are text with Char Gen Mode off, fields with it on", JSON.stringify(r));
    ok(!r.hpInput && !r.woundInput && !r.healButton, "current HP and wounds are not fields; Heal Wound is the wounds' −", JSON.stringify(r));
    ok(r.upAtMax && r.hpAfterTwoDown === 1 && r.hpAfterUp === 2 && r.hpZero === 0 && r.downAtZero && r.woundsTwo === 2 && r.woundsOne === 1,
      "HP and Wounds step by + and −, stopping at max and at 0", JSON.stringify(r));
    ok(r.railAttack && r.windowOpen, "the rail's Attack opens the Attack window from the Inventory page", JSON.stringify(r));
    ok(r.slotsInVitals && r.bandInLeft && r.barShare !== null && r.barShare <= 55, "Slots sit in the vitals; Level, XP and Coins under the abilities, the XP bar half the column", JSON.stringify(r));
    // 11 slots: nine rocks (1-9), the coin slot (10), one empty (11).
    ok(r.slotsMax === 11 && r.oneWound.items.length === 0 && r.oneWound.coin === 0, "a wound goes into an empty slot first", JSON.stringify(r.oneWound));
    ok(r.twoWounds.items.length === 0 && r.twoWounds.coin === 1, "the next wound reaches the coin slot before any item", JSON.stringify(r.twoWounds));
    ok(r.threeWounds.items.join() === "Probe Rock 9" && r.threeWounds.tag === "Unusable", "then the lowest item, marked Unusable", JSON.stringify(r.threeWounds));
    const oneLeft = (m) => m?.lefts?.length === 1 && m.lefts[0] > 0;
    ok(r.noWound?.column === "0/10" && oneLeft(r.noWound)
      && r.oneWound.hearts === "11" && r.oneWound.column === "11/11" && r.oneWound.washed && oneLeft(r.oneWound)
      && r.twoWounds.hearts === "10,11" && r.twoWounds.column === "11/11" && oneLeft(r.twoWounds)
      && r.threeWounds.hearts === "9,10,11" && r.threeWounds.column === "11/11" && r.threeWounds.washed && oneLeft(r.threeWounds),
      "while wounded every row has the heart column, a broken heart on each wounded slot (the item, the coins, the Wound row), the Wound row washed red as the others, every name at one left edge; unwounded, no column",
      JSON.stringify({ none: r.noWound, one: r.oneWound, two: r.twoWounds, three: r.threeWounds }));
    ok(r.wrap?.wrapped && r.wrap.tagLeft >= r.wrap.title - 1 && r.wrap.tagRight <= r.wrap.rowRight + 1,
      "a row whose tags wrap keeps them under its name, inside the row, never under the slot number", JSON.stringify(r.wrap));
    ok(r.oneWound.rows === "11:11" && r.twoWounds.rows === "11:11" && r.threeWounds.rows === "11:11" && r.threeWounds.coinSlot === "10",
      "a wound gets a row of its own, numbered, only in the empty slot it fills (11); on the coins (10) or an item (9) it adds no row, the coin row numbered too",
      JSON.stringify({ one: r.oneWound, two: r.twoWounds, three: r.threeWounds }));
  });

  /* ------------------------------------------------------------------ */
  await section("18. Random rolls by default; a blank sheet built by the rules; the Attack window's Target; the header.", async () => {
    // Random creation, as the GM: the builder opens rolled; the dice decide unless "Place the 3 ability points
    // myself" is ticked, and Create writes exactly what the window shows (2026-12-22).
    gm.evaluate(() => { game.knavery.createCharacterInteractive(); });
    await gm.waitForSelector('.knavery-create-chooser button[data-action="builder"]', { timeout: T(15000) });
    const gmTiles = await gm.evaluate(() => [...document.querySelectorAll(".knavery-create-chooser .form-footer button")].map((b) => b.dataset.action));
    await gm.locator('.knavery-create-chooser button[data-action="builder"]').click();
    await gm.waitForSelector(".knavery-builder .kn-builder-foot", { timeout: T(15000) });
    const placeBox = await gm.locator('.knavery-builder input[name="place"]').isChecked().catch(() => null);
    const shown = await gm.evaluate(() => {
      const el = document.querySelector(".knavery-builder");
      return {
        blank: !!el.querySelector('button[data-action="blank"]'),
        values: [...el.querySelectorAll(".kn-b-ab-val")].map((x) => Number(x.textContent)),
      };
    });
    await gm.locator('.knavery-builder input[name="first-name"]').fill("Probe");
    await gm.locator('.knavery-builder input[name="last-name"]').fill("Rolled");
    await gm.locator('.knavery-builder button[data-action="create"]').click();
    await gm.waitForFunction(() => game.actors.getName("Probe Rolled")?.items.size > 0, null, { timeout: T(30000) }).catch(() => {});
    const rolled = await gm.evaluate((values) => {
      const a = game.actors.getName("Probe Rolled");
      return {
        made: !!a, builderGone: !document.querySelector(".knavery-builder"),
        matches: a ? Object.values(a._source.system.abilities).every((x, i) => x.value === values[i]) : null,
        total: a ? Object.values(a._source.system.abilities).reduce((n, x) => n + x.value, 0) : null, level: a?.system.level,
      };
    }, shown.values);
    await closeDialogs();
    // Creation ends by leaving Char Gen Mode and opening the sheet: wait for both, then close it, so it does not
    // open later on top of the next sheet this section measures.
    await gm.waitForFunction(() => { const a = game.actors.getName("Probe Rolled"); return a?.system.generationEnabled === false && a.sheet.rendered; },
      null, { timeout: T(15000) }).catch(() => {});
    await writeInPage(gm, () => game.actors.getName("Probe Rolled")?.sheet.close(), null, { label: "the rolled character's sheet closed" });
    ok(placeBox === false && !shown.blank && JSON.stringify(gmTiles) === JSON.stringify(["roll", "builder", "blank"])
      && rolled.made && rolled.builderGone && rolled.matches && (rolled.level > 1 || rolled.total === 3),
      "the GM's chooser offers all three ways in; the builder rolls the abilities (3d6) and Create writes what it showed",
      JSON.stringify({ placeBox, tiles: gmTiles, blank: shown.blank, values: shown.values, ...rolled }));

    const r = await writeInPage(gm, async (sys) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const { createCharacter } = await import(`${sys}/character-generator.js`);
      const pc = await createCharacter({ mode: "blank", name: "Probe Blank Build" });
      await wait(1200);
      const el = () => pc.sheet.element;
      const out = { img: pc.img, gen: pc.system.generationEnabled, careers0: pc.items.filter((i) => i.type === "career").length };
      // A made character leaves Char Gen Mode (user, 2026-12-12); the GM turns it on to build by hand.
      await pc.update({ "system.generationEnabled": true });
      await wait(900);
      // The portrait die is not hidden under the list button.
      const die = el().querySelector(".portrait-roll");
      if (die) {
        const b = die.getBoundingClientRect();
        out.dieOnTop = !!document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)?.closest(".portrait-roll");
      }
      // Abilities: 3 points at level 1, so 24 typed into STR leaves 3, and nothing is left for DEX.
      const type = async (k, v) => {
        const input = el().querySelector(`input[name="system.abilities.${k}.value"]`);
        input.value = String(v);
        input.dispatchEvent(new Event("change", { bubbles: true }));
        await wait(900);
      };
      await type("STR", 24);
      out.str = pc._source.system.abilities.STR.value;
      out.strField = el().querySelector('input[name="system.abilities.STR.value"]').value;
      await type("DEX", 1);
      out.dex = pc._source.system.abilities.DEX.value;
      out.counter = el().querySelector(".knavery-ability-points")?.textContent.trim() ?? "";
      // Moving a point: STR 2 frees one for DEX.
      await type("STR", 2);
      await type("DEX", 1);
      out.moved = [pc._source.system.abilities.STR.value, pc._source.system.abilities.DEX.value];
      // HP, coins and two different careers from the sheet's dice.
      el().querySelector('[data-action="rollHp"]')?.click();
      await wait(1200);
      out.hp = [pc.system.hp.value, pc.system.hp.max];
      el().querySelector('[data-action="rollCoins"]')?.click();
      await wait(1200);
      out.coins = pc.system.coins;
      for (let i = 0; i < 2; i++) {
        el().querySelector('.knavery-head [data-action="rollCareer"]')?.click();
        await wait(1800);
      }
      const careers = pc.items.filter((i) => i.type === "career");
      out.careers = careers.map((c) => c.name);
      out.careerImg = careers[0]?.img ?? "";
      out.slotAfter = !!el().querySelector(".knavery-head .career-slot");
      // The header: ⋮ and close inside the window, Pop Out and Print as icons.
      const win = el().getBoundingClientRect();
      const close = el().querySelector('.window-header button[data-action="close"]')?.getBoundingClientRect();
      const dots = el().querySelector('.window-header button[data-action="toggleControls"]')?.getBoundingClientRect();
      out.closeInside = !!close && close.right <= win.right + 1 && close.width > 10;
      out.dotsInside = !!dots && dots.right <= win.right + 1 && dots.width > 10;
      out.printText = el().querySelector('.window-header button[data-action="printSheet"]')?.textContent.trim() ?? null;
      // The Description page: a rule above the Biography.
      out.bioRule = getComputedStyle(el().querySelector(".knavery-bio")).borderTopStyle;
      return { id: pc.id, ...out };
    }, SYS, { label: "the blank sheet built by hand" });
    await gm.screenshot({ path: `${SHOTS}/chargen-blank-build.png` });
    ok(r.img === "icons/svg/mystery-man.svg" && r.gen === false && r.careers0 === 0, "a Blank Sheet starts with Foundry's blank portrait, Char Gen Mode off, with no careers", JSON.stringify(r));
    ok(r.dieOnTop === true, "the portrait's die is visible beside the list button, not under it", JSON.stringify(r));
    ok(r.str === 3 && r.strField === "3" && r.dex === 0 && /3 \/ 3/.test(r.counter), "24 typed into STR at level 1 leaves 3, with nothing left for DEX; the counter reads 3 / 3", JSON.stringify(r));
    ok(r.moved[0] === 2 && r.moved[1] === 1, "lowering STR frees a point for DEX", JSON.stringify(r.moved));
    ok(r.hp[1] >= 1 && r.hp[1] <= 6 && r.hp[0] === r.hp[1], "Roll HP sets max HP from 1d6, and HP to it", JSON.stringify(r.hp));
    ok(r.coins >= 30 && r.coins <= 180 && r.coins % 10 === 0, "Roll Coins gives 3d6 × 10", String(r.coins));
    ok(r.careers.length === 2 && r.careers[0] !== r.careers[1] && !r.slotAfter, "two career rolls give two different careers, then the slot closes", JSON.stringify(r));
    ok(r.careerImg.endsWith("/icons/career.svg"), "a rolled career carries the scroll icon", r.careerImg);
    ok(r.closeInside && r.dotsInside && r.printText === "", "the narrow header keeps ⋮ and close inside the window; Print is an icon", JSON.stringify(r));
    ok(r.bioRule === "solid", "a rule above the Biography", r.bioRule);

    // The Attack window: "Straight Roll", and a Target list on a scene with tokens.
    const t = await writeInPage(gm, async (pcId) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const before = canvas.scene?.id ?? null;
      const pc = game.actors.get(pcId);
      const bob = game.actors.getName("Probe Bob PC");
      const gob = await Actor.create({ name: "Probe Goblin", type: "npc", system: { role: "monster" } });
      const scene = await Scene.create({ name: "Probe Scene", width: 1000, height: 1000, grid: { size: 100 } });
      await scene.view();
      for (let i = 0; i < 40 && !(canvas.ready && canvas.scene?.id === scene.id); i++) await wait(250);
      const out = { canvas: canvas.ready && canvas.scene?.id === scene.id, before };
      const tok = async (a, x) => (await a.getTokenDocument({ x, y: 100 })).toObject();
      await scene.createEmbeddedDocuments("Token", [await tok(pc, 100), await tok(bob, 300), await tok(gob, 500)]);
      await wait(1500);
      pc.sheet.render(true);
      await wait(900);
      pc.sheet.element.querySelector("#attack-button").click();
      await wait(1200);
      const dlg = document.querySelector(".knavery-roll-prompt");
      const select = dlg?.querySelector('select[name="target"]');
      const sBtn = dlg?.querySelector('footer button[data-action="normal"]');
      out.straight = sBtn ? sBtn.textContent.replace(sBtn.querySelector(".kn-edge-sub")?.textContent ?? "", "").trim() : "";
      out.options = select ? [...select.options].map((o) => ({ name: o.textContent.trim(), pc: !!o.dataset.pc, hidden: o.hidden })) : null;
      out.hideBox = dlg?.querySelector('input[name="hidePcs"]')?.checked ?? null;
      const gobOpt = select ? [...select.options].find((o) => o.textContent.trim() === "Probe Goblin") : null;
      if (gobOpt) select.value = gobOpt.value;
      dlg?.querySelector('footer button[data-action="normal"]')?.click();
      await wait(1500);
      const card = game.messages.contents.at(-1);
      out.cardTarget = card?.content.includes("Probe Goblin") ?? false;
      out.cardHitMiss = /Hit|Miss/.test(card?.content ?? "");
      out.targeted = [...game.user.targets].map((x) => x.document.name);
      canvas.tokens.setTargets([], { mode: "replace" });
      if (before) await game.scenes.get(before)?.view();
      await scene.delete();
      await gob.delete();
      return out;
    }, r.id, { label: "the Attack window's Target on a probe scene" });
    const names = (t.options ?? []).map((o) => o.name);
    const bobOpt = (t.options ?? []).find((o) => o.name === "Probe Bob PC");
    ok(t.straight === "Straight Roll", "the middle button reads Straight Roll", t.straight);
    ok(t.canvas && names[0] === "No target" && names.includes("Probe Goblin") && !names.includes("Probe Blank Build"),
      "the Attack window lists the tokens on the scene, never the attacker's own", JSON.stringify(t));
    ok(t.hideBox === true && bobOpt?.pc && bobOpt.hidden, "\"Hide other player characters\" is ticked by default and hides them", JSON.stringify(t.options));
    ok(t.cardTarget && t.cardHitMiss && t.targeted.join() === "Probe Goblin", "the chosen target is targeted and the card says hit or miss", JSON.stringify(t));
  });

  /* ------------------------------------------------------------------ */
  await section("19. Rest by the book; a red Attack and Apply; a teal HP bar; compact attack cards.", async () => {
    const r = await writeInPage(gm, async (pcId) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const pc = game.actors.get(pcId);
      for (const i of pc.items.contents) await i.delete();
      await pc.update({ "system.generationEnabled": false, "system.hp.max": 5, "system.hp.value": 5, "system.wounds": 0, "system.coins": 0 }, { knCreation: true });
      await pc.createEmbeddedDocuments("Item", [
        { name: "Probe Sword", type: "weapon", system: { damage: "d6", attackType: "melee", equipped: true } },
        { name: "Probe Tome", type: "spellbook", system: { castToday: true } },
      ]);
      await pc.sheet.render({ force: true });
      await wait(900);
      const el = () => pc.sheet.element;
      const out = {};
      // Colours: the full HP bar is teal; Attack is red.
      const rgb = (s) => (s.match(/[\d.]+/g) ?? []).map(Number);
      const [hr, hg, hb] = rgb(getComputedStyle(el().querySelector(".hp-bar .knavery-bar-fill")).backgroundColor);
      out.hpFill = getComputedStyle(el().querySelector(".hp-bar .knavery-bar-fill")).backgroundColor;
      out.hpTeal = hb > hr && hg > hr;
      const [ar, ag, ab] = rgb(getComputedStyle(el().querySelector("#attack-button")).backgroundColor);
      out.attackBg = getComputedStyle(el().querySelector("#attack-button")).backgroundColor;
      // The button keeps core chrome; only its splat is red (user, 2026-11-14).
      const [sr, sg, sb] = rgb(getComputedStyle(el().querySelector("#attack-button i.fa-burst")).color);
      out.attackRed = !(ar > 150 && ag < 80 && ab < 80) && sr > 150 && sg < 80 && sb < 80;
      out.restIcon = el().querySelector("#rest-button i")?.className ?? "";
      // Rest without a meal: no HP, no wound, but spellbooks ready.
      await pc.update({ "system.hp.value": 1, "system.wounds": 2 });
      await wait(400);
      const rest = async (boxes) => {
        el().querySelector("#rest-button").click();
        await wait(900);
        const dlg = document.querySelector(".knavery-rest");
        const f = dlg?.querySelector("form")?.elements;
        if (!f) return false;
        for (const [k, v] of Object.entries(boxes)) {
          if (f[k].checked !== v) { f[k].checked = v; f[k].dispatchEvent(new Event("change", { bubbles: true })); }
        }
        dlg.querySelector('footer button[data-action="rest"]').click();
        await wait(1200);
        return true;
      };
      out.window = await rest({ ate: false });
      out.noMeal = { hp: pc.system.hp.value, wounds: pc.system.wounds, book: pc.items.getName("Probe Tome").system.castToday };
      await rest({ slept: true, ate: true, haven: true });
      out.full = { hp: pc.system.hp.value, wounds: pc.system.wounds };
      out.restCard = game.messages.contents.at(-1)?.content ?? "";
      // An attack with damage: compact rows, a big Hit/Miss, a small Damage label, a red Apply.
      const target = await Actor.create({ name: "Probe Dummy", type: "npc", system: { role: "monster" } });
      const scene = canvas.ready ? canvas.scene : null;
      const { rollAttack } = await import("/systems/base-knavery/module/rolls.js");
      let tok = null;
      if (scene) {
        [tok] = await scene.createEmbeddedDocuments("Token", [(await target.getTokenDocument({ x: 0, y: 0 })).toObject()]);
        await wait(800);
        canvas.tokens.setTargets([tok.id], { mode: "replace" });
      }
      const attack = async () => {
        const p = rollAttack(pc, pc.items.getName("Probe Sword"));
        await wait(900);
        const dlg = document.querySelector(".knavery-roll-prompt");
        const dmg = dlg?.querySelector('input[name="rollDamage"]');
        if (dmg) dmg.checked = true;
        dlg?.querySelector('footer button[data-action="normal"]')?.click();
        await p;
        await wait(1200);
        return [...document.querySelectorAll("#chat .chat-message .knavery-roll-card.kind-attack")].at(-1);
      };
      // With a target: the Hit/Miss badge.
      let card = tok ? await attack() : null;
      const badge = card?.querySelector(".card-targets li strong");
      out.badgePx = badge ? parseFloat(getComputedStyle(badge).fontSize) : null;
      // No target: every attack "hits", so damage is always rolled.
      canvas.tokens?.setTargets([], { mode: "replace" });
      card = await attack();
      const row = card?.querySelector(".dice-result");
      const fTop = row?.querySelector(".dice-formula")?.getBoundingClientRect().top;
      const tTop = row?.querySelector(".dice-total")?.getBoundingClientRect().top;
      out.sameRow = fTop !== undefined && tTop !== undefined && Math.abs(fTop - tTop) < 8;
      const label = card?.querySelector(".card-damage-label");
      out.damagePx = label ? parseFloat(getComputedStyle(label).fontSize) : null;
      out.hasDamage = !!card?.querySelector(".card-damage");
      const apply = card?.querySelector('[data-kn-apply="normal"]');
      const [pr, pg, pb] = apply ? rgb(getComputedStyle(apply.querySelector("i")).color) : [0, 0, 0];
      out.applyRed = pr > 130 && pg < 60 && pb < 60;
      card?.scrollIntoView();
      if (tok) await tok.delete();
      canvas.tokens?.setTargets([], { mode: "replace" });
      await target.delete();
      return out;
    }, ids.a, { label: "rest and attack cards on Alice's sheet" });
    await gm.screenshot({ path: `${SHOTS}/chargen-cards-sheet.png` });
    ok(r.hpTeal && r.attackRed && r.restIcon.includes("fa-campfire"), "a full HP bar is teal, Attack's splat is red (not the button), Rest is a campfire", JSON.stringify(r));
    ok(r.window && r.noMeal.hp === 1 && r.noMeal.wounds === 2 && r.noMeal.book === false,
      "a rest without a meal restores no HP and heals no wound, but readies the spellbooks", JSON.stringify(r.noMeal));
    ok(r.full.hp === 5 && r.full.wounds === 1 && /One wound heals/.test(r.restCard), "sleep, a meal and a safe haven: full HP, one wound heals, and a card says so", JSON.stringify(r.full));
    ok(r.sameRow, "an attack card shows each roll's formula and total on one row", JSON.stringify(r));
    ok(r.badgePx === null || r.badgePx >= 14, "Hit or Miss is a big badge", String(r.badgePx));
    ok(r.hasDamage && r.damagePx <= 14 && r.applyRed, "Damage is a small label on its row, and Apply's splat is red", JSON.stringify(r));
  });

  /* ------------------------------------------------------------------ */
  await section("20. Labels that fit; the chooser's blank sheet for the GM; Create NPC; spell items; item order; rations per slot.", async () => {
    // The builder, as the GM: the two name fields, no Blank Sheet left in the footer (the chooser has it).
    gm.evaluate(() => { game.knavery.createCharacterInteractive(); });
    await gm.waitForSelector('.knavery-create-chooser button[data-action="builder"]', { timeout: T(15000) });
    await gm.locator('.knavery-create-chooser button[data-action="builder"]').click();
    await gm.waitForSelector(".knavery-builder .kn-builder-foot", { timeout: T(15000) });
    const win = await gm.evaluate(() => {
      const el = document.querySelector(".knavery-builder");
      return {
        label: el.querySelector('label[for="kn-b-first-name"]')?.textContent.trim() ?? "",
        blank: !!el.querySelector('button[data-action="blank"]'),
      };
    });
    await gm.screenshot({ path: `${SHOTS}/chargen-create-window.png` });
    await closeDialogs();
    // Use blank sheet, from the chooser (user, 2026-12-22): an empty knave at once, no name asked.
    const beforeIds = await gm.evaluate(() => game.actors.map((a) => a.id));
    gm.evaluate(() => { game.knavery.createCharacterInteractive(); });
    await gm.waitForSelector('.knavery-create-chooser button[data-action="blank"]', { timeout: T(15000) });
    await gm.locator('.knavery-create-chooser button[data-action="blank"]').click();
    await gm.waitForFunction((ids) => game.actors.some((a) => !ids.includes(a.id) && a.type === "character" && a.system.generationEnabled === false)
      && !document.querySelector(".knavery-builder"), beforeIds, { timeout: T(20000) });
    const blankMade = await writeInPage(gm, async (ids) => {
      const a = game.actors.find((x) => !ids.includes(x.id) && x.type === "character");
      const out = { items: a.items.size, gen: a.system.generationEnabled, traits: Object.values(a._source.system.traits ?? {}).filter(Boolean).length };
      await a.update({ name: "Probe Blank Tile" }, { knNoLog: true });
      await a.sheet?.close();
      return out;
    }, beforeIds, { label: "the blank knave checked and renamed" });
    await closeDialogs();
    ok(win.label === "Forename" && !win.blank,
      "the builder's name is labelled Forename and Surname fields, and its footer no longer carries Blank Sheet", JSON.stringify(win));
    ok(blankMade.items === 0 && blankMade.gen === false && blankMade.traits > 0,
      "Use blank sheet from the chooser: an empty sheet, traits rolled, Char Gen Mode off", JSON.stringify(blankMade));
    alice.evaluate(() => { game.knavery.createCharacterInteractive(); });
    await alice.waitForSelector(".knavery-create-chooser .form-footer button", { timeout: T(15000) });
    const aliceBlank = await alice.evaluate(() => !!document.querySelector('.knavery-create-chooser .form-footer button[data-action="blank"]'));
    await closeDialogs();
    ok(!aliceBlank, "a player's chooser has no blank sheet", String(aliceBlank));

    // Create NPC in two steps (user, 2026-12-13): the kinds alone, then the kind's own window; Back returns.
    gm.evaluate(() => { game.knavery.createNpcInteractive(); });
    await gm.waitForSelector(".knavery-create-npc .form-footer", { timeout: T(10000) });
    const stepOne = () => gm.evaluate(() => {
      const root = document.querySelector(".knavery-create-npc");
      return {
        tiles: [...(root?.querySelectorAll(".form-footer button") ?? [])].map((b) => b.dataset.action),
        fields: root?.querySelectorAll("input, select").length ?? -1,
        prompt: root?.querySelector(".kn-npc-prompt")?.textContent.trim() ?? null, wantPrompt: game.i18n.localize("KNAVERY.Npc.WhatKind"),
      };
    });
    const npcWin = await stepOne();
    await gm.screenshot({ path: `${SHOTS}/chargen-create-npc.png` });
    await gm.locator('.knavery-create-npc .form-footer button[data-action="monster"]').click();
    await gm.waitForSelector('.knavery-npc-step select[name="monster"]', { timeout: T(10000) }).catch(() => {});
    // A closed window fades out before it leaves the page.
    await gm.waitForFunction(() => !document.querySelector(".knavery-create-npc"), null, { timeout: T(5000) }).catch(() => {});
    npcWin.step2 = await gm.evaluate(() => {
      const root = document.querySelector(".knavery-npc-step");
      const app = [...foundry.applications.instances.values()].find((x) => x.element === root);
      const names = [...(root?.querySelectorAll("[name]") ?? [])].map((e) => e.name);
      return {
        open: !!root, stepOneGone: !document.querySelector(".knavery-create-npc"), title: app?.title ?? null,
        wantTitle: game.i18n.format("KNAVERY.Npc.CreateKind", { kind: game.i18n.localize("KNAVERY.Npc.Kind.monster") }),
        first: names[0] ?? null, monsters: root?.querySelectorAll('select[name="monster"] option').length ?? 0,
        others: ["hireling", "carrier"].filter((n) => names.includes(n)),
        assign: root?.querySelector(".kn-npc-assign label")?.textContent.trim() ?? null, wantAssign: game.i18n.localize("KNAVERY.Npc.AssignedTo"),
        noOne: root?.querySelector('select[name="assignedTo"] option')?.textContent.trim() ?? null,
        buttons: [...(root?.querySelectorAll(".form-footer button") ?? [])].map((b) => b.dataset.action),
        // Enter in a field creates: Back is a plain button, so Create is the form's first submit (review #4).
        backType: root?.querySelector('.form-footer button[data-action="back"]')?.getAttribute("type") ?? null,
      };
    });
    await gm.screenshot({ path: `${SHOTS}/chargen-create-npc-step2.png` });
    await gm.locator('.knavery-npc-step .form-footer button[data-action="back"]').click().catch(() => {});
    await gm.waitForSelector(".knavery-create-npc .form-footer", { timeout: T(10000) }).catch(() => {});
    await gm.waitForFunction(() => !document.querySelector(".knavery-npc-step"), null, { timeout: T(5000) }).catch(() => {});
    npcWin.back = await stepOne();
    npcWin.back.stepTwoGone = await gm.evaluate(() => !document.querySelector(".knavery-npc-step"));
    await closeDialogs();
    ok(npcWin.tiles.join() === "monster,person,hireling,companion,transport" && npcWin.fields === 0 && npcWin.prompt === npcWin.wantPrompt,
      "Create NPC opens on the five kinds alone (Monster, Person, Hireling, Companion, Animal or vehicle) under \"What kind of NPC?\", no fields", JSON.stringify(npcWin));
    const s2 = npcWin.step2 ?? {};
    ok(s2.open && s2.stepOneGone && s2.title === s2.wantTitle && s2.first === "name" && s2.monsters > 10 && !s2.others.length
      && s2.assign === s2.wantAssign && s2.buttons?.join() === "back,create",
    "pressing Monster opens \"Create NPC: Monster\": the name first, the bestiary listed, no hireling or animal fields, Assigned to, Back and Create", JSON.stringify(s2));
    ok(npcWin.back?.tiles?.length === 5 && npcWin.back.stepTwoGone, "Back returns to the five kinds", JSON.stringify(npcWin.back));
    ok(s2.backType === "button", "step 2's Back is a plain button, so Enter in its fields creates the NPC instead of going back", JSON.stringify({ backType: s2.backType }));
    const npc = await writeInPage(gm, async () => {
      // With the change log on, Create NPC still posts no change-log card (generation passes knNoLog).
      const keepLog = game.settings.get("base-knavery", "change-log");
      await game.settings.set("base-knavery", "change-log", true);
      const pack = game.packs.get("base-knavery.monsters");
      const first = [...(await pack.getIndex())][0];
      const src = await pack.getDocument(first._id);
      const mon = await game.knavery.createNpc({ kind: "monster", name: "Probe Monster", monster: first._id, hp: "roll" });
      const person = await game.knavery.createNpc({ kind: "person", name: "Probe Person" });
      const merc = await game.knavery.createNpc({ kind: "hireling", name: "Probe Merc", hireling: "mercenary" });
      // A person with no name: a rolled name (on the token too), traits, and a portrait with its token.
      const rolled = await game.knavery.createNpc({ kind: "person" });
      for (const app of [...foundry.applications.instances.values()]) {
        if ((app.document?.name?.startsWith("Probe ") || app.document?.id === rolled?.id) && app.document.type === "npc") await app.close();
      }
      const { galleryOn, pairedTokenFor } = await import("/systems/base-knavery/module/art.js");
      const traitsSet = (a) => Object.values(a.system.traits ?? {}).filter((v) => String(v ?? "").trim()).length;
      const out = {
        level: src.system.level, monHp: mon.system.hp.max, monItems: mon.items.size, srcItems: src.items.size,
        person: { role: person.system.role, ac: person.system.ac, hp: person.system.hp.max, traits: traitsSet(person) },
        merc: { role: merc.system.role, ac: merc.system.ac, wage: merc.system.wage, dmg: merc.items.find((i) => i.type === "weapon")?.system.damage,
          friendly: merc.prototypeToken.disposition === CONST.TOKEN_DISPOSITIONS.FRIENDLY },
        rolled: {
          name: rolled?.name, label: game.i18n.localize("KNAVERY.Npc.Kind.person"), token: rolled?.prototypeToken.name, traits: rolled ? traitsSet(rolled) : 0,
          art: ["shipped", "lydia", "tlomdev"].some((id) => galleryOn(id)), img: rolled?.img, texture: rolled?.prototypeToken.texture.src,
          paired: rolled ? ((await pairedTokenFor(rolled.img)) ?? rolled.img) : null,
        },
        ids: [mon.id, person.id, merc.id, rolled?.id].filter(Boolean), rolledId: rolled?.id ?? null, keepLog,
      };
      return out;
    }, null, { label: "the NPCs made by Create NPC" });
    ok(npc.monHp >= Math.max(1, npc.level) && npc.monHp <= Math.max(1, 8 * npc.level) && npc.monItems === npc.srcItems,
      "a bestiary monster arrives with its attacks and HP rolled as level d8s", JSON.stringify(npc));
    ok(npc.person.role === "npc" && npc.person.ac === 11 && npc.person.hp === 3, "a person met on the road: AC 11, HP 3", JSON.stringify(npc.person));
    ok(npc.merc.role === "hireling" && npc.merc.ac === 15 && npc.merc.wage === 600 && npc.merc.dmg === "d6" && npc.merc.friendly,
      "a mercenary: AC 15, 600c a month, a d6 weapon, friendly", JSON.stringify(npc.merc));
    ok(npc.rolled.name && npc.rolled.name !== npc.rolled.label && npc.rolled.token === npc.rolled.name && npc.rolled.traits > 0,
      "a person made with no name gets a rolled name, on its token too, and rolled traits", JSON.stringify(npc.rolled));
    ok(!npc.rolled.art || (npc.rolled.img && !npc.rolled.img.endsWith("/icons/monster.svg") && npc.rolled.texture === npc.rolled.paired),
      "with a gallery on, that person gets a portrait and its paired token", JSON.stringify(npc.rolled));
    await gm.waitForTimeout(T(2500));
    const npcLogs = await writeInPage(gm, async ({ ids, rolledId, keepLog }) => {
      const cards = game.messages.filter((m) => m.getFlag("base-knavery", "changeLog") && ids.includes(m.speaker?.actor)).length;
      await game.settings.set("base-knavery", "change-log", keepLog);
      // The unnamed person is not called "Probe …", so the final clean-up would miss it.
      if (rolledId) await game.actors.get(rolledId)?.delete();
      return cards;
    }, npc, { label: "the change log restored and the rolled person deleted" });
    ok(npcLogs === 0, "Create NPC posts no change-log card for the NPCs it makes", `posted ${npcLogs}`);

    // Spell items: a spellbook and a scroll for each row, linked; an edited item is kept on a rebuild.
    const spells = await writeInPage(gm, async () => {
      const { writeSpellItems, SPELL_PACK } = await import("/systems/base-knavery/module/rulebook-import.js");
      const had = !!game.packs.get(`world.${SPELL_PACK}`);
      const table = await RollTable.create({
        name: "Probe Spell Table", formula: "1d2",
        results: [
          { type: "text", name: "Probe Spark", description: "<p>A spark.</p>", range: [1, 1], weight: 1 },
          { type: "text", name: "Probe Mist", description: "<p>A mist.</p>", range: [2, 2], weight: 1 },
        ],
      });
      const first = await writeSpellItems(table);
      const pack = game.packs.get(`world.${SPELL_PACK}`);
      const mine = async () => (await pack.getDocuments()).filter((d) => ["Probe Spark", "Probe Mist"].includes(d.flags?.["base-knavery"]?.rulebookSpell?.spell));
      let docs = await mine();
      const out = {
        first, books: docs.filter((d) => !d.system.scroll).length, scrolls: docs.filter((d) => d.system.scroll).length,
        described: docs.every((d) => d.system.description.includes("A ")),
        linked: table.results.contents.every((r) => r.documentUuid && docs.some((d) => d.uuid === r.documentUuid && !d.system.scroll)),
      };
      const spark = docs.find((d) => d.name === "Probe Spark");
      await spark.update({ "system.description": "<p>My own spark.</p>" });
      out.second = await writeSpellItems(table);
      docs = await mine();
      out.keptEdit = docs.find((d) => d.name === "Probe Spark")?.system.description.includes("My own");
      for (const d of docs) await d.delete();
      await table.delete();
      // Deleted from here once the players' pages have it (dropProbePack).
      out.drop = had ? null : pack.collection;
      return out;
    }, null, { label: "the spell items written and rebuilt" });
    await dropProbePack(spells.drop);
    ok(spells.books === 2 && spells.scrolls === 2 && spells.described && spells.linked,
      "a spellbook and a scroll for each Spells row, in the world compendium, with the effect, and the rows linked to the books", JSON.stringify(spells));
    ok(spells.second?.kept === 1 && spells.keptEdit, "a rebuild keeps a spell item the GM edited", JSON.stringify(spells));

    // Item order and rations, on Alice's character.
    const inv = await writeInPage(gm, async (pcId) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const pc = game.actors.get(pcId);
      for (const i of pc.items.contents) await i.delete();
      const add = (data) => pc.createEmbeddedDocuments("Item", [data]);
      await add({ name: "Probe Torch", type: "item", system: { slots: 1 } });
      await add({ name: "Probe Sword", type: "weapon", system: { damage: "d6", attackType: "melee" } });
      await add({ name: "Probe Mail", type: "armor", system: { points: 1 } });
      await add({ name: "Probe Rope", type: "item", system: { slots: 1 } });
      const order = () => pc.inventory.map((i) => i.name).join();
      const out = { first: order() };
      // An old sheet: every sort 0. A new weapon still lands under the last weapon.
      await pc.updateEmbeddedDocuments("Item", pc.items.map((i) => ({ _id: i.id, sort: 0 })));
      const before = pc.inventory.map((i) => i.name);
      await add({ name: "Probe Axe", type: "weapon", system: { damage: "d6", attackType: "melee" } });
      const after = pc.inventory.map((i) => i.name);
      out.axeAfter = after[after.indexOf("Probe Axe") - 1];
      out.lastWeaponBefore = [...before].reverse().find((n) => ["Probe Sword"].includes(n));
      // Rations per slot.
      const { slotsForItem } = await import("/systems/base-knavery/module/documents/actor.js");
      await game.settings.set("base-knavery", "rations-per-slot", 3);
      const [r3] = await add({ name: "Rations", type: "item", system: { slots: 1, quantity: 3 } });
      out.three = slotsForItem(r3);
      await r3.update({ "system.quantity": 4 });
      out.four = slotsForItem(r3);
      await game.settings.set("base-knavery", "rations-per-slot", 1);
      await r3.update({ "system.quantity": 2 });
      out.twoAtOne = slotsForItem(r3);
      // The Inventory footer.
      await pc.sheet.render({ force: true });
      await wait(900);
      out.hint = pc.sheet.element.querySelector(".knavery-reorder-hint")?.textContent.trim() ?? "";
      await pc.sheet.close();
      for (const i of pc.items.contents) await i.delete();
      return out;
    }, ids.a, { label: "item order and rations per slot" });
    ok(inv.first === "Probe Sword,Probe Mail,Probe Torch,Probe Rope", "a new weapon and armor go to the top, other gear to the bottom", inv.first);
    ok(inv.axeAfter === "Probe Sword", "on a sheet whose items all sort 0, a new weapon still lands under the last weapon", JSON.stringify(inv));
    ok(inv.three === 1 && inv.four === 2 && inv.twoAtOne === 2, "rations per slot: 3 to a slot fills 1 then 2; at 1 a slot, 2 rations fill 2", JSON.stringify(inv));
    ok(/wounded and marked unusable or damaged first/.test(inv.hint), "the Inventory footer's new sentence", inv.hint);
  });

  /* ------------------------------------------------------------------ */
  await section("21. Review #2: effects apply once; GM notes held by the server; career drops gated; hidden names; spell digest; initiative turns.", async () => {
    // A setting change re-prepares actors from their source: an Add effect counts once.
    const fx = await writeInPage(gm, async (pcId) => {
      const pc = game.actors.get(pcId);
      const [career] = await pc.createEmbeddedDocuments("Item", [{ name: "Probe Effect Career", type: "career" }], { knKeepSort: true });
      await career.createEmbeddedDocuments("ActiveEffect", [{
        name: "Probe +1 STR", transfer: true,
        changes: [{ key: "system.abilities.STR.value", mode: CONST.ACTIVE_EFFECT_MODES.ADD, value: "1" }],
      }]);
      const base = pc._source.system.abilities.STR.value;
      const before = pc.system.abilities.STR.value;
      await game.settings.set("base-knavery", "rations-per-slot", 3);
      await game.settings.set("base-knavery", "rations-per-slot", 1);
      const after = pc.system.abilities.STR.value;
      await career.delete();
      return { base, before, after };
    }, ids.a, { label: "a +1 STR effect across a setting change" });
    ok(fx.before === fx.base + 1 && fx.after === fx.before, "a setting change leaves a +1 STR effect at +1, not +2 or +3", JSON.stringify(fx));

    // GM notes: the server refuses a player's write (system.json gmOnlyFields).
    await writeInPage(gm, async (pcId) => game.actors.get(pcId).update({ "system.gmNotes": "<p>Probe secret</p>" }), ids.a, { label: "the GM's notes written" });
    const notes = await writeInPage(alice, async (pcId) => {
      try { await game.actors.get(pcId).update({ "system.gmNotes": "<p>Alice was here</p>" }, { knCreation: true }); return "accepted"; }
      catch (e) { return `refused: ${e.message}`; }
    }, ids.a, { label: "Alice's write to the GM's notes" });
    const kept = await gm.evaluate((pcId) => game.actors.get(pcId)._source.system.gmNotes, ids.a);
    ok(kept.includes("Probe secret") && !kept.includes("Alice"), "a player cannot overwrite the GM's notes, even past the sheet", `${notes} / ${kept}`);

    // A career dropped on the sheet: no third career.
    const careerId = await writeInPage(gm, async (pcId) => {
      const pc = game.actors.get(pcId);
      for (const i of pc.items.filter((x) => x.type === "career")) await i.delete();
      await pc.createEmbeddedDocuments("Item", [{ name: "Probe Career One", type: "career" }, { name: "Probe Career Two", type: "career" }]);
      const loose = await Item.create({ name: "Probe Career Three", type: "career", ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER } });
      return loose.id;
    }, ids.a, { label: "two careers and a loose third made" });
    const drop = await writeInPage(alice, async ({ pcId, careerId }) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const pc = game.actors.get(pcId);
      await pc.sheet.render({ force: true });
      await wait(700);
      await pc.sheet._onDropItem(new DragEvent("drop"), game.items.get(careerId));
      await wait(700);
      await pc.sheet.close();
      return pc.items.filter((i) => i.type === "career").map((i) => i.name);
    }, { pcId: ids.a, careerId }, { label: "a third career dropped on Alice's sheet" });
    await writeInPage(gm, async ({ pcId, careerId }) => {
      await game.items.get(careerId)?.delete();
      for (const i of game.actors.get(pcId).items.filter((x) => x.type === "career")) await i.delete();
    }, { pcId: ids.a, careerId }, { label: "the probe careers deleted" });
    ok(drop.length === 2 && !drop.includes("Probe Career Three"), "a career dropped on a sheet with two careers is refused", JSON.stringify(drop));

    // The Target list as a player: a name the GM hid reads "Unknown creature".
    const sceneInfo = await writeInPage(gm, async () => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const before = game.scenes.active?.id ?? null;
      const M = CONST.TOKEN_DISPLAY_MODES;
      const named = await Actor.create({ name: "Probe Named Goblin", type: "npc", system: { role: "monster" } });
      const secret = await Actor.create({ name: "Probe Secret Goblin", type: "npc", system: { role: "monster" } });
      // No token vision: Alice has no token here, and with vision on she would see none at all.
      const scene = await Scene.create({ name: "Probe Names Scene", width: 1000, height: 1000, grid: { size: 100 }, tokenVision: false });
      const tok = async (a, x, displayName) => ({ ...(await a.getTokenDocument({ x, y: 100 })).toObject(), displayName });
      await scene.createEmbeddedDocuments("Token", [await tok(named, 200, M.ALWAYS), await tok(secret, 400, M.NONE)]);
      await scene.activate();
      await wait(1000);
      return { before, scene: scene.id };
    }, null, { label: "the names scene made and activated" });
    const names = await writeInPage(alice, async ({ pcId, sceneId }) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      for (let i = 0; i < 60 && !(canvas.ready && canvas.scene?.id === sceneId); i++) await wait(250);
      await wait(800);
      const pc = game.actors.get(pcId);
      await pc.sheet.render({ force: true });
      await wait(900);
      pc.sheet.element.querySelector("#attack-button")?.click();
      await wait(1200);
      const dlg = document.querySelector(".knavery-roll-prompt");
      const opts = [...(dlg?.querySelectorAll('select[name="target"] option') ?? [])].map((o) => o.textContent.trim());
      const elIds = [...(dlg?.querySelectorAll(".dialog-content [id]") ?? [])].map((e) => e.id);
      // Sheets and dialogs only: closing core's chat log too would break every later message update here.
      for (const app of [...foundry.applications.instances.values()]) {
        if (app.document || app instanceof foundry.applications.api.DialogV2) await app.close();
      }
      return { opts, ids: elIds, canvas: canvas.scene?.id === sceneId };
    }, { pcId: ids.a, sceneId: sceneInfo.scene }, { label: "Alice's Target list on the names scene" });
    await writeInPage(gm, async ({ before, scene }) => {
      if (before) await game.scenes.get(before)?.activate();
      await game.scenes.get(scene)?.delete();
      for (const a of game.actors.filter((x) => ["Probe Named Goblin", "Probe Secret Goblin"].includes(x.name))) await a.delete();
    }, sceneInfo, { label: "the names scene removed" });
    ok(names.canvas && names.opts.includes("Probe Named Goblin") && names.opts.includes("Unknown creature") && !names.opts.includes("Probe Secret Goblin"),
      "a player's Target list shows the names the GM shows, and \"Unknown creature\" for a hidden one", JSON.stringify(names));
    ok(names.ids.length > 0 && names.ids.every((id) => !/^kn-[a-z-]+$/.test(id)), "the attack window's ids are its own (no fixed kn-... ids)", JSON.stringify(names.ids));

    // The Spells digest reads the stored rows: editing a linked spellbook leaves the table "unchanged".
    const dig = await writeInPage(gm, async () => {
      const { writeSpellItems, digest, SPELL_PACK } = await import("/systems/base-knavery/module/rulebook-import.js");
      const had = !!game.packs.get(`world.${SPELL_PACK}`);
      const table = await RollTable.create({
        name: "Probe Digest Table", formula: "1d1",
        results: [{ type: "text", name: "Probe Glow", description: "<p>A glow.</p>", range: [1, 1], weight: 1 }],
      });
      await writeSpellItems(table);
      const hash = digest(table);
      const pack = game.packs.get(`world.${SPELL_PACK}`);
      const docs = (await pack.getDocuments()).filter((d) => d.flags?.["base-knavery"]?.rulebookSpell?.spell === "Probe Glow");
      const book = docs.find((d) => !d.system.scroll);
      await book.update({ img: "icons/svg/book.svg" });
      await pack.getIndex();
      table.reset();
      const after = digest(table);
      for (const d of docs) await d.delete();
      await table.delete();
      return { same: hash === after, linked: !!book, drop: had ? null : pack.collection };
    }, null, { label: "the Spells digest after a spellbook edit" });
    await dropProbePack(dig.drop);
    ok(dig.linked && dig.same, "editing a spellbook the Spells table links to does not mark the table as edited", JSON.stringify(dig));

    // Knave 1e group initiative. The GM's Next Round rolls before the round changes: core keeps the turn
    // with its holder, so the holder's turn is the first to end. A round a player advanced is rolled after:
    // its turn goes to the first combatant who is not defeated (core's Skip Defeated on), and is stored.
    const ini = await writeInPage(gm, async (pcId) => {
      const settle = () => new Promise((res) => setTimeout(res, 600));
      await game.settings.set("base-knavery", "initiative-rule", "1e-d6");
      const trackerBefore = foundry.utils.deepClone(game.settings.get("core", "combatTrackerConfig"));
      const foes = [];
      for (const n of ["Probe Foe A", "Probe Foe B", "Probe Foe C"]) foes.push(await Actor.create({ name: n, type: "npc", system: { role: "monster" } }));
      const combat = await Combat.create({ scene: null });
      await combat.createEmbeddedDocuments("Combatant", [{ actorId: pcId }, ...foes.map((f) => ({ actorId: f.id }))]);
      // Core fires combatTurnChange once an update's turn events are done: wait for it, then settle.
      const change = () => {
        let hook;
        return new Promise((res) => {
          hook = Hooks.on("combatTurnChange", (c) => { if (c === combat) res(); });
          setTimeout(res, 5000);
        }).finally(() => Hooks.off("combatTurnChange", hook));
      };
      const step = async (fn) => { const done = change(); await fn(); await done; await settle(); };
      await step(() => combat.startCombat());
      const gmRounds = [];
      for (let r = 0; r < 10; r++) {
        await step(() => combat.update({ turn: combat.turns.length - 1 })); // end of the round
        const holder = combat.combatant?.id;
        const ended = [];
        combat._onEndTurn = async function (c, ctx) { ended.push(c.id); return Object.getPrototypeOf(this)._onEndTurn.call(this, c, ctx); };
        const order = combat.turns.map((c) => c.id).join();
        await step(() => combat.nextRound());
        delete combat._onEndTurn;
        gmRounds.push({ ok: ended[0] === holder, flipped: order !== combat.turns.map((c) => c.id).join() });
      }
      // A round a player advanced: core's nextRound with no roll first; the active GM's client rolls it.
      await game.settings.set("core", "combatTrackerConfig", { ...trackerBefore, skipDefeated: true });
      const pc = combat.combatants.find((c) => c.actorId === pcId);
      await pc.update({ defeated: true });
      const playerRounds = [];
      for (let r = 0; r < 10; r++) {
        await step(() => combat.update({ turn: combat.turns.length - 1 }));
        await step(() => foundry.documents.Combat.prototype.nextRound.call(combat));
        await settle();
        const want = combat.turns.findIndex((c) => !c.isDefeated);
        playerRounds.push({ ok: combat.turn === want && combat._source.turn === want, turn: combat.turn, stored: combat._source.turn, want,
          pcFirst: combat.turns[0]?.id === pc.id });
      }
      await combat.delete();
      for (const f of foes) await f.delete();
      await game.settings.set("core", "combatTrackerConfig", trackerBefore);
      await game.settings.set("base-knavery", "initiative-rule", "individual");
      return { gmRounds, playerRounds };
    }, ids.a, { label: "the Knave 1e group initiative rounds" });
    ok(ini.gmRounds.every((r) => r.ok) && ini.gmRounds.some((r) => r.flipped),
      "group initiative: at each Next Round the holder's turn is the first to end", JSON.stringify(ini.gmRounds));
    ok(ini.playerRounds.every((r) => r.ok) && ini.playerRounds.some((r) => r.pcFirst),
      "a round a player advanced goes to the first combatant not defeated, and the turn is stored", JSON.stringify(ini.playerRounds));
  });

  /* ------------------------------------------------------------------ */
  await section("22. Time: dungeon turns and travel watches; hazard cards apply fatigue, burn and depletion on a click; lit lights, and lighting uses one up (a torch or candle off its stack, a lantern's oil, filled from a flask; a light that breaks goes out; user, 2026-12-21).", async () => {
    // The Time tab ends a turn: the clock counts it, the world clock moves 10 minutes, the die rolls.
    const t = await writeInPage(gm, async () => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const H = await import("/systems/base-knavery/module/hazard.js");
      const saved = game.settings.get("base-knavery", "time-clock");
      const start = game.time.worldTime;
      await game.settings.set("base-knavery", "time-clock", { mode: "dungeon" });
      game.knavery.openDashboard();
      await wait(1200);
      const dash = foundry.applications.instances.get("knavery-gm-dashboard");
      await dash.changeTab("time", "primary");
      await wait(400);
      const el = dash.element;
      const out = { tab: !!el.querySelector('[data-tab="time"].active .dash-end-turn') };
      const before = game.messages.size;
      el.querySelector('[data-action="endTurn"]').click();
      await wait(2000);
      const card = game.messages.contents.at(-1);
      out.turn = H.clock().turn;
      out.dungeonSeconds = game.time.worldTime - start;
      out.card = game.messages.size > before && !!card?.getFlag("base-knavery", "hazard") && card.whisper.length > 0;
      out.cardWhen = card?.content.includes("Turn 1") ?? false;
      // Travel: four watches on the move; the fourth card carries the forced-march note.
      await H.setClock({ mode: "travel" });
      await wait(300);
      for (let i = 0; i < 4; i++) { await H.endTurn({ travelling: true }); await wait(300); }
      const fourth = game.messages.contents.at(-1);
      out.travel = H.clock();
      out.forced = fourth?.content.includes("More than three watches") ?? false;
      out.travelSeconds = game.time.worldTime - start - out.dungeonSeconds;
      await dash.close();
      // Put the world back as it was.
      await game.time.advance(start - game.time.worldTime);
      await game.settings.set("base-knavery", "time-clock", saved);
      return out;
    }, null, { label: "a dungeon turn and four travel watches" });
    ok(t.tab && t.turn === 1 && t.dungeonSeconds === 600 && t.card && t.cardWhen,
      "ending a dungeon turn counts it, moves the world clock 10 minutes and whispers the hazard die", JSON.stringify(t));
    ok(t.travel.watch === 4 && t.travel.travelled === 4 && t.travelSeconds === 4 * 14400 && t.forced,
      "four watches of travel: the clock moves 16 hours and the fourth card notes forced marching", JSON.stringify(t));
    // Pictures: the Time tab in travel, and the chat with its hazard cards.
    await writeInPage(gm, async () => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const H = await import("/systems/base-knavery/module/hazard.js");
      await game.settings.set("base-knavery", "time-clock", { mode: "travel", day: 2, watch: 3, travelled: 2 });
      game.knavery.openDashboard();
      await wait(1200);
      await foundry.applications.instances.get("knavery-gm-dashboard").changeTab("time", "primary");
      ui.sidebar.changeTab("chat", "primary");
      await wait(600);
      return H.clock();
    }, null, { label: "the Time tab in travel for the picture" });
    await gm.screenshot({ path: `${SHOTS}/time-tab.png` });
    await writeInPage(gm, async () => {
      await foundry.applications.instances.get("knavery-gm-dashboard")?.close();
      await game.settings.set("base-knavery", "time-clock", {});
    }, null, { label: "the dashboard closed and the clock cleared" });

    // A light toggles on the sheet; burn and depletion change sheets only when the GM clicks.
    await writeInPage(gm, async (pcId) => {
      const pc = game.actors.get(pcId);
      for (const i of pc.items.contents) await i.delete();
      const made = await pc.createEmbeddedDocuments("Item", [
        { name: "Torch", type: "item", system: { quantity: 3 } },
        { name: "Torch", type: "item", system: { quantity: 2 } },
        { name: "Candles", type: "item", system: { quantity: 10, bundle: 10 } },
        { name: "Rations", type: "item", system: { quantity: 6 } },
      ]);
      // A light arrives unlit (token-light.js, 2026-12-20): lit once it is there, by a plain write that uses nothing up
      // (3 left and one burning). Found by content, never by position (createEmbeddedDocuments may hand the new items
      // back in another order, 8891182).
      await made.find((d) => d.name === "Torch" && d.system.quantity === 3)?.update({ "system.lit": true });
    }, ids.a, { label: "torches, candles and rations given to Alice's knave" });
    const lit = await writeInPage(alice, async (pcId) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const pc = game.actors.get(pcId);
      await pc.sheet.render({ force: true });
      await wait(900);
      await pc.sheet.changeTab("inventory", "primary");
      await wait(300);
      const candleRow = [...pc.sheet.element.querySelectorAll(".knavery-items-list-row")].find((r) => r.textContent.includes("Candles"));
      const flame = candleRow?.querySelector('[data-action="itemToggleLit"]');
      const tip = flame?.dataset.tooltip ?? null;
      flame?.click();
      await wait(900);
      const candle = pc.items.find((i) => i.name === "Candles");
      const row = [...pc.sheet.element.querySelectorAll(".knavery-items-list-row")].find((r) => r.textContent.includes("Candles"));
      const out = {
        candleLit: candle?.system.lit, candleQty: candle?.system.quantity, tag: !!row?.querySelector(".lit-tag"),
        tip, tipWanted: game.i18n.localize("KNAVERY.Lighting.LightOne"),
      };
      await pc.sheet.close();
      return out;
    }, ids.a, { label: "Alice lights a candle" });
    ok(lit.candleLit === true && lit.tag && lit.candleQty === 9 && lit.tip === lit.tipWanted,
      "a player lights a candle from the Inventory row (its flame's tooltip: one fewer left): the row says Lit and the stack of 10 holds 9", JSON.stringify(lit));

    const apply = await writeInPage(gm, async (pcId) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const { rollHazard } = await import("/systems/base-knavery/module/rolls.js");
      const pc = game.actors.get(pcId);
      const torches = () => pc.items.filter((i) => i.name === "Torch").map((i) => `${i.system.quantity}${i.system.lit ? "L" : ""}`).sort().join();
      const out = { before: torches() };
      // Roll until a burn card lands; the sheet is untouched until its button is clicked.
      let card = null;
      const made = [];
      for (let i = 0; i < 80 && !card; i++) {
        const m = await rollHazard("dungeon");
        made.push(m.id);
        if (m.getFlag("base-knavery", "hazard")?.face === "burn") card = m;
      }
      await wait(800);
      out.untouched = torches() === out.before;
      ui.sidebar.changeTab("chat", "primary");
      await wait(500);
      const btn = document.querySelector(`#chat [data-message-id="${card.id}"] [data-kn-hazard="burn"]`);
      out.button = !!btn;
      btn?.click();
      await wait(1500);
      out.after = torches();
      out.applied = card.getFlag("base-knavery", "hazardApplied") === true;
      // Depletion: a d6 for each ration, each 1 spoils.
      const H = await import("/systems/base-knavery/module/hazard.js");
      await H.applyDepletion();
      await wait(800);
      const report = game.messages.contents.at(-1);
      const ones = report.rolls[0]?.dice[0]?.results.filter((r) => r.result === 1).length ?? -1;
      const food = pc.items.find((i) => i.name === "Rations");
      out.rations = food ? food.system.quantity : 0;
      out.expected = 6 - ones;
      for (const id of made) await game.messages.get(id)?.delete();
      await report.delete();
      return out;
    }, ids.a, { label: "a burn card applied, then depletion" });
    ok(apply.untouched && apply.button && apply.before === "2,3L" && apply.after === "2,3" && apply.applied,
      "a burn card changes nothing until the GM clicks; then the lit torch goes out and nothing more is taken (lighting took it), its stack still 3, the unlit 2 kept", JSON.stringify(apply));
    ok(apply.rations === apply.expected, "depletion rolls a d6 per ration and each 1 spoils", JSON.stringify(apply));

    // Lighting uses one up (lights.js; user, 2026-12-21): a torch or candle off its stack, a lantern's oil (its Uses,
    // 0/0 read as one fill), an empty lantern filled from a flask in the pack; putting one out gives nothing back.
    const use = await writeInPage(gm, async ([pcId, sys, scale]) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms * scale));
      const { itemTags } = await import(`${sys}/rolls.js`);
      const H = await import(`${sys}/hazard.js`);
      const K = game.knavery;
      const pc = game.actors.get(pcId);
      const said = [];
      const { warn, info } = ui.notifications;
      ui.notifications.warn = function (m, o) { said.push(m); return warn.call(this, m, o); };
      ui.notifications.info = function (m, o) { said.push(m); return info.call(this, m, o); };
      const byName = (n) => pc.items.find((i) => i.name === n);
      const state = (i) => (i ? { qty: i.system.quantity, lit: i.system.lit, uses: `${i.system.uses.value}/${i.system.uses.max}` } : null);
      const shines = (i) => pc.carriedLight?.item?.id === i?.id;
      const oilTag = (i) => itemTags(i).find((t) => /^Oil /.test(t)) ?? null;
      const countTag = (i) => itemTags(i).find((t) => /^×\d+$/.test(t)) ?? null;
      const out = {};
      const before = game.messages.map((m) => m.id);
      try {
        for (const i of pc.items.contents) await i.delete();
        const lanternSrc = (await game.packs.get("base-knavery.gear").getDocument("9AhALzm1VsG3BuV6")).toObject();
        const flaskSrc = (await game.packs.get("base-knavery.gear").getDocument("3TB7jBfnA53PUybJ")).toObject();
        await pc.createEmbeddedDocuments("Item", [
          { name: "Torch", type: "item", system: { quantity: 1 } },
          { name: "Torch", type: "item", system: { quantity: 3 } },
          lanternSrc,
          { name: "Olive oil", type: "item", system: { quantity: 1 } },
        ]);
        // The last torch: lit at ×0 it still shines; put out, its empty row goes. A torch at ×0 cannot be lit.
        const last = pc.items.find((i) => i.name === "Torch" && i.system.quantity === 1);
        const three = pc.items.find((i) => i.name === "Torch" && i.system.quantity === 3);
        out.lastLit = { r: !!(await K.lightItem(last)), ...state(last) };
        await wait(300);
        out.lastLit.shines = shines(last);
        out.lastOut = await K.putOutLight(last);
        out.lastGone = !pc.items.has(last.id);
        const [none] = await pc.createEmbeddedDocuments("Item", [{ name: "Torch", type: "item", system: { quantity: 0 } }]);
        said.length = 0;
        out.none = { r: await K.lightItem(none), ...state(none), said: [...said] };
        await none.delete();
        // A stack of 3: lit, 2 left; put out, still 2.
        await K.lightItem(three);
        out.threeLit = state(three);
        await K.putOutLight(three);
        out.threeOut = state(three);
        // The shipped lantern: Oil 1/1 before its Uses are set; lit, Oil 0/1; out, still 0/1.
        const lantern = byName("Lantern");
        out.lanternTag = oilTag(lantern);
        await K.lightItem(lantern);
        out.lanternLit = { ...state(lantern), tag: oilTag(lantern) };
        await K.putOutLight(lantern);
        out.lanternOut = state(lantern);
        // Empty, with only olive oil: it will not light.
        said.length = 0;
        out.noOil = { r: await K.lightItem(lantern), ...state(lantern), said: [...said], olive: state(byName("Olive oil")) };
        // Two Oil Flasks: lit, one flask poured, the lantern 0/1 again.
        await pc.createEmbeddedDocuments("Item", [{ ...flaskSrc, system: { ...flaskSrc.system, quantity: 2 } }]);
        said.length = 0;
        await K.lightItem(lantern);
        out.flask = { lantern: state(lantern), flask: state(byName("Oil Flask")), said: [...said], count: countTag(lantern) };
        await K.putOutLight(lantern);
        // The flasks gone; a world-made "Lamp oil" counts by its name, and its last flask's row goes.
        await byName("Oil Flask")?.delete();
        await pc.createEmbeddedDocuments("Item", [{ name: "Lamp oil", type: "item", system: { quantity: 1 } }]);
        await K.lightItem(lantern);
        out.lampOil = { lantern: state(lantern), gone: !byName("Lamp oil") };
        await K.putOutLight(lantern);
        // The hazard die's burn on a lit torch at ×0: out, and its empty row goes.
        await K.lightItem(three);
        const [single] = await pc.createEmbeddedDocuments("Item", [{ name: "Probe Burn Torch", type: "item", system: { quantity: 1 }, flags: { "base-knavery": { kind: "torch" } } }]);
        await K.lightItem(single);
        out.burnBefore = { single: state(single), three: state(three) };
        // A lit torch at ×1 shows its count (user, 2026-12-22), as a lit candle does; unlit at ×1, none.
        const [candles] = await pc.createEmbeddedDocuments("Item", [{ name: "Candles", type: "item", system: { quantity: 2 } }]);
        await K.lightItem(candles);
        out.counts = { torchLit: countTag(three), candleLit: countTag(candles), candle: state(candles) };
        await K.putOutLight(candles);
        await H.applyBurn();
        await wait(500);
        out.burn = { singleGone: !pc.items.has(single.id), three: state(three) };
        out.counts.torchOut = countTag(three);
        // A light that breaks while lit goes out (user, 2026-12-21). A lit stack, broken in a batch as Hard-mode wounds
        // breaks it: out, its count kept; it will not light, and its row has no flame. A lit torch at ×0, broken: its row
        // goes. A lit lantern, broken: out, kept.
        const [brk] = await pc.createEmbeddedDocuments("Item", [{ name: "Torch", type: "item", system: { quantity: 3 } }]);
        await K.lightItem(brk);
        const brkLit = state(brk);
        await pc.updateEmbeddedDocuments("Item", [{ _id: brk.id, "system.broken": true }]);
        out.broken = { before: brkLit, after: { ...state(brk), broken: brk.system.broken } };
        said.length = 0;
        out.broken.relight = await K.lightItem(brk);
        out.broken.said = [...said];
        await pc.sheet.render({ force: true });
        await wait(800);
        out.broken.flame = !!pc.sheet.element?.querySelector(`[data-item-id="${brk.id}"] .item-toggle-lit`);
        out.broken.rowShown = !!pc.sheet.element?.querySelector(`[data-item-id="${brk.id}"]`);
        await pc.sheet.close();
        const [brk0] = await pc.createEmbeddedDocuments("Item", [{ name: "Torch", type: "item", system: { quantity: 1 } }]);
        await K.lightItem(brk0);
        out.broken.emptyLit = state(brk0);
        await brk0.update({ "system.broken": true });
        await wait(600);
        out.broken.emptyGone = !pc.items.has(brk0.id);
        await pc.createEmbeddedDocuments("Item", [{ name: "Lamp oil", type: "item", system: { quantity: 1 } }]);
        await K.lightItem(lantern);
        const lanternWasLit = lantern.system.lit;
        await lantern.update({ "system.broken": true });
        await wait(300);
        out.broken.lantern = { before: lanternWasLit, kept: pc.items.has(lantern.id), lit: lantern.system.lit };
        return out;
      } finally {
        ui.notifications.warn = warn;
        ui.notifications.info = info;
        for (const i of pc.items.contents) await i.delete();
        const fresh = game.messages.filter((m) => !before.includes(m.id)).map((m) => m.id);
        if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
      }
    }, [ids.a, SYS, TIME_SCALE], { label: "lighting uses one up" });
    ok(use.lastLit?.r && use.lastLit.qty === 0 && use.lastLit.lit === true && use.lastLit.shines && use.lastOut?.gone === true && use.lastGone
      && use.none?.r === null && use.none.lit === false && use.none.said?.includes("KNAVERY.Lighting.NoneLeft"),
      "lighting the last torch takes it off its stack: at ×0 it still shines; put out, the empty row goes; a torch at ×0 will not light, and says so", JSON.stringify(use));
    ok(use.threeLit?.qty === 2 && use.threeLit.lit === true && use.threeOut?.qty === 2 && use.threeOut.lit === false,
      "a stack of 3 torches lit holds 2; put out it still holds 2 (nothing comes back)", JSON.stringify({ lit: use.threeLit, out: use.threeOut }));
    ok(use.lanternTag === "Oil 1/1" && use.lanternLit?.lit === true && use.lanternLit.uses === "0/1" && use.lanternLit.tag === "Oil 0/1"
      && use.lanternOut?.lit === false && use.lanternOut.uses === "0/1"
      && use.noOil?.r === null && use.noOil.lit === false && use.noOil.said?.includes("KNAVERY.Lighting.NoOil") && use.noOil.olive?.qty === 1,
      "the shipped lantern reads Oil 1/1; lit, Oil 0/1; put out, still 0/1; empty with only olive oil it will not light, says so, and the olive oil is untouched",
      JSON.stringify({ tag: use.lanternTag, lit: use.lanternLit, out: use.lanternOut, noOil: use.noOil }));
    ok(use.flask?.lantern?.lit === true && use.flask.lantern.uses === "0/1" && use.flask.flask?.qty === 1 && use.flask.said?.includes("KNAVERY.Lighting.Refilled")
      && use.lampOil?.lantern?.lit === true && use.lampOil.gone,
      "an empty lantern is filled from a flask in the pack, then lit (Oil Flask ×2 → ×1, the lantern 0/1, the owner told); an item named Lamp oil counts too, and its last flask's row goes",
      JSON.stringify({ flask: use.flask, lampOil: use.lampOil }));
    ok(use.counts?.torchLit === "×1" && use.counts.candleLit === "×1" && use.counts.candle?.qty === 1 && use.counts.candle.lit === true
      && use.counts.torchOut === null && use.flask?.count === null,
      "a lit torch or candle at ×1 shows its count on the row (×1 Lit); put out at ×1 it shows none, and a lit lantern never shows one",
      JSON.stringify({ counts: use.counts, lantern: use.flask?.count }));
    ok(use.burnBefore?.single?.qty === 0 && use.burnBefore.single.lit === true && use.burn?.singleGone && use.burn.three?.qty === 1 && use.burn.three.lit === false,
      "the hazard die's burn puts every lit torch out, taking nothing more: a lit stack keeps its count, and a lit torch at ×0 leaves no empty row",
      JSON.stringify({ before: use.burnBefore, after: use.burn }));
    const brk = use.broken;
    ok(brk?.before?.lit === true && brk.before.qty === 2 && brk.after?.broken === true && brk.after.lit === false && brk.after.qty === 2
      && brk.relight === null && brk.said?.includes("KNAVERY.Lighting.Broken") && brk.rowShown && brk.flame === false
      && brk.emptyLit?.qty === 0 && brk.emptyLit.lit === true && brk.emptyGone
      && brk.lantern?.before === true && brk.lantern.kept && brk.lantern.lit === false,
      "a light that breaks while lit goes out: a lit stack broken as Hard-mode wounds breaks it is out and keeps its count, will not light (and says so) and shows no flame; a lit torch at ×0 broken leaves no row; a lit lantern broken stays, out",
      JSON.stringify(brk));

    // Fatigue: resting sets it aside; otherwise the GM's ticks take 1 damage.
    const fat = await writeInPage(gm, async (pcId) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const { rollHazard } = await import("/systems/base-knavery/module/rolls.js");
      const H = await import("/systems/base-knavery/module/hazard.js");
      const pc = game.actors.get(pcId);
      await pc.update({ "system.hp.value": 4, "system.hp.max": 4, "system.wounds": 0 });
      const made = [];
      let rested = null;
      for (let i = 0; i < 80 && !rested; i++) {
        const m = await rollHazard("dungeon", { resting: true });
        made.push(m.id);
        if (m.getFlag("base-knavery", "hazard")?.face === "fatigue") rested = m;
      }
      const out = { restNote: rested?.content.includes("Ignored: the party is resting") ?? false, restButton: rested?.content.includes("data-kn-hazard") ?? true };
      // Untick everyone but this character, then deal it.
      const pending = H.applyFatigue();
      await wait(1000);
      const dlg = [...document.querySelectorAll(".application.dialog")].at(-1);
      for (const box of dlg?.querySelectorAll('input[name="hit"]') ?? []) box.checked = box.value === pcId;
      dlg?.querySelector('footer button[data-action="ok"]')?.click();
      out.dealt = await pending;
      await wait(800);
      out.hp = pc.system.hp.value;
      for (const id of made) await game.messages.get(id)?.delete();
      for (const i of pc.items.contents) await i.delete();
      return out;
    }, ids.a, { label: "fatigue while resting, then dealt" });
    ok(fat.restNote && !fat.restButton, "a fatigue roll while resting is ignored and offers no button", JSON.stringify(fat));
    ok(fat.dealt === 1 && fat.hp === 3, "fatigue deals 1 damage to each ticked party member", JSON.stringify(fat));
  });

  /* ------------------------------------------------------------------ */
  await section("23. Morale at breaking points, the leader's rally, companions; wages due and paid by the employer.", async () => {
    // Wages: a mercenary employed by Alice's character; Pay takes 600c and moves the due date a month.
    const w = await writeInPage(gm, async (pcId) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const pc = game.actors.get(pcId);
      await pc.update({ "system.coins": 1000 });
      const merc = await game.knavery.createNpc({ kind: "hireling", name: "Probe Wage Merc", hireling: "mercenary" });
      await merc.sheet.close();
      await merc.update({ "system.employer": pcId });
      await merc.sheet.render({ force: true });
      await wait(900);
      const select = merc.sheet.element.querySelector('select[name="system.employer"]');
      const out = { employerShown: select?.value === pcId };
      await merc.sheet.close();
      game.knavery.openDashboard();
      await wait(1200);
      const dash = foundry.applications.instances.get("knavery-gm-dashboard");
      await dash.changeTab("time", "primary");
      await wait(400);
      const row = () => [...dash.element.querySelectorAll(".dash-wage")].find((r) => r.textContent.includes("Probe Wage Merc"));
      out.before = row()?.querySelector(".dash-wage-status")?.textContent.trim();
      row()?.querySelector('[data-action="payWage"]')?.click();
      await wait(1500);
      out.coins = pc.system.coins;
      out.dueDays = Math.round((merc.system.wageDue - game.time.worldTime) / 86400);
      out.after = row()?.querySelector(".dash-wage-status")?.textContent.trim();
      row()?.querySelector('[data-action="payWage"]')?.click(); // 400c left: not enough
      await wait(1200);
      out.coinsAfterRefusal = pc.system.coins;
      await dash.close();
      await merc.delete();
      return out;
    }, ids.a, { label: "a mercenary's wage paid" });
    ok(w.employerShown && w.before === "Due now" && w.coins === 400 && w.dueDays === 30 && w.after === "Due in 30 days",
      "a hireling's sheet names its employer; Pay takes the month's wage from them and the next is due in 30 days", JSON.stringify(w));
    ok(w.coinsAfterRefusal === 400, "an employer who can't cover the wage is not charged", JSON.stringify(w));

    // Breaking points in a running combat: the first casualty, half fallen, the last one alone at half HP.
    const b = await writeInPage(gm, async () => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const foes = [];
      for (const n of ["Probe Rout A", "Probe Rout B", "Probe Rout C"]) {
        foes.push(await Actor.create({ name: n, type: "npc", system: { role: "monster", hp: { value: 4, max: 4 }, morale: 7 } }));
      }
      const companion = await Actor.create({ name: "Probe Loyal", type: "npc", system: { role: "companion" } });
      const combat = await Combat.create({ scene: null, active: true });
      await combat.createEmbeddedDocuments("Combatant", foes.map((f) => ({ actorId: f.id })));
      await combat.startCombat();
      await wait(500);
      const cards = () => game.messages.filter((m) => m.getFlag("base-knavery", "breaking")?.combat === combat.id);
      await foes[0].update({ "system.hp.value": 0 });
      await wait(1200);
      const first = cards().map((m) => m.content);
      await foes[1].update({ "system.hp.value": 0 });
      await wait(1200);
      await foes[2].update({ "system.hp.value": 2 });
      await wait(1200);
      await foes[2].update({ "system.hp.value": 1 }); // already prompted: no second card
      await wait(1000);
      const all = cards();
      const out = {
        // 0.3.0: the first fallen foe is also the side's leader (highest level), so a leader-down card comes with it.
        firstCard: first.length <= 2 && first.some((c) => c.includes("first casualty") && c.includes("Probe Rout B") && !c.includes("Probe Rout A,")),
        reasons: all.map((m) => m.getFlag("base-knavery", "breaking").reason),
        whispered: all.every((m) => m.whisper.length > 0),
      };
      // The card's button rolls morale for the standing NPCs it names.
      ui.sidebar.changeTab("chat", "primary");
      await wait(500);
      const before = game.messages.filter((m) => m.getFlag("base-knavery", "morale")).length;
      document.querySelector(`#chat [data-message-id="${all[0].id}"] [data-kn-morale-test]`)?.click();
      await wait(1500);
      out.moraleRolled = game.messages.filter((m) => m.getFlag("base-knavery", "morale")).length - before;
      // A companion never tests morale.
      const { rollMorale } = await import("/systems/base-knavery/module/rolls.js");
      out.companion = await rollMorale(companion);
      // The rally: a failed test offers it; the leader's CHA check; once per side a battle.
      await foes[2].update({ "system.morale": 2 });
      let failed = null;
      for (let i = 0; i < 30 && !failed; i++) {
        const m = await rollMorale(foes[2]);
        if (m.getFlag("base-knavery", "morale")?.holds === false) failed = m;
      }
      out.rallyButton = failed?.content.includes("data-kn-rally") ?? false;
      const pending = game.knavery.rally(foes[2]);
      await wait(900);
      const dlg = [...document.querySelectorAll(".application.dialog")].at(-1);
      dlg?.querySelector('footer button[data-action="ok"]')?.click();
      await wait(900);
      document.querySelector('.knavery-roll-prompt footer button[data-action="normal"]')?.click();
      await pending;
      await wait(800);
      out.rallied = combat.getFlag("base-knavery", "rallied") ?? [];
      const warned = [];
      const origWarn = ui.notifications.warn.bind(ui.notifications);
      ui.notifications.warn = (msg, o) => { warned.push(msg); return origWarn(msg, o); };
      await game.knavery.rally(foes[2]);
      ui.notifications.warn = origWarn;
      out.secondRefused = warned.includes("KNAVERY.MoraleTest.RallyUsed");
      for (const m of all) await m.delete();
      await combat.delete();
      for (const f of [...foes, companion]) await f.delete();
      return out;
    }, null, { label: "breaking points, morale and the rally" });
    ok(b.firstCard && b.whispered, "the first casualty whispers the GM a breaking-point card naming the NPCs who still stand", JSON.stringify(b));
    const steps = b.reasons.filter((r) => !/the leader, has fallen/.test(r));
    ok(steps.length === 3 && /half of them/.test(steps[1]) && /alone/.test(steps[2]) && b.reasons.length === 4,
      "half the side fallen, the leader's fall, and the last one alone at half HP, each prompt once", JSON.stringify(b.reasons));
    ok(b.moraleRolled === 1, "the card's Roll morale button rolls for the NPCs it names who still stand (one of two has fallen since)", JSON.stringify(b));
    ok(b.companion === null, "a companion never tests morale", JSON.stringify(b));
    ok(b.rallyButton && b.rallied.includes("foes") && b.secondRefused,
      "a failed test offers the leader's CHA rally, and each side may try it once a battle", JSON.stringify(b));
  });

  /* ------------------------------------------------------------------ */
  await section("24. Description: Backstory with a 35-word guide; Alignment and Background on the Knave page by switch.", async () => {
    const d = await writeInPage(gm, async (pcId) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const pc = game.actors.get(pcId);
      const words = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");
      await pc.update({ "system.biography": `<p>${words(12)}</p>`, "system.traits.alignment": "Probe Lawful", "system.traits.background": "Probe Baker" });
      await game.settings.set("base-knavery", "show-alignment", false);
      await game.settings.set("base-knavery", "show-background", false);
      await pc.sheet.render({ force: true });
      await wait(900);
      await pc.sheet.changeTab("description", "primary");
      await wait(400);
      const el = pc.sheet.element;
      const desc = () => [...el.querySelectorAll('[data-tab="description"] .trait-input')].map((i) => i.name);
      const out = {
        descTraits: desc(),
        label: el.querySelector(".knavery-bio .trait-picklist-label")?.textContent.trim(),
        count: el.querySelector(".knavery-word-count")?.textContent.trim(),
        knaveOff: el.querySelectorAll(".knave-trait-line").length,
      };
      await pc.update({ "system.biography": `<p>${words(40)}</p>` });
      await wait(900);
      out.countOver = pc.sheet.element.querySelector(".knavery-word-count")?.textContent.trim();
      out.overClass = pc.sheet.element.querySelector(".knavery-word-count")?.classList.contains("over");
      // Both switches on: the Knave page shows both lines, still not on Description.
      await game.settings.set("base-knavery", "show-alignment", true);
      await game.settings.set("base-knavery", "show-background", true);
      await wait(900);
      await pc.sheet.changeTab("knave", "primary");
      await wait(400);
      const lines = [...pc.sheet.element.querySelectorAll(".knave-trait-line input")];
      out.knaveOn = lines.map((i) => `${i.name}=${i.value}`);
      out.descOn = [...pc.sheet.element.querySelectorAll('[data-tab="description"] .trait-input')].map((i) => i.name)
        .filter((n) => /alignment|background/.test(n));
      out.lineWidths = lines.map((i) => Math.round(i.closest(".knave-trait-line").getBoundingClientRect().right <= pc.sheet.element.getBoundingClientRect().right));
      return out;
    }, ids.a, { label: "the backstory guide and trait switches" });
    await gm.screenshot({ path: `${SHOTS}/knave-page-1e-traits.png` });
    await writeInPage(gm, async (pcId) => {
      const pc = game.actors.get(pcId);
      await pc.sheet.changeTab("description", "primary");
    }, ids.a, { label: "the sheet turned to Description" });
    await new Promise((res) => setTimeout(res, 500));
    await gm.screenshot({ path: `${SHOTS}/description-backstory.png` });
    const r = await writeInPage(gm, async (pcId) => {
      const { rollTraits } = await import("/systems/base-knavery/module/character-generator.js");
      const on = await rollTraits();
      await game.settings.set("base-knavery", "show-alignment", false);
      await game.settings.set("base-knavery", "show-background", false);
      const off = await rollTraits();
      const pc = game.actors.get(pcId);
      await pc.sheet.close();
      await pc.update({ "system.biography": "", "system.traits.alignment": "", "system.traits.background": "" });
      return { onAlignment: !!on.alignment, onBackground: !!on.background, offAlignment: "alignment" in off, offBackground: "background" in off, offOthers: Object.keys(off).length };
    }, ids.a, { label: "random traits rolled and the sheet reset" });
    ok(!d.descTraits.some((n) => /alignment|background/.test(n)) && d.descTraits.length > 0 && d.label === "Backstory",
      "the Description page reads Backstory and no longer lists Alignment or Background", JSON.stringify(d));
    ok(d.count === "12 / 35 words" && d.countOver === "40 / 35 words" && d.overClass,
      "the backstory counter reads 12 / 35 words, and turns amber at 40", JSON.stringify(d));
    ok(d.knaveOff === 0 && d.knaveOn.join() === "system.traits.alignment=Probe Lawful,system.traits.background=Probe Baker" && d.descOn.length === 0,
      "with their Knave 1e switches on, Alignment and Background show on the Knave page (kept values), still not on Description", JSON.stringify(d));
    ok(d.lineWidths.every(Boolean), "the Knave page's trait lines fit the narrow sheet", JSON.stringify(d.lineWidths));
    ok(r.onAlignment && r.onBackground && !r.offAlignment && !r.offBackground && r.offOthers > 0,
      "random traits include Alignment and Background only while their switches are on", JSON.stringify(r));
  });

  /* ------------------------------------------------------------------ */
  await section("25. Item badges: weapons, armor, spellbooks, scrolls, magic items, relics and potions are marked on the Inventory row.", async () => {
    const b = await writeInPage(gm, async (pcId) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const pc = game.actors.get(pcId);
      for (const i of pc.items.contents) await i.delete();
      await pc.createEmbeddedDocuments("Item", [
        { name: "Probe Sword", type: "weapon", system: { damage: "d6", attackType: "melee" } },
        { name: "Probe Glowing Blade", type: "weapon", system: { damage: "d8", attackType: "melee", kind: "magic" } },
        { name: "Probe Gambeson", type: "armor", system: { points: 1 } },
        { name: "Probe Spellbook", type: "spellbook" },
        { name: "Probe Scroll", type: "spellbook", system: { scroll: true } },
        { name: "Probe Ring", type: "item", system: { kind: "magic" } },
        { name: "Probe Idol", type: "item", system: { kind: "relic" } },
        { name: "Probe Potion", type: "item", system: { kind: "potion" } },
        { name: "Probe Rope", type: "item" },
      ]);
      await pc.sheet.render({ force: true });
      await wait(900);
      await pc.sheet.changeTab("inventory", "primary");
      await wait(400);
      const rows = {};
      for (const row of pc.sheet.element.querySelectorAll(".knavery-items-list-row[data-item-id]")) {
        const name = row.querySelector(".knavery-item-title")?.textContent.trim();
        const badge = row.querySelector(".knavery-item-badge");
        rows[name] = { cls: [...badge.classList].filter((c) => c !== "knavery-item-badge").sort().join(" "), icon: badge.querySelector("i")?.className.replace("fa-solid ", "") ?? "", tip: badge.dataset.tooltipText ?? "" };
      }
      // The item sheet offers the Kind choice.
      const ring = pc.items.getName("Probe Ring");
      await ring.sheet.render({ force: true });
      await wait(700);
      const kindSelect = ring.sheet.element.querySelector('select[name="system.kind"]');
      const out = { rows, kindOptions: kindSelect ? [...kindSelect.options].map((o) => o.value).join() : "", kindValue: kindSelect?.value };
      await ring.sheet.close();
      return out;
    }, ids.a, { label: "the badged items made and shown" });
    await gm.screenshot({ path: `${SHOTS}/inventory-badges.png` });
    await writeInPage(gm, async (pcId) => {
      const pc = game.actors.get(pcId);
      await pc.sheet.close();
      for (const i of pc.items.contents) await i.delete();
    }, ids.a, { label: "the badged items cleared" });
    const r = b.rows;
    ok(r["Probe Sword"]?.icon === "fa-sword" && r["Probe Sword"].cls === "plain" && r["Probe Gambeson"]?.icon === "fa-shield" && r["Probe Gambeson"].cls === "plain",
      "a weapon and armor carry a quiet sword and shield badge", JSON.stringify(r));
    ok(r["Probe Spellbook"]?.icon === "fa-book-sparkles" && r["Probe Scroll"]?.icon === "fa-scroll" && r["Probe Spellbook"].cls === "special" && r["Probe Scroll"].cls === "special",
      "spellbooks and scrolls carry accented book and scroll badges", JSON.stringify(r));
    ok(r["Probe Ring"]?.icon === "fa-sparkles" && r["Probe Idol"]?.icon === "fa-ankh" && r["Probe Potion"]?.icon === "fa-flask-round-potion",
      "magic items, relics and potions carry their own badges", JSON.stringify(r));
    ok(r["Probe Glowing Blade"]?.icon === "fa-sword" && /glow/.test(r["Probe Glowing Blade"].cls) && r["Probe Glowing Blade"].tip === "Magic: Weapon",
      "a magic weapon keeps its sword, glowing, and says it is magic", JSON.stringify(r["Probe Glowing Blade"]));
    ok(r["Probe Rope"]?.cls === "empty" && !r["Probe Rope"].icon, "an ordinary item has an empty chit, so the names line up", JSON.stringify(r["Probe Rope"]));
    ok(b.kindOptions === "ordinary,magic,relic,potion" && b.kindValue === "magic", "the item sheet offers Ordinary, Magic, Relic and Potion", JSON.stringify(b));
  });

  /* ------------------------------------------------------------------ */
  await section("26. Knave 1e rules: the Rules choice, the stamp, 1e creation, death, healing, spells, the sheet, the 2e hand-off, the welcome.", async () => {
    // The Rules choice and the stamp.
    const a = await writeInPage(gm, async (sys) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const ns = "base-knavery";
      const R = await import(`${sys}/rules.js`);
      const { RULES_PRESETS } = await import(`${sys}/config.js`);
      const out = { stamp: game.settings.get(ns, "rules-stamp") };
      out.newWorld = R.isExistingWorld({ storedKeys: [], documents: 0 });
      out.autoOnly = R.isExistingWorld({ storedKeys: ["welcome-shown-version", "rules-stamp"], documents: 0 });
      out.withActors = R.isExistingWorld({ storedKeys: [], documents: 3 });
      out.withSetting = R.isExistingWorld({ storedKeys: ["advantage-mode"], documents: 0 });
      await R.applyRules("2e");
      out.as2e = R.currentRules();
      await R.applyRules("1e");
      out.as1e = R.currentRules();
      out.all1e = Object.entries(RULES_PRESETS["1e"]).every(([k, v]) => game.settings.get(ns, k) === v);
      await game.settings.set(ns, "spell-rule", "int-per-day");
      out.mixed = R.currentRules();
      await game.settings.set(ns, "spell-rule", "book-per-day");
      out.back = R.currentRules();
      // The Rules window: the choice sets the rows, a row changed reads Custom. Closed unsaved.
      const menu = game.settings.menus.get(`${ns}.hacks`);
      const app = new menu.type();
      await app.render({ force: true });
      await wait(700);
      const el = app.element;
      const select = el.querySelector('select[name="knavery-rules"]');
      out.windowValue = select?.value;
      out.windowFirst = el.querySelector(".knavery-settings-rows")?.firstElementChild?.classList.contains("knavery-rules-choice");
      select.value = "2e";
      select.dispatchEvent(new Event("change", { bubbles: true }));
      out.deathAfter2e = el.querySelector(`[name="${ns}.death-rule"]`)?.value;
      out.xpAfter2e = el.querySelector(`[name="${ns}.knave1e-xp"]`)?.checked;
      const death = el.querySelector(`[name="${ns}.death-rule"]`);
      death.value = "knave1e";
      death.dispatchEvent(new Event("change", { bubbles: true }));
      out.afterRow = select.value;
      await app.close();
      out.stillSaved = R.currentRules();
      return out;
    }, SYS, { label: "the Rules choice and the stamp" });
    ok(a.stamp === "2e", "the probe world, made before 0.2.0, was stamped with Knave 2e's rules", JSON.stringify(a));
    ok(!a.newWorld && !a.autoOnly && a.withActors && a.withSetting,
      "a world with no documents and no settings of its own is new; actors or a stored setting make it an older world", JSON.stringify(a));
    ok(a.as2e === "2e" && a.as1e === "1e" && a.all1e && a.mixed === "custom" && a.back === "1e",
      "the Rules choice writes every rule; one rule changed reads Custom, and back again reads Knave 1e", JSON.stringify(a));
    ok(a.windowFirst && a.windowValue === "1e" && a.deathAfter2e === "wounds" && a.xpAfter2e === false && a.afterRow === "custom" && a.stillSaved === "1e",
      "Configure Rules opens with the Rules choice: picking 2e sets the rows, changing a row shows Custom, nothing saves unasked", JSON.stringify(a));

    // Knave 1e creation (the world now plays 1e).
    const c = await writeInPage(gm, async (sys) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const G = await import(`${sys}/character-generator.js`);
      const { abilityBudget } = await import(`${sys}/level-up.js`);
      const built = await G.buildCharacter({ level: 1 });
      const v = built.system.abilities;
      const out = {
        scores: Object.values(v).map((x) => x.value),
        careers: built.careers.length, coins: built.system.coins,
        books: built.items.filter((i) => i.type === "spellbook").length,
        rations: built.items.find((i) => i.name === "Rations")?.system?.quantity ?? 0,
        weapons: built.items.filter((i) => i.type === "weapon").length,
        hp: built.system.hp.max,
        alignment: built.system.traits.alignment ?? "", background: built.system.traits.background ?? "",
        lowestNote: built.notes.find((n) => n.startsWith("Abilities, lowest of 3d6")) ?? "",
        weaponNote: built.notes.find((n) => n.startsWith("Weapon:")) ?? "",
        budget: abilityBudget(1),
      };
      const r = await G.rollLowestAbilities();
      out.valid = !!G.validRolled(r);
      out.validSwap = !!G.validRolled({ ...r, values: { ...r.values, STR: r.values.CHA, CHA: r.values.STR }, swap: ["STR", "CHA"] });
      out.cheat = G.validRolled({ ...r, values: { ...r.values, STR: 7 } });
      const choices = await G.weaponChoices();
      const chosen = await G.buildCharacter({ level: 1, weapon: choices[0]?.name });
      out.chosenNote = chosen.notes.find((n) => n.startsWith("Weapon:")) ?? "";
      out.firstWeapon = choices[0]?.name;
      out.prevLevel = game.settings.get("base-knavery", "min-creation-level");
      await game.settings.set("base-knavery", "min-creation-level", 1);
      return out;
    }, SYS, { label: "a Knave 1e character built" });

    // The builder under 1e: six dice rows, a weapon select, and the swap selects swap two scores (2026-12-22).
    gm.evaluate(() => { game.knavery.createCharacterInteractive(); });
    await gm.waitForSelector('.knavery-create-chooser button[data-action="builder"]', { timeout: T(15000) });
    await gm.locator('.knavery-create-chooser button[data-action="builder"]').click();
    await gm.waitForSelector(".knavery-builder .kn-b-swap", { timeout: T(15000) });
    const swapWin = await gm.evaluate(() => {
      const el = document.querySelector(".knavery-builder");
      return {
        rows: el.querySelectorAll(".kn-b-ab-dice").length,
        lowest: [...el.querySelectorAll(".kn-b-ab")].every((ab) => Number(ab.querySelector(".kn-b-ab-val").textContent)
          === Math.min(...ab.querySelector(".kn-b-ab-dice").textContent.replace(/[()]/g, "").split("·").map(Number))),
        before: [...el.querySelectorAll(".kn-b-ab-val")].map((x) => Number(x.textContent)),
        weaponSelect: el.querySelectorAll('select[name="weapon"] option').length,
        noCareers: !el.querySelector('[data-section="careers"]'),
        noPlace: !el.querySelector('input[name="place"]'),
      };
    });
    await gm.locator('.knavery-builder select[name="swap-a"]').selectOption("STR");
    await gm.locator('.knavery-builder select[name="swap-b"]').selectOption("CHA");
    await gm.waitForFunction((before) => {
      const v = [...document.querySelectorAll(".knavery-builder .kn-b-ab-val")].map((x) => Number(x.textContent));
      return v.length === 6 && v[0] === before[5] && v[5] === before[0] && v.slice(1, 5).join() === before.slice(1, 5).join();
    }, swapWin.before, { timeout: T(10000) }).then(() => { swapWin.swapped = true; }).catch(() => { swapWin.swapped = false; });
    await closeDialogs();
    await writeInPage(gm, (v) => game.settings.set("base-knavery", "min-creation-level", v), c.prevLevel, { label: "the start level put back" });
    c.rows = swapWin.rows;
    c.swapped = swapWin.swapped && swapWin.lowest && swapWin.weaponSelect > 0 && swapWin.noCareers && swapWin.noPlace;
    ok(c.scores.every((s) => s >= 1 && s <= 6) && /lowest of 3d6/.test(c.lowestNote) && c.budget.total === null && c.budget.cap === 6,
      "a 1e character's abilities are each the lowest of 3d6 (1 to 6), and Char Gen Mode caps them at 6 with no points total", JSON.stringify(c));
    ok(c.careers === 0 && c.coins === 0 && c.books === 0 && c.rations === 2 && c.weapons === 1 && c.hp >= 1 && c.hp <= 8,
      "a 1e kit: no careers, coins or spellbook; two rations, one weapon; HP a d8", JSON.stringify(c));
    ok(!!c.alignment && !!c.background, "a 1e character rolls Alignment and Background", JSON.stringify(c));
    ok(c.valid && c.validSwap && c.cheat === null, "a roll from a player's window is checked: dice and one swap pass, a raised score fails", JSON.stringify(c));
    ok(c.chosenNote === `Weapon: ${c.firstWeapon} (chosen).` && /picked at random/.test(c.weaponNote),
      "the weapon is the player's choice, or picked at random when nobody chose", JSON.stringify(c));
    ok(c.rows === 6 && c.swapped, "the six rolls are shown and two scores can be swapped", JSON.stringify(c));

    // Death, healing and spells under 1e, and the sheet.
    const d = await writeInPage(gm, async () => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const pc = await Actor.create({ name: "Probe 1e PC", type: "character", system: { hp: { value: 3, max: 5 }, level: 3, abilities: { CON: { value: 2 }, INT: { value: 0 } } } });
      const last = () => game.messages.contents.at(-1)?.content ?? "";
      const out = {};
      await pc.applyDamage(3);
      out.d1 = { hp: pc.system.hp.value, wounds: pc.system.wounds, out: pc.system.unconscious, dead: pc.system.dead, card: /is unconscious/.test(last()) };
      // The sheet at 0 HP: one bar, no wounds, no careers, no spells-left; Alignment and Background on the Knave page.
      await pc.sheet.render({ force: true });
      await wait(900);
      const el = pc.sheet.element;
      out.sheet = {
        single: !!el.querySelector(".knavery-bars.single"), woundsBar: el.querySelectorAll(".wounds-bar").length,
        careerLine: el.querySelectorAll(".career-line").length, careersBlock: el.querySelectorAll(".knavery-careers, .careers-block").length,
        knaveTraits: [...el.querySelectorAll(".knave-trait-line input")].map((i) => i.name.split(".").pop()).join(),
        descTraits: [...el.querySelectorAll('[data-tab="description"] .trait-input')].map((i) => i.name.split(".").pop()),
        spellsLeft: [...el.querySelectorAll(".knavery-summary-strip .summary-item")].some((s) => /Spells left/i.test(s.textContent)),
        woundItem: [...el.querySelectorAll(".knavery-summary-strip .summary-item")].some((s) => /Wound/i.test(s.textContent)),
        banner: el.querySelector(".status-banner, .knavery-banner")?.textContent.replace(/\s+/g, " ").trim() ?? "",
        footer: /first and second editions/.test(el.textContent),
        hasPersonalityTable: !!game.tables.getName("Personalities"), hasMannerismTable: !!game.tables.getName("Mannerisms"),
      };
      return out;
    }, SYS, { label: "the Knave 1e PC made and shown at 0 HP" });
    // The 1e sheet at 0 HP: the Unconscious banner over one HP bar.
    await gm.screenshot({ path: `${SHOTS}/knave1e-sheet.png` });
    Object.assign(d, await writeInPage(gm, async (sys) => {
      const { castSpell } = await import(`${sys}/rolls.js`);
      const pc = game.actors.getName("Probe 1e PC");
      const last = () => game.messages.contents.at(-1)?.content ?? "";
      const out = {};
      await pc.applyDamage(1, { direct: true });
      out.d2 = { hp: pc.system.hp.value, wounds: pc.system.wounds, dead: pc.system.dead, direct: /direct damage/.test(last()), card: /is dead/.test(last()) };
      await pc.applyDamage(5);
      out.floor = pc.system.hp.value;
      // Healing: d8 + CON after a meal; a safe haven, all; the dead do not heal.
      await pc.rest();
      out.deadRest = { hp: pc.system.hp.value, card: /no healing/.test(last()) };
      await pc.update({ "system.hp.value": 0, "system.hp.max": 12 });
      await pc.rest({ slept: true, ate: true });
      out.night = { hp: pc.system.hp.value, card: /Healed \d+ HP \(d8 \d \+ CON 2\)/.test(last()) };
      await pc.rest({ slept: true, ate: true, haven: true });
      out.haven = pc.system.hp.value;
      // Spells: INT 0, three books, each once; cast at the caster's level (3).
      await pc.createEmbeddedDocuments("Item", ["Probe Book A", "Probe Book B", "Probe Book C"].map((name) => ({ name, type: "spellbook" })));
      const count = () => game.messages.filter((m) => m.getFlag("base-knavery", "spell")).length;
      const before = count();
      for (const b of pc.items.filter((i) => i.type === "spellbook")) await castSpell(pc, b);
      out.cast = count() - before;
      out.level = /Cast at level 3\./.test(last());
      await castSpell(pc, pc.items.getName("Probe Book A"));
      out.again = count() - before;
      return out;
    }, SYS, { label: "Knave 1e death, healing and spells" }));
    const s = d.sheet;
    ok(d.d1.hp === 0 && d.d1.wounds === 0 && d.d1.out && !d.d1.dead && d.d1.card,
      "under Knave 1e, damage to 0 HP leaves a character unconscious, with no wounds", JSON.stringify(d.d1));
    ok(d.d2.hp === -1 && d.d2.wounds === 0 && d.d2.dead && !d.d2.direct && d.d2.card && d.floor === -1,
      "one more point kills (HP -1, no further); direct damage is ordinary damage", JSON.stringify({ d2: d.d2, floor: d.floor }));
    ok(d.deadRest.hp === -1 && d.deadRest.card && d.night.hp >= 3 && d.night.hp <= 10 && d.night.card && d.haven === 12,
      "a night heals d8 + CON, a safe haven all HP, and the dead do not heal", JSON.stringify({ deadRest: d.deadRest, night: d.night, haven: d.haven }));
    ok(d.cast === 3 && d.again === 3 && d.level, "with INT 0 three spellbooks cast, each once a day, at the caster's level", JSON.stringify(d));
    ok(s.single && s.woundsBar === 0 && s.careerLine === 0 && s.careersBlock === 0 && !s.spellsLeft && !s.woundItem,
      "the 1e sheet has one HP bar, no wounds, no careers and no daily spell count", JSON.stringify(s));
    ok(s.knaveTraits === "alignment,background" && /Unconscious/.test(s.banner) && s.footer,
      "Alignment and Background sit on the Knave page, the banner says Unconscious, the footer names both editions", JSON.stringify(s));
    ok(s.descTraits.includes("personality") === s.hasPersonalityTable && s.descTraits.includes("mannerism") === s.hasMannerismTable,
      "Personality and Mannerism show in a 1e world only once their tables exist", JSON.stringify(s));

    // The welcome under 1e, then the 2e hand-off.
    const w = await writeInPage(gm, async (sys) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      await game.actors.getName("Probe 1e PC")?.sheet.close();
      const { openWelcome } = await import(`${sys}/welcome.js`);
      await openWelcome();
      await wait(900);
      const el = document.getElementById("knavery-welcome");
      return {
        world: el?.querySelector(".knavery-welcome-world")?.textContent.trim(),
        itch1e: [...el.querySelectorAll('.knavery-welcome-book[data-edition="1e"] a')].map((x) => x.href).join(),
        links2e: el.querySelectorAll('.knavery-welcome-book[data-edition="2e"] a').length,
        smallLast: el.querySelector(".knavery-welcome-small details.knavery-welcome-license")?.open === false,
        licensing: [...el.querySelectorAll(".knavery-welcome-heading")].at(-1)?.textContent.trim(),
        noAi: el.querySelector(".knavery-welcome-ai p")?.textContent.trim() ?? "",
        noAiText: el.querySelector(".knavery-welcome-notext")?.textContent.trim() ?? "",
        artFolded: el.querySelector("details.knavery-welcome-art")?.open === false,
        artLinks: el.querySelectorAll("details.knavery-welcome-art li").length,
        author: el.querySelector(".knavery-welcome-author")?.textContent.trim(),
        fits: el.getBoundingClientRect().bottom <= window.innerHeight + 1,
        scrolls: getComputedStyle(el.querySelector(".window-content")).overflowY,
        licences: el.querySelectorAll(".knavery-welcome-licences > li > details.knavery-welcome-fold:not([open])").length,
        twoCols: (() => { const c = [...el.querySelectorAll(".knavery-welcome-col")].map((x) => x.getBoundingClientRect()); return c.length === 2 && Math.abs(c[0].top - c[1].top) < 2 && c[1].left > c[0].right; })(),
        width: Math.round(el.getBoundingClientRect().width),
        // The book ends: two knaves showing (one version each for the theme), loaded, either side of the title.
        knight: (() => { const shown = [...el.querySelectorAll(".knavery-welcome-bookend img")].filter((i) => i.offsetParent); const t = el.querySelector(".knavery-welcome-title")?.getBoundingClientRect(); if (shown.length !== 2 || !t || !shown.every((i) => i.complete && i.naturalWidth > 0)) return false; const [a, b] = shown.map((i) => i.getBoundingClientRect()); return a.right <= t.left && b.left >= t.right && a.top < t.bottom && b.top < t.bottom; })(),
        // The world line is one line.
        worldOneLine: (() => { const p = el.querySelector(".knavery-welcome-world"); return !!p && getComputedStyle(p).whiteSpace === "nowrap" && p.scrollWidth <= p.clientWidth + 1; })(),
        watermark: (() => { const m = [...el.querySelectorAll(".knavery-welcome-licensing .knavery-welcome-watermark")].find((i) => i.offsetParent); if (!m) return false; const col = el.querySelector(".knavery-welcome-col-side").getBoundingClientRect(), r = m.getBoundingClientRect(); const last = [...el.querySelectorAll(".knavery-welcome-licensing summary")].pop().getBoundingClientRect(); return getComputedStyle(m).position === "absolute" && Number(getComputedStyle(m).opacity) < 0.3 && Math.abs(col.bottom - r.bottom) < 4 && r.top > last.bottom; })(),
        rulesHeading: el.querySelector(".knavery-welcome-col-main .knavery-welcome-heading")?.textContent.trim(),
        aiCode: el.querySelector(".knavery-welcome-aicode")?.textContent.trim(),
        booksHeading: [...el.querySelectorAll(".knavery-welcome-heading")].find((h) => /books/i.test(h.textContent))?.textContent.trim(),
        licenceOrder: [...el.querySelectorAll(".knavery-welcome-licences summary")].map((x) => x.textContent.trim()).join(" | "),
      };
    }, SYS, { label: "the welcome opened under Knave 1e" });
    await gm.screenshot({ path: `${SHOTS}/welcome-1e.png` });
    const h = await writeInPage(gm, async (sys) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      await foundry.applications.instances.get("knavery-welcome")?.close();
      const R = await import(`${sys}/rules.js`);
      const pc = game.actors.getName("Probe 1e PC");
      const hpBefore = pc.system.hp.value;
      const p = R.offerRulesSwitch();
      await wait(700);
      const dlg = [...foundry.applications.instances.values()].find((x) => x.element?.classList.contains("knavery-rules-switch"));
      const lines = dlg?.element.querySelectorAll("li").length;
      dlg?.element.querySelector('button[data-action="yes"]')?.click();
      const now2e = await p;
      return { lines, now2e, rules: R.currentRules(), hpSame: pc.system.hp.value === hpBefore, again: await R.offerRulesSwitch() };
    }, SYS, { label: "the Knave 2e hand-off" });
    ok(w.noAi.startsWith("No AI art.") && /never use AI-generated art/.test(w.noAi) && w.artFolded && w.artLinks === 6
      && w.noAiText === "No AI game text. No spell, item or monster description was written by AI.",
      "the AI disclosure opens with no AI art, the art's licences folded under it", JSON.stringify(w));
    ok(w.author === "Both editions of Knave were written by Ben Milton.", "the welcome credits Ben Milton for both editions, in one line", w.author);
    ok(w.fits && w.scrolls === "auto" && w.licences === 2 && w.twoCols && w.licenceOrder === "Knave: CC BY 4.0 | Knave: Second Edition Third Party License",
      "the welcome is wide, in two columns, stops at the screen and scrolls; each edition's licence is a folded bullet, 1e first", JSON.stringify(w));
    ok(w.world === "This world plays Knave (first edition)." && w.knight && w.worldOneLine && w.watermark && w.booksHeading === "Buy the books!" && w.rulesHeading === "System Rules"
      && w.aiCode === "Base Knavery's code is written with the help of an AI coding assistant." && w.itch1e === "https://questingbeast.itch.io/knave" && w.links2e === 3 && w.smallLast && w.licensing === "Licensing",
      "two knaves as book ends either side of the welcome's title, the logo a watermark at the foot of the side column, clear of the licence titles, says which rules the world plays, and has Buy the books! with Knave's PDF on itch", JSON.stringify(w));
    ok(h.lines === 7 && h.now2e && h.rules === "2e" && h.hpSame && h.again === true,
      "after the 2e book, the GM is asked to switch; yes plays Knave 2e and changes no character", JSON.stringify(h));
  });

  await section("27. Knave 1e bundle 2: quality and wear, the natural-20 die, repair, copper prices and aisles, 100 coins a slot, daily wages.", async () => {
    // The new rules reach a stamped world in its own edition; then the world plays 1e for the rest.
    const p = await writeInPage(gm, async (sys) => {
      const ns = "base-knavery";
      const R = await import(`${sys}/rules.js`);
      const { RULES_PRESETS, CORE_RULE_KEYS } = await import(`${sys}/config.js`);
      const NEW = ["attack-rule", "price-list", "coins-per-slot"];
      const out = {
        keys: NEW.every((k) => game.settings.get(ns, "rules-keys").includes(k)),
        // The world plays 2e after part 26's hand-off, the new rules included.
        now2e: NEW.every((k) => game.settings.get(ns, k) === RULES_PRESETS["2e"][k]) && R.currentRules() === "2e",
      };
      const vals = (e) => Object.fromEntries(CORE_RULE_KEYS.map((k) => [k, RULES_PRESETS[e][k]]));
      out.edition = [
        R.editionForNewRules(vals("2e"), CORE_RULE_KEYS, "2e"), R.editionForNewRules(vals("1e"), CORE_RULE_KEYS, "2e"),
        R.editionForNewRules({ ...vals("2e"), "death-rule": "knave1e" }, CORE_RULE_KEYS, "2e"),
        R.editionForNewRules({ ...vals("1e"), "death-rule": "wounds" }, CORE_RULE_KEYS, "1e"),
      ].join();
      // The Rules window has the three new rows.
      const menu = game.settings.menus.get(`${ns}.hacks`);
      const app = new menu.type();
      await app.render({ force: true });
      await new Promise((res) => setTimeout(res, 700));
      out.rows = NEW.every((k) => !!app.element.querySelector(`[name="${ns}.${k}"]`)) && !!app.element.querySelector(`[name="${ns}.weapon-breaks-on-1"]`);
      await app.close();
      await R.applyRules("1e");
      out.as1e = R.currentRules();
      return out;
    }, SYS, { label: "the new rules and the Rules window" });
    ok(p.keys && p.now2e && p.edition === "2e,1e,2e,1e",
      "the three new rules reached the stamped world in the edition its other rules play (2e), and a mixed world takes its stamp's", JSON.stringify(p));
    ok(p.rows && p.as1e === "1e", "Configure Rules lists Attacks, Prices and wages, and Coins per slot; the 1e preset sets them", JSON.stringify(p));

    // Attacks under 1e: a forced natural 20 (one more die, Wear armor), a natural 1 (the weapon wears).
    const q = await writeInPage(gm, async (sys) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const { rollAttack } = await import(`${sys}/rolls.js`);
      const Q = await import(`${sys}/quality.js`);
      const pack = game.packs.get("base-knavery.gear-1e");
      const index = await pack.getIndex();
      const get = async (name) => { const d = (await pack.getDocument(index.getName(name)._id)).toObject(); delete d._id; return d; };
      const fighter = await Actor.create({ name: "Probe 1e Fighter", type: "character", system: { coins: 250, abilities: { STR: { value: 3 } } } });
      const sword = await get("Sword");
      sword.system.equipped = true;
      await fighter.createEmbeddedDocuments("Item", [sword]);
      const target = await Actor.create({ name: "Probe 1e Target", type: "character", system: { hp: { value: 30, max: 30 } } });
      const chain = await get("Chain");
      const shield = await get("Shield");
      chain.system.equipped = true;
      shield.system.equipped = true;
      await target.createEmbeddedDocuments("Item", [chain, shield]);
      const out = {
        coinSlots: fighter.system.coinSlots,
        chainQ: Q.qualityOf(target.items.getName("Chain")), shieldQ: Q.qualityOf(target.items.getName("Shield")),
        swordQ: Q.qualityOf(fighter.items.getName("Sword")), ap: target.system.ap,
      };
      const scene = canvas.ready ? canvas.scene : null;
      let tok = null;
      if (scene) {
        [tok] = await scene.createEmbeddedDocuments("Token", [(await target.getTokenDocument({ x: 0, y: 0 })).toObject()]);
        await wait(800);
        canvas.tokens.setTargets([tok.id], { mode: "replace" });
      }
      const real = CONFIG.Dice.randomUniform;
      const attack = async (u) => {
        CONFIG.Dice.randomUniform = () => u; // a die's face is ceil((1 - u) × faces): near 0 is the top face
        try {
          const pr = rollAttack(fighter, fighter.items.getName("Sword"));
          await wait(900);
          const dlg = document.querySelector(".knavery-roll-prompt");
          const dmg = dlg?.querySelector('input[name="rollDamage"]');
          if (dmg) dmg.checked = true;
          out.noPower = !dlg?.querySelector('input[name="power"]') || dlg.querySelector(".power-group")?.hidden === true;
          dlg?.querySelector('footer button[data-action="normal"]')?.click();
          await pr;
        } finally { CONFIG.Dice.randomUniform = real; }
        await wait(1200);
        return game.messages.contents.at(-1);
      };
      // A natural 20.
      let msg = await attack(1e-7);
      let card = document.querySelector(`#chat .chat-message[data-message-id="${msg.id}"] .knavery-roll-card`);
      out.crit = {
        flag: msg.getFlag("base-knavery", "attack")?.crit === true, note: !!card?.querySelector(".card-note.crit"),
        formula: card?.querySelector(".card-damage .dice-formula")?.textContent.trim() ?? "", maneuver: !!card?.querySelector(".card-note.maneuver"),
        wearButton: !!card?.querySelector("[data-kn-wear]"), scene: !!tok,
      };
      if (tok) {
        card.querySelector("[data-kn-wear]").click();
        await wait(900);
        const dlg = [...foundry.applications.instances.values()].find((x) => x.element?.classList.contains("knavery-wear"));
        out.wearRows = dlg?.element.querySelectorAll(".kn-wear-row").length ?? 0;
        const radio = dlg?.element.querySelector(`input[value="${target.items.getName("Shield").id}"]`);
        if (radio) radio.checked = true;
        dlg?.element.querySelector('button[data-action="ok"]')?.click();
        await wait(1200);
        card = document.querySelector(`#chat .chat-message[data-message-id="${msg.id}"] .knavery-roll-card`);
        const sh = target.items.getName("Shield");
        out.worn = { shield: Q.qualityOf(sh), broken: sh.system.broken, ap: target.system.ap, done: !!card?.querySelector(".kn-wear-done"),
          taken: Q.wearTaken(target, msg.id), again: await Q.openWearDialog(target, msg.id) };
      }
      // A natural 1: the weapon loses a point.
      msg = await attack(1 - 1e-7);
      card = document.querySelector(`#chat .chat-message[data-message-id="${msg.id}"] .knavery-roll-card`);
      const sw = fighter.items.getName("Sword");
      out.fumble = { q: Q.qualityOf(sw), broken: sw.system.broken, note: /loses a point of quality \(2\/3\)/.test(card?.textContent ?? "") };
      // The inventory row and the item sheet.
      await fighter.sheet.render({ force: true });
      await wait(900);
      out.tag = [...fighter.sheet.element.querySelectorAll(".knavery-item-tag")].some((t) => t.textContent.trim() === "Quality 2/3");
      await fighter.sheet.close();
      await sw.sheet.render({ force: true });
      await wait(900);
      const ie = sw.sheet.element;
      out.sheet = { line: !!ie.querySelector(".kn-quality-stats"), value: ie.querySelector('input[name="kn.quality"]')?.value,
        max: ie.querySelector('input[name="system.qualityMax"]')?.value, repair: ie.querySelector('[data-action="repair"]')?.textContent.trim() ?? "" };
      if (tok) await tok.delete();
      canvas.tokens?.setTargets([], { mode: "replace" });
      return out;
    }, SYS, { label: "Knave 1e attacks, wear and quality" });
    await gm.screenshot({ path: `${SHOTS}/knave1e-quality.png` });
    const r = await writeInPage(gm, async (sys) => {
      const ns = "base-knavery";
      const Q = await import(`${sys}/quality.js`);
      const fighter = game.actors.getName("Probe 1e Fighter");
      const sw = fighter.items.getName("Sword");
      const out = { cost: Q.repairCost(sw) };
      out.paid = await Q.repairItem(sw);
      out.after = { q: Q.qualityOf(sw), coins: fighter.system.coins };
      await sw.sheet.close();
      // Wear to 0: destroyed, kept, marked Broken; a full repair costs 10% a point.
      const ch = game.actors.getName("Probe 1e Target").items.getName("Chain");
      await Q.wearItem(ch, { n: 5, post: false });
      out.chain = { q: Q.qualityOf(ch), broken: ch.system.broken, kept: !!ch.parent.items.get(ch.id), cost: Q.repairCost(ch) };
      // Coins per slot: 250 coins are 2 slots at 100, none at 500. An NPC's coins count alike (300 are 3 slots
      // at 100), and its abilities have their defenses (data-models.js KnaveryActorData).
      const npc = await Actor.create({ name: "Probe 1e Coin NPC", type: "npc", system: { role: "hireling", coins: 300, abilities: { STR: { value: 2 } } } });
      out.slots100 = fighter.system.coinSlots;
      out.npc100 = npc.system.coinSlots;
      out.npcDefense = npc.system.abilities.STR.defense;
      await game.settings.set(ns, "coins-per-slot", "500");
      out.slots500 = fighter.system.coinSlots;
      out.npc500 = npc.system.coinSlots;
      await game.settings.set(ns, "coins-per-slot", "100");
      // Coins take slots, switched alone (Configure Inventory): every actor's coin slots follow at once
      // (settings.js allActors), a knave's and an NPC's, off and back on.
      await game.settings.set(ns, "coins-take-slots", false);
      out.slotsOff = { pc: fighter.system.coinSlots, npc: npc.system.coinSlots };
      await game.settings.set(ns, "coins-take-slots", true);
      out.slotsOn = { pc: fighter.system.coinSlots, npc: npc.system.coinSlots };
      await npc.delete();
      return out;
    }, SYS, { label: "repair and coins per slot" });
    ok(q.coinSlots === 2 && q.chainQ?.max === 5 && q.shieldQ?.max === 1 && q.swordQ?.max === 3 && q.ap === 4,
      "1e gear has the book's quality (sword 3, chain 5, shield 1), and 250 coins fill two slots at 100 a slot", JSON.stringify(q));
    ok(q.crit.flag && q.crit.note && q.crit.formula.startsWith("2d8") && !q.crit.maneuver && q.noPower,
      "a natural 20 is a critical hit: one more damage die (2d8 for a sword), no free maneuver, no power attack under 1e", JSON.stringify(q.crit));
    ok(!q.crit.scene || (q.crit.wearButton && q.wearRows === 2 && q.worn.shield.value === 0 && q.worn.broken && q.worn.ap === 3 && q.worn.done && q.worn.taken && q.worn.again === null),
      "the card's Wear armor lets the target's owner pick the piece; the shield at 0 is destroyed (Broken, its point gone) and the card reads Armor worn", JSON.stringify({ crit: q.crit, rows: q.wearRows, worn: q.worn }));
    ok(q.fumble.q.value === 2 && !q.fumble.broken && q.fumble.note && q.tag,
      "a natural 1 costs the weapon a point of quality, said on the card and on the inventory row", JSON.stringify({ fumble: q.fumble, tag: q.tag }));
    ok(q.sheet.line && q.sheet.value === "2" && q.sheet.max === "3" && q.sheet.repair === "Repair (1c)",
      "the item sheet shows Quality 2 / 3 and Repair at 10% of the price a point", JSON.stringify(q.sheet));
    ok(r.cost === 1 && r.paid === 1 && r.after.q.value === 3 && r.after.coins === 249,
      "Repair takes the coins from the owner and restores full quality", JSON.stringify(r));
    ok(r.chain.q.value === 0 && r.chain.broken && r.chain.kept && r.chain.cost === 600 && r.slots100 === 2 && r.slots500 === 0,
      "at 0 quality the item is kept, marked Broken, and costs 10% of its price a point to repair; coins per slot follows the rule", JSON.stringify(r));
    ok(r.npc100 === 3 && r.npc500 === 0 && r.npcDefense === 13,
      "an NPC's coins fill slots by the same rule (300 coins: 3 slots at 100, none at 500), and its STR 2 defends at 13", JSON.stringify(r));
    ok(r.slotsOff?.pc === 0 && r.slotsOff?.npc === 0 && r.slotsOn?.pc === 2 && r.slotsOn?.npc === 3,
      "Coins take slots switched alone recomputes every actor at once: no coin slots when off, back when on", JSON.stringify({ off: r.slotsOff, on: r.slotsOn }));

    // Prices: the 1e aisles, starting gear and weapons; henchmen by the day.
    const m = await writeInPage(gm, async (sys) => {
      const M = await import(`${sys}/marketplace.js`);
      const G = await import(`${sys}/character-generator.js`);
      const N = await import(`${sys}/npc-generator.js`);
      const H = await import(`${sys}/hirelings.js`);
      const names = async (o) => (await M.marketTables(o)).map((t) => t.name);
      const out = { shown: await names(), all: await names({ includeHidden: true }) };
      const weapons = (await M.marketTables()).find((t) => t.name === "Market 1e: Weapons");
      const stock = weapons ? await M.aisleStock(weapons) : [];
      out.sword = stock.find((s) => s.name === "Sword")?.price;
      const halls = (await M.marketTables({ includeHidden: true })).find((t) => t.name === "Market 1e: Buildings");
      const hs = halls ? await M.aisleStock(halls) : [];
      out.hovel = hs.find((s) => s.name === "Hovel");
      out.hovel = out.hovel ? { price: out.hovel.price, service: out.hovel.service, slots: out.hovel.slots } : null;
      const choices = (await G.weaponChoices()).map((w) => w.name);
      out.weapons = { long: choices.includes("Long Sword"), generic: choices.includes("One-Handed Weapon") };
      const built = await G.buildCharacter({ level: 1, weapon: "Crossbow" });
      const xbow = built.items.find((i) => i.name === "Crossbow");
      out.built = { xbow: xbow ? { cost: xbow.system.cost, slots: xbow.system.slots, q: xbow.system.qualityMax } : null,
        rations: built.items.find((i) => i.name === "Rations")?.system?.cost };
      // A knight at 25c a day, three days owed.
      const hc = N.hirelingChoices();
      out.knightLine = hc.knight ? { wage: hc.knight.wage, period: hc.knight.period } : null;
      const knight = await N.createNpc({ kind: "hireling", hireling: "knight", name: "Probe Knight" });
      await knight?.sheet.close();
      const fighter = game.actors.getName("Probe 1e Fighter");
      const now = game.time.worldTime;
      await knight.update({ "system.employer": fighter.id, "system.wageDue": now - 2 * H.DAY_SECONDS });
      out.knight = { name: knight.name, wage: knight.system.wage, period: knight.system.wagePeriod };
      out.status = H.wageRows().find((x) => x.id === knight.id)?.status;
      out.amount = H.wageRows().find((x) => x.id === knight.id)?.amount;
      const before = fighter.system.coins;
      out.due = await H.payWage(knight);
      out.paid = before - fighter.system.coins;
      out.nextDue = out.due === now - 2 * H.DAY_SECONDS + 3 * H.DAY_SECONDS;
      out.after = H.wageRows().find((x) => x.id === knight.id)?.status;
      out.days = [H.daysOwed(null, 100), H.daysOwed(200, 100), H.daysOwed(100, 100), H.daysOwed(100, 100 + 2 * H.DAY_SECONDS)].join();
      return out;
    }, SYS, { label: "1e prices, aisles and daily wages" });
    ok(m.shown.includes("Market 1e: Weapons") && m.shown.includes("Market 1e: Food") && !m.shown.some((n) => n.startsWith("Market: "))
      && !m.shown.includes("Market 1e: Buildings") && !m.shown.includes("Market 1e: Lodging & Meals")
      && m.all.includes("Market 1e: Buildings") && m.all.includes("Market 1e: Lodging & Meals"),
      "on the 1e price list the shop shows the 1e aisles only; Lodging & Meals and Buildings ship hidden", JSON.stringify(m));
    ok(m.sword === 10 && m.hovel?.price === 120 && m.hovel.service && m.hovel.slots === 0,
      "1e prices are in copper (a sword 10, a hovel 120), and a building is a service with no slot", JSON.stringify(m));
    ok(m.weapons.long && !m.weapons.generic && m.built.xbow?.cost === 60 && m.built.xbow.slots === 3 && m.built.xbow.q === 3 && m.built.rations === 5,
      "a 1e character chooses from 1e's weapons, and its kit comes from the 1e list with its prices", JSON.stringify({ w: m.weapons, b: m.built }));
    ok(m.knightLine?.wage === 25 && m.knightLine.period === "day" && m.knight.name === "Probe Knight" && m.knight.wage === 25 && m.knight.period === "day",
      "Create NPC offers 1e's henchmen at daily wages (a knight 25c a day)", JSON.stringify(m));
    ok(m.status === "3 days owed (75c)" && m.amount === "25c a day" && m.paid === 75 && m.nextDue && m.after === "Paid up" && m.days === "1,0,1,3",
      "Pay settles every day owed (three days, 75c) and the hireling is paid up", JSON.stringify(m));
    await writeInPage(gm, async (sys) => { const R = await import(`${sys}/rules.js`); await R.applyRules("2e"); }, SYS, { label: "the world back on Knave 2e" });
  });

  await section("28. Features C-E: the Party tab, treasure to XP, selling, free repair under 2e.", async () => {
    // The world plays 2e again after part 27. Two of Alice's characters, a companion, treasure and a torch.
    const t = await writeInPage(gm, async (sys) => {
      const ns = "base-knavery";
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const R = await import(`${sys}/rules.js`);
      const T = await import(`${sys}/treasure.js`);
      const { RULES_PRESETS } = await import(`${sys}/config.js`);
      const out = {
        rule: game.settings.get(ns, "treasure-xp"), known: game.settings.get(ns, "rules-keys").includes("treasure-xp"),
        plays: [
          R.rulesFor({ ...RULES_PRESETS["1e"], "treasure-xp": "gold" }), R.rulesFor({ ...RULES_PRESETS["1e"], "treasure-xp": "coin" }),
          R.rulesFor({ ...RULES_PRESETS["2e"], "treasure-xp": "gold" }),
        ].join(),
        gold: [T.xpForTreasure(250, "gold"), T.xpForTreasure(250, "coin"), T.xpForTreasure(250, "off")].join(),
      };
      const alice = game.users.getName("Alice");
      const own = { default: 0, [alice.id]: 3 };
      const a = await Actor.create({ name: "Probe Party A", type: "character", ownership: own, system: { coins: 0, hp: { value: 0, max: 6 }, abilities: { STR: { value: 2 } } } });
      const b = await Actor.create({ name: "Probe Party B", type: "character", ownership: own, system: { coins: 0, hp: { value: 5, max: 5 }, wounds: 1 } });
      const c = await Actor.create({ name: "Probe Companion", type: "npc", system: { role: "companion", employer: a.id } });
      await a.createEmbeddedDocuments("Item", [
        { name: "Probe Gem", type: "item", system: { cost: 100, treasure: true } },
        { name: "Torch", type: "item", system: { cost: 1, quantity: 3 } },
        { name: "Probe Rope", type: "item", system: { cost: 10, quantity: 3 } },
        { name: "Probe Book", type: "spellbook", system: { castToday: true } },
        { name: "Probe Book 2", type: "spellbook" },
        { name: "Probe Rations", type: "item", system: { cost: 1, quantity: 2 }, flags: { [ns]: { kind: "rations" } } },
      ]);
      // A light arrives unlit (token-light.js, 2026-12-20): lit once it is there.
      await a.items.getName("Torch")?.update({ "system.lit": true });
      await b.createEmbeddedDocuments("Item", [{ name: "Probe Idol", type: "item", system: { cost: 40, treasure: true } }]);
      const split = T.treasureSplit(150, [a, b], [c]);
      out.split = [...split.pcs.map((x) => x.xp), ...split.companions.map((x) => x.xp)].join();
      out.companions = T.companionsOf([a]).map((x) => x.name).join();
      out.prices = [T.sellPrice(a.items.getName("Probe Rope"), 3), T.sellPrice(a.items.getName("Probe Gem")), T.sellPrice(a.items.getName("Torch"))].join();
      // The Party tab.
      const { openGmDashboard } = await import(`${sys}/gm-dashboard.js`);
      openGmDashboard();
      await wait(1200);
      const app = foundry.applications.instances.get("knavery-gm-dashboard");
      app.changeTab("party", "primary");
      await wait(500);
      const row = (actor) => app.element.querySelector(`.dash-party-row[data-actor-id="${actor.id}"]`);
      const ra = row(a);
      const rb = row(b);
      out.party = {
        tab: !!app.element.querySelector('[data-tab="party"].active'),
        a: ra ? { hp: ra.querySelector(".dash-party-stat.hp")?.textContent.replace(/\s+/g, " ").trim(), unconscious: ra.classList.contains("unconscious"),
          books: ra.querySelector(".dash-party-stat.books")?.textContent.trim(), lit: ra.querySelector(".dash-party-light.lit")?.textContent.trim(),
          slots: ra.querySelector(".dash-party-stat.slots")?.textContent.trim() } : null,
        b: rb ? { wounds: rb.querySelector(".dash-party-stat.wounds")?.textContent.trim() } : null,
        npc: !app.element.querySelector(`.dash-party-row[data-actor-id="${c.id}"]`),
      };
      // AC after HP, wounds' broken heart, rations (red at none), the abilities line (user, 2026-12-13).
      const stat = (r, k) => r?.querySelector(`.dash-party-stat.${k}`);
      out.party.more = {
        order: ra ? [...ra.querySelectorAll(".dash-party-stat")].slice(0, 3).map((e) => [...e.classList].find((k) => k !== "dash-party-stat")).join() : null,
        woundIcon: !!stat(rb, "wounds")?.querySelector("i.fa-heart-crack"),
        ac: stat(ra, "ac")?.textContent.trim() ?? null, acOwn: String(a.system.ac), acPlain: stat(ra, "ac") ? !stat(ra, "ac").classList.contains("overridden") : null,
        rations: stat(ra, "rations")?.textContent.trim() ?? null, loaf: !!stat(ra, "rations")?.querySelector("i.fa-bread-loaf"),
        bRations: { text: stat(rb, "rations")?.textContent.trim() ?? null, none: !!stat(rb, "rations")?.classList.contains("none") },
        abilities: ra?.querySelector(".dash-party-abilities")?.textContent.trim() ?? null,
      };
      const own0 = a.system.acDerived;
      await a.update({ "system.acOverride": own0 + 2 });
      await wait(900);
      out.party.more.acNow = { text: stat(row(a), "ac")?.textContent.trim() ?? null, flagged: !!stat(row(a), "ac")?.classList.contains("overridden"),
        tip: stat(row(a), "ac")?.dataset.tooltipText ?? null, own: own0 };
      await a.update({ "system.acOverride": null });
      await wait(900);
      out.party.more.acBack = stat(row(a), "ac") ? !stat(row(a), "ac").classList.contains("overridden") : null;
      // It keeps up: B heals, and the row follows.
      await b.update({ "system.hp.value": 2 });
      await wait(900);
      out.party.follows = row(b)?.querySelector(".dash-party-stat.hp")?.textContent.replace(/\s+/g, " ").trim();
      row(a)?.querySelector('[data-action="openSheet"]')?.click();
      await wait(900);
      out.party.sheet = !!a.sheet.rendered;
      // The sheet's wounds wear the broken heart too, the drop nowhere.
      out.party.sheetIcon = { heart: !!a.sheet.element?.querySelector(".knavery-summary-strip i.fa-heart-crack"), drop: !!a.sheet.element?.querySelector(".fa-droplet") };
      await a.sheet.close();
      return out;
    }, SYS, { label: "the Party tab" });
    await gm.screenshot({ path: `${SHOTS}/dashboard-party.png` });
    ok(t.rule === "coin" && t.known && t.plays === "1e,custom,custom" && t.gold === "2,250,0",
      "XP for treasure reached the 2e world as 1 XP a coin; 1e's XP for gold (1 per 100c) still plays Knave 1e", JSON.stringify(t));
    ok(t.split === "60,60,30" && t.companions === "Probe Companion" && t.prices === "15,100,0",
      "treasure XP splits evenly with a companion at a half share; items sell at half price rounded down (a 1c torch for nothing), treasure in full", JSON.stringify(t));
    ok(t.party.tab && t.party.a?.hp === "0/6" && t.party.a.unconscious === false && t.party.a.books === "1/2 ready, 0 spells left today"
      && t.party.a.lit === "Torch ×3" && /^\d+\/\d+$/.test(t.party.a.slots ?? "") && t.party.b?.wounds === "1" && t.party.npc,
      "the Party tab shows each player character's HP, wounds, slots, lit lights and spellbooks", JSON.stringify(t.party));
    const pm = t.party.more ?? {};
    ok(pm.order === "hp,ac,wounds" && pm.woundIcon && pm.ac === pm.acOwn && pm.acPlain && pm.abilities === "STR +2 · DEX 0 · CON 0 · INT 0 · WIS 0 · CHA 0",
      "a Party row reads HP, then AC (its sheet's), then wounds under a broken heart; a line under the stats lists the abilities' bonuses", JSON.stringify(pm));
    ok(pm.rations === "2" && pm.loaf && pm.bRations?.text === "0" && pm.bRations.none, "rations, under a loaf of bread: A carries 2; B, with none, reads 0 in red",
      JSON.stringify({ a: pm.rations, loaf: pm.loaf, b: pm.bRations }));
    ok(pm.acNow?.flagged && pm.acNow.text === String(pm.acNow.own + 2) && pm.acNow.tip === `AC for now, changed on the sheet; its own is ${pm.acNow.own}.` && pm.acBack,
      "A's AC changed for now turns its Party AC amber, the tooltip naming its own AC; put back, it is plain again", JSON.stringify({ now: pm.acNow, back: pm.acBack }));
    ok(t.party.sheetIcon?.heart && !t.party.sheetIcon.drop, "the character sheet's wounds wear the broken heart too, and no drop is left", JSON.stringify(t.party.sheetIcon ?? null));
    ok(t.party.follows === "2/5" && t.party.sheet, "the Party tab keeps up with a change, and a name opens the sheet", JSON.stringify(t.party));

    // Treasure brought back, from the XP tab: A and B, with 50 coins typed in.
    const x = await gm.evaluate(async () => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const app = foundry.applications.instances.get("knavery-gm-dashboard");
      app.changeTab("xp", "primary");
      await wait(400);
      const root = app.element;
      const a = game.actors.getName("Probe Party A");
      const b = game.actors.getName("Probe Party B");
      const xp0 = [a.system.xp, b.system.xp];
      const mode = root.querySelector('[name="xpMode"]');
      mode.value = "treasure";
      mode.dispatchEvent(new Event("change", { bubbles: true }));
      for (const actor of [a, b]) {
        const box = root.querySelector(`input[name="xpPc"][value="${actor.id}"]`);
        box.checked = true;
        box.dispatchEvent(new Event("change", { bubbles: true }));
      }
      const coins = root.querySelector('[name="xpCoins"]');
      coins.value = "10";
      coins.dispatchEvent(new Event("input", { bubbles: true }));
      await wait(300);
      const out = {
        shown: !root.querySelector(".dash-xp-treasure")?.hidden, amountHidden: !!root.querySelector(".dash-xp-amount")?.hidden,
        items: [...root.querySelectorAll(".dash-xp-treasure-item:not([hidden])")].map((r) => r.querySelector("span")?.textContent).sort().join(),
        total: root.querySelector(".dash-xp-treasure-total")?.textContent.trim(),
      };
      root.querySelector('[data-action="awardXp"]').click();
      await wait(1500);
      out.xp = [a.system.xp - xp0[0], b.system.xp - xp0[1]].join();
      out.counted = [a.items.getName("Probe Gem").system.treasureCounted, b.items.getName("Probe Idol").system.treasureCounted].join();
      const msg = game.messages.contents.at(-1);
      out.card = msg.getFlag("base-knavery", "treasure");
      out.companionLine = /Probe Companion \(companion, half share\): 30 XP/.test(msg.content);
      await wait(500);
      out.after = root.ownerDocument.querySelectorAll("#knavery-gm-dashboard .dash-xp-treasure-item").length;
      return out;
    });
    await gm.screenshot({ path: `${SHOTS}/dashboard-xp-treasure.png` });
    ok(x.shown && x.amountHidden && x.items === "Probe Gem,Probe Idol" && x.total === "Treasure worth 150c: 150 XP, split among 2 and 1 companion at a half share.",
      "the XP tab's Treasure brought back lists the chosen characters' treasure and adds the coins typed in", JSON.stringify(x));
    ok(x.xp === "60,60" && x.counted === "true,true" && x.card?.coins === 150 && x.companionLine && x.after === 0,
      "the award splits 150 XP among two and a companion at half; each item counts once", JSON.stringify(x));

    // Selling from the Inventory row; Repair is free under 2e attacks.
    const s = await writeInPage(gm, async (sys) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const Q = await import(`${sys}/quality.js`);
      const a = game.actors.getName("Probe Party A");
      foundry.applications.instances.get("knavery-gm-dashboard")?.close();
      await a.sheet.render({ force: true });
      await wait(900);
      a.sheet.changeTab?.("inventory", "primary");
      await wait(300);
      const rowOf = (name) => a.sheet.element.querySelector(`[data-item-id="${a.items.getName(name).id}"]`);
      const out = { sellButton: !!rowOf("Probe Rope")?.querySelector('[data-action="itemSell"]'), gemTag: !!rowOf("Probe Gem")?.querySelector(".treasure-tag") };
      rowOf("Probe Rope").querySelector('[data-action="itemSell"]').click();
      await wait(900);
      const dlg = [...foundry.applications.instances.values()].find((d) => d.element?.classList.contains("knavery-sell"));
      const n = dlg?.element.querySelector('input[name="n"]');
      if (n) { n.value = "2"; n.dispatchEvent(new Event("input", { bubbles: true })); }
      out.line = dlg?.element.querySelector(".kn-sell-price")?.textContent.trim();
      dlg?.element.querySelector('button[data-action="ok"]')?.click();
      await wait(1200);
      out.rope = a.items.getName("Probe Rope")?.system.quantity;
      out.coins = a.system.coins;
      // The gem, treasure: its full value, and the item goes.
      rowOf("Probe Gem").querySelector('[data-action="itemSell"]').click();
      await wait(900);
      const dlg2 = [...foundry.applications.instances.values()].find((d) => d.element?.classList.contains("knavery-sell"));
      dlg2?.element.querySelector('button[data-action="ok"]')?.click();
      await wait(1200);
      out.gem = !!a.items.getName("Probe Gem");
      out.coins2 = a.system.coins;
      // Repair under 2e: a broken item mends for nothing.
      const sword = (await a.createEmbeddedDocuments("Item", [{ name: "Probe Sword", type: "weapon", system: { cost: 20, broken: true } }]))[0];
      await wait(700);
      out.rowRepair = !!rowOf("Probe Sword")?.querySelector('[data-action="itemRepair"]');
      await sword.sheet.render({ force: true });
      await wait(900);
      out.sheetRepair = sword.sheet.element.querySelector(".kn-repair-free")?.textContent.trim();
      out.quality = !!sword.sheet.element.querySelector(".kn-quality-stats");
      sword.sheet.element.querySelector(".kn-repair-free")?.click();
      await wait(1200);
      out.mended = !sword.system.broken;
      out.coins3 = a.system.coins;
      out.free = /Probe Sword is repaired\./.test(game.messages.contents.at(-1)?.content ?? "");
      out.canAfter = Q.canRepair(sword);
      await sword.sheet.close();
      await a.sheet.close();
      return out;
    }, SYS, { label: "selling and free repair" });
    ok(s.sellButton && s.gemTag && s.line === "2 × Probe Rope sells for 10c, half the price." && s.rope === 1 && s.coins === 10,
      "Sell on the Inventory row sells part of a stack for half its price", JSON.stringify(s));
    ok(!s.gem && s.coins2 === 110, "treasure sells for its full value, and the item goes", JSON.stringify(s));
    ok(s.rowRepair && s.sheetRepair === "Repair" && !s.quality && s.mended && s.coins3 === 110 && s.free && !s.canAfter,
      "under Knave 2e attacks a broken item's Repair is free, from the row or the sheet", JSON.stringify(s));

    // The ability taglines follow the edition: 2e (and Custom) the 2e set, 1e its own.
    const h = await writeInPage(gm, async (sys) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const R = await import(`${sys}/rules.js`);
      const a = game.actors.getName("Probe Party A");
      const hints = async () => {
        await a.sheet.render({ force: true });
        await wait(900);
        const out = Object.fromEntries([...a.sheet.element.querySelectorAll(".knavery-ability-hint")].map((el, i) => [["STR", "DEX", "CON", "INT", "WIS", "CHA"][i], el.textContent.trim()]));
        await a.sheet.close();
        return out;
      };
      const out = { e2: await hints() };
      await R.applyRules("1e");
      out.e1 = await hints();
      await game.settings.set("base-knavery", "death-rule", "wounds");
      out.custom = R.abilityHint("CON");
      await R.applyRules("2e");
      return out;
    }, SYS, { label: "the ability taglines by edition" });
    ok(h.e2.CON === "Physical resistance, item slots, wounds" && h.e2.INT === "Lockpicking, alchemy, spells per day"
      && h.e1.CON === "Resisting poison and sickness, item slots, healing" && h.e1.INT === "Lockpicking, alchemy, resisting magic"
      && h.e1.WIS === "Ranged attacks, foraging, navigation, spotting illusions" && h.e1.CHA === "Persuasion, henchmen, blessings"
      && h.e1.STR === h.e2.STR && h.custom === "Physical resistance, item slots, wounds",
      "a 1e world shows the 1e ability taglines (CON healing, INT no spells a day, WIS illusions, CHA henchmen); 2e and Custom the 2e ones", JSON.stringify(h));
  });

  await section("29. Generate a spell (Knave 2e p27), at the GM's request.", async () => {
    // The formula pieces, then probe tables where the world has none (the book's words never ship).
    const g = await writeInPage(gm, async (sys) => {
      const G = await import(`${sys}/spell-generator.js`);
      const parts = G.parseFormula("[Wizard name]’s [Quality]  [Element] [Form]");
      const out = {
        slots: parts.filter((p) => p.slot).map((p) => p.table).join(),
        name: G.spellName(parts.map((p) => (p.slot ? { ...p, word: p.slot.toUpperCase() } : p))),
        plural: [G.slotTable("Colour"), G.slotTable("Body"), G.slotTable("Beast")].join(),
        own: !game.tables.getName(G.FORMULA_TABLE),
      };
      out.missing = out.own ? (await G.rollSpell()).missing?.join() : "";
      const rows = (names) => names.map((name, i) => ({ type: "text", name, range: [i + 1, i + 1], weight: 1 }));
      const made = [];
      if (out.own) {
        made.push((await RollTable.create({ name: G.FORMULA_TABLE, formula: "1d1", results: rows(["[Wizard name]’s [Quality] [Element] [Form]"]) })).id);
        for (const [name, words] of [["Wizard Names", ["Probezar", "Probelda"]], ["Qualities", ["Probe-glowing", "Probe-silent"]],
          ["Elements", ["Probe-frost", "Probe-ash"]], ["Forms", ["Probe-ring", "Probe-veil"]], ["Effects", ["Probe-binding", "Probe-folding"]]]) {
          if (!game.tables.getName(name)) made.push((await RollTable.create({ name, formula: "1d2", results: rows(words) })).id);
        }
      }
      out.made = made;
      return out;
    }, SYS, { label: "the spell formula and probe tables" });
    made.tables.push(...g.made);
    ok(g.slots === "Wizard Names,Qualities,Elements,Forms" && g.name === "WIZARD NAME’s QUALITY ELEMENT FORM" && g.plural === "Colours,Bodies,Beasts",
      "a formula's bracketed words map to their tables, and the name is put back together", JSON.stringify(g));
    ok(!g.own || g.missing === "Spell Formulae", "with no formula table, the generator says which table is missing", JSON.stringify(g));

    // The GM sends the request; Alice's window opens.
    await writeInPage(gm, () => game.knavery.openDashboard(), null, { label: "the GM's dashboard opened" });
    await gm.waitForSelector("#knavery-gm-dashboard", { timeout: T(10000) });
    const D = "#knavery-gm-dashboard";
    await gm.locator(`${D} nav [data-tab="requests"]`).first().click();
    await gm.locator(`${D} input[name="pc"][value="${ids.a}"]`).check();
    await gm.locator(`${D} select[name="check"]`).selectOption("spell:generate");
    const hiddenDiff = await gm.evaluate((d) => document.querySelector(`${d} .dash-request-difficulty`)?.hidden === true, D);
    await gm.locator(`${D} input[name="reason"]`).fill("Probe: the tome in the crypt");
    await gm.locator(`${D} button[data-action="sendRequest"]`).click();
    await alice.waitForSelector(".knavery-spell-gen .kn-spell-gen-words li", { timeout: T(15000) });
    const w = await alice.evaluate(() => {
      const el = document.querySelector(".knavery-spell-gen");
      const words = [...el.querySelectorAll(".kn-spell-gen-words li")];
      return {
        reason: el.querySelector(".roll-reason")?.textContent.trim(), words: words.length,
        first: words[0]?.querySelector(".kn-spell-gen-word")?.textContent.trim(),
        name: el.querySelector('input[name="spellName"]')?.value, buttons: el.querySelectorAll('button[data-action="reroll"]:not([disabled])').length,
      };
    });
    await alice.locator('.knavery-spell-gen button[data-action="reroll"]').first().click();
    await alice.waitForTimeout(T(900));
    const r = await alice.evaluate(() => {
      const el = document.querySelector(".knavery-spell-gen");
      return { open: el.querySelectorAll('button[data-action="reroll"]:not([disabled])').length, marked: el.querySelectorAll(".kn-spell-gen-words .hint").length,
        name: el.querySelector('input[name="spellName"]')?.value };
    });
    await alice.screenshot({ path: `${SHOTS}/spell-generator.png` });
    await alice.locator('.knavery-spell-gen input[name="spellName"]').fill("Probe Circle of Edits");
    await alice.locator('.knavery-spell-gen button[data-action="addBook"]').click();
    await alice.waitForTimeout(T(1500));
    const done = await gm.evaluate((x) => {
      const actor = game.actors.get(x);
      const book = actor.items.getName("Probe Circle of Edits");
      const msg = game.messages.contents.at(-1);
      const line = document.querySelector("#knavery-gm-dashboard .request-log li.state-done")?.textContent.replace(/\s+/g, " ").trim();
      return { book: book?.type, generated: !!book?.getFlag("base-knavery", "generated"), card: msg?.getFlag("base-knavery", "spellGen")?.name,
        line, closed: !document.querySelector(".knavery-spell-gen") };
    }, ids.a);
    const aliceClosed = await alice.evaluate(() => !document.querySelector(".knavery-spell-gen"));
    ok(hiddenDiff && w.reason === "Probe: the tome in the crypt" && w.words >= 2 && !!w.name && w.buttons === w.words,
      "the GM's request opens Alice's window with the reason, the spell's words and its name", JSON.stringify(w));
    ok(r.open === 0 && r.marked === 1 && !!r.name, "one word may be rolled again, and then no other", JSON.stringify(r));
    ok(done.book === "spellbook" && done.generated && done.card === "Probe Circle of Edits" && /Probe Alice PC.*Probe Circle of Edits/.test(done.line ?? "") && aliceClosed,
      "Add puts the spellbook (as Alice worded it) in her inventory, posts the card, and the GM's request reads the spell", JSON.stringify(done));
    await gm.evaluate((x) => {
      game.actors.get(x).items.getName("Probe Circle of Edits")?.delete();
      foundry.applications.instances.get("knavery-gm-dashboard")?.close();
    }, ids.a);
  });

  await section("30. The GM's dashboard button atop the left toolbar, the dashboard's thumb rail, Player Tools.", async () => {
    const hud = await gm.evaluate(() => {
      const b = document.getElementById("knavery-dashboard-hud");
      const controls = document.getElementById("scene-controls");
      const box = (el) => el?.getBoundingClientRect();
      const bb = box(b); const cb = box(controls);
      return {
        there: !!b, inColumn: b?.parentElement?.id === "ui-left-column-1",
        before: !!(b && controls && (b.compareDocumentPosition(controls) & Node.DOCUMENT_POSITION_FOLLOWING)),
        clear: !!(bb && cb && bb.bottom <= cb.top + 0.5), size: Math.round(bb?.width ?? 0),
      };
    });
    const aliceHud = await alice.evaluate(() => !!document.getElementById("knavery-dashboard-hud"));
    await gm.screenshot({ path: `${SHOTS}/hud-button.png`, clip: { x: 0, y: 0, width: 420, height: 420 } });
    await gm.locator("#knavery-dashboard-hud").click();
    await gm.waitForSelector("#knavery-gm-dashboard nav.knavery-tab-rail button", { timeout: T(10000) });
    await gm.waitForTimeout(T(600));
    const rail = await gm.evaluate(() => {
      const app = document.getElementById("knavery-gm-dashboard");
      const nav = app.querySelector("nav.knavery-tab-rail");
      const fb = app.getBoundingClientRect(); const nb = nav.getBoundingClientRect();
      return {
        tabs: [...nav.querySelectorAll("button[data-tab]")].map((b) => b.dataset.tab).join(),
        strips: app.querySelectorAll("nav.tabs:not(.knavery-tab-rail)").length,
        outside: nb.left >= fb.right - 1 || nb.right <= fb.left + 1, visible: nb.width > 20 && nb.height > 100,
        guide: app.querySelectorAll(".dash-difficulty-guide li").length,
        random: nav.querySelector('button[data-tab="dice"]')?.getAttribute("aria-label"),
        events: app.querySelectorAll('section[data-tab="dice"] .dash-events [data-action="rollEvent"]').length,
        solid: getComputedStyle(app).getPropertyValue("--background").trim(),
      };
    });
    await gm.locator('#knavery-gm-dashboard nav.knavery-tab-rail button[data-tab="tools"]').click();
    await gm.waitForTimeout(T(400));
    const tools = await gm.evaluate(() => {
      const app = document.getElementById("knavery-gm-dashboard");
      return {
        active: !!app.querySelector('section[data-tab="tools"].active .dash-toggles'),
        toggles: app.querySelectorAll('section[data-tab="tools"] [data-action="toggleSetting"]').length,
        manager: !!app.querySelector('section[data-tab="market"] .mm-aisles') && !app.querySelector('section[data-tab="tools"] [data-action="marketManager"]'),
        tablesClean: !app.querySelector('section[data-tab="tables"] .dash-toggles, section[data-tab="tables"] [data-action="marketManager"]'),
        tablesImport: !!app.querySelector('section[data-tab="tables"] [data-action="importTable"]'),
      };
    });
    await gm.screenshot({ path: `${SHOTS}/dashboard-rail.png` });
    ok(hud.there && hud.inColumn && hud.before && hud.clear && hud.size >= 48 && !aliceHud,
      "the GM has a big dashboard button atop the left toolbar, clear of the scene controls; Alice has none", JSON.stringify({ hud, aliceHud }));
    ok(rail.tabs === "requests,damage,time,party,dice,xp,market,tools,tables" && rail.strips === 0 && rail.outside && rail.visible && rail.guide === 3 && rail.random === "Dice" && rail.events === 6,
      "the dashboard's pages are on a thumb rail off its edge, with no tab strip; Requests shows the difficulty guide; Dice has the six events", JSON.stringify(rail));
    ok(tools.active && tools.toggles === 6 && tools.manager && tools.tablesClean && tools.tablesImport,
      "Toggles holds the seven switches; the Marketplace page holds the aisles; Tables keeps the importer", JSON.stringify(tools));
    await writeInPage(gm, () => foundry.applications.instances.get("knavery-gm-dashboard")?.close(), null, { label: "the dashboard closed" });
  });

  await section("31. The dashboard names its page, opens the guide and grows the Dice page; the reader's Show to players; linked art credits.", async () => {
    const made31 = await writeInPage(gm, async () => {
      const rows = (names) => names.map((name, i) => ({ type: "text", name, range: [i + 1, i + 1], weight: 1 }));
      const out = [];
      for (const [name, words] of [["Personalities", ["Probe-gruff"]], ["Professions", ["Probe-tanner"]]]) {
        if (!game.tables.getName(name)) out.push((await RollTable.create({ name, formula: "1d1", results: rows(words) })).id);
      }
      return out;
    }, null, { label: "the probe Personalities and Professions tables" });
    made.tables.push(...made31);
    const d = await writeInPage(gm, async (sys) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      // Freshly opened, the dashboard shows the Party page (user, 2026-12-13).
      await foundry.applications.instances.get("knavery-gm-dashboard")?.close();
      await wait(300);
      game.knavery.openDashboard();
      await wait(1200);
      const app = foundry.applications.instances.get("knavery-gm-dashboard");
      const title = () => app.element.querySelector(".window-title")?.textContent.trim();
      const opened = { tab: app.tabGroups.primary, title: title(), shown: !!app.element.querySelector('section[data-tab="party"].active') };
      app.changeTab("requests", "primary");
      await wait(300);
      const out = { first: title(), opened };
      app.changeTab("party", "primary");
      await wait(300);
      out.party = title();
      // Random: the new buttons.
      app.changeTab("dice", "primary");
      await wait(300);
      const sec = app.element.querySelector('section[data-tab="dice"]');
      out.buttons = {
        activity: !!sec.querySelector('[data-table="Activities"]'), surprise: !!sec.querySelector('[data-action="surprise"]'),
        monster: !!sec.querySelector('.dash-fly [data-table="Monsters"]'), npc: !!sec.querySelector('.dash-fly [data-action="quickNpc"]'),
        carousing: !!sec.querySelector('.dash-downtime [data-table="Carousing Mishaps"]'),
        hazard: sec.querySelectorAll('.dash-hazard [data-action="hazard"]').length === 2,
      };
      sec.querySelector('[data-action="quickNpc"]').click();
      await wait(1200);
      const msg = game.messages.contents.at(-1);
      out.npc = { flag: msg.getFlag("base-knavery", "quickNpc") === true, whisper: msg.whisper.length > 0,
        words: /Probe-gruff/.test(msg.content) && /Probe-tanner/.test(msg.content) };
      sec.querySelector('[data-action="surprise"]').click();
      await wait(500);
      out.surprise = { tab: app.tabGroups.primary, check: app.element.querySelector('[name="check"]')?.value,
        reason: /Surprise!/.test(app.element.querySelector('[name="reason"]')?.value ?? ""), title: title() };
      // The guide, from the rail.
      app.element.querySelector('nav.knavery-tab-rail [data-action="openGuide"]')?.click();
      await wait(1500);
      out.guide = [...foundry.applications.instances.values()].some((x) => x.document?.documentName === "JournalEntry" && x.document.pack === "base-knavery.guide" && x.rendered);
      for (const x of [...foundry.applications.instances.values()]) if (x.document?.pack === "base-knavery.guide") await x.close();
      // The reader's Show to players.
      const R = await import(`${sys}/rulebook.js`);
      out.reader = R.hasRulebook?.() ? "book" : "none";
      if (out.reader === "book") {
        R.openRulebook();
        await wait(1500);
        const rd = document.querySelector(".knavery-rulebook .window-header button[data-action=\"showPage\"]");
        out.show = rd?.textContent.trim();
        foundry.applications.instances.get("knavery-rulebook")?.close();
      }
      // The picker's credits.
      const { pickArt } = await import(`${sys}/art.js`);
      pickArt({ current: "", title: "Probe picker", kind: "person", onPick: () => {} });
      await wait(1500);
      out.links = [...document.querySelectorAll(".knavery-portrait-credit a")].map((a) => a.href).join(" ");
      for (const x of [...foundry.applications.instances.values()]) if (x.element?.querySelector?.(".knavery-portrait-gallery")) await x.close();
      return out;
    }, SYS, { label: "the dashboard's pages, guide, reader and picker" });
    await gm.screenshot({ path: `${SHOTS}/dashboard-random.png` });
    ok(d.first === "Game Master's Dashboard: Requests" && d.party === "Game Master's Dashboard: Party",
      "the dashboard's title bar names the open page", JSON.stringify(d));
    ok(d.opened?.tab === "party" && d.opened.shown && d.opened.title === "Game Master's Dashboard: Party",
      "the dashboard opens on the Party page", JSON.stringify(d.opened ?? null));
    ok(Object.values(d.buttons).every(Boolean) && d.npc.flag && d.npc.whisper && d.npc.words,
      "Dice has Activity, Surprise, Monster, NPC and Carousing; a quick NPC is one whispered card from the world's tables", JSON.stringify(d));
    ok(d.surprise.tab === "requests" && d.surprise.check === "ability:WIS" && d.surprise.reason && d.surprise.title === "Game Master's Dashboard: Requests",
      "Surprise sets up a WIS check on Requests", JSON.stringify(d.surprise));
    ok(d.guide, "the rail's Guide button opens the Base Knavery guide", JSON.stringify(d));
    ok(d.reader === "none" || d.show === "Show to players", "the open rulebook shows Show to players in words on its title bar", JSON.stringify(d));
    ok(/jonaspeheim\.itch\.io/.test(d.links) && /game-icons\.net/.test(d.links), "the portrait picker's credits link to each gallery's page", d.links);
    await writeInPage(gm, () => foundry.applications.instances.get("knavery-gm-dashboard")?.close(), null, { label: "the dashboard closed" });
  });

  /* ------------------------------------------------------------------ */
  await section("32. Configure windows (0.3.0): Save stays on the screen, rows scroll, a checkbox sits on its label's line, choice text fits, section headings.", async () => {
    const r = await writeInPage(gm, async () => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const out = {};
      for (const id of ["general", "generation", "inventory", "hacks", "homebrew", "rulebook", "printing"]) {
        const Menu = game.settings.menus.get(`base-knavery.${id}`)?.type;
        const app = new Menu();
        await app.render({ force: true });
        await wait(500);
        const el = app.element;
        const rows = el.querySelector(".knavery-settings-rows");
        const save = el.querySelector('button[type="submit"]');
        const sb = save?.getBoundingClientRect() ?? { bottom: Infinity, height: 0 };
        const wraps = [...rows.querySelectorAll(".form-group")].filter((g) => {
          const box = g.querySelector(':scope > .form-fields > input[type="checkbox"]:only-child');
          const label = g.querySelector(":scope > label");
          if (!box || !label) return false;
          return box.getBoundingClientRect().top >= label.getBoundingClientRect().bottom - 2;
        }).map((g) => g.querySelector("label")?.textContent.trim());
        const ctx = document.createElement("canvas").getContext("2d");
        const overflow = [...rows.querySelectorAll("select")].filter((s) => {
          const cs = getComputedStyle(s);
          ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
          return ctx.measureText(s.selectedOptions[0]?.textContent ?? "").width > s.clientWidth - 30;
        }).map((s) => s.selectedOptions[0]?.textContent);
        out[id] = {
          saveOnScreen: sb.height > 0 && sb.bottom <= window.innerHeight,
          windowOnScreen: el.getBoundingClientRect().bottom <= window.innerHeight + 1,
          rowsScroll: getComputedStyle(rows).overflowY !== "hidden" && getComputedStyle(rows).overflowY !== "visible",
          headings: [...rows.querySelectorAll(".knavery-settings-section")].map((h) => h.textContent.trim()),
          wraps, overflow,
          rows: rows.querySelectorAll(".form-group").length,
          hintless: [...rows.querySelectorAll(".form-group")].filter((g) => !g.querySelector(".hint")).length,
          knavery: el.classList.contains("knavery"),
        };
        await app.close();
      }
      return out;
    }, null, { label: "every Configure window opened and closed" });
    const each = (k) => JSON.stringify(Object.fromEntries(Object.entries(r).map(([id, v]) => [id, v[k]])));
    const all = Object.values(r);
    ok(all.every((m) => m.saveOnScreen && m.windowOnScreen), "every Configure window stays on the screen with its Save button in reach", each("saveOnScreen") + each("windowOnScreen"));
    ok(all.every((m) => m.rowsScroll), "the rows part of every Configure window scrolls when long", each("rowsScroll"));
    ok(all.every((m) => m.wraps.length === 0), "no checkbox falls under its label", each("wraps"));
    ok(all.every((m) => m.overflow.length === 0), "every selected choice fits its box", each("overflow"));
    ok(r.hacks.headings.length === 7 && r.hacks.headings[0] === "Creation" && r.inventory.headings.join() === "Hacks",
      "Rules has its seven section headings and Inventory its Hacks heading", JSON.stringify({ hacks: r.hacks.headings, inventory: r.inventory.headings }));
    ok(all.every((m) => m.knavery), "the Configure windows carry the knavery class, so the shared window rules apply", each("knavery"));
    // Hard-mode wounds and ranged ammo moved to Homebrew Rules (user, 2026-12-13): Rules as Written lost two rows.
    // Hit points: take 5 or roll joined them (user, 2026-12-22): six rows.
    // Career 2 is a failed career and Crossbows take two slots joined them (user, 2026-12-23): eight rows.
    ok(r.hacks.rows >= 18 && r.hacks.hintless >= 4 && r.inventory.rows === 4 && r.homebrew.rows === 8 && r.homebrew.headings.length === 2,
      "Rules as Written lists every rule, some without a hint; Homebrew Rules its eight under two headings; Inventory has four rows",
      JSON.stringify({ hacks: r.hacks.rows, hintless: r.hacks.hintless, homebrew: r.homebrew.rows, homebrewHeadings: r.homebrew.headings, inventory: r.inventory.rows }));
    ok(r.printing.rows === 5 && r.general.rows === 6 && r.general.headings.length === 0,
      "Printing is its own window with its five rows; General has six (the thumb rail side joined it, 2026-12-13; lit lights shining on tokens, 2026-12-20) and no Printing heading (2026-11-15)", JSON.stringify({ printing: r.printing.rows, general: r.general.rows, headings: r.general.headings }));
  });

  /* ------------------------------------------------------------------ */
  await section("33. Toggles (0.3.0): portrait galleries on and off, the random-portrait source, the Marketplace page; the picker's tabs name their artists and wrap a name that does not fit, in smaller type, clipping none; Configure Creation's gallery boxes are the same switches (user, 2026-12-13).", async () => {
    const r = await writeInPage(gm, async (sys) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const art = await import(`${sys}/art.js`);
      const { openGmDashboard } = await import(`${sys}/gm-dashboard.js`);
      const ns = "base-knavery";
      const before = { galleries: foundry.utils.deepClone(game.settings.get(ns, "portrait-galleries")), source: game.settings.get(ns, "random-portrait-source") };
      const out = {};
      // The picker's tabs, every gallery on: the shipped one names Jon Aspeheim; at the picker's width no name is
      // clipped and the row does not overflow, and only a tab whose name took two lines is in the smaller type.
      // Narrowed until a name wraps: it is marked and smaller, the others not, and still nothing is clipped.
      await game.settings.set(ns, "portrait-galleries", {});
      const lines = (el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return new Set([...range.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top))).size;
      };
      const readTabs = (root) => {
        const row = root.querySelector(".knavery-portrait-tabs");
        const tabs = [...root.querySelectorAll(".knavery-portrait-tab")];
        return {
          rowFits: !!row && row.scrollWidth <= row.clientWidth + 1,
          clipped: tabs.filter((t) => t.scrollWidth > t.clientWidth + 1 || t.scrollHeight > t.clientHeight + 1).map((t) => t.dataset.tab),
          marked: tabs.filter((t) => t.classList.contains("kn-tab-wrapped")).map((t) => t.dataset.tab),
          twoLineUnmarked: tabs.filter((t) => !t.classList.contains("kn-tab-wrapped") && lines(t) > 1).map((t) => t.dataset.tab),
          sizes: Object.fromEntries(tabs.map((t) => [t.dataset.tab, parseFloat(getComputedStyle(t).fontSize)])),
        };
      };
      const picker = await art.pickArt({ current: "", title: "Probe", kind: "person", onPick: async () => {} });
      await wait(400);
      out.tabNames = Object.fromEntries([...picker.element.querySelectorAll(".knavery-portrait-tab")].map((b) => [b.dataset.tab, b.textContent.trim()]));
      out.wantShipped = game.i18n.localize("KNAVERY.Art.TabAspeheim");
      out.atWidth = readTabs(picker.element);
      for (let w = 520; w >= 280 && !picker.element.querySelector(".kn-tab-wrapped"); w -= 20) {
        picker.setPosition({ width: w });
        await wait(250);
        out.narrowWidth = w;
      }
      out.narrow = readTabs(picker.element);
      await picker.close();
      await openGmDashboard("tools");
      await wait(700);
      const app = document.getElementById("knavery-gm-dashboard");
      out.galleryButtons = app.querySelectorAll('section[data-tab="tools"] [data-action="toggleGallery"]').length;
      out.sourceSelect = !!app.querySelector('section[data-tab="tools"] select[name="randomPortraitSource"]');
      // Rescan folder: a button on a line of its own under the folder hint (user, 2026-12-13).
      const rescan = app.querySelector('section[data-tab="tools"] [data-action="rescanPortraits"]');
      const folderHint = app.querySelector('section[data-tab="tools"] .dash-yours-folder');
      out.rescan = rescan ? {
        tag: rescan.tagName, inHint: !!rescan.closest(".dash-yours-folder"), alone: rescan.parentElement?.children.length === 1,
        below: !!folderHint && rescan.getBoundingClientRect().top >= folderHint.getBoundingClientRect().bottom - 1,
        label: rescan.textContent.trim(), want: game.i18n.localize("KNAVERY.Art.Refresh"),
      } : null;
      // Lydia off: her tab leaves the picker and no random pick comes from her.
      app.querySelector('[data-action="toggleGallery"][data-id="lydia"]').click();
      await wait(700);
      out.lydiaOff = game.settings.get(ns, "portrait-galleries").lydia === false;
      const lydiaDir = (await art.getLydiaManifest()).sets.characters.portraitDir;
      const picks = [];
      for (let i = 0; i < 25; i++) picks.push((await art.randomPortraitPair("person"))?.img ?? "");
      out.noLydia = picks.every((p) => p && !p.startsWith(lydiaDir));
      const dlg = await art.pickArt({ current: "", title: "Probe", kind: "person", onPick: async () => {} });
      out.tabs = [...dlg.element.querySelectorAll(".knavery-portrait-tab")].map((b) => b.dataset.tab);
      await dlg.close();
      // Configure Creation: five gallery boxes under their heading, Lydia's unticked as the Toggles page left her;
      // unticking Tlomdev and saving switches it off (the picker loses its tab); Reset ticks all five.
      const openCreation = async () => {
        const Menu = game.settings.menus.get(`${ns}.generation`)?.type;
        const win = new Menu();
        await win.render({ force: true });
        await wait(500);
        return win;
      };
      const boxes = (win) => Object.fromEntries([...win.element.querySelectorAll('input[name^="knavery-gallery."]')].map((b) => [b.name.slice(16), b.checked]));
      let win = await openCreation();
      out.creation = {
        boxes: boxes(win), heading: [...win.element.querySelectorAll(".knavery-settings-section")].map((h) => h.textContent.trim()),
        hint: !!win.element.querySelector(".knavery-settings-section-hint"), wantHeading: game.i18n.localize("KNAVERY.Settings.Section.galleries"),
        labels: [...win.element.querySelectorAll('input[name^="knavery-gallery."]')].map((b) => b.closest(".form-group")?.querySelector("label")?.textContent.trim()),
        wantLabels: art.GALLERIES.map((g) => game.i18n.localize(g.label)),
      };
      win.element.querySelector('input[name="knavery-gallery.tlomdev"]').checked = false;
      win.element.querySelector('button[type="submit"]').click();
      await wait(900);
      out.creation.tlomOff = game.settings.get(ns, "portrait-galleries").tlomdev === false;
      out.creation.lydiaStillOff = game.settings.get(ns, "portrait-galleries").lydia === false;
      out.creation.closed = !win.rendered;
      const dlg2 = await art.pickArt({ current: "", title: "Probe", kind: "person", onPick: async () => {} });
      out.creation.tabsAfter = [...dlg2.element.querySelectorAll(".knavery-portrait-tab")].map((b) => b.dataset.tab);
      await dlg2.close();
      // The open dashboard's Toggles page follows: Tlomdev's switch reads off.
      const tlomSwitch = document.querySelector('#knavery-gm-dashboard [data-action="toggleGallery"][data-id="tlomdev"]');
      out.creation.toggleSwitch = !!tlomSwitch && !tlomSwitch.classList.contains("on");
      win = await openCreation();
      out.creation.reopened = boxes(win);
      win.element.querySelector('[data-action="resetDefaults"]').click();
      await wait(300);
      out.creation.reset = boxes(win);
      await win.close();
      out.creation.resetUnsaved = game.settings.get(ns, "portrait-galleries").tlomdev === false;
      // Source = Portraits (Aspeheim): every pick comes from there.
      await game.settings.set(ns, "random-portrait-source", "shipped");
      const shippedDir = (await art.getPortraitManifest()).portraitDir;
      const picks2 = [];
      for (let i = 0; i < 15; i++) picks2.push((await art.randomPortraitPair("person"))?.img ?? "");
      out.allShipped = picks2.every((p) => p.startsWith(shippedDir));
      // Source = Yours with nothing in the folder: a pick still comes, never a blank.
      const customList = game.settings.get(ns, "custom-portrait-list");
      await game.settings.set(ns, "custom-portrait-list", []);
      await game.settings.set(ns, "random-portrait-source", "custom");
      out.fallback = !!(await art.randomPortraitPair("person"))?.img;
      await game.settings.set(ns, "custom-portrait-list", customList);
      // The Marketplace page lists the aisles.
      await openGmDashboard("market");
      await wait(700);
      out.market = app.querySelectorAll('section[data-tab="market"].active .mm-aisle').length;
      await game.settings.set(ns, "portrait-galleries", before.galleries);
      await game.settings.set(ns, "random-portrait-source", before.source);
      foundry.applications.instances.get("knavery-gm-dashboard")?.close();
      return out;
    }, SYS, { label: "the galleries, the portrait source and the Marketplace page" });
    // A picture for the maintainer: the picker at its width and narrowed (a name wrapped, smaller), and Configure
    // Creation's gallery boxes.
    await writeInPage(gm, async (sys) => {
      const art = await import(`${sys}/art.js`);
      const wide = await art.pickArt({ current: "", title: "Probe picker", kind: "person", onPick: async () => {} });
      wide.setPosition({ left: 60, top: 20 });
      const narrow = await art.pickArt({ current: "", title: "Probe picker, narrowed", kind: "person", onPick: async () => {} });
      narrow.setPosition({ left: 60, top: 470, width: 400 });
      const Menu = game.settings.menus.get("base-knavery.generation")?.type;
      const win = new Menu();
      await win.render({ force: true });
      win.setPosition({ left: 620, top: 20 });
      globalThis.knProbeShotApps = [wide, narrow, win];
      await new Promise((res) => setTimeout(res, 900));
    }, SYS, { label: "the picker and Configure Creation opened for a picture" }).catch(() => {});
    await gm.screenshot({ path: `${SHOTS}/chargen-picker-and-galleries.png` });
    await writeInPage(gm, async () => {
      for (const app of globalThis.knProbeShotApps ?? []) await app.close();
      delete globalThis.knProbeShotApps;
    }, null, { label: "the picture's windows closed" }).catch(() => {});
    // A picture of the Toggles page, scrolled to its Rescan folder button.
    await writeInPage(gm, async (sys) => {
      const { openGmDashboard } = await import(`${sys}/gm-dashboard.js`);
      await openGmDashboard("tools");
      await new Promise((res) => setTimeout(res, 800));
      document.querySelector('#knavery-gm-dashboard [data-action="rescanPortraits"]')?.scrollIntoView({ block: "center" });
      await new Promise((res) => setTimeout(res, 400));
    }, SYS, { label: "the Toggles page opened for a picture" }).catch(() => {});
    await gm.locator("#knavery-gm-dashboard").screenshot({ path: `${SHOTS}/dashboard-toggles.png` }).catch(() => {});
    await writeInPage(gm, () => foundry.applications.instances.get("knavery-gm-dashboard")?.close(), null, { label: "the dashboard closed after the pictures" }).catch(() => {});
    ok(r.tabNames?.shipped === "Jon Aspeheim" && r.wantShipped === "Jon Aspeheim" && r.tabNames.lydia && r.tabNames.tlomdev,
      "the picker's shipped gallery tab reads \"Jon Aspeheim\", named for its artist like Lydia Comer's and Tlomdev's", JSON.stringify(r.tabNames));
    const at = r.atWidth ?? {};
    ok(at.rowFits && !at.clipped?.length && !at.twoLineUnmarked?.length,
      "at the picker's width no tab name is clipped, the row does not overflow, and no name takes two lines in the full size", JSON.stringify(at));
    const nw = r.narrow ?? {};
    const small = nw.marked?.length ? nw.sizes[nw.marked[0]] : null;
    const others = Object.entries(nw.sizes ?? {}).filter(([id]) => !nw.marked?.includes(id)).map(([, v]) => v);
    ok(nw.marked?.length >= 1 && small < Math.min(...others) && others.every((v) => v === others[0]) && nw.rowFits && !nw.clipped?.length && !nw.twoLineUnmarked?.length,
      "narrowed until a name wraps, that tab alone drops to the smaller type, and still no name is clipped", JSON.stringify({ width: r.narrowWidth, ...nw }));
    const c = r.creation ?? {};
    ok(c.boxes && Object.keys(c.boxes).join() === "custom,shipped,lydia,tlomdev,gameicons" && c.boxes.lydia === false
      && Object.entries(c.boxes).every(([id, on]) => id === "lydia" || on) && c.heading?.includes(c.wantHeading) && c.hint && c.labels?.join() === c.wantLabels?.join(),
    "Configure Creation lists a box per gallery under Portrait galleries (Yours, Jon Aspeheim, Lydia Comer, Tlomdev, Icons), Lydia's unticked as the Toggles page left her",
    JSON.stringify(c));
    ok(c.tlomOff && c.lydiaStillOff && c.closed && !c.tabsAfter?.includes("tlomdev") && c.tabsAfter.includes("shipped") && c.toggleSwitch,
      "unticking Tlomdev and saving switches it off: the picker loses its tab, Lydia stays off, and the open Toggles page shows its switch off", JSON.stringify(c));
    ok(c.reopened?.tlomdev === false && c.reset && Object.values(c.reset).every(Boolean) && c.resetUnsaved,
      "reopened, the window shows Tlomdev unticked; Reset ticks all five (nothing saved until Save)", JSON.stringify({ reopened: c.reopened, reset: c.reset, unsaved: c.resetUnsaved }));
    ok(r.galleryButtons === 5 && r.sourceSelect, "Toggles lists the five galleries and the random-portrait source", JSON.stringify(r));
    ok(r.rescan?.tag === "BUTTON" && !r.rescan.inHint && r.rescan.alone && r.rescan.below && r.rescan.label === r.rescan.want,
      "Toggles: Rescan folder is a button on a line of its own, under the folder hint", JSON.stringify(r.rescan ?? null));
    ok(r.lydiaOff && r.noLydia && !r.tabs.includes("lydia") && r.tabs.includes("shipped"), "a gallery switched off leaves the picker and the random pool", JSON.stringify(r));
    ok(r.allShipped, "a named source gives every random portrait from that gallery", JSON.stringify(r));
    ok(r.fallback, "an empty Yours folder as the source still gives a portrait (from the rest, with a warning)", JSON.stringify(r));
    ok(r.market >= 1, "the Marketplace page lists the aisles", JSON.stringify(r));
  });

  /* ------------------------------------------------------------------ */
  await section("34. Combat by side (0.3.0): the 2e leaders' check, kept rounds, Next side, the tracker's side headers and acted ticks, auto-defeated, surprise, the Combat page.", async () => {
    const r = await writeInPage(gm, async ([sys, pcId]) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const ns = "base-knavery";
      const before = { rule: game.settings.get(ns, "initiative-rule"), attack: game.settings.get(ns, "attack-rule"), death: game.settings.get(ns, "death-rule") };
      const out = {};
      const pc = game.actors.get(pcId);
      await game.settings.set(ns, "initiative-rule", "2e-leaders");
      await game.settings.set(ns, "attack-rule", "knave2e");
      const foes = [];
      for (const n of ["Probe Side A", "Probe Side B"]) foes.push(await Actor.create({ name: n, type: "npc", system: { role: "monster", level: 2, hp: { value: 4, max: 4 } } }));
      const combat = await Combat.create({});
      await combat.createEmbeddedDocuments("Combatant", [{ actorId: pc.id }, ...foes.map((f) => ({ actorId: f.id }))]);
      const t0 = Date.now() - 1000;
      const msgs = () => game.messages.filter((m) => m.getFlag(ns, "groupInitiative") !== undefined && m.timestamp >= t0);
      await combat.startCombat();
      const g1 = combat.getFlag(ns, "groupInitiative");
      out.start = { how: g1?.how, round: g1?.round, msgs: msgs().length, flavor: msgs().at(-1)?.flavor ?? "", inits: combat.combatants.map((c) => c.initiative).sort() };
      const leaders = combat.pickLeaders();
      out.leaders = { pc: leaders.pc?.actor?.id === pc.id, enemyLevel: leaders.enemy?.actor?.system.level };
      await combat.nextRound();
      const g2 = combat.getFlag(ns, "groupInitiative");
      out.kept = { how: g2?.how, round: g2?.round, same: g2?.pcsFirst === g1?.pcsFirst, msgs: msgs().length };
      // Next side: from the first combatant, the turn jumps to the other side's first.
      await combat.update({ turn: 0 });
      const firstSide = combat.combatant?.actor?.type;
      await combat.nextSide();
      out.nextSide = { from: firstSide, to: combat.combatant?.actor?.type, turn: combat.turn };
      // The tracker: two side headers, the acting one lit, the Next side button, an acted tick.
      await ui.combat.render({ force: true });
      await wait(600);
      const el = ui.combat.element;
      out.tracker = {
        headers: [...el.querySelectorAll(".knavery-side")].map((h) => h.dataset.side + (h.classList.contains("acting") ? "*" : "")),
        nextSide: !!el.querySelector(".knavery-next-side"),
        noNumbers: !el.querySelector(".token-initiative"),
        ticks: el.querySelectorAll(".knavery-acted").length,
      };
      const first = combat.combatants.get(el.querySelector("li.combatant")?.dataset.combatantId);
      await first.setFlag(ns, "acted", true);
      await wait(500);
      out.acted = !!ui.combat.element.querySelector(`li.combatant[data-combatant-id="${first.id}"].acted`);
      await combat.nextRound();
      out.actedCleared = first.getFlag(ns, "acted") === undefined;
      // Auto-defeated: a foe at 0 HP is marked defeated and dead; healed, it stands again.
      const foe = foes[0];
      await foe.applyDamage(10, { source: "probe" });
      await wait(400);
      const fc = combat.combatants.find((c) => c.actor === foe);
      out.down = { defeated: fc?.isDefeated === true, dead: foe.statuses.has(CONFIG.specialStatusEffects.DEFEATED) };
      await foe.update({ "system.hp.value": 3 });
      await wait(600);
      out.up = { defeated: fc?.isDefeated === true, dead: foe.statuses.has(CONFIG.specialStatusEffects.DEFEATED) };
      // Surprise sets the round without a roll.
      await combat.setSurprise(false);
      const g3 = combat.getFlag(ns, "groupInitiative");
      out.surprise = { how: g3?.how, pcsFirst: g3?.pcsFirst };
      // The Combat page.
      const { openGmDashboard } = await import(`${sys}/gm-dashboard.js`);
      await openGmDashboard("damage");
      await wait(700);
      const app = document.getElementById("knavery-gm-dashboard");
      const q = (s) => !!app.querySelector(`section[data-tab="damage"] ${s}`);
      out.page = {
        roll: q('[data-action="rollInitiativeNow"]'), next: q('[data-action="nextSide"]'), they: q('[data-action="surpriseSide"][data-side="they"]'),
        defeated: q('[data-action="markDefeated"]'), rally: q('[data-action="rallySelected"]'), leaders: q('select[name="leaderPc"]') && q('select[name="leaderEnemy"]'),
        presets: app.querySelectorAll('section[data-tab="damage"] select[name="dmgPreset"] option').length,
        state: app.querySelector('section[data-tab="damage"] .dash-combat-state')?.textContent ?? "",
      };
      const preset = app.querySelector('select[name="dmgPreset"]');
      preset.value = "lightning";
      preset.dispatchEvent(new Event("change", { bubbles: true }));
      out.page.formula = app.querySelector('[name="dmgFormula"]').value;
      // Under Knave 1e: no Rally (1e attacks), no Direct box (1e death: no wounds), the 1e d6 rule shows no leaders.
      await game.settings.set(ns, "attack-rule", "knave1e");
      await game.settings.set(ns, "death-rule", "knave1e");
      await game.settings.set(ns, "initiative-rule", "1e-d6");
      await openGmDashboard("damage");
      await wait(700);
      out.page1e = { rally: q('[data-action="rallySelected"]'), direct: q('[name="dmgDirect"]'), leaders: q('select[name="leaderPc"]') };
      foundry.applications.instances.get("knavery-gm-dashboard")?.close();
      await combat.delete();
      for (const f of foes) await f.delete();
      for (const m of msgs()) await m.delete();
      await game.settings.set(ns, "initiative-rule", before.rule);
      await game.settings.set(ns, "attack-rule", before.attack);
      await game.settings.set(ns, "death-rule", before.death);
      return out;
    }, [SYS, ids.a], { label: "the combat by side run" });
    ok(r.start.how === "leaders" && r.start.round === 1 && r.start.msgs === 1 && /Round 1/.test(r.start.flavor) && r.start.inits.join() === "1,1,2" || r.start.inits.join() === "1,2,2",
      "Begin Combat under Knave 2e rolls the leaders' CHA check once and lines up the sides", JSON.stringify(r.start));
    ok(r.leaders.pc && r.leaders.enemyLevel === 2, "the leaders are the party's highest CHA and the enemies' highest level", JSON.stringify(r.leaders));
    ok(r.kept.how === "kept" && r.kept.round === 2 && r.kept.same && r.kept.msgs === 1, "round 2 keeps the order with no new roll", JSON.stringify(r.kept));
    ok(r.nextSide.from !== r.nextSide.to && r.nextSide.turn > 0, "Next side jumps the turn to the other side", JSON.stringify(r.nextSide));
    ok(r.tracker.headers.length === 2 && r.tracker.headers.some((h) => h.endsWith("*")) && r.tracker.nextSide && r.tracker.noNumbers && r.tracker.ticks >= 3,
      "the tracker shows two side headers (the acting one lit), no side numbers, acted ticks and Next side", JSON.stringify(r.tracker));
    ok(r.acted && r.actedCleared, "an acted tick marks the row and clears at the next round", JSON.stringify({ acted: r.acted, cleared: r.actedCleared }));
    ok(r.down.defeated && r.down.dead && !r.up.defeated && !r.up.dead, "a foe at 0 HP is marked defeated and dead; healed, both come off", JSON.stringify({ down: r.down, up: r.up }));
    ok(r.surprise.how === "surprise" && r.surprise.pcsFirst === false, "We are surprised puts the enemies first without a roll", JSON.stringify(r.surprise));
    ok(r.page.roll && r.page.next && r.page.they && r.page.defeated && r.page.rally && r.page.leaders && r.page.presets === 6 && r.page.formula === "3d6" && /Round/.test(r.page.state),
      "the Combat page has the fight's state, initiative, Next side, surprise, Mark defeated, Rally, the leaders and the hazard presets", JSON.stringify(r.page));
    ok(!r.page1e.rally && !r.page1e.direct && !r.page1e.leaders, "under Knave 1e the page hides Rally, Direct damage and the leaders", JSON.stringify(r.page1e));
  });

  /* ------------------------------------------------------------------ */
  await section("35. Rules found by the audit (0.3.0): a rest eats a ration, a built-in name when the Names table is a shell, companions from Create NPC, the GM's third career, the spell save line, Carouse and Forage.", async () => {
    const r = await writeInPage(gm, async ([sys, pcId]) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const ns = "base-knavery";
      const out = {};
      const pc = game.actors.get(pcId);
      const cg = await import(`${sys}/character-generator.js`);
      const { builtInName } = await import(`${sys}/names.js`);
      out.builtIn = builtInName();
      out.rolledName = await cg.rollFullName();
      // A rest eats a ration.
      for (const i of pc.items.filter((x) => /\brations?\b/i.test(x.name))) await i.delete();
      await pc.createEmbeddedDocuments("Item", [{ name: "Rations", type: "item", system: { quantity: 2, slots: 1 } }]);
      await pc.rest({ slept: true, ate: true, haven: false });
      out.rationsLeft = pc.items.find((x) => /\brations?\b/i.test(x.name))?.system.quantity ?? 0;
      const restCard = game.messages.contents.at(-1)?.content ?? "";
      out.ateLine = /Ate a ration/.test(restCard);
      // Companions from Create NPC.
      const { createNpc } = await import(`${sys}/npc-generator.js`);
      const comp = await createNpc({ kind: "companion", name: "Probe Companion", employer: pc.id });
      out.companion = { role: comp?.system.role, employer: comp?.system.employer, hp: comp?.system.hp.max };
      comp?.sheet.close();
      await comp?.delete();
      // The spell save line on a cast card (Knave 1e: no level prompt). The book and the cast count come first,
      // so nothing but the spell rule changes after them: each change, a real one, re-prepares the knave alone,
      // whose daily cap follows at once, and a knave at the INT total under int-per-day casts under book-per-day.
      const rule = game.settings.get(ns, "spell-rule");
      const castBefore = pc.system.spellsCastToday;
      const [book] = await pc.createEmbeddedDocuments("Item", [{ name: "Probe Spell", type: "spellbook", system: { slots: 1, description: "<p>x</p>" } }]);
      await game.settings.set(ns, "spell-rule", "book-per-day");
      await pc.update({ "system.spellsCastToday": pc.abilityBonus("INT") }, { knNoLog: true });
      await game.settings.set(ns, "spell-rule", "int-per-day");
      out.capInt = pc.system.spellCap;
      await game.settings.set(ns, "spell-rule", "book-per-day");
      out.capBook = pc.system.spellCap;
      const { castSpell } = await import(`${sys}/rolls.js`);
      out.castAtTotal = (await castSpell(pc, book)) === true;
      await wait(300);
      out.saveLine = /kn-spell-save/.test(game.messages.contents.at(-1)?.content ?? "");
      await book.delete();
      await pc.update({ "system.spellsCastToday": castBefore }, { knNoLog: true });
      await game.settings.set(ns, "spell-rule", rule);
      // The dashboard's Carouse (Dice) and Forage (Time, travel mode) buttons.
      const { openGmDashboard } = await import(`${sys}/gm-dashboard.js`);
      await openGmDashboard("dice");
      await wait(600);
      const app = document.getElementById("knavery-gm-dashboard");
      out.carouse = !!app.querySelector('section[data-tab="dice"] [data-action="carouse"]');
      const { setClock, clock } = await import(`${sys}/hazard.js`);
      const mode = clock().mode;
      await setClock({ mode: "travel" });
      await openGmDashboard("time");
      await wait(600);
      out.forage = !!app.querySelector('section[data-tab="time"] [data-action="forage"]');
      await setClock({ mode });
      foundry.applications.instances.get("knavery-gm-dashboard")?.close();
      return out;
    }, [SYS, ids.a], { label: "the audit's rules run" });
    ok(/^\S+ \S+$/.test(r.builtIn) && typeof r.rolledName === "string" && r.rolledName.length > 3, "a new knave always gets a name: the table's, else the system's own list", JSON.stringify({ builtIn: r.builtIn, rolled: r.rolledName }));
    ok(r.rationsLeft === 1 && r.ateLine, "a rest with a meal eats one ration and says so", JSON.stringify({ left: r.rationsLeft, line: r.ateLine }));
    ok(r.companion.role === "companion" && r.companion.employer === ids.a && r.companion.hp === 3, "Create NPC makes a companion of a knave", JSON.stringify(r.companion));
    ok(r.capInt === true && r.capBook === false && r.castAtTotal,
      "the spell rule changed alone re-prepares the knaves: the daily cap follows at once, and a knave at the INT total casts under book-per-day",
      JSON.stringify({ capInt: r.capInt, capBook: r.capBook, cast: r.castAtTotal }));
    ok(r.saveLine, "a cast card carries the save line", String(r.saveLine));
    ok(r.carouse && r.forage, "Dice has Carouse; Time (travel) has Forage", JSON.stringify({ carouse: r.carouse, forage: r.forage }));
  });

  /* ------------------------------------------------------------------ */
  await section("36. Create Item: the kinds and their pre-filled fields, a Roll held by a missing table, one of each kind into the Items directory, a weapon into a character's inventory, gear onto a world aisle.", async () => {
    const CI = "#knavery-create-item";
    const pick = async (kind) => {
      await gm.locator(`${CI} .kn-ci-kind:has(input[value="${kind}"])`).click();
      await gm.waitForTimeout(T(700));
    };
    await gm.evaluate(async (sys) => { const m = await import(`${sys}/create-item.js`); m.openCreateItem(); }, SYS);
    await gm.waitForSelector(`${CI} .kn-ci-kinds`, { timeout: T(10000) });
    const win = await gm.evaluate((sel) => {
      const el = document.querySelector(sel);
      const f = el.elements;
      return {
        kinds: [...el.querySelectorAll('.kn-ci-kinds input[name="kind"]')].map((i) => i.value),
        checked: el.querySelector('.kn-ci-kinds input[name="kind"]:checked')?.value,
        damage: f.damage?.value, hands: f.hands?.value, slots: f.slots?.value, cost: Number(f.cost?.value),
        band: [...(f.band?.options ?? [])].find((o) => o.selected)?.value,
        where: [...f.where.options].map((o) => o.value),
        groups: [...el.querySelectorAll('select[name="where"] optgroup')].map((g) => g.label),
        nameRoll: !!el.querySelector('button[data-action="rollName"]'), effectRoll: !!el.querySelector('button[data-action="rollEffect"]'),
        knavery: el.classList.contains("knavery") && el.classList.contains("knavery-create-item"),
      };
    }, CI);
    await gm.screenshot({ path: `${SHOTS}/create-item.png` });
    ok(win.kinds.join() === "weapon,armor,gear,potion,relic,spellbook,chaos" && win.checked === "weapon", "the window offers the seven kinds, Weapon first", JSON.stringify(win.kinds));
    ok(win.damage === "d6" && win.hands === "1" && win.slots === "1" && win.cost > 0 && win.band !== "", "a weapon comes pre-filled: d6, one hand, one slot, a price on the world's price list", JSON.stringify(win));
    ok(win.where[0] === "world" && win.where.includes(`actor:${ids.a}`) && win.groups.length >= 2, "Create into offers the Items directory, the world's actors and the aisles", JSON.stringify({ where: win.where.slice(0, 3), groups: win.groups }));
    ok(win.nameRoll && win.effectRoll && win.knavery, "a Roll sits beside the name and beside the effect; the window carries the knavery class", JSON.stringify(win));

    // Armor: the die and hands go, the type and points come (a piece: 1 point on the 2e list; 1e's
    // brigandine line of 2 for a piece of no named type); no table names armor, so no Roll by its name.
    await pick("armor");
    const armor = await gm.evaluate((sel) => {
      const f = document.querySelector(sel).elements;
      return {
        damage: !!f.damage, points: f.points?.value, type: f.armorType?.value, list: game.settings.get("base-knavery", "price-list"),
        nameRoll: !!document.querySelector(`${sel} button[data-action="rollName"]`), effectRoll: !!document.querySelector(`${sel} button[data-action="rollEffect"]`),
      };
    }, CI);
    const piece = armor.list === "knave1e" ? 2 : 1;
    ok(!armor.damage && armor.points === String(piece) && armor.type === "other" && !armor.nameRoll && armor.effectRoll, "Armor: points and a type instead of a die; a Roll for the effect only", JSON.stringify(armor));

    // A missing table holds its Roll and names itself. A relic's name needs Symbols and Domains; a world
    // that has Symbols (the real book built) lends it for the check and gets it back.
    const held = await writeInPage(gm, async () => {
      const t = game.tables.getName("Symbols");
      if (t) await t.update({ name: "Probe held Symbols" });
      return t?.id ?? null;
    }, null, { label: "Symbols lent for the check" });
    try {
      await pick("relic");
      const relic = await gm.evaluate((sel) => {
        const b = document.querySelector(`${sel} button[data-action="rollName"]`);
        return { disabled: b?.disabled, tip: b?.dataset.tooltip ?? "", wrapTip: b?.closest(".kn-ci-roll-wrap")?.dataset.tooltip ?? "", badge: document.querySelector(sel).elements.badge?.value };
      }, CI);
      ok(relic.disabled === true && /Symbols/.test(relic.tip) && relic.tip === relic.wrapTip && relic.badge === "relic",
        "a relic's name Roll is held while the world lacks Symbols; its tooltip names the table; the relic badge is set", JSON.stringify(relic));
    } finally {
      if (held) await writeInPage(gm, async (id) => game.tables.get(id)?.update({ name: "Symbols" }), held, { label: "Symbols given back" });
    }

    // A potion from the window into the Items directory: the effect's lines become its description, its sheet opens.
    await pick("potion");
    await gm.locator(`${CI} input[name="name"]`).fill("Probe Potion");
    await gm.locator(`${CI} textarea[name="description"]`).fill("Probe effect\nProbe taste");
    await gm.locator(`${CI} select[name="where"]`).selectOption("world");
    await gm.locator(`${CI} button[type="submit"]`).click();
    await gm.waitForSelector(".knavery.sheet.item", { timeout: T(10000) });
    await gm.waitForTimeout(T(800)); // the window closes with core's fade
    const potion = await gm.evaluate(() => {
      const i = game.items.getName("Probe Potion");
      return {
        type: i?.type, kind: i?.system.kind, uses: i?.system.uses, slots: i?.system.slots, desc: i?.system.description,
        open: !!i && [...foundry.applications.instances.values()].some((a) => a.document?.id === i.id),
        windowGone: !document.getElementById("knavery-create-item"),
      };
    });
    ok(potion.type === "item" && potion.kind === "potion" && potion.uses?.max === 1 && potion.uses?.value === 1 && potion.slots === 1,
      "Create makes the potion: an item with the potion badge, one use, one slot", JSON.stringify(potion));
    ok(potion.desc === "<p>Probe effect</p><p>Probe taste</p>" && potion.open && potion.windowGone,
      "the effect's lines are its description; its sheet opens and the window closes", JSON.stringify(potion));

    // The other kinds into the Items directory by the module's own call; a weapon into Alice's inventory; gear onto a world aisle.
    const made = await writeInPage(gm, async ([sys, pcId]) => {
      const m = await import(`${sys}/create-item.js`);
      const { marketPrefix } = await import(`${sys}/marketplace.js`);
      const out = {};
      for (const kind of ["weapon", "armor", "gear", "relic", "spellbook", "chaos"]) {
        const item = await m.createItem({ ...m.kindDefaults(kind), name: `Probe ${kind}` }, "world");
        out[kind] = {
          type: item?.type, kind: item?.system.kind, slots: item?.system.slots, chaos: item?.system.chaos, qmax: item?.system.quality?.max,
          damage: item?.system.damage, points: item?.system.points, world: !!game.items.get(item?.id),
        };
      }
      const pc = game.actors.get(pcId);
      const blade = await m.createItem({ ...m.kindDefaults("weapon"), name: "Probe Blade", hands: 2 }, `actor:${pcId}`);
      out.blade = { owned: blade?.parent?.id === pcId, type: blade?.type, hands: blade?.system.hands, inList: pc.items.getName("Probe Blade")?.id === blade?.id };
      const aisle = await RollTable.create({ name: `${marketPrefix()}Probe Aisle`, formula: "1d1", replacement: true });
      const lamp = await m.createItem({ ...m.kindDefaults("gear"), name: "Probe Lamp", cost: 20 }, `aisle:${aisle.uuid}`);
      const row = aisle.results.contents[0];
      out.aisle = {
        rows: aisle.results.size, linked: row?.documentUuid === lamp?.uuid, isDoc: row?.type === CONST.TABLE_RESULT_TYPES.DOCUMENT,
        formula: aisle.formula, range: row?.range, inWorld: !!game.items.get(lamp?.id), cost: lamp?.system.cost,
      };
      for (const app of [...foundry.applications.instances.values()]) if (app.document?.name?.startsWith("Probe ")) await app.close();
      for (const i of game.items.filter((x) => x.name.startsWith("Probe "))) await i.delete();
      await pc.items.getName("Probe Blade")?.delete();
      await aisle.delete();
      return out;
    }, [SYS, ids.a], { label: "the other kinds created" });
    ok(made.weapon.type === "weapon" && made.weapon.damage === "d6" && made.weapon.slots === 1 && made.weapon.qmax === 3 && made.weapon.world,
      "a weapon: type weapon, d6, one slot, quality 3", JSON.stringify(made.weapon));
    ok(made.armor.type === "armor" && made.armor.points === piece && made.armor.qmax === piece + 2, "armor: type armor, the list's points for a piece, quality points + 2", JSON.stringify(made.armor));
    ok(made.gear.type === "item" && made.gear.kind === "ordinary" && made.gear.slots === 1 && made.relic.type === "item" && made.relic.kind === "relic",
      "gear is an ordinary one-slot item; a relic wears the relic badge", JSON.stringify({ gear: made.gear, relic: made.relic }));
    ok(made.spellbook.type === "spellbook" && made.spellbook.chaos === false && made.chaos.type === "spellbook" && made.chaos.chaos === true,
      "a spellbook, and a chaos spellbook with its chaos flag", JSON.stringify({ spellbook: made.spellbook, chaos: made.chaos }));
    ok(made.blade.owned && made.blade.type === "weapon" && made.blade.hands === 2 && made.blade.inList, "a two-handed weapon created into Alice's inventory", JSON.stringify(made.blade));
    ok(made.aisle.rows === 1 && made.aisle.linked && made.aisle.isDoc && made.aisle.formula === "1d1" && made.aisle.range?.join() === "1,1" && made.aisle.inWorld && made.aisle.cost === 20,
      "gear created onto a world aisle: in the Items directory, linked from the aisle's one row, the die matching", JSON.stringify(made.aisle));
    await closeDialogs();
  });

  /* ------------------------------------------------------------------ */
  await section("37. Review #3 fixes (0.3.0): the leaders' check reads a monster's level, a player-advanced round clears the ticks, a hand-applied Unconscious survives damage, the ideal die on the card's Roll damage, one row per drop after other pages redrew, the Combat page follows the fight, a second spell request joins the window, no Rally card under 1e, a 2e world on Individual reads as 2e, the hazard preset's Source.", async () => {
    const first = await writeInPage(gm, async ([sys, pcId]) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const ns = "base-knavery";
      const out = { before: { rule: game.settings.get(ns, "initiative-rule"), attack: game.settings.get(ns, "attack-rule"), death: game.settings.get(ns, "death-rule") } };
      const pc = game.actors.get(pcId);
      await pc.update({ "system.hp.value": 4, "system.hp.max": 4, "system.wounds": 0 });
      await game.settings.set(ns, "initiative-rule", "2e-leaders");
      await game.settings.set(ns, "attack-rule", "knave2e");
      await game.settings.set(ns, "death-rule", "knave2e");
      const foe = await Actor.create({ name: "Probe Lvl Three", type: "npc", system: { role: "monster", level: 3, hp: { value: 6, max: 6 } } });
      const combat = await Combat.create({});
      await combat.createEmbeddedDocuments("Combatant", [{ actorId: pc.id }, { actorId: foe.id }]);
      out.t0 = Date.now() - 1000;
      await combat.startCombat();
      await wait(400);
      // (a) The monster leader defends at 11 + its level: its schema holds a CHA of 0, which the old code read.
      out.flavor = game.messages.filter((m) => m.getFlag(ns, "groupInitiative") !== undefined && m.timestamp >= out.t0).at(-1)?.flavor ?? "";
      // (f) The Combat page follows the fight: Next side from anywhere redraws its state line.
      const { openGmDashboard } = await import(`${sys}/gm-dashboard.js`);
      await openGmDashboard("damage");
      await wait(700);
      const app = () => document.getElementById("knavery-gm-dashboard");
      const state = () => app()?.querySelector('section[data-tab="damage"] .dash-combat-state')?.textContent ?? "";
      const s1 = state();
      await combat.nextSide();
      await wait(800);
      out.page = { before: s1, after: state() };
      // (j) The hazard preset's Source is the hazard's name from its own key, not parsed out of the label.
      const preset = app().querySelector('select[name="dmgPreset"]');
      const source = app().querySelector('[name="dmgSource"]');
      source.value = "";
      preset.value = "onfire";
      preset.dispatchEvent(new Event("change", { bubbles: true }));
      out.presetSource = source.value;
      foundry.applications.instances.get("knavery-gm-dashboard")?.close();
      // (b) A tick for Alice's row; Alice advances the round next.
      await combat.combatants.find((c) => c.actor === pc).setFlag(ns, "acted", true);
      out.round = combat.round;
      return out;
    }, [SYS, ids.a], { label: "the first combat steps" });
    // Alice ends the round: a player may write `round`; the active GM's client clears the ticks and rolls.
    const advanced = await writeInPage(alice, async () => {
      const c = game.combat;
      if (!c) return { round: null };
      await c.update({ round: c.round + 1 });
      return { round: c.round };
    }, null, { label: "Alice ended the round" });
    const r = await writeInPage(gm, async ([sys, pcId, t0, before]) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const ns = "base-knavery";
      const out = {};
      const pc = game.actors.get(pcId);
      const combat = game.combat;
      const foe = game.actors.getName("Probe Lvl Three");
      await wait(1200);
      const pcc = combat.combatants.find((c) => c.actor === pc);
      out.playerRound = { round: combat.round, tick: pcc.getFlag(ns, "acted"), rolled: combat.getFlag(ns, "groupInitiative")?.round };
      // (c) An Unconscious the GM applied by hand survives damage and healing (2e: the system never sets it).
      await pc.toggleStatusEffect("unconscious", { active: true });
      await pc.applyDamage(1, { source: "probe" });
      await wait(700);
      out.manualKept = pc.statuses.has("unconscious") && !pc.getFlag(ns, "autoUnconscious");
      await pc.toggleStatusEffect("unconscious", { active: false });
      // Under Knave 1e's death rule the system's own Unconscious comes and goes with HP.
      await game.settings.set(ns, "death-rule", "knave1e");
      await pc.update({ "system.hp.value": 1 });
      await pc.applyDamage(1, { source: "probe" });
      await wait(700);
      out.auto = { down: pc.statuses.has("unconscious"), flag: pc.getFlag(ns, "autoUnconscious") === true };
      await pc.update({ "system.hp.value": 3 });
      await wait(700);
      out.auto.up = !pc.statuses.has("unconscious") && pc.getFlag(ns, "autoUnconscious") === undefined;
      await game.settings.set(ns, "death-rule", "knave2e");
      // (d) The card's Roll damage honours the Ideal weapon tick (and the natural 20 with it).
      const { rollDamage, rollMorale } = await import(`${sys}/rolls.js`);
      out.ideal = (await rollDamage(pc, { formula: "1d6", ideal: true, targets: [] }))?.formula;
      out.idealCrit = (await rollDamage(pc, { formula: "1d6", ideal: true, crit: true, targets: [] }))?.formula;
      // (i) No Rally button on a failed morale card under Knave 1e attacks; one under 2e.
      await foe.update({ "system.morale": 1 });
      await game.settings.set(ns, "attack-rule", "knave1e");
      await rollMorale(foe);
      await wait(300);
      const card1e = game.messages.contents.at(-1)?.content ?? "";
      await game.settings.set(ns, "attack-rule", "knave2e");
      await rollMorale(foe);
      await wait(300);
      const card2e = game.messages.contents.at(-1)?.content ?? "";
      out.rally = { breaks1e: /MoraleBreaks|breaks/i.test(card1e) || card1e.includes("failure"), rally1e: card1e.includes("data-kn-rally"), rally2e: card2e.includes("data-kn-rally") };
      // (e) One row per drop on a world aisle after other pages redrew (each redraw used to add a drop handler).
      const { marketPrefix } = await import(`${sys}/marketplace.js`);
      const { openGmDashboard } = await import(`${sys}/gm-dashboard.js`);
      const aisle = await RollTable.create({ name: `${marketPrefix()}Probe Drop Aisle`, formula: "1d1", replacement: true });
      const lamp = await Item.create({ name: "Probe Drop Lamp", type: "item" });
      await openGmDashboard("market");
      await wait(700);
      const inst = foundry.applications.instances.get("knavery-gm-dashboard");
      const app = () => document.getElementById("knavery-gm-dashboard");
      app().querySelector(`[data-action="selectAisle"][data-uuid="${aisle.uuid}"]`)?.click();
      await wait(600);
      for (let i = 0; i < 3; i++) { await inst.render({ parts: ["party", "xp"] }); await wait(250); }
      const drop = app().querySelector('section[data-tab="market"] .mm-drop');
      const dt = new DataTransfer();
      dt.setData("text/plain", JSON.stringify({ type: "Item", uuid: lamp.uuid }));
      drop?.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
      await wait(1500);
      out.drop = { zone: !!drop, rows: aisle.results.size };
      // (g) The hazard dice always show on the Dice page and the Time page (the switch is gone, 2026-11-15).
      inst.changeTab("dice", "primary");
      await wait(300);
      out.hazard = {
        gone: !game.settings.settings.has(`${ns}.show-hazard-dice`),
        dice: !!app().querySelector('section[data-tab="dice"] .dash-hazard'),
        time: !!app().querySelector('section[data-tab="time"] [data-action="endTurn"]'),
      };
      inst.close();
      // (h) A second Generate-a-spell request joins the open window; one spell will answer both.
      const { openSpellGenerator } = await import(`${sys}/spell-generator.js`);
      await openSpellGenerator(pc, { requestId: "probe-r1", reason: "first" });
      await openSpellGenerator(pc, { requestId: "probe-r2", reason: "second" });
      const win = foundry.applications.instances.get(`knavery-spell-gen-${pc.id}`);
      out.spell = { ids: [...(win?.requestIds ?? [])], reason: win?.reason };
      await win?.close();
      // (k) A Knave 2e world on Foundry's own initiative still reads as 2e; a 1e one does not.
      const { rulesFor } = await import(`${sys}/rules.js`);
      const { RULES_PRESETS } = await import(`${sys}/config.js`);
      out.individual = { e2: rulesFor({ ...RULES_PRESETS["2e"], "initiative-rule": "individual" }), e1: rulesFor({ ...RULES_PRESETS["1e"], "initiative-rule": "individual" }) };
      // Cleanup.
      await combat.delete();
      await foe.delete();
      await lamp.delete();
      await aisle.delete();
      for (const m of game.messages.filter((x) => x.timestamp >= t0)) await m.delete();
      await game.settings.set(ns, "initiative-rule", before.rule);
      await game.settings.set(ns, "attack-rule", before.attack);
      await game.settings.set(ns, "death-rule", before.death);
      return out;
    }, [SYS, ids.a, first.t0, first.before], { label: "the review fixes after the round" });
    ok(/Probe Lvl Three's 14\b/.test(first.flavor), "the 2e leaders' check defends at 11 + the monster leader's level", first.flavor);
    ok(/Round/.test(first.page.before) && first.page.after !== first.page.before, "the Combat page's state line follows Next side without a click on the page", JSON.stringify(first.page));
    ok(first.presetSource === "On fire", "a hazard preset fills Source with the hazard's name", first.presetSource);
    ok(advanced.round === first.round + 1 && r.playerRound.round === first.round + 1 && r.playerRound.tick === undefined && r.playerRound.rolled === first.round + 1,
      "a round a player ends clears the acted ticks and rolls the new round on the GM's client", JSON.stringify({ advanced, ...r.playerRound }));
    ok(r.manualKept, "an Unconscious the GM applied by hand survives damage under Knave 2e", String(r.manualKept));
    ok(r.auto.down && r.auto.flag && r.auto.up, "under Knave 1e death the system's own Unconscious comes at 0 HP and goes on healing", JSON.stringify(r.auto));
    ok(r.ideal === "2d6" && r.idealCrit === "3d6", "the card's Roll damage adds the ideal die, and the natural-20 die with it", JSON.stringify({ ideal: r.ideal, crit: r.idealCrit }));
    ok(!r.rally.rally1e && r.rally.rally2e, "a failed morale card offers Rally under Knave 2e attacks only", JSON.stringify(r.rally));
    ok(r.drop.zone && r.drop.rows === 1, "one item dropped on a world aisle after three other-page redraws makes one row", JSON.stringify(r.drop));
    ok(r.hazard.gone && r.hazard.dice && r.hazard.time, "the hazard dice always show on the Dice and Time pages; their switch is gone", JSON.stringify(r.hazard));
    ok(r.spell.ids.join() === "probe-r1,probe-r2" && r.spell.reason === "second", "a second spell request joins the open window and shows the latest reason", JSON.stringify(r.spell));
    ok(r.individual.e2 === "2e" && r.individual.e1 === "custom", "a Knave 2e world on Individual initiative still reads as 2e", JSON.stringify(r.individual));
    await closeDialogs();
  });

  /* ------------------------------------------------------------------ */
  await section("38. Keys, not English names (0.4.0, localization Phase 0): a table, an item, an aisle and the Guide stay found when renamed.", async () => {
    const r = await writeInPage(gm, async (sys) => {
      const ns = "base-knavery";
      const keys = await import(`${sys}/keys.js`);
      const comp = await import(`${sys}/compendium.js`);
      const { findItemByName } = await import(`${sys}/character-generator.js`);
      const { isRations, isTorch } = await import(`${sys}/documents/actor.js`);
      const { isLight } = await import(`${sys}/hazard.js`);
      const { importRows } = await import(`${sys}/table-importer.js`);
      const { marketTables, aisleName } = await import(`${sys}/marketplace.js`);
      const cfg = await import(`${sys}/config.js`);
      const out = {};
      const made = [];
      // (a) A "Careers" table in another language, imported with Use as: the system draws from it.
      // The world's own Careers tables (built from the book) get their key back afterwards.
      const keyed = game.tables.filter((t) => t.getFlag(ns, "key") === "careers").map((t) => t.id);
      const pre = await RollTable.create({ name: "Careers (probe old)", formula: "1d1", flags: { [ns]: { key: "careers" } }, results: [{ type: "text", name: "Old: Rope", range: [1, 1] }] });
      made.push(pre.id);
      const fr = await importRows("Carrières (probe)", [{ range: [1, 1], text: "Ménestrel: Luth" }], { useAs: "Careers" });
      made.push(fr.id);
      out.table = {
        key: fr.getFlag(ns, "key"), oldKey: pre.getFlag(ns, "key") ?? null,
        found: (await comp.findTable("Careers"))?.id === fr.id,
        drawn: (await comp.drawFrom("Careers", { warn: false }))?.text,
      };
      // (b) The stamp gives an unflagged world table the key of its own name.
      const plain = await RollTable.create({ name: "Probe Stamp Table", formula: "1d1" });
      made.push(plain.id);
      await keys.stampTableKeys();
      out.stamp = plain.getFlag(ns, "key");
      // (c) Compendium indexes carry the keys; a pack item is found by key whatever its index name says.
      const gearIndex = game.packs.get(`${ns}.gear`).index;
      const torchEntry = gearIndex.find((e) => e.flags?.[ns]?.key === "torch");
      out.index = { torch: !!torchEntry, kind: torchEntry?.flags?.[ns]?.kind ?? null };
      const realName = torchEntry.name;
      torchEntry.name = "Torche (probe)";
      out.index.byKey = (await findItemByName("Torch"))?.id === torchEntry._id;
      torchEntry.name = realName;
      // (d) Kinds: a flagged item with a foreign name, and an old unflagged English one.
      const fake = (name, kind) => ({ type: "item", name, flags: kind ? { [ns]: { kind } } : {} });
      out.kinds = {
        flagged: isRations(fake("Pain de voyage", "rations")) && isTorch(fake("Flambeau", "torch")) && isLight(fake("Bougie", "candle")),
        english: isRations(fake("Rations")) && isTorch(fake("Torches")) && isLight(fake("Lantern")),
        wrong: !isRations(fake("Rations", "torch")) && !isLight(fake("Rope")),
      };
      // (e) A customized aisle renamed in another language still shadows the shipped one and keeps its place.
      const shipped = await comp.findTable(`${cfg.MARKET_PREFIX}Weapons`);
      const copyData = shipped.toObject();
      delete copyData._id;
      copyData.name = "Armes (probe)";
      const copy = await RollTable.create(copyData);
      made.push(copy.id);
      const before = game.settings.get(ns, "price-list");
      await game.settings.set(ns, "price-list", "knave2e");
      const aisles = await marketTables({ includeHidden: true });
      out.aisle = {
        count: aisles.filter((x) => x.getFlag(ns, "aisle") === "Weapons").length,
        isCopy: aisles.some((x) => x.id === copy.id),
        first: aisleName(aisles[0]), key: copy.getFlag(ns, "key"),
        others: game.tables.filter((t) => t.id !== copy.id && (t.getFlag(ns, "key") === "market-weapons" || t.name === `${cfg.MARKET_PREFIX}Weapons`)).length,
      };
      await game.settings.set(ns, "price-list", before);
      // (f) The Guide's headings carry ids, the anchors the dashboard's Guide button aims at.
      const guide = await game.packs.get(`${ns}.guide`).getDocuments();
      const page = keys.findByKey(guide[0].pages, "The Game Master's Dashboard (GM)");
      const toc = foundry.documents.JournalEntryPage.buildTOC(new DOMParser().parseFromString(page.text.content, "text/html").body);
      out.guide = { page: page?.getFlag(ns, "key"), anchors: ["dashboard-dice", "dashboard-combat", "dashboard-toggles"].every((a) => toc[a]) };
      for (const id of made) await game.tables.get(id)?.delete();
      for (const id of keyed) await game.tables.get(id)?.setFlag(ns, "key", "careers");
      return out;
    }, SYS, { label: "the keys checks" });
    ok(r.table.key === "careers" && r.table.oldKey === null && r.table.found && /Ménestrel/.test(r.table.drawn ?? ""),
      "a Careers table under another name, imported with Use as, is the one the system draws from (and the old one lets go)", JSON.stringify(r.table));
    ok(r.stamp === "probe-stamp-table", "the GM's login stamp gives a world table the key of its own name", String(r.stamp));
    ok(r.index.torch && r.index.kind === "torch" && r.index.byKey, "compendium indexes carry the keys; a pack item is found by key under another name", JSON.stringify(r.index));
    ok(r.kinds.flagged && r.kinds.english && r.kinds.wrong, "rations, torches and lights by their kind flag, by English name without one, and the flag wins", JSON.stringify(r.kinds));
    ok(r.aisle.count === 1 && r.aisle.key === "market-weapons" && (r.aisle.others > 0 || (r.aisle.isCopy && r.aisle.first === "Armes (probe)")),
      "a customized aisle renamed in another language shadows the shipped one and keeps its shelf place", JSON.stringify(r.aisle));
    ok(r.guide.page === "the-game-master-s-dashboard-gm" && r.guide.anchors, "the Guide's pages carry keys and its headings the dashboard's anchors", JSON.stringify(r.guide));
  });

  /* ------------------------------------------------------------------ */
  await section("39. Maneuvers (1.0.0, issue #2): the 2e free-maneuver line says no roll is needed; none under 1e; the Guide explains maneuvers and stunts.", async () => {
    const r = await writeInPage(gm, async ([sys, scale]) => {
      const ns = "base-knavery";
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      // Poll until fn() gives something, for at most ms (scaled like T()).
      const until = async (fn, ms) => {
        const end = Date.now() + ms * scale;
        let v = fn();
        while (!v && Date.now() < end) { await wait(100); v = fn(); }
        return v;
      };
      const R = await import(`${sys}/rules.js`);
      const keys = await import(`${sys}/keys.js`);
      const { openAttack } = await import(`${sys}/rolls.js`);
      const TIP = "KNAVERY.Roll.FreeManeuverTip";
      const before = Object.fromEntries(R.RULE_KEYS.map((k) => [k, game.settings.get(ns, k)]));
      // No equipped weapon: the Attack window offers only Improvised (d4, STR, nothing to break or wear).
      const knave = await Actor.create({ name: "Probe Maneuver Knave", type: "character", system: { abilities: { STR: { value: 1 } } } });
      const made = []; // the attack cards this section posts, deleted at the end
      // The same attack each time: Other modifier 30, no target, no damage, Straight. Its total is at least 32.
      const attack = async () => {
        const seen = new Set(game.messages.map((m) => m.id)); // only a card this attack posts counts
        // Only the window this attack opens: one left open elsewhere would take the click, and this attack's own
        // window would wait for ever.
        const prompts = () => [...foundry.applications.instances.values()]
          .filter((a) => a instanceof foundry.applications.api.DialogV2 && a.element?.classList.contains("knavery-roll-prompt"));
        const old = new Set(prompts());
        const pr = openAttack(knave);
        const app = await until(() => prompts().find((a) => !old.has(a) && a.rendered), 10000);
        const dlg = app?.element ?? null;
        await wait(300 * scale); // the window's render hook (the Target list, Power attack) has run
        const mod = dlg?.querySelector('input[name="modifier"]');
        if (mod) mod.value = "30";
        const target = dlg?.querySelector('select[name="target"]');
        if (target) target.value = "";
        const dmg = dlg?.querySelector('input[name="rollDamage"]');
        if (dmg) dmg.checked = false;
        const straight = dlg?.querySelector('footer button[data-action="normal"]');
        if (!straight) { await app?.close(); return { msg: false, dialog: !!dlg }; } // closed, the roll gives up
        straight.click();
        // Bounded: a click that does not settle the window fails the check instead of hanging the probe.
        const settled = await Promise.race([pr.then(() => true, () => true), wait(15000 * scale).then(() => false)]);
        if (!settled) { await app.close(); return { msg: false, settled: false }; }
        const msg = await until(() => game.messages.contents.findLast((m) => !seen.has(m.id) && m.speaker?.actor === knave.id && m.getFlag(ns, "attack")), 10000);
        if (!msg) return { msg: false };
        made.push(msg.id);
        // The card as the chat log shows it, else as the message stores it.
        const shown = await until(() => document.querySelector(`#chat .chat-message[data-message-id="${msg.id}"] .knavery-roll-card`), 5000);
        const card = shown ?? new DOMParser().parseFromString(msg.content, "text/html").body;
        const line = card.querySelector(".card-note.maneuver");
        // Hover it: the tooltip shows the localized text.
        let hover = null;
        if (line && shown) {
          try { game.tooltip.activate(line); hover = game.tooltip.tooltip?.textContent.trim() ?? null; } catch { hover = null; } finally { game.tooltip.deactivate(); }
        }
        return {
          msg: true, total: msg.getFlag(ns, "attack")?.total ?? null, line: !!line,
          text: line?.textContent.trim() ?? "", key: line?.dataset.tooltip ?? null, hover,
        };
      };
      const out = {
        tip: game.i18n.has(TIP) ? game.i18n.localize(TIP) : null,
        free: game.i18n.localize("KNAVERY.Roll.FreeManeuver"),
      };
      try {
        canvas.tokens?.setTargets([], { mode: "replace" });
        await R.applyRules("2e");
        out.e2 = await attack();
        await R.applyRules("1e");
        out.e1 = await attack();
      } finally {
        for (const [k, v] of Object.entries(before)) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        out.restored = R.RULE_KEYS.every((k) => game.settings.get(ns, k) === before[k]);
        for (const id of made) await game.messages.get(id)?.delete();
        await knave.delete();
      }
      // The Guide: a "Maneuvers and stunts" heading on Rolling and Fighting and on Combat (GM), and the GM's
      // paragraph says to type the knave's score as the Difficulty, never its defense.
      const guide = await game.packs.get(`${ns}.guide`).getDocuments();
      const toc = (title) => {
        const page = keys.findByKey(guide[0].pages, title);
        return page ? foundry.documents.JournalEntryPage.buildTOC(new DOMParser().parseFromString(page.text.content, "text/html").body) : {};
      };
      const rolling = toc("Rolling and Fighting (players)");
      const combat = toc("Combat, Damage and Morale (GM)");
      const gmText = combat["combat-maneuvers-and-stunts"]?.element?.nextElementSibling?.textContent ?? "";
      out.guide = {
        rolling: !!rolling["rolling-maneuvers-and-stunts"], combat: !!combat["combat-maneuvers-and-stunts"],
        score: /score/.test(gmText) && /never its defense/.test(gmText),
      };
      return out;
    }, [SYS, TIME_SCALE], { label: "the maneuver attacks" });
    // The 1e leg rides in the same check: alone it would pass before 1.0.0 too.
    ok(r.e2?.msg && r.e2.total >= 21 && r.e2.line && r.e2.text === r.free && r.e2.key === "KNAVERY.Roll.FreeManeuverTip"
      && /no roll/i.test(r.tip ?? "") && (r.e2.hover === null || r.e2.hover === r.tip)
      && r.e1?.msg && r.e1.total >= 21 && !r.e1.line && r.restored,
    "Knave 2e: an attack of 21 or more keeps its free-maneuver line, whose tooltip says no roll is needed; the same attack under Knave 1e shows no line; the rules are put back",
    JSON.stringify(r));
    ok(r.guide.rolling && r.guide.combat && r.guide.score,
      "the Guide explains maneuvers and stunts on Rolling and Fighting, and on Combat (GM): the knave's score as the Difficulty, never its defense", JSON.stringify(r.guide));
  });

  /* ------------------------------------------------------------------ */
  await section("40a. Post to chat (1.0.0, issue #2): an opened row and the item sheet post the item's card, without its secret text, in the chat's mode; GM-only whispers it.", async () => {
    const r = await writeInPage(gm, async (scale) => {
      const ns = "base-knavery";
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      // Poll until fn() gives something, for at most ms (scaled like T()).
      const until = async (fn, ms) => {
        const end = Date.now() + ms * scale;
        let v = fn();
        while (!v && Date.now() < end) { await wait(100); v = fn(); }
        return v;
      };
      const keepMode = game.settings.get("core", "messageMode");
      const knave = await Actor.create({ name: "Probe Post Knave", type: "character" });
      // A relic stack of two whose description hides a secret block (the GM's note, or the owner's).
      const [bell] = await knave.createEmbeddedDocuments("Item", [{
        name: "Probe Chat Bell", type: "item",
        system: { kind: "relic", quantity: 2, description: '<p>Rings at dawn.</p><section class="secret" id="secret-probe-bell"><p>Probe secret: it is cursed.</p></section>' },
      }], { knNoLog: true });
      const made = []; // the cards this section posts, deleted after Alice's check
      globalThis.knProbePostCards = made;
      const bellUuid = bell.uuid;
      const cards = () => game.messages.contents.filter((m) => m.getFlag(ns, "itemCard")?.uuid === bellUuid);
      const newCard = async (n) => {
        const m = await until(() => (cards().length > n ? cards().at(-1) : null), 10000);
        if (m) made.push(m.id);
        return m ?? null;
      };
      const read = (m) => {
        const doc = new DOMParser().parseFromString(m.content, "text/html").body;
        const card = doc.querySelector(".knavery-roll-card.kind-item");
        return {
          card: !!card,
          name: card?.querySelector(".card-title h3")?.textContent.trim() ?? "",
          type: card?.querySelector(".card-item-type")?.textContent.trim() ?? "",
          tags: [...(card?.querySelectorAll(".card-item-tag") ?? [])].map((t) => t.textContent.trim()),
          img: card?.querySelector(".card-item-img")?.getAttribute("src") ?? null,
          text: card?.querySelector(".card-item-text")?.textContent.trim() ?? "",
          secret: /Probe secret/.test(m.content) || !!doc.querySelector("section.secret"),
          speaker: m.speaker?.actor === knave.id,
          whisper: [...m.whisper],
        };
      };
      const out = {
        labels: { post: game.i18n.localize("KNAVERY.ItemCard.Post"), show: game.i18n.localize("KNAVERY.ShowPortrait") },
        type: game.i18n.format("KNAVERY.Badge.Kinded", { kind: game.i18n.localize("KNAVERY.ItemKind.relic"), what: game.i18n.localize("TYPES.Item.item") }),
        qty: game.i18n.format("KNAVERY.NQuantity", { n: 2 }),
        img: bell.img,
        gmUsers: game.users.filter((u) => u.isGM).map((u) => u.id),
      };
      let finished = false;
      try {
        await game.settings.set("core", "messageMode", "public");
        const sheet = knave.sheet;
        await sheet.render({ force: true });
        const row = () => sheet.element?.querySelector(`.knavery-items-list-row[data-item-id="${bell.id}"]`);
        await until(() => sheet.rendered && row(), 10000);
        sheet.changeTab("inventory", "primary");
        out.closedLink = !!row()?.querySelector('[data-action="itemShowChat"]');
        // Opening the row (its name) shows the link under the description.
        row()?.querySelector(".knavery-item-title")?.click();
        const link = await until(() => row()?.querySelector('.knavery-item-description [data-action="itemShowChat"]'), 10000);
        // Away from the portrait: not in the sheet's head, and on another page than the portrait and its Show to all.
        const portraitPage = sheet.element?.querySelector("img.portrait")?.closest(".knavery-page") ?? null;
        out.link = link ? {
          text: link.textContent.trim(), icon: link.querySelector("i")?.className ?? "",
          portraitFound: !!portraitPage,
          nearPortrait: !!link.closest(".portrait-col, .knavery-head") || link.closest(".knavery-page") === portraitPage,
        } : null;
        link?.click();
        const pub = await newCard(0);
        out.pub = pub ? read(pub) : null;
        out.pubId = pub?.id ?? null;
        // GM-only: the same click whispers the card to the GMs.
        await game.settings.set("core", "messageMode", "gm");
        const again = await until(() => row()?.querySelector('.knavery-item-description [data-action="itemShowChat"]'), 5000);
        again?.click();
        const gmOnly = await newCard(1);
        out.gm = gmOnly ? read(gmOnly) : null;
        out.gmId = gmOnly?.id ?? null;
        // The item sheet's header has the link too.
        await game.settings.set("core", "messageMode", "public");
        await bell.sheet.render({ force: true });
        const head = await until(() => bell.sheet.element?.querySelector('.item-header [data-action="itemShowChat"]'), 10000);
        out.sheetLink = !!head;
        head?.click();
        const fromSheet = await newCard(2);
        out.sheet = fromSheet ? read(fromSheet) : null;
        await bell.sheet.close();
        await sheet.close();
        finished = true;
      } finally {
        await game.settings.set("core", "messageMode", keepMode);
        out.restored = game.settings.get("core", "messageMode") === keepMode;
        // Thrown before Alice's check: the cards go now, not after it.
        if (!finished) {
          for (const m of cards()) await m.delete().catch(() => {});
          delete globalThis.knProbePostCards;
        }
        await knave.delete();
      }
      return out;
    }, TIME_SCALE, { label: "the item cards posted" });
    // Alice, a player in the world: the public card reaches her; the GM-only one never does.
    let seen = false;
    let whisperedToAlice = null;
    try {
      seen = r.pubId ? await alice.waitForFunction((id) => !!game.messages.get(id), r.pubId, { timeout: T(10000) }).then(() => true, () => false) : false;
      await alice.waitForTimeout(T(1000));
      // Core sends a whisper to every client and hides it from all but its author and recipients (ChatMessage#visible),
      // so "reaches" is what Alice can see: the message visible to her, or drawn in her chat log.
      whisperedToAlice = r.gmId ? await alice.evaluate((id) => {
        const m = game.messages.get(id);
        return !!m && (m.visible || !!document.querySelector(`#chat .chat-message[data-message-id="${id}"]`));
      }, r.gmId) : null;
    } finally {
      await writeInPage(gm, async () => {
        for (const id of globalThis.knProbePostCards ?? []) await game.messages.get(id)?.delete();
        delete globalThis.knProbePostCards;
      }, null, { label: "the posted cards deleted" });
    }
    const p = r.pub ?? {};
    ok(!r.closedLink && r.link && r.link.text === r.labels.post && r.labels.post !== r.labels.show && !/fa-eye/.test(r.link.icon) && r.link.portraitFound && !r.link.nearPortrait,
      "a closed row has no link; opening it shows Post to chat under the description, in other words and with another icon than Show to all, away from the portrait", JSON.stringify({ closed: r.closedLink, link: r.link, labels: r.labels }));
    ok(p.card && p.name === "Probe Chat Bell" && p.type === r.type && p.tags.includes(r.qty) && p.img === r.img && /Rings at dawn/.test(p.text)
      && !p.secret && p.speaker && p.whisper.length === 0 && seen,
    "clicking it posts the item's card in public: its name, picture, type and kind, tags and description, without the secret block, as the knave; Alice sees it", JSON.stringify({ pub: r.pub, seen }));
    ok(r.gm?.card && r.gm.whisper.length > 0 && r.gm.whisper.every((id) => r.gmUsers.includes(id)) && !r.gm.secret && whisperedToAlice === false,
      "with the chat on GM-only, the card is whispered to the GMs and Alice never sees it", JSON.stringify({ gm: r.gm, whisperedToAlice }));
    ok(r.sheetLink && r.sheet?.card && r.sheet.name === "Probe Chat Bell" && !r.sheet.secret && r.restored,
      "the item sheet's header posts the same card; the chat mode is put back", JSON.stringify({ sheetLink: r.sheetLink, sheet: r.sheet, restored: r.restored }));
  });

  /* ------------------------------------------------------------------ */
  await section("40b. Relic blessings (1.0.0, issue #2): a Blessing line on a relic, a switch on a character's row capped at CHA, red when CHA falls, off when it changes hands, in both editions; an NPC's opened row shows the Blessing, with no switch.", async () => {
    const BELL = "Rings away fear once a day";
    const ANTLER = "Calls a gust of wind";
    let r1 = null;
    let r2 = null;
    let r3 = null;
    let restored = false;
    try {
      // Part 1: a knave with CHA 1, two relics and a plain stone; the item sheet's line; the switch and the cap; CHA 0.
      r1 = await writeInPage(gm, async ([sys, scale, BELL, ANTLER]) => {
        const ns = "base-knavery";
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        // Poll until fn() gives something, for at most ms (scaled like T()).
        const until = async (fn, ms) => {
          const end = Date.now() + ms * scale;
          let v = fn();
          while (!v && Date.now() < end) { await wait(100); v = fn(); }
          return v;
        };
        const R = await import(`${sys}/rules.js`);
        // Kept for part 2 and the cleanup, which runs even when a part throws.
        const keep = globalThis.knProbeRelics = { rules: Object.fromEntries(R.RULE_KEYS.map((k) => [k, game.settings.get(ns, k)])), actors: [] };
        const knave = await Actor.create({ name: "Probe Relic Knave", type: "character", system: { abilities: { CHA: { value: 1 } } } });
        keep.actors.push(knave.id);
        await knave.createEmbeddedDocuments("Item", [
          { name: "Probe Saint's Bell", type: "item", system: { kind: "relic" } },
          { name: "Probe Storm Antler", type: "item", system: { kind: "relic" } },
          { name: "Probe Plain Stone", type: "item" },
        ], { knNoLog: true });
        // By name: the documents may come back in another order (14.369 handed the stone back as the antler).
        const [bell, antler, stone] = ["Probe Saint's Bell", "Probe Storm Antler", "Probe Plain Stone"].map((n) => knave.items.getName(n));
        // The sheet: rows by item, the switch, the Blessed tag, the strip's count (part 2 has the same).
        const sheet = knave.sheet;
        const row = (it) => sheet.element?.querySelector(`.knavery-items-list-row[data-item-id="${it?.id}"]`) ?? null;
        const toggle = (it) => row(it)?.querySelector('[data-action="itemToggleBlessing"]') ?? null;
        const tag = (it) => !!row(it)?.querySelector(".blessed-tag");
        const strip = () => {
          const el = sheet.element?.querySelector(".knavery-summary-strip .summary-blessings");
          return el ? { text: el.textContent.replace(/\s+/g, " ").trim(), peril: el.classList.contains("peril") } : null;
        };
        const want = (n, max) => game.i18n.format("KNAVERY.Blessing.Count", { n: String(n), max: String(max) });
        const stripReads = async (text) => { await until(() => strip()?.text === text, 5000); return strip(); };
        // The warnings this client shows meanwhile: key and text.
        const warns = [];
        const hadOwn = Object.hasOwn(ui.notifications, "warn");
        const prevWarn = ui.notifications.warn;
        ui.notifications.warn = function (msg, opts) {
          const key = String(msg);
          warns.push({ key, text: opts?.format ? game.i18n.format(key, opts.format) : (game.i18n.has(key) ? game.i18n.localize(key) : key) });
          return prevWarn.call(this, msg, opts);
        };
        const out = { want01: want(0, 1), want11: want(1, 1), want10: want(1, 0) };
        try {
          await sheet.render({ force: true });
          await until(() => sheet.rendered && row(bell), 10000);
          sheet.changeTab("inventory", "primary");
          // No Blessing written anywhere: no switch, no count.
          out.empty = { toggles: sheet.element.querySelectorAll('[data-action="itemToggleBlessing"]').length, strip: strip() };
          // The item sheet: a plain item has no Blessing line; a relic has one, and no box to switch it on.
          await stone.sheet.render({ force: true });
          await until(() => stone.sheet.rendered && stone.sheet.element?.querySelector('select[name="system.kind"]'), 10000);
          out.stoneLine = !!stone.sheet.element?.querySelector('input[name="system.blessing"]');
          await stone.sheet.close();
          await bell.sheet.render({ force: true });
          const input = await until(() => bell.sheet.rendered && bell.sheet.element?.querySelector('input[name="system.blessing"]'), 10000);
          out.bellLine = !!input;
          out.bellActiveBox = !!bell.sheet.element?.querySelector('[name="system.blessingActive"]');
          if (input) { input.value = BELL; input.dispatchEvent(new Event("change", { bubbles: true })); }
          out.bellSaved = !!(await until(() => bell.system.blessing === BELL, 10000));
          // Typed or not, the rest of the section needs the bell's Blessing.
          if (!out.bellSaved) await bell.update({ "system.blessing": BELL });
          await bell.sheet.close();
          // Only the written relic's row has the switch.
          await until(() => toggle(bell), 5000);
          out.oneWritten = { bell: !!toggle(bell), antler: !!toggle(antler) };
          await antler.update({ "system.blessing": ANTLER });
          await until(() => toggle(antler), 5000);
          // CHA 1, two written relics, none on: 0 / 1.
          out.zero = await stripReads(out.want01);
          // The bell's switch: on, 1 / 1, Blessed.
          toggle(bell)?.click();
          await until(() => bell.system.blessingActive === true, 5000);
          out.first = { active: bell.system.blessingActive === true, strip: await stripReads(out.want11), tag: !!(await until(() => tag(bell), 5000)) };
          // The antler's switch past CHA: refused with a warning naming CHA; the count stays 1.
          const before = warns.length;
          const second = toggle(antler);
          second?.click();
          await wait(1500 * scale);
          out.second = {
            toggleFound: !!second, active: antler.system.blessingActive === true, strip: strip(),
            warned: warns.slice(before).find((w) => w.key === "KNAVERY.Notify.BlessingCap")?.text ?? null,
          };
          // CHA 0: 1 / 0 in red, and the blessing is not switched off by itself.
          await knave.update({ "system.abilities.CHA.value": 0 });
          out.cha0 = { strip: await stripReads(out.want10), active: bell.system.blessingActive === true };
        } finally {
          if (hadOwn) ui.notifications.warn = prevWarn;
          else delete ui.notifications.warn;
        }
        return out;
      }, [SYS, TIME_SCALE, BELL, ANTLER], { label: "the relic blessings, part 1" });
      // The hand look (plan, B3): the Inventory strip in red at CHA 0, a Blessed tag and the switches.
      await gm.screenshot({ path: `${SHOTS}/relic-blessings.png` });
      // Part 2: clearing a Blessing; a switched-on relic dragged to another knave and back; both editions.
      r2 = await writeInPage(gm, async ([sys, scale, ANTLER]) => {
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const until = async (fn, ms) => {
          const end = Date.now() + ms * scale;
          let v = fn();
          while (!v && Date.now() < end) { await wait(100); v = fn(); }
          return v;
        };
        const R = await import(`${sys}/rules.js`);
        const keep = globalThis.knProbeRelics;
        const knave = game.actors.get(keep?.actors[0]);
        if (!knave) return { missing: true };
        // The sheet: rows by item, the switch, the Blessed tag, the strip's count (as in part 1).
        const sheet = knave.sheet;
        const row = (it) => sheet.element?.querySelector(`.knavery-items-list-row[data-item-id="${it?.id}"]`) ?? null;
        const toggle = (it) => row(it)?.querySelector('[data-action="itemToggleBlessing"]') ?? null;
        const tag = (it) => !!row(it)?.querySelector(".blessed-tag");
        const strip = () => {
          const el = sheet.element?.querySelector(".knavery-summary-strip .summary-blessings");
          return el ? { text: el.textContent.replace(/\s+/g, " ").trim(), peril: el.classList.contains("peril") } : null;
        };
        const want = (n, max) => game.i18n.format("KNAVERY.Blessing.Count", { n: String(n), max: String(max) });
        const stripReads = async (text) => { await until(() => strip()?.text === text, 5000); return strip(); };
        const bell = knave.items.getName("Probe Saint's Bell");
        const out = { want00: want(0, 0), want01: want(0, 1) };
        // Clearing the bell's Blessing (CHA still 0): the count drops to 0, its tag and switch go; the antler keeps the strip.
        await bell.update({ "system.blessing": "" });
        out.cleared = { strip: await stripReads(out.want00), tag: tag(bell), toggle: !!toggle(bell) };
        // CHA 1 again; the antler switched on, then dragged to another knave (a create there, a delete here) and back.
        await knave.update({ "system.abilities.CHA.value": 1 });
        await stripReads(out.want01);
        let antler = knave.items.getName("Probe Storm Antler");
        toggle(antler)?.click();
        out.antlerOn = !!(await until(() => antler.system.blessingActive === true, 5000));
        const other = await Actor.create({ name: "Probe Relic Other", type: "character" });
        keep.actors.push(other.id);
        await other.sheet._onDropItem(new DragEvent("drop"), antler);
        const moved = other.items.getName("Probe Storm Antler");
        out.moved = { found: !!moved, active: moved?.system.blessingActive ?? null, blessing: moved?.system.blessing ?? null, left: !knave.items.getName("Probe Storm Antler") };
        if (moved) await knave.sheet._onDropItem(new DragEvent("drop"), moved);
        antler = knave.items.getName("Probe Storm Antler");
        out.back = { found: !!antler, active: antler?.system.blessingActive ?? null, blessing: antler?.system.blessing ?? null };
        // The switch and the strip under each edition.
        out.editions = {};
        for (const ed of ["1e", "2e"]) {
          await R.applyRules(ed);
          await sheet.render({ force: true });
          await until(() => sheet.rendered && toggle(antler) && strip(), 5000);
          out.editions[ed] = { toggle: !!toggle(antler), strip: strip() };
        }
        await sheet.close();
        return out;
      }, [SYS, TIME_SCALE, ANTLER], { label: "the relic blessings, part 2" });
      // Part 3 (user ruling 2026-12-13, behaviour kept as it was): on an NPC's sheet, a hireling's and a mule's alike, a
      // relic with its Blessing written shows the Blessing line in its opened row, with no switch and no Blessed tag.
      r3 = await writeInPage(gm, async ([scale, BELL]) => {
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const until = async (fn, ms) => {
          const end = Date.now() + ms * scale;
          let v = fn();
          while (!v && Date.now() < end) { await wait(100); v = fn(); }
          return v;
        };
        const keep = globalThis.knProbeRelics;
        if (!keep) return { missing: true };
        const out = { want: game.i18n.format("KNAVERY.Blessing.Line", { text: BELL }) };
        for (const role of ["hireling", "transport"]) {
          const npc = await Actor.create({
            name: `Probe Relic NPC ${role}`, type: "npc",
            system: { role, level: 1, hp: { value: 3, max: 3 }, capacity: role === "transport" ? 10 : 0 },
          });
          keep.actors.push(npc.id);
          const [relic] = await npc.createEmbeddedDocuments("Item", [
            { name: "Probe NPC Relic", type: "item", system: { kind: "relic", blessing: BELL } }], { knNoLog: true });
          const sheet = npc.sheet;
          const row = () => sheet.element?.querySelector(`.knavery-items-list-row[data-item-id="${relic.id}"]`) ?? null;
          await sheet.render({ force: true });
          await until(() => sheet.rendered && row(), 10000);
          sheet.changeTab("inventory", "primary");
          const closedLine = !!row()?.querySelector(".knavery-item-blessing");
          // Opening the row (its name) shows the description, the Blessing line first.
          row()?.querySelector(".knavery-item-title")?.click();
          const line = await until(() => row()?.querySelector(".knavery-item-description .knavery-item-blessing"), 10000);
          out[role] = {
            row: !!row(), closedLine, line: line ? line.textContent.replace(/\s+/g, " ").trim() : null,
            toggles: sheet.element?.querySelectorAll('[data-action="itemToggleBlessing"]').length ?? null,
            tag: !!row()?.querySelector(".blessed-tag"),
          };
          await sheet.close();
        }
        return out;
      }, [TIME_SCALE, BELL], { label: "the NPCs' relic rows" });
    } finally {
      // The rules put back; the probe knaves and NPCs (with their CHA and relics) and their change-log cards deleted.
      restored = await writeInPage(gm, async (sys) => {
        const ns = "base-knavery";
        const keep = globalThis.knProbeRelics;
        if (!keep) return false;
        const R = await import(`${sys}/rules.js`);
        for (const [k, v] of Object.entries(keep.rules)) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        for (const m of game.messages.filter((x) => x.getFlag(ns, "changeLog") && keep.actors.includes(x.speaker?.actor))) await m.delete();
        for (const id of keep.actors) {
          const a = game.actors.get(id);
          await a?.sheet?.close();
          await a?.delete();
        }
        delete globalThis.knProbeRelics;
        return R.RULE_KEYS.every((k) => game.settings.get(ns, k) === keep.rules[k]);
      }, SYS, { label: "the relic probe cleaned up" }).catch(() => false);
    }
    const a = r1 ?? {};
    const b = r2 ?? {};
    ok(a.empty?.toggles === 0 && a.empty.strip === null && a.stoneLine === false && a.bellLine && !a.bellActiveBox && a.bellSaved
      && a.oneWritten?.bell && !a.oneWritten.antler,
    "no switch and no count while no Blessing is written; the item sheet shows a Blessing line for a relic only, with no box to switch it on; once the bell's is typed there, only its row has the switch",
    JSON.stringify({ empty: a.empty, stoneLine: a.stoneLine, bellLine: a.bellLine, bellActiveBox: a.bellActiveBox, bellSaved: a.bellSaved, oneWritten: a.oneWritten }));
    ok(a.zero?.text === a.want01 && !a.zero.peril && a.first?.active && a.first.strip?.text === a.want11 && a.first.tag
      && a.second?.toggleFound && !a.second.active && a.second.strip?.text === a.want11 && /CHA/.test(a.second.warned ?? ""),
    "with CHA 1 and two written relics the strip reads 0 / 1, then 1 / 1 and Blessed after one switch; the second switch is refused with a warning naming CHA, and the count stays 1",
    JSON.stringify({ zero: a.zero, first: a.first, second: a.second, want: [a.want01, a.want11] }));
    ok(a.cha0?.strip?.text === a.want10 && a.cha0.strip.peril && a.cha0.active,
      "with CHA set to 0 the strip reads 1 / 0 in red, and the blessing stays on", JSON.stringify({ cha0: a.cha0, want: a.want10 }));
    ok(b.cleared?.strip?.text === b.want00 && !b.cleared.strip.peril && !b.cleared.tag && !b.cleared.toggle,
      "clearing the bell's Blessing drops the count to 0 and takes its Blessed tag and switch away", JSON.stringify({ cleared: b.cleared, want: b.want00 }));
    ok(b.antlerOn && b.moved?.found && b.moved.active === false && b.moved.blessing === ANTLER && b.moved.left
      && b.back?.found && b.back.active === false && b.back.blessing === ANTLER,
    "a switched-on relic dragged to another knave arrives switched off with its Blessing kept, and dragged back arrives off again",
    JSON.stringify({ antlerOn: b.antlerOn, moved: b.moved, back: b.back }));
    ok(b.editions?.["1e"]?.toggle && b.editions["1e"].strip && b.editions["2e"]?.toggle && b.editions["2e"].strip && restored,
      "the switch and the strip are there under Knave 1e and under Knave 2e; the rules are put back", JSON.stringify({ editions: b.editions, restored }));
    const c = r3 ?? {};
    const npcRow = (v) => v?.row && !v.closedLine && v.line === c.want && v.toggles === 0 && !v.tag;
    ok(npcRow(c.hireling) && npcRow(c.transport),
      "on a hireling's sheet and a mule's, a relic's opened row shows its Blessing line, with no switch and no Blessed tag (user ruling 2026-12-13)",
      JSON.stringify(c));
  });

  await section("41a. Animals and vehicles (1.0.0, issue #2): a Mule's aisle row says what it carries; bought, it leaves the knave for a sheet of its own (one NPC, owned by the knave's players, filed with the party); a Dog stays a row; gear dragged on, overloaded in red; Belongs to moves the owners; Knave 1e's Donkey/Pack Horse the same.", async () => {
    let r = null;
    let restored = false;
    try {
      r = await writeInPage(gm, async ([sys, scale]) => {
        const ns = "base-knavery";
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        // Poll until fn() gives something, for at most ms (scaled like T()).
        const until = async (fn, ms) => {
          const end = Date.now() + ms * scale;
          let v = fn();
          while (!v && Date.now() < end) { await wait(100); v = fn(); }
          return v;
        };
        const R = await import(`${sys}/rules.js`);
        const M = await import(`${sys}/marketplace.js`);
        const I = await import(`${sys}/i18n.js`);
        const Party = await import(`${sys}/party.js`);
        // Kept for the cleanup, which runs even when the part throws: the rules, the actors made, the chat before.
        const keep = globalThis.knProbeTransport = {
          rules: Object.fromEntries(R.RULE_KEYS.map((k) => [k, game.settings.get(ns, k)])),
          actors: [], messages: game.messages.map((m) => m.id),
        };
        const { OBSERVER, OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
        const alice = game.users.getName("Alice");
        const bob = game.users.getName("Bob");
        const knave = await Actor.create({ name: "Probe Mule Knave", type: "character", ownership: { default: 0, [alice.id]: OWNER }, system: { coins: 1000 } });
        keep.actors.push(knave.id);
        const other = await Actor.create({ name: "Probe Mule Other", type: "character", ownership: { default: 0, [bob.id]: OWNER } });
        keep.actors.push(other.id);
        // The animals and vehicles that belong to the probe's two knaves; each remembered for the cleanup.
        const carriers = () => game.actors.filter((a) => a.type === "npc" && a.system.role === "transport" && [knave.id, other.id].includes(a.system.employer));
        const track = () => { for (const a of carriers()) if (!keep.actors.includes(a.id)) keep.actors.push(a.id); };
        // The shop the sheet's Marketplace button opens: the window this step opened, never an older one.
        const openShop = async () => {
          const before = new Set(foundry.applications.instances.values());
          await M.openMarketplace(knave);
          return (await until(() => [...foundry.applications.instances.values()]
            .find((a) => !before.has(a) && a.element?.classList.contains("knavery-marketplace")), 5000)) ?? null;
        };
        const shopRow = (shop, name) => shop?.element?.querySelector(`.mkt-row[data-name="${name}"]`) ?? null;
        const rowText = (shop, name) => shopRow(shop, name)?.querySelector(".mkt-slots")?.textContent.trim() ?? null;
        // Buy with the row's own button; the window frees it again once the purchase and its lead-out are both done.
        const buy = async (shop, name) => {
          const btn = shopRow(shop, name)?.querySelector(".mkt-buy");
          if (!btn || btn.disabled) return false;
          btn.click();
          await wait(200);
          return !!(await until(() => !btn.isConnected || !btn.disabled, 15000));
        };
        const out = { want50: I.P("KNAVERY.Market.Carries", 50) };
        track();
        out.before = carriers().length;

        // Knave 2e: the Mule's row, the purchase, the NPC it makes; the Dog's row and purchase.
        await R.applyRules("2e");
        let shop = await openShop();
        await until(() => shopRow(shop, "mule") && shopRow(shop, "dog"), 5000);
        out.shop2e = !!shop;
        out.muleRow = rowText(shop, "mule");
        out.muleImg = shopRow(shop, "mule")?.querySelector(".mkt-img")?.getAttribute("src") ?? null;
        out.dogRow = rowText(shop, "dog");
        out.dogCarries = !!shopRow(shop, "dog")?.querySelector(".mkt-carries");
        const coins0 = knave._source.system.coins;
        out.boughtMule = await buy(shop, "mule");
        // The last write is the row's delete, after the NPC is made; a second NPC would have shown within the wait.
        await until(() => carriers().length && !knave.items.some((i) => i.name === "Mule"), 10000);
        await wait(1000 * scale);
        track();
        const mules = carriers();
        const mule = mules[0] ?? null;
        if (mule) await until(() => mule.sheet.rendered, 5000);
        out.mule = mule ? {
          n: mules.length, name: mule.name, role: mule.system.role, capacity: mule.system.capacity, slotsMax: mule.system.slotsMax,
          hp: [mule.system.hp.value, mule.system.hp.max], link: mule.prototypeToken.actorLink === true,
          friendly: mule.prototypeToken.disposition === CONST.TOKEN_DISPOSITIONS.FRIENDLY,
          art: !!out.muleImg && mule.img === out.muleImg && mule.prototypeToken.texture.src === out.muleImg,
          observer: mule.ownership.default === OBSERVER, aliceOwns: mule.ownership[alice.id] === OWNER, bobOwns: mule.testUserPermission(bob, "OWNER"),
          employer: mule.system.employer === knave.id, folder: mule.folder?.id ?? null, party: Party.partyFolder()?.id ?? null,
          sheet: mule.sheet.rendered, tab: mule.sheet.tabGroups.primary ?? null,
        } : { n: mules.length };
        out.coins = { before: coins0, after: knave._source.system.coins };
        out.muleRowLeft = knave.items.some((i) => i.name === "Mule");
        out.boughtDog = await buy(shop, "dog");
        await until(() => knave.items.some((i) => i.name === "Dog"), 10000);
        await wait(1000 * scale);
        track();
        out.dog = { row: knave.items.some((i) => i.name === "Dog"), carriers: carriers().length };
        await shop?.close();

        if (mule) {
          // Rations dragged from the knave onto the mule: moved, as between any two sheets the user owns.
          const madeRations = await knave.createEmbeddedDocuments("Item", [
            { name: "Probe Mule Rations", type: "item", system: { slots: 1, quantity: 1 } },
            { name: "Probe Mule Anvil", type: "item", system: { slots: 60 } },
          ], { knNoLog: true });
          // Matched up, not by position: the documents may come back in another order.
          const [rations, anvil] = ["Probe Mule Rations", "Probe Mule Anvil"].map((n) => madeRations.find((d) => d.name === n));
          await mule.sheet._onDropItem(new DragEvent("drop"), rations);
          await until(() => mule.items.getName("Probe Mule Rations") && !knave.items.getName("Probe Mule Rations"), 5000);
          out.rations = { onMule: !!mule.items.getName("Probe Mule Rations"), leftKnave: !knave.items.getName("Probe Mule Rations") };
          // Past what it carries: allowed, and the Inventory's count turns red.
          await mule.sheet._onDropItem(new DragEvent("drop"), anvil);
          await until(() => mule.items.getName("Probe Mule Anvil") && !knave.items.getName("Probe Mule Anvil"), 5000);
          await mule.sheet.render({ force: true });
          await until(() => mule.sheet.rendered, 5000);
          mule.sheet.changeTab("inventory", "primary");
          const count = () => mule.sheet.element?.querySelector(".knavery-page-inventory .summary-slots") ?? null;
          await until(() => count()?.classList.contains("peril"), 5000);
          out.overload = {
            onMule: !!mule.items.getName("Probe Mule Anvil"), used: mule.calcSlotsUsed(), max: mule.system.slotsMax,
            text: count()?.textContent.replace(/\s+/g, " ").trim() ?? null, peril: !!count()?.classList.contains("peril"),
            want: game.i18n.format("KNAVERY.SlotsUsed", { used: mule.calcSlotsUsed(), max: mule.system.slotsMax }),
          };
          // A sword and mail the knave wore, dragged on: carried, not worn. They arrive unequipped, their rows have no
          // d20 and no fist, and the mule's AC stays what is typed.
          const madeSword = await knave.createEmbeddedDocuments("Item", [
            { name: "Probe Mule Sword", type: "weapon", system: { damage: "d6", equipped: true } },
            { name: "Probe Mule Mail", type: "armor", system: { points: 2, equipped: true } },
          ], { knNoLog: true });
          // Matched up, not by position: the documents may come back in another order.
          const [sword, mail] = ["Probe Mule Sword", "Probe Mule Mail"].map((n) => madeSword.find((d) => d.name === n));
          await mule.sheet._onDropItem(new DragEvent("drop"), sword);
          await mule.sheet._onDropItem(new DragEvent("drop"), mail);
          await until(() => mule.items.getName("Probe Mule Mail") && !knave.items.getName("Probe Mule Mail"), 5000);
          await mule.sheet.render({ force: true });
          await until(() => mule.sheet.rendered, 5000);
          mule.sheet.changeTab("inventory", "primary");
          const gearRow = (name) => {
            const id = mule.items.getName(name)?.id;
            return id ? mule.sheet.element?.querySelector(`.knavery-page-inventory .knavery-items-list-row[data-item-id="${id}"]`) ?? null : null;
          };
          await until(() => gearRow("Probe Mule Sword") && gearRow("Probe Mule Mail"), 5000);
          const mSword = mule.items.getName("Probe Mule Sword");
          const mMail = mule.items.getName("Probe Mule Mail");
          out.worn = {
            onMule: !!mSword && !!mMail, rows: !!gearRow("Probe Mule Sword") && !!gearRow("Probe Mule Mail"),
            equipped: [mSword?.system.equipped ?? null, mMail?.system.equipped ?? null],
            d20: !!gearRow("Probe Mule Sword")?.querySelector('[data-action="attack"]'),
            fists: ["Probe Mule Sword", "Probe Mule Mail"].filter((n) => gearRow(n)?.querySelector(".item-toggle-equipped")).length,
            ac: mule.system.ac, typed: mule.system.armorClass,
          };
          // Belongs to, from the mule's own sheet: the GM picks the other knave, and the owners follow it.
          mule.sheet.changeTab("knave", "primary");
          const sel = await until(() => mule.sheet.element?.querySelector("select.kn-belongs-to"), 5000);
          out.belongs = { select: !!sel, disabled: !!sel?.disabled, option: !!sel?.querySelector(`option[value="${other.id}"]`) };
          if (sel && out.belongs.option) { sel.value = other.id; sel.dispatchEvent(new Event("change", { bubbles: true })); }
          // The ownership rewrite is the last write, after the employer's.
          await until(() => mule.system.employer === other.id && mule.ownership[bob.id] === OWNER && mule.ownership[alice.id] === undefined, 10000);
          Object.assign(out.belongs, {
            employer: mule.system.employer === other.id, bobOwns: mule.ownership[bob.id] === OWNER, aliceGone: mule.ownership[alice.id] === undefined,
            observer: mule.ownership.default === OBSERVER,
          });
          await mule.sheet.close();
        }

        // Knave 1e's price list: the Donkey/Pack Horse makes the same capacity-50 animal.
        await R.applyRules("1e");
        shop = await openShop();
        const DONKEY = "donkey/pack horse";
        await until(() => shopRow(shop, DONKEY), 5000);
        out.shop1e = !!shop;
        out.donkeyRow = rowText(shop, DONKEY);
        const n1 = carriers().length;
        out.boughtDonkey = await buy(shop, DONKEY);
        await until(() => carriers().length > n1 && !knave.items.some((i) => i.name === "Donkey/Pack Horse"), 10000);
        await wait(1000 * scale);
        track();
        const donkeys = carriers().filter((a) => a.name === "Donkey/Pack Horse");
        out.donkey = {
          n: donkeys.length, capacity: donkeys[0]?.system.capacity ?? null, aliceOwns: donkeys[0]?.ownership[alice.id] === OWNER,
          rowLeft: knave.items.some((i) => i.name === "Donkey/Pack Horse"),
        };
        await shop?.close();
        return out;
      }, [SYS, TIME_SCALE], { label: "the mule bought and loaded" });
    } finally {
      // The rules put back; the shop closed; every actor the part made, and every chat card since it began, deleted.
      restored = await writeInPage(gm, async ([sys, scale]) => {
        const ns = "base-knavery";
        const keep = globalThis.knProbeTransport;
        if (!keep) return false;
        const R = await import(`${sys}/rules.js`);
        for (const app of [...foundry.applications.instances.values()]) if (app.element?.classList.contains("knavery-marketplace")) await app.close();
        for (const [k, v] of Object.entries(keep.rules)) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        for (const a of game.actors) {
          if (a.type === "npc" && a.system.role === "transport" && keep.actors.includes(a.system.employer) && !keep.actors.includes(a.id)) keep.actors.push(a.id);
        }
        for (const id of keep.actors) {
          const a = game.actors.get(id);
          await a?.sheet?.close();
          await a?.delete();
        }
        // Twice: a change-log card for the last move may land just after the first sweep.
        for (let i = 0; i < 2; i++) {
          const fresh = game.messages.filter((m) => !keep.messages.includes(m.id)).map((m) => m.id);
          if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
          await new Promise((res) => setTimeout(res, 500 * scale));
        }
        delete globalThis.knProbeTransport;
        return R.RULE_KEYS.every((k) => game.settings.get(ns, k) === keep.rules[k]) && keep.actors.every((id) => !game.actors.has(id))
          && game.messages.every((m) => keep.messages.includes(m.id));
      }, [SYS, TIME_SCALE], { label: "the mule probe cleaned up" }).catch(() => false);
    }
    const a = r ?? {};
    const m = a.mule ?? {};
    ok(a.shop2e && a.muleRow === a.want50 && a.dogRow !== null && a.dogRow !== a.want50 && !a.dogCarries,
      "Knave 2e: the Mule's aisle row reads \"carries 50 slots\"; the Dog's row (no capacity) keeps its ordinary slots",
      JSON.stringify({ shop: a.shop2e, mule: a.muleRow, dog: a.dogRow, dogCarries: a.dogCarries, want: a.want50 }));
    ok(a.boughtMule && m.n === 1 && a.before === 0 && m.role === "transport" && m.capacity === 50 && m.slotsMax === 50
      && m.hp?.[0] === 0 && m.hp[1] === 0 && m.link && m.friendly && m.art,
    "buying the Mule through the shop makes exactly one NPC: an animal or vehicle carrying 50, HP 0/0, a linked Friendly token with the item's picture",
    JSON.stringify({ bought: a.boughtMule, before: a.before, mule: m, img: a.muleImg }));
    ok(m.observer && m.aliceOwns && !m.bobOwns && m.employer && m.party && m.folder === m.party,
      "the mule belongs to the knave: Observer for all, its player (Alice) Owner, Bob not, filed in the Party folder",
      JSON.stringify({ observer: m.observer, aliceOwns: m.aliceOwns, bobOwns: m.bobOwns, employer: m.employer, folder: m.folder, party: m.party }));
    ok(a.coins?.before - a.coins?.after === 30 && a.muleRowLeft === false && m.sheet && m.tab === "inventory",
      "the knave pays 30 coins and keeps no Mule row; the mule's sheet opens on its Inventory page",
      JSON.stringify({ coins: a.coins, rowLeft: a.muleRowLeft, sheet: m.sheet, tab: m.tab }));
    ok(a.boughtDog && a.dog?.row && a.dog.carriers === 1, "buying a Dog leaves a Dog row on the knave and makes no actor", JSON.stringify({ bought: a.boughtDog, dog: a.dog }));
    ok(a.rations?.onMule && a.rations.leftKnave, "Rations dragged onto the mule's sheet move from the knave to the mule", JSON.stringify(a.rations));
    ok(a.overload?.onMule && a.overload.used > a.overload.max && a.overload.text === a.overload.want && a.overload.peril,
      "loading past its capacity is allowed, and the mule's Inventory count shows it in red", JSON.stringify(a.overload));
    ok(a.worn?.onMule && a.worn.rows && a.worn.equipped[0] === false && a.worn.equipped[1] === false && !a.worn.d20
      && a.worn.fists === 0 && a.worn.ac === a.worn.typed,
    "a sword and mail the knave wore, dragged onto the mule, arrive unequipped: no d20 or fist on their rows, and the mule's AC stays as typed",
    JSON.stringify(a.worn));
    ok(a.belongs?.select && !a.belongs.disabled && a.belongs.option && a.belongs.employer && a.belongs.bobOwns
      && a.belongs.aliceGone && a.belongs.observer,
    "the GM sets Belongs to another knave on the mule's sheet: that knave's player (Bob) owns it now, Alice no longer, everyone else observes",
    JSON.stringify(a.belongs));
    ok(a.shop1e && a.donkeyRow === a.want50 && a.boughtDonkey && a.donkey?.n === 1 && a.donkey.capacity === 50
      && a.donkey.aliceOwns && a.donkey.rowLeft === false,
    "Knave 1e: the Donkey/Pack Horse row reads \"carries 50 slots\", and buying it makes one capacity-50 animal Alice owns, its row gone",
    JSON.stringify({ shop: a.shop1e, row: a.donkeyRow, bought: a.boughtDonkey, donkey: a.donkey }));
    ok(restored, "the rules are put back, and every actor and chat card the part made is deleted", JSON.stringify({ restored }));
  });

  await section("41b. Animals and vehicles (1.0.0, issue #2): a mule whose HP are blank takes no damage or fatigue and says so; with HP set it loses HP only, direct damage untripled, and dies at 0; it never tests morale, counts in no side's numbers and never leads it; Carouse and Forage leave it out; Fatigue lists it unticked.", async () => {
    let r = null;
    let restored = false;
    try {
      r = await writeInPage(gm, async ([sys, scale]) => {
        const ns = "base-knavery";
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        // Poll until fn() gives something, for at most ms (scaled like T()).
        const until = async (fn, ms) => {
          const end = Date.now() + ms * scale;
          let v = fn();
          while (!v && Date.now() < end) { await wait(100); v = fn(); }
          return v;
        };
        // The dialogs a step opened: windows that were not there before it.
        const fresh = (before) => [...foundry.applications.instances.values()]
          .filter((x) => !before.has(x) && x instanceof foundry.applications.api.DialogV2);
        const R = await import(`${sys}/rules.js`);
        const H = await import(`${sys}/hazard.js`);
        const Hi = await import(`${sys}/hirelings.js`);
        const Rolls = await import(`${sys}/rolls.js`);
        const Party = await import(`${sys}/party.js`);
        const D = await import(`${sys}/gm-dashboard.js`);
        // Kept for the cleanup, which runs even when the part throws.
        const keep = globalThis.knProbeMuleHurt = {
          rules: Object.fromEntries(R.RULE_KEYS.map((k) => [k, game.settings.get(ns, k)])),
          clock: foundry.utils.deepClone(game.settings.get(ns, "time-clock")),
          actors: [], combats: [], messages: game.messages.map((m) => m.id),
        };
        const { OBSERVER, OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
        const DEFEATED = CONFIG.specialStatusEffects.DEFEATED;
        const alice = game.users.getName("Alice");
        // Knave 2e: its first-casualty breaking point and the leaders' check.
        await R.applyRules("2e");
        const folder = Party.partyFolder();
        const knave = await Actor.create({
          name: "Probe Hurt Knave", type: "character", ownership: { default: 0, [alice.id]: OWNER },
          system: { abilities: { CHA: { value: 2 } }, hp: { value: 4, max: 4 } },
        });
        keep.actors.push(knave.id);
        // The mule as a lead-out makes it: HP blank, 50 slots, Alice's, belonging to her knave, filed with the party.
        const mule = await Actor.create({
          name: "Probe Hurt Mule", type: "npc", folder: folder?.id ?? null, ownership: { default: OBSERVER, [alice.id]: OWNER },
          prototypeToken: { actorLink: true, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY },
          system: { role: "transport", level: 0, hp: { value: 0, max: 0 }, capacity: 50, employer: knave.id },
        });
        keep.actors.push(mule.id);
        // A hireling on the party's side (a player owns it: no token needed, initiative.js onPcSide).
        const hire = await Actor.create({
          name: "Probe Hurt Hireling", type: "npc", ownership: { default: 0, [alice.id]: OWNER },
          system: { role: "hireling", level: 1, hp: { value: 3, max: 3 }, morale: 7, employer: knave.id },
        });
        keep.actors.push(hire.id);
        const out = { folder: !!folder, noHpLine: game.i18n.format("KNAVERY.Damage.NoHp", { name: mule.name }) };
        const breaking = (c) => game.messages.filter((m) => m.getFlag(ns, "breaking")?.combat === c.id);
        const muleCards = () => game.messages.filter((m) => m.speaker?.actor === mule.id && m.content.includes("knavery-damage-card"));
        const state = (combat) => {
          const c = combat?.combatants.find((x) => x.actor === mule);
          return {
            hp: [mule.system.hp.value, mule.system.hp.max], wounds: mule.system.wounds ?? 0, dead: mule.system.dead,
            defeated: !!c?.isDefeated, status: mule.statuses.has(DEFEATED),
          };
        };

        // A running combat: the knave, the hireling and the mule, all on the party's side.
        const combat1 = await Combat.create({ scene: null, active: true });
        keep.combats.push(combat1.id);
        await combat1.createEmbeddedDocuments("Combatant", [knave, hire, mule].map((a) => ({ actorId: a.id })));
        await combat1.startCombat();
        await wait(500 * scale);
        out.inCombat = game.combat === combat1 && combat1.combatants.size === 3;

        // HP blank: 3 damage through the system's own path changes nothing, and its card says why.
        const hit0 = await mule.applyDamage(3, { source: "Probe" });
        await wait(800 * scale);
        const card0 = muleCards().at(-1) ?? null;
        out.zero = { result: hit0, ...state(combat1), card: card0?.content.includes(out.noHpLine) ?? false };

        // Fatigue: the Time page's window lists the mule unticked, the knave ticked; the GM ticks the mule alone.
        const before = new Set(foundry.applications.instances.values());
        const pending = H.applyFatigue();
        const dlg = await until(() => fresh(before).find((x) => x.rendered && x.element?.querySelector('input[name="hit"]')), 5000);
        const box = (id) => dlg?.element?.querySelector(`input[name="hit"][value="${id}"]`) ?? null;
        out.fatigueList = { dialog: !!dlg, mule: !!box(mule.id), muleTicked: box(mule.id)?.checked ?? null, knave: !!box(knave.id), knaveTicked: box(knave.id)?.checked ?? null };
        for (const b of dlg?.element?.querySelectorAll('input[name="hit"]') ?? []) b.checked = b.value === mule.id;
        dlg?.element?.querySelector('footer button[data-action="ok"]')?.click();
        const dealt = await Promise.race([pending, wait(10000 * scale).then(() => "timeout")]);
        if (dealt === "timeout") for (const x of fresh(before)) await x.close();
        await wait(800 * scale);
        const card1 = muleCards().at(-1) ?? null;
        out.fatigue = { dealt, ...state(combat1), card: !!card1 && card1.id !== card0?.id && card1.content.includes(out.noHpLine) };

        // The GM sets 4 HP: 2 damage leaves 2 and no wounds; 1 direct damage takes 1 (not tripled); 4 more kill it.
        await mule.update({ "system.hp.max": 4, "system.hp.value": 4 });
        const hit2 = await mule.applyDamage(2, { source: "Probe" });
        out.set = { result: hit2, ...state(combat1) };
        const hitD = await mule.applyDamage(1, { direct: true, source: "Probe" });
        out.direct = { result: hitD, ...state(combat1) };
        const hit4 = await mule.applyDamage(4, { source: "Probe" });
        // The last write of a fall is the auto flag, after the combatant's defeat and core's status.
        await until(() => mule.getFlag(ns, "autoDead"), 5000);
        // A breaking-point card, were one coming from the fall, has posted by now.
        await wait(1500 * scale);
        out.kill = { result: hit4, ...state(combat1), cards: breaking(combat1).map((m) => m.getFlag(ns, "breaking").reason) };

        // It never tests morale: rolling it posts nothing.
        const morale = () => game.messages.filter((m) => m.getFlag(ns, "morale") && m.speaker?.actor === mule.id).length;
        const m0 = morale();
        out.morale = { tests: Hi.testsMorale(mule), roll: (await Rolls.rollMorale(mule)) ?? null, posted: 0 };
        await wait(500 * scale);
        out.morale.posted = morale() - m0;
        if (out.morale.roll) out.morale.roll = "a card";
        await combat1.delete();

        // Healed, its level now above every CHA on its side, the mule joins a second fight standing. The knave falls:
        // the side counts the knave and the hireling (half of them down), the cards name the hireling and never the
        // mule, and the mule does not lead the side.
        await mule.update({ "system.hp.value": 4, "system.level": 3 });
        await until(() => !mule.getFlag(ns, "autoDead") && !mule.statuses.has(DEFEATED), 5000);
        const combat2 = await Combat.create({ scene: null, active: true });
        keep.combats.push(combat2.id);
        await combat2.createEmbeddedDocuments("Combatant", [mule, hire, knave].map((a) => ({ actorId: a.id })));
        await combat2.startCombat();
        await wait(500 * scale);
        out.leader = { pc: combat2.pickLeaders().pc?.actor?.name ?? null, want: knave.name };
        await combat2.combatants.find((c) => c.actor === knave)?.update({ defeated: true });
        await until(() => breaking(combat2).length >= 2, 5000);
        await wait(1000 * scale);
        out.side = {
          standing: !state(combat2).dead && !state(combat2).defeated,
          keys: combat2.getFlag(ns, "breaking") ?? [],
          cards: breaking(combat2).map((m) => ({
            reason: m.getFlag(ns, "breaking").reason, mule: m.content.includes(mule.uuid) || m.content.includes(mule.name),
            hire: m.content.includes(hire.uuid),
          })),
        };
        await combat2.delete();

        // Carouse (Dice) and Forage (Time, travel) offer the knave, never the mule; the XP page lists no row for it.
        const pickList = async (tab, action) => {
          await D.openGmDashboard(tab);
          const btn = await until(() => document.querySelector(`#knavery-gm-dashboard section[data-tab="${tab}"] [data-action="${action}"]`), 5000);
          if (!btn) return { button: false };
          const was = new Set(foundry.applications.instances.values());
          btn.click();
          const win = await until(() => fresh(was).find((x) => x.rendered && x.element?.querySelector('select[name="pc"]')), 5000);
          const values = [...(win?.element?.querySelectorAll('select[name="pc"] option') ?? [])].map((o) => o.value);
          for (const x of fresh(was)) await x.close();
          return { button: true, dialog: !!win, knave: values.includes(knave.id), mule: values.includes(mule.id) };
        };
        out.carouse = await pickList("dice", "carouse");
        await H.setClock({ mode: "travel" });
        out.forage = await pickList("time", "forage");
        await D.openGmDashboard("xp");
        const xp = (id) => document.querySelector(`#knavery-gm-dashboard section[data-tab="xp"] input[name="xpPc"][value="${id}"]`);
        await until(() => xp(knave.id), 5000);
        out.xp = { knave: !!xp(knave.id), mule: !!xp(mule.id) };
        await foundry.applications.instances.get("knavery-gm-dashboard")?.close();
        return out;
      }, [SYS, TIME_SCALE], { label: "the hurt mule's fights" });
    } finally {
      // The rules and the clock put back; every window, combat, actor and chat card the part made, gone.
      restored = await writeInPage(gm, async ([sys, scale]) => {
        const ns = "base-knavery";
        const keep = globalThis.knProbeMuleHurt;
        if (!keep) return false;
        const R = await import(`${sys}/rules.js`);
        for (const app of [...foundry.applications.instances.values()]) {
          if (app instanceof foundry.applications.api.DialogV2) await app.close();
        }
        await foundry.applications.instances.get("knavery-gm-dashboard")?.close();
        for (const id of keep.combats) await game.combats.get(id)?.delete();
        for (const [k, v] of Object.entries(keep.rules)) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        await game.settings.set(ns, "time-clock", keep.clock);
        for (const id of keep.actors) {
          const a = game.actors.get(id);
          await a?.sheet?.close();
          await a?.delete();
        }
        // Twice: a card from the last write may land just after the first sweep.
        for (let i = 0; i < 2; i++) {
          const fresh = game.messages.filter((m) => !keep.messages.includes(m.id)).map((m) => m.id);
          if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
          await new Promise((res) => setTimeout(res, 500 * scale));
        }
        delete globalThis.knProbeMuleHurt;
        return R.RULE_KEYS.every((k) => game.settings.get(ns, k) === keep.rules[k])
          && JSON.stringify(game.settings.get(ns, "time-clock")) === JSON.stringify(keep.clock)
          && keep.actors.every((id) => !game.actors.has(id)) && keep.combats.every((id) => !game.combats.has(id))
          && game.messages.every((m) => keep.messages.includes(m.id));
      }, [SYS, TIME_SCALE], { label: "the hurt mule probe cleaned up" }).catch(() => false);
    }
    const a = r ?? {};
    const z = a.zero ?? {};
    ok(a.inCombat && z.result?.noHp === true && z.result.hpLost === 0 && z.result.dead === false && z.hp?.[0] === 0 && z.hp[1] === 0
      && !z.dead && !z.defeated && !z.status && z.card,
    "with its HP blank (0 of 0), 3 damage changes nothing: the mule stays alive, its combatant not defeated and no skull, and its damage card says it has no HP yet",
    JSON.stringify({ inCombat: a.inCombat, zero: z, want: a.noHpLine }));
    const f = a.fatigue ?? {};
    ok(a.folder && a.fatigueList?.dialog && a.fatigueList.mule && a.fatigueList.muleTicked === false && a.fatigueList.knave && a.fatigueList.knaveTicked === true
      && f.dealt === 1 && f.hp?.[0] === 0 && f.hp[1] === 0 && !f.dead && !f.defeated && !f.status && f.card,
    "the Fatigue window lists the mule unticked and the knave ticked; ticked by the GM, the blank mule takes nothing and its card says so",
    JSON.stringify({ folder: a.folder, list: a.fatigueList, fatigue: f }));
    ok(a.set?.hp?.[0] === 2 && a.set.hp[1] === 4 && a.set.wounds === 0 && a.set.result?.wounds === 0 && !a.set.dead
      && a.direct?.hp?.[0] === 1 && a.direct.result?.hpLost === 1 && !a.direct.dead,
    "once the GM sets 4 HP, 2 damage leaves 2 of 4 and no wounds, and 1 direct damage takes 1 HP, not tripled",
    JSON.stringify({ set: a.set, direct: a.direct }));
    ok(a.kill?.result?.dead === true && a.kill.hp?.[0] === 0 && a.kill.dead && a.kill.defeated && a.kill.status && a.kill.cards?.length === 0,
      "4 more kill it: dead, its combatant defeated with core's skull; its fall, like the damage before it, raises no breaking-point card",
      JSON.stringify(a.kill));
    ok(a.morale?.tests === false && a.morale.roll === null && a.morale.posted === 0,
      "an animal or vehicle never tests morale: rolling the mule's posts nothing", JSON.stringify(a.morale));
    const s = a.side ?? {};
    ok(a.leader?.pc === a.leader?.want && s.standing && s.keys?.includes("first:pcs") && s.keys.includes("half:pcs")
      && s.cards?.length >= 1 && s.cards.every((c) => !c.mule && c.hire),
    "in a running combat the mule, its level above every CHA, does not lead the party's side; the knave's fall is half the side (the knave and the hireling, not the mule), and every breaking-point card names the hireling, never the mule",
    JSON.stringify({ leader: a.leader, side: s }));
    ok(a.carouse?.dialog && a.carouse.knave && !a.carouse.mule && a.forage?.dialog && a.forage.knave && !a.forage.mule && a.xp?.knave && !a.xp.mule,
      "Carouse and Forage offer the knave and leave the mule out; the XP page lists no row for it",
      JSON.stringify({ carouse: a.carouse, forage: a.forage, xp: a.xp }));
    ok(restored, "the rules and the clock are put back; every combat, actor and chat card the part made is deleted", JSON.stringify({ restored }));
  });

  await section("41c. Animals and vehicles (1.0.0, issue #2): what packed gear counts for. The knave's Inventory says \"With you\" with its mule's load, red when over, and opens its sheet; a rest with no ration on the knave eats one from the mule and names it, else the knave's own; treasure on the mule in the Party folder counts in the XP page's award; a relic dragged onto it arrives switched off; arrows only on the mule are never shot.", async () => {
    let r = null;
    let restored = false;
    try {
      r = await writeInPage(gm, async ([sys, scale]) => {
        const ns = "base-knavery";
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        // Poll until fn() gives something, for at most ms (scaled like T()).
        const until = async (fn, ms) => {
          const end = Date.now() + ms * scale;
          let v = fn();
          while (!v && Date.now() < end) { await wait(100); v = fn(); }
          return v;
        };
        const R = await import(`${sys}/rules.js`);
        const I = await import(`${sys}/i18n.js`);
        const Party = await import(`${sys}/party.js`);
        const D = await import(`${sys}/gm-dashboard.js`);
        const Rolls = await import(`${sys}/rolls.js`);
        const Relics = await import(`${sys}/relics.js`);
        const keys = await import(`${sys}/keys.js`);
        const has = (k) => game.settings.settings.has(`${ns}.${k}`);
        // Kept for the cleanup, which runs even when the part throws: the rules, the ammo switch, the actors, the chat.
        const keep = globalThis.knProbePacked = {
          rules: Object.fromEntries(R.RULE_KEYS.map((k) => [k, game.settings.get(ns, k)])),
          ammo: has("ranged-ammo") ? game.settings.get(ns, "ranged-ammo") : null,
          actors: [], messages: game.messages.map((m) => m.id),
        };
        const { OBSERVER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
        // Knave 2e: treasure XP is 1 a coin.
        await R.applyRules("2e");
        if (has("ranged-ammo")) await game.settings.set(ns, "ranged-ammo", true);
        const folder = Party.partyFolder();
        const out = { folder: !!folder };
        // The knave, in the Party folder, CHA 1 for one blessing, at full HP (a rest changes no HP); it carries nothing.
        const knave = await Actor.create({
          name: "Probe Pack Knave", type: "character", folder: folder?.id ?? null,
          system: { abilities: { CHA: { value: 1 } }, hp: { value: 4, max: 4 } },
        });
        keep.actors.push(knave.id);
        // Its Inventory page while nothing belongs to it: no With you line.
        await knave.sheet.render({ force: true });
        await until(() => knave.sheet.rendered, 5000);
        knave.sheet.changeTab("inventory", "primary");
        const page = () => knave.sheet.element?.querySelector(".knavery-page-inventory") ?? null;
        await until(() => page(), 5000);
        out.none = { page: !!page(), line: !!page()?.querySelector(".kn-with-you") };

        // A mule that belongs to it, in the Party folder (the GM owns it): three rations and a 40c gem.
        const mule = await Actor.create({
          name: "Probe Pack Mule", type: "npc", folder: folder?.id ?? null, ownership: { default: OBSERVER },
          prototypeToken: { actorLink: true }, system: { role: "transport", level: 0, hp: { value: 0, max: 0 }, capacity: 50, employer: knave.id },
        });
        keep.actors.push(mule.id);
        const madePack = await mule.createEmbeddedDocuments("Item", [
          { name: "Probe Pack Rations", type: "item", system: { slots: 1, quantity: 3 } },
          { name: "Probe Pack Gem", type: "item", system: { slots: 1, cost: 40, treasure: true } },
        ], { knNoLog: true });
        // Matched up, not by position: the documents may come back in another order.
        const [muleRations, gem] = ["Probe Pack Rations", "Probe Pack Gem"].map((n) => madePack.find((d) => d.name === n));

        // The open sheet follows: "With you:" and the mule's slots used / what it carries; red once it is loaded past them.
        const line = () => page()?.querySelector(".kn-with-you") ?? null;
        const entry = () => line()?.querySelector(`.kn-with-you-entry[data-actor-id="${mule.id}"]`) ?? null;
        const wantEntry = () => game.i18n.format("KNAVERY.Transport.WithYouEntry", { name: mule.name, used: I.num(mule.calcSlotsUsed()), max: I.num(mule.system.slotsMax) });
        await until(() => entry()?.textContent.trim() === wantEntry(), 5000);
        out.line = {
          label: line()?.querySelector(".kn-with-you-label")?.textContent.trim() ?? null, wantLabel: game.i18n.localize("KNAVERY.Transport.WithYou"),
          text: entry()?.textContent.trim() ?? null, want: wantEntry(), used: mule.calcSlotsUsed(), peril: !!entry()?.classList.contains("peril"),
          entries: line()?.querySelectorAll(".kn-with-you-entry").length ?? 0,
        };
        await mule.update({ "system.capacity": 1 });
        await until(() => entry()?.classList.contains("peril") && entry().textContent.trim() === wantEntry(), 5000);
        out.over = { text: entry()?.textContent.trim() ?? null, want: wantEntry(), peril: !!entry()?.classList.contains("peril") };
        await mule.update({ "system.capacity": 50 });
        await until(() => entry() && !entry().classList.contains("peril"), 5000);
        // A click on the entry opens the mule's sheet.
        await mule.sheet.close();
        entry()?.click();
        out.opened = { clicked: !!entry(), sheet: !!(await until(() => mule.sheet.rendered, 5000)) };
        await mule.sheet.close();
        await knave.sheet.close();

        // A rest; its card must be the last message (a later write's card would have landed in the wait).
        const restCard = async () => {
          const seen = new Set(game.messages.map((m) => m.id));
          const done = await Promise.race([
            knave.rest({ slept: true, ate: true }).then(() => "done", (e) => `threw: ${e?.message ?? e}`),
            wait(10000 * scale).then(() => "timeout"),
          ]);
          await wait(800 * scale);
          const last = game.messages.contents.at(-1) ?? null;
          const card = last && !seen.has(last.id) ? new DOMParser().parseFromString(last.content, "text/html").body : null;
          return { done, last: !!card?.querySelector(".kind-rest"), lines: [...(card?.querySelectorAll("li") ?? [])].map((li) => li.textContent.trim()) };
        };
        // No ration on the knave: the rest eats one of the mule's three, and its card names the mule.
        const r1 = await restCard();
        out.fromMule = {
          ...r1, left: mule.items.get(muleRations.id)?.system.quantity ?? null,
          want: game.i18n.format("KNAVERY.RestCard.AteFrom", { item: "Probe Pack Rations", left: 2, carrier: mule.name }),
        };
        // A ration on the knave: the rest eats the knave's own, and the mule's two stay.
        const [own] = await knave.createEmbeddedDocuments("Item", [
          { name: "Probe Pack Own Rations", type: "item", system: { slots: 1, quantity: 1 } }], { knNoLog: true });
        const r2 = await restCard();
        out.fromPack = {
          ...r2, own: knave.items.has(own.id), mule: mule.items.get(muleRations.id)?.system.quantity ?? null,
          want: game.i18n.format("KNAVERY.RestCard.Ate", { item: "Probe Pack Own Rations", left: 0 }),
        };

        // Treasure brought back, on the XP page: the mule's gem stays hidden while no knave is ticked; with the knave
        // ticked (and only the gem left ticked among the treasure listed) it shows, counts and is awarded.
        await D.openGmDashboard("xp");
        const app = await until(() => {
          const a = foundry.applications.instances.get("knavery-gm-dashboard");
          return a?.rendered ? a : null;
        }, 5000);
        app?.changeTab("xp", "primary");
        const root = () => app?.element ?? null;
        const gemBox = () => root()?.querySelector(`.dash-xp-treasure-item input[name="xpTreasure"][value="${gem.uuid}"]`) ?? null;
        const pcBox = () => root()?.querySelector(`.dash-xp-row input[name="xpPc"][value="${knave.id}"]`) ?? null;
        await until(() => gemBox() && pcBox(), 5000);
        const mode = () => root()?.querySelector('[name="xpMode"]') ?? null;
        out.treasure = { mode: !!mode()?.querySelector('option[value="treasure"]'), row: !!gemBox(), pc: !!pcBox() };
        if (mode()) { mode().value = "treasure"; mode().dispatchEvent(new Event("change", { bubbles: true })); }
        const coinsBox = root()?.querySelector('[name="xpCoins"]');
        if (coinsBox) coinsBox.value = "";
        for (const b of root()?.querySelectorAll('input[name="xpPc"]') ?? []) b.checked = false;
        for (const b of root()?.querySelectorAll('input[name="xpTreasure"]') ?? []) b.checked = b.value === gem.uuid;
        pcBox()?.dispatchEvent(new Event("change", { bubbles: true }));
        await wait(300 * scale);
        out.treasure.hiddenUnticked = !!gemBox()?.closest(".dash-xp-treasure-item")?.hidden;
        if (pcBox()) { pcBox().checked = true; pcBox().dispatchEvent(new Event("change", { bubbles: true })); }
        await wait(300 * scale);
        out.treasure.shownTicked = !!gemBox() && !gemBox().closest(".dash-xp-treasure-item")?.hidden;
        out.treasure.total = root()?.querySelector(".dash-xp-treasure-total")?.textContent.trim() ?? null;
        out.treasure.wantTotal = game.i18n.format("KNAVERY.Dashboard.TreasureTotal", { coins: 40, xp: 40, n: 1 });
        const xp0 = knave._source.system.xp;
        const seenAward = new Set(game.messages.map((m) => m.id));
        root()?.querySelector('[data-action="awardXp"]')?.click();
        // The award card is the last write, after the knave's XP and the gem marked counted.
        const award = await until(() => game.messages.contents.findLast((m) => !seenAward.has(m.id) && m.getFlag(ns, "treasure")), 10000);
        Object.assign(out.treasure, {
          xp: knave._source.system.xp - xp0, counted: mule.items.get(gem.id)?.system.treasureCounted ?? null, card: award?.getFlag(ns, "treasure") ?? null,
        });
        await app?.close();

        // A relic with its blessing switched on, dragged from the knave onto the mule: it arrives switched off, its
        // Blessing kept, and the mule's row has no switch (B3's arrival rule; no code of this batch).
        const [relic] = await knave.createEmbeddedDocuments("Item", [
          { name: "Probe Pack Relic", type: "item", system: { slots: 1, kind: "relic", blessing: "Probe blessing" } }], { knNoLog: true });
        out.relic = { set: await Relics.setBlessing(relic, true) };
        out.relic.on = !!(await until(() => knave.items.get(relic.id)?.system.blessingActive === true, 5000));
        await mule.sheet._onDropItem(new DragEvent("drop"), knave.items.get(relic.id));
        await until(() => mule.items.getName("Probe Pack Relic") && !knave.items.has(relic.id), 5000);
        const moved = mule.items.getName("Probe Pack Relic");
        Object.assign(out.relic, { found: !!moved, active: moved?.system.blessingActive ?? null, blessing: moved?.system.blessing ?? null, left: !knave.items.has(relic.id) });
        await mule.sheet.render({ force: true });
        await until(() => mule.sheet.rendered, 5000);
        mule.sheet.changeTab("inventory", "primary");
        const relicRow = await until(() => (moved ? mule.sheet.element?.querySelector(`.knavery-page-inventory .knavery-items-list-row[data-item-id="${moved.id}"]`) : null), 5000);
        out.relic.row = !!relicRow;
        out.relic.toggle = !!relicRow?.querySelector('[data-action="itemToggleBlessing"]');
        await mule.sheet.close();

        // Arrows only on the mule: the knave's Bow shows none at hand, the shot still goes and says so, the mule's
        // ten stay (B5's own-pack rule; no code of this batch; section 42 checks it from the ammo side).
        const gearIndex = await game.packs.get(`${ns}.gear`).getIndex();
        const packItem = async (name, type, system = {}) => {
          const doc = await game.packs.get(`${ns}.gear`).getDocument(gearIndex.find((e) => e.name === name && e.type === type)?._id ?? "");
          const data = doc.toObject();
          delete data._id;
          Object.assign(data.system, system);
          return data;
        };
        const [bow] = await knave.createEmbeddedDocuments("Item", [await packItem("Bow", "weapon", { equipped: true })], { knNoLog: true });
        const [muleArrows] = await mule.createEmbeddedDocuments("Item", [await packItem("Arrows", "item", { quantity: 10 })], { knNoLog: true });
        const arrowsLabel = game.i18n.localize("KNAVERY.Ammo.Kind.arrows");
        // Only the window this step opens; a click that does not settle it fails instead of hanging.
        const prompts = () => [...foundry.applications.instances.values()]
          .filter((a) => a instanceof foundry.applications.api.DialogV2 && a.element?.classList.contains("knavery-roll-prompt"));
        const shot = await (async () => {
          const seen = new Set(game.messages.map((m) => m.id));
          const old = new Set(prompts());
          const pr = Rolls.openAttack(knave);
          const dlgApp = await until(() => prompts().find((a) => !old.has(a) && a.rendered), 10000);
          const dlg = dlgApp?.element ?? null;
          if (!dlg) return { dialog: false };
          await wait(300 * scale);
          const input = dlg.querySelector(`input[name="weapon"][value="${bow.id}"]`);
          if (input) { input.checked = true; input.dispatchEvent(new Event("change", { bubbles: true })); }
          const t = input?.closest(".kn-attack-weapon")?.querySelector(".kn-ammo-tag") ?? null;
          const tag = t ? { text: t.textContent.trim(), none: t.classList.contains("kn-ammo-none") } : null;
          const target = dlg.querySelector('select[name="target"]');
          if (target) target.value = "";
          const dmg = dlg.querySelector('input[name="rollDamage"]');
          if (dmg) dmg.checked = false;
          const straight = dlg.querySelector('footer button[data-action="normal"]');
          if (!straight) { await dlgApp.close(); return { dialog: true, tag, msg: false }; }
          straight.click();
          const settled = await Promise.race([pr.then(() => true, () => true), wait(15000 * scale).then(() => false)]);
          if (!settled) { await dlgApp.close(); return { dialog: true, tag, msg: false, settled: false }; }
          const msg = await until(() => game.messages.contents.findLast((m) => !seen.has(m.id) && m.speaker?.actor === knave.id && m.getFlag(ns, "attack")), 10000);
          const card = msg ? new DOMParser().parseFromString(msg.content, "text/html").body : null;
          const note = card?.querySelector(".card-note.kn-ammo-note") ?? null;
          return { dialog: true, tag, msg: !!msg, note: note ? { text: note.textContent.trim(), none: note.classList.contains("kn-ammo-none") } : null };
        })();
        out.arrows = {
          ...shot, wantTag: I.P("KNAVERY.Ammo.Count", 0, { ammo: arrowsLabel }), want: game.i18n.format("KNAVERY.Ammo.None", { ammo: arrowsLabel }),
          mule: mule.items.get(muleArrows.id)?.system.quantity ?? null,
        };

        // The Guide: the Animals and vehicles part of Your Knave and of Items (GM) say what packed food and loot count
        // for, as house rules, and that arrows and relics must be on the knave.
        const guide = await game.packs.get(`${ns}.guide`).getDocuments();
        const said = (title, id) => {
          const p = keys.findByKey(guide[0].pages, title);
          const body = p ? new DOMParser().parseFromString(p.text.content, "text/html").body : null;
          let text = "";
          for (let el = body?.querySelector(`h2#${id}`)?.nextElementSibling; el && el.tagName !== "H2"; el = el.nextElementSibling) text += `${el.textContent}\n`;
          return text;
        };
        const reads = (t) => /house rul/.test(t) && /ration/.test(t) && /treasure/i.test(t) && /arrows/i.test(t) && /relic/i.test(t);
        out.guide = {
          players: reads(said("Your Knave (players)", "knave-animals-and-vehicles")),
          gm: reads(said("Items, Careers and the Marketplace (GM)", "items-animals-and-vehicles")),
        };
        return out;
      }, [SYS, TIME_SCALE], { label: "the packed gear checks" });
    } finally {
      // The rules and the ammo switch put back; every window, actor and chat card the part made, gone.
      restored = await writeInPage(gm, async ([sys, scale]) => {
        const ns = "base-knavery";
        const keep = globalThis.knProbePacked;
        if (!keep) return false;
        const R = await import(`${sys}/rules.js`);
        for (const app of [...foundry.applications.instances.values()]) {
          if (app instanceof foundry.applications.api.DialogV2) await app.close();
        }
        await foundry.applications.instances.get("knavery-gm-dashboard")?.close();
        for (const [k, v] of Object.entries(keep.rules)) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        if (keep.ammo !== null && game.settings.get(ns, "ranged-ammo") !== keep.ammo) await game.settings.set(ns, "ranged-ammo", keep.ammo);
        for (const id of keep.actors) {
          const a = game.actors.get(id);
          await a?.sheet?.close();
          await a?.delete();
        }
        // Twice: a card from the last write may land just after the first sweep.
        for (let i = 0; i < 2; i++) {
          const fresh = game.messages.filter((m) => !keep.messages.includes(m.id)).map((m) => m.id);
          if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
          await new Promise((res) => setTimeout(res, 500 * scale));
        }
        delete globalThis.knProbePacked;
        return R.RULE_KEYS.every((k) => game.settings.get(ns, k) === keep.rules[k])
          && (keep.ammo === null || game.settings.get(ns, "ranged-ammo") === keep.ammo)
          && keep.actors.every((id) => !game.actors.has(id)) && game.messages.every((m) => keep.messages.includes(m.id));
      }, [SYS, TIME_SCALE], { label: "the packed gear probe cleaned up" }).catch(() => false);
    }
    const a = r ?? {};
    const l = a.line ?? {};
    ok(a.folder && a.none?.page && !a.none.line && l.label === l.wantLabel && l.text === l.want && l.used > 0 && !l.peril && l.entries === 1,
      "the knave's Inventory has no With you line until a mule belongs to it; then the line reads \"With you:\" and the mule's name with its slots used / what it carries",
      JSON.stringify({ folder: a.folder, none: a.none, line: l }));
    ok(a.over?.peril && a.over.text === a.over.want && a.opened?.clicked && a.opened.sheet,
      "loaded past what it carries, the mule's entry turns red; a click on it opens the mule's sheet", JSON.stringify({ over: a.over, opened: a.opened }));
    const fm = a.fromMule ?? {};
    const fp = a.fromPack ?? {};
    ok(fm.done === "done" && fm.last && fm.lines?.includes(fm.want) && fm.left === 2
      && fp.done === "done" && fp.last && fp.lines?.includes(fp.want) && fp.own === false && fp.mule === 2,
    "with no ration on the knave, a rest eats one of the mule's three, its card naming the mule and the last message; with one on the knave, the rest eats the knave's own and leaves the mule's two",
    JSON.stringify({ fromMule: fm, fromPack: fp }));
    const tr = a.treasure ?? {};
    ok(tr.mode && tr.row && tr.pc && tr.hiddenUnticked && tr.shownTicked && tr.total === tr.wantTotal && tr.xp === 40 && tr.counted === true
      && tr.card?.coins === 40 && tr.card.xp === 40,
    "the XP page's Treasure brought back lists the gem on the mule in the Party folder once a knave who helped is ticked (hidden before), and the award gives that knave its 40 XP and marks the gem counted",
    JSON.stringify(tr));
    const rl = a.relic ?? {};
    ok(rl.set && rl.on && rl.found && rl.active === false && rl.blessing === "Probe blessing" && rl.left && rl.row && !rl.toggle,
      "a relic with its blessing on, dragged onto the mule, arrives switched off with its Blessing kept, and the mule's row has no switch",
      JSON.stringify(rl));
    const ar = a.arrows ?? {};
    ok(ar.dialog && ar.tag?.text === ar.wantTag && ar.tag.none && ar.msg && ar.note?.text === ar.want && ar.note.none && ar.mule === 10,
      "with arrows only on the mule, the knave's Bow shows none at hand; the shot still goes, its card says none was at hand, and the mule's ten stay",
      JSON.stringify(ar));
    ok(a.guide?.players && a.guide.gm,
      "the Guide's Animals and vehicles parts (players and GM) say, as house rules, that packed rations and treasure count and that arrows and relics must be on the knave",
      JSON.stringify(a.guide));
    ok(restored, "the rules and the ammo switch are put back; every actor and chat card the part made is deleted", JSON.stringify({ restored }));
  });

  await section("41d. Create NPC's Animal or vehicle, and the Marketplace on NPC sheets (user, 2026-12-13): the window has the tile and lists the price list's Mule with what it carries, the GM's own transport items first; it makes the sheet a purchase would (carrying 50, HP 0/0, a linked Friendly token with the item's picture, the Party folder), belonging to the chosen knave, whose player owns it, with no coins spent, nothing added to or taken from the knave and no change-log card; with no one chosen it belongs to no one; an item the list does not offer makes nothing; Knave 1e's list is its own.", async () => {
    let r = null;
    let win = null;
    let restored = false;
    try {
      // Knave 2e's price list, a knave of Alice's with coins, and a transport item of the GM's own in the Items sidebar.
      const setup = await writeInPage(gm, async ([sys]) => {
        const ns = "base-knavery";
        const R = await import(`${sys}/rules.js`);
        const keep = globalThis.knProbeCarrier = {
          rules: Object.fromEntries(R.RULE_KEYS.map((k) => [k, game.settings.get(ns, k)])),
          log: game.settings.get(ns, "change-log"),
          actors: [], items: [], messages: game.messages.map((m) => m.id), actorsBefore: game.actors.map((a) => a.id),
        };
        await R.applyRules("2e");
        await game.settings.set(ns, "change-log", true);
        const alice = game.users.getName("Alice");
        const knave = await Actor.create({ name: "Probe Carrier Knave", type: "character", ownership: { default: 0, [alice.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER }, system: { coins: 100 } });
        keep.actors.push(knave.id);
        const barge = await Item.create({ name: "Probe Barge", type: "transport", system: { capacity: 120, crew: 2, speed: "30'" } });
        keep.items.push(barge.id);
        return { knave: knave.id, knaveName: knave.name };
      }, [SYS], { label: "the carrier part's setup" });

      // The window: its Animal or vehicle tile and line; pressed, the second step lists what it may be (the GM's own
      // first, the Mule with what it carries) and Belongs to with the knave; then closed unanswered.
      gm.evaluate(() => { game.knavery.createNpcInteractive(); });
      await gm.waitForSelector('.knavery-create-npc .form-footer button[data-action="transport"]', { timeout: T(10000) });
      const tileRead = await gm.evaluate(() => {
        const tile = document.querySelector('.knavery-create-npc .form-footer button[data-action="transport"]');
        return {
          tile: tile?.textContent.includes(game.i18n.localize("KNAVERY.Npc.Kind.transport")) ?? false,
          line: tile?.querySelector(".kn-create-sub")?.textContent.trim() ?? null, wantLine: game.i18n.localize("KNAVERY.Npc.Hint.transport"),
        };
      });
      await gm.locator('.knavery-create-npc .form-footer button[data-action="transport"]').click();
      await gm.waitForSelector('.knavery-npc-step select[name="carrier"]', { timeout: T(10000) }).catch(() => {});
      win = await gm.evaluate(([knaveId, tileRead]) => {
        const root = document.querySelector(".knavery-npc-step");
        const opts = (name) => [...(root?.querySelectorAll(`select[name="${name}"] option`) ?? [])].map((o) => ({ value: o.value, text: o.textContent.trim() }));
        return {
          ...tileRead,
          carriers: opts("carrier").map((o) => o.text), wantMule: `Mule, ${game.i18n.format("KNAVERY.Market.Carries.other", { n: 50 })}`,
          wantBarge: `Probe Barge, ${game.i18n.format("KNAVERY.Market.Carries.other", { n: 120 })}`,
          belongs: opts("assignedTo"), knave: knaveId, noOne: game.i18n.localize("KNAVERY.Npc.NoOne"),
          label: root?.querySelector(".kn-npc-assign label")?.textContent.trim() ?? null, wantLabel: game.i18n.localize("KNAVERY.Transport.BelongsTo"),
        };
      }, [setup.knave, tileRead]);
      await closeDialogs();

      r = await writeInPage(gm, async ([sys, scale, knaveId]) => {
        const ns = "base-knavery";
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const keep = globalThis.knProbeCarrier;
        const N = await import(`${sys}/npc-generator.js`);
        const Party = await import(`${sys}/party.js`);
        const R = await import(`${sys}/rules.js`);
        const { OBSERVER, OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
        const alice = game.users.getName("Alice");
        const bob = game.users.getName("Bob");
        const knave = game.actors.get(knaveId);
        const made = () => game.actors.filter((a) => !keep.actorsBefore.includes(a.id) && !keep.actors.includes(a.id));
        const track = () => { for (const a of made()) keep.actors.push(a.id); };
        const out = {};
        const choices = await N.carrierChoices();
        const mule = choices.find((c) => c.name === "Mule") ?? null;
        // The GM's own (the world's Items) come before every price-list entry.
        const barge = choices.findIndex((c) => c.name === "Probe Barge");
        const firstListed = choices.findIndex((c) => c.uuid.startsWith("Compendium."));
        out.choices = { barge, firstListed, mule: mule ? { capacity: mule.capacity, pack: mule.uuid.startsWith(`Compendium.${ns}.gear.`) } : null };
        const muleItem = mule ? await fromUuid(mule.uuid) : null;
        const coins = knave._source.system.coins;
        const itemsBefore = knave.items.size;

        // For the knave: the mule a purchase would make, with no coins spent.
        const a = mule ? await N.createNpc({ kind: "transport", carrier: mule.uuid, carrierOf: knave.id }) : null;
        await wait(1000 * scale);
        const fresh = made();
        track();
        out.forKnave = a ? {
          n: fresh.length, name: a.name, role: a.system.role, capacity: a.system.capacity, slotsMax: a.system.slotsMax,
          crew: a.system.crew, speed: a.system.speed, wantCrew: muleItem?.system.crew ?? null, wantSpeed: String(muleItem?.system.speed ?? ""),
          hp: [a.system.hp.value, a.system.hp.max], link: a.prototypeToken.actorLink === true,
          friendly: a.prototypeToken.disposition === CONST.TOKEN_DISPOSITIONS.FRIENDLY,
          art: !!muleItem?.img && a.img === muleItem.img && a.prototypeToken.texture.src === muleItem.img,
          observer: a.ownership.default === OBSERVER, aliceOwns: a.ownership[alice.id] === OWNER, bobOwns: a.testUserPermission(bob, "OWNER"),
          employer: a.system.employer === knave.id, folder: a.folder?.id ?? null, party: Party.partyFolder()?.id ?? null,
          coins: [coins, knave._source.system.coins], items: [itemsBefore, knave.items.size],
          cards: game.messages.filter((m) => !keep.messages.includes(m.id)).length,
        } : { n: fresh.length };

        // For no one yet, under a name the GM typed.
        const b = mule ? await N.createNpc({ kind: "transport", carrier: mule.uuid, name: "Probe Carrier Spare" }) : null;
        await wait(500 * scale);
        track();
        out.noOne = b ? {
          name: b.name, token: b.prototypeToken.name, employer: b.system.employer, observer: b.ownership.default === OBSERVER,
          playerOwns: game.users.some((u) => !u.isGM && b.testUserPermission(u, "OWNER")), capacity: b.system.capacity,
        } : null;

        // Its sheet's Belongs to (and a hireling's Employer): the label and its box wrap together, on one row, and no
        // one reads "No one yet" (user, 2026-12-13: the box had wrapped below its label as an unlabelled "—").
        const until = async (fn, ms) => {
          const end = Date.now() + ms * scale;
          let v = fn();
          while (!v && Date.now() < end) { await wait(100); v = fn(); }
          return v;
        };
        const field = async (actor, selector, labelKey) => {
          const sel = await until(() => actor.sheet.element?.querySelector(selector), 5000);
          const pair = sel?.closest(".kn-field-pair") ?? null;
          const label = pair?.querySelector("label") ?? null;
          const [lr, sr] = [label?.getBoundingClientRect(), sel?.getBoundingClientRect()];
          return {
            found: !!sel, value: sel?.value ?? null, empty: sel?.options[0]?.textContent.trim() ?? null, shown: sel?.selectedOptions[0]?.textContent.trim() ?? null,
            label: label?.textContent.trim() ?? null, wantLabel: game.i18n.localize(labelKey), want: game.i18n.localize("KNAVERY.Npc.NoOne"),
            oneRow: !!(lr && sr) && Math.abs((lr.top + lr.height / 2) - (sr.top + sr.height / 2)) < sr.height / 2,
          };
        };
        out.belongs = b ? await field(b, "select.kn-belongs-to", "KNAVERY.Transport.BelongsTo") : null;
        const hire = await N.createNpc({ kind: "hireling", name: "Probe Carrier Porter" });
        track();
        out.employerField = hire ? await field(hire, 'select[name="system.employer"]', "KNAVERY.Employer") : null;

        // The Marketplace on NPC sheets (user, 2026-12-13): the hireling's and the animal's Inventory have the control;
        // what the hireling buys, the knave it belongs to pays for; an animal that belongs to no one has Buy off, and
        // the GM's Take loads it.
        const M = await import(`${sys}/marketplace.js`);
        out.shopControl = { hire: !!hire?.sheet.element?.querySelector(".item-shop"), spare: !!b?.sheet.element?.querySelector(".item-shop") };
        const openShop = async (actor) => {
          const before = new Set(foundry.applications.instances.values());
          await M.openMarketplace(actor);
          return (await until(() => [...foundry.applications.instances.values()]
            .find((x) => !before.has(x) && x.element?.classList.contains("knavery-marketplace")), 5000)) ?? null;
        };
        const press = async (shop, name, cls) => {
          const btn = shop?.element?.querySelector(`.mkt-row[data-name="${name}"] ${cls}`);
          if (!btn || btn.disabled) return false;
          btn.click();
          await wait(200);
          return !!(await until(() => !btn.isConnected || !btn.disabled, 15000));
        };
        const count = (actor, name) => actor.items.filter((i) => i.name === name).reduce((n, i) => n + (i.system.quantity ?? 1), 0);
        if (hire) {
          await hire.update({ "system.employer": knave.id }, { knNoLog: true });
          const shop = await openShop(hire);
          const cost = Number(shop?.element?.querySelector('.mkt-row[data-name="torch"]')?.dataset.cost);
          const payer = shop?.element?.querySelector(".mkt-payer")?.textContent.trim() ?? null;
          const [k0, h0, t0] = [knave._source.system.coins, hire._source.system.coins, count(hire, "Torch")];
          const seen = new Set(game.messages.map((m) => m.id));
          const bought = await press(shop, "torch", ".mkt-buy");
          await until(() => count(hire, "Torch") > t0, 5000);
          const card = game.messages.find((m) => !seen.has(m.id) && m.content.includes("knavery-market-note"));
          out.npcBuy = {
            shop: !!shop, title: shop?.element?.querySelector(".window-title")?.textContent.trim() ?? null,
            wantTitle: game.i18n.format("KNAVERY.Market.Title", { name: hire.name }), cost, bought,
            payer, wantPayer: game.i18n.format("KNAVERY.Market.PaidBy", { name: knave.name }),
            knavePaid: k0 - knave._source.system.coins, hirePaid: h0 - hire._source.system.coins, torches: count(hire, "Torch") - t0,
            card: card ? new DOMParser().parseFromString(card.content, "text/html").body.textContent.trim() : null,
            wantCard: game.i18n.format(`KNAVERY.Market.BoughtFor.${game.i18n.pluralRules.select(cost) === "one" ? "one" : "other"}`, { name: "Torch", npc: hire.name, n: cost.toLocaleString(game.i18n.lang) }), speaker: card?.speaker?.actor === knave.id,
          };
          await shop?.close();
        }
        if (b) {
          const shop = await openShop(b);
          const buys = [...(shop?.element?.querySelectorAll(".mkt-buy") ?? [])];
          const r0 = count(b, "Rations");
          const took = await press(shop, "rations", ".mkt-take");
          await until(() => count(b, "Rations") > r0, 5000);
          out.npcTake = {
            shop: !!shop, buyOff: buys.length > 0 && buys.every((x) => x.disabled),
            payer: shop?.element?.querySelector(".mkt-payer")?.textContent.trim() ?? null, wantPayer: game.i18n.localize("KNAVERY.Market.NoPayer"),
            took, rations: count(b, "Rations") - r0, coins: b._source.system.coins,
          };
          await shop?.close();
        }

        // An item the list does not offer (the Dog, which carries nothing; a made-up uuid) makes nothing.
        const index = await game.packs.get(`${ns}.gear`).getIndex();
        const dog = [...index].find((e) => e.name === "Dog");
        const before = game.actors.size;
        const dogMade = dog ? await N.createNpc({ kind: "transport", carrier: dog.uuid, carrierOf: knave.id }) : "no dog";
        const fakeMade = await N.createNpc({ kind: "transport", carrier: `Compendium.${ns}.gear.Item.notARealItem0` });
        await wait(500 * scale);
        track();
        out.refused = { dog: !!dog, dogMade: dogMade === null, fakeMade: fakeMade === null, added: game.actors.size - before };

        // Knave 1e's price list: its own beasts and carts (the Donkey/Pack Horse), none of Knave 2e's.
        await R.applyRules("1e");
        const list1e = await N.carrierChoices();
        out.list1e = {
          donkey: list1e.find((c) => c.name === "Donkey/Pack Horse")?.capacity ?? null,
          only1e: list1e.filter((c) => c.uuid.startsWith("Compendium.")).every((c) => c.uuid.startsWith(`Compendium.${ns}.gear-1e.`)),
          noMule: !list1e.some((c) => c.name === "Mule"),
        };
        // Back to Knave 2e's price list: Alice's shop below buys from its Gear aisle (1e has no plain "Torch").
        await R.applyRules("2e");
        out.aliceMule = a?.id ?? null;
        return out;
      }, [SYS, TIME_SCALE, setup.knave], { label: "Create NPC's animals and NPC shops" });

      // A player's side: with the player marketplace on, Alice's own mule has the control; Bob, who only observes it,
      // has none.
      if (r?.aliceMule) {
        const keepMarket = await gm.evaluate(() => game.settings.get("base-knavery", "allow-player-marketplace"));
        await SET(gm, "allow-player-marketplace", true);
        try {
          const look = (page) => writeInPage(page, async ([id, scale]) => {
            const actor = game.actors.get(id);
            if (!actor) return { actor: false };
            await actor.sheet.render({ force: true });
            const end = Date.now() + 5000 * scale;
            while (!actor.sheet.element?.querySelector(".knavery-items-list-header") && Date.now() < end) await new Promise((res) => setTimeout(res, 100));
            const out = { actor: true, list: !!actor.sheet.element?.querySelector(".knavery-items-list-header"), shop: !!actor.sheet.element?.querySelector(".item-shop") };
            await actor.sheet.close();
            return out;
          }, [r.aliceMule, TIME_SCALE], { label: "the mule's sheet looked at" });
          r.playerShop = { alice: await look(alice), bob: await look(bob) };
          // Alice buys a Torch for her mule from her own client: it lands on the mule, and her knave pays.
          const coinsOf = () => gm.evaluate((id) => game.actors.get(id)?._source.system.coins ?? null, setup.knave);
          const k0 = await coinsOf();
          const bought = await writeInPage(alice, async ([sys, id, scale]) => {
            const wait = (ms) => new Promise((res) => setTimeout(res, ms));
            const until = async (fn, ms) => {
              const end = Date.now() + ms * scale;
              let v = fn();
              while (!v && Date.now() < end) { await wait(100); v = fn(); }
              return v;
            };
            const M = await import(`${sys}/marketplace.js`);
            const actor = game.actors.get(id);
            const before = new Set(foundry.applications.instances.values());
            await M.openMarketplace(actor);
            const shop = await until(() => [...foundry.applications.instances.values()]
              .find((x) => !before.has(x) && x.element?.classList.contains("knavery-marketplace")), 5000);
            const payer = shop?.element?.querySelector(".mkt-payer")?.textContent.trim() ?? null;
            const btn = shop?.element?.querySelector('.mkt-row[data-name="torch"] .mkt-buy');
            const enabled = !!btn && !btn.disabled;
            if (enabled) {
              btn.click();
              await wait(200);
              await until(() => !btn.isConnected || !btn.disabled, 15000);
            }
            await until(() => actor.items.some((i) => i.name === "Torch"), 5000);
            const torches = actor.items.filter((i) => i.name === "Torch").length;
            await shop?.close();
            return { shop: !!shop, payer, enabled, torches };
          }, [SYS, r.aliceMule, TIME_SCALE], { label: "Alice's Torch for her mule" });
          r.aliceBuy = { ...bought, paid: k0 - await coinsOf(), cost: r.npcBuy?.cost ?? null };
        } finally {
          await SET(gm, "allow-player-marketplace", keepMarket);
        }
      }
    } finally {
      // The rules and the change log put back; every sheet, actor, world item and chat card the part made, gone.
      restored = await writeInPage(gm, async ([sys, scale]) => {
        const ns = "base-knavery";
        const keep = globalThis.knProbeCarrier;
        if (!keep) return false;
        const R = await import(`${sys}/rules.js`);
        for (const app of [...foundry.applications.instances.values()]) if (app.element?.classList.contains("knavery-marketplace")) await app.close();
        for (const [k, v] of Object.entries(keep.rules)) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        if (game.settings.get(ns, "change-log") !== keep.log) await game.settings.set(ns, "change-log", keep.log);
        for (const a of game.actors) if (!keep.actorsBefore.includes(a.id) && !keep.actors.includes(a.id) && a.system?.role === "transport") keep.actors.push(a.id);
        for (const id of keep.actors) {
          const a = game.actors.get(id);
          await a?.sheet?.close();
          await a?.delete();
        }
        for (const id of keep.items) await game.items.get(id)?.delete();
        for (let i = 0; i < 2; i++) {
          const fresh = game.messages.filter((m) => !keep.messages.includes(m.id)).map((m) => m.id);
          if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
          await new Promise((res) => setTimeout(res, 500 * scale));
        }
        delete globalThis.knProbeCarrier;
        return R.RULE_KEYS.every((k) => game.settings.get(ns, k) === keep.rules[k]) && game.settings.get(ns, "change-log") === keep.log
          && keep.actors.every((id) => !game.actors.has(id)) && keep.items.every((id) => !game.items.has(id))
          && game.messages.every((m) => keep.messages.includes(m.id));
      }, [SYS, TIME_SCALE], { label: "the carrier part's clean-up" }).catch(() => false);
    }
    const w = win ?? {};
    ok(w.tile && w.line === w.wantLine && w.carriers?.includes(w.wantBarge) && w.carriers.includes(w.wantMule)
      && w.carriers.indexOf(w.wantBarge) < w.carriers.indexOf(w.wantMule)
      && w.belongs?.[0]?.value === "" && w.belongs[0].text === w.noOne && w.belongs.some((o) => o.value === w.knave) && w.label === w.wantLabel,
    "Create NPC's Animal or vehicle tile carries its line; its second step's Which lists the GM's own Probe Barge before \"Mule, carries 50 slots\"; Belongs to offers No one yet and the knave",
    JSON.stringify(w));
    const a = r ?? {};
    const k = a.forKnave ?? {};
    ok(a.choices?.barge >= 0 && a.choices.barge < a.choices.firstListed && a.choices.mule?.capacity === 50 && a.choices.mule.pack && k.n === 1 && k.name === "Mule"
      && k.role === "transport" && k.capacity === 50 && k.slotsMax === 50 && k.crew === k.wantCrew && k.speed === k.wantSpeed
      && k.hp?.[0] === 0 && k.hp[1] === 0 && k.link && k.friendly && k.art,
    "Animal or vehicle with the Mule makes exactly one NPC as a purchase would: an animal or vehicle carrying 50, the item's crew and speed, HP 0/0, a linked Friendly token with the item's picture",
    JSON.stringify({ choices: a.choices, made: k }));
    ok(k.observer && k.aliceOwns && !k.bobOwns && k.employer && k.party && k.folder === k.party
      && k.coins?.[0] === k.coins[1] && k.items?.[0] === k.items[1] && k.cards === 0,
    "it belongs to the chosen knave (Alice owns it, Bob observes), filed in the Party folder; the knave keeps every coin and item, and no change-log card is posted",
    JSON.stringify(k));
    const n = a.noOne ?? {};
    ok(n.name === "Probe Carrier Spare" && n.token === n.name && n.employer === "" && n.observer && !n.playerOwns && n.capacity === 50,
      "with Belongs to left at No one yet and a name typed, it takes that name (its token too), belongs to no one, and every player observes it",
      JSON.stringify(n));
    const bf = a.belongs ?? {};
    const ef = a.employerField ?? {};
    ok(bf.found && bf.value === "" && bf.empty === bf.want && bf.shown === bf.want && bf.label === bf.wantLabel && bf.oneRow
      && ef.found && ef.value === "" && ef.empty === ef.want && ef.shown === ef.want && ef.label === ef.wantLabel && ef.oneRow,
    "the animal's sheet shows Belongs to beside its box, reading \"No one yet\" when it belongs to no one; a hireling's Employer the same",
    JSON.stringify({ belongs: bf, employer: ef }));
    const nb = a.npcBuy ?? {};
    const nt = a.npcTake ?? {};
    ok(a.shopControl?.hire && a.shopControl.spare && nb.shop && nb.title === nb.wantTitle && nb.payer === nb.wantPayer && nb.cost > 0
      && nb.bought && nb.knavePaid === nb.cost && nb.hirePaid === 0 && nb.torches === 1 && nb.card === nb.wantCard && nb.speaker,
    "NPC sheets have the Marketplace (user, 2026-12-13): a Torch bought in a hireling's shop lands on the hireling, its knave pays (named by the purse and in the chat line), the hireling's own coins untouched",
    JSON.stringify({ control: a.shopControl, buy: nb }));
    ok(nt.shop && nt.buyOff && nt.payer === nt.wantPayer && nt.took && nt.rations === 1 && nt.coins === 0,
      "an animal that belongs to no one has every Buy off, saying no knave pays; the GM's Take still puts Rations on it for nothing",
      JSON.stringify(nt));
    const ps = a.playerShop ?? {};
    ok(ps.alice?.list && ps.alice.shop && ps.bob?.list && !ps.bob.shop,
      "with the player marketplace on, Alice sees the Marketplace on her own mule's sheet; Bob, who only observes it, does not",
      JSON.stringify(ps));
    const ab = a.aliceBuy ?? {};
    ok(ab.shop && ab.enabled && ab.payer === nb.wantPayer && ab.torches === 1 && ab.cost > 0 && ab.paid === ab.cost,
      "Alice buys a Torch in her mule's shop from her own client: it lands on the mule, and her knave pays",
      JSON.stringify(ab));
    ok(a.refused?.dog && a.refused.dogMade && a.refused.fakeMade && a.refused.added === 0,
      "an item the list does not offer (the Dog, which carries nothing; a made-up uuid) makes nothing", JSON.stringify(a.refused));
    ok(a.list1e?.donkey === 50 && a.list1e.only1e && a.list1e.noMule,
      "on Knave 1e's price list the list is Knave 1e's own (Donkey/Pack Horse, carrying 50), with no Knave 2e Mule", JSON.stringify(a.list1e));
    ok(restored, "the rules and the change log are put back; every actor, world item and chat card the part made is deleted", JSON.stringify({ restored }));
  });

  await section("41e. Who plays it (user, 2026-12-13, as Pumpkin Coach does): Belongs to shows a long knave's name whole; the Actors sidebar stars what a player owns and shows the GM the players' names; the Party page names an NPC's players, its knave's when no player owns it; a sheet's title bar names its players and follows a change of employer.", async () => {
    let r = null;
    let side = null;
    let restored = false;
    try {
      r = await writeInPage(gm, async ([sys, scale]) => {
        const ns = "base-knavery";
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const until = async (fn, ms) => {
          const end = Date.now() + ms * scale;
          let v = fn();
          while (!v && Date.now() < end) { await wait(100); v = fn(); }
          return v;
        };
        const R = await import(`${sys}/rules.js`);
        const N = await import(`${sys}/npc-generator.js`);
        const Party = await import(`${sys}/party.js`);
        const { openGmDashboard } = await import(`${sys}/gm-dashboard.js`);
        const keep = globalThis.knProbeMarks = {
          rules: Object.fromEntries(R.RULE_KEYS.map((k) => [k, game.settings.get(ns, k)])),
          actors: [], messages: game.messages.map((m) => m.id), actorsBefore: game.actors.map((a) => a.id),
          dashboard: foundry.applications.instances.get("knavery-gm-dashboard")?.rendered ?? false,
        };
        await R.applyRules("2e");
        const { OBSERVER, OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
        const alice = game.users.getName("Alice");
        const folder = Party.partyFolder()?.id ?? null;
        // A knave of Alice's with a long name, its mule, a hireling working for it and a stranger, all in the Party.
        const knave = await Actor.create({ name: "Probe Marks Knave of the Long Road", type: "character", folder, ownership: { default: OBSERVER, [alice.id]: OWNER } });
        keep.actors.push(knave.id);
        const mule = (await N.carrierChoices()).find((c) => c.name === "Mule");
        const a = mule ? await N.createNpc({ kind: "transport", carrier: mule.uuid, carrierOf: knave.id, name: "Probe Marks Mule" }) : null;
        const hire = await N.createNpc({ kind: "hireling", name: "Probe Marks Porter" });
        const stranger = await N.createNpc({ kind: "person", name: "Probe Marks Stranger" });
        for (const x of [a, hire, stranger]) if (x) keep.actors.push(x.id);
        await hire?.update({ "system.employer": knave.id, folder }, { knNoLog: true });
        await stranger?.update({ folder }, { knNoLog: true });
        await wait(500 * scale);
        const out = { folder: !!folder, made: !!(a && hire && stranger), ids: { knave: knave.id, mule: a?.id, hire: hire?.id, stranger: stranger?.id } };

        // Belongs to on the mule's sheet: wide enough for the knave's whole name, in the box's own font.
        const sel = a ? await until(() => a.sheet.element?.querySelector("select.kn-belongs-to"), 5000) : null;
        if (sel) {
          const ctx = document.createElement("canvas").getContext("2d");
          ctx.font = getComputedStyle(sel).font;
          const text = Math.ceil(ctx.measureText(knave.name).width);
          out.width = { box: sel.clientWidth, text, shown: sel.selectedOptions[0]?.textContent.trim() ?? null, want: knave.name };
        }

        // The sidebar, the GM's: stars and names on what a player owns by name.
        await ui.actors.render({ force: true });
        await wait(300 * scale);
        const mark = (id) => {
          const row = ui.actors.element?.querySelector(`li.directory-item.entry[data-entry-id="${id}"]`);
          return row ? { star: !!row.querySelector(":scope > .kn-own-star"), who: row.querySelector(":scope > .kn-own-who")?.textContent.trim() ?? null } : null;
        };
        out.gmSide = { knave: mark(knave.id), mule: a ? mark(a.id) : null, hire: hire ? mark(hire.id) : null, stranger: stranger ? mark(stranger.id) : null };

        // The Party page: each row's players, and the tooltip naming the knave when they come through it.
        openGmDashboard();
        const app = await until(() => foundry.applications.instances.get("knavery-gm-dashboard")?.rendered && foundry.applications.instances.get("knavery-gm-dashboard"), 5000);
        app?.changeTab("party", "primary");
        await wait(600 * scale);
        await app?.render({ parts: ["party"] });
        await wait(400 * scale);
        const line = (id) => {
          const el = app?.element?.querySelector(`.dash-party-row[data-actor-id="${id}"] .dash-party-players`);
          return el ? { text: el.textContent.replace(/\s+/g, " ").trim(), tip: el.dataset.tooltipText ?? null } : null;
        };
        const role = (k) => game.i18n.localize(`KNAVERY.Role.${k}`);
        out.party = {
          knave: line(knave.id), mule: a ? line(a.id) : null, hire: hire ? line(hire.id) : null, stranger: stranger ? line(stranger.id) : null,
          want: { mule: `Alice · ${role("transport")}`, hire: `Alice · ${role("hireling")}`, stranger: role("npc"), tip: game.i18n.format("KNAVERY.Party.BelongsTo", { name: knave.name }) },
        };

        // Titles: the players' names on the mule's and the hireling's sheets, none on the stranger's; the hireling's
        // follows its employer being cleared, without a reopen.
        const titleOf = async (actor) => {
          if (!actor) return null;
          if (!actor.sheet.rendered) await actor.sheet.render({ force: true });
          await until(() => actor.sheet.rendered, 5000);
          return actor.sheet.window?.title?.textContent.trim() ?? null;
        };
        out.titles = { mule: await titleOf(a), hire: await titleOf(hire), stranger: await titleOf(stranger) };
        if (hire) {
          await hire.update({ "system.employer": "" });
          await until(() => !hire.sheet.window?.title?.textContent.startsWith("Alice"), 5000);
          out.titles.hireAfter = hire.sheet.window?.title?.textContent.trim() ?? null;
          out.titles.hireStillOpen = hire.sheet.rendered;
        }
        return out;
      }, [SYS, TIME_SCALE], { label: "the who-plays-it actors and marks" });

      // The sidebar on the players' pages: Alice's star on her knave and mule, none on the hireling; Bob's on none.
      if (r?.ids) {
        const look = (page) => writeInPage(page, async ([ids, scale]) => {
          await ui.actors.render({ force: true });
          await new Promise((res) => setTimeout(res, 400 * scale));
          const mark = (id) => {
            const row = ui.actors.element?.querySelector(`li.directory-item.entry[data-entry-id="${id}"]`);
            return row ? { star: !!row.querySelector(":scope > .kn-own-star"), who: !!row.querySelector(":scope > .kn-own-who") } : null;
          };
          return { knave: mark(ids.knave), mule: mark(ids.mule), hire: mark(ids.hire) };
        }, [r.ids, TIME_SCALE], { label: "a player's Actors sidebar" });
        side = { alice: await look(alice), bob: await look(bob) };
        // A picture for the maintainer: the mule's sheet (its title and Belongs to), the Party page and the GM's
        // Actors sidebar with its stars and names.
        await writeInPage(gm, async ([sys, ids, scale]) => {
          const { openGmDashboard } = await import(`${sys}/gm-dashboard.js`);
          try { ui.sidebar.expand?.(); ui.sidebar.changeTab("actors", "primary"); } catch { /* the picture only */ }
          const mule = game.actors.get(ids.mule);
          await mule?.sheet.render({ force: true });
          mule?.sheet.setPosition({ left: 70, top: 30 });
          await openGmDashboard("party");
          foundry.applications.instances.get("knavery-gm-dashboard")?.setPosition({ left: 70, top: 330 });
          await ui.actors.render({ force: true });
          await new Promise((res) => setTimeout(res, 800 * scale));
        }, [SYS, r.ids, TIME_SCALE], { label: "the who-plays-it picture's windows" }).catch(() => {});
        await gm.screenshot({ path: `${SHOTS}/chargen-who-plays-it.png` });
        await writeInPage(gm, (id) => game.actors.get(id)?.sheet.close(), r.ids.mule, { label: "the mule's sheet closed" }).catch(() => {});
      }
    } finally {
      restored = await writeInPage(gm, async ([sys, scale]) => {
        const ns = "base-knavery";
        const keep = globalThis.knProbeMarks;
        if (!keep) return false;
        const R = await import(`${sys}/rules.js`);
        for (const [k, v] of Object.entries(keep.rules)) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        for (const a of game.actors) if (!keep.actorsBefore.includes(a.id) && !keep.actors.includes(a.id)) keep.actors.push(a.id);
        for (const id of keep.actors) {
          const a = game.actors.get(id);
          await a?.sheet?.close();
          await a?.delete();
        }
        if (!keep.dashboard) await foundry.applications.instances.get("knavery-gm-dashboard")?.close();
        for (let i = 0; i < 2; i++) {
          const fresh = game.messages.filter((m) => !keep.messages.includes(m.id)).map((m) => m.id);
          if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
          await new Promise((res) => setTimeout(res, 500 * scale));
        }
        delete globalThis.knProbeMarks;
        return R.RULE_KEYS.every((k) => game.settings.get(ns, k) === keep.rules[k]) && keep.actors.every((id) => !game.actors.has(id))
          && game.messages.every((m) => keep.messages.includes(m.id));
      }, [SYS, TIME_SCALE], { label: "the who-plays-it clean-up" }).catch(() => false);
    }
    const a = r ?? {};
    ok(a.folder && a.made, "the part's knave, mule, hireling and stranger are made, in the Party folder", JSON.stringify({ folder: a.folder, made: a.made }));
    const w = a.width ?? {};
    ok(w.shown === w.want && w.box >= w.text + 20,
      "the mule's Belongs to box is wide enough for its knave's whole name (\"Probe Marks Knave of the Long Road\"), in its own font",
      JSON.stringify(w));
    const g = a.gmSide ?? {};
    ok(g.knave?.star && g.knave.who === "Alice" && g.mule?.star && g.mule.who === "Alice" && g.hire && !g.hire.star && g.stranger && !g.stranger.star,
      "the GM's Actors sidebar stars the knave and the mule Alice owns, \"Alice\" beside each; the hireling (no player owns it) and the stranger have none",
      JSON.stringify(g));
    const s = side ?? {};
    ok(s.alice?.knave?.star && !s.alice.knave.who && s.alice.mule?.star && !s.alice.hire?.star
      && s.bob?.knave && !s.bob.knave.star && s.bob.mule && !s.bob.mule.star,
    "Alice's sidebar stars her knave and her mule (no names beside them), not the hireling (which she cannot see); Bob's stars neither",
    JSON.stringify(s));
    const p = a.party ?? {};
    ok(p.knave?.text.startsWith("Alice") && p.mule?.text.startsWith(p.want?.mule) && !p.mule.tip
      && p.hire?.text.startsWith(p.want?.hire) && p.hire.tip === p.want.tip && p.stranger?.text.startsWith(p.want?.stranger) && !p.stranger.tip,
    "the Party page names Alice on her knave, \"Alice · Animal or vehicle\" on the mule she owns, \"Alice · Hireling\" on the hireling through its knave (the tooltip says so), and the stranger's role alone",
    JSON.stringify(p));
    const t = a.titles ?? {};
    ok(t.mule === "Alice: Probe Marks Mule" && t.hire === "Alice: Probe Marks Porter" && t.stranger?.endsWith(": Probe Marks Stranger") && !t.stranger.startsWith("Alice")
      && t.hireStillOpen && t.hireAfter?.endsWith(": Probe Marks Porter") && !t.hireAfter.startsWith("Alice"),
    "title bars name the players (\"Alice: Probe Marks Mule\", the hireling through its knave), the stranger's keeps its type; clearing the hireling's employer retitles its open sheet",
    JSON.stringify(t));
    ok(restored, "the rules are put back; every actor and chat card the part made is deleted", JSON.stringify({ restored }));
  });

  /* ------------------------------------------------------------------ */
  await section("41f. Create NPC assigns any kind to a party member, and a character sheet names its edition (user, 2026-12-13): each kind assigned to a knave carries it as its employer, is filed in the Party folder and names it on its sheet under its role's label; one assigned to no one stays out; a character made under Knave 1e reads \"1e sheet\", under 2e \"2e sheet\", in a mixed world with careers \"2e sheet\", a Blank Sheet too; an older (unflagged) character and an NPC show none.", async () => {
    let r = null;
    let restored = false;
    try {
      r = await writeInPage(gm, async ([sys, scale]) => {
        const ns = "base-knavery";
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const until = async (fn, ms) => {
          const end = Date.now() + ms * scale;
          let v = fn();
          while (!v && Date.now() < end) { await wait(100); v = fn(); }
          return v;
        };
        const R = await import(`${sys}/rules.js`);
        const N = await import(`${sys}/npc-generator.js`);
        const C = await import(`${sys}/character-generator.js`);
        const Party = await import(`${sys}/party.js`);
        const keep = globalThis.knProbeAssign = {
          rules: Object.fromEntries(R.RULE_KEYS.map((k) => [k, game.settings.get(ns, k)])),
          actors: [], messages: game.messages.map((m) => m.id), actorsBefore: game.actors.map((a) => a.id),
        };
        await R.applyRules("2e");
        const { OBSERVER, OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
        const alice = game.users.getName("Alice");
        const folder = Party.partyFolder()?.id ?? null;
        const knave = await Actor.create({ name: "Probe Assign Knave", type: "character", folder, ownership: { default: OBSERVER, [alice.id]: OWNER } });
        keep.actors.push(knave.id);
        const out = { folder: !!folder, listed: N.assignableKnaves().some((k) => k.id === knave.id) };

        // One of each kind, assigned to the knave; a person assigned to no one.
        const first = [...(await game.packs.get(`${ns}.monsters`).getIndex())][0];
        const mule = (await N.carrierChoices()).find((c) => c.name === "Mule");
        const made = {
          monster: await N.createNpc({ kind: "monster", name: "Probe Assign Monster", monster: first?._id, hp: "average", assignedTo: knave.id }),
          person: await N.createNpc({ kind: "person", name: "Probe Assign Person", assignedTo: knave.id }),
          hireling: await N.createNpc({ kind: "hireling", name: "Probe Assign Porter", assignedTo: knave.id }),
          companion: await N.createNpc({ kind: "companion", name: "Probe Assign Friend", assignedTo: knave.id }),
          transport: mule ? await N.createNpc({ kind: "transport", carrier: mule.uuid, name: "Probe Assign Mule", assignedTo: knave.id }) : null,
        };
        const loose = await N.createNpc({ kind: "person", name: "Probe Assign Loose" });
        for (const x of [...Object.values(made), loose]) if (x) keep.actors.push(x.id);
        const LABEL = { monster: "KNAVERY.Npc.AssignedTo", person: "KNAVERY.Npc.AssignedTo", hireling: "KNAVERY.Employer", companion: "KNAVERY.Npc.CompanionOf", transport: "KNAVERY.Transport.BelongsTo" };
        const link = async (a) => {
          const sel = a ? await until(() => a.sheet.element?.querySelector('select[name="system.employer"]'), 5000) : null;
          return { label: sel?.closest(".kn-field-pair")?.querySelector("label")?.textContent.trim() ?? null, shown: sel?.selectedOptions[0]?.textContent.trim() ?? null };
        };
        out.kinds = {};
        for (const [kind, a] of Object.entries(made)) {
          out.kinds[kind] = { made: !!a, employer: a?.system.employer === knave.id, inParty: !!folder && a?.folder?.id === folder, ...(await link(a)), want: game.i18n.localize(LABEL[kind]) };
        }
        out.knaveName = knave.name;
        out.loose = { made: !!loose, employer: loose?.system.employer ?? null, inParty: !!folder && loose?.folder?.id === folder, ...(await link(loose)), noOne: game.i18n.localize("KNAVERY.Npc.NoOne") };
        for (const a of [...Object.values(made), loose]) await a?.sheet?.close();

        // "1e sheet" / "2e sheet" in the footer, from the edition createCharacter stamps.
        const footer = async (a) => {
          if (!a) return { made: false };
          if (!a.sheet.rendered) a.sheet.render(true);
          const el = await until(() => a.sheet.element?.querySelector(".knavery-compat-footer"), 5000);
          const out = { made: true, flag: a.getFlag(ns, "builtFor") ?? null, footer: !!el, label: el?.querySelector(".kn-sheet-edition")?.textContent.trim() ?? null };
          await a.sheet.close();
          return out;
        };
        const want = { "1e": game.i18n.localize("KNAVERY.SheetEdition.1e"), "2e": game.i18n.localize("KNAVERY.SheetEdition.2e") };
        out.sheets = { want };
        await R.applyRules("1e");
        const one = await C.createCharacter({ mode: "random", name: "Probe Edition One" });
        if (one) keep.actors.push(one.id);
        out.sheets.one = await footer(one);
        await R.applyRules("2e");
        const two = await C.createCharacter({ mode: "random", name: "Probe Edition Two" });
        if (two) keep.actors.push(two.id);
        out.sheets.two = await footer(two);
        const blank = await C.createCharacter({ mode: "blank", name: "Probe Edition Blank" });
        if (blank) keep.actors.push(blank.id);
        out.sheets.blank = await footer(blank);
        // A mixed world: Knave 1e but for the careers' starting kit.
        await R.applyRules("1e");
        await game.settings.set(ns, "starting-kit", "careers");
        out.sheets.mixedRules = R.currentRules();
        const mixed = await C.createCharacter({ mode: "random", name: "Probe Edition Mixed" });
        if (mixed) keep.actors.push(mixed.id);
        out.sheets.mixed = await footer(mixed);
        // A character made before the stamp (no flag), and an NPC.
        const old = await Actor.create({ name: "Probe Edition Old", type: "character" });
        if (old) keep.actors.push(old.id);
        out.sheets.old = await footer(old);
        const npcEl = made.person ? (made.person.sheet.render(true), await until(() => made.person.sheet.element?.querySelector(".window-content"), 5000)) : null;
        out.sheets.npc = { open: !!npcEl, label: !!made.person?.sheet.element?.querySelector(".kn-sheet-edition") };
        await made.person?.sheet.close();
        out.ids = { one: one?.id, monster: made.monster?.id };
        return out;
      }, [SYS, TIME_SCALE], { label: "the assigned NPCs and edition sheets" });
      // A picture for the maintainer: a Knave 1e character's footer ("1e sheet") and a monster's Assigned to.
      await writeInPage(gm, async ([ids, scale]) => {
        const one = game.actors.get(ids?.one);
        const mon = game.actors.get(ids?.monster);
        await one?.sheet.render({ force: true });
        one?.sheet.setPosition({ left: 70, top: 20 });
        await mon?.sheet.render({ force: true });
        mon?.sheet.setPosition({ left: 560, top: 20 });
        await new Promise((res) => setTimeout(res, 800 * scale));
      }, [r?.ids, TIME_SCALE], { label: "the edition picture's sheets" }).catch(() => {});
      await gm.screenshot({ path: `${SHOTS}/chargen-assigned-and-edition.png` });
    } finally {
      restored = await writeInPage(gm, async ([sys, scale]) => {
        const ns = "base-knavery";
        const keep = globalThis.knProbeAssign;
        if (!keep) return false;
        const R = await import(`${sys}/rules.js`);
        for (const [k, v] of Object.entries(keep.rules)) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        for (const a of game.actors) if (!keep.actorsBefore.includes(a.id) && !keep.actors.includes(a.id)) keep.actors.push(a.id);
        for (const id of keep.actors) {
          const a = game.actors.get(id);
          await a?.sheet?.close();
          await a?.delete();
        }
        for (const u of game.users) if (u.character && keep.actors.includes(u.character.id)) await u.update({ character: null });
        for (let i = 0; i < 2; i++) {
          const fresh = game.messages.filter((m) => !keep.messages.includes(m.id)).map((m) => m.id);
          if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
          await new Promise((res) => setTimeout(res, 500 * scale));
        }
        delete globalThis.knProbeAssign;
        return R.RULE_KEYS.every((k) => game.settings.get(ns, k) === keep.rules[k]) && keep.actors.every((id) => !game.actors.has(id))
          && game.messages.every((m) => keep.messages.includes(m.id));
      }, [SYS, TIME_SCALE], { label: "the assign part's clean-up" }).catch(() => false);
    }
    const a = r ?? {};
    ok(a.folder && a.listed, "the Party folder's knave is offered as a party member", JSON.stringify({ folder: a.folder, listed: a.listed }));
    const k = a.kinds ?? {};
    const kindsOk = ["monster", "person", "hireling", "companion", "transport"].every((n) => k[n]?.made && k[n].employer && k[n].inParty && k[n].label === k[n].want && k[n].shown === a.knaveName);
    ok(kindsOk,
      "a monster, person, hireling, companion and animal assigned to the knave each carry it as employer, sit in the Party folder, and name it on their sheet (Assigned to, Assigned to, Employer, Companion of, Belongs to)",
      JSON.stringify(k));
    const l = a.loose ?? {};
    ok(l.made && !l.employer && !l.inParty && l.shown === l.noOne, "a person assigned to no one has no employer, stays out of the Party folder, and its sheet reads \"No one yet\"", JSON.stringify(l));
    const s = a.sheets ?? {};
    const w = s.want ?? {};
    ok(s.one?.flag === "1e" && s.one.footer && s.one.label === w["1e"] && s.two?.flag === "2e" && s.two.label === w["2e"] && s.blank?.flag === "2e" && s.blank.label === w["2e"],
      "a character made under Knave 1e is stamped 1e and its footer reads \"1e sheet\"; under 2e \"2e sheet\", a Blank Sheet too", JSON.stringify({ one: s.one, two: s.two, blank: s.blank, want: w }));
    ok(s.mixedRules === "custom" && s.mixed?.flag === "2e" && s.mixed.label === w["2e"], "in a mixed world (Knave 1e but careers) a new character reads \"2e sheet\"", JSON.stringify({ rules: s.mixedRules, mixed: s.mixed }));
    ok(s.old?.footer && s.old.flag === null && s.old.label === null && s.npc?.open && !s.npc.label, "a character with no stamp (made before 1.0.0) and an NPC sheet show no edition", JSON.stringify({ old: s.old, npc: s.npc }));
    ok(restored, "the rules are put back; every actor and chat card the part made is deleted", JSON.stringify({ restored }));
  });

  /* ------------------------------------------------------------------ */
  await section("41g. Let it go (user, 2026-12-13): an animal or vehicle's sheet has Let it go for its owner and the GM, none for another player; the owner is refused while it carries anything and it stays; a forged request from a player who does not own it changes nothing; emptied, after a yes, the duty GM deletes it and its token and whispers the GMs and the owner who let it go, spoken by its knave, whose \"With you\" line drops it; the GM lets a loaded one go, its load with it.", async () => {
    let r = null;
    let a1 = null;
    let b1 = null;
    let a2 = null;
    let g = null;
    let restored = false;
    try {
      r = await writeInPage(gm, async ([sys, scale]) => {
        const ns = "base-knavery";
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const R = await import(`${sys}/rules.js`);
        const N = await import(`${sys}/npc-generator.js`);
        const Party = await import(`${sys}/party.js`);
        const keep = globalThis.knProbeLetGo = {
          rules: Object.fromEntries(R.RULE_KEYS.map((k) => [k, game.settings.get(ns, k)])),
          actors: [], scenes: [], messages: game.messages.map((m) => m.id), actorsBefore: game.actors.map((a) => a.id),
        };
        await R.applyRules("2e");
        const { OBSERVER, OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
        const alice = game.users.getName("Alice");
        const folder = Party.partyFolder()?.id ?? null;
        const knave = await Actor.create({ name: "Probe LetGo Knave", type: "character", folder, ownership: { default: OBSERVER, [alice.id]: OWNER } });
        keep.actors.push(knave.id);
        const mule = (await N.carrierChoices()).find((c) => c.name === "Mule");
        const a = mule ? await N.createNpc({ kind: "transport", carrier: mule.uuid, assignedTo: knave.id, name: "Probe LetGo Mule" }) : null;
        const c = mule ? await N.createNpc({ kind: "transport", carrier: mule.uuid, assignedTo: knave.id, name: "Probe LetGo Cart" }) : null;
        for (const x of [a, c]) if (x) keep.actors.push(x.id);
        const pack = (actor, name) => actor?.createEmbeddedDocuments("Item", [{ name, type: "item", system: { slots: 1, quantity: 1 } }], { knNoLog: true });
        const sack = (await pack(a, "Probe LetGo Sack"))?.[0] ?? null;
        const crate = (await pack(c, "Probe LetGo Crate"))?.[0] ?? null;
        // A token of the mule on a scene of the part's own (not viewed).
        const scene = await Scene.create({ name: "Probe LetGo Scene", width: 1000, height: 1000, grid: { size: 100 } });
        keep.scenes.push(scene.id);
        if (a) await scene.createEmbeddedDocuments("Token", [(await a.getTokenDocument({ x: 200, y: 200 })).toObject()]);
        await wait(800 * scale);
        return {
          made: !!(a && c && sack && crate), token: scene.tokens.some((t) => t.actorId === a?.id),
          ids: { knave: knave.id, mule: a?.id, cart: c?.id, sack: sack?.id, crateUuid: crate?.uuid, scene: scene.id },
          ask: a ? game.i18n.format("KNAVERY.Transport.LetGoAsk", { name: a.name, knave: knave.name }) : null,
          load: game.i18n.format("KNAVERY.Transport.LetGoLoadGoes.one", { n: (1).toLocaleString(game.i18n.lang) }),
          note: a ? game.i18n.format("KNAVERY.Transport.LetGoNote", { user: "Alice", name: a.name }) : null,
        };
      }, [SYS, TIME_SCALE], { label: "the let-go part's setup" });

      if (r?.made) {
        // Alice, its owner: the button is there; pressed while the mule carries the sack, a warning, no question, and
        // it stays.
        a1 = await writeInPage(alice, async ([ids, scale]) => {
          const wait = (ms) => new Promise((res) => setTimeout(res, ms));
          const until = async (fn, ms) => { const end = Date.now() + ms * scale; let v = fn(); while (!v && Date.now() < end) { await wait(100); v = fn(); } return v; };
          const mule = await until(() => game.actors.get(ids.mule), 5000);
          if (!mule) return { seen: false };
          await mule.sheet.render({ force: true });
          const btn = await until(() => mule.sheet.element?.querySelector('[data-action="letGo"]'), 5000);
          const warned = [];
          const orig = ui.notifications.warn.bind(ui.notifications);
          ui.notifications.warn = (msg, o) => { warned.push(msg); return orig(msg, o); };
          try {
            btn?.click();
            await wait(1500 * scale);
          } finally { ui.notifications.warn = orig; }
          return { seen: true, button: !!btn, warned, asked: !!document.querySelector(".application.knavery-let-go"), stays: !!game.actors.get(ids.mule), sheetId: mule.sheet.id };
        }, [r.ids, TIME_SCALE], { label: "Alice's Let it go while loaded" });
        // A picture for the maintainer: the mule's own sheet on Alice's page, its Knave page with the button.
        if (a1?.sheetId) await alice.locator(`[id="${a1.sheetId}"]`).screenshot({ path: `${SHOTS}/let-go-sheet.png` }).catch(() => {});

        // Unloaded by the GM; then Bob, who only observes it: no button, and a request he forges changes nothing.
        await writeInPage(gm, async (ids) => { await game.actors.get(ids.mule)?.items.get(ids.sack)?.delete({ knNoLog: true }); }, r.ids, { label: "the mule's sack taken off" });
        b1 = await writeInPage(bob, async ([sys, ids, scale]) => {
          const wait = (ms) => new Promise((res) => setTimeout(res, ms));
          const until = async (fn, ms) => { const end = Date.now() + ms * scale; let v = fn(); while (!v && Date.now() < end) { await wait(100); v = fn(); } return v; };
          const mule = await until(() => game.actors.get(ids.mule), 5000);
          if (!mule) return { seen: false };
          await mule.sheet.render({ force: true });
          await until(() => mule.sheet.rendered, 5000);
          await wait(300 * scale);
          const button = !!mule.sheet.element?.querySelector('[data-action="letGo"]');
          await mule.sheet.close();
          const { emit } = await import(`${sys}/socket.js`);
          emit("letGoTransport", { actorUuid: mule.uuid });
          await wait(2500 * scale);
          return { seen: true, button, stays: !!game.actors.get(ids.mule) };
        }, [SYS, r.ids, TIME_SCALE], { label: "Bob's look and forged let-go" });

        // Alice again, the mule empty: the question names the knave; yes, and it is gone, she is told so, and her
        // knave's "With you" line drops it (the cart stays on it).
        a2 = await writeInPage(alice, async ([ids, scale]) => {
          const wait = (ms) => new Promise((res) => setTimeout(res, ms));
          const until = async (fn, ms) => { const end = Date.now() + ms * scale; let v = fn(); while (!v && Date.now() < end) { await wait(100); v = fn(); } return v; };
          const mule = game.actors.get(ids.mule);
          await until(() => mule && mule.items.size === 0, 5000);
          if (!mule.sheet.rendered) await mule.sheet.render({ force: true });
          const btn = await until(() => mule.sheet.element?.querySelector('[data-action="letGo"]'), 5000);
          const infos = [];
          const orig = ui.notifications.info.bind(ui.notifications);
          ui.notifications.info = (msg, o) => { infos.push(msg); return orig(msg, o); };
          const out = { button: !!btn };
          try {
            btn?.click();
            const dlg = await until(() => document.querySelector(".application.knavery-let-go"), 5000);
            out.asked = dlg?.querySelector(".window-content")?.textContent.replace(/\s+/g, " ").trim() ?? null;
            dlg?.querySelector('button[data-action="yes"]')?.click();
            out.gone = !!(await until(() => !game.actors.get(ids.mule), 8000 * scale));
            out.told = !!(await until(() => infos.includes("KNAVERY.Transport.LetGoDone"), 3000));
          } finally { ui.notifications.info = orig; }
          const knave = game.actors.get(ids.knave);
          await knave?.sheet.render({ force: true });
          await until(() => knave?.sheet.rendered, 5000);
          knave?.sheet.changeTab("inventory", "primary");
          await wait(800 * scale);
          const line = knave?.sheet.element?.querySelector(".kn-with-you")?.textContent.replace(/\s+/g, " ").trim() ?? "";
          out.withYou = { mule: line.includes("Probe LetGo Mule"), cart: line.includes("Probe LetGo Cart") };
          await knave?.sheet.close();
          return out;
        }, [r.ids, TIME_SCALE], { label: "Alice lets the empty mule go" });

        // The GM's page: the token left the scene; the whispered line; then the GM lets the loaded cart go.
        g = await writeInPage(gm, async ([ids, scale]) => {
          const wait = (ms) => new Promise((res) => setTimeout(res, ms));
          const until = async (fn, ms) => { const end = Date.now() + ms * scale; let v = fn(); while (!v && Date.now() < end) { await wait(100); v = fn(); } return v; };
          const scene = game.scenes.get(ids.scene);
          const out = { tokenLeft: scene ? scene.tokens.some((t) => t.actorId === ids.mule) : null, actorGone: !game.actors.get(ids.mule) };
          const note = await until(() => game.messages.contents.findLast((m) => m.content.includes("Probe LetGo Mule")), 5000);
          const alice = game.users.getName("Alice");
          const bob = game.users.getName("Bob");
          out.note = note ? {
            text: note.content.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim(), speaker: note.speaker?.alias ?? null,
            gm: note.whisper.includes(game.user.id), alice: note.whisper.includes(alice.id), bob: note.whisper.includes(bob.id),
          } : null;
          const cart = game.actors.get(ids.cart);
          await cart?.sheet.render({ force: true });
          const btn = await until(() => cart?.sheet.element?.querySelector('[data-action="letGo"]'), 5000);
          btn?.click();
          const dlg = await until(() => document.querySelector(".application.knavery-let-go"), 5000);
          out.cartAsked = dlg?.querySelector(".window-content")?.textContent.replace(/\s+/g, " ").trim() ?? null;
          dlg?.querySelector('button[data-action="yes"]')?.click();
          out.cartGone = !!(await until(() => !game.actors.get(ids.cart), 8000));
          out.crateGone = !fromUuidSync(ids.crateUuid, { strict: false });
          return out;
        }, [r.ids, TIME_SCALE], { label: "the GM lets the loaded cart go" });
      }
    } finally {
      restored = await writeInPage(gm, async ([sys, scale]) => {
        const ns = "base-knavery";
        const keep = globalThis.knProbeLetGo;
        if (!keep) return false;
        const R = await import(`${sys}/rules.js`);
        for (const [k, v] of Object.entries(keep.rules)) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        for (const id of keep.actors) {
          const a = game.actors.get(id);
          await a?.sheet?.close();
          await a?.delete();
        }
        for (const id of keep.scenes) await game.scenes.get(id)?.delete();
        for (let i = 0; i < 2; i++) {
          const fresh = game.messages.filter((m) => !keep.messages.includes(m.id)).map((m) => m.id);
          if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
          await new Promise((res) => setTimeout(res, 500 * scale));
        }
        delete globalThis.knProbeLetGo;
        return R.RULE_KEYS.every((k) => game.settings.get(ns, k) === keep.rules[k]) && keep.actors.every((id) => !game.actors.has(id))
          && keep.scenes.every((id) => !game.scenes.has(id)) && game.messages.every((m) => keep.messages.includes(m.id));
      }, [SYS, TIME_SCALE], { label: "the let-go part's clean-up" }).catch(() => false);
    }
    const s = r ?? {};
    ok(s.made && s.token, "the part's knave, its mule carrying a sack and its cart carrying a crate are made, the mule with a token on a scene", JSON.stringify({ made: s.made, token: s.token }));
    const x = a1 ?? {};
    ok(x.seen && x.button && x.warned?.includes("KNAVERY.Transport.LetGoLoaded") && !x.asked && x.stays,
      "Alice's mule sheet has Let it go; pressed while the mule carries a sack, she is warned to unload it, nothing is asked, and it stays",
      JSON.stringify(x));
    const b = b1 ?? {};
    ok(b.seen && !b.button && b.stays,
      "Bob, who only observes the mule, has no Let it go, and a let-go request he forges changes nothing",
      JSON.stringify(b));
    const y = a2 ?? {};
    ok(y.button && y.asked?.includes(s.ask) && y.gone && y.told && !y.withYou?.mule && y.withYou?.cart,
      "emptied, Alice's Let it go asks first (naming her knave); yes, and the mule is gone, she is told so, and her knave's \"With you\" line drops it but keeps the cart",
      JSON.stringify({ ...y, want: s.ask }));
    const z = g ?? {};
    ok(z.actorGone && z.tokenLeft === false, "the mule's token left its scene with it", JSON.stringify({ actorGone: z.actorGone, tokenLeft: z.tokenLeft }));
    ok(z.note?.text === s.note && z.note.speaker === "Probe LetGo Knave" && z.note.gm && z.note.alice && !z.note.bob,
      "a line \"Alice let Probe LetGo Mule go.\" is whispered to the GM and Alice (not Bob), spoken by the knave",
      JSON.stringify({ ...z.note, want: s.note }));
    ok(z.cartAsked?.includes(s.load) && z.cartGone && z.crateGone,
      "the GM's Let it go on the loaded cart says its crate goes with it; yes, and both are gone",
      JSON.stringify({ asked: z.cartAsked, want: s.load, cartGone: z.cartGone, crateGone: z.crateGone }));
    ok(restored, "the rules are put back; every actor, scene and chat card the part made is deleted", JSON.stringify({ restored }));
  });

  /* ------------------------------------------------------------------ */
  await section("41h. Thumb rail side (user, 2026-12-13): each user's own setting, left by default; Alice's sheet and the GM's dashboard hang their rails on the left; Alice's choice of the right moves her open sheet's rail at once; at the screen's left edge a left rail moves over to the right.", async () => {
    let made = null;
    let a = null;
    let dash = null;
    let gmSideAfter = null;
    let restored = false;
    try {
      made = await writeInPage(gm, async () => {
        const { OBSERVER, OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
        const alice = game.users.getName("Alice");
        const knave = await Actor.create({ name: "Probe Rail Knave", type: "character", ownership: { default: OBSERVER, [alice.id]: OWNER } });
        globalThis.knProbeRail = { actors: [knave.id] };
        return { id: knave.id, gmSide: game.settings.get("base-knavery", "rail-side") };
      }, null, { label: "the rail part's knave made" });
      a = await writeInPage(alice, async ([id, scale]) => {
        const ns = "base-knavery";
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const until = async (fn, ms) => { const end = Date.now() + ms * scale; let v = fn(); while (!v && Date.now() < end) { await wait(100); v = fn(); } return v; };
        const before = game.settings.get(ns, "rail-side");
        globalThis.knProbeRailSide = before;
        const actor = await until(() => game.actors.get(id), 5000);
        if (!actor) return { seen: false };
        if (before !== "left") await game.settings.set(ns, "rail-side", "left");
        const left = Math.round(window.innerWidth / 2 - 220);
        await actor.sheet.render({ force: true, position: { left, top: 80 } });
        const frame = await until(() => actor.sheet.element?.querySelector("nav.knavery-tab-rail") && actor.sheet.element, 5000);
        await wait(600 * scale);
        const read = () => {
          const el = actor.sheet.element;
          const nav = el?.querySelector("nav.knavery-tab-rail");
          const fb = el?.getBoundingClientRect(); const nb = nav?.getBoundingClientRect();
          return { leftClass: !!el?.classList.contains("knavery-rail-left"), leftOfFrame: !!(fb && nb && nb.right <= fb.left + 1), rightOfFrame: !!(fb && nb && nb.left >= fb.right - 1) };
        };
        const mid = read();
        await game.settings.set(ns, "rail-side", "right");
        await wait(600 * scale);
        const right = read();
        await game.settings.set(ns, "rail-side", "left");
        actor.sheet.setPosition({ left: 0 });
        await wait(600 * scale);
        const edge = read();
        // Configure General (user, 2026-12-13): the side is no longer loose in Configure Settings; players open General
        // too, and Alice's lists only her thumb rail side; choosing Right there and saving moves her open sheet's rail.
        actor.sheet.setPosition({ left });
        await wait(600 * scale);
        const general = { loose: !!game.settings.settings.get(`${ns}.rail-side`)?.config, restricted: game.settings.menus.get(`${ns}.general`)?.restricted ?? null };
        const cfg = new foundry.applications.settings.SettingsConfig();
        await cfg.render({ force: true });
        await wait(800 * scale);
        general.button = [...(cfg.element?.querySelectorAll("button") ?? [])].some((b) => b.textContent.trim() === "Configure General");
        await cfg.close();
        const Menu = game.settings.menus.get(`${ns}.general`)?.type;
        if (Menu) {
          const win = new Menu();
          await win.render({ force: true });
          await wait(500 * scale);
          const rows = [...(win.element?.querySelectorAll(".knavery-settings-rows .form-group") ?? [])];
          general.rows = rows.map((g) => g.querySelector("label")?.textContent.trim());
          general.hint = win.element?.querySelector(".knavery-settings-player-hint")?.textContent.trim() ?? null;
          const select = win.element?.querySelector(`select[name="${ns}.rail-side"]`);
          if (select) select.value = "right";
          win.element?.querySelector('button[type="submit"]')?.click();
          await until(() => game.settings.get(ns, "rail-side") === "right", 4000);
          await wait(600 * scale);
          general.saved = game.settings.get(ns, "rail-side");
          general.moved = read();
          if (win.rendered) await win.close();
        }
        return { seen: true, frame: !!frame, before, mid, right, edge, general, sheetId: actor.sheet.id };
      }, [made.id, TIME_SCALE], { label: "Alice's rail side choices" });
      // The GM's dashboard, opened from the big button, centred by core: its rail on the left too.
      await gm.locator("#knavery-dashboard-hud").click();
      await gm.waitForSelector("#knavery-gm-dashboard nav.knavery-tab-rail button", { timeout: T(10000) });
      await gm.waitForTimeout(T(600));
      dash = await gm.evaluate(() => {
        const app = document.getElementById("knavery-gm-dashboard");
        const nav = app?.querySelector("nav.knavery-tab-rail");
        const fb = app?.getBoundingClientRect(); const nb = nav?.getBoundingClientRect();
        return { leftClass: !!app?.classList.contains("knavery-rail-left"), leftOfFrame: !!(fb && nb && nb.right <= fb.left + 1), roomLeft: !!(fb && nb && fb.left >= nb.width) };
      });
      await writeInPage(gm, () => foundry.applications.instances.get("knavery-gm-dashboard")?.close(), null, { label: "the GM's dashboard closed" });
      gmSideAfter = await gm.evaluate(() => game.settings.get("base-knavery", "rail-side"));
    } finally {
      await writeInPage(alice, async (scale) => {
        const before = globalThis.knProbeRailSide;
        if (before && game.settings.get("base-knavery", "rail-side") !== before) await game.settings.set("base-knavery", "rail-side", before);
        delete globalThis.knProbeRailSide;
        for (const app of [...foundry.applications.instances.values()]) if (app.document?.name === "Probe Rail Knave") await app.close();
        await new Promise((res) => setTimeout(res, 300 * scale));
      }, TIME_SCALE, { label: "Alice's rail side put back" }).catch(() => {});
      restored = await writeInPage(gm, async () => {
        const keep = globalThis.knProbeRail ?? { actors: [] };
        for (const id of keep.actors) await game.actors.get(id)?.delete();
        delete globalThis.knProbeRail;
        return keep.actors.every((id) => !game.actors.has(id));
      }, null, { label: "the rail part's knave deleted" }).catch(() => false);
    }
    const x = a ?? {};
    ok(x.seen && x.frame && x.mid?.leftClass && x.mid?.leftOfFrame,
      "Alice's sheet, opened mid-screen with the default side, hangs its thumb rail on the window's left", JSON.stringify({ gmSide: made?.gmSide, ...x }));
    ok(x.right && !x.right.leftClass && x.right.rightOfFrame,
      "Alice picks the right in her own setting and her open sheet's rail moves to the right at once, without a reopen", JSON.stringify(x.right ?? null));
    ok(x.edge && !x.edge.leftClass && x.edge.rightOfFrame,
      "with the left picked, a sheet moved to the screen's left edge hangs its rail on the right, where it stays in view", JSON.stringify(x.edge ?? null));
    const gen = x.general ?? {};
    ok(gen.loose === false && gen.restricted === false && gen.button,
      "the thumb rail side is no longer loose in Configure Settings; Alice sees a Configure General button there", JSON.stringify({ loose: gen.loose, restricted: gen.restricted, button: gen.button }));
    ok(gen.rows?.join() === "Thumb rail side" && gen.hint === "Your own choices: they change only what you see.",
      "Alice's Configure General lists only Thumb rail side, under a line saying these are her own choices", JSON.stringify({ rows: gen.rows, hint: gen.hint }));
    ok(gen.saved === "right" && gen.moved && !gen.moved.leftClass && gen.moved.rightOfFrame && gmSideAfter === made?.gmSide,
      "choosing Right there and saving sets her side and moves her open sheet's rail; the GM's own side is unchanged", JSON.stringify({ saved: gen.saved, moved: gen.moved, gm: [made?.gmSide, gmSideAfter] }));
    ok(dash?.roomLeft && dash.leftClass && dash.leftOfFrame,
      "the GM's dashboard, centred, hangs its rail on the left as well", JSON.stringify(dash));
    ok(restored, "Alice's side is put back and the part's knave deleted", JSON.stringify({ restored }));
  });

  /* ------------------------------------------------------------------ */
  await section("41i. AC for now (user, 2026-12-13, after Air Bladder and Pumpkin Coach): − and + under the shield on character and NPC sheets; two quick clicks both count; a step back onto the armor's AC goes back to automatic; never below 0; an observer gets no steps; on an NPC the box keeps its own AC and the AC for now shows under it with the arrow back.", async () => {
    let made = null;
    let a = null;
    let b = null;
    let g = null;
    let restored = false;
    try {
      made = await writeInPage(gm, async () => {
        const { OBSERVER, OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
        const alice = game.users.getName("Alice");
        const knave = await Actor.create({ name: "Probe AC Knave", type: "character", ownership: { default: OBSERVER, [alice.id]: OWNER } });
        const foe = await Actor.create({ name: "Probe AC Foe", type: "npc", system: { role: "monster", armorClass: 12 } });
        globalThis.knProbeAc = { actors: [knave.id, foe.id] };
        return { knave: knave.id, foe: foe.id, ac: knave.system.ac };
      }, null, { label: "the AC part's knave and foe made" });
      a = await writeInPage(alice, async ([id, scale]) => {
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const until = async (fn, ms) => { const end = Date.now() + ms * scale; let v = fn(); while (!v && Date.now() < end) { await wait(100); v = fn(); } return v; };
        const actor = await until(() => game.actors.get(id), 5000);
        if (!actor) return { seen: false };
        await actor.sheet.render({ force: true, position: { left: Math.round(window.innerWidth / 2 - 220), top: 60 } });
        const up = () => actor.sheet.element?.querySelector('.ac-steps [data-action="acUp"]');
        const down = () => actor.sheet.element?.querySelector('.ac-steps [data-action="acDown"]');
        await until(up, 5000);
        const start = actor.system.ac;
        // Two clicks in a row, before the first write lands: both count.
        up()?.click(); up()?.click();
        await until(() => actor.system.ac === start + 2, 4000);
        await wait(400 * scale);
        const raised = { ac: actor.system.ac, override: actor.system.acOverride, amber: !!actor.sheet.element?.querySelector(".ac-counter.armor-overridden"),
          shown: actor.sheet.element?.querySelector(".ac-input")?.value };
        const box = actor.sheet.element?.getBoundingClientRect();
        const shot = box ? { x: Math.max(0, box.left - 60), y: Math.max(0, box.top), width: Math.round(box.width + 60), height: Math.round(Math.min(box.height, 700)) } : null;
        return { seen: true, start, raised, shot };
      }, [made.knave, TIME_SCALE], { label: "Alice's two clicks on +" });
      // A picture for the maintainer: the sheet with its rail on the left and the AC raised for now.
      if (a?.shot) await alice.screenshot({ path: `${SHOTS}/ac-steps.png`, clip: a.shot }).catch(() => {});
      a = { ...a, ...(await writeInPage(alice, async ([id, scale]) => {
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const until = async (fn, ms) => { const end = Date.now() + ms * scale; let v = fn(); while (!v && Date.now() < end) { await wait(100); v = fn(); } return v; };
        const actor = game.actors.get(id);
        const down = () => actor.sheet.element?.querySelector('.ac-steps [data-action="acDown"]');
        down()?.click(); down()?.click();
        await until(() => actor.system.acOverride === null, 4000);
        await wait(400 * scale);
        const back = { ac: actor.system.ac, override: actor.system.acOverride, amber: !!actor.sheet.element?.querySelector(".ac-counter.armor-overridden") };
        await actor.update({ "system.acOverride": 0 });
        await wait(500 * scale);
        const disabled = !!down()?.disabled;
        down()?.click();
        await wait(600 * scale);
        const floor = { ac: actor.system.ac, override: actor.system.acOverride, disabled };
        await actor.update({ "system.acOverride": null });
        await actor.sheet.close();
        return { back, floor };
      }, [made.knave, TIME_SCALE], { label: "Alice's steps down and the floor" })) };
      // Bob only observes Alice's knave: no steps.
      b = await writeInPage(bob, async ([id, scale]) => {
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const actor = game.actors.get(id);
        if (!actor) return { seen: false };
        await actor.sheet.render({ force: true });
        await wait(1000 * scale);
        const steps = actor.sheet.element?.querySelectorAll(".ac-steps button").length ?? null;
        await actor.sheet.close();
        return { seen: true, steps };
      }, [made.knave, TIME_SCALE], { label: "Bob's look at the AC steps" });
      // The GM on the NPC: + makes 13 for now, the box keeps 12, the line under it shows 13 with the arrow; the arrow
      // brings back 12.
      g = await writeInPage(gm, async ([id, scale]) => {
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const until = async (fn, ms) => { const end = Date.now() + ms * scale; let v = fn(); while (!v && Date.now() < end) { await wait(100); v = fn(); } return v; };
        const foe = game.actors.get(id);
        await foe.sheet.render({ force: true });
        const up = await until(() => foe.sheet.element?.querySelector('.ac-steps [data-action="acUp"]'), 5000);
        up?.click();
        await until(() => foe.system.ac === 13, 4000);
        await wait(500 * scale);
        const el = foe.sheet.element;
        const now = el?.querySelector(".ac-now");
        const raised = { ac: foe.system.ac, own: foe.system.armorClass, override: foe.system.acOverride, box: el?.querySelector("input.ac-input")?.value,
          line: now?.textContent.trim() ?? null, arrow: !!now?.querySelector('[data-action="acReset"]'), sheetId: foe.sheet.id };
        return { raised, want: game.i18n.format("KNAVERY.ACValue", { ac: 13 }) };
      }, [made.foe, TIME_SCALE], { label: "the GM's + on the monster" });
      // A picture for the maintainer: the monster's sheet with its AC for now.
      if (g?.raised?.sheetId) await gm.locator(`[id="${g.raised.sheetId}"]`).screenshot({ path: `${SHOTS}/npc-ac-now.png` }).catch(() => {});
      g = { ...g, back: await gm.evaluate(async ([id, scale]) => {
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const until = async (fn, ms) => { const end = Date.now() + ms * scale; let v = fn(); while (!v && Date.now() < end) { await wait(100); v = fn(); } return v; };
        const foe = game.actors.get(id);
        foe.sheet.element?.querySelector('.ac-now [data-action="acReset"]')?.click();
        await until(() => foe.system.acOverride === null, 4000);
        await wait(500 * scale);
        return { ac: foe.system.ac, override: foe.system.acOverride, line: !!foe.sheet.element?.querySelector(".ac-now") };
      }, [made.foe, TIME_SCALE]) };
    } finally {
      restored = await writeInPage(gm, async () => {
        const keep = globalThis.knProbeAc ?? { actors: [] };
        for (const id of keep.actors) { const x = game.actors.get(id); await x?.sheet?.close(); await x?.delete(); }
        delete globalThis.knProbeAc;
        return keep.actors.every((id) => !game.actors.has(id));
      }, null, { label: "the AC part's actors deleted" }).catch(() => false);
    }
    const x = a ?? {};
    ok(made?.ac === 11 && x.seen && x.raised?.ac === 13 && x.raised.override === 13 && x.raised.amber && x.raised.shown === "13",
      "Alice's knave at AC 11 with no armor: two quick clicks on + give AC 13 for now, amber in the shield", JSON.stringify({ made, raised: x.raised }));
    ok(x.back?.ac === 11 && x.back.override === null && !x.back.amber,
      "two clicks on − step back onto the armor's 11, which goes back to automatic (no override, no amber)", JSON.stringify(x.back ?? null));
    ok(x.floor?.disabled && x.floor.ac === 0 && x.floor.override === 0,
      "at AC 0 the − is disabled and the AC stays 0", JSON.stringify(x.floor ?? null));
    ok(b?.seen && b.steps === 0, "Bob, who only observes Alice's knave, gets no − or +", JSON.stringify(b));
    const y = g ?? {};
    ok(y.raised?.ac === 13 && y.raised.own === 12 && y.raised.override === 13 && y.raised.box === "12" && y.raised.line?.startsWith(y.want) && y.raised.arrow,
      "the GM's + on a monster at AC 12 makes AC 13 for now: the box keeps 12, and the line under it reads \"AC 13\" with the arrow", JSON.stringify(y));
    ok(y.back?.ac === 12 && y.back.override === null && !y.back.line, "its arrow brings back its own AC 12", JSON.stringify(y.back ?? null));
    ok(restored, "the part's knave and monster are deleted", JSON.stringify({ restored }));
  });

  /* ------------------------------------------------------------------ */
  await section("41j. Rules as Written and Homebrew Rules (user, 2026-12-13): the Rules window is renamed; a Homebrew Rules window holds three rules off by default and the two house rules moved from Rules; the two DEX rules exclude each other; DEX adds to AC with no armor at all, up to 18; DEX for ranged attacks moves the attack and the taglines; weapons' To hit and Damage boxes are the GM's, added to the attack and the damage (never below 0) and shown in the tags; off, nothing.", async () => {
    let r = null;
    let a = null;
    let shotId = null;
    let restored = false;
    try {
      r = await writeInPage(gm, async ([sys, scale]) => {
        const ns = "base-knavery";
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const until = async (fn, ms) => { const end = Date.now() + ms * scale; let v = fn(); while (!v && Date.now() < end) { await wait(100); v = fn(); } return v; };
        const Rolls = await import(`${sys}/rolls.js`);
        const Rules = await import(`${sys}/rules.js`);
        const keys = ["dex-ac", "dex-ranged", "weapon-mods", "hard-mode-wounds", "ranged-ammo"];
        const keep = globalThis.knProbeHomebrew = {
          settings: Object.fromEntries(keys.map((k) => [k, game.settings.get(ns, k)])), actors: [], messages: game.messages.map((m) => m.id),
        };
        const out = {};
        // The windows: names, and what each lists.
        const menus = game.settings.menus;
        out.names = { rules: game.i18n.localize(menus.get(`${ns}.hacks`)?.label ?? ""), homebrew: game.i18n.localize(menus.get(`${ns}.homebrew`)?.label ?? "") };
        const open = async (id) => { const app = new (menus.get(`${ns}.${id}`).type)(); await app.render({ force: true }); await until(() => app.element?.querySelector("input, select"), 5000); return app; };
        const rules = await open("hacks");
        out.rulesHasHouse = keys.slice(3).some((k) => rules.element.querySelector(`[name="${ns}.${k}"]`));
        await rules.close();
        const hb = await open("homebrew");
        const box = (k) => hb.element.querySelector(`input[type="checkbox"][name="${ns}.${k}"]`);
        out.boxes = Object.fromEntries(keys.map((k) => [k, box(k) ? box(k).checked : null]));
        out.stored = Object.fromEntries(keys.map((k) => [k, game.settings.get(ns, k)]));
        // Ticking DEX for ranged attacks while DEX adds to AC is ticked unticks the AC one.
        box("dex-ac").checked = true; box("dex-ac").dispatchEvent(new Event("change", { bubbles: true }));
        box("dex-ranged").checked = true; box("dex-ranged").dispatchEvent(new Event("change", { bubbles: true }));
        out.untick = { ac: box("dex-ac").checked, ranged: box("dex-ranged").checked };
        // A forged form with both ticked: saved, it keeps DEX adds to AC and warns.
        box("dex-ac").checked = true;
        const warned = [];
        const orig = ui.notifications.warn.bind(ui.notifications);
        ui.notifications.warn = (msg, o) => { warned.push(msg); return orig(msg, o); };
        try {
          hb.element.querySelector('button[type="submit"]')?.click();
          await until(() => game.settings.get(ns, "dex-ac") === true, 4000);
          await wait(500 * scale);
        } finally { ui.notifications.warn = orig; }
        out.forged = { ac: game.settings.get(ns, "dex-ac"), ranged: game.settings.get(ns, "dex-ranged"), warned };
        await hb.close();

        // Rule 1: DEX 3, no armor: AC 14; a shield: 12; DEX 9: 18.
        const { OBSERVER, OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
        const alice = game.users.getName("Alice");
        const knave = await Actor.create({ name: "Probe HB Knave", type: "character", ownership: { default: OBSERVER, [alice.id]: OWNER },
          system: { abilities: { DEX: { value: 3 }, STR: { value: 0 } } } });
        keep.actors.push(knave.id);
        await game.settings.set(ns, "dex-ac", true);
        await wait(300 * scale);
        out.dex = { ac: knave.system.ac, dexAp: knave.system.dexAp };
        await knave.sheet.render({ force: true });
        await until(() => knave.sheet.element?.querySelector(".knavery-shield"), 5000);
        out.dex.line = knave.sheet.element?.querySelector(".dex-ap")?.textContent.trim() ?? null;
        out.dex.want = game.i18n.format("KNAVERY.NDexAc", { n: 3 });
        await knave.sheet.close();
        const [shield] = await knave.createEmbeddedDocuments("Item", [{ name: "Probe HB Shield", type: "armor", system: { armorType: "shield", points: 1, equipped: true } }], { knNoLog: true });
        out.dex.shield = knave.system.ac;
        await shield.delete({ knNoLog: true });
        await knave.update({ "system.abilities.DEX.value": 9 }, { knNoLog: true, knCreation: true });
        out.dex.capped = knave.system.ac;
        await knave.update({ "system.abilities.DEX.value": 3 }, { knNoLog: true, knCreation: true });

        // Rule 2: DEX for ranged attacks.
        await game.settings.set(ns, "dex-ac", false);
        await game.settings.set(ns, "dex-ranged", true);
        await wait(300 * scale);
        const madeBow = await knave.createEmbeddedDocuments("Item", [
          { name: "Probe HB Bow", type: "weapon", system: { damage: "d6", attackType: "ranged", hands: 2, slots: 2, equipped: true } },
          { name: "Probe HB Sword", type: "weapon", system: { damage: "d6", attackType: "melee", hands: 1, equipped: true } },
        ], { knNoLog: true });
        // By name, not position: the documents can come back in another order.
        const bow = madeBow.find((i) => i.name === "Probe HB Bow");
        const sword = madeBow.find((i) => i.name === "Probe HB Sword");
        out.ranged = {
          ability: Rolls.attackRow(knave, bow).ability, want: game.i18n.localize("KNAVERY.AbilityShort.DEX"),
          wis: Rules.abilityHint("WIS"), dex: Rules.abilityHint("DEX"), dexAcOff: knave.system.ac,
        };
        await bow.sheet.render({ force: true });
        await until(() => bow.sheet.element?.querySelector('option[value="ranged"]'), 5000);
        out.ranged.option = bow.sheet.element?.querySelector('option[value="ranged"]')?.textContent.trim() ?? null;
        await bow.sheet.close();
        await game.settings.set(ns, "dex-ranged", false);

        // Rule 3: weapon modifiers, the GM's.
        await game.settings.set(ns, "weapon-mods", true);
        await sword.update({ "system.hitMod": 2, "system.damageMod": 1 });
        await sword.sheet.render({ force: true });
        await until(() => sword.sheet.element?.querySelector(".kn-weapon-mods"), 5000);
        const inputs = [...(sword.sheet.element?.querySelectorAll(".kn-weapon-mods input") ?? [])];
        out.mods = { gmBoxes: inputs.map((i) => ({ value: i.value, disabled: i.disabled })), sheetId: sword.sheet.id };
        out.mods.bonus = Rolls.attackRow(knave, sword).bonus;
        out.mods.damage = Rolls.attackRow(knave, sword).damage;
        out.mods.tags = Rolls.itemTags(sword);
        out.mods.hitTag = game.i18n.format("KNAVERY.WeaponMod.HitTag", { n: "+2" });
        const [dagger] = await knave.createEmbeddedDocuments("Item", [{ name: "Probe HB Dagger", type: "weapon", system: { damage: "d4", attackType: "melee", hands: 1, damageMod: -5 } }], { knNoLog: true });
        const rolls = [];
        for (let i = 0; i < 3; i++) rolls.push((await Rolls.rollDamage(knave, { formula: dagger.system.damage, label: "probe", damageMod: -5 }))?.total ?? null);
        out.mods.floor = rolls;
        const plus = await Rolls.rollDamage(knave, { formula: "d4", label: "probe", damageMod: 1 });
        out.mods.plus = { formula: plus?.formula ?? null, total: plus?.total ?? null };
        return { ...out, ids: { knave: knave.id, sword: sword.id } };
      }, [SYS, TIME_SCALE], { label: "the Homebrew windows and rules" });
      shotId = r?.mods?.sheetId ?? null;
      if (shotId) await gm.locator(`[id="${shotId}"]`).screenshot({ path: `${SHOTS}/weapon-mods.png` }).catch(() => {});
      // Alice, the knave's owner: the boxes show disabled, and a write to them is dropped with a warning.
      a = await writeInPage(alice, async ([ids, scale]) => {
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const until = async (fn, ms) => { const end = Date.now() + ms * scale; let v = fn(); while (!v && Date.now() < end) { await wait(100); v = fn(); } return v; };
        const sword = await until(() => game.actors.get(ids.knave)?.items.get(ids.sword), 5000);
        if (!sword) return { seen: false };
        await sword.sheet.render({ force: true });
        await until(() => sword.sheet.element?.querySelector(".kn-weapon-mods"), 5000);
        const disabled = [...(sword.sheet.element?.querySelectorAll(".kn-weapon-mods input") ?? [])].map((i) => i.disabled);
        await sword.sheet.close();
        const warned = [];
        const orig = ui.notifications.warn.bind(ui.notifications);
        ui.notifications.warn = (msg, o) => { warned.push(msg); return orig(msg, o); };
        try { await sword.update({ "system.hitMod": 9 }); await wait(500 * scale); } finally { ui.notifications.warn = orig; }
        return { seen: true, disabled, hit: sword.system.hitMod, warned };
      }, [r?.ids ?? {}, TIME_SCALE], { label: "Alice's sword sheet and write" });
      // The rule off: the boxes hide, nothing is added, the numbers are kept.
      r.off = await writeInPage(gm, async ([sys, ids, scale]) => {
        const ns = "base-knavery";
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const until = async (fn, ms) => { const end = Date.now() + ms * scale; let v = fn(); while (!v && Date.now() < end) { await wait(100); v = fn(); } return v; };
        const Rolls = await import(`${sys}/rolls.js`);
        await game.settings.set(ns, "weapon-mods", false);
        await wait(300 * scale);
        const knave = game.actors.get(ids.knave);
        const sword = knave.items.get(ids.sword);
        await sword.sheet.render({ force: true });
        await until(() => sword.sheet.element?.querySelector(".item-stats"), 5000);
        const out = { boxes: !!sword.sheet.element?.querySelector(".kn-weapon-mods"), bonus: Rolls.attackRow(knave, sword).bonus, tags: Rolls.itemTags(sword), kept: [sword.system.hitMod, sword.system.damageMod] };
        await sword.sheet.close();
        return out;
      }, [SYS, r?.ids ?? {}, TIME_SCALE], { label: "the weapon modifiers off" }).catch(() => null);
    } finally {
      restored = await writeInPage(gm, async () => {
        const ns = "base-knavery";
        const keep = globalThis.knProbeHomebrew;
        if (!keep) return false;
        for (const [k, v] of Object.entries(keep.settings)) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        for (const id of keep.actors) await game.actors.get(id)?.delete();
        const fresh = game.messages.filter((m) => !keep.messages.includes(m.id)).map((m) => m.id);
        if (fresh.length) await ChatMessage.deleteDocuments(fresh);
        delete globalThis.knProbeHomebrew;
        return Object.entries(keep.settings).every(([k, v]) => game.settings.get(ns, k) === v) && keep.actors.every((id) => !game.actors.has(id));
      }, null, { label: "the Homebrew part's cleanup" }).catch(() => false);
    }
    const x = r ?? {};
    ok(x.names?.rules === "Configure Rules as Written" && x.names.homebrew === "Configure Homebrew Rules" && x.rulesHasHouse === false,
      "Configure Settings has Configure Rules as Written and Configure Homebrew Rules; the house rules left the Rules window", JSON.stringify({ names: x.names, rulesHasHouse: x.rulesHasHouse }));
    ok(x.boxes && x.boxes["dex-ac"] === false && x.boxes["dex-ranged"] === false && x.boxes["weapon-mods"] === false
      && x.boxes["hard-mode-wounds"] === x.stored?.["hard-mode-wounds"] && x.boxes["ranged-ammo"] === x.stored?.["ranged-ammo"],
      "Homebrew Rules lists five boxes: the three new rules off, and the two house rules as the world has them", JSON.stringify({ boxes: x.boxes, stored: x.stored }));
    ok(x.untick?.ac === false && x.untick.ranged === true, "ticking DEX for ranged attacks unticks DEX adds to AC", JSON.stringify(x.untick ?? null));
    ok(x.forged?.ac === true && x.forged.ranged === false && x.forged.warned?.includes("KNAVERY.Settings.ExclusiveKept"),
      "a form saved with both ticked keeps DEX adds to AC only, and says so", JSON.stringify(x.forged ?? null));
    ok(x.dex?.ac === 14 && x.dex.dexAp === 3 && x.dex.line === x.dex.want && x.dex.shield === 12 && x.dex.capped === 18,
      "DEX adds to AC: DEX 3 with no armor is AC 14 (the sheet reads \"+3 DEX\"); a shield equipped, 12; DEX 9, capped at 18", JSON.stringify(x.dex ?? null));
    ok(x.ranged?.ability === x.ranged?.want && !/ranged/i.test(x.ranged.wis) && /^ranged/i.test(x.ranged.dex) && x.ranged.option?.includes(`(${x.ranged.want})`) && x.ranged.dexAcOff === 11,
      "DEX for ranged attacks: a bow's attack rolls DEX, WIS's line drops ranged attacks and DEX's begins with them, the item sheet reads \"Ranged (DEX)\"", JSON.stringify(x.ranged ?? null));
    const m = x.mods ?? {};
    ok(m.gmBoxes?.length === 2 && m.gmBoxes[0].value === "2" && m.gmBoxes[1].value === "1" && m.gmBoxes.every((b) => !b.disabled),
      "weapon modifiers on: the GM's sword sheet shows To hit 2 and Damage 1, which the GM can change", JSON.stringify(m.gmBoxes ?? null));
    const y = a ?? {};
    ok(y.seen && y.disabled?.length === 2 && y.disabled.every(Boolean) && y.hit === 2 && y.warned?.includes("KNAVERY.Notify.GmOnlyField"),
      "Alice sees the boxes disabled, and her write to To hit is dropped with a warning", JSON.stringify(y));
    ok(m.bonus === "+2" && m.damage === "d6+1" && m.tags?.includes("d6+1") && m.tags.includes(m.hitTag),
      "the sword's attack row adds +2 and reads d6+1, and its tags read \"d6+1\" and \"+2 to hit\"", JSON.stringify({ bonus: m.bonus, damage: m.damage, tags: m.tags }));
    ok(m.floor?.length === 3 && m.floor.every((t) => t === 0) && /\+ 1$/.test(m.plus?.formula ?? "") && m.plus.total >= 2,
      "damage with the modifier: a d4 at −5 rolls 0, never below; a d4 at +1 rolls \"d4 + 1\"", JSON.stringify({ floor: m.floor, plus: m.plus }));
    const o = x.off ?? {};
    ok(o.boxes === false && o.bonus === "+0" && o.tags?.includes("d6") && !o.tags.includes("d6+1") && o.kept?.[0] === 2 && o.kept[1] === 1,
      "the rule off: the boxes hide, nothing is added, and the numbers are kept", JSON.stringify(o));
    ok(restored, "the five settings are put back; the part's knave and chat cards deleted", JSON.stringify({ restored }));
  });

  /* ------------------------------------------------------------------ */
  await section("41k. Shared slots (user, 2026-12-13, Knave 2e p6): a gear row's slot number puts it in the slot above, and again takes it out; the rows show one number with a bracket and count as one slot; weapons never share; a wounded shared slot makes all in it Unusable; an item arriving elsewhere takes its own slot; a non-first row dragged out leaves; a Knave 1e world offers no new shared slot, but an old one still counts and splits.", async () => {
    let r = null;
    let a = null;
    let g = null;
    let restored = false;
    try {
      r = await writeInPage(gm, async (sys) => {
        const ns = "base-knavery";
        const R = await import(`${sys}/rules.js`);
        const keep = globalThis.knProbeShare = { rules: Object.fromEntries(R.RULE_KEYS.map((k) => [k, game.settings.get(ns, k)])), actors: [] };
        await R.applyRules("2e");
        const { OBSERVER, OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
        const alice = game.users.getName("Alice");
        const knave = await Actor.create({ name: "Probe Share Knave", type: "character", ownership: { default: OBSERVER, [alice.id]: OWNER } });
        const other = await Actor.create({ name: "Probe Share Other", type: "character" });
        keep.actors.push(knave.id, other.id);
        const made = [];
        for (const data of [
          { name: "Probe Sword", type: "weapon", system: { damage: "d6", attackType: "melee", hands: 1, slots: 1 } },
          { name: "Probe Chalk", type: "item", system: { slots: 1, quantity: 10, bundle: 10 } },
          { name: "Probe Lockpicks", type: "item", system: { slots: 1 } },
          { name: "Probe Rope", type: "item", system: { slots: 1 } },
        ]) made.push((await knave.createEmbeddedDocuments("Item", [data], { knNoLog: true }))[0]);
        return { knave: knave.id, other: other.id, ids: Object.fromEntries(made.map((i) => [i.name.split(" ")[1].toLowerCase(), i.id])), used: knave.calcSlotsUsed() };
      }, SYS, { label: "the shared-slot knaves made" });
      a = await writeInPage(alice, async ([ctx, scale]) => {
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const until = async (fn, ms) => { const end = Date.now() + ms * scale; let v = fn(); while (!v && Date.now() < end) { await wait(100); v = fn(); } return v; };
        const actor = await until(() => game.actors.get(ctx.knave), 5000);
        if (!actor) return { seen: false };
        await actor.sheet.render({ force: true, position: { left: Math.round(window.innerWidth / 2 - 220), top: 40, height: 760 } });
        await until(() => actor.sheet.element?.querySelector("nav.knavery-tab-rail"), 5000);
        actor.sheet.element.querySelector('nav.knavery-tab-rail button[data-tab="inventory"]')?.click();
        await wait(400 * scale);
        const row = (k) => actor.sheet.element?.querySelector(`.knavery-items-list-row[data-item-id="${ctx.ids[k]}"]`);
        const link = (k) => row(k)?.querySelector("a.kn-slot-link");
        const label = (k) => row(k)?.querySelector(".knavery-slot-index")?.textContent.trim();
        const read = () => ({ labels: ["sword", "chalk", "lockpicks", "rope"].map(label), shared: ["sword", "chalk", "lockpicks", "rope"].map((k) => !!row(k)?.classList.contains("kn-shared")), used: actor.calcSlotsUsed() });
        const out = { seen: true, start: read(), swordLink: !!link("sword"), chalkLink: link("chalk")?.dataset.share ?? null, hint: !!actor.sheet.element.querySelector(".kn-share-hint") };
        link("lockpicks")?.click();
        await until(() => row("lockpicks")?.classList.contains("kn-shared"), 4000);
        await wait(300 * scale);
        out.joined = read();
        link("rope")?.click();
        await until(() => row("rope")?.classList.contains("kn-shared"), 4000);
        await wait(300 * scale);
        out.three = read();
        const box = actor.sheet.element.getBoundingClientRect();
        out.shot = { x: Math.max(0, box.left - 60), y: Math.max(0, box.top), width: Math.round(box.width + 60), height: Math.round(Math.min(box.height, 760)) };
        return out;
      }, [r, TIME_SCALE], { label: "Alice's shared slots joined" });
      if (a?.shot) await alice.screenshot({ path: `${SHOTS}/shared-slot.png`, clip: a.shot }).catch(() => {});
      a = { ...a, ...(await writeInPage(alice, async ([ctx, scale]) => {
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const until = async (fn, ms) => { const end = Date.now() + ms * scale; let v = fn(); while (!v && Date.now() < end) { await wait(100); v = fn(); } return v; };
        const actor = game.actors.get(ctx.knave);
        const row = (k) => actor.sheet.element?.querySelector(`.knavery-items-list-row[data-item-id="${ctx.ids[k]}"]`);
        row("lockpicks")?.querySelector("a.kn-slot-link")?.click();
        await until(() => !row("lockpicks")?.classList.contains("kn-shared"), 4000);
        await wait(300 * scale);
        const out = { left: { lockpicks: !!row("lockpicks")?.classList.contains("kn-shared"), chalk: !!row("chalk")?.classList.contains("kn-shared"), rope: !!row("rope")?.classList.contains("kn-shared"),
          lockLabel: row("lockpicks")?.querySelector(".knavery-slot-index")?.textContent.trim(), chalkLabel: row("chalk")?.querySelector(".knavery-slot-index")?.textContent.trim(), used: actor.calcSlotsUsed() } };
        await actor.sheet.close();
        return out;
      }, [r, TIME_SCALE], { label: "Alice's lockpicks taken out" })) };
      // The GM: wounds, an arrival elsewhere, Knave 1e, and a drag out.
      g = await writeInPage(gm, async ([sys, ctx, scale]) => {
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const until = async (fn, ms) => { const end = Date.now() + ms * scale; let v = fn(); while (!v && Date.now() < end) { await wait(100); v = fn(); } return v; };
        const R = await import(`${sys}/rules.js`);
        const knave = game.actors.get(ctx.knave);
        const other = game.actors.get(ctx.other);
        const item = (k) => knave.items.get(ctx.ids[k]);
        const out = {};
        // A copy of the rope (in the shared slot) arriving on another knave: a slot of its own.
        const [copy] = await other.createEmbeddedDocuments("Item", [item("rope").toObject()], { knNoLog: true });
        out.arrived = { from: item("rope").system.slotGroup, to: copy?.system.slotGroup ?? null };
        // Wounds up to the shared slot (slot 2): Chalk and Rope Unusable, the Sword (slot 1) not.
        await knave.update({ "system.wounds": knave.system.slotsMax - 1 }, { knNoLog: true });
        await knave.sheet.render({ force: true });
        const row = (k) => knave.sheet.element?.querySelector(`.knavery-items-list-row[data-item-id="${ctx.ids[k]}"]`);
        await until(() => row("chalk"), 5000);
        await wait(300 * scale);
        out.wounds = { chalk: !!row("chalk")?.classList.contains("wounded-row"), rope: !!row("rope")?.classList.contains("wounded-row"), sword: !!row("sword")?.classList.contains("wounded-row") };
        await knave.update({ "system.wounds": 0 }, { knNoLog: true });
        // Knave 1e: no join on an unshared row; the old shared slot still counts and its numbers still split.
        const usedBefore = knave.calcSlotsUsed();
        await R.applyRules("1e");
        await knave.sheet.render({ force: true });
        await wait(600 * scale);
        out.k1e = { lockLink: row("lockpicks")?.querySelector("a.kn-slot-link")?.dataset.share ?? null, chalkLink: row("chalk")?.querySelector("a.kn-slot-link")?.dataset.share ?? null,
          used: knave.calcSlotsUsed(), usedBefore, hint: !!knave.sheet.element?.querySelector(".kn-share-hint") };
        await R.applyRules("2e");
        // A drag: Rope, the slot's second row, dropped on the Sword's row leaves it, and Chalk with it (one left).
        await knave.sheet.render({ force: true });
        await until(() => row("sword"), 5000);
        await knave.sheet._onSortItem({ target: row("sword") }, item("rope"));
        await wait(600 * scale);
        out.drag = { rope: item("rope").system.slotGroup, chalk: item("chalk").system.slotGroup, used: knave.calcSlotsUsed() };
        await knave.sheet.close();
        return out;
      }, [SYS, r, TIME_SCALE], { label: "the GM's wounds, Knave 1e and drag" });
    } finally {
      restored = await writeInPage(gm, async (sys) => {
        const ns = "base-knavery";
        const keep = globalThis.knProbeShare;
        if (!keep) return false;
        const R = await import(`${sys}/rules.js`);
        for (const [k, v] of Object.entries(keep.rules)) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        for (const id of keep.actors) { const x = game.actors.get(id); await x?.sheet?.close(); await x?.delete(); }
        delete globalThis.knProbeShare;
        return R.RULE_KEYS.every((k) => game.settings.get(ns, k) === keep.rules[k]) && keep.actors.every((id) => !game.actors.has(id));
      }, SYS, { label: "the shared-slot part's cleanup" }).catch(() => false);
    }
    const x = a ?? {};
    ok(x.seen && x.start?.labels?.join() === "1,2,3,4" && !x.swordLink && x.chalkLink === null && x.hint,
      "Alice's knave lists Sword, Chalk, Lockpicks and Rope in slots 1 to 4; the Sword's number is no link, nor Chalk's (the row above is a weapon); the hint says how to share", JSON.stringify(x.start ? { start: x.start, swordLink: x.swordLink, chalkLink: x.chalkLink, hint: x.hint } : x));
    ok(x.joined?.labels?.[2] === x.joined?.labels?.[1] && x.joined.shared[1] && x.joined.shared[2] && x.joined.used === r?.used - 1,
      "clicking Lockpicks' number puts it in Chalk's slot: the same number, both bracketed, one slot fewer used", JSON.stringify({ joined: x.joined, before: r?.used }));
    ok(x.three?.labels?.[3] === x.three?.labels?.[1] && x.three.shared.slice(1).every(Boolean) && x.three.used === r?.used - 2,
      "clicking Rope's number joins the same slot: three items, one slot", JSON.stringify(x.three ?? null));
    ok(x.left && !x.left.lockpicks && x.left.chalk && x.left.rope && x.left.lockLabel !== x.left.chalkLabel && x.left.used === r?.used - 1,
      "clicking Lockpicks' number again takes it out to a slot of its own; Chalk and Rope still share theirs", JSON.stringify(x.left ?? null));
    const y = g ?? {};
    ok(y.arrived?.from && y.arrived.to === "", "a copy of the Rope arriving on another knave takes a slot of its own", JSON.stringify(y.arrived ?? null));
    ok(y.wounds?.chalk && y.wounds.rope && !y.wounds.sword, "wounds reaching the shared slot make both its items Unusable", JSON.stringify(y.wounds ?? null));
    ok(y.k1e && y.k1e.lockLink === null && y.k1e.chalkLink === "leave" && y.k1e.used === y.k1e.usedBefore && !y.k1e.hint,
      "a Knave 1e world offers no new shared slot and no hint; the shared slot still counts as one and can be split", JSON.stringify(y.k1e ?? null));
    ok(y.drag?.rope === "" && y.drag.chalk === "", "dragging Rope, the slot's second row, onto the Sword's row takes it out, and Chalk, left alone, too", JSON.stringify(y.drag ?? null));
    ok(restored, "the rules are put back and the part's knaves deleted", JSON.stringify({ restored }));
  });

  /* ------------------------------------------------------------------ */
  await section("41l. Melee or ranged weapons (user, 2026-12-13): a weapon's Attack may be both; the Attack window asks Melee or Ranged while it is chosen, each with its ability and bonus, starting on the way last used; Ranged hides Power attack, rolls WIS (DEX under the Homebrew rule) and spends no ammo; the weapon's own d20 asks too; the 1e Dagger and Spear ship as both.", async () => {
    let r = null;
    let a = null;
    let b = null;
    let restored = false;
    try {
      r = await writeInPage(gm, async (sys) => {
        const ns = "base-knavery";
        const R = await import(`${sys}/rules.js`);
        const keep = globalThis.knProbeBoth = {
          rules: Object.fromEntries(R.RULE_KEYS.map((k) => [k, game.settings.get(ns, k)])),
          home: Object.fromEntries(["dex-ac", "dex-ranged", "weapon-mods"].map((k) => [k, game.settings.get(ns, k)])), actors: [], messages: [],
        };
        await R.applyRules("2e");
        for (const k of Object.keys(keep.home)) if (game.settings.get(ns, k) !== false) await game.settings.set(ns, k, false);
        const { OBSERVER, OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
        const alice = game.users.getName("Alice");
        const knave = await Actor.create({ name: "Probe Both Knave", type: "character", ownership: { default: OBSERVER, [alice.id]: OWNER },
          system: { abilities: { STR: { value: 2 }, DEX: { value: 3 }, WIS: { value: 0 } } } });
        keep.actors.push(knave.id);
        const ids = {};
        for (const [key, data] of [
          ["sword", { name: "Probe Sword", type: "weapon", system: { damage: "d6", attackType: "melee", hands: 1, slots: 1, equipped: true } }],
          ["dagger", { name: "Probe Dagger", type: "weapon", system: { damage: "d4", attackType: "both", hands: 1, slots: 1, equipped: true } }],
          ["arrows", { name: "Arrows (20)", type: "item", system: { slots: 1, quantity: 20, bundle: 20 } }],
        ]) { const [made] = await knave.createEmbeddedDocuments("Item", [data], { knNoLog: true }); ids[key] = made?.id; }
        // The dagger's sheet: three Attack types, and no Ammo field.
        const dagger = knave.items.get(ids.dagger);
        await dagger.sheet.render({ force: true });
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        await wait(500);
        const sel = dagger.sheet.element?.querySelector('select[name="system.attackType"]');
        const sheet = { options: [...(sel?.options ?? [])].map((o) => o.value), chosen: sel?.value ?? null, label: sel?.selectedOptions[0]?.textContent.trim() ?? null,
          ammo: !!dagger.sheet.element?.querySelector(".kn-ammo-field") };
        await dagger.sheet.close();
        // The 1e shop's Dagger and Spear ship as both; its Sword stays melee.
        const pack = game.packs.get(`${ns}.gear-1e`);
        const idx = await pack.getIndex({ fields: ["system.attackType"] });
        const type = (n) => idx.find((e) => e.name === n)?.system?.attackType ?? null;
        return { knave: knave.id, ids, sheet, pack: { dagger: type("Dagger"), spear: type("Spear"), sword: type("Sword") } };
      }, SYS, { label: "the melee-or-ranged knave made" });
      // Alice: the Attack window, the dagger picked, Ranged chosen; a picture; then Straight.
      a = await writeInPage(alice, async ([sys, ctx, scale]) => {
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const until = async (fn, ms) => { const end = Date.now() + ms * scale; let v = fn(); while (!v && Date.now() < end) { await wait(100); v = fn(); } return v; };
        const knave = await until(() => game.actors.get(ctx.knave), 5000);
        if (!knave) return { seen: false };
        const { openAttack } = await import(`${sys}/rolls.js`);
        const prompts = () => [...foundry.applications.instances.values()]
          .filter((x) => x instanceof foundry.applications.api.DialogV2 && x.element?.classList.contains("knavery-roll-prompt"));
        const old = new Set(prompts());
        const pr = openAttack(knave);
        const app = await until(() => prompts().find((x) => !old.has(x) && x.rendered), 10000);
        await wait(300 * scale);
        const dlg = app?.element;
        if (!dlg) return { seen: true, dialog: false };
        const box = dlg.querySelector(".kn-attack-mode");
        const power = dlg.querySelector(".power-group");
        const pick = (n) => { const l = [...dlg.querySelectorAll(".kn-attack-weapon")].find((e) => e.textContent.includes(n)); const i = l?.querySelector("input"); if (i) { i.checked = true; i.dispatchEvent(new Event("change")); } };
        const read = () => ({ hidden: box?.hidden ?? null, melee: box?.querySelector(".kn-mode-melee")?.textContent.trim() ?? null, ranged: box?.querySelector(".kn-mode-ranged")?.textContent.trim() ?? null,
          way: box?.querySelector('input[name="attackMode"]:checked')?.value ?? null, power: power ? !power.hidden : null,
          // The grid reads only while the group shows ([hidden] computes as display none).
          powerGrid: power && !power.hidden ? getComputedStyle(power).display === "grid" : null,
          subs: [...dlg.querySelectorAll("footer button")].map((x) => x.querySelector(".kn-edge-sub")?.textContent.trim() ?? "") });
        pick("Probe Sword");
        const sword = read();
        pick("Probe Dagger");
        const dagger = read();
        const ranged = box?.querySelector('input[value="ranged"]');
        if (ranged) { ranged.checked = true; ranged.dispatchEvent(new Event("change")); }
        const asRanged = read();
        const mod = dlg.querySelector('input[name="modifier"]');
        if (mod) mod.value = "0";
        const target = dlg.querySelector('select[name="target"]');
        if (target) target.value = "";
        const dmg = dlg.querySelector('input[name="rollDamage"]');
        if (dmg) dmg.checked = false;
        const rect = dlg.getBoundingClientRect();
        // The three edge buttons (user, 2026-12-22): the same size, all wearing the d20, the words in
        // their own span, the roll in a pill. The d20 stands alone above the words, centred over them
        // with a gap, never squished onto them (user, 2026-12-23).
        const fb = [...dlg.querySelectorAll("footer button[data-action]")];
        const centre = (r) => (r.left + r.right) / 2;
        const buttons = {
          heights: fb.map((x) => x.offsetHeight),
          icons: fb.map((x) => x.querySelector("i")?.className ?? ""),
          pills: fb.map((x) => !!x.querySelector(".kn-edge-main") && !!x.querySelector(".kn-edge-label") && !!x.querySelector(".kn-edge-sub")),
          stacked: fb.map((x) => {
            const i = x.querySelector(".kn-edge-main > i")?.getBoundingClientRect();
            const l = x.querySelector(".kn-edge-label")?.getBoundingClientRect();
            return !!(i && l && i.bottom + 3 <= l.top && Math.abs(centre(i) - centre(l)) < 3);
          }),
          // Round 4: the hint sits straight under its own words (the grid, read at sword time, when
          // the group showed), and the Attack window's damage row wears the Defend window's callout.
          powerGrid: sword.powerGrid ?? dagger.powerGrid ?? null,
          damageCallout: !!dlg.querySelector(".kn-damage-callout input[name='rollDamage']"),
        };
        globalThis.knProbeBothRoll = { pr, app, seen: new Set(game.messages.map((m) => m.id)) };
        return { seen: true, dialog: true, tag: [...dlg.querySelectorAll(".kn-attack-weapon")].find((e) => e.textContent.includes("Probe Dagger"))?.querySelector(".knavery-item-tag")?.textContent.trim() ?? null,
          sword, dagger, asRanged, buttons, shot: { x: Math.max(0, rect.left), y: Math.max(0, rect.top), width: Math.round(rect.width), height: Math.round(rect.height) } };
      }, [SYS, r, TIME_SCALE], { label: "Alice's Attack window opened" });
      if (a?.shot) await alice.screenshot({ path: `${SHOTS}/attack-mode.png`, clip: a.shot }).catch(() => {});
      b = await writeInPage(alice, async ([sys, ctx, scale]) => {
        const ns = "base-knavery";
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const until = async (fn, ms) => { const end = Date.now() + ms * scale; let v = fn(); while (!v && Date.now() < end) { await wait(100); v = fn(); } return v; };
        const held = globalThis.knProbeBothRoll;
        delete globalThis.knProbeBothRoll;
        const knave = game.actors.get(ctx.knave);
        const out = {};
        if (held?.app?.element) {
          held.app.element.querySelector('footer button[data-action="normal"]')?.click();
          await Promise.race([held.pr.then(() => true, () => true), wait(15000 * scale)]);
          const msg = await until(() => game.messages.contents.findLast((m) => !held.seen.has(m.id) && m.speaker?.actor === knave.id && m.getFlag(ns, "attack")), 10000);
          const roll = msg?.rolls?.[0];
          out.card = msg ? { id: msg.id, mode: msg.getFlag(ns, "attack")?.mode ?? null, bonus: roll ? roll.total - roll.dice.reduce((n, d) => n + d.total, 0) : null,
            title: /Attack: Probe Dagger \(Ranged\)/.test(msg.content) } : null;
        }
        out.arrows = knave.items.get(ctx.ids.arrows)?.system.quantity ?? null;
        const { openAttack, rollAttack } = await import(`${sys}/rolls.js`);
        const prompts = () => [...foundry.applications.instances.values()]
          .filter((x) => x instanceof foundry.applications.api.DialogV2 && x.element?.classList.contains("knavery-roll-prompt"));
        const look = async (open) => {
          const old = new Set(prompts());
          const pr = open();
          const app = await until(() => prompts().find((x) => !old.has(x) && x.rendered), 10000);
          await wait(300 * scale);
          const dlg = app?.element;
          const box = dlg?.querySelector(".kn-attack-mode");
          const res = { open: !!dlg, hidden: box?.hidden ?? null, way: box?.querySelector('input[name="attackMode"]:checked')?.value ?? null,
            ranged: box?.querySelector(".kn-mode-ranged")?.textContent.trim() ?? null, chosen: dlg?.querySelector('input[name="weapon"]:checked')?.closest(".kn-attack-weapon")?.querySelector("strong")?.textContent.trim() ?? null };
          await app?.close();
          await Promise.race([pr.then(() => true, () => true), wait(5000 * scale)]);
          return res;
        };
        out.again = await look(() => openAttack(knave));
        out.ownD20 = await look(() => rollAttack(knave, knave.items.get(ctx.ids.dagger)));
        return out;
      }, [SYS, r, TIME_SCALE], { label: "Alice's ranged attack and reopened windows" });
      // DEX for ranged attacks on: the pair's Ranged reads DEX.
      b = b ?? {};
      await writeInPage(gm, async (id) => { const keep = globalThis.knProbeBoth; if (keep && id) keep.messages.push(id); await game.settings.set("base-knavery", "dex-ranged", true); }, b.card?.id ?? null, { label: "DEX for ranged attacks switched on" });
      b.dex = await writeInPage(alice, async ([sys, ctx, scale]) => {
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const until = async (fn, ms) => { const end = Date.now() + ms * scale; let v = fn(); while (!v && Date.now() < end) { await wait(100); v = fn(); } return v; };
        await until(() => game.settings.get("base-knavery", "dex-ranged") === true, 5000);
        const { rollAttack } = await import(`${sys}/rolls.js`);
        const knave = game.actors.get(ctx.knave);
        const prompts = () => [...foundry.applications.instances.values()]
          .filter((x) => x instanceof foundry.applications.api.DialogV2 && x.element?.classList.contains("knavery-roll-prompt"));
        const old = new Set(prompts());
        const pr = rollAttack(knave, knave.items.get(ctx.ids.dagger));
        const app = await until(() => prompts().find((x) => !old.has(x) && x.rendered), 10000);
        await wait(300 * scale);
        const ranged = app?.element?.querySelector(".kn-attack-mode .kn-mode-ranged")?.textContent.trim() ?? null;
        await app?.close();
        await Promise.race([pr.then(() => true, () => true), wait(5000 * scale)]);
        return ranged;
      }, [SYS, r, TIME_SCALE], { label: "Alice's Ranged line under DEX" });
    } finally {
      restored = await writeInPage(gm, async (sys) => {
        const ns = "base-knavery";
        const keep = globalThis.knProbeBoth;
        if (!keep) return false;
        const R = await import(`${sys}/rules.js`);
        for (const [k, v] of Object.entries({ ...keep.rules, ...keep.home })) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        for (const id of keep.messages) await game.messages.get(id)?.delete();
        for (const id of keep.actors) { const x = game.actors.get(id); await x?.sheet?.close(); await x?.delete(); }
        delete globalThis.knProbeBoth;
        return Object.entries({ ...keep.rules, ...keep.home }).every(([k, v]) => game.settings.get(ns, k) === v) && keep.actors.every((id) => !game.actors.has(id));
      }, SYS, { label: "the melee-or-ranged part's cleanup" }).catch(() => false);
    }
    const s = r?.sheet ?? {};
    ok(s.options?.join() === "melee,ranged,both" && s.chosen === "both" && s.label === "Melee or ranged (STR or WIS)" && !s.ammo,
      "a weapon's Attack offers Melee, Ranged and \"Melee or ranged (STR or WIS)\"; a melee-or-ranged dagger's sheet has no Ammo field", JSON.stringify(s));
    ok(r?.pack?.dagger === "both" && r.pack.spear === "both" && r.pack.sword === "melee", "the Knave 1e shop's Dagger and Spear ship as melee or ranged; its Sword stays melee", JSON.stringify(r?.pack ?? null));
    const x = a ?? {};
    ok(x.dialog && x.sword?.hidden === true && x.dagger?.hidden === false && x.dagger.melee === "Melee STR +2" && x.dagger.ranged === "Ranged WIS +0" && x.dagger.way === "melee" && x.dagger.power === true
      && x.tag === "Melee STR +2 · Ranged WIS +0",
      "the Attack window shows Attack as only while the dagger is chosen: Melee STR +2 or Ranged WIS +0, Melee first, Power attack offered; the row names both", JSON.stringify({ sword: x.sword, dagger: x.dagger, tag: x.tag }));
    ok(x.asRanged?.way === "ranged" && x.asRanged.power === false, "choosing Ranged hides Power attack", JSON.stringify(x.asRanged ?? null));
    ok(JSON.stringify(x.dagger?.subs) === JSON.stringify(["d20 +2 \u2212 5", "d20 +2", "d20 +2 + 5"])
      && JSON.stringify(x.asRanged?.subs) === JSON.stringify(["d20 +0 \u2212 5", "d20 +0", "d20 +0 + 5"]),
      "each edge button carries its live formula: the dagger's melee d20 +2 (\u22125 / straight / +5), and switching to Ranged turns them to d20 +0",
      JSON.stringify({ dagger: x.dagger?.subs, asRanged: x.asRanged?.subs }));
    ok(x.buttons?.heights?.length === 3 && x.buttons.heights.every((h) => h > 0 && h === x.buttons.heights[0])
      && x.buttons.icons.every((i) => i.includes("fa-dice-d20")) && x.buttons.pills.every(Boolean)
      && x.buttons.stacked?.every(Boolean)
      && x.buttons.powerGrid !== false && x.buttons.damageCallout === true,
    "the three edge buttons stand the same height, all wear the d20 alone above their own label span, centred with a gap, each formula sits in its pill, the Power attack hint hugs its words (the grid) and the damage row wears the accent callout (user, 2026-12-22)",
    JSON.stringify(x.buttons ?? null));
    const y = b ?? {};
    ok(y.card?.mode === "ranged" && y.card.bonus === 0 && y.card.title && y.arrows === 20,
      "a ranged attack with it rolls d20 + WIS (0, not STR's 2), its card is titled \"Attack: Probe Dagger (Ranged)\", and the arrows Alice carries stay 20", JSON.stringify({ card: y.card, arrows: y.arrows }));
    ok(y.again?.chosen === "Probe Dagger" && y.again.hidden === false && y.again.way === "ranged", "reopened, the window starts on the dagger and on Ranged, the way last used", JSON.stringify(y.again ?? null));
    ok(y.ownD20?.open && y.ownD20.hidden === false && y.ownD20.way === "ranged" && y.ownD20.ranged === "Ranged WIS +0", "the dagger's own d20 asks Attack as too", JSON.stringify(y.ownD20 ?? null));
    ok(y.dex === "Ranged DEX +3", "with DEX for ranged attacks on, Ranged reads DEX +3", JSON.stringify({ dex: y.dex ?? null }));
    ok(restored, "the rules and Homebrew Rules are put back, the card and the knave deleted", JSON.stringify({ restored }));
  });

  /* ------------------------------------------------------------------ */
  await section("41m. More below (user, 2026-12-13, after Pumpkin Coach): while a Base Knavery window's text runs past its bottom, a bouncing arrow sits over the foot of the box that scrolls and a click scrolls down; at the bottom, or in a window that fits, there is none; a railed sheet keeps its rail (no fade there), an item sheet's foot fades, and a dialog cut short now scrolls.", async () => {
    let r = null;
    let a = null;
    let g = null;
    let restored = false;
    try {
      r = await writeInPage(gm, async () => {
        const { OBSERVER, OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
        const alice = game.users.getName("Alice");
        const knave = await Actor.create({ name: "Probe More Knave", type: "character", ownership: { default: OBSERVER, [alice.id]: OWNER } });
        globalThis.knProbeMore = { actors: [knave.id] };
        const items = Array.from({ length: 10 }, (_, i) => ({ name: `Probe Thing ${i + 1}`, type: "item", system: { slots: 1, description: "<p>Something to carry.</p>" } }));
        const made = await knave.createEmbeddedDocuments("Item", items, { knNoLog: true });
        return { knave: knave.id, item: made[0]?.id ?? null };
      }, null, { label: "the more-below knave made" });
      a = await writeInPage(alice, async ([ctx, scale]) => {
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const until = async (fn, ms) => { const end = Date.now() + ms * scale; let v = fn(); while (!v && Date.now() < end) { await wait(100); v = fn(); } return v; };
        const actor = await until(() => game.actors.get(ctx.knave), 5000);
        if (!actor) return { seen: false };
        await actor.sheet.render({ force: true, position: { left: Math.round(window.innerWidth / 2 - 220), top: 60, height: 360 } });
        await until(() => actor.sheet.element?.querySelector("nav.knavery-tab-rail"), 5000);
        actor.sheet.element.querySelector('nav.knavery-tab-rail button[data-tab="inventory"]')?.click();
        await wait(300 * scale);
        actor.sheet.setPosition({ height: 360 });
        await wait(500 * scale);
        const root = actor.sheet.element;
        const content = root.querySelector(":scope > .window-content");
        const cue = () => root.querySelector(":scope > .kn-more");
        const showing = () => { const c = cue(); return !!c && !c.hidden && c.getBoundingClientRect().width > 0; };
        const rail = root.querySelector("nav.knavery-tab-rail")?.getBoundingClientRect();
        const out = { seen: true, start: showing(), faded: content.classList.contains("kn-more-below"), rail: !!rail && rail.width > 0,
          over: (() => { const c = cue()?.getBoundingClientRect(); const b = content.getBoundingClientRect(); return !!c && c.bottom <= b.bottom + 1 && c.top >= b.top && Math.abs((c.left + c.right) / 2 - (b.left + b.right) / 2) <= 2; })() };
        const box = root.getBoundingClientRect();
        out.shot = { x: Math.max(0, box.left - 60), y: Math.max(0, box.top), width: Math.round(box.width + 60), height: Math.round(box.height) };
        return out;
      }, [r, TIME_SCALE], { label: "Alice's short sheet opened" });
      if (a?.shot) await alice.screenshot({ path: `${SHOTS}/more-below.png`, clip: a.shot }).catch(() => {});
      a = { ...a, ...(await writeInPage(alice, async ([ctx, scale]) => {
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const until = async (fn, ms) => { const end = Date.now() + ms * scale; let v = fn(); while (!v && Date.now() < end) { await wait(100); v = fn(); } return v; };
        const actor = game.actors.get(ctx.knave);
        const root = actor.sheet.element;
        const content = root.querySelector(":scope > .window-content");
        const cue = () => root.querySelector(":scope > .kn-more");
        const showing = () => { const c = cue(); return !!c && !c.hidden && c.getBoundingClientRect().width > 0; };
        const out = {};
        const top0 = content.scrollTop;
        cue()?.click();
        await until(() => content.scrollTop > top0 + 40, 3000);
        out.clicked = content.scrollTop > top0 + 40;
        content.scrollTop = content.scrollHeight;
        content.dispatchEvent(new Event("scroll"));
        await until(() => !showing(), 3000);
        out.atBottom = showing();
        content.scrollTop = 0;
        content.dispatchEvent(new Event("scroll"));
        await until(() => showing(), 3000);
        out.backUp = showing();
        // Tall enough to show it all: no arrow.
        const need = root.offsetHeight + (content.scrollHeight - content.clientHeight) + 20;
        out.roomy = need <= window.innerHeight - 20;
        if (out.roomy) {
          actor.sheet.setPosition({ top: 10, height: need });
          await until(() => !showing(), 3000);
          out.tall = showing();
        }
        await actor.sheet.close();
        return out;
      }, [r, TIME_SCALE], { label: "Alice's arrow clicked and the sheet scrolled" })) };
      // The GM: an item sheet made short (its foot fades), an Attack window cut short (it scrolls now), a window that fits.
      g = await writeInPage(gm, async ([ctx, scale]) => {
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const until = async (fn, ms) => { const end = Date.now() + ms * scale; let v = fn(); while (!v && Date.now() < end) { await wait(100); v = fn(); } return v; };
        const showing = (root) => { const c = root?.querySelector(":scope > .kn-more"); return !!c && !c.hidden && c.getBoundingClientRect().width > 0; };
        const out = {};
        const item = game.actors.get(ctx.knave)?.items.get(ctx.item);
        await item.sheet.render({ force: true, position: { height: 220 } });
        await until(() => showing(item.sheet.element), 4000);
        const content = item.sheet.element?.querySelector(":scope > .window-content");
        out.item = { arrow: showing(item.sheet.element), faded: !!item.sheet.element?.querySelector(".kn-more-below") };
        await item.sheet.close();
        const DialogV2 = foundry.applications.api.DialogV2;
        const rows = Array.from({ length: 30 }, (_, i) => `<p>Row ${i + 1}</p>`).join("");
        const long = new DialogV2({ classes: ["knavery"], window: { title: "Probe More Long" }, position: { width: 360, height: 260 }, content: rows, buttons: [{ action: "ok", label: "OK", default: true }] });
        await long.render({ force: true });
        await until(() => showing(long.element), 4000);
        const lc = long.element?.querySelector(":scope > .window-content");
        out.dialog = { arrow: showing(long.element), scrolls: !!lc && /(auto|scroll)/.test(getComputedStyle(lc).overflowY) && lc.scrollHeight > lc.clientHeight };
        await long.close();
        const short = new DialogV2({ classes: ["knavery"], window: { title: "Probe More Short" }, position: { width: 360 }, content: "<p>One line.</p>", buttons: [{ action: "ok", label: "OK", default: true }] });
        await short.render({ force: true });
        await wait(600 * scale);
        out.short = showing(short.element);
        await short.close();
        return out;
      }, [r, TIME_SCALE], { label: "the GM's short item sheet and dialogs" });
    } finally {
      restored = await writeInPage(gm, async () => {
        const keep = globalThis.knProbeMore;
        if (!keep) return false;
        for (const id of keep.actors) { const x = game.actors.get(id); await x?.sheet?.close(); await x?.delete(); }
        delete globalThis.knProbeMore;
        return keep.actors.every((id) => !game.actors.has(id));
      }, null, { label: "the more-below part's cleanup" }).catch(() => false);
    }
    const x = a ?? {};
    ok(x.seen && x.start && x.over && x.rail && !x.faded,
      "Alice's sheet, 360px tall on Inventory: the arrow shows over the foot of its content, centred; the thumb rail still shows, unfaded", JSON.stringify({ start: x.start, over: x.over, rail: x.rail, faded: x.faded }));
    ok(x.clicked && x.atBottom === false && x.backUp, "a click scrolls down; at the bottom the arrow goes, and comes back at the top", JSON.stringify({ clicked: x.clicked, atBottom: x.atBottom, backUp: x.backUp }));
    ok(!x.roomy || x.tall === false, "made tall enough to show it all, the sheet has no arrow", JSON.stringify({ roomy: x.roomy, tall: x.tall }));
    const y = g ?? {};
    ok(y.item?.arrow && y.item.faded, "an item sheet made short shows the arrow and fades its foot", JSON.stringify(y.item ?? null));
    ok(y.dialog?.arrow && y.dialog.scrolls, "a Base Knavery dialog cut short scrolls now, with the arrow", JSON.stringify(y.dialog ?? null));
    ok(y.short === false, "a dialog that fits has no arrow", JSON.stringify({ short: y.short ?? null }));
    ok(restored, "the part's knave is deleted", JSON.stringify({ restored }));
  });

  /* ------------------------------------------------------------------ */
  await section("42. Ammo (1.0.0, issue #2): shipped ranged weapons name their ammo and the 1e shop sells sling stones and bolts; a character's shot spends one of their own, says how many are left, and still goes at none; melee, Improvised, a mule's load, the switch off and NPCs spend nothing; homebrew ammo by name.", async () => {
    let r = null;
    let restored = false;
    try {
      r = await writeInPage(gm, async ([sys, scale]) => {
        const ns = "base-knavery";
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        // Poll until fn() gives something, for at most ms (scaled like T()).
        const until = async (fn, ms) => {
          const end = Date.now() + ms * scale;
          let v = fn();
          while (!v && Date.now() < end) { await wait(100); v = fn(); }
          return v;
        };
        const R = await import(`${sys}/rules.js`);
        const Rolls = await import(`${sys}/rolls.js`);
        const I = await import(`${sys}/i18n.js`);
        const keys = await import(`${sys}/keys.js`);
        // Before 1.0.0 there is no ammo.js: its checks fail instead of the part throwing.
        const Ammo = await import(`${sys}/ammo.js`).catch(() => null);
        const Treasure = await import(`${sys}/treasure.js`);
        const CreateItem = await import(`${sys}/create-item.js`);
        const has = (k) => game.settings.settings.has(`${ns}.${k}`);
        // Kept for the cleanup, which runs even when the part throws.
        const keep = globalThis.knProbeAmmo = {
          ammo: has("ranged-ammo") ? game.settings.get(ns, "ranged-ammo") : null,
          log: game.settings.get(ns, "change-log"),
          actors: [], items: [], messages: game.messages.map((m) => m.id),
        };
        const out = {};
        const arrowsLabel = game.i18n.localize("KNAVERY.Ammo.Kind.arrows");
        const count = (n, label = arrowsLabel) => I.P("KNAVERY.Ammo.Count", n, { ammo: label });
        const spent = (n, label = arrowsLabel) => I.P("KNAVERY.Ammo.Spent", n, { ammo: label });
        const none = (label = arrowsLabel) => game.i18n.format("KNAVERY.Ammo.None", { ammo: label });

        // The packs: both Bows shoot arrows, both Slings sling stones, the 1e Crossbow bolts, the rest nothing; the
        // 1e shop's two additions at 5c, 20 a slot, with their kinds, in its Weapons aisle.
        const fields = ["system.ammoType", "system.cost", "system.quantity", "system.bundle", `flags.${ns}.key`, `flags.${ns}.kind`];
        const gear = await game.packs.get(`${ns}.gear`).getIndex({ fields });
        const gear1e = await game.packs.get(`${ns}.gear-1e`).getIndex({ fields });
        const entry = (index, name, type) => index.find((e) => e.name === name && (!type || e.type === type)) ?? null;
        const ammoIn = (index, name) => foundry.utils.getProperty(entry(index, name, "weapon") ?? {}, "system.ammoType") ?? null;
        const item1e = (name) => {
          const e = entry(gear1e, name, "item");
          return e ? { cost: e.system?.cost, qty: e.system?.quantity, bundle: e.system?.bundle, kind: e.flags?.[ns]?.kind ?? null, id: e._id } : null;
        };
        out.packs = {
          bow2e: ammoIn(gear, "Bow"), sling2e: ammoIn(gear, "Sling"), bow1e: ammoIn(gear1e, "Bow"), sling1e: ammoIn(gear1e, "Sling"),
          crossbow1e: ammoIn(gear1e, "Crossbow"), dagger1e: ammoIn(gear1e, "Dagger") ?? "", sword2e: ammoIn(gear, "One-Handed Weapon") ?? "",
          stones2e: entry(gear, "Sling Stones", "item")?.flags?.[ns]?.kind ?? null,
          stones1e: item1e("Sling Stones (20)"), bolts1e: item1e("Crossbow Bolts (20)"),
        };
        const aisle = await game.packs.get(`${ns}.marketplace`).getDocuments({ name: "Market 1e: Weapons" }).then((d) => d[0] ?? null).catch(() => null);
        const stocked = new Set(aisle?.results.map((x) => x.documentUuid).filter(Boolean) ?? []);
        out.aisle = [out.packs.stones1e, out.packs.bolts1e].every((x) => x && stocked.has(`Compendium.${ns}.gear-1e.Item.${x.id}`));

        // The switch: registered, on by default, in Configure Homebrew Rules (Configure Rules before 2026-12-13), outside
        // the editions (the world's reading stays).
        out.setting = { registered: has("ranged-ammo"), def: has("ranged-ammo") ? game.settings.settings.get(`${ns}.ranged-ammo`).default : null,
          inRules: R.RULE_KEYS.includes("ranged-ammo") };
        const menuType = game.settings.menus.get(`${ns}.homebrew`)?.type;
        if (menuType) {
          const menu = new menuType();
          await menu.render({ force: true });
          out.setting.menu = !!(await until(() => menu.element?.querySelector(`[name="${ns}.ranged-ammo"]`), 5000));
          await menu.close();
        }
        if (has("ranged-ammo")) {
          const reading = R.currentRules();
          await game.settings.set(ns, "ranged-ammo", !keep.ammo);
          out.setting.reading = R.currentRules() === reading;
          await game.settings.set(ns, "ranged-ammo", true);
        }
        await game.settings.set(ns, "change-log", true);

        // A world copy of Knave 1e's Sling, its field blank (made before 1.0.0): it reads its pack's sling stones,
        // never written; a weapon named Sling that is no copy of the system's reads nothing (the name never decides).
        const slingDoc = await game.packs.get(`${ns}.gear-1e`).getDocument(entry(gear1e, "Sling", "weapon")?._id ?? "");
        const slingData = slingDoc.toObject();
        delete slingData._id;
        slingData.system.ammoType = "";
        foundry.utils.setProperty(slingData, "_stats.compendiumSource", slingDoc.uuid);
        const copy = await Item.create(slingData);
        keep.items.push(copy.id);
        const stonesLabel = game.i18n.localize("KNAVERY.Ammo.Kind.sling-stones");
        await copy.sheet.render({ force: true });
        const copyField = await until(() => copy.sheet.element?.querySelector('input[name="system.ammoType"]'), 5000);
        out.copy = {
          reads: Ammo?.ammoOf(copy) ?? null, stored: copy._source.system.ammoType ?? null, field: !!copyField,
          value: copyField?.value ?? null, placeholder: copyField?.getAttribute("placeholder") ?? null,
          want: game.i18n.format("KNAVERY.Ammo.Default", { ammo: stonesLabel }),
          byName: Ammo ? Ammo.ammoOf(new Item.implementation({ name: "Sling", type: "weapon", system: { attackType: "ranged" } })) : null,
        };
        await copy.sheet.close();

        // The probe knave: the 2e Bow, a sword, three of the 2e Arrows; a homebrew Blowgun shooting "Darts", one Dart.
        const packItem = async (pack, name, type, system = {}) => {
          const doc = await game.packs.get(`${ns}.${pack}`).getDocument(entry(pack === "gear" ? gear : gear1e, name, type)?._id ?? "");
          const data = doc.toObject();
          delete data._id;
          Object.assign(data.system, system);
          return data;
        };
        const knave = await Actor.create({ name: "Probe Ammo Knave", type: "character", system: { hp: { value: 4, max: 4 } } });
        keep.actors.push(knave.id);
        // By name, not by place: new rows are placed by band (weapons first), and the created documents come back in
        // that order, so the Blowgun comes before the Arrows.
        const made = await knave.createEmbeddedDocuments("Item", [
          await packItem("gear", "Bow", "weapon", { equipped: true }),
          { name: "Probe Ammo Sword", type: "weapon", system: { damage: "d6", attackType: "melee", equipped: true } },
          await packItem("gear", "Arrows", "item", { quantity: 3 }),
          { name: "Probe Blowgun", type: "weapon", system: { damage: "d4", attackType: "ranged", ammoType: "Darts", equipped: true } },
          { name: "Darts", type: "item", system: { quantity: 1, cost: 4 } },
        ], { knNoLog: true });
        const named = (n, type) => made.find((d) => d.name === n && d.type === type);
        const [bow, sword, arrows, blowgun, darts] = [named("Bow", "weapon"), named("Probe Ammo Sword", "weapon"),
          named("Arrows", "item"), named("Probe Blowgun", "weapon"), named("Darts", "item")];

        // Only the window the step opens; a click that does not settle it fails instead of hanging.
        const prompts = () => [...foundry.applications.instances.values()]
          .filter((a) => a instanceof foundry.applications.api.DialogV2 && a.element?.classList.contains("knavery-roll-prompt"));
        const shoot = async (actor, { weapon = null, pick = null } = {}) => {
          const seen = new Set(game.messages.map((m) => m.id));
          const old = new Set(prompts());
          const pr = weapon ? Rolls.rollAttack(actor, weapon) : Rolls.openAttack(actor);
          const app = await until(() => prompts().find((a) => !old.has(a) && a.rendered), 10000);
          const dlg = app?.element ?? null;
          if (!dlg) return { dialog: false };
          await wait(300 * scale);
          const tags = {};
          for (const row of dlg.querySelectorAll(".kn-attack-weapon")) {
            const t = row.querySelector(".kn-ammo-tag");
            tags[row.querySelector('input[name="weapon"]')?.value ?? "?"] = t ? { text: t.textContent.trim(), none: t.classList.contains("kn-ammo-none") } : null;
          }
          if (pick) {
            const input = dlg.querySelector(`input[name="weapon"][value="${pick}"]`);
            if (input) { input.checked = true; input.dispatchEvent(new Event("change", { bubbles: true })); }
          }
          const target = dlg.querySelector('select[name="target"]');
          if (target) target.value = "";
          const dmg = dlg.querySelector('input[name="rollDamage"]');
          if (dmg) dmg.checked = false;
          const straight = dlg.querySelector('footer button[data-action="normal"]');
          if (!straight) { await app.close(); return { dialog: true, tags, msg: false }; }
          straight.click();
          const settled = await Promise.race([pr.then(() => true, () => true), wait(15000 * scale).then(() => false)]);
          if (!settled) { await app.close(); return { dialog: true, tags, msg: false, settled: false }; }
          const msg = await until(() => game.messages.contents.findLast((m) => !seen.has(m.id) && m.speaker?.actor === actor.id && m.getFlag(ns, "attack")), 10000);
          if (!msg) return { dialog: true, tags, msg: false };
          // A change-log card, were one coming from the spend, has posted by now.
          await wait(800 * scale);
          const card = new DOMParser().parseFromString(msg.content, "text/html").body;
          const line = card.querySelector(".card-note.kn-ammo-note");
          return {
            dialog: true, tags, msg: true, note: line ? { text: line.textContent.trim(), none: line.classList.contains("kn-ammo-none") } : null,
            flag: msg.getFlag(ns, "attack")?.ammo ?? null,
            logs: game.messages.filter((m) => !seen.has(m.id) && m.getFlag(ns, "changeLog")).length,
          };
        };
        const qty = (item) => item.actor?.items.get(item.id)?.system.quantity ?? null;

        // Three arrows: the window says 3 beside the Bow (not beside the sword or Improvised); the shot leaves 2,
        // the card says so, and no change-log card is posted.
        const s1 = await shoot(knave, { pick: bow.id });
        out.first = { ...s1, want: { tag: count(3), note: spent(2) }, bowTag: s1.tags?.[bow.id] ?? null, swordTag: s1.tags?.[sword.id] ?? null,
          improvisedTag: s1.tags?.[Rolls.IMPROVISED_ID] ?? null, left: qty(arrows) };
        // One left: the shot takes the last, and the stack stays at 0; at 0 the shot still goes, red, and says none.
        await arrows.update({ "system.quantity": 1 }, { knNoLog: true });
        const s2 = await shoot(knave, { pick: bow.id });
        out.last = { note: s2.note, want: spent(0), left: qty(arrows), kept: knave.items.has(arrows.id) };
        const s3 = await shoot(knave, { pick: bow.id });
        out.empty = { tag: s3.tags?.[bow.id] ?? null, wantTag: count(0), note: s3.note, want: none(), flag: s3.flag, msg: s3.msg,
          left: qty(arrows), kept: knave.items.has(arrows.id) };

        // Melee and Improvised spend nothing.
        await arrows.update({ "system.quantity": 3 }, { knNoLog: true });
        const melee = await shoot(knave, { weapon: sword });
        const fist = await shoot(knave, { pick: Rolls.IMPROVISED_ID });
        out.melee = { msg: melee.msg, note: melee.note, fistMsg: fist.msg, fistNote: fist.note, left: qty(arrows) };

        // The Blowgun shoots Darts: its one Dart goes, the arrows stay; the emptied stack keeps its + and ×0, and
        // cannot be sold. Its sheet shows the Ammo field; a melee weapon's has none; Create Item keeps the name.
        const dartLabel = "Darts";
        const s4 = await shoot(knave, { pick: blowgun.id });
        out.darts = { tag: s4.tags?.[blowgun.id] ?? null, wantTag: count(1, dartLabel), note: s4.note, want: spent(0, dartLabel),
          darts: qty(darts), arrows: qty(arrows), kept: knave.items.has(darts.id), sellable: Treasure.canSell(knave.items.get(darts.id)) };
        await knave.sheet.render({ force: true });
        await until(() => knave.sheet.rendered, 5000);
        knave.sheet.changeTab("inventory", "primary");
        const dartRow = await until(() => knave.sheet.element?.querySelector(`.knavery-items-list-row[data-item-id="${darts.id}"]`), 5000);
        out.darts.plus = !!dartRow?.querySelector('[data-action="itemAddQty"]');
        out.darts.zeroTag = [...(dartRow?.querySelectorAll(".knavery-item-tag") ?? [])].some((t) => t.textContent.trim() === game.i18n.format("KNAVERY.NQuantity", { n: 0 }));
        await knave.sheet.close();
        await blowgun.sheet.render({ force: true });
        const gunField = await until(() => blowgun.sheet.element?.querySelector('input[name="system.ammoType"]'), 5000);
        out.darts.field = gunField?.value ?? null;
        await blowgun.sheet.close();
        await sword.sheet.render({ force: true });
        await until(() => sword.sheet.rendered, 5000);
        out.darts.swordField = !!sword.sheet.element?.querySelector('input[name="system.ammoType"]');
        await sword.sheet.close();
        out.darts.made = CreateItem.itemDataFor({ kind: "weapon", attackType: "ranged", ammoType: " Darts ", name: "Probe Pipe" }).system?.ammoType ?? null;

        // Arrows on the knave's mule neither count nor go: two of the knave's own show, one goes, the mule's ten stay.
        const mule = await Actor.create({
          name: "Probe Ammo Mule", type: "npc",
          system: { role: "transport", level: 0, hp: { value: 0, max: 0 }, capacity: 50, employer: knave.id },
        });
        keep.actors.push(mule.id);
        const [muleArrows] = await mule.createEmbeddedDocuments("Item", [await packItem("gear", "Arrows", "item", { quantity: 10 })], { knNoLog: true });
        await arrows.update({ "system.quantity": 2 }, { knNoLog: true });
        const s5 = await shoot(knave, { pick: bow.id });
        out.mule = { tag: s5.tags?.[bow.id] ?? null, wantTag: count(2), note: s5.note, want: spent(1), own: qty(arrows), mule: qty(muleArrows) };

        // The switch off: no count, no line, nothing spent. Then on again.
        let off = { skipped: true };
        if (has("ranged-ammo")) {
          await game.settings.set(ns, "ranged-ammo", false);
          const s6 = await shoot(knave, { pick: bow.id });
          off = { msg: s6.msg, tag: s6.tags?.[bow.id] ?? null, note: s6.note, flag: s6.flag, left: qty(arrows) };
          await game.settings.set(ns, "ranged-ammo", true);
        }
        out.off = off;

        // An NPC with the Bow and five arrows shoots freely.
        const bandit = await Actor.create({ name: "Probe Ammo Bandit", type: "npc", system: { hp: { value: 3, max: 3 } } });
        keep.actors.push(bandit.id);
        const madeBandit = await bandit.createEmbeddedDocuments("Item", [
          await packItem("gear", "Bow", "weapon", { equipped: true }), await packItem("gear", "Arrows", "item", { quantity: 5 }),
        ], { knNoLog: true });
        // Matched up, not by position: the documents may come back in another order.
        const [nBow, nArrows] = ["weapon", "item"].map((t) => madeBandit.find((d) => d.type === t));
        const s7 = await shoot(bandit, { weapon: nBow });
        out.npc = { msg: s7.msg, note: s7.note, flag: s7.flag, left: qty(nArrows) };

        // The Guide: an Ammo heading on Rolling and Fighting and on Combat (GM), each calling it a house rule.
        const guide = await game.packs.get(`${ns}.guide`).getDocuments();
        const toc = (title) => {
          const page = keys.findByKey(guide[0].pages, title);
          return page ? foundry.documents.JournalEntryPage.buildTOC(new DOMParser().parseFromString(page.text.content, "text/html").body) : {};
        };
        const said = (t, id) => t[id]?.element?.nextElementSibling?.textContent ?? "";
        const rolling = toc("Rolling and Fighting (players)");
        const combat = toc("Combat, Damage and Morale (GM)");
        out.guide = { rolling: /house rule/.test(said(rolling, "rolling-ammo")), combat: /house rule/.test(said(combat, "combat-ammo")) };
        return out;
      }, [SYS, TIME_SCALE], { label: "the ammo shots" });
    } finally {
      // The settings put back; every window, actor, item and chat card the part made, gone.
      restored = await writeInPage(gm, async (scale) => {
        const ns = "base-knavery";
        const keep = globalThis.knProbeAmmo;
        if (!keep) return false;
        for (const app of [...foundry.applications.instances.values()]) {
          if (app instanceof foundry.applications.api.DialogV2) await app.close();
        }
        if (keep.ammo !== null && game.settings.get(ns, "ranged-ammo") !== keep.ammo) await game.settings.set(ns, "ranged-ammo", keep.ammo);
        if (game.settings.get(ns, "change-log") !== keep.log) await game.settings.set(ns, "change-log", keep.log);
        for (const id of keep.items) {
          const i = game.items.get(id);
          await i?.sheet?.close();
          await i?.delete();
        }
        for (const id of keep.actors) {
          const a = game.actors.get(id);
          await a?.sheet?.close();
          await a?.delete();
        }
        // Twice: a card from the last write may land just after the first sweep.
        for (let i = 0; i < 2; i++) {
          const fresh = game.messages.filter((m) => !keep.messages.includes(m.id)).map((m) => m.id);
          if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
          await new Promise((res) => setTimeout(res, 500 * scale));
        }
        delete globalThis.knProbeAmmo;
        return (keep.ammo === null || game.settings.get(ns, "ranged-ammo") === keep.ammo) && game.settings.get(ns, "change-log") === keep.log
          && keep.actors.every((id) => !game.actors.has(id)) && keep.items.every((id) => !game.items.has(id))
          && game.messages.every((m) => keep.messages.includes(m.id));
      }, TIME_SCALE, { label: "the ammo part's cleanup" }).catch(() => false);
    }
    const a = r ?? {};
    const p = a.packs ?? {};
    ok(p.bow2e === "arrows" && p.bow1e === "arrows" && p.sling2e === "sling-stones" && p.sling1e === "sling-stones" && p.crossbow1e === "bolts"
      && p.dagger1e === "" && p.sword2e === "" && p.stones2e === "sling-stones"
      && p.stones1e?.cost === 5 && p.stones1e.qty === 20 && p.stones1e.bundle === 20 && p.stones1e.kind === "sling-stones"
      && p.bolts1e?.cost === 5 && p.bolts1e.qty === 20 && p.bolts1e.bundle === 20 && p.bolts1e.kind === "bolts" && a.aisle,
    "the packs: both Bows shoot arrows, both Slings sling stones, the 1e Crossbow bolts, melee weapons nothing; Sling Stones (20) and Crossbow Bolts (20) at 5c, 20 a slot, with their kinds, in the 1e Weapons aisle",
    JSON.stringify({ packs: p, aisle: a.aisle }));
    const st = a.setting ?? {};
    ok(st.registered && st.def === true && !st.inRules && st.menu && st.reading,
      "Ranged attacks use up ammo: a world setting, on by default, in Configure Homebrew Rules, outside the editions (switching it leaves the world's edition as it was)",
      JSON.stringify(st));
    const c = a.copy ?? {};
    ok(c.reads === "sling-stones" && c.stored === "" && c.field && c.value === "" && c.placeholder === c.want && c.byName === "",
      "a world copy of Knave 1e's Sling with its field blank reads sling stones from its pack, shown as the field's placeholder, never written; a weapon merely named Sling reads nothing",
      JSON.stringify(c));
    const f = a.first ?? {};
    ok(f.msg && f.bowTag?.text === f.want?.tag && !f.bowTag.none && f.swordTag === null && f.improvisedTag === null
      && f.left === 2 && f.note?.text === f.want.note && !f.note.none && f.flag?.left === 2 && f.logs === 0,
    "with three arrows the Attack window shows 3 beside the Bow only; the shot leaves 2, the card says so, and no change-log card is posted",
    JSON.stringify(f));
    const l = a.last ?? {};
    const e = a.empty ?? {};
    ok(l.note?.text === l.want && l.left === 0 && l.kept && e.msg && e.tag?.text === e.wantTag && e.tag.none
      && e.note?.text === e.want && e.note.none && e.flag?.none === true && e.left === 0 && e.kept,
    "the last arrow goes and the stack stays at 0; at 0 the window shows 0 in red, and the shot still posts, its card saying none was at hand; the stack stays",
    JSON.stringify({ last: l, empty: e }));
    const m = a.melee ?? {};
    ok(m.msg && m.note === null && m.fistMsg && m.fistNote === null && m.left === 3,
      "a melee attack and an Improvised one spend nothing and carry no ammo line", JSON.stringify(m));
    const d = a.darts ?? {};
    ok(d.tag?.text === d.wantTag && d.note?.text === d.want && d.darts === 0 && d.arrows === 3 && d.kept && d.plus && d.zeroTag
      && d.sellable === false && d.field === "Darts" && d.swordField === false && d.made === "Darts",
    "a homebrew Blowgun whose Ammo says Darts spends the item named Darts, not the arrows; the emptied stack stays with its + and ×0 and cannot be sold; the field shows on a ranged weapon's sheet only, and Create Item keeps it",
    JSON.stringify(d));
    const mu = a.mule ?? {};
    ok(mu.tag?.text === mu.wantTag && mu.note?.text === mu.want && mu.own === 1 && mu.mule === 10,
      "arrows loaded on the knave's mule neither count in the Attack window nor go: the knave's own stack pays", JSON.stringify(mu));
    const o = a.off ?? {};
    ok(o.msg && o.tag === null && o.note === null && !o.flag && o.left === 1,
      "with the switch off the window shows no count, the card no line, and nothing is spent", JSON.stringify(o));
    const n = a.npc ?? {};
    ok(n.msg && n.note === null && !n.flag && n.left === 5, "an NPC's shot with a Bow spends none of its arrows", JSON.stringify(n));
    ok(a.guide?.rolling && a.guide.combat, "the Guide explains ammo on Rolling and Fighting and on Combat (GM), as a house rule", JSON.stringify(a.guide));
    ok(restored, "the settings are put back; every actor, item and chat card the part made is deleted", JSON.stringify({ restored }));
  });

  /* ------------------------------------------------------------------ */
  await section("42b. The kit's ammo: what each weapon shoots (a sling stones, the 2026-12-13 house change; a crossbow bolts; a ranged weapon naming none arrows; the GM's own ammo none of the kit's), and only the kinds the build took arrive — nothing unasked (user, 2026-12-23) — 20 of each, one stack; a kind already carried is skipped; the Knave 1e kit brings no ammo.", async () => {
    let r = null;
    let restored = false;
    try {
      r = await writeInPage(gm, async ([sys, scale]) => {
        const ns = "base-knavery";
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const R = await import(`${sys}/rules.js`);
        const G = await import(`${sys}/character-generator.js`);
        const keys = await import(`${sys}/keys.js`);
        // Kept for the cleanup, which runs even when the part throws: the rules, the actors, the chat.
        const keep = globalThis.knProbeKitAmmo = {
          rules: Object.fromEntries(R.RULE_KEYS.map((k) => [k, game.settings.get(ns, k)])),
          actors: [], messages: game.messages.map((m) => m.id),
        };
        // Before this change the kit's ammo was a step inside creation, with no helper: the checks fail, the part
        // does not throw.
        const addKitAmmo = typeof G.addKitAmmo === "function" ? G.addKitAmmo : null;
        const out = { helper: !!addKitAmmo && typeof G.kitAmmoKind === "function" };
        // Knave 2e's rules: a kit with careers, so it brings ammo.
        await R.applyRules("2e");
        out.careers2e = R.usesCareers();
        const fields = [`flags.${ns}.key`, `flags.${ns}.kind`, "system.ammoType"];
        const index = { gear: await game.packs.get(`${ns}.gear`).getIndex({ fields }), "gear-1e": await game.packs.get(`${ns}.gear-1e`).getIndex({ fields }) };
        // A pack's item as creation copies it, with its compendium source.
        const packItem = async (pack, name, type, system = {}) => {
          const doc = await game.packs.get(`${ns}.${pack}`).getDocument(index[pack].find((e) => e.name === name && e.type === type)?._id ?? "");
          const data = doc.toObject();
          delete data._id;
          Object.assign(data.system, system);
          foundry.utils.setProperty(data, "_stats.compendiumSource", doc.uuid);
          return data;
        };
        // What each weapon shoots, as the kit reads it (pure).
        const sling = await packItem("gear", "Sling", "weapon");
        const bow = await packItem("gear", "Bow", "weapon");
        const crossbow = await packItem("gear-1e", "Crossbow", "weapon");
        const stick = { name: "Probe Kit Throwing Stick", type: "weapon", system: { damage: "d4", attackType: "ranged" } };
        const blowgun = { name: "Probe Kit Blowgun", type: "weapon", system: { damage: "d4", attackType: "ranged", ammoType: "Darts" } };
        const sword = { name: "Probe Kit Sword", type: "weapon", system: { damage: "d6", attackType: "melee" } };
        out.shoots = G.kitAmmoKind ? [sling, bow, crossbow, stick, blowgun, sword].map(G.kitAmmoKind) : null;
        // A probe knave carrying `items`, then the kit's ammo the build took (bounded). What it carries after: its
        // plain items by ammo kind, found by kind and name, never by their place (rows come back in band order).
        const kitFor = async (label, items, take) => {
          const knave = await Actor.create({ name: `Probe Kit ${label}`, type: "character", system: { hp: { value: 4, max: 4 } } });
          keep.actors.push(knave.id);
          if (items.length) await knave.createEmbeddedDocuments("Item", items, { knNoLog: true });
          const before = knave.items.size;
          const done = addKitAmmo ? await Promise.race([
            addKitAmmo(knave, take).then(() => "done", (e) => `threw: ${e?.message ?? e}`),
            wait(10000 * scale).then(() => "timeout"),
          ]) : "no helper";
          const plain = knave.items.filter((i) => i.type === "item");
          const of = (kind) => plain.filter((i) => keys.isKind(i, kind)).map((i) => ({ name: i.name, qty: i.system.quantity }));
          return { done, added: knave.items.size - before, arrows: of("arrows"), stones: of("sling-stones"), bolts: of("bolts") };
        };
        // Nothing taken, nothing given: no take at all, or every box false.
        out.unasked = await kitFor("Unasked", [sling, bow], null);
        out.allFalse = await kitFor("All False", [sling, bow], { arrows: false, "sling-stones": false, bolts: false });
        out.sling = await kitFor("Sling", [sling], { arrows: false, "sling-stones": true, bolts: false });
        out.bow = await kitFor("Bow", [bow], { arrows: true, "sling-stones": false, bolts: false });
        out.both = await kitFor("Bow and Sling", [bow, sling], { arrows: true, "sling-stones": true, bolts: false });
        out.stocked = await kitFor("Stocked Sling", [sling, await packItem("gear", "Sling Stones", "item", { quantity: 5 })], { arrows: true, "sling-stones": true, bolts: false });
        // Knave 1e's Crossbow (the 1e gear's under careers + 1e gear): the 2e pack's Crossbow Bolts (2026-12-23).
        out.crossbow = await kitFor("Crossbow", [crossbow], { arrows: false, "sling-stones": false, bolts: true });
        // The Knave 1e kit: no ammo, whatever the build says.
        await game.settings.set(ns, "starting-kit", "knave1e");
        out.careers1e = R.usesCareers();
        out.knave1e = await kitFor("1e Kit", [sling, bow], { arrows: true, "sling-stones": true, bolts: true });
        // The Guide's Rules page, under Creation: a sling's stones, as this system's house change.
        const guide = await game.packs.get(`${ns}.guide`).getDocuments();
        const page = keys.findByKey(guide[0].pages, "Rules: Knave, Knave 2e or a Mix (GM)");
        const body = page ? new DOMParser().parseFromString(page.text.content, "text/html").body : null;
        let text = "";
        for (let el = body?.querySelector("h2#rules-creation")?.nextElementSibling; el && el.tagName !== "H2"; el = el.nextElementSibling) text += `${el.textContent}\n`;
        out.guide = /sling stones/i.test(text) && /house change/i.test(text);
        return out;
      }, [SYS, TIME_SCALE], { label: "the kits' ammo" });
    } finally {
      // The rules put back; every actor and chat card the part made, gone.
      restored = await writeInPage(gm, async ([sys, scale]) => {
        const ns = "base-knavery";
        const keep = globalThis.knProbeKitAmmo;
        if (!keep) return false;
        const R = await import(`${sys}/rules.js`);
        for (const [k, v] of Object.entries(keep.rules)) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        for (const id of keep.actors) {
          const a = game.actors.get(id);
          await a?.sheet?.close();
          await a?.delete();
        }
        // Twice: a card from the last write may land just after the first sweep.
        for (let i = 0; i < 2; i++) {
          const fresh = game.messages.filter((m) => !keep.messages.includes(m.id)).map((m) => m.id);
          if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
          await new Promise((res) => setTimeout(res, 500 * scale));
        }
        delete globalThis.knProbeKitAmmo;
        return R.RULE_KEYS.every((k) => game.settings.get(ns, k) === keep.rules[k])
          && keep.actors.every((id) => !game.actors.has(id)) && game.messages.every((m) => keep.messages.includes(m.id));
      }, [SYS, TIME_SCALE], { label: "the slinger's kit part's cleanup" }).catch(() => false);
    }
    const a = r ?? {};
    const one = (list, name, qty) => list?.length === 1 && list[0].name === name && list[0].qty === qty;
    // A ranged weapon naming no ammo is thrown, "a ranged weapon that does not use ammunition" (user, 2026-12-23): none.
    ok(a.helper && a.careers2e && JSON.stringify(a.shoots) === JSON.stringify(["sling-stones", "arrows", "bolts", null, null, null]),
      "what each weapon shoots, as the kit reads it: a Sling stones, a Bow arrows, Knave 1e's Crossbow bolts, a thrown weapon (ranged, naming no ammo), the GM's own ammo (Darts) and a melee weapon none",
      JSON.stringify({ helper: a.helper, careers2e: a.careers2e, shoots: a.shoots }));
    ok(a.unasked?.done === "done" && a.unasked.added === 0 && a.allFalse?.done === "done" && a.allFalse.added === 0,
      "nothing unasked (user, 2026-12-23): a knave with a Sling and a Bow gets no ammo when the build took none", JSON.stringify({ unasked: a.unasked, allFalse: a.allFalse }));
    const s = a.sling ?? {};
    ok(s.done === "done" && s.added === 1 && one(s.stones, "Sling Stones", 20) && s.arrows?.length === 0,
      "the stones taken and the quiver not: 20 Sling Stones and no arrows", JSON.stringify(s));
    const b = a.bow ?? {};
    ok(b.done === "done" && b.added === 1 && one(b.arrows, "Arrows", 20) && b.stones?.length === 0,
      "the quiver taken: 20 Arrows and no sling stones", JSON.stringify(b));
    const both = a.both ?? {};
    ok(both.done === "done" && both.added === 2 && one(both.arrows, "Arrows", 20) && one(both.stones, "Sling Stones", 20),
      "both taken: 20 Arrows and 20 Sling Stones, one stack each", JSON.stringify(both));
    const st = a.stocked ?? {};
    ok(st.done === "done" && st.added === 1 && one(st.stones, "Sling Stones", 5) && one(st.arrows, "Arrows", 20),
      "a Sling with a stack of Sling Stones already carried gets no more stones — the stack stays at 5 — only the quiver taken", JSON.stringify(st));
    const cb = a.crossbow ?? {};
    // The kit's bolts are the 2e pack's Crossbow Bolts since 2026-12-23, as its arrows and sling stones are the 2e pack's.
    ok(cb.done === "done" && cb.added === 1 && one(cb.bolts, "Crossbow Bolts", 20) && cb.arrows?.length === 0,
      "Knave 1e's Crossbow with the bolts taken: 20 of the 2e pack's Crossbow Bolts", JSON.stringify(cb));
    const k1 = a.knave1e ?? {};
    ok(a.careers1e === false && k1.done === "done" && k1.added === 0,
      "under the Knave 1e kit, no ammo whatever the build says", JSON.stringify({ careers1e: a.careers1e, knave1e: k1 }));
    ok(a.guide === true, "the Guide's Rules page, under Creation, says a sling brings sling stones, a house change", JSON.stringify({ guide: a.guide }));
    ok(restored, "the rules are put back; every actor and chat card the part made is deleted", JSON.stringify({ restored }));
  });

  /* ------------------------------------------------------------------ */
  await section("43. Review #4 fixes (1.0.0): an in-character chat mode posts cards public; one Level Up window a knave, none ticked warns; one Sell window an item, paid once; the Ammo field shows a kind's name and stores its key; a mule's owners follow its knave's; a deleted knave stays an NPC's employer through a GM's edit; change-log cards reach owners and GMs, not observers; a player's cast from a hotbar macro on another's knave is refused; counted and uncounted treasure never stack; -1 HP adds no wound; a career dropped on an NPC is refused; a typed negative AC is 0; quick + clicks on HP and a stack all count; Import waits for a table name; Select all fires the XP page's change; the 1e ammo's bare notice; plurals.", async () => {
    let g = null;
    let a = null;
    let b = null;
    let after = null;
    let restored = false;
    try {
      g = await writeInPage(gm, async ([sys, scale]) => {
        const ns = "base-knavery";
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const until = async (fn, ms) => { const end = Date.now() + ms * scale; let v = fn(); while (!v && Date.now() < end) { await wait(100); v = fn(); } return v; };
        const { OBSERVER, OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
        const alice = game.users.getName("Alice");
        const bob = game.users.getName("Bob");
        const R = await import(`${sys}/rules.js`);
        const C = await import(`${sys}/config.js`);
        const Rolls = await import(`${sys}/rolls.js`);
        const Lv = await import(`${sys}/level-up.js`);
        const T = await import(`${sys}/treasure.js`);
        const Tr = await import(`${sys}/transport.js`);
        const I = await import(`${sys}/i18n.js`);
        const keep = globalThis.knProbeR4 = {
          actors: [], items: [], messages: game.messages.map((m) => m.id),
          rules: Object.fromEntries(R.RULE_KEYS.map((k) => [k, game.settings.get(ns, k)])),
          log: game.settings.get(ns, "change-log"), mode: game.settings.get("core", "messageMode"),
        };
        const warns = [];
        const warn = ui.notifications.warn;
        ui.notifications.warn = function (m, o) { warns.push(String(m)); return warn.call(this, m, o); };
        const out = {};
        try {
          await game.settings.set(ns, "change-log", true);
          const knave = await Actor.create({ name: "Probe R4 Knave", type: "character", ownership: { default: OBSERVER, [alice.id]: OWNER },
            system: { level: 1, xp: 5000, coins: 0, hp: { value: 2, max: 6 } } });
          keep.actors.push(knave.id);
          const made = await knave.createEmbeddedDocuments("Item", [
            { name: "Probe R4 Bauble", type: "item", system: { cost: 10, slots: 1 } },
            { name: "Probe R4 Torch", type: "item", system: { quantity: 2, slots: 1 } },
            { name: "Probe R4 Book", type: "spellbook", system: {} },
            { name: "Probe R4 Gem", type: "item", img: "icons/svg/coins.svg", system: { cost: 50, treasure: true, treasureCounted: false } },
          ], { knNoLog: true });
          // By name, never by position: the documents can come back in another order (a1bca6e), and "the book" was then
          // a plain item, whose macro opened its sheet (the 14.368 and 14.371 failures of this section's cast check).
          const named = (n) => made.find((d) => d.name === `Probe R4 ${n}`);
          const [bauble, torch, book, gem] = ["Bauble", "Torch", "Book", "Gem"].map(named);
          out.ids = { knave: knave.id, bauble: bauble.id, torch: torch.id, book: book.id };

          // In character: a card goes out public, never styled IC (whose bubble shows the whole card).
          await game.settings.set("core", "messageMode", "ic");
          const before = game.messages.size;
          await Rolls.postItemCard(bauble);
          const card = game.messages.contents.at(-1);
          out.ic = { mode: Rolls.currentMessageMode(), posted: game.messages.size === before + 1, ic: card?.style === CONST.CHAT_MESSAGE_STYLES.IC,
            whisper: card?.whisper?.length ?? null };
          await game.settings.set("core", "messageMode", keep.mode);

          // Level Up twice: one window. Its Level Up with nothing ticked warns and levels nothing.
          const p1 = Lv.openLevelUp(knave);
          const p2 = Lv.openLevelUp(knave);
          await until(() => document.querySelector(".kn-levelup"), 5000);
          await wait(400 * scale);
          out.levelUp = { windows: document.querySelectorAll(".kn-levelup").length };
          const lvDialog = document.querySelector(".kn-levelup")?.closest(".application");
          lvDialog?.querySelector('button[data-action="ok"]')?.click();
          await Promise.all([p1, p2]);
          await wait(300 * scale);
          out.levelUp.level = knave.system.level;
          out.levelUp.warned = warns.includes("KNAVERY.Notify.PickThree");

          // Sell twice: one window; sold once, paid once (half of 10).
          const s1 = T.sellItem(bauble);
          const s2 = T.sellItem(bauble);
          await until(() => document.querySelector(".knavery-sell"), 5000);
          await wait(300 * scale);
          out.sell = { windows: document.querySelectorAll(".knavery-sell").length };
          document.querySelector(".knavery-sell button[data-action='ok']")?.click();
          const sold = await Promise.all([s1, s2]);
          await wait(300 * scale);
          out.sell = { ...out.sell, sold, coins: knave._source.system.coins, gone: !knave.items.has(bauble.id) };

          // The Ammo field: "Arrows", not its key; typing "Sling Stones" stores the kind's key.
          const [bow] = await Item.createDocuments([{ name: "Probe R4 Bow", type: "weapon", system: { attackType: "ranged", damage: "d6", ammoType: "arrows" } }]);
          keep.items.push(bow.id);
          await bow.sheet.render({ force: true });
          const field = await until(() => bow.sheet.element?.querySelector('input[name="system.ammoType"]'), 5000);
          out.ammo = { shown: field?.value ?? null, want: game.i18n.localize("KNAVERY.Ammo.Kind.arrows"),
            options: [...(bow.sheet.element?.querySelectorAll("datalist option") ?? [])].map((o) => o.value) };
          if (field) { field.value = game.i18n.localize("KNAVERY.Ammo.Kind.sling-stones"); field.dispatchEvent(new Event("change", { bubbles: true })); }
          await until(() => bow._source.system.ammoType !== "arrows", 4000);
          out.ammo.stored = bow._source.system.ammoType;
          await bow.sheet.close();

          // A mule's owners follow its knave's: Bob made an owner of the knave owns the mule too, and leaves with it.
          const mule = await Actor.create({ name: "Probe R4 Mule", type: "npc", ownership: Tr.ownershipFor(knave),
            system: { role: "transport", level: 0, hp: { value: 0, max: 0 }, capacity: 50, employer: knave.id } });
          keep.actors.push(mule.id);
          await knave.update({ [`ownership.${bob.id}`]: OWNER });
          await until(() => mule.ownership[bob.id] === OWNER, 5000);
          out.mule = { bobIn: mule.ownership[bob.id] === OWNER, alice: mule.ownership[alice.id] === OWNER };
          // The ownership field takes no operator inside it: replace the whole object without Bob, as transport.js does.
          const without = { ...knave._source.ownership };
          delete without[bob.id];
          await knave.update({ ownership: foundry.data.operators.ForcedReplacement.create(without) });
          await until(() => mule.ownership[bob.id] === undefined, 5000);
          out.mule.bobOut = mule.ownership[bob.id] === undefined;
          out.mule.knaveOwners = { ...knave._source.ownership };

          // A deleted knave stays an NPC's employer through a GM's edit of its name.
          const gone = foundry.utils.randomID();
          const hire = await Actor.create({ name: "Probe R4 Hireling", type: "npc", system: { role: "hireling", employer: gone } });
          keep.actors.push(hire.id);
          await hire.sheet.render({ force: true });
          const sel = await until(() => hire.sheet.element?.querySelector('select[name="system.employer"]'), 5000);
          out.employer = { selected: sel?.value ?? null, label: sel?.selectedOptions?.[0]?.textContent.trim() ?? null,
            want: game.i18n.localize("KNAVERY.Npc.GoneKnave"), gone };
          const nameIn = hire.sheet.element?.querySelector('input[name="name"]');
          if (nameIn) { nameIn.value = "Probe R4 Hireling Renamed"; nameIn.dispatchEvent(new Event("change", { bubbles: true })); }
          await until(() => hire.name.endsWith("Renamed"), 4000);
          out.employer.renamed = hire.name.endsWith("Renamed");
          out.employer.kept = hire._source.system.employer;
          await hire.sheet.close();

          // A change-log card for Alice's knave: to her and the GMs, never to Bob, who only observes it.
          await knave.update({ "system.coins": knave._source.system.coins + 7 });
          const logCard = await until(() => game.messages.contents.findLast((m) => m.getFlag(ns, "changeLog") && m.speaker?.actor === knave.id), 4000);
          out.log = { id: logCard?.id ?? null, alice: !!logCard?.whisper.includes(alice.id), gm: !!logCard?.whisper.includes(game.user.id),
            bob: !!logCard?.whisper.includes(bob.id) };

          // Treasure counted for XP never stacks onto uncounted treasure; another uncounted one does.
          await knave.addItems([{ name: "Probe R4 Gem", type: "item", img: "icons/svg/coins.svg", system: { cost: 50, treasure: true, treasureCounted: true } }], { knNoLog: true });
          await knave.addItems([{ name: "Probe R4 Gem", type: "item", img: "icons/svg/coins.svg", system: { cost: 50, treasure: true, treasureCounted: false } }], { knNoLog: true });
          const gems = knave.items.filter((i) => i.name === "Probe R4 Gem");
          out.stack = { rows: gems.length, counted: gems.filter((i) => i.system.treasureCounted).map((i) => i.system.quantity ?? 1),
            uncounted: gems.filter((i) => !i.system.treasureCounted).map((i) => i.system.quantity ?? 1), first: gem.id };

          // -1 HP under wounds: 2 damage makes 2 wounds, HP stays 0.
          if (!R.usesWounds()) await game.settings.set(ns, "death-rule", C.RULES_PRESETS["2e"]["death-rule"]);
          const soak = await Actor.create({ name: "Probe R4 Soak", type: "character", system: { hp: { value: -1, max: 4 }, wounds: 0 } });
          keep.actors.push(soak.id);
          const dmg = await soak.applyDamage(2);
          out.soak = { wounds: soak.system.wounds, hp: soak.system.hp.value, lost: dmg?.hpLost ?? null, wounding: R.usesWounds() };
          await game.settings.set(ns, "death-rule", keep.rules["death-rule"]);

          // A career dropped on an NPC is refused.
          const [career] = await Item.createDocuments([{ name: "Probe R4 Career", type: "career", system: {} }]);
          keep.items.push(career.id);
          warns.length = 0;
          const dropped = await mule.sheet._onDropItem(new DragEvent("drop"), career);
          out.career = { result: dropped ?? null, has: mule.items.some((i) => i.type === "career"),
            warned: warns.includes("KNAVERY.Notify.CareersCharactersOnly") };

          // Import waits for a table name.
          const { openTableImporter } = await import(`${sys}/table-importer.js`);
          openTableImporter();
          const go = await until(() => document.querySelector('.knavery-importer-dialog button[data-action="import"]'), 5000);
          const tableIn = document.querySelector('.knavery-importer-dialog input[name="table"]');
          out.importer = { blank: !!go?.disabled };
          if (tableIn) { tableIn.value = "Probe R4 Table"; tableIn.dispatchEvent(new Event("input", { bubbles: true })); }
          out.importer.named = go ? !go.disabled : null;
          [...foundry.applications.instances.values()].find((x) => x.element?.classList.contains("knavery-importer-dialog"))?.close();

          // The XP page's Select all fires change, so the treasure list follows the ticks.
          const { openGmDashboard } = await import(`${sys}/gm-dashboard.js`);
          const dash = await openGmDashboard("xp");
          const allBtn = await until(() => document.querySelector("#knavery-gm-dashboard .dash-xp-all"), 5000);
          let fired = 0;
          const onChange = () => { fired++; };
          document.querySelector("#knavery-gm-dashboard")?.addEventListener("change", onChange, true);
          allBtn?.click();
          await wait(200 * scale);
          document.querySelector("#knavery-gm-dashboard")?.removeEventListener("change", onChange, true);
          out.selectAll = { fired };
          allBtn?.click();
          await (dash ?? foundry.applications.instances.get("knavery-gm-dashboard"))?.close();

          // Knave 1e's two added ammo: the bare notice.
          const pack = game.packs.get(`${ns}.gear-1e`);
          const index = await pack.getIndex({ fields: ["system.description"] });
          out.notice = ["Sling Stones (20)", "Crossbow Bolts (20)"].map((n) => index.find((e) => e.name === n)?.system?.description ?? null);

          // Plurals.
          out.plural = { one: I.P("KNAVERY.Market.Bought", 1, { name: "Torch" }), many: I.P("KNAVERY.Market.Bought", 5, { name: "Torch" }),
            importOne: game.i18n.format(I.pluralKey("KNAVERY.Import.Done", 1), { n: 1, name: "T" }) };
        } finally {
          ui.notifications.warn = warn;
        }
        return out;
      }, [SYS, TIME_SCALE], { label: "the GM's review #4 checks" });

      // Alice: quick clicks on her knave's HP + and a stack's + all count; a typed AC of -3 is 0.
      a = await writeInPage(alice, async ([ids, scale]) => {
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const until = async (fn, ms) => { const end = Date.now() + ms * scale; let v = fn(); while (!v && Date.now() < end) { await wait(100); v = fn(); } return v; };
        const knave = await until(() => game.actors.get(ids.knave), 5000);
        if (!knave) return { seen: false };
        await knave.sheet.render({ force: true });
        const hpUp = await until(() => knave.sheet.element?.querySelector('[data-action="hpUp"]'), 5000);
        const hp0 = knave.system.hp.value;
        hpUp?.click(); hpUp?.click();
        await until(() => knave.system.hp.value === hp0 + 2, 4000);
        await wait(400 * scale);
        const hp = { from: hp0, to: knave.system.hp.value };
        knave.sheet.changeTab("inventory", "primary");
        const plus = await until(() => knave.sheet.element?.querySelector(`[data-item-id="${ids.torch}"] [data-action="itemAddQty"]`), 5000);
        const torch = knave.items.get(ids.torch);
        plus?.click(); plus?.click();
        await until(() => torch.system.quantity === 4, 4000);
        await wait(400 * scale);
        const qty = torch.system.quantity;
        knave.sheet.changeTab("knave", "primary");
        const acIn = await until(() => knave.sheet.element?.querySelector(".ac-input:not([name])"), 4000);
        if (acIn) { acIn.value = "-3"; acIn.dispatchEvent(new Event("change", { bubbles: true })); }
        await until(() => knave.system.acOverride !== null, 4000);
        await wait(300 * scale);
        const ac = { override: knave.system.acOverride, ac: knave.system.ac };
        await knave.sheet.close();
        return { seen: true, hp, qty, ac };
      }, [g?.ids ?? {}, TIME_SCALE], { label: "Alice's quick clicks and typed AC" });

      // Bob: a hotbar macro's cast from Alice's knave's book is refused; the change-log card never reached him.
      b = await writeInPage(bob, async ([ids, logId, scale]) => {
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const before = game.messages.size;
        const knave = game.actors.get(ids.knave);
        const seen = { knave: !!knave, book: !!knave?.items.get(ids.book), level: knave?.getUserLevel?.(game.user) ?? null };
        const result = await game.knavery.rollItemMacro(ids.knave, ids.book);
        await wait(800 * scale);
        // Core hands every client a whispered message and shows it only to its author and recipients (visible).
        const log = logId ? game.messages.get(logId) : null;
        const shown = logId ? !!document.querySelector(`#chat .message[data-message-id="${logId}"], .chat-log .message[data-message-id="${logId}"]`) : null;
        // What came back, by name: a document or a notification is circular and would not print.
        const what = result == null ? null : (result.constructor?.name ?? typeof result);
        return { result: what, seen, posted: game.messages.size - before, sawLog: logId ? (!!log?.visible || shown) : null };
      }, [g?.ids ?? {}, g?.log?.id ?? null, TIME_SCALE], { label: "Bob's hotbar cast" });
      after = await gm.evaluate(async (ids) => ({ castToday: game.actors.get(ids.knave)?.items.get(ids.book)?.system.castToday ?? null }), g?.ids ?? {});
    } finally {
      restored = await writeInPage(gm, async () => {
        const ns = "base-knavery";
        const keep = globalThis.knProbeR4;
        if (!keep) return true;
        for (const app of [...foundry.applications.instances.values()]) {
          if (app.element?.querySelector?.(".kn-levelup, .kn-sell-price") || app.element?.classList.contains("knavery-importer-dialog")) await app.close();
        }
        for (const [k, v] of Object.entries(keep.rules)) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        await game.settings.set(ns, "change-log", keep.log);
        await game.settings.set("core", "messageMode", keep.mode);
        for (const id of keep.actors) { const x = game.actors.get(id); await x?.sheet?.close(); await x?.delete(); }
        for (const id of keep.items) { const x = game.items.get(id); await x?.sheet?.close(); await x?.delete(); }
        const old = new Set(keep.messages);
        const fresh = game.messages.filter((m) => !old.has(m.id)).map((m) => m.id);
        if (fresh.length) await ChatMessage.deleteDocuments(fresh);
        delete globalThis.knProbeR4;
        return keep.actors.every((id) => !game.actors.has(id)) && keep.items.every((id) => !game.items.has(id));
      }, null, { label: "the review #4 part's cleanup" }).catch(() => false);
    }
    const x = g ?? {};
    ok(x.ic?.mode === "public" && x.ic.posted && x.ic.ic === false && x.ic.whisper === 0,
      "with the chat set to In character, an item's card goes out public, not styled in character (no bubble with the whole card)", JSON.stringify(x.ic ?? null));
    ok(x.levelUp?.windows === 1 && x.levelUp.level === 1 && x.levelUp.warned,
      "Level Up pressed twice opens one window; its Level Up with nothing ticked warns and levels nothing (Random is its own button)", JSON.stringify(x.levelUp ?? null));
    ok(x.sell?.windows === 1 && x.sell.coins === 5 && x.sell.gone && x.sell.sold.filter((v) => v !== null).length === 1,
      "Sell pressed twice opens one window: the item goes once and pays once (5c)", JSON.stringify(x.sell ?? null));
    ok(x.ammo?.shown === x.ammo?.want && x.ammo.options.includes(x.ammo.want) && !x.ammo.options.includes("arrows") && x.ammo.stored === "sling-stones",
      "a bow's Ammo field shows \"Arrows\" and offers names, not keys; typing \"Sling Stones\" stores the kind's key", JSON.stringify(x.ammo ?? null));
    ok(x.mule?.bobIn && x.mule.alice && x.mule.bobOut,
      "Bob made an owner of the knave owns its mule too, and loses it when taken off the knave; Alice keeps it", JSON.stringify(x.mule ?? null));
    ok(x.employer?.selected === x.employer?.gone && x.employer.label === x.employer.want && x.employer.renamed && x.employer.kept === x.employer.gone,
      "a hireling whose knave was deleted shows \"A deleted character\" as its employer, and the GM's rename keeps the link", JSON.stringify(x.employer ?? null));
    ok(x.log?.id && x.log.alice && x.log.gm && !x.log.bob && b?.sawLog === false,
      "a change-log card for Alice's knave is whispered to Alice and the GM, never to Bob, who only observes it", JSON.stringify({ log: x.log, bob: b?.sawLog }));
    ok(b && b.seen?.knave && b.seen.book && b.result === null && b.posted === 0 && after?.castToday === false,
      "Bob's hotbar macro casting from Alice's knave's book is refused: no card, the book not marked cast", JSON.stringify({ b, after, owners: x.mule?.knaveOwners ?? null }));
    ok(x.stack?.rows === 2 && x.stack.counted.join() === "1" && x.stack.uncounted.join() === "2",
      "a Gem counted for XP gets its own row; another uncounted Gem stacks onto the uncounted one", JSON.stringify(x.stack ?? null));
    ok(x.soak?.wounding && x.soak.wounds === 2 && x.soak.hp === 0 && x.soak.lost === 0,
      "a character left at -1 HP takes 2 damage as 2 wounds, HP 0: the -1 adds no wound", JSON.stringify(x.soak ?? null));
    ok(x.career?.result === null && !x.career.has && x.career.warned,
      "a career dropped on an NPC is refused with a warning", JSON.stringify(x.career ?? null));
    ok(a?.seen && a.ac?.override === 0 && a.ac.ac === 0, "Alice's typed AC of -3 becomes 0", JSON.stringify(a?.ac ?? null));
    ok(a?.seen && a.hp?.to === a.hp.from + 2 && a.qty === 4, "two quick clicks on HP + and on a stack's + both count", JSON.stringify({ hp: a?.hp, qty: a?.qty }));
    ok(x.importer?.blank === true && x.importer.named === true, "the table importer's Import waits for a table name", JSON.stringify(x.importer ?? null));
    ok(x.selectAll?.fired > 0, "the XP page's Select all fires a change, so its treasure list follows", JSON.stringify(x.selectAll ?? null));
    const notice = "<p>Not in Knave 1e: this system's addition, priced like the arrows.</p>";
    ok(x.notice?.every((d) => d === notice), "Knave 1e's Sling Stones (20) and Crossbow Bolts (20) carry only the bare notice", JSON.stringify(x.notice ?? null));
    ok(x.plural?.one === "Bought Torch for 1 coin." && x.plural.many === "Bought Torch for 5 coins." && x.plural.importOne === "Imported 1 row into T.",
      "a purchase and an import say \"1 coin\" and \"1 row\", \"5 coins\"", JSON.stringify(x.plural ?? null));
    ok(restored, "the part's actors, items, cards and settings are put back", JSON.stringify({ restored }));
  });

  /* ------------------------------------------------------------------ */
  await section("44. Career items become the shop's items (user, 2026-12-20): a career's count before or after a name (10 candles, Candles x10, Candles (10), Candles, 10) gives a stack of the matching plain gear, by name, by a singular form, through a world item first, or through a kind's word in the language file, but only an item that holds more than one to a slot; 20 arrows a stack to shoot, the kit's quiver still skipped; 30 candles in 3 slots; two careers' candles on two rows, each taken back with its career; a length (50’ rope, 10 ft pole, 10’ chain, 300’ twine) gives the price list's own item on both price lists; Alice's tab in Char Gen Mode the same; Knave 1e's gear table on the 2e price list too, its torches by Torches per slot and merged with the kit's; whole names, one-per-slot items, weapons and made-up counts stay as before; the Guide says so.", async () => {
    let r = null;
    let prep = null;
    let p = null;
    let pAfter = null;
    let restored = false;
    try {
      r = await writeInPage(gm, async ([sys, scale]) => {
        const ns = "base-knavery";
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const R = await import(`${sys}/rules.js`);
        const G = await import(`${sys}/character-generator.js`);
        const keys = await import(`${sys}/keys.js`);
        const AD = await import(`${sys}/documents/actor.js`);
        const ammo = await import(`${sys}/ammo.js`);
        const words = foundry.utils.getProperty(game.i18n.translations, "KNAVERY.ItemWords");
        // Kept for the cleanup, which runs even when the part throws: the rules, the Hacks and the switches the part
        // sets, the language file's item words, the actors, world items, table and chat cards it makes.
        const keep = globalThis.knProbeShopItems = {
          rules: Object.fromEntries(R.RULE_KEYS.map((k) => [k, game.settings.get(ns, k)])),
          other: Object.fromEntries(["ranged-ammo", "torches-per-slot", "rations-per-slot", "allow-player-randomization"]
            .map((k) => [k, game.settings.get(ns, k)])),
          hadWords: words !== undefined, words: words === undefined ? null : foundry.utils.deepClone(words),
          actors: [], items: [], tables: [], messages: game.messages.map((m) => m.id),
        };
        // Before this change a starting item was its whole text or a plain row, with no parser to call: the checks
        // fail, the part does not throw.
        const helpers = typeof G.countedName === "function" && typeof G.measuredName === "function" && typeof keys.kindOfWords === "function";
        const out = { helpers };
        await R.applyRules("2e");
        await game.settings.set(ns, "ranged-ammo", true);
        await game.settings.set(ns, "torches-per-slot", 1);
        await game.settings.set(ns, "rations-per-slot", 1);
        const fields = [`flags.${ns}.key`, `flags.${ns}.kind`];
        const index = { gear: await game.packs.get(`${ns}.gear`).getIndex({ fields }), "gear-1e": await game.packs.get(`${ns}.gear-1e`).getIndex({ fields }) };
        const entryOf = (pack, name, type = "item") => index[pack].find((e) => e.name === name && e.type === type) ?? null;
        const uuidOf = (pack, name) => { const e = entryOf(pack, name); return e ? `Compendium.${ns}.${pack}.Item.${e._id}` : null; };
        out.uuids = { candles: uuidOf("gear", "Candles"), arrows: uuidOf("gear", "Arrows") };
        // A world item that would stand in for the shop's Candles or Arrows (by name or key) changes what they find.
        const standsIn = (name) => game.items.some((i) => i.name.toLowerCase() === name || keys.docKey(i) === name);
        out.clash = { candles: standsIn("candles"), arrows: standsIn("arrows") };
        const row = (i) => ({
          name: i.name, type: i.type, qty: i.system.quantity, bundle: i.system.bundle ?? 1, slots: AD.slotsForItem(i),
          key: keys.docKey(i), kind: i.flags?.[ns]?.kind ?? null, src: i._stats?.compendiumSource ?? null,
        });
        const knave = async (label) => {
          const a = await Actor.create({ name: `Probe Shop ${label}`, type: "character", system: { hp: { value: 4, max: 4 }, level: 1, generationEnabled: true } });
          keep.actors.push(a.id);
          return a;
        };
        // One made-up career granting `entries` (bounded): the rows it gave, found by its mark, never by their place.
        let n = 0;
        const grant = async (actor, entries) => {
          const career = { name: `Probe Trade ${++n}`, type: "career", system: { startingItems: entries } };
          const made = await Promise.race([
            G.addCareer(actor, career, { grantItems: true, knNoLog: true }).then((c) => c, (e) => `threw: ${e?.message ?? e}`),
            wait(15000 * scale).then(() => "timeout"),
          ]);
          if (!made || typeof made === "string") return { done: made ?? "none", rows: [] };
          return { done: "done", id: made.id, rows: actor.items.filter((i) => i.getFlag(ns, "fromCareer") === made.id).map(row) };
        };

        // Counts, on the Knave 2e price list.
        const a = await knave("Counts");
        out.ten = await grant(a, ["10 candles"]);
        out.forms = {};
        for (const f of ["Candles x10", "10x candles", "10 × candles", "Candles (10)", "candles ×10", "Candles×10", "10 Candles", "10 candle", "Candles, 10"]) {
          out.forms[f] = (await grant(a, [f])).rows;
        }
        out.thirty = (await grant(a, ["30 candles"])).rows;

        // 20 arrows, then a Bow and the kit's ammo: still one stack, and the Attack window counts 20.
        const b = await knave("Arrows");
        out.arrows = (await grant(b, ["20 arrows"])).rows;
        const bowDoc = await game.packs.get(`${ns}.gear`).getDocument(entryOf("gear", "Bow", "weapon")?._id ?? "");
        let bow = null;
        if (bowDoc) {
          const data = bowDoc.toObject();
          delete data._id;
          [bow] = await b.createEmbeddedDocuments("Item", [data], { knNoLog: true });
        }
        // The quiver taken: the stack already carried means none is added.
        if (typeof G.addKitAmmo === "function") await G.addKitAmmo(b, { arrows: true });
        out.kit = { stacks: b.items.filter((i) => keys.isKind(i, "arrows")).map(row), count: bow ? (ammo.ammoCount(b, bow)?.n ?? null) : null };

        // A world item first: one carrying the Candles' key wins over the shop's.
        out.worldKey = { skipped: out.clash.candles };
        if (!out.worldKey.skipped) {
          const [w] = await Item.implementation.createDocuments([{
            name: "Probe Bougies", type: "item", img: "icons/svg/light.svg", system: { slots: 1, quantity: 1, bundle: 10 }, flags: { [ns]: { key: "candles" } },
          }]);
          keep.items.push(w.id);
          out.worldKey.rows = (await grant(a, ["10 candles"])).rows;
          await w.delete();
        }

        // World items by a singular form; one that holds one to a slot, a weapon, and a world item named with the count.
        const made = await Item.implementation.createDocuments([
          { name: "Probe Spike", type: "item", system: { slots: 1, quantity: 1, bundle: 10 } },
          { name: "Probe Berry", type: "item", system: { slots: 1, quantity: 1, bundle: 10 } },
          { name: "Probe Vial", type: "item", system: { slots: 1, quantity: 1, bundle: 1 } },
          { name: "Probe Blade", type: "weapon", system: { slots: 1, quantity: 1, damage: "d6", attackType: "melee" } },
          { name: "10 probe tapers", type: "item", system: { slots: 1, quantity: 1, bundle: 1 } },
        ]);
        keep.items.push(...made.map((i) => i.id));
        out.spikes = (await grant(a, ["10 probe spikes"])).rows;
        out.berries = (await grant(a, ["20 probe berries"])).rows;
        out.vials = (await grant(a, ["6 probe vials"])).rows;
        out.blades = (await grant(a, ["2 probe blades"])).rows;
        out.tapers = (await grant(a, ["10 probe tapers"])).rows;
        for (const i of made) await i.delete();

        // A language file's words for candles reach the shop's Candles.
        foundry.utils.setProperty(game.i18n.translations, "KNAVERY.ItemWords.candle", "probebougie|probebougies");
        out.words = (await grant(a, ["10 probebougies"])).rows;
        if (keep.hadWords) foundry.utils.setProperty(game.i18n.translations, "KNAVERY.ItemWords", foundry.utils.deepClone(keep.words));
        else delete game.i18n.translations.KNAVERY.ItemWords;

        // Lengths and the guards, on the Knave 2e price list.
        const c = await knave("Lengths");
        out.len2e = {};
        for (const f of ["50’ rope", "50' rope", "50 feet of rope", "10’ pole", "10 ft pole", "10’ chain", "300’ twine", "20’ probe cord"]) {
          out.len2e[f] = (await grant(c, [f])).rows;
        }
        out.guards = {};
        for (const f of ["Arrows (20)", "Rope (50')", "Pole (10')", "Nails (12)", "Tent (3 man)", "Chalk", "3d6 coins", "10 xylophones", "10 probe traps", "1000 probe beads", "0 candles"]) {
          out.guards[f] = (await grant(c, [f])).rows;
        }

        // Two careers each giving candles: two rows; taking one career back takes only its own.
        const d = await knave("Two Careers");
        const first = await grant(d, ["10 candles"]);
        const second = await grant(d, ["10 candles"]);
        out.two = { first: first.rows, second: second.rows, ids: [first.id ?? null, second.id ?? null] };
        const old = first.id ? d.items.get(first.id) : null;
        if (old) await G.removeCareer(d, old);
        out.two.after = d.items.filter((i) => i.type === "item" && i.name === (first.rows[0]?.name ?? "Candles")).map((i) => i.getFlag(ns, "fromCareer"));

        // The Knave 1e price list, with careers: the 2e Candles and Arrows, and the 1e shop's lengths.
        await game.settings.set(ns, "price-list", "knave1e");
        out.careers1e = R.usesCareers();
        const e = await knave("1e Prices");
        out.p1e = { candles: (await grant(e, ["10 candles"])).rows, arrows: (await grant(e, ["20 arrows"])).rows };
        out.len1e = {};
        for (const f of ["50’ rope", "10’ pole", "10’ chain", "300’ twine"]) out.len1e[f] = (await grant(e, [f])).rows;
        await game.settings.set(ns, "price-list", "knave2e");

        // Knave 1e's dungeoneering table on the Knave 2e price list (a world table standing for it, one row).
        const dungeon = "Dungeoneering Gear (Knave 1e)";
        out.gear = { skipped: !!keys.worldTable(dungeon) };
        if (!out.gear.skipped) {
          await game.settings.set(ns, "starting-kit", "careers-1e-gear");
          const t = await RollTable.create({
            name: dungeon, formula: "1d1", results: [{ type: "text", name: "Candles, 5", range: [1, 1], weight: 1 }], flags: { [ns]: { key: keys.keyOf(dungeon) } },
          });
          keep.tables.push(t.id);
          const draw = async (text) => {
            const res = t.results.find(() => true);
            await t.updateEmbeddedDocuments("TableResult", [{ _id: res.id, name: text }]);
            return (await G.rollKnave1eGear()).items;
          };
          const of = (items, test, plain) => ({
            stacks: items.filter((i) => i.type === "item" && i.name !== plain && test(i)).map((i) => ({ name: i.name, qty: i.system?.quantity, bundle: i.system?.bundle ?? 1 })),
            plain: items.filter((i) => i.name === plain).length,
          });
          const byKey = (k) => (i) => i.flags?.[ns]?.key === k;
          out.gear.candles = of(await draw("Candles, 5"), byKey("candles"), "Candles, 5");
          out.gear.chalk = of(await draw("Chalk, 10"), byKey("chalk"), "Chalk, 10");
          out.gear.rope = of(await draw("Rope, 50ft"), byKey("rope-50"), "Rope, 50ft");
          out.gear.chain = of(await draw("Chain, 10ft"), byKey("chain-10-ft"), "Chain, 10ft");
          // Torches: one a slot leaves the row as it was; five a slot makes Torch ×5, and creation merges the kit's two.
          const torch = (i) => keys.isKind(i, "torch");
          out.gear.torch1 = of(await draw("Torches, 5"), torch, "Torches, 5");
          await game.settings.set(ns, "torches-per-slot", 5);
          const five = await draw("Torches, 5");
          out.gear.torch5 = of(five, torch, "Torches, 5");
          const rolled = five.find((i) => i.type === "item" && i.name !== "Torches, 5" && torch(i));
          const kitDoc = await G.findItemByName("Torch", "item");
          if (rolled && kitDoc) {
            const kit = kitDoc.toObject();
            delete kit._id;
            kit.system.quantity = 2;
            const f = await knave("Torches");
            await f.addItems([kit, rolled], { knNoLog: true });
            out.gear.merged = f.items.filter((i) => torch(i)).map(row);
          }
          await game.settings.set(ns, "torches-per-slot", 1);
          // The Knave 1e price list keeps its own names for the table's words.
          await game.settings.set(ns, "price-list", "knave1e");
          out.gear.p1e = (await draw("Candles, 5")).filter((i) => i.name === "Candle (4 hours)").map((i) => ({ qty: i.system.quantity, bundle: i.system.bundle }));
          await game.settings.set(ns, "price-list", "knave2e");
          await game.settings.set(ns, "starting-kit", "careers");
          await t.delete();
        }

        // The parsers alone.
        out.pure = helpers ? {
          zero: G.countedName("0 candles"), big: G.countedName("1000 candles"), bigBrackets: G.countedName("Candles (1000)"),
          pole: G.countedName("10’ pole"), poleLength: G.measuredName("10’ pole"),
          kinds: ["candles", "Candle", "tallow candles", "bolts", "bolt"].map((w) => keys.kindOfWords(w)),
        } : null;

        // The Guide: the Careers part of the Items page, and the table importer's part of the Rulebook page.
        const guide = await game.packs.get(`${ns}.guide`).getDocuments();
        const guideText = (title, id) => {
          const page = keys.findByKey(guide[0].pages, title);
          const body = page ? new DOMParser().parseFromString(page.text.content, "text/html").body : null;
          let text = "";
          for (let el = body?.querySelector(`h2#${id}`)?.nextElementSibling; el && el.tagName !== "H2"; el = el.nextElementSibling) text += `${el.textContent}\n`;
          return text;
        };
        const items = guideText("Items, Careers and the Marketplace (GM)", "items-careers");
        const tables = guideText("Your Rulebook and the Tables (GM)", "rulebook-the-table-importer");
        out.guide = {
          items: /10 candles/.test(items) && /50’ rope/.test(items) && /Candles, 5/.test(items),
          tables: /Candles x10/.test(tables) && /Per slot/.test(tables) && /Rope \(50 ft\)/.test(tables),
        };
        return out;
      }, [SYS, TIME_SCALE], { label: "the careers' shop items" });

      // Alice's own tab, in Char Gen Mode at level 1: changing a career gives the shop's items there too.
      await SET(gm, "allow-player-randomization", true);
      prep = await writeInPage(gm, async () => {
        const keep = globalThis.knProbeShopItems;
        const A = game.users.getName("Alice");
        const a = await Actor.create({
          name: "Probe Shop Alice", type: "character", ownership: { default: 0, [A.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER },
          system: { hp: { value: 4, max: 4 }, level: 1, generationEnabled: true },
        });
        keep.actors.push(a.id);
        const [old] = await a.createEmbeddedDocuments("Item", [{ name: "Probe Trade Old", type: "career", system: { key: "probe-trade-old" } }], { knNoLog: true });
        return { actor: a.id, old: old.id };
      }, null, { label: "Alice's level-1 knave made" });
      p = await writeInPage(alice, async ([sys, ids, scale]) => {
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        for (let i = 0; i < 50 && !game.actors.get(ids.actor)?.items.get(ids.old); i++) await wait(100 * scale);
        const G = await import(`${sys}/character-generator.js`);
        const a = game.actors.get(ids.actor);
        const old = a?.items.get(ids.old);
        if (!old) return { seen: false };
        const career = { name: "Probe Trade Tally", type: "career", system: { startingItems: ["10 candles", "50’ rope"] } };
        const made = await Promise.race([
          G.replaceCareer(a, old, career).then((x) => x?.id ?? null, (e) => `threw: ${e?.message ?? e}`),
          wait(15000 * scale).then(() => "timeout"),
        ]);
        return { seen: true, made };
      }, [SYS, prep, TIME_SCALE], { label: "Alice's career replaced" });
      pAfter = await gm.evaluate(async ([ids, made, scale]) => {
        const ns = "base-knavery";
        const a = game.actors.get(ids.actor);
        const from = () => a?.items.filter((i) => made && i.getFlag(ns, "fromCareer") === made) ?? [];
        for (let i = 0; i < 50 && from().length < 2; i++) await new Promise((res) => setTimeout(res, 100 * scale));
        return from().map((i) => ({ name: i.name, qty: i.system.quantity }));
      }, [prep, p?.made ?? null, TIME_SCALE]);
    } finally {
      // The rules, Hacks, switches and item words put back; every actor, world item, table and chat card the part made, gone.
      restored = await writeInPage(gm, async ([sys, scale]) => {
        const ns = "base-knavery";
        const keep = globalThis.knProbeShopItems;
        if (!keep) return false;
        const R = await import(`${sys}/rules.js`);
        const settings = { ...keep.rules, ...keep.other };
        for (const [k, v] of Object.entries(settings)) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        if (keep.hadWords) foundry.utils.setProperty(game.i18n.translations, "KNAVERY.ItemWords", keep.words);
        else delete game.i18n.translations.KNAVERY?.ItemWords;
        for (const id of keep.actors) {
          const a = game.actors.get(id);
          await a?.sheet?.close();
          await a?.delete();
        }
        for (const id of keep.items) await game.items.get(id)?.delete();
        for (const id of keep.tables) await game.tables.get(id)?.delete();
        // Twice: a card from the last write may land just after the first sweep.
        for (let i = 0; i < 2; i++) {
          const fresh = game.messages.filter((m) => !keep.messages.includes(m.id)).map((m) => m.id);
          if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
          await new Promise((res) => setTimeout(res, 500 * scale));
        }
        delete globalThis.knProbeShopItems;
        return Object.entries(settings).every(([k, v]) => game.settings.get(ns, k) === v) && R.RULE_KEYS.every((k) => k in settings)
          && keep.actors.every((id) => !game.actors.has(id)) && keep.items.every((id) => !game.items.has(id))
          && keep.tables.every((id) => !game.tables.has(id)) && game.messages.every((m) => keep.messages.includes(m.id))
          && (keep.hadWords || foundry.utils.getProperty(game.i18n.translations, "KNAVERY.ItemWords") === undefined);
      }, [SYS, TIME_SCALE], { label: "the shop items part's cleanup" }).catch(() => false);
    }
    const x = r ?? {};
    const h = x.helpers === true;
    // `rows` is one row with every field of `want`.
    const is = (rows, want) => rows?.length === 1 && Object.entries(want).every(([k, v]) => rows[0][k] === v);
    const candles10 = { name: "Candles", type: "item", qty: 10, slots: 1 };
    const plain = (rows, name) => is(rows, { name, type: "item", qty: 1, slots: 1, src: null });
    const ten = x.ten ?? {};
    ok(h && ten.done === "done" && is(ten.rows, { ...candles10, key: "candles", bundle: 10, kind: "candle" })
      && (x.clash?.candles || ten.rows[0].src === x.uuids?.candles),
      "a career's \"10 candles\" is one row of the shop's Candles ×10, ten to a slot, in one slot (its key, kind and source kept), not a plain \"10 candles\"",
      JSON.stringify({ helpers: x.helpers, ten, want: x.uuids?.candles, clash: x.clash }));
    const forms = Object.entries(x.forms ?? {});
    const badForms = forms.filter(([, rows]) => !is(rows, candles10));
    ok(h && forms.length === 9 && badForms.length === 0,
      "each count form (Candles x10, 10x candles, 10 × candles, Candles (10), candles ×10, Candles×10, 10 Candles, 10 candle, Candles, 10) gives Candles ×10",
      JSON.stringify({ forms: forms.length, bad: badForms }));
    ok(h && is(x.thirty, { name: "Candles", qty: 30, slots: 3 }), "\"30 candles\" is one row of Candles ×30 filling 3 slots", JSON.stringify(x.thirty ?? null));
    ok(h && is(x.arrows, { name: "Arrows", type: "item", key: "arrows", kind: "arrows", qty: 20, slots: 1 })
      && (x.clash?.arrows || x.arrows[0].src === x.uuids?.arrows),
      "\"20 arrows\" is one row of the shop's Arrows ×20 in one slot", JSON.stringify({ arrows: x.arrows ?? null, want: x.uuids?.arrows }));
    ok(h && x.kit?.stacks?.length === 1 && x.kit.stacks[0].qty === 20 && x.kit.count === 20,
      "with a Bow, the kit's quiver is still skipped: one arrows stack of 20, and the Attack window counts 20 to shoot", JSON.stringify(x.kit ?? null));
    ok(h && (x.worldKey?.skipped || is(x.worldKey?.rows, { name: "Probe Bougies", qty: 10, slots: 1 })),
      `a world item carrying the Candles' key wins over the shop's: "10 candles" gives Probe Bougies ×10${x.worldKey?.skipped ? " (skipped: the world has its own Candles)" : ""}`,
      JSON.stringify(x.worldKey ?? null));
    ok(h && is(x.spikes, { name: "Probe Spike", qty: 10, slots: 1 }) && is(x.berries, { name: "Probe Berry", qty: 20, slots: 2 }),
      "world items by a singular form: \"10 probe spikes\" is Probe Spike ×10 in one slot, \"20 probe berries\" Probe Berry ×20 in two",
      JSON.stringify({ spikes: x.spikes ?? null, berries: x.berries ?? null }));
    ok(h && plain(x.vials, "6 probe vials") && plain(x.blades, "2 probe blades") && is(x.tapers, { name: "10 probe tapers", qty: 1 }),
      "a world item holding one to a slot (Probe Vial) and a weapon (Probe Blade) give no stack, the row stays as typed; a world item named \"10 probe tapers\" is found whole",
      JSON.stringify({ vials: x.vials ?? null, blades: x.blades ?? null, tapers: x.tapers ?? null }));
    ok(h && is(x.words, candles10), "a language file's words for candles (\"probebougies\") give the shop's Candles ×10", JSON.stringify(x.words ?? null));
    const len = (rows, name) => is(rows, { name, type: "item", qty: 1 });
    const l2 = x.len2e ?? {};
    ok(h && ["50’ rope", "50' rope", "50 feet of rope"].every((f) => len(l2[f], "Rope (50')")) && ["10’ pole", "10 ft pole"].every((f) => len(l2[f], "Pole (10')"))
      && len(l2["10’ chain"], "Chain (10 ft)") && len(l2["300’ twine"], "Twine (300 ft)") && plain(l2["20’ probe cord"], "20’ probe cord"),
      "on the Knave 2e price list a length gives the shop's item: 50’ rope Rope (50'), 10’ pole and 10 ft pole Pole (10'), 10’ chain Chain (10 ft) (gear, not the armor), 300’ twine Twine (300 ft); a length nothing sells stays as typed",
      JSON.stringify(l2));
    const g = x.guards ?? {};
    ok(h && is(g["Arrows (20)"], { name: "Arrows (20)", qty: 20 }) && ["Rope (50')", "Pole (10')", "Nails (12)", "Tent (3 man)"].every((f) => len(g[f], f))
      && is(g.Chalk, { name: "Chalk", qty: 10, slots: 1 }) && ["3d6 coins", "10 xylophones", "10 probe traps", "1000 probe beads", "0 candles"].every((f) => plain(g[f], f)),
      "whole names are found as before (Arrows (20) ×20, Rope (50'), Pole (10'), Nails (12), Tent (3 man), Chalk ×10); made-up counts, 1000 and 0 stay plain rows as typed",
      JSON.stringify(g));
    const two = x.two ?? {};
    ok(h && is(two.first, candles10) && is(two.second, candles10) && two.ids?.[1] && two.after?.length === 1 && two.after[0] === two.ids[1],
      "two careers each giving 10 candles give two Candles ×10 rows; taking the first back takes only its own", JSON.stringify(two));
    const p1 = x.p1e ?? {};
    ok(h && x.careers1e === true && is(p1.candles, candles10) && is(p1.arrows, { name: "Arrows", key: "arrows", qty: 20, slots: 1 }),
      "on the Knave 1e price list with careers, 10 candles are the Candles ×10 and 20 arrows the Arrows ×20 (the careers table's own bundles)", JSON.stringify(p1));
    const l1 = x.len1e ?? {};
    ok(h && len(l1["50’ rope"], "Rope (50 ft)") && len(l1["10’ pole"], "Pole (10 ft)") && len(l1["10’ chain"], "Chain (10 ft)") && len(l1["300’ twine"], "Twine (300 ft)"),
      "on the Knave 1e price list a length gives its own shop's item: Rope (50 ft), Pole (10 ft), Chain (10 ft), Twine (300 ft)", JSON.stringify(l1));
    ok(h && p?.seen && typeof p.made === "string" && p.made.length === 16 && pAfter?.length === 2
      && pAfter.some((i) => i.name === "Candles" && i.qty === 10) && pAfter.some((i) => i.name === "Rope (50')" && i.qty === 1),
      "Alice changing her level-1 knave's career in Char Gen Mode, on her own tab, gets Candles ×10 and Rope (50')", JSON.stringify({ p, pAfter }));
    const gear = x.gear ?? {};
    const two5 = (o, name, qty) => o?.plain === 0 && o.stacks?.length === 2 && o.stacks.every((i) => i.name === name && i.qty === qty);
    ok(h && (gear.skipped || (two5(gear.candles, "Candles", 5) && two5(gear.chalk, "Chalk", 10) && two5(gear.rope, "Rope (50')", 1) && two5(gear.chain, "Chain (10 ft)", 1))),
      `Knave 1e's gear table on the Knave 2e price list: "Candles, 5" is Candles ×5, "Chalk, 10" Chalk ×10, "Rope, 50ft" Rope (50'), "Chain, 10ft" Chain (10 ft)${gear.skipped ? " (skipped: the world has its own table)" : ""}`,
      JSON.stringify({ candles: gear.candles, chalk: gear.chalk, rope: gear.rope, chain: gear.chain }));
    ok(h && (gear.skipped || (gear.torch1?.plain === 2 && gear.torch1.stacks.length === 0 && two5(gear.torch5, "Torch", 5)
      && is(gear.merged, { name: "Torch", qty: 7, slots: 2 }))),
      "its \"Torches, 5\" stays one row at one torch a slot; at five a slot it is Torch ×5, and with the kit's two torches one Torch ×7 in 2 slots",
      JSON.stringify({ torch1: gear.torch1, torch5: gear.torch5, merged: gear.merged }));
    ok(h && (gear.skipped || (gear.p1e?.length === 2 && gear.p1e.every((i) => i.qty === 5 && i.bundle === 5))),
      "on the Knave 1e price list the table's \"Candles, 5\" is still the Candle (4 hours) ×5, five to a slot", JSON.stringify(gear.p1e ?? null));
    const u = x.pure ?? {};
    ok(h && u.zero === null && u.big === null && u.bigBrackets === null && u.pole === null && u.poleLength?.feet === 10 && u.poleLength.name === "pole"
      && JSON.stringify(u.kinds) === JSON.stringify(["candle", "candle", null, "bolts", null]),
      "no count in \"0 candles\", \"1000 candles\", \"Candles (1000)\" or \"10’ pole\" (a length of 10); only a whole kind word names a kind",
      JSON.stringify(u));
    ok(h && x.guide?.items && x.guide.tables, "the Guide's Careers part and the table importer's part say how counts and lengths become the shop's items", JSON.stringify(x.guide ?? null));
    ok(restored, "the rules, Hacks, switches and item words are put back; every actor, world item, table and chat card the part made is deleted", JSON.stringify({ restored }));
  });

  /* ------------------------------------------------------------------ */
  await section("45. Lit lights shine on tokens (user, 2026-12-20): a character's or NPC's lit torch lights its tokens 40 feet (10 bright), a candle or lantern 20 (5), in daylight, on the GM's and both players' screens, with nothing written to a token; the furthest reach wins, a lantern before a candle; a token's own light wins when it reaches further, and is back when the carried one goes out; Token Config shows and saves only the token's own; metres, yards and squares; a token dropped later shines at once; an unlinked hireling token's own torch shines, also on a page loaded again, and burns out on the hazard die, the card naming the token (the lit torch put out, nothing more taken: lighting used it up, 2026-12-21); a light arriving on an actor arrives unlit; an animal or vehicle never shines and offers no flame; a broken light or a lantern at ×0 gives none, one in a wounded slot still does; the switch in Configure General turns them all off and on; the token class is the system's; the Guide says so.", async () => {
    const ns = "base-knavery";
    let s = null;
    let restored = null;
    // A token's key here: [its scene's id, its id].
    const tok = {};
    const r = {};
    /**
     * What a page draws for each token: the prepared light, the stored one, and whether a light source shines (on the
     * scene it views; null elsewhere). Waits a moment for `want`, a token's key to its dim or to {dim, bright, ...}.
     */
    const look = (page, want = {}) => page.evaluate(async ([tok, want, scale]) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const read = () => Object.fromEntries(Object.entries(tok).map(([k, [sceneId, id]]) => {
        const t = game.scenes.get(sceneId)?.tokens.get(id);
        if (!t) return [k, null];
        const viewed = canvas.ready && canvas.scene?.id === sceneId;
        return [k, {
          dim: t.light.dim, bright: t.light.bright, anim: t.light.animation?.type ?? null,
          color: t.light.color?.css ?? null, stored: t._source.light.dim, shining: viewed ? !!t.object?.light : null,
        }];
      }));
      const fits = (got) => Object.entries(want).every(([k, w]) => {
        const g = got[k];
        const need = typeof w === "number" ? { dim: w } : w;
        return !!g && Object.entries(need).every(([f, v]) => g[f] === v) && (g.shining === null || g.shining === g.dim > 0);
      });
      let got = read();
      for (let i = 0; i < 40 && !fits(got); i++) { await wait(100 * scale); got = read(); }
      return got;
    }, [tok, want, TIME_SCALE]);
    const seen = async (want) => {
      const [g, a, b] = await Promise.all([look(gm, want), look(alice, want), look(bob, want)]);
      return { gm: g, alice: a, bob: b };
    };
    // The page calls below that await a write, a window or a compendium load go through writeInPage (lib.mjs: an
    // evaluate awaiting one can lose it, the collected-promise flake that struck this part once); the reads stay plain.
    // Alice clicks an item's flame on its Inventory row (her own sheet of that actor); waits for the change.
    const toggle = (actorId, itemId) => writeInPage(alice, async ([actorId, itemId, scale]) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const a = game.actors.get(actorId);
      const item = a?.items.get(itemId);
      if (!item) return { clicked: false };
      if (!a.sheet.rendered) await a.sheet.render({ force: true });
      if (a.sheet.tabGroups?.primary !== "inventory") await a.sheet.changeTab("inventory", "primary");
      await wait(400 * scale);
      const before = item.system.lit;
      const btn = a.sheet.element?.querySelector(`.knavery-items-list-row[data-item-id="${itemId}"] [data-action="itemToggleLit"]`);
      btn?.click();
      for (let i = 0; btn && i < 40 && item.system.lit === before; i++) await wait(100 * scale);
      return { clicked: !!btn, lit: item.system.lit };
    }, [actorId, itemId, TIME_SCALE], { timeout: 20000, label: "Alice's flame click" });
    const setItem = (actorId, itemId, data) => writeInPage(gm, async ([a, i, d]) => {
      const item = game.actors.get(a)?.items.get(i);
      await item?.update(d);
      return { lit: item?.system.lit ?? null };
    }, [actorId, itemId, data], { label: "an item's update" });
    // The rail's flame on Alice's sheet of her knave, and the lit mark on the GM's Party page, waited for a moment.
    const railFlame = (want) => writeInPage(alice, async ([id, want, scale]) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const a = game.actors.get(id);
      if (!a.sheet.rendered) await a.sheet.render({ force: true });
      const read = () => !!a.sheet.element?.querySelector(".knavery-rail-light");
      let got = read();
      for (let i = 0; i < 30 && got !== want; i++) { await wait(150 * scale); got = read(); }
      return got;
    }, [s.ids.knave, want, TIME_SCALE], { timeout: 20000, label: "the rail's flame" });
    const partyLit = (want) => writeInPage(gm, async ([sys, id, want, scale]) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      let app = foundry.applications.instances.get("knavery-gm-dashboard");
      if (!app?.rendered) {
        const { openGmDashboard } = await import(`${sys}/gm-dashboard.js`);
        openGmDashboard();
        for (let i = 0; i < 40 && !foundry.applications.instances.get("knavery-gm-dashboard")?.rendered; i++) await wait(100 * scale);
        app = foundry.applications.instances.get("knavery-gm-dashboard");
      }
      if (app?.tabGroups?.primary !== "party") await app?.changeTab("party", "primary");
      const read = () => {
        const row = app?.element?.querySelector(`.dash-party-row[data-actor-id="${id}"]`);
        return row ? !!row.querySelector(".dash-party-light.lit") : null;
      };
      let got = read();
      for (let i = 0; i < 30 && got !== want; i++) { await wait(150 * scale); got = read(); }
      return got;
    }, [SYS, s.ids.knave, want, TIME_SCALE], { timeout: 20000, label: "the Party page's light" });
    try {
      // The setup's and the cleanup's waits outlast the part's own hang guard (SECTION_MS), as their plain evaluates did:
      // a stall is reported as a hang, and the cleanup waits for the setup to finish, as before.
      s = await writeInPage(gm, async ([sys, scale]) => {
        const ns = "base-knavery";
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const TL = await import(`${sys}/token-light.js`).catch(() => null);
        const S = await import(`${sys}/settings.js`);
        const Party = await import(`${sys}/party.js`);
        const cfg = game.settings.settings.get(`${ns}.token-light`);
        // Kept for the cleanup, which runs even when the part throws: the setting, the scene that was active, and the
        // actors, scene, folder, hook and chat cards the part makes.
        const keep = globalThis.knProbeLight = {
          before: game.scenes.active?.id ?? null, value: cfg ? game.settings.get(ns, "token-light") : null,
          actors: [], scenes: [], folders: [], messages: game.messages.map((m) => m.id), hook: null, updates: [],
        };
        const out = {
          live: !!cfg && typeof TL?.burningLight === "function",
          setting: {
            has: !!cfg, default: cfg?.default ?? null, scope: cfg?.scope ?? null,
            general: S.SETTING_GROUPS?.find((g) => g.id === "general")?.keys.includes("token-light") ?? false,
          },
        };
        // Before this change nothing lights a token: the checks fail, and the part waits on no step.
        if (!out.live) return out;
        if (game.settings.get(ns, "token-light") !== true) await game.settings.set(ns, "token-light", true);
        const { OBSERVER, OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
        const A = game.users.getName("Alice");
        const B = game.users.getName("Bob");
        let folder = Party.partyFolder();
        if (!folder) {
          folder = await Folder.implementation.create({ name: "Probe Party", type: "Actor", flags: { [ns]: { party: true } } });
          keep.folders.push(folder.id);
        }
        const make = async (data) => {
          const a = await Actor.implementation.create(data);
          keep.actors.push(a.id);
          return a;
        };
        const knave = await make({
          name: "Probe Light Alice", type: "character", folder: folder.id, ownership: { default: OBSERVER, [A.id]: OWNER },
          prototypeToken: { actorLink: true }, system: { hp: { value: 4, max: 4 } },
        });
        const bobs = await make({
          name: "Probe Light Bob", type: "character", folder: folder.id, ownership: { default: OBSERVER, [B.id]: OWNER },
          prototypeToken: { actorLink: true }, system: { hp: { value: 4, max: 4 } },
        });
        // A hireling in the Party folder whose tokens keep their own copy of its gear (unlinked).
        const hire = await make({
          name: "Probe Light Hireling", type: "npc", folder: folder.id, ownership: { default: OBSERVER, [A.id]: OWNER },
          prototypeToken: { actorLink: false }, system: { role: "hireling", level: 1, hp: { value: 3, max: 3 }, morale: 7, employer: knave.id },
        });
        const person = await make({
          name: "Probe Light Person", type: "npc", ownership: { default: OBSERVER },
          prototypeToken: { actorLink: true }, system: { role: "npc", level: 1, hp: { value: 3, max: 3 } },
        });
        const mule = await make({
          name: "Probe Light Mule", type: "npc", ownership: { default: OBSERVER, [A.id]: OWNER },
          prototypeToken: { actorLink: true }, system: { role: "transport", level: 0, hp: { value: 0, max: 0 }, capacity: 50, employer: knave.id },
        });
        const kind = (k) => ({ [ns]: { kind: k } });
        const made = await knave.createEmbeddedDocuments("Item", [
          // Five: lighting uses one up (lights.js), and Alice lights it three times below.
          { name: "Probe Torch", type: "item", system: { quantity: 5 }, flags: kind("torch") },
          { name: "Probe Candles", type: "item", system: { quantity: 10, bundle: 10 }, flags: kind("candle") },
          { name: "Probe Lantern", type: "item", system: { quantity: 1 }, flags: kind("lantern") },
        ], { knNoLog: true });
        // By name, never by position (8891182).
        const [torch, candles, lantern] = ["Probe Torch", "Probe Candles", "Probe Lantern"].map((n) => made.find((d) => d.name === n));
        // Daylight (darkness 0): the lights show at any time of day (the user's answer). No token vision, so the players
        // see every token.
        const scene = await Scene.implementation.create({
          name: "Probe Light Scene", width: 1000, height: 1000, grid: { size: 100, distance: 5, units: "ft" }, tokenVision: false,
          environment: { darknessLevel: 0 },
        });
        keep.scenes.push(scene.id);
        const at = async (a, x, y) => (await a.getTokenDocument({ x, y })).toObject();
        const placed = await scene.createEmbeddedDocuments("Token", [
          await at(knave, 100, 100), await at(hire, 300, 100), await at(bobs, 500, 100), await at(person, 100, 300), await at(mule, 300, 300),
        ]);
        // Every write to these tokens from here on: lighting writes none.
        keep.hook = Hooks.on("updateToken", (t, change) => {
          if (t.parent?.id === scene.id) keep.updates.push(Object.keys(foundry.utils.flattenObject(change)).join());
        });
        // The players' pages draw the scene only once it is the active one.
        await scene.activate();
        for (let i = 0; i < 60 && !(canvas.ready && canvas.scene?.id === scene.id); i++) await wait(250 * scale);
        out.scene = scene.id;
        out.ids = {
          knave: knave.id, bob: bobs.id, hire: hire.id, person: person.id, mule: mule.id,
          torch: torch.id, candles: candles.id, lantern: lantern.id,
        };
        // Each token by its actor, never by position (8891182).
        const tokOf = (actor) => [scene.id, placed.find((t) => t.actorId === actor.id)?.id ?? null];
        out.tok = { a: tokOf(knave), h: tokOf(hire), b: tokOf(bobs), p: tokOf(person), m: tokOf(mule) };
        return out;
      }, [SYS, TIME_SCALE], { timeout: 600000, label: "part 45's setup" });
      Object.assign(tok, s?.tok ?? {});

      if (s?.live) {
        for (const page of [alice, bob]) {
          await page.waitForFunction((id) => canvas.ready && canvas.scene?.id === id && canvas.tokens.placeables.length >= 5, s.scene, { timeout: T(30000) }).catch(() => {});
        }
        r.start = await seen({ a: 0 });

        // Alice lights them from her sheet: the torch, the candles too, the torch out, the lantern, the candles out, the lantern out.
        r.torch = { click: await toggle(s.ids.knave, s.ids.torch) };
        r.torch.views = await seen({ a: { dim: 40, bright: 10, anim: "torch" } });
        // A picture for the user, no check: the torch in a dark scene on Alice's screen, her windows closed (the next
        // toggle opens her sheet again), then daylight again for the checks that follow.
        await writeInPage(gm, async (id) => { await game.scenes.get(id)?.update({ "environment.darknessLevel": 1 }); return true; }, s.scene, { label: "the dark scene for the picture" }).catch(() => {});
        await writeInPage(alice, async ([tokId, scale]) => {
          for (const app of [...foundry.applications.instances.values()]) if (app.document) await app.close();
          ui.pause?.element?.style.setProperty("visibility", "hidden");
          const t = canvas.tokens.get(tokId);
          if (t) await canvas.animatePan({ x: t.center.x + 150, y: t.center.y + 100, scale: 0.6, duration: 0 });
          await new Promise((res) => setTimeout(res, 2000 * scale));
          return true;
        }, [tok.a[1], TIME_SCALE], { timeout: 20000, label: "Alice's view for the picture" }).catch(() => {});
        await alice.screenshot({ path: `${SHOTS}/token-light-dark.png` }).catch(() => {});
        await alice.evaluate(() => { ui.pause?.element?.style.removeProperty("visibility"); return true; }).catch(() => {});
        await writeInPage(gm, async (id) => { await game.scenes.get(id)?.update({ "environment.darknessLevel": 0 }); return true; }, s.scene, { label: "daylight again" }).catch(() => {});
        r.both = { click: await toggle(s.ids.knave, s.ids.candles) };
        r.both.views = await seen({ a: { dim: 40, anim: "torch" } });
        r.candle = { click: await toggle(s.ids.knave, s.ids.torch) };
        r.candle.views = await seen({ a: { dim: 20, bright: 5, anim: "flame" } });
        r.tie = { click: await toggle(s.ids.knave, s.ids.lantern) };
        r.tie.views = await seen({ a: { dim: 20, bright: 5, anim: null } });
        r.lantern = { click: await toggle(s.ids.knave, s.ids.candles) };
        r.lantern.views = await seen({ a: { dim: 20, anim: null } });
        r.out = { click: await toggle(s.ids.knave, s.ids.lantern) };
        r.out.views = await seen({ a: 0 });
        r.writes = await gm.evaluate((id) => ({
          updates: [...(globalThis.knProbeLight?.updates ?? [])],
          proto: game.actors.get(id)?._source.prototypeToken?.light?.dim ?? null,
        }), s.ids.knave);

        // The token's own light (Token Config): 10 gives way to the torch's 40 and is back after; 60 (blue) wins.
        const own = (light) => writeInPage(gm, async ([sceneId, id, light]) => {
          await game.scenes.get(sceneId)?.tokens.get(id)?.update({ light });
          return true;
        }, [s.scene, tok.a[1], light], { label: "the token's own light" });
        await own({ dim: 10, bright: 5 });
        r.own10 = await seen({ a: { dim: 10, stored: 10 } });
        await toggle(s.ids.knave, s.ids.torch);
        r.ownTorch = await seen({ a: { dim: 40, stored: 10, anim: "torch" } });
        await toggle(s.ids.knave, s.ids.torch);
        r.ownBack = await seen({ a: { dim: 10, bright: 5, stored: 10 } });
        await own({ dim: 60, bright: 20, color: "#0000ff" });
        await toggle(s.ids.knave, s.ids.torch);
        r.ownWins = await seen({ a: { dim: 60, color: "#0000ff" } });
        await own({ dim: 0, bright: 0, color: null });
        r.ownGone = await seen({ a: { dim: 40, stored: 0, anim: "torch" } });

        // Token Config, with the torch burning: it shows the token's own 0, and saving it stores no carried light.
        r.config = await writeInPage(gm, async ([sceneId, id, scale]) => {
          const wait = (ms) => new Promise((res) => setTimeout(res, ms));
          const t = game.scenes.get(sceneId)?.tokens.get(id);
          const app = t?.sheet;
          if (!app) return null;
          await app.render({ force: true });
          await wait(500 * scale);
          const out = { shown: app.element?.querySelector('[name="light.dim"]')?.value ?? null, drawn: t.light.dim };
          try { await app.submit(); out.saved = true; } catch (e) { out.saved = String(e?.message ?? e); }
          await wait(800 * scale);
          if (app.rendered) await app.close();
          out.stored = t._source.light.dim;
          out.after = t.light.dim;
          return out;
        }, [s.scene, tok.a[1], TIME_SCALE], { timeout: 30000, label: "Token Config" });

        // The scene's units, changed by the GM on a scene already in play.
        const grid = (g) => writeInPage(gm, async ([sceneId, g]) => {
          await game.scenes.get(sceneId)?.update({ grid: g });
          return true;
        }, [s.scene, g], { label: "the scene's grid" });
        await grid({ units: "m", distance: 1.5 });
        r.metres = await seen({ a: { dim: 12, bright: 3 } });
        await grid({ units: "yd", distance: 2 });
        r.yards = await seen({ a: { dim: 13.33, bright: 3.33 } });
        await grid({ units: "squares", distance: 1 });
        r.squares = await seen({ a: { dim: 8, bright: 2 } });
        await grid({ units: "ft", distance: 5 });
        r.feet = await seen({ a: { dim: 40, bright: 10 } });

        // A token dropped while the torch burns.
        r.dropped = await writeInPage(gm, async ([sceneId, actorId]) => {
          const a = game.actors.get(actorId);
          const [t] = await game.scenes.get(sceneId).createEmbeddedDocuments("Token", [(await a.getTokenDocument({ x: 700, y: 100 })).toObject()]);
          return { id: t.id, proto: a._source.prototypeToken?.light?.dim ?? null };
        }, [s.scene, s.ids.knave], { label: "a token dropped" });
        tok.d = [s.scene, r.dropped.id];
        r.dropped.views = await seen({ d: { dim: 40, stored: 0 } });
        await writeInPage(gm, async ([sceneId, id]) => { await game.scenes.get(sceneId)?.tokens.get(id)?.delete(); return true; }, tok.d, { label: "the dropped token's delete" });
        delete tok.d;

        // A torch on the unlinked hireling token's own copy of its gear.
        r.hire = await writeInPage(gm, async ([sceneId, id, hireId, ns]) => {
          const t = game.scenes.get(sceneId)?.tokens.get(id);
          const [item] = await t.actor.createEmbeddedDocuments("Item", [
            // At ×0: its last one burning (lights.js), so the burn below leaves no empty row.
            { name: "Probe Torch", type: "item", system: { quantity: 0, lit: true }, flags: { [ns]: { kind: "torch" } } },
          ], { knNoLog: true });
          const arrived = item.system.lit;
          await item.update({ "system.lit": true });
          return {
            arrived, world: game.actors.get(hireId)?.items.size ?? null, token: t.actor.items.size,
            lit: t.actor.items.get(item.id)?.system.lit ?? null,
          };
        }, [s.scene, tok.h[1], s.ids.hire, ns], { label: "the hireling token's torch" });
        r.hire.views = await seen({ h: { dim: 40, anim: "torch" } });

        // Alice's page loaded again draws both lights from the start.
        await alice.reload({ waitUntil: "domcontentloaded", timeout: T(60000) });
        await alice.waitForFunction(() => globalThis.game?.ready === true, null, { timeout: T(90000) });
        await dismissChrome(alice);
        await alice.waitForFunction((id) => canvas.ready && canvas.scene?.id === id, s.scene, { timeout: T(30000) }).catch(() => {});
        r.reload = await look(alice, { a: { dim: 40 }, h: { dim: 40 } });

        // The hazard die's burn, with the knave's lantern lit beside the torch.
        r.burn = await writeInPage(gm, async ([sys, sceneId, ids, hTok, scale]) => {
          const H = await import(`${sys}/hazard.js`);
          const knave = game.actors.get(ids.knave);
          await knave.items.get(ids.lantern)?.update({ "system.lit": true });
          const before = game.messages.map((m) => m.id);
          await H.applyBurn();
          await new Promise((res) => setTimeout(res, 800 * scale));
          const torch = knave.items.get(ids.torch);
          const t = game.scenes.get(sceneId)?.tokens.get(hTok);
          const card = game.messages.find((m) => !before.includes(m.id) && m.content.includes("Probe Light Hireling"));
          return {
            torch: torch ? { qty: torch.system.quantity, lit: torch.system.lit } : null,
            hireTorches: t?.actor?.items.filter((i) => i.name === "Probe Torch").length ?? null,
            card: card ? { scene: card.content.includes("Probe Light Scene"), knave: card.content.includes("Probe Light Alice") } : null,
          };
        }, [SYS, s.scene, s.ids, tok.h[1], TIME_SCALE], { timeout: 30000, label: "the burn" });
        r.burn.views = await seen({ a: { dim: 20, anim: null }, h: 0 });

        // A lit torch made on Bob's knave arrives unlit.
        r.arrive = await writeInPage(gm, async ([id, ns]) => {
          const [item] = await game.actors.get(id).createEmbeddedDocuments("Item", [
            { name: "Probe Torch", type: "item", system: { quantity: 3, lit: true }, flags: { [ns]: { kind: "torch" } } },
          ], { knNoLog: true });
          return { lit: item.system.lit };
        }, [s.ids.bob, ns], { label: "a lit torch made on Bob's knave" });
        await gm.waitForTimeout(T(700));
        r.arrive.views = await seen({ b: 0 });

        // A lantern packed on the mule: arrives unlit, no flame on its row or rail; forced lit, its token stays dark.
        r.mule = await writeInPage(gm, async ([id, ns]) => {
          const [item] = await game.actors.get(id).createEmbeddedDocuments("Item", [
            { name: "Probe Lantern", type: "item", system: { quantity: 1, lit: true }, flags: { [ns]: { kind: "lantern" } } },
          ], { knNoLog: true });
          return { id: item.id, lit: item.system.lit };
        }, [s.ids.mule, ns], { label: "a lantern packed on the mule" });
        const muleSheet = (itemId) => writeInPage(alice, async ([actorId, itemId, scale]) => {
          const a = game.actors.get(actorId);
          if (!a.sheet.rendered) await a.sheet.render({ force: true });
          if (a.sheet.tabGroups?.primary !== "inventory") await a.sheet.changeTab("inventory", "primary");
          await new Promise((res) => setTimeout(res, 600 * scale));
          const el = a.sheet.element;
          return {
            row: !!el?.querySelector(`.knavery-items-list-row[data-item-id="${itemId}"]`),
            toggle: !!el?.querySelector(`.knavery-items-list-row[data-item-id="${itemId}"] [data-action="itemToggleLit"]`),
            flame: !!el?.querySelector(".knavery-rail-light"),
          };
        }, [s.ids.mule, itemId, TIME_SCALE], { timeout: 20000, label: "the mule's sheet" });
        r.muleBefore = await muleSheet(r.mule.id);
        await setItem(s.ids.mule, r.mule.id, { "system.lit": true });
        await gm.waitForTimeout(T(700));
        r.muleViews = await seen({ m: 0 });
        r.muleLit = await muleSheet(r.mule.id);
        r.muleOut = await toggle(s.ids.mule, r.mule.id);
        await writeInPage(alice, (id) => game.actors.get(id)?.sheet?.close(), s.ids.mule, { label: "the mule's sheet closed" });

        // An NPC's lit torch, until the NPC becomes an animal or vehicle.
        await writeInPage(gm, async ([id, ns]) => {
          const [item] = await game.actors.get(id).createEmbeddedDocuments("Item", [
            { name: "Probe Torch", type: "item", system: { quantity: 1 }, flags: { [ns]: { kind: "torch" } } },
          ], { knNoLog: true });
          await item.update({ "system.lit": true });
          return true;
        }, [s.ids.person, ns], { label: "the person's torch" });
        r.person = await seen({ p: { dim: 40, anim: "torch" } });
        await writeInPage(gm, async (id) => { await game.actors.get(id)?.update({ "system.role": "transport" }); return true; }, s.ids.person, { label: "the person made a transport" });
        r.personTransport = await seen({ p: 0 });

        // The knave's lit lantern broken: it goes out (user, 2026-12-21); mended, it stays out until it is lit again (here
        // by a plain write, the set-up's way); then emptied, refilled, and in a wounded slot.
        const brokeOut = await setItem(s.ids.knave, s.ids.lantern, { "system.broken": true });
        r.broken = { lit: brokeOut.lit, views: await seen({ a: 0 }), rail: await railFlame(false), party: await partyLit(false) };
        await setItem(s.ids.knave, s.ids.lantern, { "system.broken": false });
        r.mended = { views: await seen({ a: 0 }), rail: await railFlame(false) };
        await setItem(s.ids.knave, s.ids.lantern, { "system.lit": true });
        r.relit = { views: await seen({ a: { dim: 20, anim: null } }), rail: await railFlame(true), party: await partyLit(true) };
        await setItem(s.ids.knave, s.ids.lantern, { "system.quantity": 0 });
        r.empty = { views: await seen({ a: 0 }), rail: await railFlame(false) };
        await setItem(s.ids.knave, s.ids.lantern, { "system.quantity": 1 });
        r.wounded = await writeInPage(gm, async (ids) => {
          const a = game.actors.get(ids.knave);
          await a.items.get(ids.lantern)?.update({ sort: 9999999 });
          const first = a.slotLayout().get(ids.lantern)?.first ?? null;
          const max = a.system.slotsMax;
          if (first > 1) await a.update({ "system.wounds": max - first + 1 }, { knNoLog: true });
          return { first, max, wounds: a.system.wounds, wounded: a.slotLayout().get(ids.lantern)?.wounded ?? null, lit: a.items.get(ids.lantern)?.system.lit };
        }, s.ids, { label: "the lantern in a wounded slot" });
        r.wounded.views = await seen({ a: { dim: 20, anim: null } });
        await writeInPage(gm, async (id) => { await game.actors.get(id)?.update({ "system.wounds": 0 }, { knNoLog: true }); return true; }, s.ids.knave, { label: "the wounds healed" });

        // The switch: off darkens every screen at once, on lights them again.
        await SET(gm, "token-light", false);
        r.off = await seen({ a: 0 });
        await SET(gm, "token-light", true);
        r.on = await seen({ a: { dim: 20, anim: null } });

        // The token class, and the Guide.
        r.cls = await gm.evaluate(async (sys) => {
          const TL = await import(`${sys}/token-light.js`).catch(() => null);
          return { ours: TL?.checkTokenClass?.() ?? null };
        }, SYS);
        r.cls.bob = await bob.evaluate(() => CONFIG.Token.documentClass?.name ?? null);
        r.guide = await writeInPage(gm, async (sys) => {
          const keys = await import(`${sys}/keys.js`);
          const guide = await game.packs.get("base-knavery.guide").getDocuments();
          const text = (title, id) => {
            const page = keys.findByKey(guide[0].pages, title);
            const body = page ? new DOMParser().parseFromString(page.text.content, "text/html").body : null;
            let out = "";
            for (let el = body?.querySelector(`h2#${id}`)?.nextElementSibling; el && el.tagName !== "H2"; el = el.nextElementSibling) out += `${el.textContent}\n`;
            return out;
          };
          const knave = text("Your Knave (players)", "knave-inventory");
          const settings = text("Settings (GM)", "settings-configure-general");
          const items = text("Items, Careers and the Marketplace (GM)", "items-the-item-sheet");
          const time = text("The Game Master's Dashboard (GM)", "dashboard-time");
          return {
            knave: /40 feet/.test(knave) && /any time of day/.test(knave) && /arrives unlit/.test(knave),
            settings: /Lit lights shine on tokens/.test(settings) && /Prototype Token Overrides/.test(settings),
            items: /40 feet/.test(items) && /token\.light\.dim/.test(items),
            time: /own copy of its gear/.test(time),
          };
        }, SYS, { timeout: 30000, label: "the Guide" });
      }
    } finally {
      // The setting and the scene that was active put back; every actor, scene, folder and chat card the part made, gone.
      for (const page of [alice, bob]) {
        await page.evaluate(() => { for (const app of [...foundry.applications.instances.values()]) if (app.document) app.close(); }).catch(() => {});
      }
      restored = await writeInPage(gm, async (scale) => {
        const ns = "base-knavery";
        const keep = globalThis.knProbeLight;
        if (!keep) return false;
        if (keep.hook !== null) Hooks.off("updateToken", keep.hook);
        if (keep.value !== null && game.settings.get(ns, "token-light") !== keep.value) await game.settings.set(ns, "token-light", keep.value);
        await foundry.applications.instances.get("knavery-gm-dashboard")?.close();
        for (const app of [...foundry.applications.instances.values()]) {
          try { if (app.document) await app.close(); } catch { /* a window that will not close stays */ }
        }
        const before = keep.before ? game.scenes.get(keep.before) : null;
        if (before && !before.active) await before.activate();
        for (const id of keep.scenes) await game.scenes.get(id)?.delete();
        for (const id of keep.actors) await game.actors.get(id)?.delete();
        for (const id of keep.folders) await game.folders.get(id)?.delete();
        // Twice: a card from the last write may land just after the first sweep.
        for (let i = 0; i < 2; i++) {
          const fresh = game.messages.filter((m) => !keep.messages.includes(m.id)).map((m) => m.id);
          if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
          await new Promise((res) => setTimeout(res, 500 * scale));
        }
        delete globalThis.knProbeLight;
        return keep.scenes.every((id) => !game.scenes.has(id)) && keep.actors.every((id) => !game.actors.has(id))
          && keep.folders.every((id) => !game.folders.has(id)) && game.messages.every((m) => keep.messages.includes(m.id))
          && (keep.value === null || game.settings.get(ns, "token-light") === keep.value)
          && (!keep.before || game.scenes.get(keep.before)?.active === true);
      }, TIME_SCALE, { timeout: 600000, label: "part 45's cleanup" }).catch(() => false);
    }
    const live = s?.live === true;
    // A token's light as a page drew it, on all three pages.
    const match = (got, key, need) => {
      const g = got?.[key];
      return !!g && Object.entries(need).every(([f, v]) => g[f] === v) && (g.shining === null || g.shining === g.dim > 0);
    };
    const everywhere = (views, key, need) => ["gm", "alice", "bob"].every((p) => match(views?.[p], key, need));
    const shone = (views, key) => ["gm", "alice", "bob"].every((p) => views?.[p]?.[key]?.shining === true);
    const st = s?.setting ?? {};
    ok(live && st.has && st.default === true && st.scope === "world" && st.general,
      "the world setting \"Lit lights shine on tokens\" exists, on by default, in Configure General", JSON.stringify(st));
    ok(live && everywhere(r.start, "a", { dim: 0 }) && r.torch?.click?.clicked && r.torch.click.lit === true
      && everywhere(r.torch.views, "a", { dim: 40, bright: 10, anim: "torch", color: "#ff9c40", stored: 0 }) && shone(r.torch.views, "a"),
      "Alice lights her knave's torch on its Inventory row: its token shines 40 feet, 10 bright, flickering, in daylight, on the GM's, Alice's and Bob's screens, its stored light still 0",
      JSON.stringify({ start: r.start, torch: r.torch }));
    ok(live && r.both?.click?.lit === true && everywhere(r.both.views, "a", { dim: 40, anim: "torch" })
      && r.candle?.click?.lit === false && everywhere(r.candle.views, "a", { dim: 20, bright: 5, anim: "flame" }),
      "with the candles lit too the torch's 40 feet show; the torch put out, the candles' 20 (5 bright)", JSON.stringify({ both: r.both, candle: r.candle }));
    ok(live && r.tie?.click?.lit === true && everywhere(r.tie.views, "a", { dim: 20, bright: 5, anim: null })
      && r.lantern?.click?.lit === false && everywhere(r.lantern.views, "a", { dim: 20, anim: null }),
      "a lantern lit beside the candles wins their tie (steady, no flicker), and alone shines 20 feet", JSON.stringify({ tie: r.tie, lantern: r.lantern }));
    ok(live && r.out?.click?.lit === false && everywhere(r.out.views, "a", { dim: 0 }) && r.writes?.updates?.length === 0 && r.writes.proto === 0,
      "all put out, the token is dark again on every screen; no token was written meanwhile, and the prototype token keeps no light",
      JSON.stringify({ out: r.out, writes: r.writes }));
    ok(live && everywhere(r.own10, "a", { dim: 10, stored: 10 }) && everywhere(r.ownTorch, "a", { dim: 40, stored: 10, anim: "torch" })
      && everywhere(r.ownBack, "a", { dim: 10, bright: 5, stored: 10 }),
      "a token's own light of 10 gives way to a lit torch's 40, and is back when the torch goes out", JSON.stringify({ own10: r.own10, ownTorch: r.ownTorch, ownBack: r.ownBack }));
    ok(live && everywhere(r.ownWins, "a", { dim: 60, color: "#0000ff" }) && everywhere(r.ownGone, "a", { dim: 40, stored: 0, anim: "torch" }),
      "a token's own light reaching further (60, blue) wins over the torch; cleared, the torch shows again", JSON.stringify({ ownWins: r.ownWins, ownGone: r.ownGone }));
    ok(live && r.config && r.config.shown !== null && Number(r.config.shown) === 0 && r.config.drawn === 40 && r.config.saved === true
      && r.config.stored === 0 && r.config.after === 40,
      "Token Config shows the token's own light (0) while it shines 40 feet, and saving it stores no carried light", JSON.stringify(r.config ?? null));
    ok(live && everywhere(r.metres, "a", { dim: 12, bright: 3 }) && everywhere(r.yards, "a", { dim: 13.33, bright: 3.33 })
      && everywhere(r.squares, "a", { dim: 8, bright: 2 }) && everywhere(r.feet, "a", { dim: 40, bright: 10 }),
      "the reach follows the GM's change of the scene's units: 12 m (3 bright), 13.33 yd, 8 squares where a square is 1 (2 bright), 40 ft again",
      JSON.stringify({ metres: r.metres?.gm?.a, yards: r.yards?.gm?.a, squares: r.squares?.gm?.a, feet: r.feet?.gm?.a, all: { metres: r.metres, squares: r.squares } }));
    ok(live && everywhere(r.dropped?.views, "d", { dim: 40, stored: 0 }) && r.dropped.proto === 0,
      "a token dropped while the torch burns shines 40 feet at once, nothing stored on it or the prototype token", JSON.stringify(r.dropped ?? null));
    ok(live && r.hire?.arrived === false && r.hire.world === 0 && r.hire.token === 1 && r.hire.lit === true && everywhere(r.hire.views, "h", { dim: 40, anim: "torch" }),
      "a torch on an unlinked hireling token's own copy of its gear arrives unlit, the world hireling carries nothing, and lit it shines 40 feet on every screen",
      JSON.stringify(r.hire ?? null));
    ok(live && match(r.reload, "a", { dim: 40 }) && match(r.reload, "h", { dim: 40 }) && r.reload.a.shining === true && r.reload.h.shining === true,
      "Alice's page loaded again draws her knave's linked token and the hireling's unlinked token lit from the start", JSON.stringify(r.reload ?? null));
    ok(live && r.burn?.torch?.qty === 2 && r.burn.torch.lit === false && r.burn.hireTorches === 0 && r.burn.card?.scene && r.burn.card.knave
      && everywhere(r.burn.views, "a", { dim: 20, anim: null }) && everywhere(r.burn.views, "h", { dim: 0 }),
      "the hazard die's burn puts out the knave's lit torch, its stack still 2 (lighting took it; the lit lantern's 20 feet show), and the hireling token's own last torch, whose empty row goes (its token goes dark); the card names the token and its scene",
      JSON.stringify(r.burn ?? null));
    ok(live && r.arrive?.lit === false && everywhere(r.arrive.views, "b", { dim: 0 }),
      "a torch made lit on Bob's knave arrives unlit, and his token stays dark", JSON.stringify(r.arrive ?? null));
    ok(live && r.mule?.lit === false && r.muleBefore?.row && !r.muleBefore.toggle && !r.muleBefore.flame && everywhere(r.muleViews, "m", { dim: 0 })
      && r.muleLit?.toggle && !r.muleLit.flame && r.muleOut?.clicked && r.muleOut.lit === false,
      "a lantern packed on a mule arrives unlit and its row offers no flame; forced lit, the mule's token stays dark with no flame on its rail, and its row only puts it out",
      JSON.stringify({ mule: r.mule, before: r.muleBefore, views: r.muleViews, lit: r.muleLit, out: r.muleOut }));
    ok(live && everywhere(r.person, "p", { dim: 40, anim: "torch" }) && everywhere(r.personTransport, "p", { dim: 0 }),
      "an NPC's lit torch shines 40 feet; once the NPC is an animal or vehicle its token goes dark", JSON.stringify({ person: r.person, transport: r.personTransport }));
    ok(live && r.broken?.lit === false && everywhere(r.broken.views, "a", { dim: 0 }) && r.broken.rail === false && r.broken.party === false
      && everywhere(r.mended?.views, "a", { dim: 0 }) && r.mended.rail === false
      && everywhere(r.relit?.views, "a", { dim: 20 }) && r.relit.rail === true && r.relit.party === true,
      "a lit lantern that breaks goes out: the token goes dark and the rail's flame and the Party page's lit mark go; mended it stays out; lit again, all three are back",
      JSON.stringify({ broken: r.broken, mended: r.mended, relit: r.relit }));
    ok(live && everywhere(r.empty?.views, "a", { dim: 0 }) && r.empty.rail === false && r.wounded?.wounded === true && r.wounded.lit === true
      && everywhere(r.wounded.views, "a", { dim: 20, anim: null }),
      "a lit lantern at ×0 (no lantern) gives none; a lantern in a wounded (Unusable) slot still shines", JSON.stringify({ empty: r.empty, wounded: r.wounded }));
    ok(live && everywhere(r.off, "a", { dim: 0 }) && everywhere(r.on, "a", { dim: 20, anim: null }),
      "the switch off darkens the token on every screen at once; on, it shines again", JSON.stringify({ off: r.off, on: r.on }));
    ok(live && r.cls?.ours === true && r.cls.bob === "KnaveryTokenDocument",
      "the token class is the system's on the GM's and Bob's pages, so no warning at login", JSON.stringify(r.cls ?? null));
    ok(live && r.guide?.knave && r.guide.settings && r.guide.items && r.guide.time,
      "the Guide says how far each light reaches, where the switch is and how players get vision, and that the burn reaches a hireling's token", JSON.stringify(r.guide ?? null));
    ok(live && restored === true, "the setting and the scene that was active are put back; every actor, scene, folder and chat card the part made is deleted", JSON.stringify({ restored }));
  });

  await section("46. Defend rolls (user, 2026-12-20): a switch in Configure Rules as Written, off by default, right after A natural 1 breaks the weapon and outside the edition; on, a steel-blue Defend under Attack on a character's rail, live for its owner, disabled for a reader, its line following the attack rule; the window lists the attackers Alice can see (never her own token, a mule, the dead or a hidden token; a hidden name as Unknown creature), starting on her target, the attacker last faced or the nearest hostile, else the nearest NPC that is not friendly, never a PC or a friendly NPC (with none, Not on the map), each with its own attacks, and Not on the map; no hints, and the buttons in the attacker's words (Attacker has Advantage | Straight Roll | Attacker has Disadvantage, the attacker's advantage the knave's disadvantage, the card saying so); d20 + armor against the book's own number (Knave 2e: the target number 11 + the bonus, reached; Knave 1e: the defense 10 + the bonus, beaten), the exact complement of its own roll in both editions, edges turned round; its damage on the card with Apply, or Roll its damage for the author and the GM; Knave 1e's natural 1 a critical hit with one more die, its natural 20 Wear its weapon for the GM only, once; under Knave 2e (the user's house ruling) a natural 20 Break its weapon and a low total the free maneuver; a weapon's To hit and Damage count; a forged card offers nothing; off, nothing; the Guide says so.", async () => {
    let s = null;
    let restored = null;
    let keepMode = null;
    const r = {};
    /**
     * On each page: a wait, a poll, and a defend card as that page shows it (the chat log's, else the message rendered
     * there; the system's hook binds both), summed up. On Alice's: a defend roll from game.knavery.rollDefend with its d20
     * faces forced (a die's face is ceil((1 - u) × 20)), then the card it posted.
     */
    const helpers = (scale) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const until = async (fn, ms) => {
        const end = Date.now() + ms * scale;
        let v = await fn();
        while (!v && Date.now() < end) { await wait(100); v = await fn(); }
        return v;
      };
      const card = async (id, ms = 1500) => {
        const live = await until(() => document.querySelector(`#chat .chat-message[data-message-id="${id}"] .knavery-roll-card`), ms);
        if (live) return live;
        const m = game.messages.get(id);
        return m ? (await m.renderHTML()).querySelector(".knavery-roll-card") : null;
      };
      const sum = async (id) => {
        const m = game.messages.get(id);
        const c = m ? await card(id) : null;
        const q = (sel) => c?.querySelector(sel) ?? null;
        return {
          id, card: !!c, title: q(".card-title h3")?.textContent.trim() ?? "", edge: q(".card-edge")?.textContent.trim() ?? "",
          formula: q(".dice-formula")?.textContent.trim() ?? "", result: q(".card-result")?.textContent.replace(/\s+/g, " ").trim() ?? "",
          damage: q(".card-damage .dice-formula")?.textContent.trim() ?? null, apply: q("[data-kn-apply]")?.dataset.targets ?? null,
          rollBtn: !!q("[data-kn-defend-damage]"), crit: !!q(".card-note.crit"), wearArmor: q("[data-kn-wear]")?.dataset.knWear ?? null,
          wearWeapon: !!q("[data-kn-wear-weapon]"), breakWeapon: !!q("[data-kn-break-weapon]"), weaponNote: !!q(".kn-defend-weapon-note"),
          natural20: !!q(".kn-defend-natural"), maneuver: !!q(".kn-defend-maneuver"),
          maneuverText: q(".kn-defend-maneuver")?.textContent.trim() ?? "",
          flags: m?.getFlag("base-knavery", "defend") ?? null,
        };
      };
      const newDefend = (before) => game.messages.contents.findLast((x) => !before.has(x.id) && x.getFlag("base-knavery", "defend"));
      const roll = async (actorId, preset, faces = []) => {
        const before = new Set(game.messages.map((m) => m.id));
        const real = CONFIG.Dice.randomUniform;
        const seq = faces.map((f) => (20.5 - f) / 20);
        let i = 0;
        CONFIG.Dice.randomUniform = () => (i < seq.length ? seq[i++] : real());
        let res = null;
        let error = null;
        try { res = await game.knavery.rollDefend(game.actors.get(actorId), preset); } catch (e) { error = String(e?.message ?? e); } finally {
          CONFIG.Dice.randomUniform = real;
        }
        const m = await until(() => newDefend(before), 5000);
        return { returned: !!res, error, ...(m ? await sum(m.id) : { id: null }) };
      };
      globalThis.knDefend = { wait, until, card, sum, roll, newDefend };
    };
    const settle = (page, key, value) => page.waitForFunction(([k, v]) => game.settings.get("base-knavery", k) === v, [key, value], { timeout: T(10000) })
      .then(() => true, () => false);
    const setAll = async (key, value) => {
      await SET(gm, key, value);
      await Promise.all([settle(alice, key, value), settle(bob, key, value)]);
    };
    const edition = async (e) => {
      await writeInPage(gm, async ([sys, e]) => (await import(`${sys}/rules.js`)).applyRules(e), [SYS, e], { label: "the edition applied" });
      await Promise.all([settle(alice, "attack-rule", `knave${e}`), settle(alice, "advantage-mode", e === "1e" ? "2d20" : "raw")]);
    };
    const roll = (preset, faces = []) => writeInPage(alice, ([id, p, f]) => globalThis.knDefend.roll(id, p, f), [s.ids.knave, preset, faces], { label: "Alice's defend roll" });
    const view = (page, id) => writeInPage(page, async (id) => {
      await globalThis.knDefend.until(() => game.messages.has(id), 8000);
      return globalThis.knDefend.sum(id);
    }, id, { label: "a defend card read" });
    const spear = (extra = {}) => ({ attackerId: s.tok.goblin, attackId: s.ids.spear, edge: "normal", rollDamage: false, ...extra });
    const setSpear = (data) => writeInPage(gm, async ([a, i, d]) => {
      await game.actors.get(a)?.items.get(i)?.update(d, { knNoLog: true });
      return true;
    }, [s.ids.goblin, s.ids.spear, data], { label: "the goblin's spear updated" });
    // Roll its damage pressed on a defend card: the damage card it posts.
    const press = (page, msgId) => writeInPage(page, async (msgId) => {
      const K = globalThis.knDefend;
      await K.until(() => game.messages.has(msgId), 8000);
      const before = new Set(game.messages.map((m) => m.id));
      const btn = (await K.card(msgId))?.querySelector("[data-kn-defend-damage]");
      btn?.click();
      const m = btn ? await K.until(() => game.messages.contents.findLast((x) => !before.has(x.id) && x.getFlag("base-knavery", "damage")), 6000) : null;
      const c = m ? await K.card(m.id) : null;
      return m ? {
        title: c?.querySelector(".card-title h3")?.textContent.trim() ?? "", total: m.getFlag("base-knavery", "damage")?.total ?? null,
        formula: c?.querySelector(".dice-formula")?.textContent.trim() ?? "", apply: c?.querySelector("[data-kn-apply]")?.dataset.targets ?? null,
      } : { pressed: !!btn };
    }, msgId, { label: "Roll its damage pressed" });
    // Alice's sheet of her knave: its rail's Defend, waited for until it is there (or gone) with that line.
    const rail = (has, tip = null) => writeInPage(alice, async ([id, has, tip]) => {
      const K = globalThis.knDefend;
      const a = game.actors.get(id);
      if (!a.sheet.rendered) await a.sheet.render({ force: true });
      const find = () => a.sheet.element?.querySelector(".knavery-rail-defend") ?? null;
      await K.until(() => !!find() === has && (tip === null || find()?.dataset.tooltipText === tip), 6000);
      const btn = find();
      if (!btn) return { has: false };
      const icon = btn.querySelector("i");
      // The token's colour as the sheet resolves it, light or dark.
      const dot = document.createElement("span");
      dot.style.color = "var(--kn-defend)";
      btn.append(dot);
      const token = getComputedStyle(dot).color;
      dot.remove();
      const attack = a.sheet.element.querySelector(".knavery-rail-attack i");
      return {
        has: true, afterAttack: btn.previousElementSibling?.classList.contains("knavery-rail-attack") ?? false,
        shield: !!icon?.classList.contains("fa-shield-halved"), disabled: btn.disabled, tip: btn.dataset.tooltipText ?? "",
        color: icon ? getComputedStyle(icon).color : null, token, attackColor: attack ? getComputedStyle(attack).color : null,
      };
    }, [s.ids.knave, has, tip], { label: "the rail's Defend on Alice's sheet" });
    try {
      s = await writeInPage(gm, async ([sys, scale]) => {
        const ns = "base-knavery";
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const D = await import(`${sys}/defend.js`).catch(() => null);
        const R = await import(`${sys}/rules.js`);
        const S = await import(`${sys}/settings.js`);
        const cfg = game.settings.settings.get(`${ns}.defend-roll`);
        const keys = [...R.RULE_KEYS, "defend-roll", "weapon-breaks-on-1", "weapon-mods", "roll-damage-default", "dex-ac", "dex-ranged"]
          .filter((k) => game.settings.settings.has(`${ns}.${k}`));
        // Kept for the cleanup, which runs even when the part throws: the settings, the scene that was active, and the
        // actors, scene and chat cards the part makes.
        const keep = globalThis.knProbeDefend = {
          before: game.scenes.active?.id ?? null, settings: Object.fromEntries(keys.map((k) => [k, game.settings.get(ns, k)])),
          actors: [], scenes: [], messages: game.messages.map((m) => m.id),
        };
        const hacks = S.SETTING_GROUPS?.find((g) => g.id === "hacks")?.keys ?? [];
        const out = {
          live: !!cfg && typeof D?.openDefend === "function" && typeof D?.defendOutcome === "function" && typeof game.knavery?.rollDefend === "function",
          setting: {
            has: !!cfg, default: cfg?.default ?? null, scope: cfg?.scope ?? null, boolean: cfg?.type === Boolean, inRules: R.RULE_KEYS.includes("defend-roll"),
            after: hacks.includes("defend-roll") && hacks.indexOf("defend-roll") === hacks.indexOf("weapon-breaks-on-1") + 1,
            hint: game.i18n.localize("KNAVERY.Settings.DefendRollHint"),
          },
        };
        // Before this change there is no switch: the checks fail, and the part waits on no step.
        if (!out.live) return out;
        // A Knave 2e world to start; the switch off, then on: the world's edition reads the same either way.
        await R.applyRules("2e");
        await game.settings.set(ns, "defend-roll", false);
        const e0 = R.currentRules();
        await game.settings.set(ns, "defend-roll", true);
        out.setting.edition = [e0, R.currentRules()];
        for (const [k, v] of [["weapon-breaks-on-1", true], ["weapon-mods", false], ["roll-damage-default", false], ["dex-ac", false], ["dex-ranged", false]]) {
          if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        }
        const { NONE, OBSERVER, OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
        const { HOSTILE, NEUTRAL, FRIENDLY } = CONST.TOKEN_DISPOSITIONS;
        const M = CONST.TOKEN_DISPLAY_MODES;
        const A = game.users.getName("Alice");
        const B = game.users.getName("Bob");
        const make = async (data, items = []) => {
          const a = await Actor.implementation.create({ prototypeToken: { actorLink: true }, ...data });
          keep.actors.push(a.id);
          if (items.length) await a.createEmbeddedDocuments("Item", items, { knNoLog: true });
          return a;
        };
        const monster = (name, level, hp = level * 3) => ({ name, type: "npc", ownership: { default: NONE }, system: { role: "monster", level, hp: { value: hp, max: Math.max(hp, 3) } } });
        // Alice's knave: AC 13 (2 armor points), so d20 + 2 under Knave 2e and d20 + 3 under Knave 1e.
        const knave = await make({
          name: "Probe Defend Knave", type: "character", ownership: { default: OBSERVER, [A.id]: OWNER }, system: { hp: { value: 8, max: 8 } },
        }, [{ name: "Probe Defend Mail", type: "armor", system: { armorType: "mail", points: 2, equipped: true } }]);
        const bobs = await make({ name: "Probe Defend Bob", type: "character", ownership: { default: OBSERVER, [B.id]: OWNER }, system: { hp: { value: 4, max: 4 } } });
        // A level 2 goblin with a spear and a sling: its bonus is 2, so Beat 12.
        const goblin = await make(monster("Probe Defend Goblin", 2), [
          { name: "Probe Defend Spear", type: "weapon", system: { damage: "d6", attackType: "melee", hands: 1, equipped: true } },
          { name: "Probe Defend Sling", type: "weapon", system: { damage: "d4", attackType: "ranged", hands: 1, equipped: true } },
        ]);
        const shade = await make(monster("Probe Defend Shade", 1));
        const lurker = await make(monster("Probe Defend Lurker", 1));
        const corpse = await make(monster("Probe Defend Corpse", 1, 0));
        const person = await make({ name: "Probe Defend Person", type: "npc", ownership: { default: NONE }, system: { role: "npc", level: 1, hp: { value: 3, max: 3 } } });
        const mule = await make({ name: "Probe Defend Mule", type: "npc", ownership: { default: OBSERVER }, system: { role: "transport", level: 0, hp: { value: 0, max: 0 }, capacity: 50 } });
        // No token vision, so the players see every token the GM has not hidden. From the knave: the person and Bob's knave
        // 100 away, the mule 141, the goblin 200, the hidden lurker 283, the shade (its name hidden) and the corpse 300.
        const scene = await Scene.implementation.create({
          name: "Probe Defend Scene", width: 1200, height: 1000, grid: { size: 100, distance: 5, units: "ft" }, tokenVision: false,
          environment: { darknessLevel: 0 },
        });
        keep.scenes.push(scene.id);
        const at = async (a, x, y, extra) => (await a.getTokenDocument({ x, y, ...extra })).toObject();
        const placed = await scene.createEmbeddedDocuments("Token", [
          await at(knave, 100, 100, { disposition: FRIENDLY }),
          await at(person, 200, 100, { disposition: NEUTRAL, displayName: M.HOVER }),
          await at(bobs, 100, 200, { disposition: FRIENDLY, displayName: M.HOVER }),
          await at(mule, 200, 200, { disposition: FRIENDLY, displayName: M.HOVER }),
          await at(goblin, 300, 100, { disposition: HOSTILE, displayName: M.HOVER }),
          await at(lurker, 300, 300, { disposition: HOSTILE, displayName: M.HOVER, hidden: true }),
          await at(shade, 100, 400, { disposition: HOSTILE, displayName: M.NONE }),
          await at(corpse, 400, 100, { disposition: HOSTILE, displayName: M.HOVER }),
        ]);
        // The players' pages draw the scene only once it is the active one.
        await scene.activate();
        for (let i = 0; i < 60 && !(canvas.ready && canvas.scene?.id === scene.id); i++) await wait(250 * scale);
        const spearItem = goblin.items.getName("Probe Defend Spear");
        out.scene = scene.id;
        out.ids = { knave: knave.id, bob: bobs.id, goblin: goblin.id, spear: spearItem?.id ?? null };
        out.uuids = { knave: knave.uuid };
        // Each token by its actor, never by position (8891182).
        const tokOf = (actor) => placed.find((t) => t.actorId === actor.id)?.id ?? null;
        out.tok = {
          knave: tokOf(knave), person: tokOf(person), bob: tokOf(bobs), mule: tokOf(mule), goblin: tokOf(goblin),
          lurker: tokOf(lurker), shade: tokOf(shade), corpse: tokOf(corpse),
        };
        out.ac = knave.system.ac;
        return out;
      }, [SYS, TIME_SCALE], { label: "part 46's setup" });

      if (s?.live) {
        for (const page of [alice, bob]) {
          await page.waitForFunction(([id, toks]) => canvas.ready && canvas.scene?.id === id && toks.every((t) => canvas.tokens.get(t)),
            [s.scene, [s.tok.goblin, s.tok.shade, s.tok.person, s.tok.bob, s.tok.knave]], { timeout: T(30000) }).catch(() => {});
        }
        for (const page of [gm, alice, bob]) await page.evaluate(helpers, TIME_SCALE);
        await Promise.all([settle(alice, "defend-roll", true), settle(bob, "defend-roll", true), settle(alice, "attack-rule", "knave2e")]);
        keepMode = await alice.evaluate(() => game.settings.get("core", "messageMode"));
        await writeInPage(alice, async () => {
          await game.settings.set("core", "messageMode", "public");
          canvas.tokens.setTargets([], { mode: "replace" });
        }, null, { label: "Alice's chat mode public" });
        r.tips = await alice.evaluate(() => ({ e2: game.i18n.localize("KNAVERY.DefendTip"), e1: game.i18n.localize("KNAVERY.DefendTip1e") }));

        // B. The rail: Defend under Attack, steel blue; the GM's switch takes it away and brings it back; the attack rule
        // changes its line.
        r.rail = await rail(true, r.tips.e2);
        await setAll("defend-roll", false);
        r.railOff = await rail(false);
        await setAll("defend-roll", true);
        r.railOn = await rail(true);
        await setAll("attack-rule", "knave1e");
        r.rail1e = await rail(true, r.tips.e1);
        await setAll("attack-rule", "knave2e");
        r.rail2e = await rail(true, r.tips.e2);

        // C. Bob reads Alice's knave: Defend disabled, and the API gives him nothing.
        r.bob = await writeInPage(bob, async (id) => {
          const K = globalThis.knDefend;
          const a = game.actors.get(id);
          await a.sheet.render({ force: true });
          const btn = await K.until(() => a.sheet.element?.querySelector(".knavery-rail-defend"), 6000);
          const res = typeof game.knavery?.rollDefend === "function" ? await game.knavery.rollDefend(a) : "missing";
          await K.wait(500);
          const out = { has: !!btn, disabled: btn?.disabled ?? null, returned: res ?? null, window: !!document.querySelector(".knavery-defend-prompt") };
          await a.sheet.close();
          return out;
        }, s.ids.knave, { label: "Bob's view of Alice's Defend" });

        // V. Where the window starts with no target and no attacker faced yet (user, 2026-12-20): never a player's knave
        // or a friendly NPC. The goblin, the shade and the person made friendly: Not on the map; the person neutral
        // again: the person. Then the goblin and the shade hostile again.
        const dispose = async (changes) => {
          await writeInPage(gm, async ([sceneId, ch]) => {
            await game.scenes.get(sceneId)?.updateEmbeddedDocuments("Token", ch.map(([_id, disposition]) => ({ _id, disposition })));
            return true;
          }, [s.scene, changes], { label: "the tokens' dispositions set" });
          await alice.waitForFunction((ch) => ch.every(([id, d]) => canvas.tokens.get(id)?.document.disposition === d), changes, { timeout: T(8000) }).catch(() => {});
        };
        const startsOn = (target = null) => writeInPage(alice, async ([id, target]) => {
          const K = globalThis.knDefend;
          const a = game.actors.get(id);
          canvas.tokens.setTargets(target ? [target] : [], { mode: "replace" });
          if (!a.sheet.rendered) await a.sheet.render({ force: true });
          await K.until(() => !document.querySelector(".knavery-defend-prompt"), 4000);
          (await K.until(() => a.sheet.element?.querySelector(".knavery-rail-defend"), 6000))?.click();
          const dlg = await K.until(() => document.querySelector(".knavery-defend-prompt"), 6000);
          const out = { value: dlg?.querySelector('select[name="attacker"]')?.value ?? null, manual: dlg?.querySelector(".kn-defend-manual")?.hidden === false };
          await [...foundry.applications.instances.values()].find((x) => x.element === dlg)?.close();
          await K.until(() => !document.querySelector(".knavery-defend-prompt"), 4000);
          canvas.tokens.setTargets([], { mode: "replace" });
          return out;
        }, [s.ids.knave, target], { label: "where Alice's Defend window starts" });
        const DISP = { HOSTILE: -1, NEUTRAL: 0, FRIENDLY: 1 };
        await dispose([[s.tok.goblin, DISP.FRIENDLY], [s.tok.shade, DISP.FRIENDLY], [s.tok.person, DISP.FRIENDLY]]);
        r.startNone = await startsOn();
        // Bob's knave targeted (to heal it, say) is no start either.
        r.startBob = await startsOn(s.tok.bob);
        await dispose([[s.tok.person, DISP.NEUTRAL]]);
        r.startNeutral = await startsOn();
        await dispose([[s.tok.goblin, DISP.HOSTILE], [s.tok.shade, DISP.HOSTILE]]);

        // D and E. Alice's Defend opens the window: what it lists, each attacker's own attacks, then a roll from it.
        r.win = await writeInPage(alice, async ([id, tok]) => {
          const K = globalThis.knDefend;
          const a = game.actors.get(id);
          if (!a.sheet.rendered) await a.sheet.render({ force: true });
          const btn = await K.until(() => a.sheet.element?.querySelector(".knavery-rail-defend"), 6000);
          btn?.click();
          const dlg = await K.until(() => document.querySelector(".knavery-defend-prompt"), 6000);
          if (!dlg) return { open: false };
          const form = dlg.querySelector("form") ?? dlg;
          const select = form.querySelector('select[name="attacker"]');
          const box = form.querySelector('input[name="hidePcs"]');
          const opts = () => [...select.options].map((o) => ({ value: o.value, text: o.textContent.trim(), off: o.hidden || o.disabled }));
          const rows = () => [...form.querySelectorAll('.kn-defend-attack-list input[name="defendAttack"]')]
            .map((i) => ({ value: i.value, checked: i.checked, text: i.closest("label")?.textContent.replace(/\s+/g, " ").trim() ?? "" }));
          const beat = () => form.querySelector(".kn-defend-beat")?.textContent.trim() ?? "";
          const change = (el, type = "change") => el?.dispatchEvent(new Event(type, { bubbles: true }));
          const pick = (v) => { select.value = v; change(select); };
          const tick = (name) => {
            const i = [...form.querySelectorAll('input[name="defendAttack"]')].find((x) => x.closest("label")?.textContent.includes(name));
            if (i) { i.checked = true; change(i); }
            return !!i;
          };
          const out = {
            open: true, title: dlg.querySelector(".window-title")?.textContent.trim() ?? "", you: form.querySelector(".kn-defend-you")?.textContent.trim() ?? "",
            start: {
              value: select.value, opts: opts(), rows: rows(), beat: beat(), box: box?.checked ?? null,
              manualHidden: form.querySelector(".kn-defend-manual")?.hidden ?? null,
            },
            leak: /Probe Defend (Shade|Lurker|Corpse|Mule)/.test(dlg.innerHTML),
            // The buttons in the attacker's words, in the user's order, their tooltips by the GM's paradigm (2e: ±5).
            footer: [...dlg.querySelectorAll("footer button")].map((b) => ({ action: b.dataset.action, text: b.textContent.replace(b.querySelector(".kn-edge-sub")?.textContent ?? "", "").trim(), tip: b.dataset.tooltip ?? "", sub: b.querySelector(".kn-edge-sub")?.textContent.trim() ?? "" })),
            damage: !!form.querySelector(".kn-defend-damage input[name='rollDamage']"),
            hints: /Turn its modifiers|If the attacker would have/.test(dlg.textContent),
          };
          pick(tok.shade);
          out.shade = { rows: rows(), beat: beat(), other: form.querySelector(".kn-defend-other")?.hidden === false };
          pick("manual");
          const level = form.querySelector('input[name="manualLevel"]');
          if (level) { level.value = "3"; change(level, "input"); }
          out.manual = {
            shown: form.querySelector(".kn-defend-manual")?.hidden === false, attacksHidden: form.querySelector(".kn-defend-attacks")?.hidden === true, beat: beat(),
            subs: [...dlg.querySelectorAll("footer button")].map((b) => b.querySelector(".kn-edge-sub")?.textContent.trim() ?? ""),
          };
          if (box) { box.checked = false; change(box); }
          out.bobShown = opts().find((o) => o.value === tok.bob)?.off === false;
          pick(tok.bob);
          out.bobRows = rows();
          if (box) { box.checked = true; change(box); }
          out.fallback = { value: select.value, rows: rows().length };
          pick(tok.goblin);
          out.sling = tick("Probe Defend Sling") ? beat() : null;
          tick("Probe Defend Spear");
          // Knave 2e: a natural 11 + 2 = 13 beats 12.
          const before = new Set(game.messages.map((m) => m.id));
          const real = CONFIG.Dice.randomUniform;
          CONFIG.Dice.randomUniform = () => (20.5 - 11) / 20;
          let m = null;
          try {
            dlg.querySelector('footer button[data-action="normal"]')?.click();
            m = await K.until(() => K.newDefend(before), 8000);
          } finally { CONFIG.Dice.randomUniform = real; }
          out.e1 = m ? await K.sum(m.id) : null;
          await K.until(() => !document.querySelector(".knavery-defend-prompt"), 4000);
          return out;
        }, [s.ids.knave, s.tok], { label: "Alice's Defend window" });

        // T. Alice's one target is where the window starts, and stays her target; then the attacker she last faced.
        r.target = await writeInPage(alice, async ([id, tok]) => {
          const K = globalThis.knDefend;
          const a = game.actors.get(id);
          const open = async () => {
            await K.until(() => !document.querySelector(".knavery-defend-prompt"), 4000);
            a.sheet.element?.querySelector(".knavery-rail-defend")?.click();
            return K.until(() => document.querySelector(".knavery-defend-prompt"), 6000);
          };
          canvas.tokens.setTargets([tok.person], { mode: "replace" });
          let dlg = await open();
          const chosen = dlg?.querySelector('select[name="attacker"]')?.value ?? null;
          const before = new Set(game.messages.map((m) => m.id));
          const real = CONFIG.Dice.randomUniform;
          CONFIG.Dice.randomUniform = () => (20.5 - 15) / 20;
          let m = null;
          try {
            dlg?.querySelector('footer button[data-action="normal"]')?.click();
            m = await K.until(() => K.newDefend(before), 8000);
          } finally { CONFIG.Dice.randomUniform = real; }
          const after = [...game.user.targets].map((t) => t.id);
          canvas.tokens.setTargets([], { mode: "replace" });
          dlg = await open();
          const last = dlg?.querySelector('select[name="attacker"]')?.value ?? null;
          await [...foundry.applications.instances.values()].find((x) => x.element?.classList.contains("knavery-defend-prompt"))?.close();
          await K.until(() => !document.querySelector(".knavery-defend-prompt"), 4000);
          return { chosen, card: m ? await K.sum(m.id) : null, after, last };
        }, [s.ids.knave, s.tok], { label: "the window on Alice's target" });

        // W. The attacker's edges from the window, Knave 2e (±5): the roll stays d20 + 2 and the target number moves
        // (user, 2026-12-22). Attacker has Advantage raises it to 18: a natural 15 + 2 = 17 falls short, the attack
        // hits. Attacker has Disadvantage lowers it to 8: a natural 5 + 2 = 7 falls short too.
        r.edges = await writeInPage(alice, async ([id, tok, spearId]) => {
          const K = globalThis.knDefend;
          const a = game.actors.get(id);
          const once = async (action, face) => {
            await K.until(() => !document.querySelector(".knavery-defend-prompt"), 4000);
            a.sheet.element?.querySelector(".knavery-rail-defend")?.click();
            const dlg = await K.until(() => document.querySelector(".knavery-defend-prompt"), 6000);
            const form = dlg?.querySelector("form") ?? dlg;
            const select = form?.querySelector('select[name="attacker"]');
            if (select) { select.value = tok.goblin; select.dispatchEvent(new Event("change", { bubbles: true })); }
            const spear = form?.querySelector(`input[name="defendAttack"][value="${spearId}"]`);
            if (spear) { spear.checked = true; spear.dispatchEvent(new Event("change", { bubbles: true })); }
            const before = new Set(game.messages.map((m) => m.id));
            const real = CONFIG.Dice.randomUniform;
            CONFIG.Dice.randomUniform = () => (20.5 - face) / 20;
            let m = null;
            try {
              dlg?.querySelector(`footer button[data-action="${action}"]`)?.click();
              m = await K.until(() => K.newDefend(before), 8000);
            } finally { CONFIG.Dice.randomUniform = real; }
            await K.until(() => !document.querySelector(".knavery-defend-prompt"), 4000);
            return m ? K.sum(m.id) : null;
          };
          return { adv: await once("attackerAdvantage", 15), dis: await once("attackerDisadvantage", 5) };
        }, [s.ids.knave, s.tok, s.ids.spear], { label: "the attacker's edges from the window" });

        // W2. Roll with an ability (user, 2026-12-22): the window hides the attack, way and damage rows, shows Its
        // level prefilled from the attacker, and the live line reads 11 + the level.
        r.abWindow = await writeInPage(alice, async ([id, tok]) => {
          const K = globalThis.knDefend;
          const a = game.actors.get(id);
          await K.until(() => !document.querySelector(".knavery-defend-prompt"), 4000);
          a.sheet.element?.querySelector(".knavery-rail-defend")?.click();
          const dlg = await K.until(() => document.querySelector(".knavery-defend-prompt"), 6000);
          const form = dlg?.querySelector("form") ?? dlg;
          const change = (el) => el?.dispatchEvent(new Event("change", { bubbles: true }));
          const select = form.querySelector('select[name="attacker"]');
          select.value = tok.goblin;
          change(select);
          const withSel = form.querySelector('select[name="rollWith"]');
          const out = { hasBox: !!withSel, armor: withSel?.value ?? null };
          // Defend with (user, 2026-12-22): the label, each ability's own bonus, and the rule between Armor and them.
          out.withLabel = form.querySelector(".kn-defend-with label")?.textContent.trim() ?? null;
          out.strOption = withSel ? [...withSel.options].find((o) => o.value === "STR")?.textContent.trim() ?? null : null;
          out.withRule = !!withSel?.querySelector("hr");
          if (withSel) { withSel.value = "STR"; change(withSel); }
          const beat = () => form.querySelector(".kn-defend-beat")?.textContent.trim() ?? "";
          const level = form.querySelector('input[name="abilityLevel"]');
          out.level = level?.value ?? null;
          out.levelShown = !form.querySelector(".kn-defend-level")?.hidden;
          out.attacksHidden = !!form.querySelector(".kn-defend-attacks")?.hidden;
          out.damageHidden = !!form.elements.rollDamage?.closest(".form-group")?.hidden;
          out.you = form.querySelector(".kn-defend-you")?.textContent.trim() ?? "";
          out.beat = beat();
          if (level) { level.value = "4"; level.dispatchEvent(new Event("input", { bubbles: true })); }
          out.beat4 = beat();
          if (withSel) { withSel.value = "armor"; change(withSel); }
          out.back = { attacksHidden: !!form.querySelector(".kn-defend-attacks")?.hidden, levelShown: !form.querySelector(".kn-defend-level")?.hidden };
          await [...foundry.applications.instances.values()].find((x) => x.element?.classList.contains("knavery-defend-prompt"))?.close();
          await K.until(() => !document.querySelector(".knavery-defend-prompt"), 4000);
          return out;
        }, [s.ids.knave, s.tok], { label: "the Roll with box" });

        // E. Knave 2e from the API: a natural 10 + 2 = 12 does not beat 12.
        r.e2hit = await roll(spear(), [10]);
        // A name the GM hid stays hidden: the shade's Another attack.
        r.shade = await roll({ attackerId: s.tok.shade, attackId: "other", otherDamage: "d4", edge: "normal", rollDamage: false }, [5]);
        r.shadeLeak = await alice.evaluate((id) => {
          const m = game.messages.get(id);
          return m ? /Probe Defend Shade/.test(m.content + JSON.stringify(m.flags)) : null;
        }, r.shade?.id ?? "");
        // H. A hit with its damage rolled: Alice's Apply takes it off her knave; a miss rolls none; Bob gets no Apply.
        r.hit = await roll(spear({ rollDamage: true }), [5]);
        r.apply = await writeInPage(alice, async ([id, msgId]) => {
          const K = globalThis.knDefend;
          const a = game.actors.get(id);
          const before = a.system.hp.value;
          const total = game.messages.get(msgId)?.getFlag("base-knavery", "defend")?.damage ?? null;
          (await K.card(msgId))?.querySelector('[data-kn-apply="normal"]')?.click();
          await K.until(() => a.system.hp.value !== before, 5000);
          return { before, after: a.system.hp.value, total };
        }, [s.ids.knave, r.hit?.id ?? ""], { label: "Alice's Apply" });
        await writeInPage(gm, async (id) => {
          await game.actors.get(id)?.update({ "system.hp.value": 8 }, { knNoLog: true });
          return true;
        }, s.ids.knave, { label: "the knave's HP put back" });
        r.hitBob = await view(bob, r.hit?.id ?? "");
        r.miss = await roll(spear({ rollDamage: true }), [15]);
        // I. A hit without its damage: Roll its damage for Alice and the GM, not Bob.
        r.unrolled = await roll(spear(), [5]);
        [r.unrolledGm, r.unrolledBob] = await Promise.all([view(gm, r.unrolled?.id ?? ""), view(bob, r.unrolled?.id ?? "")]);
        r.pressAlice = await press(alice, r.unrolled?.id ?? "");
        r.pressGm = await press(gm, r.unrolled?.id ?? "");
        // G. Knave 2e: the knave's disadvantage (the attacker's advantage) raises the target to 18; the roll stays clean.
        r.dis2e = await roll(spear({ edge: "disadvantage" }), [12]);
        // L. Knave 2e's natural 20 breaks the spear, the GM's press only; with the setting off, a plain natural 20.
        r.break = await roll(spear(), [20]);
        r.breakGm = await writeInPage(gm, async ([msgId, a, i]) => {
          const K = globalThis.knDefend;
          await K.until(() => game.messages.has(msgId), 8000);
          const w = game.actors.get(a)?.items.get(i);
          const before = new Set(game.messages.map((m) => m.id));
          const btn = (await K.card(msgId))?.querySelector("[data-kn-break-weapon]");
          const label = btn?.textContent.trim() ?? "";
          btn?.click();
          await K.until(() => w?.system.broken === true, 5000);
          const note = await K.until(() => game.messages.contents.findLast((x) => !before.has(x.id) && /Probe Defend Spear/.test(x.content)), 4000);
          return {
            button: !!btn, label, broken: w?.system.broken ?? null,
            note: note ? { text: note.content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(), whisper: note.whisper.length > 0 } : null,
          };
        }, [r.break?.id ?? "", s.ids.goblin, s.ids.spear], { label: "the GM's Break its weapon" });
        await setSpear({ "system.broken": false, "system.wear": 0 });
        await setAll("weapon-breaks-on-1", false);
        r.noBreak = await roll(spear(), [20]);
        await setAll("weapon-breaks-on-1", true);
        // M. Knave 2e's free maneuver: a total of 4 stands for its 21.
        r.man2 = await roll(spear(), [2]);
        r.man3 = await roll(spear(), [3]);
        // N. The spear's To hit 1 and Damage 2.
        await setAll("weapon-mods", true);
        await setSpear({ "system.hitMod": 1, "system.damageMod": 2 });
        await alice.waitForFunction(([a, i]) => game.actors.get(a)?.items.get(i)?.system.hitMod === 1, [s.ids.goblin, s.ids.spear], { timeout: T(8000) }).catch(() => {});
        r.mods = await roll(spear({ rollDamage: true }), [5]);
        await setSpear({ "system.hitMod": 0, "system.damageMod": 0 });
        await setAll("weapon-mods", false);
        // O. Not on the map: level 3, d8.
        r.manual = await roll({ attackerId: "manual", manual: { name: "Probe Defend Ogre", level: 3, damage: "d8" }, edge: "normal", rollDamage: true }, [5]);
        // O2. Roll with an ability (user, 2026-12-22): a reversed opposed STR check against 11 + its level — no
        // damage, no naturals, no maneuver. The knave's STR is 0; the level passed is the goblin's 2.
        r.ab = await roll(spear({ rollWith: "STR", abilityLevel: 2, rollDamage: true }), [10]);
        r.abWin = await roll(spear({ rollWith: "STR", abilityLevel: 2 }), [14]);
        r.abAdv = await roll(spear({ rollWith: "STR", abilityLevel: 2, edge: "disadvantage" }), [10]);
        r.abNat = await roll(spear({ rollWith: "STR", abilityLevel: 2 }), [20]);
        r.abLow = await roll(spear({ rollWith: "STR", abilityLevel: 2 }), [1]);

        // F, G, J, K. Knave 1e.
        await edition("1e");
        // The window under 2d20: the buttons' sublines show the dice; the target holds on the line, in 1e's words.
        r.subs1e = await writeInPage(alice, async ([id]) => {
          const K = globalThis.knDefend;
          const a = game.actors.get(id);
          await K.until(() => !document.querySelector(".knavery-defend-prompt"), 4000);
          a.sheet.element?.querySelector(".knavery-rail-defend")?.click();
          const dlg = await K.until(() => document.querySelector(".knavery-defend-prompt"), 6000);
          if (!dlg) return null;
          const out = {
            beat: dlg.querySelector(".kn-defend-beat")?.textContent.trim() ?? "",
            subs: [...dlg.querySelectorAll("footer button")].map((b) => b.querySelector(".kn-edge-sub")?.textContent.trim() ?? ""),
          };
          await [...foundry.applications.instances.values()].find((x) => x.element?.classList.contains("knavery-defend-prompt"))?.close();
          await K.until(() => !document.querySelector(".knavery-defend-prompt"), 4000);
          return out;
        }, [s.ids.knave], { label: "the 1e window's dice sublines" });
        r.f10 = await roll(spear(), [10]);
        r.f9 = await roll(spear(), [9]);
        // Roll with an ability under Knave 1e: an opposed save, beat 10 + its level; a natural 1 is no critical hit.
        r.ab1e = await roll(spear({ rollWith: "STR", abilityLevel: 2 }), [13]);
        r.abCrit1e = await roll(spear({ rollWith: "STR", abilityLevel: 2 }), [1]);
        r.dis1e = await roll(spear({ edge: "disadvantage", rollDamage: true }), [15, 1]);
        r.adv1e = await roll(spear({ edge: "advantage" }), [1, 15]);
        r.crit = await roll(spear({ rollDamage: true }), [1]);
        r.critBare = await roll(spear(), [1]);
        r.critPress = await press(alice, r.critBare?.id ?? "");
        r.wear = await roll(spear(), [20]);
        r.wearBob = await view(bob, r.wear?.id ?? "");
        r.wearGm = await writeInPage(gm, async ([msgId, a, i]) => {
          const K = globalThis.knDefend;
          await K.until(() => game.messages.has(msgId), 8000);
          const msg = game.messages.get(msgId);
          const w = game.actors.get(a)?.items.get(i);
          const before = new Set(game.messages.map((m) => m.id));
          const b1 = (await K.card(msgId))?.querySelector("[data-kn-wear-weapon]");
          const b2 = (await msg.renderHTML()).querySelector(".knavery-roll-card [data-kn-wear-weapon]");
          const label = b1?.textContent.trim() ?? "";
          // Pressed twice at once, on two renderings of the card: one point of wear.
          b1?.click();
          b2?.click();
          await K.until(() => (w?.system.wear ?? 0) > 0, 5000);
          await K.wait(1200);
          const again = (await msg.renderHTML()).querySelector(".knavery-roll-card");
          const notes = game.messages.contents.filter((x) => !before.has(x.id) && /Probe Defend Spear/.test(x.content));
          return {
            buttons: [!!b1, !!b2], label, wear: w?.system.wear ?? null, done: again?.querySelector(".kn-defend-done")?.textContent.trim() ?? "",
            still: !!again?.querySelector("[data-kn-wear-weapon]"), notes: notes.length, whisper: notes.length > 0 && notes.every((n) => n.whisper.length > 0),
          };
        }, [r.wear?.id ?? "", s.ids.goblin, s.ids.spear], { label: "the GM's Wear its weapon" });
        // A copy of that card posted by Bob, who does not own the knave.
        r.forged = await writeInPage(bob, async ([msgId, bobId]) => {
          const K = globalThis.knDefend;
          await K.until(() => game.messages.has(msgId), 8000);
          const src = game.messages.get(msgId);
          const m = await ChatMessage.create({
            content: src.content, rolls: src.rolls, flags: foundry.utils.deepClone(src.flags), speaker: ChatMessage.getSpeaker({ actor: game.actors.get(bobId) }),
          });
          return m?.id ?? null;
        }, [r.wear?.id ?? "", s.ids.bob], { label: "Bob's forged card" });
        r.forgedGm = r.forged ? await view(gm, r.forged) : null;
        r.plain = await roll({ attackerId: s.tok.goblin, attackId: "other", otherDamage: "d4", edge: "normal", rollDamage: false }, [20]);
        r.plainGm = await view(gm, r.plain?.id ?? "");

        // Q. Configure Rules as Written: the row, and the edition choice leaves it alone.
        r.rules = await writeInPage(gm, async () => {
          const K = globalThis.knDefend;
          const ns = "base-knavery";
          const app = new (game.settings.menus.get(`${ns}.hacks`).type)();
          await app.render({ force: true });
          await K.until(() => app.element?.querySelector(`[name="${ns}.defend-roll"]`), 5000);
          const box = app.element?.querySelector(`input[name="${ns}.defend-roll"]`);
          const out = {
            box: !!box, checked: box?.checked ?? null,
            after: !!box?.closest(".form-group")?.previousElementSibling?.querySelector(`[name="${ns}.weapon-breaks-on-1"]`),
          };
          if (box) box.checked = false;
          const select = app.element?.querySelector('select[name="knavery-rules"]');
          for (const e of ["2e", "1e", "2e"]) {
            if (select) { select.value = e; select.dispatchEvent(new Event("change", { bubbles: true })); }
          }
          out.kept = box?.checked ?? null;
          out.attackRule = app.element?.querySelector(`[name="${ns}.attack-rule"]`)?.value ?? null;
          await app.close();
          return out;
        }, null, { label: "Configure Rules as Written read" });
        // Pictures for the user, no checks: Alice's sheet with Defend on its rail, the Defend window open on the goblin's
        // spear beside it, and the hit's defend card in her chat log; then the window is closed unrolled.
        const rects = await writeInPage(alice, async ([id, tok, msgId]) => {
          const K = globalThis.knDefend;
          const a = game.actors.get(id);
          const rect = (el) => {
            const b = el?.getBoundingClientRect();
            return b && b.width ? { x: b.left, y: b.top, width: b.width, height: b.height } : null;
          };
          if (!a.sheet.rendered) await a.sheet.render({ force: true });
          a.sheet.setPosition({ left: 170, top: 40 });
          (await K.until(() => a.sheet.element?.querySelector(".knavery-rail-defend"), 6000))?.click();
          const dlg = await K.until(() => document.querySelector(".knavery-defend-prompt"), 6000);
          const app = [...foundry.applications.instances.values()].find((x) => x.element === dlg);
          const form = dlg?.querySelector("form") ?? dlg;
          const select = form?.querySelector('select[name="attacker"]');
          if (select) { select.value = tok.goblin; select.dispatchEvent(new Event("change", { bubbles: true })); }
          const spear = [...(form?.querySelectorAll('input[name="defendAttack"]') ?? [])]
            .find((x) => x.closest("label")?.textContent.includes("Probe Defend Spear"));
          if (spear) { spear.checked = true; spear.dispatchEvent(new Event("change", { bubbles: true })); }
          const box = rect(a.sheet.element);
          app?.setPosition({ left: (box?.x ?? 170) + (box?.width ?? 440) + 24, top: 40 });
          // The card in its own popout (the fleet's sidebar is collapsed), below the window.
          const message = game.messages.get(msgId);
          const pop = message ? new foundry.applications.sidebar.apps.ChatPopout({ message }) : null;
          await pop?.render({ force: true });
          const d = rect(dlg);
          pop?.setPosition({ left: d?.x ?? 640, top: (d ? d.y + d.height : 40) + 16, width: 340 });
          globalThis.knDefendPop = pop;
          await new Promise((res) => setTimeout(res, 900));
          return {
            vw: window.innerWidth, vh: window.innerHeight, sheet: rect(a.sheet.element),
            rail: rect(a.sheet.element?.querySelector(".knavery-tab-rail")), dlg: rect(dlg), card: rect(pop?.element),
          };
        }, [s.ids.knave, s.tok, r.hit?.id ?? ""], { label: "the windows placed for the pictures" }).catch(() => null);
        if (rects) {
          const clipOf = (...rs) => {
            rs = rs.filter(Boolean);
            if (!rs.length) return null;
            const x = Math.max(0, Math.min(...rs.map((q) => q.x)) - 8);
            const y = Math.max(0, Math.min(...rs.map((q) => q.y)) - 8);
            const x2 = Math.min(rects.vw, Math.max(...rs.map((q) => q.x + q.width)) + 8);
            const y2 = Math.min(rects.vh, Math.max(...rs.map((q) => q.y + q.height)) + 8);
            return { x, y, width: x2 - x, height: y2 - y };
          };
          const strip = rects.sheet && rects.rail
            ? { x: rects.sheet.x, y: rects.sheet.y, width: 260, height: rects.rail.y + rects.rail.height - rects.sheet.y + 40 } : null;
          const shots = [["defend-rail", clipOf(rects.rail, strip)], ["defend-window", clipOf(rects.sheet, rects.rail, rects.dlg)], ["defend-card", clipOf(rects.card)]];
          for (const [name, clip] of shots) if (clip) await alice.screenshot({ path: `${SHOTS}/${name}.png`, clip }).catch(() => {});
        }
        await writeInPage(alice, async () => {
          await [...foundry.applications.instances.values()].find((x) => x.element?.classList.contains("knavery-defend-prompt"))?.close();
          await globalThis.knDefendPop?.close();
          delete globalThis.knDefendPop;
          return true;
        }, null, { label: "the pictures' windows closed" }).catch(() => {});

        // R. No Defend on the GM's dashboard or on an NPC's sheet.
        r.noRail = await writeInPage(gm, async ([sys, goblinId]) => {
          const K = globalThis.knDefend;
          const { openGmDashboard } = await import(`${sys}/gm-dashboard.js`);
          await openGmDashboard();
          const app = await K.until(() => { const d = foundry.applications.instances.get("knavery-gm-dashboard"); return d?.rendered ? d : null; }, 6000);
          const dash = app ? !!app.element.querySelector(".knavery-tab-rail") && !app.element.querySelector(".knavery-rail-defend") : null;
          await app?.close();
          const g = game.actors.get(goblinId);
          await g.sheet.render({ force: true });
          await K.until(() => g.sheet.element?.querySelector(".knavery-tab-rail"), 5000);
          const npc = !!g.sheet.element?.querySelector(".knavery-tab-rail") && !g.sheet.element.querySelector(".knavery-rail-defend");
          await g.sheet.close();
          return { dash, npc };
        }, [SYS, s.ids.goblin], { label: "no Defend on the dashboard or an NPC" });
        // S. Off: a warning, no card, no window.
        await setAll("defend-roll", false);
        r.off = await writeInPage(alice, async (id) => {
          const K = globalThis.knDefend;
          const warned = [];
          const orig = ui.notifications.warn.bind(ui.notifications);
          ui.notifications.warn = (msg, o) => { warned.push(msg); return orig(msg, o); };
          const before = game.messages.size;
          let res = "unset";
          try { res = await game.knavery.rollDefend(game.actors.get(id), { attackerId: "manual", edge: "normal" }); } finally { ui.notifications.warn = orig; }
          await K.wait(500);
          return { returned: res ?? null, warned, posted: game.messages.size - before, window: !!document.querySelector(".knavery-defend-prompt") };
        }, s.ids.knave, { label: "Alice's defend roll while off" });
        // P. The pure rule: the defend roll against the attacker's own, every case.
        r.pure = await gm.evaluate(async (sys) => {
          const D = await import(`${sys}/defend.js`);
          const out = { n: 0, success: 0, maneuver: 0, theirs: 0 };
          for (const quality of [true, false]) {
            for (let ac = 9; ac <= 18; ac++) {
              for (let b = 0; b <= 10; b++) {
                for (const m of [-5, 0, 5]) {
                  // The attacker's edge under ±5 moves the number, not the roll (user, 2026-12-22): its +5 or −5
                  // rides in edgeShift, and the mirror, the maneuver included, must hold wherever the 5 sits.
                  for (const e of [-5, 0, 5]) {
                    for (let x = 1; x <= 20; x++) {
                      // The attacker's d20 x is the defender's 21 - x; its modifier is the defender's turned round.
                      const o = D.defendOutcome(21 - x + D.defendBonus(ac, quality) - m, { ac, attackerBonus: b, quality, edgeShift: e });
                      const theirs = x + b + m + e;
                      const hit = quality ? theirs > ac : theirs >= ac;
                      out.n++;
                      if (o.success === hit) out.success++;
                      if (o.maneuver !== (!quality && theirs >= 21)) out.maneuver++;
                      if (o.theirs !== theirs) out.theirs++;
                    }
                  }
                }
              }
            }
          }
          return out;
        }, SYS);
        // U. The Guide.
        r.guide = await writeInPage(gm, async (sys) => {
          const keys = await import(`${sys}/keys.js`);
          const guide = await game.packs.get("base-knavery.guide").getDocuments();
          const page = (title) => keys.findByKey(guide[0].pages, title);
          const toc = (title) => {
            const p = page(title);
            return p ? foundry.documents.JournalEntryPage.buildTOC(new DOMParser().parseFromString(p.text.content, "text/html").body) : {};
          };
          const under = (h) => {
            let t = "";
            for (let el = h?.element?.nextElementSibling; el && !/^H[1-3]$/.test(el.tagName); el = el.nextElementSibling) t += ` ${el.textContent}`;
            return t;
          };
          const rolling = under(toc("Rolling and Fighting (players)")["rolling-defending"]);
          const combat = under(toc("Combat, Damage and Morale (GM)")["combat-defend-rolls"]);
          return {
            rolling: /the attacker's difficulty, 11 \+ its level/.test(rolling) && /the defense to beat, 10 \+ the bonus/.test(rolling) && /house rule of this system/.test(rolling)
              && /Attacker has Advantage/.test(rolling) && !/Turn the attacker's edge round/.test(rolling),
            combat: /Wear its weapon/.test(combat) && /Break its weapon/.test(combat) && /Let the player defend/.test(combat),
            rules: /Players roll to defend/.test(page("Rules: Knave, Knave 2e or a Mix (GM)")?.text.content ?? ""),
          };
        }, SYS, { label: "part 46's Guide" });
      }
    } finally {
      // Every window closed; the settings, Alice's chat mode and the scene that was active put back; every actor, scene and
      // chat card the part made, gone.
      for (const page of [gm, alice, bob]) {
        await page.evaluate(() => {
          for (const app of [...foundry.applications.instances.values()]) {
            if (app.document || app.element?.classList?.contains("knavery-defend-prompt")) app.close();
          }
          delete globalThis.knDefend;
        }).catch(() => {});
      }
      if (keepMode !== null) {
        await writeInPage(alice, async (mode) => {
          await game.settings.set("core", "messageMode", mode);
          canvas.tokens?.setTargets([], { mode: "replace" });
        }, keepMode, { label: "Alice's chat mode restored" }).catch(() => {});
      }
      restored = await writeInPage(gm, async (scale) => {
        const ns = "base-knavery";
        const keep = globalThis.knProbeDefend;
        if (!keep) return false;
        for (const [k, v] of Object.entries(keep.settings)) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        await foundry.applications.instances.get("knavery-gm-dashboard")?.close();
        const before = keep.before ? game.scenes.get(keep.before) : null;
        if (before && !before.active) await before.activate();
        for (const id of keep.scenes) await game.scenes.get(id)?.delete();
        for (const id of keep.actors) await game.actors.get(id)?.delete();
        // Twice: a card from the last write may land just after the first sweep.
        for (let i = 0; i < 2; i++) {
          const fresh = game.messages.filter((m) => !keep.messages.includes(m.id)).map((m) => m.id);
          if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
          await new Promise((res) => setTimeout(res, 500 * scale));
        }
        delete globalThis.knProbeDefend;
        return keep.scenes.every((id) => !game.scenes.has(id)) && keep.actors.every((id) => !game.actors.has(id))
          && game.messages.every((m) => keep.messages.includes(m.id))
          && Object.entries(keep.settings).every(([k, v]) => game.settings.get(ns, k) === v)
          && (!keep.before || game.scenes.get(keep.before)?.active === true);
      }, TIME_SCALE, { label: "part 46's cleanup" }).catch(() => false);
    }
    const live = s?.live === true;
    const st = s?.setting ?? {};
    const w = r.win ?? {};
    const opt = (v) => w.start?.opts?.find((o) => o.value === v);
    const row = (rows, name) => rows?.find((x) => x.text.includes(name));
    const knaveTargets = JSON.stringify([s?.uuids?.knave]);
    ok(live && st.has && st.default === false && st.scope === "world" && st.boolean && !st.inRules && st.after
      && st.edition?.[0] === st.edition?.[1] && /leaves this row as it is/.test(st.hint ?? ""),
      "the world switch Players roll to defend exists, off by default, in Configure Rules as Written right after A natural 1 breaks the weapon and outside the edition presets: toggling it leaves the world's edition as it was, and its hint says so",
      JSON.stringify(st));
    ok(live && r.rail?.has && r.rail.afterAttack && r.rail.shield && r.rail.disabled === false && r.rail.tip === r.tips?.e2
      && !!r.rail.color && r.rail.color === r.rail.token && r.rail.color !== r.rail.attackColor,
      "on, Alice's knave's rail has Defend (a shield) right under Attack, live for her, in the steel blue of --kn-defend, not Attack's red, its line Knave 2e's",
      JSON.stringify({ rail: r.rail, tip: r.tips?.e2 }));
    ok(live && r.railOff?.has === false && r.railOn?.has === true && r.rail1e?.tip === r.tips?.e1 && r.rail2e?.tip === r.tips?.e2,
      "the GM's switch off takes Defend from her open sheet and on brings it back; the attack rule set to Knave 1e changes its line, and back again",
      JSON.stringify({ off: r.railOff, on: r.railOn?.has, e1: r.rail1e?.tip, e2: r.rail2e?.tip }));
    ok(live && r.bob?.has && r.bob.disabled === true && r.bob.returned === null && r.bob.window === false,
      "Bob, who only observes Alice's knave, sees its Defend disabled, and game.knavery.rollDefend on it gives him nothing and opens no window", JSON.stringify(r.bob ?? null));
    ok(live && w.open && w.title === "Defend: Probe Defend Knave" && w.you === "Your AC 13: you roll d20 +2, your armor points."
      && w.start?.value === s.tok.goblin && opt(s.tok.goblin)?.text === "Probe Defend Goblin" && opt(s.tok.person)?.text === "Probe Defend Person"
      && opt(s.tok.shade)?.text === "Unknown creature" && opt(s.tok.bob)?.off === true && w.start.box === true
      && [s.tok.knave, s.tok.mule, s.tok.lurker, s.tok.corpse].every((t) => !opt(t))
      && w.start.opts.at(-1)?.value === "manual" && w.start.opts.at(-1)?.text === "Not on the map" && w.leak === false,
      "Alice's Defend opens its window on her knave (AC 13: d20 +2): the tokens she can see, Bob's knave hidden while the box is ticked and the shade's hidden name as Unknown creature, never her own token, the mule, the dead or a token the GM hid, then Not on the map; it starts on the goblin, the nearest hostile, though the neutral person stands nearer",
      JSON.stringify({ title: w.title, you: w.you, start: w.start, leak: w.leak }));
    ok(live && r.startNone?.value === "manual" && r.startNone.manual === true && r.startBob?.value === "manual" && r.startNeutral?.value === s.tok.person,
      "with no attacker faced, and the goblin, the shade and the person all friendly, the window starts on Not on the map, never Bob's knave or a friendly NPC, even with Bob's knave her one target; with the person neutral again it starts on the person, the nearest NPC that is not friendly",
      JSON.stringify({ none: r.startNone, bob: r.startBob, neutral: r.startNeutral }));
    ok(live && JSON.stringify(w.footer?.map((b) => b.action)) === JSON.stringify(["attackerAdvantage", "normal", "attackerDisadvantage"])
      && JSON.stringify(w.footer?.map((b) => b.text)) === JSON.stringify(["Attacker has Advantage", "Straight Roll", "Attacker has Disadvantage"])
      && w.footer?.[0]?.tip === "The attacker has advantage: its difficulty rises by 5" && w.footer?.[2]?.tip === "The attacker has disadvantage: its difficulty falls by 5"
      && w.hints === false,
      "the window's buttons read Attacker has Advantage | Straight Roll | Attacker has Disadvantage, in that order, their tooltips saying the target number rises or falls by 5 (Knave 2e ±5), the roll untouched; the two old hints are gone",
      JSON.stringify({ footer: w.footer, hints: w.hints }));
    ok(live && JSON.stringify(w.footer?.map((b) => b.sub)) === JSON.stringify(["meet or beat 18", "meet or beat 13", "meet or beat 8"])
      && JSON.stringify(w.manual?.subs) === JSON.stringify(["meet or beat 19", "meet or beat 14", "meet or beat 9"]) && w.damage === true,
      "each button carries its own live number (the goblin's 13: 18 / 13 / 8; Not on the map at level 3: 19 / 14 / 9), and Roll its damage at the same time sits in the accent callout row",
      JSON.stringify({ subs: w.footer?.map((b) => b.sub), manual: w.manual?.subs, damage: w.damage }));
    ok(live && r.edges?.adv?.formula === "1d20 + 2" && r.edges.adv.flags?.total === 17 && r.edges.adv.flags.target === 18 && r.edges.adv.flags.success === false
      && r.edges.adv.result === "The attack hits: 17 falls short of 18" && r.edges.adv.edge === "Attacker has advantage"
      && r.edges?.dis?.formula === "1d20 + 2" && r.edges.dis.flags?.total === 7 && r.edges.dis.flags.target === 8 && r.edges.dis.flags.success === false
      && r.edges.dis.edge === "Attacker has disadvantage",
      "from the window, Attacker has Advantage leaves the roll 1d20 + 2 and raises the target to 18 (15 + 2 = 17 falls short, the attack hits), its card saying Attacker has advantage; Attacker has Disadvantage lowers it to 8 (5 + 2 = 7, it still hits) and says so",
      JSON.stringify(r.edges ?? null));
    const sp = row(w.start?.rows, "Probe Defend Spear");
    const sl = row(w.start?.rows, "Probe Defend Sling");
    ok(live && w.start?.rows?.length === 3 && /Melee STR \+2/.test(sp?.text ?? "") && /\bd6\b/.test(sp?.text ?? "")
      && /Ranged WIS \+2/.test(sl?.text ?? "") && /\bd4\b/.test(sl?.text ?? "") && w.start.rows.at(-1)?.value === "other"
      && w.start.rows.filter((x) => x.checked).length === 1 && w.start.beat === "Meet or beat 13 and the attack misses." && w.start.manualHidden === true
      && w.shade?.rows?.length === 1 && w.shade.rows[0].value === "other" && w.shade.other === true && w.shade.beat === "Meet or beat 12 and the attack misses."
      && w.manual?.shown && w.manual.attacksHidden && w.manual.beat === "Meet or beat 14 and the attack misses." && w.sling === "Meet or beat 13 and the attack misses.",
      "the goblin's own attacks are listed (its spear, Melee STR +2, d6; its sling, Ranged WIS +2, d4; Another attack) with the target 13; the shade has only Another attack and its damage box, target 12; Not on the map shows its name, level and damage, level 3 target 14",
      JSON.stringify({ rows: w.start?.rows, beat: w.start?.beat, shade: w.shade, manual: w.manual, sling: w.sling }));
    ok(live && w.bobShown && w.bobRows?.length === 2 && !w.bobRows.some((x) => /Probe Defend/.test(x.text)) && w.bobRows.at(-1)?.value === "other"
      && !!w.fallback?.value && w.fallback.value !== s.tok.bob && w.fallback.rows > 0,
      "unticking the box shows Bob's knave, whose list is its own (Improvised and Another attack, none of the goblin's); ticked again while it is chosen, the window moves to an attacker still listed, never a blank one",
      JSON.stringify({ bobShown: w.bobShown, bobRows: w.bobRows, fallback: w.fallback }));
    ok(live && w.e1?.flags?.total === 13 && w.e1.flags.beat === 12 && w.e1.flags.target === 13 && w.e1.flags.success === true && w.e1.result === "The attack misses: 13 meets 13"
      && w.e1.title === "Defend: Probe Defend Goblin, Probe Defend Spear"
      && r.e2hit?.flags?.total === 12 && r.e2hit.flags.success === false && r.e2hit.result === "The attack hits: 12 falls short of 13",
      "Knave 2e, rolled from the window: a natural 11 + 2 = 13 meets the target 13 and the card says the attack misses; from the API a natural 10 (12) falls short, and it hits",
      JSON.stringify({ e1: w.e1, e2hit: r.e2hit }));
    ok(live && r.target?.chosen === s.tok.person && r.target.card?.flags?.success === true && JSON.stringify(r.target.after) === JSON.stringify([s.tok.person])
      && r.target.last === s.tok.person,
      "Alice's one target (the neutral person) is where the window starts, over the nearest hostile; her targets are the same after the roll; with no target the window starts on the attacker she last faced",
      JSON.stringify(r.target ?? null));
    ok(live && r.shade?.title === "Defend: Unknown creature, Another attack" && r.shade.flags?.attacker === "Unknown creature"
      && r.shade.flags.damageLabel === "Unknown creature, Another attack" && r.shade.flags.beat === 11 && r.shadeLeak === false,
      "against the shade whose name the GM hid, the card's title and its stored names read Unknown creature, and its real name is nowhere in the message",
      JSON.stringify({ shade: r.shade, leak: r.shadeLeak }));
    ok(live && r.hit?.flags?.success === false && r.hit.damage === "1d6" && r.hit.apply === knaveTargets && !r.hit.rollBtn
      && r.apply?.total > 0 && r.apply.after === r.apply.before - r.apply.total
      && r.miss?.flags?.success === true && r.miss.damage === null && !r.miss.rollBtn && r.hitBob?.card === true && r.hitBob.apply === null,
      "a hit with its damage ticked puts the spear's d6 on the card with Apply aimed at Alice's knave, and her Apply takes the total off its HP; a miss rolls none; Bob's chat shows the card without Apply",
      JSON.stringify({ hit: r.hit, apply: r.apply, miss: r.miss, bob: r.hitBob }));
    ok(live && r.unrolled?.rollBtn && r.unrolled.damage === null && r.unrolledGm?.rollBtn && r.unrolledBob?.card === true && !r.unrolledBob.rollBtn
      && r.pressAlice?.title === "Damage: Probe Defend Goblin, Probe Defend Spear" && r.pressAlice.total > 0 && r.pressAlice.formula === "1d6"
      && r.pressAlice.apply === knaveTargets && r.pressGm?.title === r.pressAlice.title && r.pressGm.apply === knaveTargets,
      "a hit without its damage: Roll its damage shows for Alice and the GM, not Bob; Alice's press posts Damage: Probe Defend Goblin, Probe Defend Spear (1d6) with Apply on her knave, and the GM's the same",
      JSON.stringify({ alice: r.unrolled, gm: r.unrolledGm?.rollBtn, bob: r.unrolledBob, pressAlice: r.pressAlice, pressGm: r.pressGm }));
    ok(live && r.break?.weaponNote && !r.break.breakWeapon && r.breakGm?.button && r.breakGm.label === "Break its weapon (Probe Defend Spear)" && r.breakGm.broken === true
      && r.breakGm.note?.whisper && /Probe Defend Spear breaks/.test(r.breakGm.note.text)
      && r.noBreak?.natural20 && !r.noBreak.weaponNote && r.noBreak.flags?.breaks === false,
      "Knave 2e, the user's house ruling: Alice's natural 20 says the attacker's weapon breaks, and only the GM gets Break its weapon (Probe Defend Spear), which breaks it and whispers so; with A natural 1 breaks the weapon off, a plain natural 20",
      JSON.stringify({ alice: r.break, gm: r.breakGm, off: r.noBreak }));
    ok(live && r.man2?.maneuver && r.man2.flags?.maneuver === true && r.man2.flags.total === 4 && r.man2.flags.theirs === 21
      && /comes to 21/.test(r.man2.maneuverText) && r.man3?.maneuver === false && r.man3.flags?.maneuver === false,
      "Knave 2e: a total of 4, where its own roll would have been 21, shows the attacker's free maneuver naming that 21 (user, 2026-12-22); 5 does not", JSON.stringify({ two: r.man2, three: r.man3 }));
    ok(live && r.mods?.flags?.beat === 13 && r.mods.flags.bonus === 3 && r.mods.damage === "1d6 + 2" && r.mods.flags.damageFormula === "1d6" && r.mods.flags.damageMod === 2,
      "with weapon modifiers on, the spear's To hit 1 makes it Beat 13 and its Damage 2 rolls 1d6 + 2; the card keeps the base 1d6 and the +2 apart", JSON.stringify(r.mods ?? null));
    ok(live && r.manual?.title === "Defend: Probe Defend Ogre" && r.manual.flags?.beat === 13 && r.manual.flags.attackerUuid === null
      && r.manual.flags.total === 7 && r.manual.flags.success === false && r.manual.damage === "1d8",
      "Not on the map: a typed attacker of level 3 with d8 damage is Beat 13, rolls 1d8 on a hit, and the card names it", JSON.stringify(r.manual ?? null));
    ok(live && r.ab?.flags?.ability === "STR" && r.ab.flags.bonus === 2 && r.ab.flags.target === 13 && r.ab.flags.success === false
      && r.ab.title === "Defend: Probe Defend Goblin, STR check" && r.ab.result === "It wins the contest: 10 falls short of 13"
      && !r.ab.rollBtn && r.ab.damage === null
      && r.abWin?.flags?.success === true && r.abWin.result === "You win the contest: 14 beats 13",
      "Roll with STR (Knave 2e): a reversed opposed check against 11 + its level — the knave's bare 10 falls short of 13 and the creature wins, 14 beats it; no damage is rolled or offered even with the box ticked",
      JSON.stringify({ ab: r.ab, win: r.abWin }));
    ok(live && r.abAdv?.flags?.target === 18 && r.abAdv.flags.edgeShift === 5 && r.abAdv.formula === "1d20" && r.abAdv.result.includes("10 falls short of 18")
      && r.abNat?.breakWeapon === false && r.abNat.natural20 === false && r.abNat.flags?.breaks === false && r.abNat.flags.success === true
      && r.abLow?.maneuver === false && r.abLow.flags?.maneuver === false,
      "an ability check: the attacker's advantage still moves the number (13 becomes 18, the roll stays 1d20), and no natural, breakage or maneuver hangs on it",
      JSON.stringify({ adv: r.abAdv, nat: r.abNat, low: r.abLow }));
    ok(live && r.ab1e?.flags?.ability === "STR" && r.ab1e.flags.beat === 12 && r.ab1e.result === "You win the contest: 13 beats 12"
      && r.abCrit1e?.flags?.crit === false && !r.abCrit1e.crit && r.abCrit1e.wearArmor === null && r.abCrit1e.result === "It wins the contest: 1 doesn't beat 12",
      "Knave 1e: the same check is an opposed save, beat 10 + its level; a natural 1 on it is no critical hit and wears no armor",
      JSON.stringify({ ab1e: r.ab1e, crit: r.abCrit1e }));
    ok(live && r.abWindow?.hasBox && r.abWindow.armor === "armor" && r.abWindow.level === "2" && r.abWindow.levelShown
      && r.abWindow.attacksHidden && r.abWindow.damageHidden && r.abWindow.you.includes("Strength")
      && r.abWindow.beat === "Meet or beat 13 and the attack misses." && r.abWindow.beat4 === "Meet or beat 15 and the attack misses."
      && r.abWindow.back.attacksHidden === false && r.abWindow.back.levelShown === false
      && r.abWindow.withLabel === "Defend with" && r.abWindow.strOption === "Strength +0" && r.abWindow.withRule === true,
      "the window's Defend with box (user, 2026-12-22): that label, Armor by default over a rule, each ability naming the knave's bonus; STR hides the attack and damage rows, shows Its level prefilled with the goblin's 2, the live line reads 11 + the level and follows an edit; back on Armor everything returns",
      JSON.stringify(r.abWindow ?? null));
    ok(live && r.f10?.flags?.total === 13 && r.f10.flags.success === true && r.f10.result === "The attack misses: 13 beats 12"
      && r.f9?.flags?.total === 12 && r.f9.flags.success === false && r.f9.result === "The attack hits: 12 doesn't beat 12",
      "Knave 1e: d20 + 3, the armor bonus (AC 13 − 10): a natural 10 makes 13 and beats 12; a natural 9 does not", JSON.stringify({ f10: r.f10, f9: r.f9 }));
    ok(live && r.dis1e?.formula === "2d20kl + 3" && r.dis1e.flags?.natural === 1 && r.dis1e.flags.crit === true && r.dis1e.damage === "2d6"
      && r.adv1e?.formula === "2d20kh + 3" && r.adv1e.flags?.natural === 15
      && r.dis2e?.formula === "1d20 + 2" && r.dis2e.edge === "Attacker has advantage" && r.dis2e.flags?.total === 14 && r.dis2e.flags.target === 18 && r.dis2e.flags.success === false
      && r.adv1e.edge === "Attacker has disadvantage",
      "edges: Knave 1e's disadvantage rolls 2d20kl + 3 and reads the kept die (15 and 1: a natural 1, a critical hit with 2d6), its advantage the higher (1 and 15: 15); Knave 2e's edge moves the target instead (the knave's disadvantage: 1d20 + 2 against 18); the cards name the attacker's edge, advantage for the knave's disadvantage",
      JSON.stringify({ dis1e: r.dis1e, adv1e: r.adv1e, dis2e: r.dis2e }));
    ok(live && !!r.subs1e && JSON.stringify(r.subs1e.subs) === JSON.stringify(["2d20, keep the lower", "one d20", "2d20, keep the higher"])
      && /^Beat \d+ and the attack misses\./.test(r.subs1e.beat),
      "under Knave 1e's 2d20, the buttons' sublines show the dice (keep the lower / one d20 / keep the higher) while the line holds the target, in 1e's words",
      JSON.stringify(r.subs1e));
    ok(live && r.crit?.crit && r.crit.flags?.crit === true && r.crit.damage === "2d6" && r.crit.wearArmor === s.uuids.knave
      && r.critBare?.rollBtn && r.critPress?.formula === "2d6",
      "Knave 1e: Alice's natural 1 is the attacker's critical hit, 2d6 rolled with the card or by Roll its damage (never 3d6), with Wear armor for her knave",
      JSON.stringify({ crit: r.crit, bare: r.critBare, press: r.critPress }));
    ok(live && r.wear?.weaponNote && !r.wear.wearWeapon && r.wearBob?.card === true && !r.wearBob.wearWeapon
      && r.wearGm?.buttons?.every(Boolean) && r.wearGm.label === "Wear its weapon (Probe Defend Spear)" && r.wearGm.wear === 1
      && r.wearGm.done === "Done" && !r.wearGm.still && r.wearGm.notes === 1 && r.wearGm.whisper,
      "Knave 1e: Alice's natural 20 says the attacker's weapon loses a point; Wear its weapon (Probe Defend Spear) is the GM's alone, and pressed twice at once it wears the spear once, whispers once and then reads Done",
      JSON.stringify({ alice: r.wear, bob: r.wearBob, gm: r.wearGm }));
    ok(live && r.forgedGm?.card === true && !r.forgedGm.wearWeapon && r.plain?.natural20 && !r.plain.weaponNote && r.plainGm?.card === true && !r.plainGm.wearWeapon,
      "a copy of that card posted by Bob, who does not own the knave, offers the GM nothing; a natural 20 against Another attack is a plain note with no button",
      JSON.stringify({ forged: r.forgedGm, plain: r.plain, plainGm: r.plainGm }));
    ok(live && r.rules?.box && r.rules.after && r.rules.checked === true && r.rules.kept === false && r.rules.attackRule === "knave2e",
      "Configure Rules as Written shows the switch right after A natural 1 breaks the weapon; choosing an edition there moves the attack rule but leaves the switch as it is",
      JSON.stringify(r.rules ?? null));
    ok(live && r.noRail?.dash === true && r.noRail.npc === true, "neither the GM's dashboard nor an NPC's sheet has Defend on its rail", JSON.stringify(r.noRail ?? null));
    ok(live && r.off?.returned === null && r.off.warned.includes("KNAVERY.Notify.DefendOff") && r.off.posted === 0 && r.off.window === false,
      "switched off, game.knavery.rollDefend warns that the Game Master has not switched defend rolls on, and posts nothing", JSON.stringify(r.off ?? null));
    ok(live && r.pure?.n === 39600 && r.pure.success === 0 && r.pure.maneuver === 0 && r.pure.theirs === 0,
      "the defend roll is the exact complement of the attacker's own in both editions: for every face, AC 9-18, bonus 0-10, modifier −5/0/+5 and edge shift −5/0/+5 on the number it misses exactly when the attack would, and the free maneuver comes exactly when the attack would total 21",
      JSON.stringify(r.pure ?? null));
    ok(live && r.guide?.rolling && r.guide.combat && r.guide.rules,
      "the Guide has Defending on Rolling and Fighting (the attacker's edge buttons, no turning it round) and Defend rolls on Combat (GM) with Let the player defend, and the Rules page lists the switch", JSON.stringify(r.guide ?? null));
    ok(live && restored === true, "the settings, Alice's chat mode and the scene that was active are put back; every actor, scene and chat card the part made is deleted",
      JSON.stringify({ restored }));
  });

  /* ------------------------------------------------------------------ */
  await section("47. Bundled stacks sell for half their share of the price (user, 2026-12-20, \"fix the stack sale price\"): the shop's Candles, 10 for 5c, sell ×10 for 2c and ×3 for nothing; Arrows ×20 for 2c; Knave 1e's Chalk (10 pieces) ×10 is worth nothing and not for sale; an older copy with Price for blank reads its pack's 10, sells the same and joins a new copy's stack; a GM's Pitons priced 1c each, ten to a slot, still sell ×10 for 5c; a Price for typed in wins; treasure's value and sale use each one's share; Candles bought in the marketplace for 5c sell back for 2c from Alice's own Sell window; the item sheet's Price for, after Per slot, shows 10 for the shop's Candles and saved blank stays blank; the Guide says so.", async () => {
    let r = null;
    let p = null;
    let after = null;
    let restored = false;
    try {
      r = await writeInPage(gm, async ([sys, scale]) => {
        const ns = "base-knavery";
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        // Poll until fn() gives something, for at most ms (scaled like T()).
        const until = async (fn, ms) => {
          const end = Date.now() + ms * scale;
          let v = fn();
          while (!v && Date.now() < end) { await wait(100); v = fn(); }
          return v;
        };
        const R = await import(`${sys}/rules.js`);
        const T = await import(`${sys}/treasure.js`);
        const M = await import(`${sys}/marketplace.js`);
        const AD = await import(`${sys}/documents/actor.js`);
        const keys = await import(`${sys}/keys.js`);
        // Kept for the cleanup, which runs even when the part throws: the rules and the switch the part sets, the actors
        // it makes (their items go with them) and the chat before it.
        const keep = globalThis.knProbeBundles = {
          rules: Object.fromEntries(R.RULE_KEYS.map((k) => [k, game.settings.get(ns, k)])),
          other: Object.fromEntries(["allow-player-marketplace"].map((k) => [k, game.settings.get(ns, k)])),
          actors: [], messages: game.messages.map((m) => m.id),
        };
        // Before this change a price was each one's, with nothing to say how many it buys: the checks fail, the part
        // does not throw.
        const helpers = typeof T.priceForOf === "function" && typeof T.unitPrice === "function";
        const out = { helpers };
        await R.applyRules("2e");
        await game.settings.set(ns, "allow-player-marketplace", true);
        const alice = game.users.getName("Alice");
        const OWNER = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
        const knave = async (label, coins = 0, own = false) => {
          const a = await Actor.create({
            name: `Probe Bundle ${label}`, type: "character",
            ownership: own ? { default: 0, [alice.id]: OWNER } : { default: 0 }, system: { coins, hp: { value: 4, max: 4 } },
          });
          keep.actors.push(a.id);
          return a;
        };
        const byName = (actor, name) => actor?.items.find((i) => i.name === name) ?? null;
        const packDoc = async (pack, name) => {
          const p = game.packs.get(`${ns}.${pack}`);
          const e = p?.index.find((x) => x.name === name && x.type === "item");
          return e ? p.getDocument(e._id) : null;
        };
        // A copy as the shop or a career makes one: the pack's data with its source, never its id.
        const copyOf = (doc) => {
          const data = doc.toObject();
          delete data._id;
          foundry.utils.setProperty(data, "_stats.compendiumSource", doc.uuid);
          return data;
        };
        const stored = (item) => (item && "priceFor" in (item._source?.system ?? {}) ? item._source.system.priceFor : "absent");
        const sum = (item, n = item?.system?.quantity ?? 1) => (item ? {
          name: item.name, qty: item.system.quantity, cost: item.system.cost, stored: stored(item),
          priceFor: helpers ? T.priceForOf(item) : null, unit: helpers ? T.unitPrice(item) : null,
          sells: T.sellPrice(item, n), canSell: T.canSell(item), value: T.treasureValue(item),
        } : null);
        const [candles, arrows, chalk] = [await packDoc("gear", "Candles"), await packDoc("gear", "Arrows"), await packDoc("gear-1e", "Chalk (10 pieces)")];
        out.index = {
          candles: game.packs.get(`${ns}.gear`)?.index.find((e) => e.name === "Candles")?.system?.priceFor ?? null,
          chalk: game.packs.get(`${ns}.gear-1e`)?.index.find((e) => e.name === "Chalk (10 pieces)")?.system?.priceFor ?? null,
          torch: game.packs.get(`${ns}.gear`)?.index.find((e) => e.name === "Torch")?.system?.priceFor ?? null,
        };

        // The shop's own bundles on a knave.
        const k = await knave("Shop");
        await k.createEmbeddedDocuments("Item", [candles, arrows, chalk].filter(Boolean).map(copyOf), { knNoLog: true });
        out.candles = sum(byName(k, "Candles"));
        out.candles3 = sum(byName(k, "Candles"), 3);
        out.arrows = sum(byName(k, "Arrows"));
        const ch = byName(k, "Chalk (10 pieces)");
        // What it sold for before: each piece half the price of the lot.
        out.chalk = ch ? { ...sum(ch), before: Math.floor((Number(ch.system.cost) || 0) * 0.5 * ch.system.quantity) } : null;

        // A GM's own items: Pitons priced one at a time, ten to a slot; Tapers whose Price for says 3; a pouch of gems,
        // treasure, 10 for 30c.
        await k.createEmbeddedDocuments("Item", [
          { name: "Probe Pitons", type: "item", system: { cost: 1, quantity: 10, bundle: 10 } },
          { name: "Probe Tapers", type: "item", system: { cost: 6, quantity: 3, bundle: 3, priceFor: 3 } },
          { name: "Probe Gem Pouch", type: "item", system: { cost: 30, quantity: 4, priceFor: 10, treasure: true } },
        ], { knNoLog: true });
        const pit = byName(k, "Probe Pitons");
        out.pitons = pit ? { ...sum(pit), slots: AD.slotsForItem(pit) } : null;
        out.tapers = sum(byName(k, "Probe Tapers"));
        const pouch = byName(k, "Probe Gem Pouch");
        out.pouch = pouch ? { ...sum(pouch), one: T.sellPrice(pouch, 1) } : null;
        // A Price for written on a copy of the shop's Candles wins over the pack's.
        out.override = helpers && candles ? T.priceForOf({
          type: "item", system: { cost: 5, priceFor: 5 }, flags: { [ns]: { key: "candles" } }, _stats: { compendiumSource: candles.uuid },
        }) : null;

        // An older copy of the shop's Candles: Price for blank, no compendium source, only its key. A new copy joins it.
        const o = await knave("Old Copy");
        if (candles) {
          const data = candles.toObject();
          delete data._id;
          data.system.priceFor = null;
          await o.createEmbeddedDocuments("Item", [data], { knNoLog: true });
        }
        const old = byName(o, "Candles");
        out.old = old ? { ...sum(old), key: keys.docKey(old), src: old._stats?.compendiumSource ?? null } : null;
        // Two more blank copies, read as data: one a GM re-priced one at a time (1c, its key kept) reads 1; one bought in
        // the marketplace before 0.4.0, with neither key nor source, is found by its name and price and reads 10.
        out.repriced = helpers ? T.priceForOf({ type: "item", name: "Candles", system: { cost: 1, priceFor: null }, flags: { [ns]: { key: "candles" } } }) : null;
        out.keyless = helpers ? T.priceForOf({ type: "item", name: "Candles", system: { cost: 5, priceFor: null }, flags: {} }) : null;
        out.keylessOther = helpers ? T.priceForOf({ type: "item", name: "Probe Candles", system: { cost: 5, priceFor: null }, flags: {} }) : null;
        const fresh = candles ? copyOf(candles) : null;
        out.stacks = old && fresh ? {
          same: AD.stacksWith(old, fresh),
          other: AD.stacksWith(old, { ...fresh, system: { ...fresh.system, priceFor: 5 } }),
        } : null;
        if (fresh) await o.addItems([fresh], { knNoLog: true });
        await until(() => (byName(o, "Candles")?.system.quantity ?? 0) >= 20 || o.items.filter((i) => i.name === "Candles").length > 1, 3000);
        out.merged = o.items.filter((i) => i.name === "Candles").map((i) => ({ qty: i.system.quantity, stored: stored(i), sells: T.sellPrice(i, i.system.quantity) }));

        // The item sheet: Price for right after Per slot, blank with the pack's 10 shown; typed it is stored, cleared it
        // is blank again (null), never 0.
        const merged = byName(o, "Candles");
        if (merged) {
          await merged.sheet.render({ force: true });
          const input = () => merged.sheet.element?.querySelector('input[name="system.priceFor"]') ?? null;
          await until(() => input(), 5000);
          const i0 = input();
          const group = i0?.closest(".form-group") ?? null;
          out.sheet = {
            field: !!i0, value: i0?.value ?? null, placeholder: i0?.placeholder ?? null,
            label: group?.querySelector("label")?.textContent.trim() ?? null, wantLabel: game.i18n.localize("KNAVERY.PriceFor"),
            tip: group?.dataset.tooltip ?? null, afterBundle: !!group?.previousElementSibling?.querySelector('input[name="system.bundle"]'),
          };
          const type = async (v, test) => {
            const el = input();
            if (!el) return;
            el.value = v;
            el.dispatchEvent(new Event("change", { bubbles: true }));
            await until(test, 5000);
          };
          await type("4", () => merged._source.system.priceFor === 4);
          out.sheet.typed = stored(merged);
          out.sheet.typedSells = T.sellPrice(merged, merged.system.quantity);
          await type("", () => merged._source.system.priceFor === null);
          await wait(300 * scale);
          await until(() => input(), 3000);
          out.sheet.cleared = stored(merged);
          out.sheet.clearedValue = input()?.value ?? null;
          out.sheet.clearedPlaceholder = input()?.placeholder ?? null;
          out.sheet.clearedSells = T.sellPrice(merged, merged.system.quantity);
          await merged.sheet.close();
        }

        // The marketplace: Alice's knave buys the shop's Candles for its 5c (unless the world has its own Gear aisle, or
        // hides it: then the shop's Candles are put on the knave, its 5c already spent).
        const buyer = await knave("Alice", 5, true);
        out.market = { skipped: !!keys.worldTable("Market: Gear") || (game.settings.get(ns, "market-hidden-aisles") ?? []).includes("Gear") };
        if (!out.market.skipped) {
          const before = new Set(foundry.applications.instances.values());
          await M.openMarketplace(buyer);
          const shop = (await until(() => [...foundry.applications.instances.values()]
            .find((a) => !before.has(a) && a.element?.classList.contains("knavery-marketplace")), 5000)) ?? null;
          const row = () => shop?.element?.querySelector('.mkt-row[data-name="candles"]') ?? null;
          await until(() => row(), 5000);
          const btn = row()?.querySelector(".mkt-buy") ?? null;
          out.market.shop = !!shop;
          out.market.cost = Number(row()?.dataset.cost);
          out.market.pressed = !!btn && !btn.disabled;
          if (out.market.pressed) btn.click();
          await until(() => byName(buyer, "Candles"), 8000);
          await wait(300 * scale);
          await shop?.close();
          out.market.coins = buyer._source.system.coins;
          out.market.item = sum(byName(buyer, "Candles"));
        } else if (candles) {
          await buyer.createEmbeddedDocuments("Item", [copyOf(candles)], { knNoLog: true });
          await buyer.update({ "system.coins": 0 }, { knNoLog: true });
        }
        out.ids = { buyer: buyer.id, candles: byName(buyer, "Candles")?.id ?? null };

        // The Guide: the item sheet's part and Treasure and selling on the Items page, and the players' Inventory.
        const guide = await game.packs.get(`${ns}.guide`).getDocuments();
        const guideText = (title, id) => {
          const page = keys.findByKey(guide[0].pages, title);
          const body = page ? new DOMParser().parseFromString(page.text.content, "text/html").body : null;
          let text = "";
          for (let el = body?.querySelector(`h2#${id}`)?.nextElementSibling; el && el.tagName !== "H2"; el = el.nextElementSibling) text += `${el.textContent}\n`;
          return text;
        };
        const sheetPart = guideText("Items, Careers and the Marketplace (GM)", "items-the-item-sheet");
        const selling = guideText("Items, Careers and the Marketplace (GM)", "items-treasure-and-selling");
        const inventory = guideText("Your Knave (players)", "knave-inventory");
        out.guide = {
          sheet: /Price for/.test(sheetPart) && /half its share/.test(sheetPart),
          selling: /price is for the lot/.test(selling) && /Price for/.test(selling) && /Pitons/.test(selling),
          players: /Selling:/.test(inventory) && /half its share/.test(inventory),
        };
        return out;
      }, [SYS, TIME_SCALE], { label: "part 47's setup" });

      // Alice's own tab: her sheet's Sell on the Candles row; the window's price for 3, then for all 10, then OK.
      await alice.waitForFunction(() => game.settings.get("base-knavery", "allow-player-marketplace") === true, null, { timeout: T(10000) }).catch(() => {});
      p = await writeInPage(alice, async ([ids, scale]) => {
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const until = async (fn, ms) => {
          const end = Date.now() + ms * scale;
          let v = fn();
          while (!v && Date.now() < end) { await wait(100); v = fn(); }
          return v;
        };
        const a = await until(() => (game.actors.get(ids.buyer)?.items.get(ids.candles) ? game.actors.get(ids.buyer) : null), 8000);
        if (!a) return { seen: false };
        await a.sheet.render({ force: true });
        await until(() => a.sheet.element, 5000);
        a.sheet.changeTab?.("inventory", "primary");
        await wait(300 * scale);
        const btn = await until(() => a.sheet.element?.querySelector(`[data-item-id="${ids.candles}"] [data-action="itemSell"]`), 5000);
        const want = (n, price) => game.i18n.format("KNAVERY.Sell.PriceHalf", { n, name: "Candles", price });
        const out = { seen: true, button: !!btn, want3: want(3, 0), want10: want(10, 2) };
        if (!btn) {
          await a.sheet.close();
          return out;
        }
        btn.click();
        const dlg = await until(() => [...foundry.applications.instances.values()].find((d) => d.element?.classList.contains("knavery-sell")), 5000);
        const line = () => dlg?.element?.querySelector(".kn-sell-price")?.textContent.trim() ?? null;
        const n = dlg?.element?.querySelector('input[name="n"]') ?? null;
        out.first = line();
        const set = (v) => {
          if (!n) return;
          n.value = String(v);
          n.dispatchEvent(new Event("input", { bubbles: true }));
        };
        set(3);
        out.three = line();
        set(10);
        out.ten = line();
        dlg?.element?.querySelector('button[data-action="ok"]')?.click();
        await until(() => !a.items.has(ids.candles), 8000);
        await wait(300 * scale);
        out.gone = !a.items.has(ids.candles);
        out.coins = a.system.coins;
        await a.sheet.close();
        return out;
      }, [r?.ids ?? {}, TIME_SCALE], { label: "Alice's Sell window" });
      after = await gm.evaluate(async ([ids, scale]) => {
        const a = game.actors.get(ids.buyer);
        for (let i = 0; i < 50 && a?.items.has(ids.candles); i++) await new Promise((res) => setTimeout(res, 100 * scale));
        return a ? { coins: a._source.system.coins, candles: a.items.filter((i) => i.name === "Candles").length } : null;
      }, [r?.ids ?? {}, TIME_SCALE]);
    } finally {
      // The rules and the switch put back; every actor (with its items) and chat card the part made, gone.
      restored = await writeInPage(gm, async ([sys, scale]) => {
        const ns = "base-knavery";
        const keep = globalThis.knProbeBundles;
        if (!keep) return false;
        const R = await import(`${sys}/rules.js`);
        for (const app of [...foundry.applications.instances.values()]) {
          if (app.element?.classList.contains("knavery-marketplace") || app.element?.classList.contains("knavery-sell")) await app.close();
        }
        const settings = { ...keep.rules, ...keep.other };
        for (const [k, v] of Object.entries(settings)) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        for (const id of keep.actors) {
          const a = game.actors.get(id);
          for (const i of a?.items ?? []) await i.sheet?.close();
          await a?.sheet?.close();
          await a?.delete();
        }
        // Twice: a card from the last write may land just after the first sweep.
        for (let i = 0; i < 2; i++) {
          const fresh = game.messages.filter((m) => !keep.messages.includes(m.id)).map((m) => m.id);
          if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
          await new Promise((res) => setTimeout(res, 500 * scale));
        }
        delete globalThis.knProbeBundles;
        return Object.entries(settings).every(([k, v]) => game.settings.get(ns, k) === v) && R.RULE_KEYS.every((k) => k in settings)
          && keep.actors.every((id) => !game.actors.has(id)) && game.messages.every((m) => keep.messages.includes(m.id));
      }, [SYS, TIME_SCALE], { label: "part 47's cleanup" }).catch(() => false);
      await alice.evaluate(() => {
        for (const app of [...foundry.applications.instances.values()]) if (app.element?.classList.contains("knavery-sell")) app.close();
      }).catch(() => {});
    }
    const x = r ?? {};
    const h = x.helpers === true;
    // `o` has every field of `want`.
    const has = (o, want) => !!o && Object.entries(want).every(([k, v]) => o[k] === v);
    ok(h && x.index?.candles === 10 && x.index.chalk === 10 && x.index.torch === null,
      "the gear packs' indexes say how many a bundle's price buys: the shop's Candles 10, Knave 1e's Chalk (10 pieces) 10, a Torch nothing (one)",
      JSON.stringify(x.index ?? null));
    ok(h && has(x.candles, { qty: 10, cost: 5, stored: 10, priceFor: 10, unit: 0.5, sells: 2, canSell: true }) && has(x.candles3, { sells: 0 }),
      "the shop's Candles, 10 for 5c: each one's share is half a copper, so all 10 sell for 2c (half of 5c, not 25c) and 3 for nothing",
      JSON.stringify({ ten: x.candles, three: x.candles3 }));
    ok(h && has(x.arrows, { qty: 20, cost: 5, priceFor: 20, sells: 2, canSell: true }), "the shop's Arrows, 20 for 5c, sell ×20 for 2c (not 50c)", JSON.stringify(x.arrows ?? null));
    ok(h && has(x.chalk, { qty: 10, cost: 1, priceFor: 10, sells: 0, canSell: false, before: 5 }),
      "Knave 1e's Chalk (10 pieces), 10 for 1c: the ten are worth nothing at half price, so it is not for sale (it sold for 5c before)", JSON.stringify(x.chalk ?? null));
    ok(h && has(x.old, { qty: 10, stored: null, priceFor: 10, sells: 2, canSell: true, key: "candles", src: null }),
      "an older copy of the shop's Candles, Price for blank and only its key to go by, reads its pack's 10 (never written) and sells ×10 for 2c",
      JSON.stringify(x.old ?? null));
    ok(h && x.repriced === 1 && x.keyless === 10 && x.keylessOther === 1,
      "a blank copy takes the pack's Price for only while it costs what the shop's item costs: re-priced to 1c each it reads 1; one with neither key nor source (a marketplace copy from before 0.4.0) is found by its name, Candles at 5c reading 10, and another name reads 1",
      JSON.stringify({ repriced: x.repriced, keyless: x.keyless, keylessOther: x.keylessOther }));
    ok(h && x.stacks?.same === true && x.stacks.other === false && x.merged?.length === 1 && has(x.merged[0], { qty: 20, stored: null, sells: 5 }),
      "a new copy (Price for 10) joins the older one's stack: one row of Candles ×20 selling for 5c; one priced for 5 at a time would not join",
      JSON.stringify({ stacks: x.stacks, merged: x.merged }));
    ok(h && has(x.pitons, { qty: 10, cost: 1, stored: null, priceFor: 1, unit: 1, sells: 5, slots: 1 }),
      "a GM's Probe Pitons, Per slot 10 and priced 1c each with Price for blank, still fill one slot and sell ×10 for 5c, half of each one's price",
      JSON.stringify(x.pitons ?? null));
    ok(h && has(x.tapers, { stored: 3, priceFor: 3, unit: 2, sells: 3 }) && x.override === 5,
      "a Price for written in wins: Probe Tapers, 3 for 6c, sell ×3 for 3c; a copy of the shop's Candles with Price for 5 reads 5, not the pack's 10",
      JSON.stringify({ tapers: x.tapers, override: x.override }));
    ok(h && has(x.pouch, { priceFor: 10, unit: 3, value: 12, sells: 12, one: 3, canSell: true }),
      "treasure, a Probe Gem Pouch of 4 from a price of 30c for 10: it counts 12c for treasure XP and sells for its full 12c, one gem 3c",
      JSON.stringify(x.pouch ?? null));
    const mk = x.market ?? {};
    ok(h && (mk.skipped || (mk.shop && mk.cost === 5 && mk.pressed && mk.coins === 0 && has(mk.item, { qty: 10, stored: 10, priceFor: 10, sells: 2 }))),
      `Alice's knave buys the shop's Candles in the marketplace for 5c: Candles ×10, Price for 10, worth 2c to sell${mk.skipped ? " (skipped: the world has its own Gear aisle, or hides it)" : ""}`,
      JSON.stringify(mk));
    ok(h && p?.seen && p.button && p.first === p.want10 && p.three === p.want3 && p.ten === p.want10 && p.gone && p.coins === 2
      && after?.coins === 2 && after.candles === 0,
      "Alice's own Sell window on her Candles row says 10 × Candles sells for 2c, 3 for 0c, and selling all 10 pays her 2c and takes the row",
      JSON.stringify({ p, after }));
    const sh = x.sheet ?? {};
    ok(h && sh.field && sh.value === "" && sh.placeholder === "10" && sh.label === sh.wantLabel && sh.tip === "KNAVERY.PriceForTip" && sh.afterBundle,
      "the item sheet has Price for right after Per slot, blank, showing the shop's 10 for an older copy of the Candles, with its tooltip",
      JSON.stringify(sh));
    ok(h && sh.typed === 4 && sh.typedSells === 12 && sh.cleared === null && sh.clearedValue === "" && sh.clearedPlaceholder === "10" && sh.clearedSells === 5,
      "typed on the sheet, Price for 4 is stored and the 20 candles sell for 12c; saved blank it is stored blank (null, never 0) and reads the pack's 10 again",
      JSON.stringify(sh));
    ok(h && x.guide?.sheet && x.guide.selling && x.guide.players,
      "the Guide's item sheet part has Price for, its Treasure and selling says a bundle's price is for the lot, and the players' Inventory has Selling",
      JSON.stringify(x.guide ?? null));
    ok(h && restored === true, "the rules and the player marketplace switch are put back; every actor and chat card the part made is deleted", JSON.stringify({ restored }));
  });

  await section("48. A monster's claw or bite never breaks or wears on a natural 1 (user, 2026-12-20, \"fix the monster natural 1 claw breakage\"): the bestiary's Ghoul has its Claw and Bite marked Natural attack, the Hireling its Punch, and the Goblin's Weapon not; Create NPC's person punches with a marked Punch; the world stores the bestiary's marked ids, so a player's client reads them too; under Knave 2e with A natural 1 breaks the weapon on, the Ghoul's natural 1 with its Claw leaves it whole while the Goblin's breaks its Weapon; under Knave 1e the Claw keeps its quality and the Weapon loses a point; a player's natural 20 on a defend roll offers Break its weapon (2e) or Wear its weapon (1e) for the Goblin's Weapon and neither for the Ghoul's Claw; a Ghoul brought in before the mark (its Claw's box blank) reads the bestiary's by the item's id; a GM's own Probe Beast's Claw is no natural attack by its name, breaks, and once its sheet's box is ticked does not; the item sheet shows the box as it reads; the Guide says so.", async () => {
    let r = null;
    let restored = false;
    try {
      r = await writeInPage(gm, async ([sys, scale]) => {
        const ns = "base-knavery";
        const wait = (ms) => new Promise((res) => setTimeout(res, ms * scale));
        // Poll until fn() gives something, for at most ms (scaled like T()).
        const until = async (fn, ms) => {
          const end = Date.now() + ms * scale;
          let v = await fn();
          while (!v && Date.now() < end) { await new Promise((res) => setTimeout(res, 100)); v = await fn(); }
          return v;
        };
        const N = await import(`${sys}/natural.js`).catch(() => null);
        const R = await import(`${sys}/rules.js`);
        const Rolls = await import(`${sys}/rolls.js`);
        const keys = await import(`${sys}/keys.js`);
        // Kept for the cleanup, which runs even when the part throws: the rules and switches the part sets, the scene the
        // GM's canvas showed, and the actors, scene and chat cards it makes.
        const keep = globalThis.knProbeNatural = {
          rules: Object.fromEntries(R.RULE_KEYS.map((k) => [k, game.settings.get(ns, k)])),
          other: Object.fromEntries(["weapon-breaks-on-1", "defend-roll", "roll-damage-default", "weapon-mods"]
            .filter((k) => game.settings.settings.has(`${ns}.${k}`)).map((k) => [k, game.settings.get(ns, k)])),
          viewed: canvas.scene?.id ?? null, actors: [], scene: null, messages: game.messages.map((m) => m.id),
        };
        const helpers = typeof N?.isNatural === "function";
        const out = { helpers };
        // The bestiary's Ghoul (Claw ×2, Bite) and Goblin (Weapon), as the pack holds them.
        const pack = game.packs.get(`${ns}.monsters`);
        const index = await pack.getIndex();
        const idOf = (name) => index.find((e) => e.name === name)?._id ?? null;
        const ghoulPack = await pack.getDocument(idOf("Ghoul"));
        const goblinPack = await pack.getDocument(idOf("Goblin"));
        const packClaw = ghoulPack?.items.find((i) => i.name === "Claw");
        out.pack = {
          claw: packClaw?.system.natural ?? null, bite: ghoulPack?.items.find((i) => i.name === "Bite")?.system.natural ?? null,
          weapon: goblinPack?.items.find((i) => i.name === "Weapon")?.system.natural ?? null,
          punch: (await pack.getDocument(idOf("Hireling")))?.items.find((i) => i.name === "Punch")?.system.natural ?? null,
        };
        // Into the world as a GM drags them in (the items keep their ids), and a Ghoul whose Claw's box is blank, as one
        // brought in before the mark.
        const bring = async (id, name) => {
          const a = await game.actors.importFromCompendium(pack, id, { name });
          keep.actors.push(a.id);
          return a;
        };
        const ghoul = await bring(idOf("Ghoul"), "Probe Ghoul");
        const goblin = await bring(idOf("Goblin"), "Probe Goblin");
        const old = await bring(idOf("Ghoul"), "Probe Old Ghoul");
        const claw = ghoul.items.find((i) => i.name === "Claw");
        const weapon = goblin.items.find((i) => i.name === "Weapon");
        const oldClaw = old.items.find((i) => i.name === "Claw");
        await oldClaw.update({ "system.natural": null }, { knNoLog: true });
        const beast = await Actor.implementation.create({ name: "Probe Beast", type: "npc", system: { role: "monster", level: 2, hp: { value: 8, max: 8 } } });
        keep.actors.push(beast.id);
        const [beastClaw] = await beast.createEmbeddedDocuments("Item", [{ name: "Claw", type: "weapon", system: { damage: "d4", attackType: "melee", slots: 0, equipped: true } }], { knNoLog: true });
        out.reads = helpers ? {
          claw: N.isNatural(claw), weapon: N.isNatural(weapon), old: N.isNatural(oldClaw), oldStored: oldClaw.system.natural === undefined ? "missing" : oldClaw.system.natural,
          sameId: oldClaw.id === packClaw?.id, beast: N.isNatural(beastClaw),
          stored: (game.settings.settings.has(`${ns}.natural-attacks`) ? game.settings.get(ns, "natural-attacks") : []).includes(packClaw?.id ?? "-"),
        } : null;
        out.ids = { oldClaw: oldClaw.id };
        if (!helpers) return out;
        // Create NPC's person, with the punch it gives a person, a companion and the hireling lines that fight with one.
        const person = await game.knavery.createNpc({ kind: "person", name: "Probe Natural Person" });
        if (person) keep.actors.push(person.id);
        const punch = person?.items.find((i) => i.type === "weapon" && i.system.damage === "d2");
        out.person = { has: !!punch, stored: punch ? (punch.system.natural ?? "blank") : null, reads: punch ? N.isNatural(punch) : null };

        // An attack from the monster's own d20 (the Attack window's Normal pressed), its die forced to `face`.
        const attack = async (actor, itemId, face) => {
          const item = actor.items.get(itemId);
          const before = new Set(game.messages.map((m) => m.id));
          const open = new Set(document.querySelectorAll(".knavery-roll-prompt"));
          const real = CONFIG.Dice.randomUniform;
          CONFIG.Dice.randomUniform = () => (20.5 - face) / 20; // a die's face is ceil((1 - u) × faces)
          try {
            const pr = Rolls.rollAttack(actor, item);
            const dlg = await until(() => [...document.querySelectorAll(".knavery-roll-prompt")].find((d) => !open.has(d)), 6000);
            const dmg = dlg?.querySelector('input[name="rollDamage"]');
            if (dmg) dmg.checked = false;
            dlg?.querySelector('footer button[data-action="normal"]')?.click();
            await pr;
          } finally { CONFIG.Dice.randomUniform = real; }
          const m = await until(() => game.messages.contents.findLast((x) => !before.has(x.id) && x.getFlag(ns, "attack")), 6000);
          const card = m ? (await m.renderHTML()).querySelector(".knavery-roll-card") : null;
          const now = actor.items.get(itemId);
          return {
            natural: m?.getFlag(ns, "attack")?.natural ?? null, broken: now.system.broken === true, wear: now.system.wear ?? 0,
            fumble: !!card?.querySelector(".card-note.fumble"), broke: !!card?.querySelector(".card-note.broke"),
          };
        };
        const reset = (item) => item.update({ "system.broken": false, "system.wear": 0 }, { knNoLog: true });
        const set = async (k, v) => { if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v); };

        // Knave 2e, a natural 1 breaking the weapon.
        await R.applyRules("2e");
        await set("weapon-breaks-on-1", true);
        await set("weapon-mods", false);
        await set("roll-damage-default", false);
        out.e2 = { claw: await attack(ghoul, claw.id, 1), weapon: await attack(goblin, weapon.id, 1), old: await attack(old, oldClaw.id, 1) };
        out.e2.beast = await attack(beast, beastClaw.id, 1);
        await reset(goblin.items.get(weapon.id));
        await reset(beast.items.get(beastClaw.id));

        // The box on the item sheets, as each reads; then ticked on the Probe Beast's Claw.
        const sheetBox = async (item) => {
          await item.sheet.render({ force: true });
          const box = await until(() => item.sheet.element?.querySelector('input[name="system.natural"]'), 5000);
          return box ?? null;
        };
        const boxes = {};
        for (const [k, it] of [["claw", claw], ["weapon", weapon], ["old", oldClaw], ["beast", beastClaw]]) {
          const b = await sheetBox(it);
          boxes[k] = b ? b.checked : "missing";
          if (k !== "beast") await it.sheet.close();
        }
        const bBox = beastClaw.sheet.element?.querySelector('input[name="system.natural"]');
        if (bBox) {
          bBox.checked = true;
          bBox.dispatchEvent(new Event("change", { bubbles: true }));
        }
        boxes.ticked = await until(() => beast.items.get(beastClaw.id)?.system.natural === true, 5000) === true;
        await beastClaw.sheet.close();
        out.boxes = boxes;
        out.e2.beastTicked = await attack(beast, beastClaw.id, 1);

        // Knave 1e: a natural 1 costs a point of quality.
        await R.applyRules("1e");
        out.e1 = { claw: await attack(ghoul, claw.id, 1), weapon: await attack(goblin, weapon.id, 1) };
        await reset(goblin.items.get(weapon.id));
        await reset(ghoul.items.get(claw.id));

        // A player's defend roll: a natural 20 against each, from tokens on a scene the GM's canvas shows.
        await set("defend-roll", true);
        const knave = await Actor.implementation.create({ name: "Probe Natural Knave", type: "character" });
        keep.actors.push(knave.id);
        const scene = await Scene.implementation.create({ name: "Probe Natural Scene", width: 1200, height: 800, grid: { size: 100 }, tokenVision: false });
        keep.scene = scene.id;
        await scene.view();
        await until(() => canvas.ready && canvas.scene?.id === scene.id, 15000);
        const place = async (actor, x) => (await scene.createEmbeddedDocuments("Token", [(await actor.getTokenDocument({ x, y: 200 })).toObject()]))[0];
        const tGhoul = await place(ghoul, 200);
        const tGoblin = await place(goblin, 400);
        await place(knave, 600);
        const tOld = await place(old, 800);
        await until(() => canvas.tokens.get(tGhoul.id) && canvas.tokens.get(tGoblin.id) && canvas.tokens.get(tOld.id), 8000);
        const defend = async (tok, attackId) => {
          const before = new Set(game.messages.map((m) => m.id));
          const real = CONFIG.Dice.randomUniform;
          CONFIG.Dice.randomUniform = () => (20.5 - 20) / 20;
          try {
            await game.knavery.rollDefend(knave, { attackerId: tok.id, attackId, edge: "normal", rollDamage: false });
          } finally { CONFIG.Dice.randomUniform = real; }
          const m = await until(() => game.messages.contents.findLast((x) => !before.has(x.id) && x.getFlag(ns, "defend")), 6000);
          const card = m ? (await m.renderHTML()).querySelector(".knavery-roll-card") : null;
          const f = m?.getFlag(ns, "defend") ?? null;
          return {
            natural: f?.natural ?? null, breaks: f?.breaks ?? null, wear: f?.wear ?? null,
            breakBtn: !!card?.querySelector("[data-kn-break-weapon]"), wearBtn: !!card?.querySelector("[data-kn-wear-weapon]"),
            natural20: !!card?.querySelector(".kn-defend-natural"), note: !!card?.querySelector(".kn-defend-weapon-note"),
          };
        };
        out.d1 = { claw: await defend(tGhoul, claw.id), weapon: await defend(tGoblin, weapon.id) };
        await R.applyRules("2e");
        out.d2 = { claw: await defend(tGhoul, claw.id), weapon: await defend(tGoblin, weapon.id), old: await defend(tOld, oldClaw.id) };

        // The Guide: Quality and breakage on the Combat page, and the item sheet's part.
        const guide = await game.packs.get(`${ns}.guide`).getDocuments();
        const guideText = (title, id) => {
          const page = keys.findByKey(guide[0].pages, title);
          const body = page ? new DOMParser().parseFromString(page.text.content, "text/html").body : null;
          let text = "";
          for (let el = body?.querySelector(`h2#${id}`)?.nextElementSibling; el && el.tagName !== "H2"; el = el.nextElementSibling) text += `${el.textContent}\n`;
          return text;
        };
        const breakage = guideText("Combat, Damage and Morale (GM)", "combat-quality-and-breakage");
        const sheet = guideText("Items, Careers and the Marketplace (GM)", "items-the-item-sheet");
        out.guide = { breakage: /Natural attack/.test(breakage) && /this system's reading/.test(breakage), sheet: /Natural attack/.test(sheet) };
        return out;
      }, [SYS, TIME_SCALE], { label: "part 48's setup" });
      // A player's client, which may not open the bestiary: a blank box on a copy of its Claw reads natural all the same.
      if (r?.ids?.oldClaw) {
        r.alice = await alice.evaluate(async ([sys, id]) => {
          const N = await import(`${sys}/natural.js`).catch(() => null);
          if (typeof N?.isNatural !== "function") return null;
          return {
            visible: game.packs.get("base-knavery.monsters")?.visible ?? null,
            old: N.isNatural({ type: "weapon", id, system: { natural: null } }),
            unticked: N.isNatural({ type: "weapon", id, system: { natural: false } }),
            other: N.isNatural({ type: "weapon", id: "zzzzzzzzzzzzzzzz", system: { natural: null } }),
          };
        }, [SYS, r.ids.oldClaw]);
      }
    } finally {
      // The rules and switches put back, the GM's canvas on its scene again; every actor, the scene and chat card gone.
      restored = await writeInPage(gm, async ([scale]) => {
        const ns = "base-knavery";
        const keep = globalThis.knProbeNatural;
        if (!keep) return false;
        for (const a of keep.actors.map((id) => game.actors.get(id)).filter(Boolean)) {
          for (const i of a.items) await i.sheet?.close();
          await a.sheet?.close();
        }
        const settings = { ...keep.rules, ...keep.other };
        for (const [k, v] of Object.entries(settings)) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        const back = game.scenes.get(keep.viewed) ?? game.scenes.active;
        if (back && canvas.scene?.id !== back.id) await back.view();
        if (keep.scene) await game.scenes.get(keep.scene)?.delete();
        for (const id of keep.actors) await game.actors.get(id)?.delete();
        // Twice: a card from the last write may land just after the first sweep.
        for (let i = 0; i < 2; i++) {
          const fresh = game.messages.filter((m) => !keep.messages.includes(m.id)).map((m) => m.id);
          if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
          await new Promise((res) => setTimeout(res, 500 * scale));
        }
        delete globalThis.knProbeNatural;
        return Object.entries(settings).every(([k, v]) => game.settings.get(ns, k) === v)
          && keep.actors.every((id) => !game.actors.has(id)) && !game.scenes.has(keep.scene)
          && game.messages.every((m) => keep.messages.includes(m.id));
      }, [TIME_SCALE], { label: "part 48's cleanup" }).catch(() => false);
    }
    const x = r ?? {};
    const h = x.helpers === true;
    const has = (o, want) => !!o && Object.entries(want).every(([k, v]) => o[k] === v);
    ok(h && x.pack?.claw === true && x.pack.bite === true && x.pack.punch === true && x.pack.weapon !== true,
      "the bestiary's Ghoul has its Claw and Bite marked Natural attack, its Hireling its Punch; the Goblin's Weapon is not", JSON.stringify(x.pack ?? null));
    ok(h && has(x.reads, { claw: true, weapon: false, old: true, oldStored: null, sameId: true, beast: false, stored: true }),
      "brought into the world, the Claw reads natural and the Weapon not; the world stores the bestiary's marked ids, so a Ghoul's Claw with the box blank (from before the mark) reads natural by its item id; a GM's own Probe Beast's Claw is no natural attack by its name",
      JSON.stringify(x.reads ?? null));
    ok(h && has(x.person, { has: true, stored: true, reads: true }), "Create NPC's person carries a Punch marked Natural attack", JSON.stringify(x.person ?? null));
    ok(h && has(x.alice, { visible: false, old: true, unticked: false, other: false }),
      "on Alice's client, which may not open the bestiary, a blank box on a copy of its Claw reads natural; unticked it reads no, and so does any other weapon",
      JSON.stringify(x.alice ?? null));
    ok(h && has(x.e2?.claw, { natural: 1, broken: false, fumble: true, broke: false }) && has(x.e2?.old, { natural: 1, broken: false, broke: false }),
      "Knave 2e, A natural 1 breaks the weapon on: the Ghoul's natural 1 with its Claw says A natural 1 and leaves it whole, the older Ghoul's too",
      JSON.stringify({ claw: x.e2?.claw, old: x.e2?.old }));
    ok(h && has(x.e2?.weapon, { natural: 1, broken: true, broke: true }) && has(x.e2?.beast, { natural: 1, broken: true, broke: true }),
      "the Goblin's natural 1 breaks its Weapon, and the Probe Beast's unmarked Claw breaks", JSON.stringify({ weapon: x.e2?.weapon, beast: x.e2?.beast }));
    ok(h && has(x.boxes, { claw: true, weapon: false, old: true, beast: false, ticked: true }) && has(x.e2?.beastTicked, { natural: 1, broken: false, broke: false }),
      "the item sheet's Natural attack box shows each as it reads (the older Ghoul's Claw ticked); ticked on the Probe Beast's Claw, it is stored and its next natural 1 leaves it whole",
      JSON.stringify({ boxes: x.boxes, after: x.e2?.beastTicked }));
    ok(h && has(x.e1?.claw, { natural: 1, wear: 0, broken: false }) && has(x.e1?.weapon, { natural: 1, wear: 1, broken: false }),
      "Knave 1e: the Ghoul's natural 1 costs its Claw nothing; the Goblin's costs its Weapon a point of quality", JSON.stringify(x.e1 ?? null));
    ok(h && has(x.d1?.weapon, { natural: 20, wear: true, wearBtn: true }) && has(x.d1?.claw, { natural: 20, wear: false, wearBtn: false, breakBtn: false, natural20: true, note: false }),
      "Knave 1e defend roll, natural 20: Wear its weapon for the Goblin's Weapon; against the Ghoul's Claw no button, only A natural 20",
      JSON.stringify(x.d1 ?? null));
    ok(h && has(x.d2?.weapon, { natural: 20, breaks: true, breakBtn: true }) && has(x.d2?.claw, { natural: 20, breaks: false, breakBtn: false, wearBtn: false, natural20: true, note: false })
      && has(x.d2?.old, { natural: 20, breaks: false, breakBtn: false, natural20: true, note: false }),
      "Knave 2e defend roll, natural 20: Break its weapon for the Goblin's Weapon; against the Ghoul's Claw, and the older Ghoul's with its box blank, no button and no note that it breaks, only A natural 20",
      JSON.stringify(x.d2 ?? null));
    ok(h && x.guide?.breakage && x.guide.sheet, "the Guide's Quality and breakage names the Natural attack box as this system's reading, and its item sheet part lists it",
      JSON.stringify(x.guide ?? null));
    ok(h && restored === true, "the rules and switches are put back, the GM's canvas shows its scene again, and every actor, the scene and chat card the part made is deleted",
      JSON.stringify({ restored }));
  });

  await section("49. A Knave 1e natural 20 that misses, and DEX for ranged attacks for every attacker (user, 2026-12-20): under Knave 1e a knave's natural 20 against a target whose AC it cannot beat says Miss and only \"A natural 20.\", with no critical-hit line, no Wear armor and no crit in its flags; against a target it beats, and with no target, the critical hit as before; under Knave 2e a natural 20 that misses says neither; with DEX for ranged attacks on, a hireling with ability scores shoots its bow with DEX (Ranged DEX +3, the roll adding 3) and a player defending against its Another attack, ranged, must beat 13; the rule off, WIS (+0, beat 10); the rule's hint and the Guide say NPCs too, and the Guide says a 1e natural 20 that misses is only a natural 20.", async () => {
    let r = null;
    let restored = false;
    try {
      r = await writeInPage(gm, async ([sys, scale]) => {
        const ns = "base-knavery";
        const L = (k) => game.i18n.localize(k);
        // Poll until fn() gives something, for at most ms (scaled like T()).
        const until = async (fn, ms) => {
          const end = Date.now() + ms * scale;
          let v = await fn();
          while (!v && Date.now() < end) { await new Promise((res) => setTimeout(res, 100)); v = await fn(); }
          return v;
        };
        const R = await import(`${sys}/rules.js`);
        const Rolls = await import(`${sys}/rolls.js`);
        const keys = await import(`${sys}/keys.js`);
        // Kept for the cleanup, which runs even when the part throws: the rules and switches the part sets, the scene the
        // GM's canvas showed, and the actors, scene and chat cards it makes.
        const keep = globalThis.knProbeCritDex = {
          rules: Object.fromEntries(R.RULE_KEYS.map((k) => [k, game.settings.get(ns, k)])),
          other: Object.fromEntries(["dex-ranged", "dex-ac", "defend-roll", "roll-damage-default", "weapon-mods"]
            .filter((k) => game.settings.settings.has(`${ns}.${k}`)).map((k) => [k, game.settings.get(ns, k)])),
          viewed: canvas.scene?.id ?? null, actors: [], scene: null, messages: game.messages.map((m) => m.id),
        };
        const set = async (k, v) => { if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v); };
        const out = {
          want: {
            crit: L("KNAVERY.Roll.Natural20"), miss: L("KNAVERY.Roll.Natural20Miss"), missLabel: L("KNAVERY.Roll.Miss"), hitLabel: L("KNAVERY.Roll.Hit"),
            dex: `${L("KNAVERY.Ranged")} ${L("KNAVERY.AbilityShort.DEX")} +3`, wis: `${L("KNAVERY.Ranged")} ${L("KNAVERY.AbilityShort.WIS")} +0`,
          },
        };
        await set("roll-damage-default", false);
        await set("weapon-mods", false);
        await set("dex-ac", false);
        await set("dex-ranged", false);
        await set("defend-roll", true);

        // A knave with STR +2 and a sword; a wall whose AC for now is 30 and a soft target of AC 11; a hireling with
        // ability scores (STR +1, DEX +3, WIS +0) and a bow.
        const knave = await Actor.implementation.create({ name: "Probe Crit Knave", type: "character", system: { abilities: { STR: { value: 2 } } } });
        keep.actors.push(knave.id);
        const [sword] = await knave.createEmbeddedDocuments("Item", [{ name: "Probe Crit Sword", type: "weapon", system: { damage: "d6", attackType: "melee", slots: 1, equipped: true } }], { knNoLog: true });
        const wall = await Actor.implementation.create({ name: "Probe Crit Wall", type: "npc", system: { role: "monster", level: 1, hp: { value: 30, max: 30 }, acOverride: 30 } });
        keep.actors.push(wall.id);
        const soft = await Actor.implementation.create({ name: "Probe Crit Soft", type: "npc", system: { role: "monster", level: 1, hp: { value: 30, max: 30 }, armorClass: 11 } });
        keep.actors.push(soft.id);
        const hire = await Actor.implementation.create({
          name: "Probe Dex Hireling", type: "npc",
          system: { role: "hireling", level: 1, hp: { value: 5, max: 5 }, useAbilities: true, abilities: { STR: { value: 1 }, DEX: { value: 3 }, WIS: { value: 0 } } },
        });
        keep.actors.push(hire.id);
        const [bow] = await hire.createEmbeddedDocuments("Item", [{ name: "Probe Dex Bow", type: "weapon", system: { damage: "d6", attackType: "ranged", slots: 2, equipped: true } }], { knNoLog: true });
        out.setup = { str: knave.abilityBonus("STR"), wallAc: wall.system.ac, softAc: soft.system.ac, dex: hire.abilityBonus("DEX"), wis: hire.abilityBonus("WIS") };

        // Their tokens, on a scene the GM's canvas shows.
        const scene = await Scene.implementation.create({ name: "Probe Crit Scene", width: 1200, height: 800, grid: { size: 100 }, tokenVision: false });
        keep.scene = scene.id;
        await scene.view();
        await until(() => canvas.ready && canvas.scene?.id === scene.id, 15000);
        const place = async (actor, x) => (await scene.createEmbeddedDocuments("Token", [(await actor.getTokenDocument({ x, y: 200 })).toObject()]))[0];
        const tKnave = await place(knave, 200);
        const tWall = await place(wall, 400);
        const tSoft = await place(soft, 600);
        const tHire = await place(hire, 800);
        await until(() => [tKnave, tWall, tSoft, tHire].every((t) => canvas.tokens.get(t.id)), 8000);

        // An attack from the actor's own d20 (the Attack window's Normal pressed, its Target chosen), the die forced to `face`.
        const attack = async (actor, itemId, face, targetId) => {
          const item = actor.items.get(itemId);
          const before = new Set(game.messages.map((m) => m.id));
          const open = new Set(document.querySelectorAll(".knavery-roll-prompt"));
          const real = CONFIG.Dice.randomUniform;
          let options = null;
          CONFIG.Dice.randomUniform = () => (20.5 - face) / 20; // a die's face is ceil((1 - u) × faces)
          try {
            const pr = Rolls.rollAttack(actor, item);
            const dlg = await until(() => [...document.querySelectorAll(".knavery-roll-prompt")].find((d) => !open.has(d)), 6000);
            const dmg = dlg?.querySelector('input[name="rollDamage"]');
            if (dmg) dmg.checked = false;
            const sel = dlg?.querySelector('select[name="target"]');
            options = sel ? [...sel.options].map((o) => o.value) : null;
            if (sel) sel.value = targetId ?? "";
            dlg?.querySelector('footer button[data-action="normal"]')?.click();
            await pr;
          } finally { CONFIG.Dice.randomUniform = real; }
          const m = await until(() => game.messages.contents.findLast((x) => !before.has(x.id) && x.getFlag(ns, "attack")), 6000);
          const card = m ? (await m.renderHTML()).querySelector(".knavery-roll-card") : null;
          const f = m?.getFlag(ns, "attack") ?? null;
          return {
            listed: targetId ? (options?.includes(targetId) ?? false) : true,
            natural: f?.natural ?? null, crit: f?.crit ?? null, total: m?.rolls?.[0]?.total ?? null,
            label: card?.querySelector(".target-name")?.closest("li")?.querySelector("strong")?.textContent?.trim() ?? "",
            critLine: card?.querySelector(".card-note.crit")?.textContent?.trim() ?? null,
            missLine: card?.querySelector(".card-note.kn-natural-miss")?.textContent?.trim() ?? null,
            wearBtn: !!card?.querySelector("[data-kn-wear]"), rollBtn: !!card?.querySelector("[data-kn-roll-damage]"),
          };
        };
        // The knave's defend roll against the hireling's Another attack, ranged, its die forced to 10.
        const defend = async () => {
          const before = new Set(game.messages.map((m) => m.id));
          const real = CONFIG.Dice.randomUniform;
          CONFIG.Dice.randomUniform = () => (20.5 - 10) / 20;
          try {
            await game.knavery.rollDefend(knave, { attackerId: tHire.id, attackId: "other", mode: "ranged", otherDamage: "d4", edge: "normal", rollDamage: false });
          } finally { CONFIG.Dice.randomUniform = real; }
          const m = await until(() => game.messages.contents.findLast((x) => !before.has(x.id) && x.getFlag(ns, "defend")), 6000);
          const f = m?.getFlag(ns, "defend") ?? null;
          return { beat: f?.beat ?? null, mode: f?.mode ?? null };
        };

        // Knave 1e: a hit must beat the AC. The knave's natural 20 totals 22.
        await R.applyRules("1e");
        out.e1 = { miss: await attack(knave, sword.id, 20, tWall.id), hit: await attack(knave, sword.id, 20, tSoft.id), none: await attack(knave, sword.id, 20, null) };
        // Knave 2e has no critical hits.
        await R.applyRules("2e");
        out.e2 = { miss: await attack(knave, sword.id, 20, tWall.id) };

        // DEX for ranged attacks, on and then off: the hireling's bow and the knave's defend roll against its Another attack.
        await set("dex-ranged", true);
        const on = Rolls.attackRow(hire, hire.items.get(bow.id));
        out.dexOn = { row: `${on.kind} ${on.ability} ${on.bonus}`, shot: await attack(hire, bow.id, 10, null), defend: await defend() };
        await set("dex-ranged", false);
        const off = Rolls.attackRow(hire, hire.items.get(bow.id));
        out.dexOff = { row: `${off.kind} ${off.ability} ${off.bonus}`, shot: await attack(hire, bow.id, 10, null), defend: await defend() };

        // The rule's hint and the Guide.
        const guide = await game.packs.get(`${ns}.guide`).getDocuments();
        const guideText = (title, id) => {
          const page = keys.findByKey(guide[0].pages, title);
          const body = page ? new DOMParser().parseFromString(page.text.content, "text/html").body : null;
          let text = "";
          for (let el = body?.querySelector(`h2#${id}`)?.nextElementSibling; el && el.tagName !== "H2"; el = el.nextElementSibling) text += `${el.textContent}\n`;
          return text;
        };
        const homebrew = guideText("Rules: Knave, Knave 2e or a Mix (GM)", "rules-homebrew-rules");
        const breakage = guideText("Combat, Damage and Morale (GM)", "combat-quality-and-breakage");
        out.text = {
          hint: /NPC/.test(L("KNAVERY.Settings.DexRangedHint")) && !/character's/.test(L("KNAVERY.DefendRoll.ModeTip")),
          guideDex: /DEX for ranged attacks[^\n]*NPC's with ability scores too/.test(homebrew),
          guideCrit: /one that misses every target[^\n]*only a natural 20/.test(breakage),
        };
        return out;
      }, [SYS, TIME_SCALE], { label: "part 49's setup" });
    } finally {
      // The rules and switches put back, the GM's targets cleared and its canvas on its scene again; every actor, the
      // scene and chat card gone.
      restored = await writeInPage(gm, async ([scale]) => {
        const ns = "base-knavery";
        const keep = globalThis.knProbeCritDex;
        if (!keep) return false;
        for (const p of [...document.querySelectorAll(".knavery-roll-prompt")]) foundry.applications.instances.get(p.id)?.close();
        canvas.tokens?.setTargets([], { mode: "replace" });
        const settings = { ...keep.rules, ...keep.other };
        for (const [k, v] of Object.entries(settings)) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        const back = game.scenes.get(keep.viewed) ?? game.scenes.active;
        if (back && canvas.scene?.id !== back.id) await back.view();
        if (keep.scene) await game.scenes.get(keep.scene)?.delete();
        for (const id of keep.actors) await game.actors.get(id)?.delete();
        // Twice: a card from the last write may land just after the first sweep.
        for (let i = 0; i < 2; i++) {
          const fresh = game.messages.filter((m) => !keep.messages.includes(m.id)).map((m) => m.id);
          if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
          await new Promise((res) => setTimeout(res, 500 * scale));
        }
        delete globalThis.knProbeCritDex;
        return Object.entries(settings).every(([k, v]) => game.settings.get(ns, k) === v) && game.user.targets.size === 0
          && keep.actors.every((id) => !game.actors.has(id)) && !game.scenes.has(keep.scene)
          && game.messages.every((m) => keep.messages.includes(m.id));
      }, [TIME_SCALE], { label: "part 49's cleanup" }).catch(() => false);
    }
    const x = r ?? {};
    const w = x.want ?? {};
    const has = (o, want) => !!o && Object.entries(want).every(([k, v]) => o[k] === v);
    ok(has(x.setup, { str: 2, wallAc: 30, softAc: 11, dex: 3, wis: 0 }), "the setup: the knave's STR +2, the wall's AC 30, the soft target's AC 11, the hireling's DEX +3 and WIS +0",
      JSON.stringify(x.setup ?? null));
    ok(has(x.e1?.miss, { listed: true, natural: 20, total: 22, crit: false, critLine: null, missLine: w.miss, wearBtn: false, rollBtn: false }) && x.e1.miss.label === w.missLabel,
      "Knave 1e: the knave's natural 20 (22) against the wall's AC 30 says Miss and only \"A natural 20.\": no critical-hit line, no Wear armor, no Roll damage, no crit in its flags",
      JSON.stringify({ got: x.e1?.miss ?? null, want: { miss: w.miss, label: w.missLabel } }));
    ok(has(x.e1?.hit, { listed: true, natural: 20, crit: true, critLine: w.crit, missLine: null, wearBtn: true }) && x.e1.hit.label === w.hitLabel,
      "against the soft target's AC 11 the natural 20 hits and is the critical hit as before, Wear armor on the card", JSON.stringify(x.e1?.hit ?? null));
    ok(has(x.e1?.none, { natural: 20, crit: true, critLine: w.crit, missLine: null }), "with no target the natural 20 is a critical hit, as before", JSON.stringify(x.e1?.none ?? null));
    ok(has(x.e2?.miss, { listed: true, natural: 20, crit: false, critLine: null, missLine: null }) && x.e2.miss.label === w.missLabel,
      "Knave 2e: a natural 20 that misses shows neither line, Knave 2e having no critical hits", JSON.stringify(x.e2?.miss ?? null));
    ok(!!w.dex && x.dexOn?.row === w.dex && x.dexOn.shot?.total === 13 && x.dexOn.defend?.beat === 13 && x.dexOn.defend.mode === "ranged",
      "DEX for ranged attacks on: the hireling's bow reads Ranged DEX +3 and its natural 10 totals 13; a player defending against its Another attack, ranged, must beat 13",
      JSON.stringify({ got: x.dexOn ?? null, want: w.dex }));
    ok(!!w.wis && x.dexOff?.row === w.wis && x.dexOff.shot?.total === 10 && x.dexOff.defend?.beat === 10,
      "the rule off: the bow reads Ranged WIS +0 and totals 10; the defend roll must beat 10", JSON.stringify({ got: x.dexOff ?? null, want: w.wis }));
    ok(has(x.text, { hint: true, guideDex: true, guideCrit: true }),
      "the rule's hint and the Guide's Homebrew Rules say NPCs roll DEX too, and the Defend window's Melee or Ranged tooltip no longer says a character's; the Guide's Quality and breakage says a Knave 1e natural 20 that misses every target is only a natural 20",
      JSON.stringify(x.text ?? null));
    ok(restored === true, "the rules and switches are put back, the GM's targets cleared, its canvas on its scene again, and every actor, the scene and chat card the part made is deleted",
      JSON.stringify({ restored }));
  });

  await section("50. Review #5 fixes: Dropped Items never joins a fight and a module's actor rolls a plain d20, so Roll All works; a hotbar macro is reused only when this user may run it (the GM never gets Alice's) and names the item by its uuid, an unlinked token's own copy; an emptied stack (×0) is not given, dropped or dragged, and Give never offers a pile; the drop line names a monster only as its nameplate shows it, a hidden token's told only to the GMs; a double press lights one torch, and a lantern takes one flask; gear on a mule cannot be equipped and its sheet has no Equipped box; a requested roll in Self mode reaches the GM; two half-slot items share one wounded slot with no Wound row beside them; the shop's purse follows the knave; a scene's darkness change swaps a token's own light and its torch; a Knave 1e table pasted in another language reads as the shipped rows; the Knave sheets are offered only for their own types; three plurals, the players' title and the Guide's three slips.", async () => {
    let r = null;
    let a = null;
    let g = null;
    let restored = false;
    try {
      r = await writeInPage(gm, async ([sys, scale]) => {
        const ns = "base-knavery";
        const L = (k) => game.i18n.localize(k);
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        // Poll until fn() gives something, for at most ms (scaled like T()).
        const until = async (fn, ms) => {
          const end = Date.now() + ms * scale;
          let v = await fn();
          while (!v && Date.now() < end) { await wait(100); v = await fn(); }
          return v;
        };
        const R = await import(`${sys}/rules.js`);
        const I18N = await import(`${sys}/i18n.js`);
        const Off = await import(`${sys}/item-offer.js`);
        const Drop = await import(`${sys}/dropped.js`);
        const T = await import(`${sys}/treasure.js`);
        const Lights = await import(`${sys}/lights.js`);
        const Comp = await import(`${sys}/compendium.js`);
        const C = await import(`${sys}/config.js`);
        const M = await import(`${sys}/marketplace.js`);
        const keys = await import(`${sys}/keys.js`);
        // Kept for the cleanup, which runs even when the part throws.
        const keep = globalThis.knProbeR5 = {
          rules: Object.fromEntries(R.RULE_KEYS.map((k) => [k, game.settings.get(ns, k)])),
          other: Object.fromEntries(["token-light", "allow-player-marketplace"].map((k) => [k, game.settings.get(ns, k)])),
          actors: [], scenes: [], tables: [], combats: [], macros: [], messages: game.messages.map((m) => m.id),
          slots: { 49: game.user.hotbar?.[49] ?? null, 50: game.user.hotbar?.[50] ?? null },
        };
        const warned = [];
        const realWarn = ui.notifications.warn.bind(ui.notifications);
        ui.notifications.warn = (msg, opts) => {
          warned.push(opts?.format ? game.i18n.format(msg, opts.format) : (opts?.localize ? L(msg) : String(msg)));
          return realWarn(msg, opts);
        };
        const out = {};
        try {
          await game.settings.set(ns, "token-light", true);
          const alice = game.users.getName("Alice");
          const OWNER = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
          const mk = async (data) => {
            const made = await Actor.create(data, { knNoLog: true });
            keep.actors.push(made.id);
            return made;
          };
          const kind = (k) => ({ [ns]: { kind: k, key: k } });
          const knave = await mk({ name: "Probe R5 Knave", type: "character", ownership: { default: 0, [alice.id]: OWNER } });
          const other = await mk({ name: "Probe R5 Other", type: "character" });
          const pile = await mk({ name: "Probe R5 Pile", type: "pile" });
          // By name: from 14.369 the server makes a create's documents in a Promise.all over new ids, so they may come
          // back out of order.
          const made = await knave.createEmbeddedDocuments("Item", [
            { name: "Probe R5 Sword", type: "weapon", system: { damage: "d6", attackType: "melee" } },
            { name: "Probe R5 Arrows", type: "item", system: { quantity: 0, bundle: 20 }, flags: kind("arrows") },
            { name: "Probe R5 Torch Out", type: "item", system: { quantity: 0 }, flags: kind("torch") },
            { name: "Probe R5 Arrows Left", type: "item", system: { quantity: 5, bundle: 20 }, flags: kind("arrows") },
            { name: "Probe R5 Torch", type: "item", system: { quantity: 3 }, flags: kind("torch") },
            { name: "Probe R5 Lantern", type: "item", system: { uses: { value: 0, max: 3 } }, flags: kind("lantern") },
            { name: "Probe R5 Oil", type: "item", system: { quantity: 1 }, flags: kind("oil") },
            { name: "Probe R5 Gem", type: "item", system: { quantity: 1, cost: 20 } },
          ], { knNoLog: true });
          const named = (n) => made.find((i) => i.name === n);
          const [sword, arrows0, torch0, arrows5, torch3, lantern, flask] = ["Probe R5 Sword", "Probe R5 Arrows", "Probe R5 Torch Out",
            "Probe R5 Arrows Left", "Probe R5 Torch", "Probe R5 Lantern", "Probe R5 Oil"].map(named);
          // The last torch, lit at ×0 (a raw write: lighting at ×0 is refused).
          await torch0.update({ "system.lit": true }, { knNoLog: true });
          out.ids = { knave: knave.id, sword: sword.uuid, gem: named("Probe R5 Gem")?.id ?? null };

          // The combat: a pile is refused; a pile's formula would be a plain d20; Roll All under Individual works.
          await game.settings.set(ns, "initiative-rule", "individual");
          const goblin = await mk({ name: "Probe R5 Goblin", type: "npc" });
          const combat = await Combat.create({ scene: null });
          keep.combats.push(combat.id);
          await combat.createEmbeddedDocuments("Combatant", [{ actorId: pile.id }, { actorId: goblin.id }, { actorId: other.id }]);
          const Cls = CONFIG.Combatant.documentClass;
          out.combat = {
            cls: Cls.name, size: combat.combatants.size, pileIn: combat.combatants.some((c) => c.actorId === pile.id),
            pileFormula: new Cls({ actorId: pile.id }, { parent: combat })._getInitiativeFormula(),
            knaveFormula: combat.combatants.find((c) => c.actorId === other.id)?._getInitiativeFormula() ?? null,
            warned: warned.includes(game.i18n.format("KNAVERY.Dropped.NoCombat", { name: pile.name })),
          };
          try {
            await combat.rollAll();
            out.combat.rolled = combat.combatants.every((c) => Number.isFinite(c.initiative));
          } catch (err) { out.combat.rolled = `threw: ${err.message}`; }

          // An emptied stack: not offered, dropped or dragged; Give never offers a pile.
          const emptyWarn = (item) => game.i18n.format("KNAVERY.Notify.EmptyStack", { item: item.name });
          out.empty = {
            offer0: Off.canOfferItem(arrows0), offer5: Off.canOfferItem(arrows5), drop0: Drop.canDropItem(torch0),
            drop5: Drop.canDropItem(arrows5), sell0: T.canSell(arrows0),
            pileTarget: Off.canReceiveOffer(pile, knave), otherTarget: Off.canReceiveOffer(other, knave),
          };
          const before = warned.length;
          await Off.promptOfferTarget(arrows0);
          const offerWindow = [...foundry.applications.instances.values()].some((w) => w.element?.classList.contains("knavery-picker"));
          const pileCount = pile.items.size;
          const dropped = await Drop.dropItem(torch0, { pile });
          let dragged;
          try { dragged = await other.sheet._onDropItem({}, torch0); } catch (err) { dragged = `threw: ${err.message}`; }
          out.empty.refused = {
            offerWindow, dropped: dropped === null, dragged: dragged === null, stillThere: knave.items.has(torch0.id),
            otherHas: other.items.some((i) => i.name === torch0.name), pileSame: pile.items.size === pileCount,
            warnedOffer: warned.slice(before).includes(emptyWarn(arrows0)), warnedMove: warned.slice(before).filter((w) => w === emptyWarn(torch0)).length,
          };

          // A double press: one torch lit; an empty lantern takes one flask.
          const both = await Promise.all([Lights.lightItem(torch3), Lights.lightItem(torch3)]);
          out.flame = { results: both.map((x) => !!x), qty: torch3.system.quantity, lit: torch3.system.lit };
          try {
            const lan = await Promise.all([Lights.lightItem(lantern), Lights.lightItem(lantern)]);
            out.lantern = { results: lan.map((x) => !!x), flaskGone: !knave.items.has(flask.id), oil: lantern.system.uses?.value, lit: lantern.system.lit };
          } catch (err) { out.lantern = { threw: err.message }; }

          // Gear on a mule: never equipped, no Equipped box on its sheet; a character's shield keeps its box.
          const mule = await mk({ name: "Probe R5 Mule", type: "npc", system: { role: "transport", capacity: 10 } });
          const [mShield] = await mule.createEmbeddedDocuments("Item", [{ name: "Probe R5 Shield", type: "armor", system: { points: 1 } }]);
          const [kShield] = await other.createEmbeddedDocuments("Item", [{ name: "Probe R5 Shield", type: "armor", system: { points: 1 } }]);
          await mShield.update({ "system.equipped": true });
          const box = async (item) => {
            await item.sheet.render({ force: true });
            await until(() => item.sheet.rendered && item.sheet.element, 5000);
            const has = !!item.sheet.element?.querySelector('input[name="system.equipped"]');
            await item.sheet.close();
            return has;
          };
          out.equip = { mule: mShield.system.equipped, muleBox: await box(mShield), knaveBox: await box(kShield) };

          // The drop line: a hidden token's told only to the GMs, a monster named only as its nameplate shows it.
          const ogre = await mk({ name: "Probe R5 Ogre", type: "npc", prototypeToken: { actorLink: false } });
          await ogre.createEmbeddedDocuments("Item", [{ name: "Probe R5 Club", type: "weapon", system: { damage: "d6" } }]);
          const scene = await Scene.create({ name: "Probe R5 Scene", width: 1000, height: 1000, grid: { size: 100 } });
          keep.scenes.push(scene.id);
          const DM = CONST.TOKEN_DISPLAY_MODES;
          const tok = async (x, extra) => ({ ...(await ogre.getTokenDocument({ x, y: 100 })).toObject(), actorLink: false, ...extra });
          const toks = await scene.createEmbeddedDocuments("Token", [
            await tok(100, { hidden: true, displayName: DM.NONE }),
            await tok(300, { displayName: DM.ALWAYS, name: "Probe R5 Big Ogre" }),
          ]);
          const hid = toks.find((t) => t.hidden);
          const shown = toks.find((t) => !t.hidden);
          const seen = new Set(game.messages.map((m) => m.id));
          const d1 = await Drop.dropItem(hid.actor.items.contents[0], { pile });
          const d2 = await Drop.dropItem(shown.actor.items.contents[0], { pile });
          const lines = game.messages.filter((m) => !seen.has(m.id) && m.getFlag(ns, "droppedLine"));
          const unknown = L("KNAVERY.Roll.UnknownTarget");
          const gmIds = game.users.filter((u) => u.isGM).map((u) => u.id).sort();
          const line = (m) => m ? {
            unknown: m.content.includes(unknown), actorName: m.content.includes("Probe R5 Ogre"), tokenName: m.content.includes("Probe R5 Big Ogre"),
            alias: m.speaker?.alias ?? null, gmOnly: m.whisper.length > 0 && [...m.whisper].sort().join() === gmIds.join(), public: m.whisper.length === 0,
          } : null;
          out.drop = {
            lines: lines.length, hidden: line(lines[0]), shown: line(lines[1]),
            byHidden: d1?.getFlag(ns, "dropped")?.by ?? null, byShown: d2?.getFlag(ns, "dropped")?.by ?? null, unknown,
          };

          // Two half-slot items in the last slot, which a wound fills: both Unusable, no Wound row beside them.
          const halves = await mk({ name: "Probe R5 Halves", type: "character", system: { coins: 0 } });
          const max = halves.system.slotsMax ?? 10;
          await halves.createEmbeddedDocuments("Item", [
            ...Array.from({ length: max - 1 }, (_, i) => ({ name: `Probe R5 Rock ${i + 1}`, type: "item", system: { slots: 1 } })),
            { name: "Probe R5 Half A", type: "item", system: { slots: 0.5 } },
            { name: "Probe R5 Half B", type: "item", system: { slots: 0.5 } },
          ], { knNoLog: true });
          await halves.update({ "system.wounds": 1 }, { knNoLog: true });
          const layout = halves.slotLayout();
          const pos = (n) => layout.get(halves.items.getName(n)?.id) ?? null;
          await halves.sheet.render({ force: true });
          await until(() => halves.sheet.rendered && halves.sheet.element?.querySelector(".knavery-items-list-row"), 5000);
          out.halves = {
            max, a: pos("Probe R5 Half A"), b: pos("Probe R5 Half B"), rock: pos(`Probe R5 Rock ${max - 1}`),
            woundRows: [...(halves.sheet.element?.querySelectorAll(".wound-slot-row") ?? [])].map((e) => e.dataset.slot),
          };
          await halves.sheet.close();

          // The shop's purse follows the knave; its hooks go when it closes.
          const shopper = await mk({ name: "Probe R5 Shopper", type: "character", system: { coins: 0 } });
          const hooksBefore = (Hooks.events.updateActor ?? []).length;
          await M.openMarketplace(shopper);
          const shop = [...foundry.applications.instances.values()].find((w) => w.element?.classList.contains("knavery-marketplace"));
          const purse = () => shop?.element?.querySelector(".mkt-coins")?.textContent ?? null;
          const coins0 = purse();
          await shopper.update({ "system.coins": 50 }, { knNoLog: true });
          const coins1 = await until(() => (purse() === "50" ? "50" : null), 3000) ?? purse();
          await shop?.close();
          out.shop = { found: !!shop, coins0, coins1, hooksBack: (Hooks.events.updateActor ?? []).length === hooksBefore };

          // A scene's darkness change: the token's own light (60 ft, at darkness 0.5 to 1) and its carried torch swap.
          const lit = await mk({ name: "Probe R5 Lit", type: "character" });
          const [lt] = await lit.createEmbeddedDocuments("Item", [{ name: "Probe R5 Lit Torch", type: "item", system: { quantity: 2 }, flags: kind("torch") }]);
          await lt.update({ "system.lit": true }, { knNoLog: true });
          const dark = await Scene.create({
            name: "Probe R5 Dark", width: 1000, height: 1000, grid: { size: 100, distance: 5, units: "ft" }, environment: { darknessLevel: 0 },
          });
          keep.scenes.push(dark.id);
          const [lightTok] = await dark.createEmbeddedDocuments("Token", [{
            ...(await lit.getTokenDocument({ x: 100, y: 100 })).toObject(), light: { dim: 60, bright: 0, darkness: { min: 0.5, max: 1 } },
          }]);
          const reach = () => lightTok.light.dim;
          out.dark = { carried: lit.carriedLight?.kind ?? null, day: reach() };
          await dark.update({ "environment.darknessLevel": 1 });
          out.dark.night = await until(() => (reach() === 60 ? 60 : null), 3000) ?? reach();
          await dark.update({ "environment.darknessLevel": 0 });
          out.dark.dayAgain = await until(() => (reach() === 40 ? 40 : null), 3000) ?? reach();

          // A Knave 1e armor table pasted in another language (Use as): its rows read as the shipped rows of the same range.
          const armorName = C.TABLES.gear1e.armor;
          const pack = game.packs.get(`${ns}.tables`);
          const entry = keys.findByKey(pack.index, armorName);
          const shippedT = entry ? await pack.getDocument(entry._id) : null;
          const rows = Comp.realResults(shippedT);
          const english = (row) => row.getFlag(ns, "en") ?? Comp.plainText(Comp.resultText(row));
          const asRows = (prefix) => rows.map((row, i) => ({ type: row.type, name: `${prefix} ${i}`, range: [...row.range], weight: row.weight }));
          const fr = await RollTable.create({ name: "Probe R5 Armure", formula: shippedT?.formula, flags: { [ns]: { key: keys.keyOf(armorName) } }, results: asRows("Probe FR") });
          const own = await RollTable.create({ name: armorName, formula: shippedT?.formula, results: asRows("Probe Own") });
          keep.tables.push(fr.id, own.id);
          const read = async (table) => {
            if (typeof Comp.englishRowText !== "function") return null;
            return Promise.all(table.results.contents.map((row) => Comp.englishRowText({ result: row, text: row.name, table }, armorName)));
          };
          const want = fr.results.contents.map((row) => english(rows.find((s) => s.range[0] === row.range[0])));
          out.gear = {
            rows: rows.length, fr: await read(fr), want, own: await read(own), ownWant: own.results.contents.map((row) => row.name),
          };

          // Words: three plurals, the players' title, the Forage fallback's name.
          out.words = {
            budget: I18N.P("KNAVERY.Notify.AbilityBudget", 1, { level: 1, max: 3 }),
            books: I18N.P("KNAVERY.Party.BooksCapped", 1, { ready: 1, total: 2 }),
            summary: I18N.P("KNAVERY.RulebookTables.Summary", 1, { complete: 1 }),
            title: knave.sheet.title, titleKey: game.i18n.has("KNAVERY.TitlePlayers"), forage: game.i18n.has("KNAVERY.Time.ForageRations"),
          };

          // The sheets offered for each type.
          const ends = (list, cls) => Object.keys(list ?? {}).some((k) => k.endsWith(cls));
          out.sheets = {
            pileKnave: ends(CONFIG.Actor.sheetClasses.pile, "KnaveryActorSheet"), pileOwn: ends(CONFIG.Actor.sheetClasses.pile, "KnaveryPileSheet"),
            character: ends(CONFIG.Actor.sheetClasses.character, "KnaveryActorSheet"), npc: ends(CONFIG.Actor.sheetClasses.npc, "KnaveryActorSheet"),
            items: ["item", "weapon", "armor", "spellbook", "career", "transport"].every((t) => ends(CONFIG.Item.sheetClasses[t], "KnaveryItemSheet")),
          };

          // The Guide.
          const guide = await game.packs.get(`${ns}.guide`).getDocuments();
          const page = (title) => keys.findByKey(guide[0].pages, title)?.text.content ?? "";
          const start = page("Start Here (GM)");
          const you = page("Your Knave (players)");
          const dash = page("The Game Master's Dashboard (GM)");
          const dropAt = you.indexOf("<b>Drop</b> puts the item");
          out.guide = {
            dice: /Party, Dice, XP/.test(start) && !/Party, Random, XP/.test(start),
            dropPlace: dropAt > you.indexOf("<b>Post to chat:</b>") && dropAt < you.search(/<h2[^>]*>Animals and vehicles<\/h2>/),
            empty: /A stack at ×0 has nothing left to drop, give or move/.test(you),
            partyOrder: dash.indexOf("Only they appear here") > 0 && dash.indexOf("Only they appear here") < dash.indexOf("<b>Dropped Items</b>, an item pile"),
            fight: /never joins a fight/.test(dash), self: /set to Self rolls it as a private GM roll/.test(dash),
          };

          // The player marketplace switched off for Alice's step (the cleanup puts it back).
          await game.settings.set(ns, "allow-player-marketplace", false);
        } finally {
          ui.notifications.warn = realWarn;
        }
        return out;
      }, [SYS, TIME_SCALE], { label: "part 50's GM checks" });

      // Alice: her hotbar drop of her knave's sword, and two roll cards in Self mode, one answering a request.
      a = await writeInPage(alice, async ([sys, scale, swordUuid, knaveId, gemId]) => {
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const until = async (fn, ms) => {
          const end = Date.now() + ms * scale;
          let v = await fn();
          while (!v && Date.now() < end) { await wait(100); v = await fn(); }
          return v;
        };
        const Rolls = await import(`${sys}/rolls.js`);
        const T = await import(`${sys}/treasure.js`);
        // Selling with the player marketplace off: no coin on the row, and a sale called anyway is refused.
        const knave = game.actors.get(knaveId);
        const gem = knave?.items.get(gemId);
        const sale = {};
        if (gem) {
          await until(() => game.settings.get("base-knavery", "allow-player-marketplace") === false, 5000);
          await knave.sheet.render({ force: true });
          const row = () => knave.sheet.element?.querySelector(`[data-item-id="${gemId}"]`);
          await until(() => knave.sheet.rendered && row(), 5000);
          sale.coinOff = !!row()?.querySelector('[data-action="itemSell"]');
          const coins = knave.system.coins;
          const warned = [];
          const realWarn = ui.notifications.warn.bind(ui.notifications);
          ui.notifications.warn = (msg, opts) => { warned.push(msg); return realWarn(msg, opts); };
          let sold;
          try { sold = await Promise.race([T.sellItem(gem), wait(3000 * scale).then(() => "window")]); } finally { ui.notifications.warn = realWarn; }
          sale.refused = sold === null;
          const sellWin = [...foundry.applications.instances.values()].find((w) => w.element?.classList.contains("knavery-sell"));
          sale.window = !!sellWin;
          await sellWin?.close();
          sale.coinsSame = knave.system.coins === coins && knave.items.has(gemId);
          sale.warned = warned.includes("KNAVERY.Notify.MarketplaceClosed");
        }
        const prevSlot = game.user.hotbar?.[50] ?? null;
        Hooks.call("hotbarDrop", ui.hotbar, { type: "Item", uuid: swordUuid }, 50);
        const macroId = await until(() => { const id = game.user.hotbar?.[50]; return id && id !== prevSlot ? id : null; }, 5000);
        const macro = game.macros.get(macroId);
        const prevMode = game.settings.get("core", "messageMode");
        const actor = game.actors.get(knaveId);
        let req = null;
        let plain = null;
        try {
          await game.settings.set("core", "messageMode", "self");
          const roll = async () => new Roll("1d20").evaluate();
          req = await Rolls.postRolls(actor, [await roll()], "<p>Probe R5 requested</p>", { check: { requestId: "probe-r5" } });
          plain = await Rolls.postRolls(actor, [await roll()], "<p>Probe R5 plain</p>", { check: { requestId: null } });
        } finally {
          await game.settings.set("core", "messageMode", prevMode);
        }
        // Her slot as it was.
        await game.user.assignHotbarMacro(game.macros.get(prevSlot) ?? null, 50);
        return {
          macroId, command: macro?.command ?? null, author: macro?.author?.name ?? null,
          req: req ? { id: req.id, whisper: [...req.whisper] } : null, plain: plain ? { id: plain.id, whisper: [...plain.whisper] } : null,
          alice: game.user.id, sale,
        };
      }, [SYS, TIME_SCALE, r.ids.sword, r.ids.knave, r.ids.gem], { label: "part 50's Alice steps" });

      // The switch on again: the coin is back on Alice's open sheet.
      await writeInPage(gm, async () => game.settings.set("base-knavery", "allow-player-marketplace", true), null,
        { label: "part 50's marketplace on" });
      a.sale.coinOn = await writeInPage(alice, async ([scale, knaveId, gemId]) => {
        const knave = game.actors.get(knaveId);
        const end = Date.now() + 5000 * scale;
        const coin = () => !!knave?.sheet.element?.querySelector(`[data-item-id="${gemId}"] [data-action="itemSell"]`);
        while (!coin() && Date.now() < end) await new Promise((res) => setTimeout(res, 100));
        const on = coin();
        await knave?.sheet.close();
        return on;
      }, [TIME_SCALE, r.ids.knave, r.ids.gem], { label: "part 50's coin back" });

      // The GM drops the same sword, then an unlinked token's weapon.
      g = await writeInPage(gm, async ([scale, swordUuid, aliceMacro]) => {
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const until = async (fn, ms) => {
          const end = Date.now() + ms * scale;
          let v = await fn();
          while (!v && Date.now() < end) { await wait(100); v = await fn(); }
          return v;
        };
        const keep = globalThis.knProbeR5;
        if (aliceMacro) keep.macros.push(aliceMacro);
        const drop = async (uuid, slot) => {
          const prev = game.user.hotbar?.[slot] ?? null;
          Hooks.call("hotbarDrop", ui.hotbar, { type: "Item", uuid }, slot);
          const id = await until(() => { const x = game.user.hotbar?.[slot]; return x && x !== prev ? x : null; }, 5000);
          if (id && id !== aliceMacro) keep.macros.push(id);
          return game.macros.get(id) ?? null;
        };
        const mine = await drop(swordUuid, 50);
        const scene = game.scenes.getName("Probe R5 Scene");
        const tok = scene?.tokens.find((t) => t.name === "Probe R5 Big Ogre");
        // The ogre's club was dropped; give the token's own copy a weapon of its own.
        const [spear] = tok ? await tok.actor.createEmbeddedDocuments("Item", [{ name: "Probe R5 Token Spear", type: "weapon", system: { damage: "d6" } }]) : [];
        const tokMacro = spear ? await drop(spear.uuid, 49) : null;
        const uuidIn = (cmd) => String(cmd ?? "").match(/rollItemMacro\("([^"]+)"\)/)?.[1] ?? null;
        const target = tokMacro ? await fromUuid(uuidIn(tokMacro.command) ?? "") : null;
        return {
          mine: mine ? { id: mine.id, author: mine.author?.name ?? null, command: mine.command, canExecute: mine.canExecute } : null,
          token: tokMacro ? { command: tokMacro.command, isToken: target?.parent?.isToken === true, sameItem: target?.id === spear.id } : null,
        };
      }, [TIME_SCALE, r.ids.sword, a?.macroId ?? null], { label: "part 50's GM hotbar drops" });
    } finally {
      restored = await writeInPage(gm, async () => {
        const ns = "base-knavery";
        const keep = globalThis.knProbeR5;
        if (!keep) return false;
        for (const app of [...foundry.applications.instances.values()]) {
          if (app.element?.classList.contains("knavery-marketplace") || app.element?.classList.contains("knavery-picker")) await app.close();
        }
        for (const [k, v] of Object.entries(keep.rules)) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        for (const [k, v] of Object.entries(keep.other)) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        for (const slot of [49, 50]) await game.user.assignHotbarMacro(game.macros.get(keep.slots[slot]) ?? null, slot);
        for (const id of keep.macros) await game.macros.get(id)?.delete();
        for (const id of keep.combats) await game.combats.get(id)?.delete();
        for (const id of keep.scenes) await game.scenes.get(id)?.delete();
        for (const id of keep.tables) await game.tables.get(id)?.delete();
        for (const id of keep.actors) await game.actors.get(id)?.delete();
        const old = new Set(keep.messages);
        const fresh = game.messages.filter((m) => !old.has(m.id)).map((m) => m.id);
        if (fresh.length) await ChatMessage.deleteDocuments(fresh);
        delete globalThis.knProbeR5;
        return true;
      }, null, { label: "part 50's cleanup" }).catch(() => false);
    }
    const x = r ?? {};
    const has = (o, want) => !!o && Object.entries(want).every(([k, v]) => o[k] === v);
    ok(has(x.combat, { cls: "KnaveryCombatant", size: 2, pileIn: false, pileFormula: "1d20", knaveFormula: "1d20 + @CHA", warned: true, rolled: true }),
      "Dropped Items is refused from a combat with a warning, a pile or a module's actor would roll a plain d20, a knave d20 + CHA, and Roll All under Individual gives everyone initiative",
      JSON.stringify(x.combat ?? null));
    ok(has(x.empty, { offer0: false, offer5: true, drop0: false, drop5: true, sell0: false, pileTarget: false, otherTarget: true })
      && has(x.empty?.refused, { offerWindow: false, dropped: true, dragged: true, stillThere: true, otherHas: false, pileSame: true, warnedOffer: true, warnedMove: 2 }),
      "an emptied stack (×0) is not offered, dropped, dragged to another sheet or sold, each refusal saying none is left, the lit ×0 torch staying where it was; a stack with any left still is; Give never offers a pile",
      JSON.stringify(x.empty ?? null));
    ok(has(x.flame, { qty: 2, lit: true }) && x.flame.results.filter(Boolean).length === 1
      && has(x.lantern, { flaskGone: true, oil: 2, lit: true }) && x.lantern.results?.filter(Boolean).length === 1,
      "a double press lights one torch (×3 to ×2, lit) and the second press does nothing; an empty lantern pressed twice takes its one flask once, filled to 3 and lit at 2",
      JSON.stringify({ flame: x.flame ?? null, lantern: x.lantern ?? null }));
    ok(has(x.equip, { mule: false, muleBox: false, knaveBox: true }), "a shield packed on a mule stays unequipped when its Equipped is written, and its sheet has no Equipped box; a knave's shield keeps its box",
      JSON.stringify(x.equip ?? null));
    const u = x.drop?.unknown;
    ok(x.drop?.lines === 2 && has(x.drop.hidden, { unknown: true, actorName: false, gmOnly: true, alias: u })
      && has(x.drop.shown, { tokenName: true, actorName: false, public: true, alias: "Probe R5 Big Ogre" })
      && x.drop.byHidden === u && x.drop.byShown === "Probe R5 Big Ogre",
      "a drop from a hidden monster token with no nameplate is told only to the GMs as Unknown creature, and the pile row says so; one from a token whose nameplate shows to everyone names the token, in public",
      JSON.stringify(x.drop ?? null));
    const hv = x.halves ?? {};
    ok(!!hv.a && hv.a.first === hv.max && hv.a.last === hv.max && hv.a.wounded === true && hv.b?.first === hv.max && hv.b.last === hv.max && hv.b.wounded === true
      && hv.rock?.first === hv.max - 1 && hv.rock.wounded === false && Array.isArray(hv.woundRows) && hv.woundRows.length === 0,
      "two half-slot items after a full pack both sit in the last slot, both wounded by its one wound, and the sheet draws no Wound row beside them",
      JSON.stringify(hv));
    ok(has(x.shop, { found: true, coins0: "0", coins1: "50", hooksBack: true }), "the shop's purse turns from 0 to 50 when the knave's coins change while it is open, and its hooks go when it closes",
      JSON.stringify(x.shop ?? null));
    ok(has(x.dark, { carried: "torch", day: 40, night: 60, dayAgain: 40 }),
      "a token whose own light shines only at darkness 0.5 to 1 shows its carried torch (40 ft) by day, its own 60 ft once the scene's darkness goes to 1, and the torch again at 0",
      JSON.stringify(x.dark ?? null));
    ok((x.gear?.rows ?? 0) > 0 && JSON.stringify(x.gear.fr) === JSON.stringify(x.gear.want) && JSON.stringify(x.gear.own) === JSON.stringify(x.gear.ownWant),
      "a Knave 1e armor table pasted under another name (Use as) with the same dice reads each row as the shipped row of its range; a world table under the system's own name keeps its own rows",
      JSON.stringify(x.gear ?? null));
    ok(/; 1 was left to place\.$/.test(x.words?.budget ?? "") && /, 1 spell left today$/.test(x.words?.books ?? "") && x.words?.summary === "1 of 1 table read complete"
      && x.words.title === "Alice: Probe R5 Knave" && x.words.titleKey === true && x.words.forage === true,
      "the ability budget, the spells left today and the tables read say 1 in the singular; the title bar reads \"Alice: Probe R5 Knave\" through its own key; the Forage fallback's name has a key",
      JSON.stringify(x.words ?? null));
    ok(has(x.sheets, { pileKnave: false, pileOwn: true, character: true, npc: true, items: true }),
      "the Knave actor sheet is offered for characters and NPCs but not for piles, which keep their own; the item sheet for each of the system's item types",
      JSON.stringify(x.sheets ?? null));
    ok(has(x.guide, { dice: true, dropPlace: true, empty: true, partyOrder: true, fight: true, self: true }),
      "the Guide: Start Here names the Dice page; Drop sits with the Inventory's actions, before Animals and vehicles, and says a ×0 stack moves nowhere; Only they appear here follows the Party folder's paragraph again, Dropped Items after it, never joining a fight; Requests says a Self answer reaches the GM",
      JSON.stringify(x.guide ?? null));
    ok(!!a?.macroId && a.author === "Alice" && /rollItemMacro\("Actor\.[^"]+\.Item\.[^"]+"\)/.test(a.command ?? "")
      && !!g?.mine && g.mine.id !== a.macroId && g.mine.author === "Gamemaster" && g.mine.canExecute === true && g.mine.command === a.command,
      "Alice's hotbar drop makes her macro by the sword's uuid; the GM's drop of the same sword makes the GM's own, not Alice's unapproved one",
      JSON.stringify({ alice: a ? { macroId: a.macroId, author: a.author, command: a.command } : null, gm: g?.mine ?? null }));
    ok(has(g?.token, { isToken: true, sameItem: true }) && /rollItemMacro\("Scene\.[^"]+\.Token\.[^"]+\.Actor\.[^"]+\.Item\.[^"]+"\)/.test(g.token.command),
      "a hotbar macro from an unlinked token's weapon names the token's own copy", JSON.stringify(g?.token ?? null));
    ok(!!a?.req && !!a.plain && a.req.whisper.length > 0 && !a.req.whisper.includes(a.alice) && a.plain.whisper.length === 1 && a.plain.whisper[0] === a.alice,
      "in Self mode a roll card answering a request goes to the GMs as a private GM roll; one answering none stays Alice's own",
      JSON.stringify({ req: a?.req ?? null, plain: a?.plain ?? null }));
    ok(has(a?.sale, { coinOff: false, refused: true, window: false, coinsSame: true, warned: true, coinOn: true }),
      "with the player marketplace off Alice's row has no Sell coin and a sale called anyway is refused with a warning, her gem and coins kept; switched on again, the coin is back",
      JSON.stringify(a?.sale ?? null));
    ok(restored === true, "the rules, the GM's hotbar slots, the macros, combat, scenes, tables, actors and chat cards the part made are put back or deleted",
      JSON.stringify({ restored }));
  });

  await section("51. Batch 2026-12-22: the dashboard's buttons wear Lorc's Overdrive (a CSS mask, no clipboard left on the HUD button); a book button in the left toolbar opens the rulebook, the GM's always and under the dashboard's, a player's only while a book is set and Players may read it is on, leaving when it goes off; Hit points: take 5 or roll (Configure Homebrew Rules, off by default, after Ranged ammo): on, the Create Character chooser asks Take 5 (ticked) or Roll 1d6 and the builder's HP section carries it on, createCharacter with take5 makes a 5 HP knave and with roll the 1d6's face, Level Up adds +5 taken or the 1d6 rolled and its window carries the radio with the Take-5 hint; off, no radio; the Guide says so on Homebrew Rules, the rulebook page says a Spreads PDF names its sheets, and the players' Defending explains Roll with.", async () => {
    let r = null;
    let a = null;
    let gone = null;
    let restored = false;
    try {
      r = await writeInPage(gm, async ([sys, scale]) => {
        const ns = "base-knavery";
        const F = (k, d) => game.i18n.format(k, d);
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const until = async (fn, ms = 8000) => {
          const end = Date.now() + ms * scale;
          for (;;) {
            const v = await fn();
            if (v) return v;
            if (Date.now() > end) return null;
            await wait(100);
          }
        };
        const keep = globalThis.knProbeBatch51 = {
          settings: Object.fromEntries(["hp-take-5", "rulebook-for-players", "rulebook-pdf"].map((k) => [k, game.settings.get(ns, k)])),
          actors: [], messages: game.messages.map((m) => m.id),
        };
        const S = await import(`${sys}/settings.js`);
        const LU = await import(`${sys}/level-up.js`);
        const CG = await import(`${sys}/character-generator.js`);
        const out = {};
        // 1. The setting, in the Homebrew group right after Ranged ammo.
        const cfg = game.settings.settings.get(`${ns}.hp-take-5`);
        const homebrew = S.SETTING_GROUPS?.find((g) => g.id === "homebrew")?.keys ?? [];
        out.setting = {
          has: !!cfg, boolean: cfg?.type === Boolean, default: cfg?.default ?? null, scope: cfg?.scope ?? null,
          afterAmmo: homebrew.indexOf("hp-take-5") === homebrew.indexOf("ranged-ammo") + 1,
        };
        if (!out.setting.has) return out;
        // 2. The overdrive glyph on the dashboard's buttons: drawn in a ::before (as Font Awesome's), so core's
        // scene-tool BUTTON wearing the class keeps its 32px square beside its peers (met hand-testing, 2026-12-22).
        const hudIcon = document.querySelector("#knavery-dashboard-hud i");
        const bs = hudIcon ? getComputedStyle(hudIcon, "::before") : null;
        // Only the ACTIVE control group's tools are in the DOM: bring the tokens group up first.
        await ui.controls.activate({ control: "tokens" });
        const tool = await until(() => document.querySelector('[data-tool="knaveryDashboard"]'), 4000);
        // Each tool button sits in its own <li>: look for a peer across the whole menu, core's select first.
        const peer = document.querySelector('[data-tool="select"]')
          ?? tool?.closest("menu, ol, ul, div")?.querySelector('button[data-tool]:not([data-tool="knaveryDashboard"])');
        const rect = (el) => { const r = el.getBoundingClientRect(); return Math.round(r.width) + "x" + Math.round(r.height); };
        out.icon = {
          hud: !!hudIcon?.classList.contains("kn-icon-overdrive"),
          clipboard: !!document.querySelector("#knavery-dashboard-hud .fa-clipboard-list"),
          mask: /overdrive\.svg/.test((bs?.maskImage ?? "") + (bs?.webkitMaskImage ?? "")),
          actors: !!document.querySelector("#knavery-directory-buttons i.kn-icon-overdrive"),
          settingsTab: !!document.querySelector(".knavery-sidebar-tools i.kn-icon-overdrive"),
          toolSquare: !!tool && !!peer
            && Math.abs(tool.getBoundingClientRect().width - peer.getBoundingClientRect().width) < 2
            && Math.abs(tool.getBoundingClientRect().height - peer.getBoundingClientRect().height) < 2,
          toolSizes: (tool ? rect(tool) : "no tool") + " vs " + (peer ? rect(peer) : "no peer"),
        };
        // 3. The rulebook's book button: the GM's always, under the dashboard's; a player's once the book is shared.
        const book = document.getElementById("knavery-rulebook-hud");
        out.book = {
          gm: !!book, under: book?.previousElementSibling?.id === "knavery-dashboard-hud",
          icon: !!book?.querySelector("i.fa-book-open"),
        };
        await game.settings.set(ns, "rulebook-pdf", "knavery-rulebook/probe-book.pdf");
        await game.settings.set(ns, "rulebook-for-players", true);
        // 4. Take 5 hit points.
        await game.settings.set(ns, "hp-take-5", true);
        const closeDialog = async (mark) => {
          [...foundry.applications.instances.values()].find((x) => x.element?.matches?.(mark) || x.element?.querySelector?.(mark))?.close();
          await until(() => !document.querySelector(mark), 4000);
        };
        game.knavery.createCharacterInteractive();
        let dlg = await until(() => document.querySelector(".knavery-create-chooser"), 20000);
        out.createOn = dlg ? {
          take5: !!dlg.querySelector('input[name="hp-choice"][value="take5"]'),
          ticked: dlg.querySelector('input[name="hp-choice"][value="take5"]')?.checked === true,
          roll: !!dlg.querySelector('input[name="hp-choice"][value="roll"]'),
          // The radios say whose offer this is (user, 2026-12-22), and the builder tile glows.
          offer: !!dlg.querySelector(".kn-create-hp-offer"),
          // Round 4: the offer at full size, the chooser's 16px gaps tightened (user, same day).
          offerSize: parseFloat(getComputedStyle(dlg.querySelector(".kn-create-hp-offer"))?.fontSize) || 0,
          // The offer in the user's words, on one line (user, 2026-12-23); the tiles' titles and
          // hints balance their lines, and none ends on a lone word (the no-lone-words rule).
          offerLines: (() => {
            const p = dlg.querySelector(".kn-create-hp-offer");
            const cs = p && getComputedStyle(p);
            return cs ? {
              text: p.textContent.trim(),
              lines: Math.round(p.getBoundingClientRect().height / (parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2)),
            } : null;
          })(),
          subsBalanced: [...dlg.querySelectorAll(".form-footer .kn-create-sub")].map((s) => {
            const cs = getComputedStyle(s);
            return (cs.textWrapStyle ?? cs.textWrap ?? "").includes("balance");
          }),
          titlesBalanced: [...dlg.querySelectorAll(".form-footer button > span:not(.kn-create-sub)")].map((s) => {
            const cs = getComputedStyle(s);
            return (cs.textWrapStyle ?? cs.textWrap ?? "").includes("balance");
          }),
          // Each tile's title and hint: the words on its last line, by where each word sits.
          loneWords: [...dlg.querySelectorAll(".form-footer button > span")].map((el) => {
            const tops = [];
            const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
            for (let n = walker.nextNode(); n; n = walker.nextNode()) {
              for (const m of n.data.matchAll(/\S+/g)) {
                const range = document.createRange();
                range.setStart(n, m.index);
                range.setEnd(n, m.index + m[0].length);
                const b = range.getBoundingClientRect();
                if (b.width) tops.push(b.top);
              }
            }
            const lines = [];
            for (const t of tops) {
              if (!lines.length || t - lines.at(-1).top > 4) lines.push({ top: t, words: 1 });
              else lines.at(-1).words += 1;
            }
            return { text: el.textContent.trim(), lines: lines.length, last: lines.at(-1)?.words ?? 0 };
          }).filter((x) => x.lines > 1 && x.last < 2),
          contentGap: parseFloat(getComputedStyle(dlg.querySelector(".dialog-content"))?.rowGap) || 0,
          glow: getComputedStyle(dlg.querySelector('.form-footer button[data-action="builder"]')).boxShadow !== "none",
        } : null;
        // The choice rides into the builder's own HP section, still ticked on Take 5. The section
        // explains the offer, and taking the 5 rolls nothing: one line, no die (user, 2026-12-22,
        // "rerolling Hit points makes no sense").
        dlg?.querySelector('.form-footer button[data-action="builder"]')?.click();
        dlg = await until(() => document.querySelector(".knavery-builder .kn-builder-foot") && document.querySelector(".knavery-builder"), 20000);
        const hpSec = () => document.querySelector('.knavery-builder [data-section="hp"]');
        out.builderOn = dlg ? {
          take5: !!dlg.querySelector('input[name="hp-choice"][value="take5"]'),
          ticked: dlg.querySelector('input[name="hp-choice"][value="take5"]')?.checked === true,
          offer: hpSec()?.querySelector(".kn-b-hint")?.textContent.trim() === game.i18n.localize("KNAVERY.Chooser.HpOffer"),
          // One line here too.
          offerOneLine: (() => {
            const h = hpSec()?.querySelector(".kn-b-hint");
            const cs = h && getComputedStyle(h);
            return !!h && Math.round(h.getBoundingClientRect().height / (parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2)) === 1;
          })(),
          noDie: !hpSec()?.querySelector(".kn-b-die"),
          tookLine: [...(hpSec()?.querySelectorAll(".kn-b-note") ?? [])].map((n) => n.textContent.trim()),
        } : null;
        // Chancing the roll brings the die back, and each level's line says what the rule did.
        const rollRadio = dlg?.querySelector('input[name="hp-choice"][value="roll"]');
        if (rollRadio) {
          rollRadio.checked = true;
          rollRadio.dispatchEvent(new Event("change", { bubbles: true }));
          await until(() => hpSec()?.querySelector(".kn-b-die"), 8000);
          out.builderRoll = {
            die: !!hpSec()?.querySelector(".kn-b-die"),
            lines: [...(hpSec()?.querySelectorAll(".kn-b-note") ?? [])].map((n) => n.textContent.trim()),
          };
        }
        await closeDialog(".knavery-builder");
        // The API: Take 5 gives a 5 HP knave; the roll, with every die at its top face, a 6.
        const k5 = await CG.createCharacter({ mode: "random", level: 1, name: "Probe Take5 Knave", hp: "take5" });
        if (k5) keep.actors.push(k5.id);
        out.take5 = { max: k5?._source.system.hp.max ?? null, value: k5?._source.system.hp.value ?? null };
        const real = CONFIG.Dice.randomUniform;
        CONFIG.Dice.randomUniform = () => 0.0001;
        let k6 = null;
        try {
          k6 = await CG.createCharacter({ mode: "random", level: 1, name: "Probe Roll6 Knave", hp: "roll" });
        } finally { CONFIG.Dice.randomUniform = real; }
        if (k6) keep.actors.push(k6.id);
        out.rolled = { max: k6?._source.system.hp.max ?? null };
        // Level up: +5 taken, the 1d6 rolled.
        await LU.applyLevelUp(k5, ["STR", "DEX", "CON"], { take5: true });
        out.lvl5 = k5._source.system.hp.max;
        CONFIG.Dice.randomUniform = () => 0.0001;
        try {
          await LU.applyLevelUp(k5, ["STR", "DEX", "CON"], { take5: false });
        } finally { CONFIG.Dice.randomUniform = real; }
        out.lvl6 = k5._source.system.hp.max;
        // The Level Up window carries the radio and the Take-5 hint.
        out.hint = LU.hpRuleHint(2, 5);
        out.hintWant = F("KNAVERY.HpHint.TakeFive", { max: 5 });
        out.windowHintWant = F("KNAVERY.HpHint.TakeFive", { max: k5._source.system.hp.max });
        await k5.update({ "system.xp": 100000 }, { knNoLog: true });
        LU.openLevelUp(k5);
        dlg = await until(() => document.querySelector(".kn-levelup")?.closest(".application") ?? null);
        out.lvlWindow = dlg ? {
          radio: !!dlg.querySelector('.kn-levelup-hp input[name="hp"][value="take5"]'),
          hint: dlg.querySelector(".kn-levelup .hint")?.textContent.trim() ?? "",
        } : null;
        await closeDialog(".kn-levelup");
        // The light theme's input glow (core's --input-box-shadow) must not paint a square inside the round
        // ability circles or the shield (user, 2026-12-22, Phoebe's screenshot).
        await k5.sheet.render(true);
        await until(() => k5.sheet.element?.querySelector(".knavery-ability-circle input"));
        const circle = k5.sheet.element.querySelector(".knavery-ability-circle input");
        const shieldIn = k5.sheet.element.querySelector(".knavery-shield input.ac-input");
        out.naked = {
          circle: circle ? getComputedStyle(circle).boxShadow : null,
          shield: shieldIn ? getComputedStyle(shieldIn).boxShadow : null,
        };
        await k5.sheet.close();
        // Off: no radio.
        await game.settings.set(ns, "hp-take-5", false);
        game.knavery.createCharacterInteractive();
        dlg = await until(() => document.querySelector(".knavery-create-chooser"), 20000);
        out.createOff = dlg ? { radio: !!dlg.querySelector('input[name="hp-choice"]'), offer: !!dlg.querySelector(".kn-create-hp-offer") } : null;
        await closeDialog(".knavery-create-chooser");
        // 5. The Guide.
        const guide = await game.packs.get(`${ns}.guide`).getDocuments();
        const pageText = (name) => guide[0]?.pages.find((p) => p.name === name)?.text.content ?? "";
        const rolling = pageText("Rolling and Fighting (players)");
        out.guide = {
          homebrew: /Hit points: take 5 or roll/.test(pageText("Rules: Knave, Knave 2e or a Mix (GM)")),
          rulebook: /Spreads PDF says so in a strip/.test(pageText("Your Rulebook and the Tables (GM)")),
          defending: /Defend with/.test(rolling) && /opposed check/.test(rolling),
        };
        return out;
      }, [SYS, TIME_SCALE], { label: "part 51's checks" });

      // Alice's book button appears while the book is shared.
      a = await writeInPage(alice, async (scale) => {
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const end = Date.now() + 10000 * scale;
        let btn = null;
        while (!btn && Date.now() < end) { btn = document.getElementById("knavery-rulebook-hud"); if (!btn) await wait(200); }
        return btn ? {
          shown: true, icon: !!btn.querySelector("i.fa-book-open"), top: btn.parentElement?.id === "ui-left-column-1",
          dashboard: !!document.getElementById("knavery-dashboard-hud"),
        } : { shown: false };
      }, TIME_SCALE, { label: "Alice's book button" });
    } finally {
      restored = await writeInPage(gm, async ([scale]) => {
        const ns = "base-knavery";
        const keep = globalThis.knProbeBatch51;
        if (!keep) return false;
        for (const [k, v] of Object.entries(keep.settings)) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        for (const id of keep.actors) await game.actors.get(id)?.delete();
        for (let i = 0; i < 2; i++) {
          const fresh = game.messages.filter((m) => !keep.messages.includes(m.id)).map((m) => m.id);
          if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
          await new Promise((res) => setTimeout(res, 500 * scale));
        }
        delete globalThis.knProbeBatch51;
        return Object.entries(keep.settings).every(([k, v]) => game.settings.get(ns, k) === v)
          && keep.actors.every((id) => !game.actors.has(id)) && game.messages.every((m) => keep.messages.includes(m.id));
      }, [TIME_SCALE], { label: "part 51's cleanup" }).catch(() => false);
      // The book shared no more: Alice's button leaves.
      gone = await writeInPage(alice, async (scale) => {
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const end = Date.now() + 10000 * scale;
        while (document.getElementById("knavery-rulebook-hud") && Date.now() < end) await wait(200);
        return !document.getElementById("knavery-rulebook-hud");
      }, TIME_SCALE, { label: "Alice's book button gone" }).catch(() => null);
    }
    const x = r ?? {};
    const has = (o, want) => !!o && Object.entries(want).every(([k, v]) => o[k] === v);
    ok(has(x.setting, { has: true, boolean: true, default: false, scope: "world", afterAmmo: true }),
      "Hit points: take 5 or roll is a world switch, off by default, in Configure Homebrew Rules right after Ranged ammo", JSON.stringify(x.setting ?? null));
    ok(has(x.icon, { hud: true, clipboard: false, mask: true, actors: true, settingsTab: true, toolSquare: true }),
      "the dashboard's buttons wear Lorc's Overdrive: the HUD button's glyph is the masked overdrive.svg (a ::before) with no clipboard left, the Actors-header and Settings-sidebar buttons carry it too, and the scene tool stays as square as its peers",
      JSON.stringify(x.icon ?? null));
    ok(has(x.book, { gm: true, under: true, icon: true }),
      "the GM's book button sits under the dashboard's in the left toolbar, a book glyph, before any book is set", JSON.stringify(x.book ?? null));
    ok(a?.shown === true && a.icon === true && a.top === true && a.dashboard === false,
      "with a book set and Players may read it on, Alice gets the book button at the top of her left toolbar, and no dashboard button", JSON.stringify(a ?? null));
    ok(gone === true, "the book shared no more, Alice's button leaves without a reload", JSON.stringify({ gone }));
    ok(has(x.createOn, { take5: true, ticked: true, roll: true, offer: true, glow: true }) && has(x.builderOn, { take5: true, ticked: true })
      && x.createOn?.offerSize >= 14 && x.createOn.contentGap > 0 && x.createOn.contentGap <= 10
      && x.createOn.offerLines?.text === "Game Master's offer: 5 hit points or roll 1d6 per level" && x.createOn.offerLines.lines === 1
      && x.createOn.subsBalanced?.length >= 2 && x.createOn.subsBalanced.every(Boolean)
      && x.createOn.titlesBalanced?.length >= 2 && x.createOn.titlesBalanced.every(Boolean) && x.createOn.loneWords?.length === 0
      && x.builderOn?.offerOneLine === true
      && has(x.createOff, { radio: false, offer: false }),
    "the chooser asks Take 5 (ticked) or Roll 1d6 while the switch is on — the Game Master's offer said above the radios at full size, in the user's words on one line (in the builder too), the tiles' titles and hints balanced with no word alone on a last line, the chooser's gaps tightened, the builder tile glowing, the builder's HP section carrying it — and not at all once it is off",
    JSON.stringify({ on: x.createOn ?? null, builder: x.builderOn ?? null, off: x.createOff ?? null }));
    ok(x.builderOn?.offer === true && x.builderOn.noDie === true
      && x.builderOn.tookLine?.length === 1 && /Took 5 each level/.test(x.builderOn.tookLine[0])
      && x.builderRoll?.die === true && /^Level 1: /.test(x.builderRoll.lines?.[0] ?? ""),
    "the builder's HP section states the offer; taking the 5 shows one line and no die, and chancing the roll brings the die and the level lines back (user, 2026-12-22)",
    JSON.stringify({ on: x.builderOn ?? null, roll: x.builderRoll ?? null }));
    ok(has(x.take5, { max: 5, value: 5 }) && has(x.rolled, { max: 6 }),
      "createCharacter: Take 5 makes a 5 HP knave; the roll, every die at its top face, a 6 HP one", JSON.stringify({ take5: x.take5, rolled: x.rolled }));
    ok(x.lvl5 === 10 && x.lvl6 === 16,
      "Level Up: +5 taken makes 10, then the 1d6 rolled (a 6) makes 16 — the edition's reroll rule is replaced", JSON.stringify({ lvl5: x.lvl5, lvl6: x.lvl6 }));
    ok(!!x.hint && x.hint === x.hintWant && has(x.lvlWindow, { radio: true }) && x.lvlWindow.hint === x.windowHintWant,
      "the HP hint reads the Take-5 sentence, in the Level Up window too, whose radio is there", JSON.stringify({ hint: x.hint, window: x.lvlWindow ?? null, want: x.windowHintWant }));
    ok(has(x.guide, { homebrew: true, rulebook: true, defending: true }),
      "the Guide: Homebrew Rules lists Hit points: take 5 or roll; the rulebook page says a Spreads PDF names its sheets; the players' Defending explains Defend with",
      JSON.stringify(x.guide ?? null));
    ok(x.naked?.circle === "none" && x.naked?.shield === "none",
      "the light theme's input glow paints no square inside the round ability circles or the shield (user, 2026-12-22)",
      JSON.stringify(x.naked ?? null));
    ok(restored === true, "the settings, actors and chat cards the part made are put back or deleted", JSON.stringify({ restored }));
  });

  /* ------------------------------------------------------------------ */
  await section("52. The one-window builder: locks, picks, spells follow INT, Create writes the build, Roll Character applies.", async () => {
    const r = await writeInPage(gm, async ([sys, scale]) => {
      const until = async (fn, ms = 10000) => {
        const end = Date.now() + ms * scale;
        for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await new Promise((res) => setTimeout(res, 150)); }
      };
      const ns = "base-knavery";
      const CB = await import(`${sys}/character-builder.js`);
      const G = await import(`${sys}/character-generator.js`);
      const LU = await import(`${sys}/level-up.js`);
      const R = await import(`${sys}/rules.js`);
      const keep = {
        level: game.settings.get(ns, "min-creation-level"),
        rules: Object.keys((await import(`${sys}/config.js`)).RULES_PRESETS["2e"]).map((k) => [k, game.settings.get(ns, k)]),
        actors: [], tables: [],
      };
      const out = {};
      try {
        // A 2e world at level 1, with a Careers table of this part's own: deterministic careers and spellbooks.
        await R.applyRules("2e");
        await game.settings.set(ns, "min-creation-level", 1);
        // The 100 Knave 1e spells: the probe world's own Spells table holds two, and starting spellbooks never repeat a
        // spell, so INT 3 would make only two books (keep.rules restores spell-list, one of the edition presets).
        await game.settings.set(ns, "spell-list", "1e");
        const rows = ["Tinker: hammer, twine", "Falconer: falcon, glove", "Gravedigger: shovel, lantern"];
        const existing = game.tables.getName("Careers");
        const table = existing ?? await RollTable.create({
          name: "Careers", formula: "1d3",
          results: rows.map((t, i) => ({ type: "text", name: t, range: [i + 1, i + 1], weight: 1 })),
        });
        if (!existing) keep.tables.push(table.id);

        await CB.KnaveryCharacterBuilder.open();
        const app = await until(() => [...foundry.applications.instances.values()].find((x) => x.constructor.name === "KnaveryCharacterBuilder" && x.rendered));
        out.sections = [...app.element.querySelectorAll(".kn-b-section")].map((x) => x.dataset.section);

        // A locked section holds through Roll everything.
        app.draft.locks.abilities = true;
        const held = JSON.stringify(app.draft.abilities.base);
        await app.rollAll();
        out.lockHeld = JSON.stringify(app.draft.abilities.base) === held;
        app.draft.locks.abilities = false;

        // Spells follow INT: 3 points placed in INT make three spellbooks in the kit.
        app.draft.abilities = { mode: "points", base: { STR: 0, DEX: 0, CON: 0, INT: 3, WIS: 0, CHA: 0 }, rolls: null, swap: null, faces: null, raises: [] };
        await app.rollAbilities();
        out.spells3 = app.draft.spells.rows.length === 3;
        await app.render();
        out.kitRows = app.element.querySelectorAll('[data-section="kit"] .kn-b-items li:not(.kn-b-items-head)').length;
        // The spellbooks in their own section (round 9), one row each.
        out.spellRows = app.element.querySelectorAll('[data-section="spells"] li.kn-b-spell:not(.kn-b-spell-open)').length;
        out.careerNames = app.draft.careers.filter(Boolean).map((c) => c.career.name);
        out.careerItems = app.draft.careers.filter(Boolean).every((c) => c.items.length > 0);
        // Every career item has its own Kit row (spellbooks left the Kit in round 9; the careers come from the world's table).
        out.careerItemCount = app.draft.careers.filter(Boolean).reduce((n, c) => n + c.items.length, 0);
        out.hpHead = app.element.querySelector('[data-section="hp"] .kn-b-hp-max')?.textContent.trim() ?? "";
        out.hpShown = app.draft.hp.max;

        // Create writes exactly the build: abilities, HP, coins, careers, traits, the portrait.
        app.draft.name = "Probe Builder Knave";
        const expect = {
          hp: app.draft.hp.max, coins: app.draft.coins, traits: { ...app.draft.traits },
          img: app.draft.portrait?.img ?? null, careers: [...out.careerNames].sort(),
        };
        app.element.querySelector('button[data-action="create"]').click();
        const pc = await until(() => { const a = game.actors.getName("Probe Builder Knave"); return a?.items.size > 0 && a.system.generationEnabled === false ? a : null; }, 30000);
        if (pc) keep.actors.push(pc.id);
        const src = pc?._source.system;
        out.made = !!pc && !document.querySelector(".knavery-builder");
        out.wrote = !!pc && src.abilities.INT.value === 3 && src.abilities.STR.value === 0
          && src.hp.max === expect.hp && src.coins === expect.coins
          && (!expect.img || pc.img === expect.img)
          && Object.entries(expect.traits).every(([k, v]) => src.traits[k] === v)
          && pc.items.filter((i) => i.type === "career").map((i) => i.name).sort().join() === expect.careers.join()
          && pc.items.filter((i) => i.type === "spellbook").length === 3;
        out.summaryCard = game.messages.contents.slice(-6).some((m) => m.getFlag(ns, "generation") && /Probe Builder Knave/.test(m.content));
        pc?.sheet.close();

        // Roll Character opens the same window and lands the build on the knave, after a confirmation.
        await CB.regenerateCharacter(pc);
        const app2 = await until(() => [...foundry.applications.instances.values()].find((x) => x.constructor.name === "KnaveryCharacterBuilder" && x.rendered && x.applyTo === pc));
        out.applyLabel = app2?.element.querySelector(".kn-b-create-label")?.textContent.trim() ?? "";
        app2.draft.name = "Probe Builder Reborn";
        app2.element.querySelector('button[data-action="create"]').click();
        const confirm = await until(() => [...foundry.applications.instances.values()].find((x) => x instanceof foundry.applications.api.DialogV2 && x.rendered));
        confirm?.element.querySelector('button[data-action="yes"]')?.click();
        out.applied = !!await until(() => game.actors.get(pc.id)?.name === "Probe Builder Reborn"
          && game.actors.get(pc.id).items.size > 0 && !document.querySelector(".knavery-builder"), 30000);

        // The request validators: raises, HP steps and gear rows are held to the dice and the tables.
        out.raisesOk = !!G.validRaises([["STR", "DEX", "CON"]], 2);
        out.raisesBad = G.validRaises([["STR", "STR", "CON"]], 2) === null && G.validRaises([["STR", "DEX", "CON"]], 3) === null;
        const b1 = LU.hpStepBounds(1, {});
        out.hpStepsOk = !!G.validHpSteps([b1.max], 1, null);
        out.hpStepsBad = G.validHpSteps([b1.max + 1], 1, null) === null && G.validHpSteps([b1.max], 2, null) === null;
        const choice = await G.careerChoiceList();
        out.careerResolve = (await G.resolveCareerChoice(choice[0]?.value))?.name === choice[0]?.label;
        out.careerForged = (await G.resolveCareerChoice("row:no-such-row")) === null && (await G.resolveCareerChoice(12)) === null;
        return out;
      } finally {
        for (const id of keep.actors) await game.actors.get(id)?.delete();
        for (const id of keep.tables) await game.tables.get(id)?.delete();
        for (const [k, v] of keep.rules) await game.settings.set(ns, k, v);
        await game.settings.set(ns, "min-creation-level", keep.level);
        for (const m of game.messages.contents.slice(-8).filter((m) => /Probe Builder/.test(m.content))) await m.delete();
        [...foundry.applications.instances.values()].find((x) => x.constructor.name === "KnaveryCharacterBuilder")?.close();
      }
    }, [SYS, TIME_SCALE], { label: "part 52's checks" });
    ok(["name", "abilities", "careers", "hp", "kit", "traits", "portrait"].every((x) => r.sections.includes(x)),
      "the builder stacks every section: name, abilities, careers, hit points, kit, traits, portrait", JSON.stringify(r.sections));
    ok(r.lockHeld === true, "a locked section holds through Roll everything unlocked", JSON.stringify({ lockHeld: r.lockHeld }));
    ok(r.spells3 === true && r.spellRows === 3 && r.kitRows >= r.careerItemCount && r.careerNames.length === 2 && r.careerItems,
      "three points in INT make three spellbooks in the Spellbooks section, and both careers bring their items into the kit list",
      JSON.stringify({ spells3: r.spells3, spellRows: r.spellRows, kitRows: r.kitRows, careerItemCount: r.careerItemCount, careers: r.careerNames, items: r.careerItems }));
    ok(Number(r.hpHead) === r.hpShown, "the Hit points section shows the rolled HP", JSON.stringify({ hpHead: r.hpHead, hp: r.hpShown }));
    ok(r.made && r.wrote && r.summaryCard,
      "Create writes exactly what the window showed — abilities, HP, coins, careers, traits, portrait — and whispers the summary card",
      JSON.stringify({ made: r.made, wrote: r.wrote, card: r.summaryCard }));
    ok(r.applyLabel.startsWith("Apply to") && r.applied === true,
      "Roll Character opens the builder as Apply to the knave, confirms, and lands the new build on it",
      JSON.stringify({ label: r.applyLabel, applied: r.applied }));
    ok(r.raisesOk && r.raisesBad && r.hpStepsOk && r.hpStepsBad && r.careerResolve && r.careerForged,
      "a player's request is held to the rules: raises are three different abilities a level, HP steps stay inside their dice, careers resolve only to real rows or career items",
      JSON.stringify({ raises: [r.raisesOk, r.raisesBad], hp: [r.hpStepsOk, r.hpStepsBad], careers: [r.careerResolve, r.careerForged] }));
  });

  await section("53. Create Knave: Roll Everything at once; forename and surname with dice and pick lists; Place the ability points covers the level's allowance and unticks; named portrait samples, double-click to the browser; Knave 2e p4's weapons and armor and the kit's offers in the kit picker (user, 2026-12-22 and 2026-12-23).", async () => {
    const r = await writeInPage(gm, async ([sys, scale]) => {
      const until = async (fn, ms = 10000) => {
        const end = Date.now() + ms * scale;
        for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await new Promise((res) => setTimeout(res, 150)); }
      };
      const ns = "base-knavery";
      const out = {};
      const keep = { actors: [] };
      try {
        // 0. The sidebar button reads Create Knave (user, 2026-12-22: "DUDE").
        out.button = document.querySelector("#knavery-directory-buttons button")?.textContent.trim() ?? "";

        // 1. Roll Everything: a whole knave at once, no builder window.
        game.knavery.createCharacterInteractive();
        let ch = await until(() => document.querySelector(".knavery-create-chooser"), 20000);
        const before = new Set(game.actors.map((a) => a.id));
        ch?.querySelector('.form-footer button[data-action="roll"]')?.click();
        const pc = await until(() => game.actors.find((a) => !before.has(a.id) && a.type === "character"
          && a.system.generationEnabled === false && a.items.size > 0), 30000);
        if (pc) keep.actors.push(pc.id);
        out.rolledAtOnce = !!pc && !document.querySelector(".knavery-builder");
        // Armed like a player would be (user, 2026-12-22, "not assigning a weapon or armor???"):
        // in a careers world the knave carries a weapon and armor, unless the kit already filled
        // every slot (rollRandomArms adds only what fits).
        out.rolledArms = pc ? {
          weapons: pc.items.filter((i) => i.type === "weapon").length,
          armor: pc.items.filter((i) => i.type === "armor").length,
          free: (pc.system.slotsMax ?? 0) - pc.calcSlotsUsed(),
        } : null;
        // The GM's recommended rations and torches come aboard, and nothing goes past the slots
        // (user, 2026-12-23), unless the card names what was set aside for them.
        const KEYS = await import(`${sys}/keys.js`);
        const card = game.messages.contents.slice(-6).reverse().find((m) => m.getFlag(ns, "generation"));
        const setAsideLine = !!card && card.content.includes(game.i18n.format("KNAVERY.Gen.SetAside", { list: "" }).replace(/[.:\s]+$/, ""));
        out.rolledKit = pc ? {
          rations: pc.items.some((i) => KEYS.isKind(i, "rations")),
          torch: pc.items.some((i) => KEYS.isKind(i, "torch")),
          used: pc.calcSlotsUsed(), max: pc.system.slotsMax ?? 0, setAsideLine,
          leftBehind: !!card && /Left behind/.test(card.content),
        } : null;
        await pc?.sheet?.close();

        // 2. The builder through the chooser.
        game.knavery.createCharacterInteractive();
        ch = await until(() => document.querySelector(".knavery-create-chooser"), 20000);
        ch?.querySelector('.form-footer button[data-action="builder"]')?.click();
        const app = await until(() => [...foundry.applications.instances.values()].find((x) => x.constructor.name === "KnaveryCharacterBuilder" && x.rendered), 20000);
        const el = () => app.element;

        // Each die shows what it rolls on (user, 2026-12-23): a table's formula, else its list's
        // length — two d10s for a d100, a d6 for the abilities, the pair of dice for the kit.
        const CB = await import(`${sys}/character-builder.js`);
        const LU0 = await import(`${sys}/level-up.js`);
        const R0 = await import(`${sys}/rules.js`);
        const dieOf = (sel) => el().querySelector(sel)?.querySelector("i")?.className ?? null;
        const pair = el().querySelector("i.kn-d100");
        out.dice = {
          first: dieOf('button[data-action="rollNamePart"][data-part="first"]'), wantFirst: CB.dieIcon(app.dice.first),
          last: dieOf('button[data-action="rollNamePart"][data-part="last"]'), wantLast: CB.dieIcon(app.dice.last),
          name: dieOf('[data-section="name"] .kn-b-head .kn-b-die'),
          abilities: dieOf('[data-section="abilities"] .kn-b-head .kn-b-die'),
          kit: dieOf('[data-section="kit"] .kn-b-head .kn-b-die'),
          portrait: dieOf('[data-section="portrait"] .kn-b-head .kn-b-die'),
          careers: R0.usesCareers() ? dieOf('[data-section="careers"] .kn-b-head .kn-b-die') : "off",
          wantCareers: R0.usesCareers() ? CB.dieIcon(app.dice.careers) : "off",
          hp: dieOf('[data-section="hp"] .kn-b-head .kn-b-die'),
          wantHp: R0.takeFiveHp() ? null : CB.dieIcon(LU0.firstLevelHpFormula()),
          pure: [CB.dieIcon("1d100"), CB.dieIcon("1d20"), CB.dieIcon("1d4 + 2"), CB.dieIcon("1d6 + 1d8"), CB.dieIcon(12), CB.dieIcon(37), CB.dieIcon(null),
            CB.dieIcon("1d3"), CB.dieIcon("1d200"), CB.dieIcon(250)],
          // The d100 is this project's drawing of two d10s, a mask in the text colour.
          pairMask: pair ? (getComputedStyle(pair).maskImage || getComputedStyle(pair).webkitMaskImage || "") : "none shown",
        };

        // The name: two labelled fields, rolled, joined in the draft; typing renames Create.
        const first = el().querySelector('input[name="first-name"]');
        const last = el().querySelector('input[name="last-name"]');
        out.nameFields = {
          two: !!first && !!last,
          rolled: !!first?.value,
          joined: app.draft.name === [first?.value, last?.value].filter(Boolean).join(" "),
          labeled: !!el().querySelector('label[for="kn-b-first-name"]') && !!el().querySelector('label[for="kn-b-last-name"]'),
          lists: el().querySelectorAll('button[data-action="pickNamePart"]').length === 2
            && el().querySelectorAll('button[data-action="rollNamePart"]').length === 2,
        };
        first.value = "Probe";
        first.dispatchEvent(new Event("input", { bubbles: true }));
        last.value = "Chooser";
        last.dispatchEvent(new Event("input", { bubbles: true }));
        out.createLabel = el().querySelector(".kn-b-create-label")?.textContent.trim() ?? "";

        // The pick list: the forename's list icon opens a searchable list, and a click takes the name.
        el().querySelector('button[data-action="pickNamePart"][data-part="first"]')?.click();
        const choice = await until(() => document.querySelector(".kn-b-name-picker .kn-b-name-choice"), 8000);
        out.namePick = { rows: document.querySelectorAll(".kn-b-name-picker .kn-b-name-choice").length };
        const pickedName = choice?.dataset.name ?? null;
        choice?.click();
        out.namePick.took = !!await until(() => el().querySelector('input[name="first-name"]')?.value === pickedName
          && !document.querySelector(".kn-b-name-picker"), 8000);

        // 3. The place box ticks AND unticks (it could never be unticked before), and places the first level's 3
        // points; each level above 1 keeps its row of three picks (Knave 2e p4, p6; user, 2026-12-23).
        const place = el().querySelector('input[name="place"]');
        place.checked = true;
        place.dispatchEvent(new Event("change", { bubbles: true }));
        out.placeOn = !!await until(() => app.draft.abilities?.mode === "points" && el().querySelector(".kn-points"), 8000);
        const want = 3;
        out.placeBudget = {
          want,
          left: el().querySelector(".kn-points-left")?.textContent.trim() ?? "",
          label: el().querySelector(".kn-b-place")?.textContent.trim() ?? "",
          level: app.draft.level,
          raises: app.draft.abilities.raises.length,
          rows: el().querySelectorAll('[data-section="abilities"] .kn-b-level-row').length,
        };
        const place2 = await until(() => el().querySelector('input[name="place"]:checked'), 8000);
        // A real toggle while checked (user, 2026-12-22, "it should be a toggle!!!"): core paints a
        // duotone glyph on BOTH pseudo-elements of a checked box (foundry2.css :checked::after), so
        // the switch must clear ::after too, and stand its 40px track wide.
        out.placeLook = place2 ? {
          after: getComputedStyle(place2, "::after").content,
          width: Math.round(place2.getBoundingClientRect().width),
          isSwitch: place2.classList.contains("kn-switch"),
        } : null;
        place2.checked = false;
        place2.dispatchEvent(new Event("change", { bubbles: true }));
        out.placeOff = !!await until(() => app.draft.abilities?.mode !== "points" && !el().querySelector(".kn-points")
          && el().querySelector('input[name="place"]') && !el().querySelector('input[name="place"]:checked'), 8000);

        // 4. The kit picker (user, 2026-12-23): one button, "Click here to add weapons, armor, or other gear", opens a
        // window with the two boxes and the groups; each row names its slots and a + takes it, the boxes
        // following; ammo shows only once a weapon that shoots it is taken, and goes with it; what would not
        // fit has its + off and says what it needs, and a forced + is refused; a reroll that leaves less
        // room sets the newest picks aside; the kit list's × puts each back; Done and the builder close it.
        const R = await import(`${sys}/rules.js`);
        out.armsOn = R.usesCareers();
        const addBtn = el().querySelector('button[data-action="openKitPicker"]');
        out.arms = { button: !!addBtn, select: !!el().querySelector('select[name="arms-add"]') };
        if (addBtn) {
          out.arms.label = addBtn.textContent.trim() === game.i18n.localize("KNAVERY.Builder.ArmsAdd")
            && game.i18n.localize("KNAVERY.Builder.ArmsAdd") === "Click here to add weapons, armor, or other gear";
          // A known slate: no careers, no spellbooks, CON 3 — thirteen slots, the coins under one.
          app.draft.careers = [null, null];
          app.draft.spells = { rows: [], missing: false };
          app.draft.abilities.base.CON = 3;
          await app.render();
          // Nothing greyed in the kit list: only what the knave starts with, under its head.
          out.arms.list = {
            head: !!el().querySelector(".kn-b-items li.kn-b-items-head"),
            noBoxes: !el().querySelector(".kn-b-items input.kn-b-take"),
            noGrey: !el().querySelector(".kn-b-items li.kn-b-left, .kn-b-items li.kn-b-noroom"),
          };
          el().querySelector('button[data-action="openKitPicker"]').click();
          const picker = await until(() => (app.picker?.rendered ? app.picker : null), 8000);
          const pel = () => app.picker?.element;
          const group = (key) => pel()?.querySelector(`.kn-kp-group[data-group="${key}"]`);
          const row = (sel) => pel()?.querySelector(sel);
          const capText = (root) => root?.querySelector(".kn-b-cap-slots .kn-b-cap-val")?.textContent.trim() ?? null;
          const sameBoxes = () => capText(pel()) !== null && capText(pel()) === capText(el())
            && pel().querySelector(".kn-b-cap-ac .kn-b-cap-val")?.textContent.trim() === el().querySelector(".kn-b-cap-ac .kn-b-cap-val")?.textContent.trim();
          out.arms.picker = picker ? {
            boxes: sameBoxes(),
            groups: ["recommended", "kit", "weapons", "armor"].every((k) => !!group(k)),
            noAmmo: !group("ammo"),
            rec: ["rations", "torches"].every((k) => !!group("recommended")?.querySelector(`.kn-kp-row[data-key="${k}"]`)),
            labelled: [...pel().querySelectorAll(".kn-kp-row .kn-kp-slots")].every((s) => /^(no slot|\d+ slots?|needs \d+ · \d+ free)$/.test(s.textContent.trim())),
            search: !!pel().querySelector("input.kn-kp-filter"),
          } : null;
          if (picker) {
            const armsRows = () => [...pel().querySelectorAll('.kn-kp-group[data-group="weapons"] .kn-kp-row, .kn-kp-group[data-group="armor"] .kn-kp-row')];
            const fitting = () => armsRows().filter((r) => r.querySelector('button[data-action="pickAdd"]:not([disabled])')).map((r) => r.dataset.name);
            const blockedRows = () => armsRows().filter((r) => r.querySelector('button[data-action="pickAdd"][disabled]'));
            const addArms = async (name) => {
              const n = app.draft.arms.length;
              const r = armsRows().find((x) => x.dataset.name === name);
              r?.querySelector('button[data-action="pickAdd"]')?.click();
              return !!await until(() => app.draft.arms.length === n + 1 && sameBoxes(), 8000);
            };
            // The rope, taken first, is the oldest pick: the set-aside below leaves it.
            row('.kn-kp-row[data-key="rope"] button[data-action="pickAdd"]')?.click();
            out.arms.rope = !!await until(() => app.draft.kitTake.rope === true
              && row('.kn-kp-row[data-key="rope"]')?.classList.contains("kn-kp-taken")
              && el().querySelector('.kn-b-items button[data-action="removeTake"][data-take="rope"]') && sameBoxes(), 8000);
            // A Bow brings the ammo offer; taking the arrows, then putting the Bow back, takes the arrows away too.
            const bowName = armsRows().map((r) => r.dataset.name).find((n) => n === "Bow") ?? null;
            out.arms.ammo = { bow: bowName };
            if (bowName && await addArms(bowName)) {
              out.arms.ammo.offered = !!await until(() => group("recommended")?.querySelector('.kn-kp-row[data-key="arrows"] .kn-b-rec'), 8000);
              row('.kn-kp-row[data-key="arrows"] button[data-action="pickAdd"]')?.click();
              out.arms.ammo.taken = !!await until(() => app.draft.kitTake.arrows === true
                && el().querySelector('.kn-b-items button[data-action="removeTake"][data-take="arrows"]'), 8000);
              const n = app.draft.arms.length;
              armsRows().find((x) => x.dataset.name === bowName)?.querySelector('button[data-action="pickRemove"]')?.click();
              out.arms.ammo.gone = !!await until(() => app.draft.arms.length === n - 1 && app.draft.kitTake.arrows !== true
                && !pel()?.querySelector('.kn-kp-row[data-key="arrows"]') && !el().querySelector('.kn-b-items [data-take="arrows"]'), 8000);
            }
            const firstPick = fitting()[0];
            out.arms.option = firstPick ?? null;
            out.arms.added = !!firstPick && await addArms(firstPick)
              && [...el().querySelectorAll(".kn-b-items .kn-b-item-name")].some((x) => x.textContent.trim().startsWith(firstPick))
              && !!armsRows().find((x) => x.dataset.name === firstPick)?.querySelector(".kn-kp-count")?.textContent.includes("×1");
            // Fill until a row no longer fits: every pick lands, and the count never turns red.
            for (let i = 0; i < 16 && fitting().length && !blockedRows().length; i++) {
              if (!await addArms(fitting()[0])) break;
            }
            out.arms.greyed = blockedRows().length > 0
              && blockedRows().every((r) => /^needs \d+ · \d+ free$/.test(r.querySelector(".kn-kp-slots")?.textContent.trim()));
            out.arms.neverRed = !el().querySelector(".kn-b-cap-slots.peril") && !pel().querySelector(".kn-b-cap-slots.peril");
            // A greyed + forced through is refused: nothing lands.
            const blocked = blockedRows()[0];
            if (blocked) {
              const n = app.draft.arms.length;
              const b = blocked.querySelector('button[data-action="pickAdd"]');
              b.disabled = false;
              b.click();
              await new Promise((res) => setTimeout(res, 1500 * scale));
              out.arms.refused = app.draft.arms.length === n && !el().querySelector(".kn-b-cap-slots.peril");
            }
            // Fill every slot that is left, then take room away (CON 3 to 0): the newest picks are
            // set aside and named; the rope stays.
            for (let i = 0; i < 16 && fitting().length; i++) {
              if (!await addArms(fitting()[0])) break;
            }
            const had = app.draft.arms.map((a) => a.name);
            app.draft.abilities.base.CON = 0;
            await app.render();
            const note = await until(() => el().querySelector(".kn-b-set-aside"), 8000);
            out.arms.setAside = {
              note: !!note,
              fewer: app.draft.arms.length < had.length,
              oldestKept: app.draft.arms.every((a, i) => a.name === had[i]),
              rope: app.draft.kitTake.rope === true,
              fits: !el().querySelector(".kn-b-cap-slots.peril"),
              // The open picker follows the builder's render.
              follows: !!await until(() => sameBoxes(), 8000),
            };
            // Done closes the picker; the button opens it again.
            pel().querySelector('button[data-action="pickDone"]')?.click();
            out.arms.done = !!await until(() => !app.picker?.rendered, 8000);
          }
          // The kit list's × takes each back: the weapons and armor, then the rope.
          while (el().querySelector('button[data-action="removeArms"]')) {
            const n = app.draft.arms.length;
            el().querySelector('button[data-action="removeArms"]').click();
            if (!await until(() => app.draft.arms.length === n - 1, 8000)) break;
          }
          el().querySelector('button[data-action="removeTake"][data-take="rope"]')?.click();
          out.arms.removed = !!await until(() => app.draft.arms.length === 0 && app.draft.kitTake.rope !== true
            && !el().querySelector('button[data-action="removeArms"], button[data-action="removeTake"]'), 8000);
          // Opened again, the picker closes with the builder (below, app.close()).
          el().querySelector('button[data-action="openKitPicker"]')?.click();
          out.arms.reopened = !!await until(() => app.picker?.rendered, 8000);
          globalThis.knProbePicker = app.picker;
        }

        // 5. The portrait samples: at most one NAMED tile per gallery that is on; a click picks it,
        // a double-click opens that gallery in the portrait browser, as the big portrait does.
        const ART = await import(`${sys}/art.js`);
        const on = ART.GALLERIES.filter((g) => g.id !== "gameicons" && ART.galleryOn(g.id)).length;
        const tiles = await until(() => { const t = el().querySelectorAll(".kn-b-portrait-pick"); return t.length ? t : null; }, 8000);
        out.portrait = { tiles: tiles?.length ?? 0, withinOn: (tiles?.length ?? 0) >= 1 && (tiles?.length ?? 0) <= on };
        if (tiles?.length) {
          out.portrait.named = el().querySelectorAll(".kn-b-portrait-name").length === tiles.length;
          out.portrait.bigOpens = !!el().querySelector('button[data-action="openPortraits"] img.kn-b-portrait');
          const pickImg = tiles[tiles.length - 1].querySelector("img")?.getAttribute("src");
          tiles[tiles.length - 1].click();
          out.portrait.picked = !!await until(() => app.draft.portrait?.img === pickImg
            && el().querySelector(".kn-b-portrait")?.getAttribute("src") === pickImg, 8000);
          out.portrait.marked = !!await until(() => el().querySelector(".kn-b-portrait-pick.kn-b-chosen"), 8000);
          el().querySelector(".kn-b-portrait-pick.kn-b-chosen")?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
          out.portrait.gallery = !!await until(() => document.querySelector(".knavery-portrait-gallery"), 8000);
          await [...foundry.applications.instances.values()].find((x) => x.element?.querySelector?.(".knavery-portrait-gallery"))?.close();
        }
        await app.close();
        if (out.arms?.reopened) out.arms.closedWithBuilder = !!await until(() => !globalThis.knProbePicker?.rendered, 8000);
        delete globalThis.knProbePicker;
        return out;
      } finally {
        for (const id of keep.actors) await game.actors.get(id)?.delete();
        for (const x of [...foundry.applications.instances.values()]) {
          if (x.constructor.name === "KnaveryCharacterBuilder" || x.constructor.name === "KnaveryKitPicker" || x.element?.classList?.contains("kn-b-name-picker")
            || x.element?.querySelector?.(".knavery-portrait-gallery")) x.close();
        }
        for (const m of game.messages.contents.slice(-6).filter((m) => m.getFlag(ns, "generation"))) await m.delete();
      }
    }, [SYS, TIME_SCALE], { label: "part 53's checks" });
    ok(r.button === "Create Knave", "the Actors sidebar's button reads Create Knave (user, 2026-12-22)", JSON.stringify({ button: r.button }));
    ok(r.rolledAtOnce === true, "Roll Everything makes the knave at once: Char Gen Mode off, gear aboard, no builder window", JSON.stringify({ rolledAtOnce: r.rolledAtOnce }));
    const rk = r.rolledKit ?? {};
    ok(!r.armsOn || (((rk.rations && rk.torch) || rk.setAsideLine) && (rk.used <= rk.max || rk.setAsideLine) && rk.leftBehind === false),
      "Roll Everything takes the GM's recommended rations and torches and stays inside its slots, else its card names what was set aside; no Left behind line (user, 2026-12-23)",
      JSON.stringify({ armsOn: r.armsOn, ...rk }));
    const dz = r.dice ?? {};
    ok(dz.first === dz.wantFirst && dz.last === dz.wantLast && dz.abilities === "fas fa-dice-d6" && dz.kit === "fas fa-dice"
      && dz.portrait === "fas fa-dice" && dz.name === (dz.wantFirst === dz.wantLast ? dz.wantFirst : "fas fa-dice") && dz.careers === dz.wantCareers && (dz.wantHp === null || dz.hp === dz.wantHp)
      && JSON.stringify(dz.pure) === JSON.stringify(["kn-d100", "fas fa-dice-d20", "fas fa-dice-d4", "fas fa-dice", "fas fa-dice-d12", "kn-d100", "fas fa-dice",
        "fas fa-dice-d4", "kn-d100", "kn-d100"])
      && (dz.pairMask === "none shown" || dz.pairMask.includes("icons/d100.svg")),
    "each builder die shows what it rolls on: the smallest die that holds its table (two d10s for a d100, a d4 for a d3), the d100 past 100 rows too (the user: Name's dice all percentile), the pair for several rolls — a d6 for the abilities, the hit points' own die, the pair for the kit and portrait; the d100 wears the two-d10 drawing (user, 2026-12-23)",
    JSON.stringify(dz));
    ok(!r.armsOn || !!r.rolledArms && ((r.rolledArms.weapons >= 1 && r.rolledArms.armor >= 1) || r.rolledArms.free < 1),
      "Roll Everything arms the knave like a player would: a weapon and armor aboard in a careers world, unless the kit left no slot (user, 2026-12-22)",
      JSON.stringify({ armsOn: r.armsOn, ...r.rolledArms }));
    ok(r.nameFields?.two && r.nameFields.rolled && r.nameFields.joined && r.nameFields.labeled && r.nameFields.lists && r.createLabel === "Create Probe Chooser",
      "the name is two labelled fields, each with its die and pick list, rolled and joined, and typing renames the Create button",
      JSON.stringify({ ...r.nameFields, label: r.createLabel }));
    ok(r.namePick?.rows >= 1 && r.namePick.took === true,
      "the forename's pick list opens with the table's names, and a click takes one into the field", JSON.stringify(r.namePick ?? null));
    ok(r.placeOn === true && r.placeOff === true,
      "Place the ability points myself ticks to the steppers and unticks back to rolled scores", JSON.stringify({ on: r.placeOn, off: r.placeOff }));
    ok(r.placeBudget?.label.includes("3 first-level") && r.placeBudget.left.includes("3")
      && r.placeBudget.raises === r.placeBudget.level - 1 && r.placeBudget.rows === r.placeBudget.level - 1,
      "placing covers the first level's 3 points: the box names them, the points left show them, and each level above 1 keeps its row of picks (Knave 2e p4, p6)",
      JSON.stringify(r.placeBudget ?? null));
    ok(r.placeLook?.after === "none" && r.placeLook.width >= 40 && r.placeLook.isSwitch === true,
      "the place switch is a clean toggle while checked: core's duotone ::after glyph cleared and the 40px track whole (user, 2026-12-22)",
      JSON.stringify(r.placeLook ?? null));
    const sa = r.arms?.setAside ?? {};
    const kp = r.arms?.picker ?? {};
    const am = r.arms?.ammo ?? {};
    ok(r.armsOn
      ? (r.arms?.button && !r.arms.select && r.arms.label === true && r.arms.list?.head && r.arms.list.noBoxes && r.arms.list.noGrey
        && kp.boxes && kp.groups && kp.noAmmo && kp.rec && kp.labelled && kp.search)
      : r.arms?.button === false && r.arms?.select === false,
    "the Kit's one button reads Click here to add weapons, armor, or other gear and opens the kit picker; the kit list shows only what the knave starts with, under a Starting kit | Slots head, nothing greyed; the picker shows the same Slots and Armor Class boxes, the GM's recommended rations and torches, the rest of the kit, the weapons and armor, each row naming its slots, a search box, and no ammunition while no ranged weapon is taken (user, 2026-12-23; absent outside a careers kit)",
    JSON.stringify({ armsOn: r.armsOn, ...r.arms, setAside: undefined }));
    ok(!r.armsOn || (r.arms?.rope === true && (am.bow === null || (am.offered && am.taken && am.gone))),
      "the picker's + takes the rope (Taken, with its × in the kit list, the boxes following); a Bow brings the arrows offer, the arrows are taken, and putting the Bow back takes the arrows and the offer away (user, 2026-12-23: ammunition only with a weapon that shoots it)",
      JSON.stringify({ rope: r.arms?.rope, ammo: am }));
    ok(!r.armsOn || (r.arms?.added === true && r.arms.greyed === true && r.arms.neverRed === true && r.arms.refused === true
      && sa.note && sa.fewer && sa.oldestKept && sa.rope && sa.fits && sa.follows && r.arms.done === true && r.arms.removed === true
      && r.arms.reopened === true && r.arms.closedWithBuilder === true),
    "a weapon or armor pick lands in the kit list (×1 in the picker); what would not fit has its + off and reads \"needs n · m free\", a forced + refused, the count never red; CON 3 to 0 sets the newest picks aside, named, the oldest and the rope kept, the open picker following; Done closes it; the list's × puts each back; the picker closes with the builder",
    JSON.stringify({ armsOn: r.armsOn, added: r.arms?.added, greyed: r.arms?.greyed, neverRed: r.arms?.neverRed, refused: r.arms?.refused,
      setAside: sa, done: r.arms?.done, removed: r.arms?.removed, reopened: r.arms?.reopened, closed: r.arms?.closedWithBuilder }));
    ok(r.portrait?.withinOn && r.portrait.named === true && r.portrait.bigOpens === true && r.portrait.picked === true && r.portrait.marked === true
      && r.portrait.gallery === true,
    "the portrait row samples each gallery that is on, named; a click becomes the portrait, marked chosen, and a double-click opens the portrait browser",
    JSON.stringify(r.portrait ?? null));
  });

  await section("54. The kit is Knave 2e p4's offer, taken in the kit picker; ammunition only with a weapon that shoots it; nothing given unasked — the coins ticked, the GM recommending rations and torches (user, 2026-12-23); what was taken arrives at Create; an offer that would not fit is off and refused; Roll Everything takes the rations, torches and only its own weapons' ammo; the Game Master's coins-per-level formula pays a start above level 1, inside the socket's bounds; a spreads book's viewer URL opens fitted on the first spread.", async () => {
    const r = await writeInPage(gm, async ([sys, scale]) => {
      const until = async (fn, ms = 10000) => {
        const end = Date.now() + ms * scale;
        for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await new Promise((res) => setTimeout(res, 150)); }
      };
      const ns = "base-knavery";
      const CB = await import(`${sys}/character-builder.js`);
      const G = await import(`${sys}/character-generator.js`);
      const R = await import(`${sys}/rules.js`);
      const keep = {
        coins: game.settings.get(ns, "level-coins"),
        rules: Object.keys((await import(`${sys}/config.js`)).RULES_PRESETS["2e"]).map((k) => [k, game.settings.get(ns, k)]),
        actors: [], tables: [],
      };
      const out = {};
      try {
        // A 2e world with no coins-per-level formula and a Careers table of this part's own.
        await R.applyRules("2e");
        await game.settings.set(ns, "level-coins", "");
        const rows = ["Tinker: hammer, twine", "Gravedigger: shovel, lantern"];
        const existing = game.tables.getName("Careers");
        const table = existing ?? await RollTable.create({
          name: "Careers", formula: "1d2",
          results: rows.map((t, i) => ({ type: "text", name: t, range: [i + 1, i + 1], weight: 1 })),
        });
        if (!existing) keep.tables.push(table.id);

        await CB.KnaveryCharacterBuilder.open();
        const app = await until(() => [...foundry.applications.instances.values()].find((x) => x.constructor.name === "KnaveryCharacterBuilder" && x.rendered));
        const el = () => app.element;
        const kit = () => el().querySelector('[data-section="kit"]');

        // 1. The offer lives in the kit picker (user, 2026-12-23: "it should all be moved to the menu", nothing
        // greyed out): the kit list starts with no offer row, the coins ticked; the hints say the GM recommends
        // rations and torches; the picker lists them under Recommended by the GM, the rope under Other gear,
        // and no ammunition while no weapon that shoots it is taken.
        const pel = () => app.picker?.element;
        const group = (key) => pel()?.querySelector(`.kn-kp-group[data-group="${key}"]`);
        const hints = () => [...kit().querySelectorAll("p.kn-b-hint")].map((p) => p.textContent.trim());
        kit().querySelector('button[data-action="openKitPicker"]')?.click();
        const picker = await until(() => (app.picker?.rendered ? app.picker : null), 8000);
        const headInk = (key) => (group(key) ? getComputedStyle(group(key).querySelector("h4")).color : null);
        out.offer = {
          noOffers: !kit().querySelector('.kn-b-items [data-take], .kn-b-items .kn-b-left, .kn-b-items .kn-b-noroom'),
          coinsOn: !!kit().querySelector('.kn-b-coins input.kn-b-take[data-take="coins"]:checked'),
          hint: hints().includes(game.i18n.localize("KNAVERY.Builder.KitOffer")),
          shopHint: hints().some((t) => /Marketplace/.test(t)),
          picker: !!picker,
          rec: ["rations", "torches"].every((k) => !!group("recommended")?.querySelector(`.kn-kp-row[data-key="${k}"]`)),
          recHead: group("recommended")?.querySelector("h4")?.textContent.trim() === game.i18n.localize("KNAVERY.Builder.PickRecommended"),
          recInk: !!headInk("recommended") && headInk("recommended") !== headInk("kit"),
          rope: !!group("kit")?.querySelector('.kn-kp-row[data-key="rope"]'),
          noAmmo: !group("ammo"),
          // The spellbooks left the picker for their own section (round 9): nothing in it starts taken.
          nothingTaken: !pel()?.querySelector(".kn-kp-row.kn-kp-taken"),
          noSpellGroup: !group("spells"),
        };

        // 2. The picker's + takes rations and torches, the coins' box puts the purse back: the kit list
        // shows them with their ×, no rope; the coins line dims and the purse reads 0; Create makes exactly that.
        const take = async (key) => {
          pel()?.querySelector(`.kn-kp-row[data-key="${key}"] button[data-action="pickAdd"]`)?.click();
          return !!await until(() => app.draft.kitTake?.[key] === true
            && kit().querySelector(`.kn-b-items button[data-action="removeTake"][data-take="${key}"]`)
            && pel()?.querySelector(`.kn-kp-row[data-key="${key}"]`)?.classList.contains("kn-kp-taken"), 8000);
        };
        const coinsBox = () => kit().querySelector('input.kn-b-take[data-take="coins"]');
        let coinsOff = false;
        if (coinsBox()) {
          coinsBox().checked = false;
          coinsBox().dispatchEvent(new Event("change", { bubbles: true }));
          coinsOff = !!await until(() => app.draft.kitTake?.coins === false && coinsBox()?.checked === false, 8000);
        }
        out.ticked = await take("rations") && await take("torches") && coinsOff;
        out.look = {
          listed: ["rations", "torches"].every((k) => !!kit().querySelector(`.kn-b-items [data-take="${k}"]`)),
          rope: !kit().querySelector('.kn-b-items [data-take="rope"]'),
          coins: !!await until(() => kit().querySelector(".kn-b-coins.kn-b-left"), 8000),
          zero: app.draft.coins === 0,
        };
        await app.picker?.close();
        app.draft.name = "Probe Kit Offer";
        el().querySelector('button[data-action="create"]').click();
        const pc = await until(() => { const a = game.actors.getName("Probe Kit Offer"); return a?.items.size > 0 && a.system.generationEnabled === false ? a : null; }, 30000);
        if (pc) keep.actors.push(pc.id);
        const pcCard = game.messages.contents.slice(-4).find((m) => m.getFlag(ns, "generation") && m.content.includes("Probe Kit Offer"));
        out.made = pc ? {
          rations: !!pc.items.getName("Rations"),
          torch: !!pc.items.getName("Torch"),
          arrows: !!pc.items.getName("Arrows"),
          rope: !!pc.items.getName("Rope (50')"),
          coins: pc.system.coins,
          lines: !!pcCard && !/Left behind/.test(pcCard.content) && !/Set aside/.test(pcCard.content),
        } : null;

        // 3. An offer that would not fit has its + off, says what it needs and is refused (user, 2026-12-23): a
        // second window, no careers or spellbooks, CON 0, weapons and armor taken in its picker until no slot is left.
        await CB.KnaveryCharacterBuilder.open();
        const app2 = await until(() => [...foundry.applications.instances.values()].find((x) => x.constructor.name === "KnaveryCharacterBuilder" && x.rendered && x !== app));
        if (app2) {
          app2.draft.careers = [null, null];
          app2.draft.spells = { rows: [], missing: false };
          app2.draft.abilities.base.CON = 0;
          await app2.render();
          app2.element.querySelector('button[data-action="openKitPicker"]')?.click();
          await until(() => app2.picker?.rendered, 8000);
          const pel2 = () => app2.picker?.element;
          const fitting = () => [...(pel2()?.querySelectorAll('.kn-kp-group[data-group="weapons"] .kn-kp-row, .kn-kp-group[data-group="armor"] .kn-kp-row') ?? [])]
            .filter((r) => r.querySelector('button[data-action="pickAdd"]:not([disabled])'));
          for (let i = 0; i < 16 && fitting().length; i++) {
            const n = app2.draft.arms.length;
            fitting()[0].querySelector('button[data-action="pickAdd"]').click();
            if (!await until(() => app2.draft.arms.length === n + 1, 8000)) break;
          }
          const rowOf = () => pel2()?.querySelector('.kn-kp-row[data-key="rations"]');
          const btn = () => rowOf()?.querySelector('button[data-action="pickAdd"]');
          await until(() => btn()?.disabled, 8000);
          out.noRoom = {
            greyed: btn()?.disabled === true && rowOf()?.classList.contains("kn-kp-noroom")
              && /^needs \d+ · \d+ free$/.test(rowOf()?.querySelector(".kn-kp-slots")?.textContent.trim() ?? ""),
            tip: btn()?.dataset.tooltip === "KNAVERY.Builder.NoRoom",
          };
          // Forced through anyway, the + is refused.
          if (btn()) {
            btn().disabled = false;
            btn().click();
            await new Promise((res) => setTimeout(res, 1500 * scale));
            out.noRoom.refused = app2.draft.kitTake.rations !== true && !app2.element.querySelector('.kn-b-items [data-take="rations"]')
              && !app2.element.querySelector(".kn-b-cap-slots.peril");
          }
          await app2.close();
        }

        // 4. Roll Everything (no picker): the coins, rations and torches, and only the ammo its own
        // weapons shoot — never the quiver without a bow (user, 2026-12-23) — inside its slots.
        // CON 3 by points leaves room; the arms pinned for the bow and sling cases.
        const SL = await import(`${sys}/documents/actor.js`);
        const KEYS = await import(`${sys}/keys.js`);
        const con3 = { STR: 0, DEX: 0, CON: 3, INT: 0, WIS: 0, CHA: 0 };
        const shape = async (built) => {
          const careerItems = [];
          for (const c of built.careers) for (const e of c.system?.startingItems ?? []) { const d = await G.resolveStartingItem(e); if (d) careerItems.push(d); }
          const all = [...built.items, ...careerItems];
          const shot = new Set(all.map(G.kitAmmoKind).filter(Boolean));
          const ammoKinds = Object.entries(built.kitTake ?? {}).filter(([, v]) => v).map(([k]) => k);
          const used = all.reduce((n, i) => n + SL.slotsForItem(i), 0) + G.kitCoinSlots(built.system.coins) + ammoKinds.length;
          return {
            kitTake: built.kitTake,
            rations: built.items.some((i) => KEYS.isKind(i, "rations")),
            torch: built.items.some((i) => KEYS.isKind(i, "torch")),
            rope: built.items.some((i) => i.name === "Rope (50')"),
            ammoShot: ammoKinds.every((k) => shot.has(k)),
            setAside: built.notes.filter((n) => /Set aside/.test(n)),
            used, max: 10 + (built.system.abilities.CON.value ?? 0),
          };
        };
        out.roll = {
          none: await shape(await G.buildCharacter({ level: 1, abilities: con3, picks: { arms: [] } })),
          bow: await shape(await G.buildCharacter({ level: 1, abilities: con3, picks: { arms: ["Bow"] } })),
          sling: await shape(await G.buildCharacter({ level: 1, abilities: con3, picks: { arms: ["Sling"] } })),
          random: [],
        };
        for (let i = 0; i < 3; i++) out.roll.random.push(await shape(await G.buildCharacter({ level: 1 })));

        // 3. Coins per level above the first (the Game Master's formula, user 2026-12-22): a level-3
        // build adds two payouts to the 3d6×10 base, the card says so, and the socket's validators
        // take only a purse inside the widened bounds.
        await game.settings.set(ns, "level-coins", "1000");
        out.bounds = await G.levelCoinsBounds(3);
        const built = await G.buildCharacter({ level: 3 });
        out.levelCoins = {
          coins: built.system.coins,
          inRange: built.system.coins >= 2030 && built.system.coins <= 2180,
          note: built.notes.some((n) => n.includes("1000")),
        };
        out.coinsValid = {
          low: await G.validCoins(2030, 3, null) === 2030,
          under: await G.validCoins(2029, 3, null) === null,
          forged: await G.validCoins(29, 3, null) === null,
          noBase: await G.validCoins(2000, 3, { coins: false }) === 2000 && await G.validCoins(1999, 3, { coins: false }) === null,
          take: JSON.stringify(G.validKitTake({ rations: true, bogus: true, coins: false, rope: "yes" })) === JSON.stringify({ coins: false, rations: true })
            && G.validKitTake(null) === null && JSON.stringify(G.validKitTake({})) === "{}",
        };

        // 4. A spreads book (pure): the layout marks spreads, printed page 2 is PDF sheet 2's left
        // half, and the viewer URL carries page-fit so pdf.js sizes to the landscape sheet, never
        // a zoom remembered from the portrait cover (user, 2026-12-22).
        const RB = await import(`${sys}/rulebook.js`);
        const layout = [
          { pdf: 1, half: "full" },
          { pdf: 2, half: "left" }, { pdf: 2, half: "right" },
          { pdf: 3, half: "left" }, { pdf: 3, half: "right" },
        ];
        const url = RB.viewerUrl("knavery-rulebook/probe.pdf", { page: 2, offset: 0, layout, fit: RB.hasSpreads(layout) });
        const plain = RB.viewerUrl("knavery-rulebook/probe.pdf", { page: 2, offset: 0, layout: [{ pdf: 1, half: "full" }, { pdf: 2, half: "full" }] });
        out.spreads = {
          has: RB.hasSpreads(layout) === true && RB.hasSpreads([{ pdf: 1, half: "full" }]) === false,
          firstSpread: RB.toPrinted(2, 0, layout) === 2,
          fitted: /#page=2&zoom=page-fit$/.test(url),
          plain: /#page=2$/.test(plain),
        };
        return out;
      } finally {
        for (const id of keep.actors) await game.actors.get(id)?.delete();
        for (const id of keep.tables) await game.tables.get(id)?.delete();
        for (const [k, v] of keep.rules) await game.settings.set(ns, k, v);
        await game.settings.set(ns, "level-coins", keep.coins);
        for (const m of game.messages.contents.slice(-8).filter((m) => /Probe Kit Offer/.test(m.content))) await m.delete();
        for (const x of [...foundry.applications.instances.values()]) {
          if (x.constructor.name === "KnaveryCharacterBuilder" || x.constructor.name === "KnaveryKitPicker") x.close();
        }
      }
    }, [SYS, TIME_SCALE], { label: "part 54's checks" });
    const of = r.offer ?? {};
    ok(of.noOffers === true && of.coinsOn === true && of.hint === true && of.shopHint === true && of.picker === true && of.rec === true
      && of.recHead === true && of.recInk === true && of.rope === true && of.noAmmo === true && of.nothingTaken === true && of.noSpellGroup === true,
    "the kit list starts with no offer and nothing greyed, the coins ticked, the hints naming the GM's rations and torches and the Marketplace; the picker lists rations and torches under Recommended by the GM (its own ink), the rope under Other gear, nothing taken, no ammunition without a weapon that shoots it and no Spellbooks group (user, 2026-12-23)",
    JSON.stringify(of));
    ok(r.ticked === true && r.look?.listed === true && r.look.rope === true && r.look.coins === true && r.look.zero === true,
      "the picker's + takes the rations and torches into the kit list, each with its ×, no rope; unticking the coins dims their line and the purse reads 0",
      JSON.stringify({ ticked: r.ticked, ...r.look }));
    ok(r.made?.rations === true && r.made.torch === true && r.made.arrows === false && r.made.rope === false
      && r.made.coins === 0 && r.made.lines === true,
    "Create makes exactly what was taken — rations and torches, no rope, no arrows, no coins — and the card has no Left behind or Set aside line",
    JSON.stringify(r.made ?? null));
    ok(r.noRoom?.greyed === true && r.noRoom.tip === true && r.noRoom.refused === true,
      "with no slot left the picker's rations row has its + off, reads \"needs n · m free\" with the No room tip, and a + forced through is refused (user, 2026-12-23)",
      JSON.stringify(r.noRoom ?? null));
    const rl = r.roll ?? {};
    const inside = (x) => !!x && (x.used <= x.max || x.setAside.length > 0);
    // The careers may be a world's own table: every kind taken must be one the knave's own weapons shoot.
    ok(rl.none && rl.none.rations && rl.none.torch && !rl.none.rope && rl.none.ammoShot && inside(rl.none)
      && rl.bow && (rl.bow.kitTake?.arrows === true || rl.bow.setAside.some((n) => /Arrows/.test(n))) && rl.bow.ammoShot && inside(rl.bow)
      && rl.sling && (rl.sling.kitTake?.["sling-stones"] === true || rl.sling.setAside.some((n) => /Sling Stones/.test(n))) && rl.sling.ammoShot && inside(rl.sling)
      && rl.random?.length === 3 && rl.random.every((x) => x.ammoShot && inside(x)),
    "Roll Everything takes the coins, rations and torches but no rope; ammo only for its own weapons — no quiver without a bow, a bow's arrows, a sling's stones — every random knave's too, all inside the slots (user, 2026-12-23)",
    JSON.stringify(rl));
    ok(JSON.stringify(r.bounds) === "[2000,2000]" && r.levelCoins?.inRange === true && r.levelCoins.note === true,
      "the coins-per-level formula pays once a level after the first: a level-3 build lands at the 3d6×10 base plus 2000, and the card names the formula",
      JSON.stringify({ bounds: r.bounds, ...r.levelCoins }));
    ok(r.coinsValid?.low && r.coinsValid.under && r.coinsValid.forged && r.coinsValid.noBase && r.coinsValid.take,
      "the socket's purse and kit-box validators hold a request to the dice: the widened bounds, the no-base bounds, and only known kit keys",
      JSON.stringify(r.coinsValid ?? null));
    ok(r.spreads?.has && r.spreads.firstSpread && r.spreads.fitted && r.spreads.plain,
      "a spreads layout is told apart, printed page 2 is the first spread, and the viewer URL carries zoom=page-fit only then",
      JSON.stringify(r.spreads ?? null));
  });

  await section("55. A die per trait and the Failed Career homebrew rule (user, 2026-12-23): each trait row has its own die showing its table (d20 for the Knave 1e traits) that rerolls only that trait; with the rule on, Career 2 reads Failed Career in the builder (its kit rows at no slot, tagged) and on the sheet, its items weigh nothing on that knave (out of the slot count and the wound layout), tagged in the Inventory, weigh again on another knave or with the rule off; a swapped career keeps its place; the creation card names the failed career.", async () => {
    const r = await writeInPage(gm, async ([sys, scale]) => {
      const until = async (fn, ms = 10000) => {
        const end = Date.now() + ms * scale;
        for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await new Promise((res) => setTimeout(res, 150)); }
      };
      const ns = "base-knavery";
      const CB = await import(`${sys}/character-builder.js`);
      const G = await import(`${sys}/character-generator.js`);
      const R = await import(`${sys}/rules.js`);
      const SL = await import(`${sys}/documents/actor.js`);
      const HB = await import(`${sys}/homebrew.js`);
      const keep = {
        rules: Object.keys((await import(`${sys}/config.js`)).RULES_PRESETS["2e"]).map((k) => [k, game.settings.get(ns, k)]),
        failed: game.settings.get(ns, "failed-career"),
        actors: [], messages: game.messages.map((m) => m.id),
      };
      const out = { helpers: typeof HB.failedCareerOf === "function" && typeof HB.isFailedCareerItem === "function" };
      const builder = async () => {
        await CB.KnaveryCharacterBuilder.open();
        return until(() => [...foundry.applications.instances.values()].find((x) => x.constructor.name === "KnaveryCharacterBuilder" && x.rendered));
      };
      try {
        await R.applyRules("2e");
        await game.settings.set(ns, "failed-career", false);

        // 1. A die per trait: its icon is its table's die, and it rerolls only its own trait.
        let app = await builder();
        const dice = () => [...app.element.querySelectorAll('.kn-b-traits button[data-action="rollTrait"]')];
        out.traits = {
          rows: app.element.querySelectorAll(".kn-b-traits select[data-trait]").length,
          dice: dice().length,
          icons: dice().every((b) => b.querySelector("i")?.className === CB.dieIcon(app.dice.traits[b.dataset.trait])),
          d20: dice().some((b) => b.querySelector("i")?.className === "fas fa-dice-d20"),
          pure: CB.dieIcon("1d20") === "fas fa-dice-d20" && CB.dieIcon("1d100") === "kn-d100",
        };
        const die = dice().find((b) => !b.disabled);
        if (die) {
          const key = die.dataset.trait;
          const before = { ...app.draft.traits };
          die.click();
          out.traits.rolled = !!await until(() => app.draft.traits[key] !== before[key]
            && app.element.querySelector(`select[data-trait="${key}"]`)?.value === app.draft.traits[key], 8000);
          out.traits.onlyIt = Object.keys(before).every((k) => k === key || app.draft.traits[k] === before[k]);
        }
        // Locked, every trait die is off.
        app.element.querySelector('button[data-action="lockSection"][data-section="traits"]')?.click();
        out.traits.locked = !!await until(() => dice().length && dice().every((b) => b.disabled), 8000);
        // The rule off: Career 2 is "Career 2".
        out.builderOff = [...app.element.querySelectorAll(".kn-b-career label")].map((l) => l.textContent.trim());
        await app.close();

        // 2. The rule on: the builder's Career 2 reads Failed Career, its kit rows fill no slot and say so.
        await game.settings.set(ns, "failed-career", true);
        out.ruleOn = R.failedCareer();
        app = await builder();
        out.builderOn = [...app.element.querySelectorAll(".kn-b-career label")].map((l) => l.textContent.trim());
        const failedItems = app.draft.careers[1]?.items ?? [];
        const failedRows = [...app.element.querySelectorAll(".kn-b-items li.kn-b-failed")];
        out.builderRows = {
          want: failedItems.length,
          rows: failedRows.length,
          noSlot: failedRows.every((li) => li.querySelector(".kn-b-slots")?.textContent.trim() === "0"),
          // The career's name only (user, 2026-12-23: "not that it was failed"), and the note under its row.
          tagged: failedRows.every((li) => li.querySelector(".kn-b-from.failed-career-tag")?.textContent.trim() === app.draft.careers[1]?.career?.name),
          note: app.element.querySelector('[data-section="careers"] .kn-b-failed-note')?.textContent.trim() === game.i18n.localize("KNAVERY.Builder.FailedCareerNote"),
        };
        await app.close();

        // 3. A knave with two careers: Career 2's items weigh nothing on it, tagged on the sheet.
        const knave = await Actor.create({ name: "Probe Failed Career", type: "character", system: { hp: { value: 4, max: 4 } } });
        keep.actors.push(knave.id);
        await G.addCareer(knave, { name: "Probe Smith", type: "career", system: { startingItems: ["Probe Anvil"] } }, { grantItems: true, knNoLog: true });
        const bard = await G.addCareer(knave, { name: "Probe Bard", type: "career", system: { startingItems: ["Probe Lute", "Probe Drum"] } }, { grantItems: true, knNoLog: true });
        const item = (name, a = knave) => a.items.find((i) => i.name === name);
        const slotsOf = (name, a = knave) => (item(name, a) ? SL.slotsForItem(item(name, a)) : null);
        out.knave = {
          failed: HB.failedCareerOf(knave)?.name ?? null,
          slots: { anvil: slotsOf("Probe Anvil"), lute: slotsOf("Probe Lute"), drum: slotsOf("Probe Drum") },
          used: knave.calcSlotsUsed(),
          layout: ["Probe Lute", "Probe Drum"].every((n) => knave.slotLayout().get(item(n)?.id)?.first === null),
        };
        await knave.sheet.render(true);
        const sheetEl = await until(() => (knave.sheet.rendered ? knave.sheet.element : null), 8000);
        const careerTag = (name) => !![...(sheetEl?.querySelectorAll(".knavery-career") ?? [])]
          .find((c) => c.querySelector(".career-name")?.textContent.trim() === name)?.querySelector(".failed-career-tag");
        const rowTag = (name) => !!sheetEl?.querySelector(`.knavery-items-list-row[data-item-id="${item(name)?.id}"] .failed-career-tag`);
        out.sheet = {
          bard: careerTag("Probe Bard"), smith: careerTag("Probe Smith"),
          lute: rowTag("Probe Lute"), drum: rowTag("Probe Drum"), anvil: rowTag("Probe Anvil"),
        };
        await knave.sheet.close();

        // 4. Given to another knave, the lute weighs again; the rule off, it weighs on its own knave too.
        const other = await Actor.create({ name: "Probe Failed Career Friend", type: "character", system: { hp: { value: 4, max: 4 } } });
        keep.actors.push(other.id);
        await other.createEmbeddedDocuments("Item", [item("Probe Lute").toObject()], { knNoLog: true });
        out.given = slotsOf("Probe Lute", other);
        await game.settings.set(ns, "failed-career", false);
        out.off = { lute: slotsOf("Probe Lute"), used: knave.calcSlotsUsed(), failed: HB.failedCareerOf(knave) };
        await game.settings.set(ns, "failed-career", true);

        // 5. Swapping a career keeps its place: Career 1 swapped stays first, Career 2 swapped is the failed one.
        const smith = knave.items.find((i) => i.name === "Probe Smith");
        await G.replaceCareer(knave, smith, { name: "Probe Miller", type: "career", system: { startingItems: [] } });
        const afterOne = HB.careersInOrder(knave).map((c) => c.name);
        await G.replaceCareer(knave, knave.items.get(bard.id), { name: "Probe Poet", type: "career", system: { startingItems: ["Probe Quill"] } });
        out.swap = {
          afterOne, afterTwo: HB.careersInOrder(knave).map((c) => c.name),
          failed: HB.failedCareerOf(knave)?.name ?? null, quill: slotsOf("Probe Quill"),
        };

        // 6. The creation card names the failed career.
        const built = await G.buildCharacter({ level: 1, picks: {
          careers: [{ name: "Probe Smith", type: "career", system: { startingItems: [] } }, { name: "Probe Bard", type: "career", system: { startingItems: [] } }],
        } });
        out.note = built.notes.some((n) => n.includes("Failed Career: Probe Bard"));
        return out;
      } finally {
        await game.settings.set(ns, "failed-career", keep.failed);
        for (const [k, v] of keep.rules) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        for (const id of keep.actors) { await game.actors.get(id)?.sheet?.close(); await game.actors.get(id)?.delete(); }
        for (const x of [...foundry.applications.instances.values()]) {
          if (x.constructor.name === "KnaveryCharacterBuilder" || x.constructor.name === "KnaveryKitPicker") x.close();
        }
        const fresh = game.messages.filter((m) => !keep.messages.includes(m.id)).map((m) => m.id);
        if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
      }
    }, [SYS, TIME_SCALE], { label: "part 55's checks" });
    const t = r.traits ?? {};
    ok(t.rows >= 1 && t.dice === t.rows && t.icons === true && t.d20 === true && t.pure === true && t.rolled === true && t.onlyIt === true && t.locked === true,
      "each trait row has its own die, showing its table's die (d20 for the Knave 1e traits, d100 for a 1–100 table), rerolling only that trait; locked, every trait die is off",
      JSON.stringify(t));
    ok(r.helpers && JSON.stringify(r.builderOff?.slice(0, 2)) === JSON.stringify(["Career 1", "Career 2"]) && r.ruleOn === true
      && JSON.stringify(r.builderOn?.slice(0, 2)) === JSON.stringify(["Career 1", "Failed Career"]),
    "the Failed Career rule off, the builder reads Career 1 and Career 2; on, Career 2 reads Failed Career",
    JSON.stringify({ off: r.builderOff, on: r.builderOn, ruleOn: r.ruleOn }));
    const br = r.builderRows ?? {};
    ok(br.rows === br.want && br.noSlot === true && br.tagged === true && br.note === true,
      "the builder's kit rows from the failed career fill no slot and name the career only, and a note under its row says its items take no slot", JSON.stringify(br));
    const k = r.knave ?? {};
    ok(k.failed === "Probe Bard" && k.slots?.anvil === 1 && k.slots.lute === 0 && k.slots.drum === 0 && k.used === 1 && k.layout === true,
      "on its knave, the failed career's items weigh nothing: the lute and drum 0 slots, the anvil 1, one slot used, neither in the wound layout",
      JSON.stringify(k));
    const sh = r.sheet ?? {};
    ok(sh.bard && !sh.smith && sh.lute && sh.drum && !sh.anvil,
      "the sheet tags the Failed Career beside Career 2 only, and its items' Inventory rows", JSON.stringify(sh));
    ok(r.given === 1 && r.off?.lute === 1 && r.off.used === 3 && r.off.failed === null,
      "given to another knave the lute weighs 1 slot again; with the rule off every career is ordinary, the lute 1 slot, 3 used",
      JSON.stringify({ given: r.given, off: r.off }));
    const sw = r.swap ?? {};
    ok(JSON.stringify(sw.afterOne) === JSON.stringify(["Probe Miller", "Probe Bard"]) && JSON.stringify(sw.afterTwo) === JSON.stringify(["Probe Miller", "Probe Poet"])
      && sw.failed === "Probe Poet" && sw.quill === 0,
    "a swapped career keeps its place: Career 1 swapped stays first, Career 2 swapped is the Failed Career, its items weightless",
    JSON.stringify(sw));
    ok(r.note === true, "with the rule on, the creation card names the Failed Career", JSON.stringify({ note: r.note }));
  });

  await section("56. Named weapons (user, 2026-12-23): the 2e gear's named weapons at p38's numbers (the Messer two-handed), Knave 1e's Crossbow and the 2e Crossbow Bolts, the generic two flagged and out of the Marketplace and the builder; the Kit's solid \"Click here\" button; the picker's weapons under Melee · one-handed, Melee · two-handed and Ranged with their damage; Crossbows take two slots; the world's Weapons folder made once; another price list's copies give way.", async () => {
    const r = await writeInPage(gm, async ([sys, scale]) => {
      const until = async (fn, ms = 10000) => {
        const end = Date.now() + ms * scale;
        for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await new Promise((res) => setTimeout(res, 150)); }
      };
      const ns = "base-knavery";
      const CB = await import(`${sys}/character-builder.js`);
      const G = await import(`${sys}/character-generator.js`);
      const R = await import(`${sys}/rules.js`);
      const W = await import(`${sys}/weapons.js`);
      const M = await import(`${sys}/marketplace.js`);
      const SL = await import(`${sys}/documents/actor.js`);
      const keep = {
        rules: Object.keys((await import(`${sys}/config.js`)).RULES_PRESETS["2e"]).map((k) => [k, game.settings.get(ns, k)]),
        xbow: game.settings.get(ns, "crossbow-two-slots"),
      };
      const out = {};
      const generic = (n) => /^(One|Two)-Handed Weapon$/.test(n);
      try {
        // 0. At this run's first GM login the duty GM filed the world's Weapons folder (stampWorldWeapons).
        const top = W.weaponsFolder();
        const subs = top ? game.folders.filter((f) => f.folder?.id === top.id) : [];
        out.login = {
          made: game.settings.get(ns, "weapons-folder-made") === true, folder: !!top,
          subs: subs.map((f) => f.getFlag(ns, "weaponSection")).sort().join(),
          copies: subs.flatMap((f) => f.contents).every((i) => /^Compendium\.base-knavery\.gear(-1e)?\./.test(i._stats?.compendiumSource ?? "")),
        };
        await R.applyRules("2e");
        await game.settings.set(ns, "crossbow-two-slots", false);

        // 1. The pack.
        const gear = game.packs.get("base-knavery.gear");
        const idx = await gear.getIndex({ fields: ["system.damage", "system.hands", "system.slots", "system.attackType", "system.ammoType", "system.cost", "flags.base-knavery.generic"] });
        const e = (n) => idx.find((x) => x.name === n);
        const named = idx.filter((x) => x.type === "weapon" && !W.isGenericWeapon(x));
        out.pack = {
          named: named.length,
          one: named.filter((x) => W.weaponSection(x) === "one").length,
          two: named.filter((x) => W.weaponSection(x) === "two").length,
          ranged: named.filter((x) => W.weaponSection(x) === "ranged").length,
          messer: W.weaponSection(e("Messer")) === "two" && e("Messer")?.system.damage === "d8" && e("Messer")?.system.slots === 2 && e("Messer")?.system.cost === 100,
          short: W.weaponSection(e("Shortsword")) === "one" && e("Shortsword")?.system.damage === "d6" && e("Shortsword")?.system.cost === 50,
          gone: !["Arming Sword", "Sabre", "Zweihander"].some((n) => e(n)),
          both: ["Dagger", "Hand Axe", "Spear"].every((n) => e(n)?.system.attackType === "both"),
          xbow: W.weaponSection(e("Crossbow")) === "ranged" && e("Crossbow")?.system.damage === "d8" && e("Crossbow")?.system.slots === 3
            && e("Crossbow")?.system.ammoType === "bolts" && e("Crossbow")?.system.cost === 60,
          bolts: idx.some((x) => x.name === "Crossbow Bolts" && x.type === "item"),
          generic: W.isGenericWeapon(e("One-Handed Weapon")) && W.isGenericWeapon(e("Two-Handed Weapon")),
        };

        // 2. The Marketplace.
        const tables = await M.marketTables({ includeHidden: true });
        const stockOf = async (name) => { const t = tables.find((x) => x.name === name && x.pack); return t ? M.aisleStock(t) : []; };
        const ws = await stockOf("Market: Weapons");
        const gs = await stockOf("Market: Gear");
        out.market = {
          rows: ws.length, generic: ws.some((s) => generic(s.name)), messer: ws.some((s) => s.name === "Messer"),
          xbow: ws.some((s) => s.name === "Crossbow"), bolts: gs.some((s) => s.name === "Crossbow Bolts"),
        };

        // 3. The builder's choices and the kit picker.
        const choices = await G.weaponChoices();
        out.choices = { generic: choices.some((c) => generic(c.name)), messer: choices.find((c) => c.name === "Messer")?.damage === "d8" };
        await CB.KnaveryCharacterBuilder.open();
        const app = await until(() => [...foundry.applications.instances.values()].find((x) => x.constructor.name === "KnaveryCharacterBuilder" && x.rendered));
        app.draft.careers = [null, null];
        app.draft.spells = { rows: [], missing: false };
        app.draft.abilities.base.CON = 3;
        await app.render();
        const btn = app.element.querySelector('button[data-action="openKitPicker"]');
        out.button = btn ? {
          label: btn.textContent.trim() === "Click here to add weapons, armor, or other gear",
          solid: getComputedStyle(btn).backgroundColor === getComputedStyle(btn).borderTopColor
            && !/rgba\(0, 0, 0, 0\)|transparent/.test(getComputedStyle(btn).backgroundColor),
        } : null;
        btn?.click();
        const picker = await until(() => (app.picker?.rendered ? app.picker : null), 8000);
        const pel = () => app.picker?.element;
        const sec = (k) => pel()?.querySelector(`.kn-kp-group[data-group="weapons"] .kn-kp-section[data-section="${k}"]`);
        const rowIn = (k, n) => [...(sec(k)?.querySelectorAll(".kn-kp-row") ?? [])].find((x) => x.dataset.name === n) ?? null;
        if (picker) {
          const secs = [...pel().querySelectorAll('.kn-kp-group[data-group="weapons"] .kn-kp-section')];
          out.picker = {
            order: secs.map((s) => s.dataset.section).join(),
            heads: secs.map((s) => s.querySelector("h5")?.textContent.trim()).join(" | "),
            messer: rowIn("two", "Messer")?.querySelector(".kn-kp-dmg")?.textContent.trim() === "d8",
            xbow: rowIn("ranged", "Crossbow")?.querySelector(".kn-kp-dmg")?.textContent.trim() === "d8"
              && rowIn("ranged", "Crossbow")?.querySelector(".kn-kp-slots")?.textContent.trim() === "3 slots",
            dagger: !!rowIn("one", "Dagger")?.querySelector(".kn-kp-both"),
            noGeneric: ![...pel().querySelectorAll(".kn-kp-row")].some((x) => generic(x.dataset.name)),
            damage: [...pel().querySelectorAll('.kn-kp-group[data-group="weapons"] .kn-kp-row')]
              .every((x) => /^\d*d\d+/.test(x.querySelector(".kn-kp-dmg")?.textContent.trim() ?? "")),
            armorBare: [...pel().querySelectorAll('.kn-kp-group[data-group="armor"] .kn-kp-dmg')].every((x) => x.textContent.trim() === ""),
          };
          // The search hides the sections left empty.
          const f = pel().querySelector("input.kn-kp-filter");
          f.value = "messer";
          f.dispatchEvent(new Event("input"));
          out.search = sec("one")?.hidden === true && sec("ranged")?.hidden === true && sec("two")?.hidden === false;
          f.value = "";
          f.dispatchEvent(new Event("input"));
          // A Crossbow taken brings the 2e pack's bolts on offer.
          rowIn("ranged", "Crossbow")?.querySelector('button[data-action="pickAdd"]')?.click();
          const took = await until(() => app.draft.arms.some((a) => a.name === "Crossbow"), 8000);
          out.bolts = !!took && !!await until(() => pel()?.querySelector('.kn-kp-group[data-group="recommended"] .kn-kp-row[data-key="bolts"][data-name="Crossbow Bolts"]'), 8000);
          // Crossbows take two slots: the picker's row, and any weapon that shoots bolts, whatever its name.
          await game.settings.set(ns, "crossbow-two-slots", true);
          await app.render();
          out.rule = {
            // "2 slots", or "needs 2 · n free" when fewer are free: either way it reads two.
            row: !!await until(() => /^(2 slots|needs 2\b)/.test(rowIn("ranged", "Crossbow")?.querySelector(".kn-kp-slots")?.textContent.trim() ?? ""), 8000),
            other: SL.slotsForItem({ type: "weapon", name: "Probe Arbalest", system: { slots: 4, quantity: 1, attackType: "ranged", ammoType: "bolts" } }),
            bow: SL.slotsForItem({ type: "weapon", name: "Bow", system: { slots: 2, quantity: 1, attackType: "ranged", ammoType: "arrows" } }),
          };
          await game.settings.set(ns, "crossbow-two-slots", false);
          out.rule.off = SL.slotsForItem({ type: "weapon", name: "Probe Arbalest", system: { slots: 4, quantity: 1, attackType: "ranged", ammoType: "bolts" } });
        }
        await app.close();

        // 4. A career's crossbow in a 2e world is the 2e gear's (Knave 1e's numbers, no quality).
        const xb = await G.resolveStartingItem("crossbow");
        const src = xb?.pack ? `Compendium.${xb.pack}.` : (xb?._stats?.compendiumSource ?? "");
        out.career = { slots: xb?.system?.slots ?? null, twoE: /^Compendium\.base-knavery\.gear\./.test(src) };

        // 5. The Weapons folder: never remade by itself; made again only when the setting is cleared, under the 2e
        // price list now, one copy of each named weapon the world does not have already.
        if (W.weaponsFolder()) await W.weaponsFolder().delete({ deleteSubfolders: true, deleteContents: true });
        await W.stampWorldWeapons();
        out.notAgain = !W.weaponsFolder();
        const have = new Set(game.items.filter((i) => i.type === "weapon").map((i) => i.name.toLowerCase()));
        const want = named.filter((x) => !have.has(x.name.toLowerCase()));
        await game.settings.set(ns, "weapons-folder-made", false);
        await W.stampWorldWeapons();
        const top2 = W.weaponsFolder();
        const sub2 = (k) => (top2 ? game.folders.find((f) => f.folder?.id === top2.id && f.getFlag(ns, "weaponSection") === k) : null);
        out.again = {
          folder: !!top2, made: game.settings.get(ns, "weapons-folder-made") === true,
          one: sub2("one")?.contents.length ?? 0, two: sub2("two")?.contents.length ?? 0, ranged: sub2("ranged")?.contents.length ?? 0,
          want: want.length, wantOne: want.filter((x) => W.weaponSection(x) === "one").length,
          messer: !!sub2("two")?.contents.find((i) => i.name === "Messer" || have.has("messer")),
          generic: game.items.some((i) => i.folder && generic(i.name) && i.folder.folder?.id === top2?.id),
        };

        // 6. Another price list's copies give way: on Knave 1e's prices, the 2e folder's copies are passed by.
        await R.applyRules("1e");
        const x1 = await G.findItemByName("Crossbow", "weapon");
        const c1 = (await G.weaponChoices()).map((c) => c.name);
        out.otherList = {
          xbow1e: x1?.pack === "base-knavery.gear-1e" || (x1?._stats?.compendiumSource ?? "").startsWith("Compendium.base-knavery.gear-1e."),
          quality: x1?.system?.qualityMax === 3,
          noShort: !c1.includes("Shortsword") || game.items.some((i) => i.name === "Shortsword" && !W.fromOtherPriceList(i)),
        };
        return out;
      } finally {
        await game.settings.set(ns, "crossbow-two-slots", keep.xbow);
        for (const [k, v] of keep.rules) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        for (const x of [...foundry.applications.instances.values()]) {
          if (x.constructor.name === "KnaveryCharacterBuilder" || x.constructor.name === "KnaveryKitPicker") x.close();
        }
      }
    }, [SYS, TIME_SCALE], { label: "part 56's checks" });
    const lg = r.login ?? {};
    ok(lg.made && lg.folder && lg.subs && lg.copies, "at the first GM login the world got its Weapons folder, sorted by section, each a copy of a shipped weapon", JSON.stringify(lg));
    const pk = r.pack ?? {};
    ok(pk.named === 31 && pk.one === 15 && pk.two === 13 && pk.ranged === 3 && pk.messer && pk.short && pk.gone && pk.both && pk.xbow && pk.bolts && pk.generic,
      "the 2e gear names 15 one-handed (d6, 50c) and 13 two-handed weapons (d8, 2 slots, 100c, the Messer among them; no Arming Sword, Sabre or Zweihander: user, 2026-12-23), the Dagger, Hand Axe and Spear melee or ranged, Knave 1e's Crossbow (d8, 3 slots, 60c, bolts) and Crossbow Bolts; the generic two are flagged",
      JSON.stringify(pk));
    const mk = r.market ?? {};
    ok(mk.rows === 31 && !mk.generic && mk.messer && mk.xbow && mk.bolts,
      "the Marketplace's Weapons aisle lists the 31 named weapons and no generic one; the Gear aisle sells Crossbow Bolts", JSON.stringify(mk));
    ok(r.choices?.generic === false && r.choices.messer === true, "the builder's weapon choices leave the generic two out and carry each weapon's damage", JSON.stringify(r.choices ?? null));
    ok(r.button?.label === true && r.button.solid === true, "the Kit's button reads Click here to add weapons, armor, or other gear, a solid accent button", JSON.stringify(r.button ?? null));
    const pp = r.picker ?? {};
    ok(pp.order === "one,two,ranged" && pp.heads === "Melee · one-handed | Melee · two-handed | Ranged" && pp.messer && pp.xbow && pp.dagger
      && pp.noGeneric && pp.damage && pp.armorBare && r.search === true,
    "the picker's weapons sit under Melee · one-handed, Melee · two-handed and Ranged, each with its damage (the Messer d8 under two-handed, the Crossbow d8 and 3 slots under Ranged), the Dagger tagged melee or ranged, armor bare; the search hides empty sections",
    JSON.stringify({ ...pp, search: r.search }));
    ok(r.bolts === true, "a Crossbow taken brings the Crossbow Bolts on offer", JSON.stringify({ bolts: r.bolts }));
    ok(r.rule?.row === true && r.rule.other === 2 && r.rule.bow === 2 && r.rule.off === 4,
      "Crossbows take two slots: the picker's Crossbow reads 2 slots, any weapon that shoots bolts fills two, a bow keeps its own; off, its own again",
      JSON.stringify(r.rule ?? null));
    ok(r.career?.slots === 3 && r.career.twoE === true, "a career's crossbow in a 2e world is the 2e gear's Crossbow", JSON.stringify(r.career ?? null));
    const ag = r.again ?? {};
    ok(r.notAgain === true && ag.folder && ag.made && ag.one + ag.two + ag.ranged === ag.want && ag.one === ag.wantOne && ag.messer && !ag.generic,
      "a deleted Weapons folder is not made again; with its setting cleared it is, one copy of each named weapon the world lacks, by section, no generic",
      JSON.stringify({ notAgain: r.notAgain, ...ag }));
    const ol = r.otherList ?? {};
    ok(ol.xbow1e && ol.quality && ol.noShort, "on Knave 1e's prices the 2e folder's copies give way: the Crossbow found is Knave 1e's, with quality, and the 2e names leave the choices",
      JSON.stringify(ol));
  });

  await section("57. A weapon swung in one hand or two (user, 2026-12-23: \"long sword could be used 1 handed for d6 damage\"): the Longsword's One-handed damage, the item sheet's box, the tags, the Attack window's Grip, the card and its Roll damage, Defend's one-handed attack, the picker's choice.", async () => {
    const r = await writeInPage(gm, async ([sys, scale]) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const until = async (fn, ms) => { const end = Date.now() + ms * scale; let v = await fn(); while (!v && Date.now() < end) { await wait(100); v = await fn(); } return v; };
      const ns = "base-knavery";
      const W = await import(`${sys}/weapons.js`);
      const Rolls = await import(`${sys}/rolls.js`);
      const D = await import(`${sys}/defend.js`);
      const G = await import(`${sys}/character-generator.js`);
      const R = await import(`${sys}/rules.js`);
      const keep = Object.keys((await import(`${sys}/config.js`)).RULES_PRESETS["2e"]).map((k) => [k, game.settings.get(ns, k)]);
      const out = {};
      try {
        await R.applyRules("2e");
        // 1. The pack: the Longsword alone carries a one-handed d6, still two hands, 2 slots, d8.
        const gear = game.packs.get("base-knavery.gear");
        const idx = await gear.getIndex({ fields: ["system.oneHandDamage", "system.hands", "system.slots", "system.damage", "system.attackType"] });
        const ls = idx.find((e) => e.name === "Longsword");
        const mc = idx.find((e) => e.name === "Mace");
        out.pack = {
          ls: ls?.system?.oneHandDamage === "d6" && ls.system.hands === 2 && ls.system.slots === 2 && ls.system.damage === "d8",
          others: idx.filter((e) => e.type === "weapon" && e.system?.oneHandDamage).map((e) => e.name).join(),
          helper: W.oneHandDamage({ system: { hands: 2, attackType: "melee", oneHandDamage: "d4" } }) === "d4"
            && W.oneHandDamage({ system: { hands: 1, attackType: "melee", oneHandDamage: "d4" } }) === null
            && W.oneHandDamage({ system: { hands: 2, attackType: "ranged", oneHandDamage: "d4" } }) === null
            && W.oneHandDamage({ system: { hands: 2, attackType: "melee", oneHandDamage: "  " } }) === null,
        };
        // 2. A knave with the Longsword and a Mace, both equipped; an NPC with a Longsword.
        const copy = async (id) => { const d = game.items.fromCompendium(await gear.getDocument(id)); d.system.equipped = true; return d; };
        const knave = await Actor.implementation.create({ name: "Probe Grip Knave", type: "character" });
        await knave.createEmbeddedDocuments("Item", [await copy(ls._id), await copy(mc._id)]);
        const foe = await Actor.implementation.create({ name: "Probe Grip Foe", type: "npc" });
        await foe.createEmbeddedDocuments("Item", [await copy(ls._id)]);
        const sword = knave.items.find((i) => i.name === "Longsword");
        const mace = knave.items.find((i) => i.name === "Mace");
        const foeSword = foe.items.find((i) => i.name === "Longsword");
        out.tags = { sword: Rolls.itemTags(sword).join(" | "), mace: Rolls.itemTags(mace).join(" | ") };
        const row = Rolls.attackRow(knave, sword);
        out.row = { two: row.grip?.two ?? null, one: row.grip?.one ?? null, start: row.grip?.grip ?? null, mace: Rolls.attackRow(knave, mace).grip };
        // 3. The item sheet: the box on a two-handed weapon, none on a one-handed one.
        const field = async (item) => {
          await item.sheet.render({ force: true });
          const el = await until(() => item.sheet.rendered && item.sheet.element, 8000);
          const box = el?.querySelector('.kn-one-hand-field input[name="system.oneHandDamage"]');
          const v = box ? box.value : null;
          await item.sheet.close();
          return v;
        };
        out.sheet = { sword: await field(sword), mace: await field(mace) };
        // 4. The Attack window: the Grip pair shows for the Longsword only; One hand rolls the d6.
        const prompts = () => [...foundry.applications.instances.values()]
          .filter((x) => x instanceof foundry.applications.api.DialogV2 && x.element?.classList.contains("knavery-roll-prompt"));
        const attack = async (setup) => {
          const old = new Set(prompts());
          const before = new Set(game.messages.contents.map((m) => m.id));
          const pr = Rolls.openAttack(knave);
          const app = await until(() => prompts().find((x) => !old.has(x) && x.rendered), 10000);
          await wait(300 * scale);
          const dlg = app?.element;
          if (!dlg) return { dialog: false };
          const box = dlg.querySelector(".kn-attack-grip");
          const pick = (n) => { const l = [...dlg.querySelectorAll(".kn-attack-weapon")].find((e) => e.querySelector("strong")?.textContent.trim() === n); const i = l?.querySelector("input"); if (i) { i.checked = true; i.dispatchEvent(new Event("change")); } };
          const read = () => ({ hidden: box?.hidden ?? null, two: box?.querySelector(".kn-grip-two")?.textContent.trim() ?? null,
            one: box?.querySelector(".kn-grip-one")?.textContent.trim() ?? null, grip: box?.querySelector('input[name="attackGrip"]:checked')?.value ?? null });
          const res = await setup({ dlg, box, pick, read });
          const target = dlg.querySelector('select[name="target"]');
          if (target) target.value = "";
          dlg.querySelector('footer button[data-action="normal"]')?.click();
          await pr;
          const m = await until(() => game.messages.contents.findLast((x) => !before.has(x.id) && x.getFlag(ns, "attack")), 6000 );
          return { ...res, m };
        };
        const first = await attack(async ({ dlg, box, pick, read }) => {
          pick("Longsword");
          const opened = read();
          pick("Mace");
          const maceRead = read();
          pick("Longsword");
          const back = read();
          const one = box?.querySelector('input[value="one"]');
          if (one) { one.checked = true; one.dispatchEvent(new Event("change")); }
          const dmg = dlg.querySelector('input[name="rollDamage"]');
          if (dmg) dmg.checked = true;
          return { opened, maceRead, back };
        });
        const f1 = first.m?.getFlag(ns, "attack") ?? null;
        out.win = { opened: first.opened, mace: first.maceRead, back: first.back };
        out.card1 = { grip: f1?.grip ?? null, title: first.m ? (await first.m.renderHTML()).querySelector(".card-title h3")?.textContent.trim() ?? null : null,
          damage: first.m?.rolls?.[1]?.formula ?? null };
        // Again: the window starts on One hand; no damage in the card, so its Roll damage rolls the one-handed die.
        const second = await attack(async ({ dlg, read }) => {
          const start = read();
          const dmg = dlg.querySelector('input[name="rollDamage"]');
          if (dmg) dmg.checked = false;
          return { start };
        });
        out.again = second.start;
        const html = second.m ? await second.m.renderHTML() : null;
        const btn = html?.querySelector("[data-kn-roll-damage]");
        out.card2 = { button: !!btn, grip: btn?.dataset.grip ?? null };
        if (btn) {
          const before = new Set(game.messages.contents.map((m) => m.id));
          btn.click();
          const d = await until(() => game.messages.contents.findLast((x) => !before.has(x.id) && x.getFlag(ns, "damage")), 6000);
          out.card2.rolled = d?.rolls?.[0]?.formula ?? null;
        }
        // 5. Defend: the NPC's Longsword is two attacks, the one-handed one carrying the d6; a GM's request picks it.
        const two = D.defendSpec(foe, { weapon: foeSword, mode: "melee", grip: "two" });
        const one = D.defendSpec(foe, { weapon: foeSword, mode: "melee", grip: "one" });
        out.defend = { two: { id: two.attackId === foeSword.id, damage: two.fallback.damage, attack: two.fallback.attack },
          one: { id: one.attackId === `${foeSword.id}${W.GRIP_ONE}`, damage: one.fallback.damage, attack: one.fallback.attack },
          back: W.attackItemId(one.attackId) === foeSword.id };
        // 6. The builder's choice carries it; the damage formula follows the grip.
        const choice = (await G.weaponChoices()).find((c) => c.name === "Longsword");
        out.choice = { oneHand: choice?.oneHand ?? null, damage: choice?.damage ?? null };
        out.damageFor = { one: W.damageFor(sword, "one"), two: W.damageFor(sword, "two"), mace: W.damageFor(mace, "one") };
        return out;
      } finally {
        for (const [k, v] of keep) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        for (const x of [...foundry.applications.instances.values()]) {
          if (x instanceof foundry.applications.api.DialogV2 && x.element?.classList.contains("knavery-roll-prompt")) x.close();
        }
      }
    }, [SYS, TIME_SCALE], { label: "part 57's checks" });
    const pk = r.pack ?? {};
    ok(pk.ls === true && pk.others === "Longsword" && pk.helper === true,
      "the 2e gear's Longsword (d8, two hands, 2 slots) swings in one hand for d6, the only one shipped so; only a two-handed weapon that strikes in melee counts its One-handed damage",
      JSON.stringify(pk));
    ok(/One hand d6/.test(r.tags?.sword ?? "") && !/One hand/.test(r.tags?.mace ?? "") && r.row?.two === "Two hands d8" && r.row.one === "One hand d6" && r.row.start === "two" && r.row.mace === null,
      "the Longsword's row tags read One hand d6 and its attack row names both grips, two hands first; the Mace has none", JSON.stringify({ tags: r.tags, row: r.row }));
    ok(r.sheet?.sword === "d6" && r.sheet.mace === null, "the item sheet shows One-handed damage on the Longsword, not on the one-handed Mace", JSON.stringify(r.sheet ?? null));
    const w = r.win ?? {};
    ok(w.opened?.hidden === false && w.opened.two === "Two hands d8" && w.opened.one === "One hand d6" && w.opened.grip === "two"
      && w.mace?.hidden === true && w.back?.hidden === false,
      "the Attack window shows Grip (Two hands d8 | One hand d6, two hands first) while the Longsword is chosen, and hides it for the Mace", JSON.stringify(w));
    ok(r.card1?.grip === "one" && /\(one hand\)/.test(r.card1.title ?? "") && /^1d6\b/.test(r.card1.damage ?? ""),
      "One hand: the card's title says so, its flag records the grip, and the damage rolled with it is the d6", JSON.stringify(r.card1 ?? null));
    ok(r.again?.grip === "one" && r.card2?.button === true && r.card2.grip === "one" && /^1d6\b/.test(r.card2.rolled ?? ""),
      "the next Attack window starts on the grip last used, and the card's Roll damage rolls that grip's die", JSON.stringify({ again: r.again, card2: r.card2 }));
    const df = r.defend ?? {};
    ok(df.two?.id && df.two.damage === "1d8" && df.one?.id && df.one.damage === "1d6" && /Longsword, one hand/.test(df.one.attack ?? "") && df.back,
      "Defend lists the NPC's Longsword twice, its own d8 and Longsword, one hand at d6, and a GM's request with One hand picks the second", JSON.stringify(df));
    ok(r.choice?.oneHand === "d6" && r.choice.damage === "d8" && r.damageFor?.one === "d6" && r.damageFor.two === "d8" && r.damageFor.mace === "d6",
      "the builder's choice carries the Longsword's one-handed d6, and a grip's damage is the weapon's own when it has none", JSON.stringify({ choice: r.choice, damageFor: r.damageFor }));
  });

  await section("58. The builder's kit, round 8 (user, 2026-12-23): the ammo a weapon aboard shoots is recommended, with a louder GM recommends badge in the Kit and the picker; every row says where it came from in a badge (its career, Rolled gear); what a career, the dice or Knave 1e's kit gave can be left behind and put back from the Left behind line, and stays out of the knave made (by the GM, and through a player's request); round 9: the spellbooks sit in their own section, where a × leaves an open row that stays open, its die or pick fills it, and a book's pick list replaces it; the sheet tags a career's items with its name, the failed one's too.", async () => {
    const r = await writeInPage(gm, async ([sys, scale]) => {
      const until = async (fn, ms = 10000) => {
        const end = Date.now() + ms * scale;
        for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await new Promise((res) => setTimeout(res, 150)); }
      };
      const ns = "base-knavery";
      const CB = await import(`${sys}/character-builder.js`);
      const G = await import(`${sys}/character-generator.js`);
      const R = await import(`${sys}/rules.js`);
      const keep = {
        rules: Object.keys((await import(`${sys}/config.js`)).RULES_PRESETS["2e"]).map((k) => [k, game.settings.get(ns, k)]),
        failed: game.settings.get(ns, "failed-career"),
        actors: [], items: [],
      };
      const out = {};
      const builders = () => [...foundry.applications.instances.values()].filter((x) => x.constructor.name === "KnaveryCharacterBuilder");
      try {
        await R.applyRules("2e");
        await game.settings.set(ns, "failed-career", true);
        // The 100 Knave 1e spells: the probe world's own Spells table holds two, so a knave with INT 2 would hold them both
        // and leave nothing to pick or roll (keep.rules restores spell-list, one of the edition presets).
        await game.settings.set(ns, "spell-list", "1e");
        const tinker = await Item.create({ name: "Probe Tinker", type: "career", system: { startingItems: ["Probe Wrench", "Probe Cog", "Probe Oilcan"] } });
        const fletcher = await Item.create({ name: "Probe Fletcher", type: "career", system: { startingItems: ["Bow", "Probe Feathers"] } });
        keep.items.push(tinker.id, fletcher.id);
        out.uuid = tinker.uuid;
        const slot = async (doc) => {
          const career = await G.resolveCareerChoice(doc.uuid);
          const items = await Promise.all(career.system.startingItems.map(G.resolveStartingItem));
          return { value: doc.uuid, career, items: items.map((item, at) => (item ? { at, item } : null)).filter(Boolean) };
        };

        await CB.KnaveryCharacterBuilder.open();
        const app = await until(() => builders().find((x) => x.rendered));
        const el = () => app.element;
        app.draft.careers = [await slot(tinker), await slot(fletcher)];
        app.draft.arms = [];
        app.draft.pickOrder = [];
        app.draft.kitTake = {};
        // A level-1 spread Create accepts (validPoints: exactly 3 points, none above 3): INT 2 for two spellbooks. CON 6 had
        // made the generator roll fresh abilities, and a fresh INT cut the spellbooks shown.
        app.draft.abilities.base = { STR: 0, DEX: 0, CON: 1, INT: 2, WIS: 0, CHA: 0 };
        await app.rollKit();
        // The Kit's die no longer draws spellbooks (round 9): Roll everything with all but the Spellbooks locked draws
        // the two INT 2 gives.
        app.draft.locks = { abilities: true, careers: true, hp: true, kit: true, name: true, portrait: true, traits: true };
        await app.rollAll();
        app.draft.locks = {};
        await app.render();
        const rowOf = (name) => [...el().querySelectorAll(".kn-b-items li")].find((li) => li.querySelector(".kn-b-item-name")?.textContent.trim().startsWith(name));
        const badge = (name) => rowOf(name)?.querySelector(".kn-b-badge")?.textContent.trim() ?? null;
        const slotsUsed = () => el().querySelector(".kn-b-cap-slots .kn-b-cap-val")?.textContent.trim() ?? "";
        // The Spellbooks section (round 9): one row per point of first-level INT, each with its die, pick and ×.
        const books = () => [...el().querySelectorAll('[data-section="spells"] .kn-b-spells li.kn-b-spell')];

        // 1. Badges: each career's name (the failed career's name only, round 9); a × on each; no spellbook in the Kit.
        out.badges = {
          wrench: badge("Probe Wrench"), feathers: badge("Probe Feathers"),
          books: books().length,
          bookButtons: books().every((li) => li.querySelector('button[data-action="rerollSpell"]') && li.querySelector('button[data-action="pickSpell"]')
            && li.querySelector('button[data-action="dropSpell"]')),
          noKitBooks: !el().querySelector('[data-section="kit"] .kn-b-src-spell, [data-section="kit"] [data-leave^="spell:"]'),
          leaves: ["Probe Wrench", "Probe Cog", "Probe Oilcan", "Bow", "Probe Feathers"].every((n) => rowOf(n)?.querySelector('button[data-action="leaveItem"]')),
        };

        // 2. The Bow aboard: its arrows are recommended, in the picker's Recommended group with the badge; no Ammunition group.
        el().querySelector('button[data-action="openKitPicker"]').click();
        const picker = await until(() => (app.picker?.rendered ? app.picker : null), 8000);
        const pel = () => app.picker?.element;
        const group = (key) => pel()?.querySelector(`.kn-kp-group[data-group="${key}"]`);
        out.rec = picker ? {
          arrows: !!group("recommended")?.querySelector('.kn-kp-row[data-key="arrows"] .kn-b-badge.kn-b-rec'),
          badges: [...group("recommended").querySelectorAll(".kn-kp-row")].every((x) => x.querySelector(".kn-b-badge.kn-b-rec")),
          noAmmoGroup: !group("ammo"),
          hint: [...el().querySelectorAll(".kn-b-hint")].some((p) => /ammunition for your ranged weapon/.test(p.textContent)),
          untaken: app.draft.kitTake.arrows !== true,
          // The die, slots and Taken at the names' size, and the window 30rem wide (user, 2026-12-23: "very small").
          sizes: (() => {
            const fs = (sel) => { const e = pel().querySelector(sel); return e ? getComputedStyle(e).fontSize : null; };
            const name = fs(".kn-kp-row .kn-kp-name");
            const root = parseFloat(getComputedStyle(document.documentElement).fontSize);
            return { name, dmg: fs(".kn-kp-dmg:not(:empty)"), slots: fs(".kn-kp-slots"), count: fs(".kn-kp-count"),
              width: picker.position.width, rem: root };
          })(),
        } : null;
        pel()?.querySelector('.kn-kp-row[data-key="arrows"] button[data-action="pickAdd"]')?.click();
        const tookArrows = !!await until(() => app.draft.kitTake.arrows === true && rowOf("Arrows")?.querySelector(".kn-b-badge.kn-b-rec"), 8000);

        // 3. Leave a career's item: off the list and the slots, named on the Left behind line, which puts it back.
        const before = slotsUsed();
        rowOf("Probe Cog").querySelector('button[data-action="leaveItem"]').click();
        const leftLine = () => [...el().querySelectorAll(".kn-b-left-behind .kn-b-put-back")].map((b) => b.textContent.trim());
        out.leave = {
          gone: !!await until(() => !rowOf("Probe Cog") && leftLine().includes("Probe Cog"), 8000),
          slots: slotsUsed() !== before,
        };
        el().querySelector('.kn-b-left-behind .kn-b-put-back[data-index="0"]').click();
        out.leave.back = !!await until(() => rowOf("Probe Cog") && !el().querySelector(".kn-b-left-behind") && slotsUsed() === before, 8000);
        rowOf("Probe Cog").querySelector('button[data-action="leaveItem"]').click();
        await until(() => !rowOf("Probe Cog"), 8000);

        // 4. The Bow left behind takes its arrows with it; put back, the arrows are offered again, untaken.
        rowOf("Bow").querySelector('button[data-action="leaveItem"]').click();
        out.bow = {
          took: tookArrows,
          arrowsGone: !!await until(() => !rowOf("Bow") && app.draft.kitTake.arrows !== true && !rowOf("Arrows")
            && !pel()?.querySelector('.kn-kp-row[data-key="arrows"]'), 8000),
        };
        const bowAt = app.draft.left.findIndex((e) => e.name === "Bow");
        el().querySelector(`.kn-b-left-behind .kn-b-put-back[data-index="${bowAt}"]`)?.click();
        out.bow.back = !!await until(() => rowOf("Bow") && pel()?.querySelector('.kn-kp-row[data-key="arrows"]') && app.draft.kitTake.arrows !== true, 8000);

        await app.picker?.close();

        // 5. The Spellbooks section (round 9): a book's × leaves its row open, and it stays open through Roll everything
        // with the section locked; the open row's die fills it with a spell not held; a book's pick list (spells not
        // held, each with its description on hover) replaces it; the head counts what is held.
        const head = () => el().querySelector('[data-section="spells"] .kn-b-spells-held')?.textContent.trim() ?? "";
        const firstBook = app.draft.spells.rows[0];
        books()[0].querySelector('button[data-action="dropSpell"]').click();
        out.spells = {
          open: !!await until(() => app.draft.spells.rows[0] === null && books()[0]?.classList.contains("kn-b-spell-open")
            && !books()[0].querySelector('button[data-action="dropSpell"]') && head().startsWith("1"), 8000),
          noLeftLine: !leftLine().includes(firstBook.item.name),
        };
        const locks = { ...app.draft.locks };
        app.draft.locks = { abilities: true, careers: true, hp: true, kit: true, spells: true, name: true, portrait: true, traits: true };
        await app.rollAll();
        await app.render();
        out.spells.stays = app.draft.spells.rows.length === 2 && app.draft.spells.rows[0] === null;
        app.draft.locks = locks;
        await app.render();
        const heldIds = () => app.draft.spells.rows.filter(Boolean).map((x) => x.id);
        books()[0].querySelector('button[data-action="rerollSpell"]').click();
        out.spells.filled = !!await until(() => app.draft.spells.rows[0] && new Set(heldIds()).size === 2 && head().startsWith("2"), 8000);
        const was = app.draft.spells.rows[1].id;
        books()[1].querySelector('button[data-action="pickSpell"]').click();
        const list = await until(() => document.querySelector(".kn-b-name-picker .kn-b-spell-choice"), 8000);
        const choices = [...document.querySelectorAll(".kn-b-name-picker .kn-b-spell-choice")];
        out.spells.list = {
          rows: choices.length,
          noneHeld: choices.every((b) => !heldIds().includes(b.dataset.id)),
          tips: choices.length > 0 && choices.every((b) => (b.dataset.tooltipText ?? "").length > 0),
        };
        const pickId = list?.dataset.id;
        list?.click();
        out.spells.picked = !!pickId && !!await until(() => app.draft.spells.rows[1]?.id === pickId && app.draft.spells.rows[1]?.id !== was
          && !document.querySelector(".kn-b-name-picker"), 8000);

        // 6. Create: the knave lacks what was left; the sheet tags each career's items, the failed one's "…, failed".
        const keptBooks = app.draft.spells.rows.filter(Boolean).map((x) => x.item.name).sort().join("|");
        app.draft.name = "Probe Left Behind";
        el().querySelector('button[data-action="create"]').click();
        const pc = await until(() => { const a = game.actors.getName("Probe Left Behind"); return a?.items.size > 0 && a.system.generationEnabled === false ? a : null; }, 30000);
        if (pc) keep.actors.push(pc.id);
        out.made = pc ? {
          cog: pc.items.filter((i) => i.name === "Probe Cog").length,
          kept: ["Probe Wrench", "Probe Oilcan", "Bow", "Probe Feathers"].every((n) => pc.items.getName(n)),
          books: pc.items.filter((i) => i.type === "spellbook").map((i) => i.name).sort().join("|") === keptBooks,
          arrows: !pc.items.getName("Arrows"),
        } : null;
        if (pc) {
          await pc.sheet.render({ force: true });
          const sheet = await until(() => (pc.sheet.rendered ? pc.sheet.element : null), 8000);
          const tagOf = (name, cls) => sheet?.querySelector(`.knavery-items-list-row[data-item-id="${pc.items.getName(name)?.id}"] .${cls}`)?.textContent.trim() ?? null;
          out.sheet = {
            wrench: tagOf("Probe Wrench", "career-tag"),
            feathers: tagOf("Probe Feathers", "failed-career-tag"),
            rations: tagOf("Rations", "career-tag"),
          };
          pc.sheet.close();
        }

        // 7. Knave 1e: its rations and a rolled gear row left behind stay out of the knave.
        await R.applyRules("1e");
        await CB.KnaveryCharacterBuilder.open();
        const app1 = await until(() => builders().find((x) => x.rendered && x !== app));
        const el1 = () => app1?.element;
        const ration = () => el1()?.querySelector('.kn-b-items button[data-action="leaveItem"][data-leave="kit1e:rations"]');
        const gearBtns = () => [...(el1()?.querySelectorAll('.kn-b-items button[data-action="leaveItem"][data-leave^="gear:"]') ?? [])];
        out.k1e = { ration: !!ration(), gear: gearBtns().length };
        if (app1 && ration() && gearBtns().length) {
          const gearName = app1.draft.gear.items[0].name;
          const gearCount = app1.draft.gear.items.filter((i) => i.name === gearName).length;
          ration().click();
          await until(() => !ration(), 8000);
          el1().querySelector('.kn-b-items button[data-action="leaveItem"][data-leave="gear:0"]')?.click();
          await until(() => app1.draft.left.length === 2, 8000);
          app1.draft.name = "Probe Left 1e";
          el1().querySelector('button[data-action="create"]').click();
          const pc1 = await until(() => { const a = game.actors.getName("Probe Left 1e"); return a?.items.size > 0 && a.system.generationEnabled === false ? a : null; }, 30000);
          if (pc1) keep.actors.push(pc1.id);
          out.k1e.made = pc1 ? {
            rations: pc1.items.filter((i) => i.name === "Rations").length,
            gear: pc1.items.filter((i) => i.name === gearName).length === gearCount - 1,
          } : null;
        }
        await R.applyRules("2e");
        return out;
      } finally {
        for (const x of builders()) x.close();
        for (const [k, v] of keep.rules) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        await game.settings.set(ns, "failed-career", keep.failed);
        for (const id of keep.actors) await game.actors.get(id)?.delete();
        for (const m of game.messages.contents.slice(-10).filter((m) => /Probe Left/.test(m.content))) await m.delete();
        // The world careers stay for the player's request below; deleted after it.
        out.keepItems = keep.items;
      }
    }, [SYS, TIME_SCALE], { label: "part 58's checks" });

    // 8. A player's request: Alice's builder leaves the Probe Tinker's Probe Cog; the knave the duty GM makes lacks it.
    let req = null;
    try {
      await writeInPage(gm, async () => { await game.settings.set("base-knavery", "failed-career", false); });
      const sent = await writeInPage(alice, async ([sys, scale, uuid]) => {
        const until = async (fn, ms = 10000) => {
          const end = Date.now() + ms * scale;
          for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await new Promise((res) => setTimeout(res, 150)); }
        };
        const CB = await import(`${sys}/character-builder.js`);
        if (game.user.can("ACTOR_CREATE")) return { skipped: true };
        await CB.KnaveryCharacterBuilder.open();
        const app = await until(() => [...foundry.applications.instances.values()].find((x) => x.constructor.name === "KnaveryCharacterBuilder" && x.rendered));
        if (!app) return { opened: false };
        const G = "systems/base-knavery/icons/generic-item.svg";
        const item = (name) => ({ name, type: "item", img: G, system: { slots: 1, quantity: 1 } });
        app.draft.careers = [{
          value: uuid, career: { name: "Probe Tinker", type: "career", system: { startingItems: ["Probe Wrench", "Probe Cog", "Probe Oilcan"] } },
          items: [{ at: 0, item: item("Probe Wrench") }, { at: 1, item: item("Probe Cog") }, { at: 2, item: item("Probe Oilcan") }],
        }, null];
        app.draft.arms = [];
        app.draft.kitTake = {};
        await app.render();
        const left = await app.leaveItem("career:0:1");
        app.draft.name = "Probe Left Request";
        app.element.querySelector('button[data-action="create"]').click();
        return { opened: true, left };
      }, [SYS, TIME_SCALE, r.uuid]);
      req = { sent };
      if (sent?.opened) {
        req.made = await writeInPage(gm, async ([scale]) => {
          const until = async (fn, ms = 10000) => {
            const end = Date.now() + ms * scale;
            for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await new Promise((res) => setTimeout(res, 150)); }
          };
          const pc = await until(() => { const a = game.actors.getName("Probe Left Request"); return a?.items.some((i) => i.type === "career") ? a : null; }, 30000);
          if (!pc) return null;
          await new Promise((res) => setTimeout(res, 1500 * scale));
          const got = {
            tinker: pc.items.some((i) => i.type === "career" && i.name === "Probe Tinker"),
            cog: pc.items.filter((i) => i.name === "Probe Cog").length,
            kept: ["Probe Wrench", "Probe Oilcan"].every((n) => pc.items.getName(n)),
          };
          await pc.delete();
          for (const m of game.messages.contents.slice(-10).filter((m) => /Probe Left/.test(m.content))) await m.delete();
          return got;
        }, [TIME_SCALE]);
      }
    } finally {
      await writeInPage(alice, async () => {
        for (const x of [...foundry.applications.instances.values()]) if (x.constructor.name === "KnaveryCharacterBuilder") x.close();
      });
      await writeInPage(gm, async ([ids]) => {
        for (const id of ids ?? []) await game.items.get(id)?.delete();
        const left = game.actors.getName("Probe Left Request");
        if (left) await left.delete();
      }, [r.keepItems]);
    }

    const b = r.badges ?? {};
    ok(b.wrench === "Probe Tinker" && b.feathers === "Probe Fletcher" && b.books === 2 && b.bookButtons && b.noKitBooks && b.leaves,
      "each kit row says where it came from in a badge, its career's name (the failed career's too, round 9); every row the kit gave has its ×; the two spellbooks sit in their own section, each with its die, pick and ×, none in the Kit",
      JSON.stringify(b));
    const rc = r.rec ?? {};
    ok(rc.arrows && rc.badges && rc.noAmmoGroup && rc.hint && rc.untaken,
      "with a Bow aboard its arrows are recommended, untaken, in the picker's Recommended group, every row there wearing the GM recommends badge, and the Kit's hint says so; no Ammunition group",
      JSON.stringify(rc));
    const sz = rc.sizes ?? {};
    ok(!!sz.name && sz.dmg === sz.name && sz.slots === sz.name && sz.count === sz.name && Math.abs(sz.width - 30 * sz.rem) <= 1,
      "the picker's damage die, slots and Taken read at the item names' size, and the picker is 30rem wide (user, 2026-12-23)",
      JSON.stringify(sz));
    const lv = r.leave ?? {};
    ok(lv.gone && lv.slots && lv.back, "a career's item left behind leaves the list and the slots for the Left behind line, whose name puts it back", JSON.stringify(lv));
    const bw = r.bow ?? {};
    ok(bw.took && bw.arrowsGone && bw.back, "the career's Bow left behind takes its taken arrows with it; put back, the arrows are offered again, untaken", JSON.stringify(bw));
    const sp = r.spells ?? {};
    ok(sp.open && sp.noLeftLine && sp.stays && sp.filled && sp.list?.rows > 0 && sp.list.noneHeld && sp.list.tips && sp.picked,
      "a spellbook's × leaves its row open (1 held), and it stays open through Roll everything with the section locked; the open row's die fills it with a spell not held; a book's pick list shows only spells not held, each with its description on hover, and a click replaces the book",
      JSON.stringify(sp));
    const md = r.made ?? {};
    ok(md.cog === 0 && md.kept && md.books && md.arrows, "Create makes the knave without what was left: no Probe Cog, the other career items, the two spellbooks shown, no arrows untaken", JSON.stringify(md));
    const sh = r.sheet ?? {};
    ok(sh.wrench === "Probe Tinker" && sh.feathers === "Probe Fletcher" && sh.rations === null,
      "the sheet's Inventory tags a career's item with the career's name, the failed career's with its name only (round 9), and nothing else", JSON.stringify(sh));
    const k1 = r.k1e ?? {};
    ok(k1.ration && k1.gear >= 1 && k1.made?.rations === 0 && k1.made.gear,
      "Knave 1e: the two rations and a rolled gear row have their ×, and left behind they stay out of the knave", JSON.stringify(k1));
    ok(req?.sent?.skipped || (req?.sent?.left === true && req.made?.tinker && req.made.cog === 0 && req.made.kept),
      "a player's request carries what was left behind: Alice's knave, made by the duty GM, has the Probe Tinker career without its Probe Cog", JSON.stringify(req));
  });

  await section("59. Abilities by the book (user, 2026-12-23, after a level-2 knave made with INT 4 and WIS 2): only the first level's 3 points may share an ability (Knave 2e p4), each later level adds 1 to three different ones (p6): spreadReachable; the builder's row of six toggles a level, three on and a fourth off, Create warning on a short row and making the rows shown; a player's request follows the book; Char Gen Mode holds back a spread no level reaches. Each toggle's tooltip says what a click does (user, 2026-12-24), in Level Up too.", async () => {
    const r = await writeInPage(gm, async ([sys, scale]) => {
      const until = async (fn, ms = 10000) => {
        const end = Date.now() + ms * scale;
        for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await new Promise((res) => setTimeout(res, 150)); }
      };
      const wait = (ms) => new Promise((res) => setTimeout(res, ms * scale));
      const ns = "base-knavery";
      const LU = await import(`${sys}/level-up.js`);
      const CB = await import(`${sys}/character-builder.js`);
      const R = await import(`${sys}/rules.js`);
      const keep = {
        rules: Object.keys((await import(`${sys}/config.js`)).RULES_PRESETS["2e"]).map((k) => [k, game.settings.get(ns, k)]),
        level: game.settings.get(ns, "min-creation-level"),
        actors: [],
      };
      const warns = [];
      const realWarn = ui.notifications.warn;
      ui.notifications.warn = function (msg, opts) {
        warns.push(opts?.format ? game.i18n.format(msg, opts.format) : opts?.localize ? game.i18n.localize(msg) : String(msg));
        return realWarn.call(this, msg, opts);
      };
      const out = {};
      const builders = () => [...foundry.applications.instances.values()].filter((x) => x.constructor.name === "KnaveryCharacterBuilder");
      const z = { STR: 0, DEX: 0, CON: 0, INT: 0, WIS: 0, CHA: 0 };
      const valuesOf = (pc) => Object.fromEntries(Object.keys(z).map((k) => [k, pc.system.abilities[k].value]));
      try {
        await R.applyRules("2e");
        // 1. The rule.
        const can = (v, level, partial = false) => LU.spreadReachable({ ...z, ...v }, level, { partial });
        out.rule = {
          osric: can({ INT: 4, WIS: 2 }, 2), osricPartial: can({ INT: 4, WIS: 2 }, 2, true),
          threeAndOne: can({ INT: 4, WIS: 1, CON: 1 }, 2), spread: can({ STR: 1, DEX: 2, CON: 2, WIS: 1 }, 2),
          short: can({ INT: 3, WIS: 1 }, 2), shortPartial: can({ INT: 3, WIS: 1 }, 2, true),
          first: can({ INT: 3 }, 1), firstFour: can({ INT: 4 }, 1),
          third: can({ INT: 5, STR: 2, DEX: 2 }, 3), thirdStacked: can({ INT: 5, WIS: 3, STR: 1 }, 3),
        };
        await R.applyRules("1e");
        out.rule.lowest = can({ INT: 9 }, 2);
        await R.applyRules("2e");

        // 2. The builder at level 3: a row a level above the first, six toggles each, three on, the others off.
        await game.settings.set(ns, "min-creation-level", 3);
        await CB.KnaveryCharacterBuilder.open();
        const app = await until(() => builders().find((x) => x.rendered));
        const el = () => app.element;
        const rows = () => [...el().querySelectorAll('[data-section="abilities"] .kn-b-level-row')];
        // Each button's tooltip says what a click does (user, 2026-12-24): Add +1 to, Clear +1 from, or the row is full.
        const nameOf = (x) => game.i18n.localize(`KNAVERY.Ability.${x.dataset.ability}`);
        const wantTip = (x, level) => x.disabled ? game.i18n.localize("KNAVERY.Builder.RaiseLocked")
          : x.classList.contains("on") ? game.i18n.format("KNAVERY.Builder.RaiseClear", { ability: nameOf(x) })
            : x.classList.contains("full") ? game.i18n.format("KNAVERY.Builder.RaiseFull", { level })
              : game.i18n.format("KNAVERY.Builder.RaiseAdd", { ability: nameOf(x) });
        const read = () => rows().map((row) => {
          const b = [...row.querySelectorAll(".kn-b-raise")];
          const off = b.filter((x) => !x.classList.contains("on"));
          return {
            level: row.dataset.level, label: row.querySelector(".kn-b-level-label")?.textContent.trim() ?? "", buttons: b.length,
            on: b.filter((x) => x.classList.contains("on")).length,
            // A full row's others are marked, not disabled, so their tooltip still shows.
            offFull: off.length > 0 && off.every((x) => x.classList.contains("full") && x.getAttribute("aria-disabled") === "true" && !x.disabled),
            tips: b.every((x) => x.dataset.tooltipText === wantTip(x, Number(row.dataset.level))),
            sample: b.map((x) => x.dataset.tooltipText),
          };
        });
        out.rows = read();
        // A full row refuses a fourth: the click changes nothing.
        const spare = rows()[0]?.querySelector(".kn-b-raise.full");
        const spareKey = spare?.dataset.ability ?? null;
        spare?.click();
        await wait(800);
        out.refused = { on: rows()[0]?.querySelectorAll(".kn-b-raise.on").length ?? 0,
          spareOn: !!rows()[0]?.querySelector(`.kn-b-raise.on[data-ability="${spareKey}"]`) };
        // Clearing one frees the others, and the tooltip under the pointer flips with it; Create with a row of two warns.
        const cleared = rows()[0]?.querySelector(".kn-b-raise.on")?.dataset.ability ?? null;
        const hovered = rows()[0]?.querySelector(".kn-b-raise.on");
        game.tooltip.activate(hovered);
        hovered?.click();
        await until(() => rows()[0]?.querySelectorAll(".kn-b-raise.on").length === 2, 6000);
        await wait(300);
        const tipEl = game.tooltip.element;
        out.cleared = { ...read()[0], flipped: !!tipEl?.isConnected && tipEl.dataset.ability === cleared
          && game.tooltip.tooltip.textContent.trim() === game.i18n.format("KNAVERY.Builder.RaiseAdd", { ability: game.i18n.localize(`KNAVERY.Ability.${cleared}`) }) };
        game.tooltip.deactivate();
        // Locked, every button is off and says so.
        app.draft.locks.abilities = true;
        await app.render();
        out.locked = { disabled: rows().every((row) => [...row.querySelectorAll(".kn-b-raise")].every((x) => x.disabled)), tips: read().every((x) => x.tips) };
        app.draft.locks.abilities = false;
        await app.render();
        app.draft.name = "Probe Spread Short";
        warns.length = 0;
        el().querySelector('button[data-action="create"]')?.click();
        await wait(1500);
        out.short = { warns: [...warns], made: !!game.actors.getName("Probe Spread Short") };
        // The cleared one back; Create makes the first level's scores plus the rows shown.
        rows()[0]?.querySelector(`.kn-b-raise[data-ability="${cleared}"]`)?.click();
        await until(() => rows()[0]?.querySelectorAll(".kn-b-raise.on").length === 3, 6000);
        const a = app.draft.abilities;
        if (a.mode === "points") a.base = { ...z, INT: 2, WIS: 1 };
        const want = Object.fromEntries(Object.keys(z).map((k) => [k, Math.min(10, (a.base[k] ?? 0) + a.raises.filter((row) => row.includes(k)).length)]));
        const shownRaises = a.raises.map((row) => [...row]);
        app.draft.name = "Probe Spread Rows";
        el().querySelector('button[data-action="create"]')?.click();
        const pc = await until(() => { const x = game.actors.getName("Probe Spread Rows"); return x?.system.generationEnabled === false ? x : null; }, 30000);
        if (pc) keep.actors.push(pc.id);
        out.made = pc ? { want, got: valuesOf(pc), raises: shownRaises, reachable: LU.spreadReachable(valuesOf(pc), 3), level: pc.system.level } : null;

        // 3. Char Gen Mode on a level-2 sheet: INT 4 stands (3 + 1); WIS 2 beside it is held at 1, with a warning; CON 1 fits.
        const sheetPc = await Actor.create({ name: "Probe Spread Sheet", type: "character", system: { level: 2, generationEnabled: true } });
        keep.actors.push(sheetPc.id);
        await sheetPc.sheet.render({ force: true });
        await until(() => sheetPc.sheet.rendered && sheetPc.sheet.element.querySelector('input[name="system.abilities.INT.value"]'), 8000);
        const type = async (k, v) => {
          const input = sheetPc.sheet.element.querySelector(`input[name="system.abilities.${k}.value"]`);
          input.value = String(v);
          input.dispatchEvent(new Event("change", { bubbles: true }));
          await wait(900);
        };
        warns.length = 0;
        await type("INT", 4);
        const afterInt = sheetPc._source.system.abilities.INT.value;
        await type("WIS", 2);
        out.sheet = {
          int: afterInt, wis: sheetPc._source.system.abilities.WIS.value,
          wisField: sheetPc.sheet.element.querySelector('input[name="system.abilities.WIS.value"]')?.value ?? null,
          warns: [...warns],
        };
        await type("CON", 1);
        out.sheet.con = sheetPc._source.system.abilities.CON.value;
        await sheetPc.sheet.close();

        // 4. Level Up's boxes say the same (user, 2026-12-24): Add, Clear once ticked, the level's three assigned on the
        // others once three are ticked, and an ability at 10 capped.
        const lvPc = await Actor.create({ name: "Probe Spread LevelUp", type: "character", system: { level: 1, xp: 100000, abilities: { STR: { value: 10 } } } });
        keep.actors.push(lvPc.id);
        LU.openLevelUp(lvPc);
        const lvDlg = await until(() => document.querySelector(".kn-levelup")?.closest(".application") ?? null);
        const labels = () => [...(lvDlg?.querySelectorAll(".kn-levelup-ability") ?? [])];
        const lvTip = (label) => {
          const b = label.querySelector("input");
          const name = game.i18n.localize(`KNAVERY.Ability.${b.value}`);
          return label.classList.contains("capped") ? game.i18n.format("KNAVERY.Builder.RaiseCapped", { ability: name, max: 10 })
            : b.checked ? game.i18n.format("KNAVERY.Builder.RaiseClear", { ability: name })
              : b.disabled ? game.i18n.format("KNAVERY.Builder.RaiseFull", { level: 2 })
                : game.i18n.format("KNAVERY.Builder.RaiseAdd", { ability: name });
        };
        const lvRead = () => ({ ok: labels().length === 6 && labels().every((l) => l.dataset.tooltipText === lvTip(l)), tips: labels().map((l) => l.dataset.tooltipText) });
        out.levelUp = { found: !!lvDlg, before: lvRead() };
        for (const k of ["DEX", "CON", "INT"]) {
          const b = lvDlg?.querySelector(`input[name="pick"][value="${k}"]`);
          if (!b) continue;
          b.checked = true;
          b.dispatchEvent(new Event("change", { bubbles: true }));
        }
        out.levelUp.after = lvRead();
        out.levelUp.full = labels().filter((l) => { const b = l.querySelector("input"); return !b.checked && b.disabled && !l.classList.contains("capped"); }).length;
        await [...foundry.applications.instances.values()].find((x) => x.element?.querySelector?.(".kn-levelup"))?.close();
        return out;
      } finally {
        ui.notifications.warn = realWarn;
        for (const x of builders()) x.close();
        for (const [k, v] of keep.rules) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        await game.settings.set(ns, "min-creation-level", keep.level);
        for (const id of keep.actors) await game.actors.get(id)?.delete();
        for (const m of game.messages.contents.slice(-10).filter((m) => /Probe Spread/.test(m.content))) await m.delete();
      }
    }, [SYS, TIME_SCALE], { label: "part 59's checks" });

    // 4. A player's request: the old whole-allowance spread (INT 4, WIS 2 placed at level 2) is refused and the dice decide;
    // the first level's 3 points and one row make exactly INT 4, WIS 1, CHA 1.
    let req = null;
    const keepReq = await writeInPage(gm, async () => {
      const ns = "base-knavery";
      const k = { level: game.settings.get(ns, "min-creation-level"), allow: game.settings.get(ns, "allow-player-generate") };
      await game.settings.set(ns, "min-creation-level", 2);
      await game.settings.set(ns, "allow-player-generate", true);
      return k;
    }, null, { label: "part 59's request settings" });
    try {
      req = {};
      for (const [name, abilities, raises] of [
        ["Probe Spread Old", { STR: 0, DEX: 0, CON: 0, INT: 4, WIS: 2, CHA: 0 }, [["STR", "DEX", "CON"]]],
        ["Probe Spread New", { STR: 0, DEX: 0, CON: 0, INT: 3, WIS: 0, CHA: 0 }, [["INT", "WIS", "CHA"]]],
      ]) {
        await writeInPage(alice, async ([sys, name, abilities, raises]) => {
          const S = await import(`${sys}/socket.js`);
          S.emit("generatePC", { mode: "built", level: 2, name, abilities, rolled: null, weapon: null, hp: null, build: { raises, int: abilities.INT } });
        }, [SYS, name, abilities, raises], { label: `Alice's request for ${name}` });
        req[name] = await writeInPage(gm, async ([sys, scale, name]) => {
          const until = async (fn, ms = 10000) => {
            const end = Date.now() + ms * scale;
            for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await new Promise((res) => setTimeout(res, 150)); }
          };
          const LU = await import(`${sys}/level-up.js`);
          const pc = await until(() => { const a = game.actors.getName(name); return a?.items.size > 0 ? a : null; }, 30000);
          if (!pc) return null;
          await new Promise((res) => setTimeout(res, 1000 * scale));
          const v = Object.fromEntries(["STR", "DEX", "CON", "INT", "WIS", "CHA"].map((k) => [k, pc.system.abilities[k].value]));
          return { values: v, level: pc.system.level, reachable: LU.spreadReachable(v, 2) };
        }, [SYS, TIME_SCALE, name], { label: `the knave made for ${name}` });
      }
    } finally {
      await writeInPage(alice, async () => {
        for (const x of [...foundry.applications.instances.values()]) if (x.document?.name?.startsWith?.("Probe Spread")) x.close();
      });
      await writeInPage(gm, async (k) => {
        const ns = "base-knavery";
        for (const a of game.actors.filter((x) => x.name.startsWith("Probe Spread"))) await a.delete();
        for (const m of game.messages.contents.slice(-10).filter((m) => /Probe Spread/.test(m.content))) await m.delete();
        if (k) {
          await game.settings.set(ns, "min-creation-level", k.level);
          await game.settings.set(ns, "allow-player-generate", k.allow);
        }
      }, keepReq, { label: "part 59's request cleanup" });
    }

    const ru = r.rule ?? {};
    ok(ru.osric === false && ru.osricPartial === false && ru.threeAndOne && ru.spread && ru.short === false && ru.shortPartial
      && ru.first && ru.firstFour === false && ru.third && ru.thirdStacked === false && ru.lowest,
      "spreadReachable: at level 2 INT 4 with WIS 2 is refused (even partway) and INT 4, WIS 1, CON 1 passes; a short spread passes only partway; level 3's INT 5 + STR 2 + DEX 2 passes and INT 5 + WIS 3 + STR 1 does not; Knave 1e's lowest skips the rule",
      JSON.stringify(ru));
    const rw = r.rows ?? [];
    ok(rw.length === 2 && rw.every((x) => x.buttons === 6 && x.on === 3 && x.offFull) && rw[0].level === "2" && rw[1].level === "3"
      && /Level 2/.test(rw[0].label),
      "a level-3 builder shows a row for levels 2 and 3, each six toggles with three on and the others marked full", JSON.stringify(rw));
    ok(rw.length === 2 && rw.every((x) => x.tips),
      "each toggle's tooltip says what a click does: Clear +1 from the ability when on, the level's three assigned when the row is full",
      JSON.stringify(rw.map((x) => x.sample)));
    ok(r.refused?.on === 3 && r.refused.spareOn === false, "a full row refuses a fourth ability", JSON.stringify(r.refused));
    ok(r.cleared?.on === 2 && r.cleared.offFull === false && r.cleared.tips, "clearing one of a row's three frees the others, each now Add +1 to its ability", JSON.stringify(r.cleared));
    ok(r.cleared?.flipped, "the tooltip under the pointer flips to Add +1 when its ability is cleared", JSON.stringify(r.cleared));
    ok(r.locked?.disabled && r.locked.tips, "locked, every toggle is disabled and its tooltip says the abilities are locked", JSON.stringify(r.locked));
    const lvu = r.levelUp ?? {};
    ok(lvu.found && lvu.before?.ok && lvu.after?.ok && lvu.full === 2 && /\b10\b/.test(lvu.before.tips?.[0] ?? ""),
      "Level Up's abilities say the same: Add +1 to, Clear +1 from once ticked, the level's three assigned on the other two, and STR at 10 capped",
      JSON.stringify(lvu));
    ok(r.short?.made === false && r.short.warns.some((w) => /three abilities for level 2/i.test(w)),
      "Create with a row of two warns to pick three for that level and makes nothing", JSON.stringify(r.short));
    const md = r.made ?? {};
    ok(md.level === 3 && JSON.stringify(md.got) === JSON.stringify(md.want) && md.reachable,
      "Create makes the first level's scores plus the rows shown, a spread the levels reach", JSON.stringify(md));
    const sh = r.sheet ?? {};
    ok(sh.int === 4 && sh.wis === 1 && sh.wisField === "1" && sh.con === 1 && sh.warns.some((w) => /three different abilities/.test(w)),
      "Char Gen Mode on a level-2 sheet: INT 4 stands, WIS 2 beside it is held at 1 with a warning, CON 1 fits", JSON.stringify(sh));
    const old = req?.["Probe Spread Old"];
    const neu = req?.["Probe Spread New"];
    ok(old?.level === 2 && old.reachable && !(old.values.INT === 4 && old.values.WIS === 2)
      && neu?.level === 2 && JSON.stringify(neu.values) === JSON.stringify({ STR: 0, DEX: 0, CON: 0, INT: 4, WIS: 1, CHA: 1 }),
      "a player's request follows the book: the old INT 4 and WIS 2 placement is refused for the dice, and 3 first-level points with one row make INT 4, WIS 1, CHA 1",
      JSON.stringify(req));
  });

  await section("60. The Failed Career on the Knave page (user, 2026-12-23): under the homebrew rule the first career shows on a Career line and the second on a Failed Career line, the open slot on the line still empty; off, one Careers line as before.", async () => {
    const r = await writeInPage(gm, async ([scale]) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms * scale));
      const ns = "base-knavery";
      const keep = { failed: game.settings.get(ns, "failed-career"), kit: game.settings.get(ns, "starting-kit") };
      const out = {};
      let pc = null;
      try {
        await game.settings.set(ns, "starting-kit", "careers");
        await game.settings.set(ns, "failed-career", true);
        pc = await Actor.create({ name: "Probe Failed Lines", type: "character", system: { generationEnabled: true } });
        // One at a time, so the second is the second made whatever sort the band order gives it.
        await pc.createEmbeddedDocuments("Item", [{ name: "Probe Smith", type: "career" }]);
        await pc.createEmbeddedDocuments("Item", [{ name: "Probe Baker", type: "career" }]);
        const lines = async () => {
          await pc.sheet.render({ force: true });
          await wait(900);
          return [...pc.sheet.element.querySelectorAll(".knavery-head .career-line")].map((l) => ({
            label: l.querySelector(".background-label")?.textContent.trim() ?? "",
            tip: l.querySelector(".background-label")?.dataset.tooltip ?? null,
            failed: l.classList.contains("failed-career-line"),
            chips: [...l.querySelectorAll(".career-chip")].map((c) => c.textContent.trim()),
            slot: !!l.querySelector(".career-slot"),
          }));
        };
        out.two = await lines();
        await pc.items.getName("Probe Baker").delete();
        out.one = await lines();
        await game.settings.set(ns, "failed-career", false);
        out.off = await lines();
        await pc.sheet.close();
        return out;
      } finally {
        await game.settings.set(ns, "failed-career", keep.failed);
        await game.settings.set(ns, "starting-kit", keep.kit);
        await pc?.delete();
      }
    }, [TIME_SCALE], { label: "part 60's checks" });
    const [a, b] = r.two ?? [];
    ok(r.two?.length === 2 && a.label === "Career" && JSON.stringify(a.chips) === '["Probe Smith"]' && !a.failed && !a.slot
      && b.label === "Failed Career" && b.failed && JSON.stringify(b.chips) === '["Probe Baker"]' && b.tip === "KNAVERY.FailedCareerTip" && !b.slot,
      "two careers: a Career line with the first, a Failed Career line with the second, its tooltip saying what it means", JSON.stringify(r.two));
    const [c, d] = r.one ?? [];
    ok(r.one?.length === 2 && c.label === "Career" && JSON.stringify(c.chips) === '["Probe Smith"]' && !c.slot
      && d.failed && d.chips.length === 0 && d.slot,
      "one career: the Failed Career line holds the open slot", JSON.stringify(r.one));
    ok(r.off?.length === 1 && r.off[0].label === "Careers" && !r.off[0].failed && JSON.stringify(r.off[0].chips) === '["Probe Smith"]',
      "the rule off: one Careers line, as before", JSON.stringify(r.off));
  });

  await section("61. The builder's Spellbooks section (user, 2026-12-23): shown only while the knave starts with INT, one row a point, and never under Knave 1e; the INT counted is the one the knave starts with, level raises included, up to the GM's limit (user, 2026-12-24).", async () => {
    const r = await writeInPage(gm, async ([sys, scale]) => {
      const until = async (fn, ms = 10000) => {
        const end = Date.now() + ms * scale;
        for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await new Promise((res) => setTimeout(res, 150)); }
      };
      const ns = "base-knavery";
      const CB = await import(`${sys}/character-builder.js`);
      const R = await import(`${sys}/rules.js`);
      const G = await import(`${sys}/character-generator.js`);
      const keep = {
        rules: Object.keys((await import(`${sys}/config.js`)).RULES_PRESETS["2e"]).map((k) => [k, game.settings.get(ns, k)]),
        level: game.settings.get(ns, "min-creation-level"), limit: game.settings.get(ns, "starting-spellbooks"),
      };
      const out = {};
      const builders = () => [...foundry.applications.instances.values()].filter((x) => x.constructor.name === "KnaveryCharacterBuilder");
      const z = { STR: 0, DEX: 0, CON: 0, INT: 0, WIS: 0, CHA: 0 };
      const ALL = { abilities: true, careers: true, hp: true, kit: true, spells: true, name: true, portrait: true, traits: true };
      try {
        await R.applyRules("2e");
        await game.settings.set(ns, "spell-list", "1e");
        await game.settings.set(ns, "min-creation-level", 1);
        await game.settings.set(ns, "starting-spellbooks", -1);
        await CB.KnaveryCharacterBuilder.open();
        const app = await until(() => builders().find((x) => x.rendered));
        const section = () => app.element.querySelector('section[data-section="spells"]');
        const look = async (int) => {
          app.draft.abilities.base = { ...z, CON: 3 - int, INT: int };
          app.draft.locks = { ...ALL };
          await app.rollAll();
          app.draft.locks = {};
          await app.render();
          return { shown: !!section(), rows: section()?.querySelectorAll("li.kn-b-spell").length ?? 0,
            count: section()?.querySelector(".kn-b-spells-held")?.textContent.trim() ?? null };
        };
        out.none = await look(0);
        out.two = await look(2);
        out.back = await look(0);
        for (const x of builders()) await x.close();

        // The INT the knave starts with (user, 2026-12-24, a level-2 knave with INT 4 given three): at level 2, INT 3
        // placed and a level row's INT make four rows; the row's INT cleared drops one.
        await game.settings.set(ns, "min-creation-level", 2);
        await CB.KnaveryCharacterBuilder.open();
        const app2 = await until(() => builders().find((x) => x.rendered));
        const sec2 = () => app2.element.querySelector('section[data-section="spells"]');
        const read2 = () => ({ shown: !!sec2(), rows: sec2()?.querySelectorAll("li.kn-b-spell").length ?? 0,
          count: sec2()?.querySelector(".kn-b-spells-held")?.textContent.trim() ?? null,
          note: sec2()?.querySelector(".kn-b-note")?.textContent.trim() ?? null });
        const raise = (k) => app2.element.querySelector(`[data-section="abilities"] .kn-b-level-row .kn-b-raise[data-ability="${k}"]`);
        app2.draft.abilities.base = { ...z, INT: 3 };
        app2.draft.abilities.raises = [["STR", "DEX", "CON"]];
        app2.draft.locks = { ...ALL };
        await app2.rollAll();
        app2.draft.locks = {};
        await app2.render();
        out.l2 = { three: read2() };
        raise("CON")?.click();
        await until(() => app2.draft.abilities.raises[0].length === 2, 6000);
        raise("INT")?.click();
        out.l2.four = await until(() => (read2().rows === 4 ? read2() : null), 8000) ?? read2();
        raise("INT")?.click();
        out.l2.back = await until(() => (read2().rows === 3 ? read2() : null), 8000) ?? read2();
        raise("INT")?.click();
        await until(() => read2().rows === 4, 8000);
        // The GM's limit (the Toggles page): 2 caps the four rows at once, with a note; None leaves the section to say so.
        await game.settings.set(ns, "starting-spellbooks", 2);
        out.l2.limit = await until(() => (read2().rows === 2 ? read2() : null), 8000) ?? read2();
        await game.settings.set(ns, "starting-spellbooks", 0);
        out.l2.none = await until(() => (read2().rows === 0 ? read2() : null), 8000) ?? read2();
        await game.settings.set(ns, "starting-spellbooks", -1);
        for (const x of builders()) await x.close();
        // Made from five books with INT 3: three; under a limit of 2, two, and the card's note says why.
        const five = (await G.drawSpellRows(5)).rows.map((x) => x.item);
        const made = async () => (await G.buildCharacter({ level: 1, abilities: { ...z, INT: 3 }, picks: { spells: five } }));
        const plain = await made();
        await game.settings.set(ns, "starting-spellbooks", 2);
        const capped = await made();
        out.build = {
          offered: five.length,
          plain: plain.items.filter((i) => i.type === "spellbook").length,
          capped: capped.items.filter((i) => i.type === "spellbook").length,
          note: capped.notes.find((n) => /limit/i.test(n)) ?? null,
        };
        await game.settings.set(ns, "starting-spellbooks", -1);
        await game.settings.set(ns, "min-creation-level", 1);
        await R.applyRules("1e");
        await CB.KnaveryCharacterBuilder.open();
        const app1 = await until(() => builders().find((x) => x.rendered));
        out.k1e = { shown: !!app1?.element.querySelector('section[data-section="spells"]'), kit: !!app1?.element.querySelector('section[data-section="kit"]') };
        return out;
      } finally {
        for (const x of builders()) x.close();
        for (const [k, v] of keep.rules) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        await game.settings.set(ns, "min-creation-level", keep.level);
        await game.settings.set(ns, "starting-spellbooks", keep.limit);
      }
    }, [SYS, TIME_SCALE], { label: "part 61's checks" });
    ok(r.none?.shown === false && r.two?.shown && r.two.rows === 2 && /2 of 2/.test(r.two.count ?? "") && r.back?.shown === false,
      "the Spellbooks section shows only while the knave starts with INT: none at INT 0, two rows at INT 2 ('2 of 2'), gone again at 0",
      JSON.stringify(r));
    ok(r.k1e?.kit && r.k1e.shown === false, "a Knave 1e builder has no Spellbooks section", JSON.stringify(r.k1e));
    const l2 = r.l2 ?? {};
    ok(l2.three?.rows === 3 && l2.four?.rows === 4 && /4 of 4/.test(l2.four.count ?? "") && l2.back?.rows === 3,
      "at level 2 the INT counted is the starting one: INT 3 placed gives three rows, a level row's INT a fourth ('4 of 4'), cleared again three",
      JSON.stringify(l2));
    ok(l2.limit?.rows === 2 && /2 of 2/.test(l2.limit.count ?? "") && /limit is 2/.test(l2.limit.note ?? "")
      && l2.none?.shown && l2.none.rows === 0 && /limit is 0/.test(l2.none.note ?? ""),
      "the GM's limit follows at once in an open builder: 2 leaves two rows with a note naming it, None no rows and the note",
      JSON.stringify({ limit: l2.limit, none: l2.none }));
    const bd = r.build ?? {};
    ok(bd.offered === 5 && bd.plain === 3 && bd.capped === 2 && /limit/i.test(bd.note ?? ""),
      "a knave made from five offered books gets one per point of INT (3), and under a limit of 2 two, the card's note saying why",
      JSON.stringify(bd));
  });

  await section("62. Roll windows open beside the sheet (user, 2026-12-23: stacked on it was confusing, especially in dark mode): Attack, Defend and a check open right of the sheet, or left of it near the screen's right edge, never over the sheet or its rail; while players roll to defend, Attack and Defend share the Knave page's line as two equal halves.", async () => {
    const r = await writeInPage(gm, async ([sys, scale]) => {
      const until = async (fn, ms = 10000) => {
        const end = Date.now() + ms * scale;
        for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await new Promise((res) => setTimeout(res, 150)); }
      };
      const wait = (ms) => new Promise((res) => setTimeout(res, ms * scale));
      const ns = "base-knavery";
      const keep = { defend: game.settings.get(ns, "defend-roll") };
      const out = {};
      let pc = null;
      const prompts = () => [...foundry.applications.instances.values()]
        .filter((x) => x instanceof foundry.applications.api.DialogV2 && x.element?.classList.contains("knavery-roll-prompt"));
      const rect = (e) => { const b = e?.getBoundingClientRect(); return b ? { left: Math.round(b.left), right: Math.round(b.right), top: Math.round(b.top), bottom: Math.round(b.bottom) } : null; };
      const overlap = (a, b) => !!a && !!b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
      try {
        await game.settings.set(ns, "defend-roll", true);
        pc = await Actor.create({ name: "Probe Beside", type: "character", system: { abilities: { STR: { value: 1 }, CON: { value: 1 }, INT: { value: 1 } } } });
        await pc.sheet.render({ force: true });
        await until(() => pc.sheet.rendered && pc.sheet.element.querySelector("#attack-button"), 8000);
        const el = () => pc.sheet.element;
        // One window from a click: where it opened, against the sheet and its rail.
        const open = async (selector) => {
          const old = new Set(prompts());
          el().querySelector(selector)?.click();
          const app = await until(() => prompts().find((x) => !old.has(x) && x.rendered), 10000);
          await wait(400);
          const box = rect(app?.element);
          const sheet = rect(el());
          const rail = rect(el().querySelector(":scope > .window-content > nav.knavery-tab-rail"));
          await app?.close();
          await wait(300);
          return { opened: !!app, box, sheet, rail, overSheet: overlap(box, sheet), overRail: overlap(box, rail),
            right: !!box && !!sheet && box.left >= sheet.right, left: !!box && !!sheet && box.right <= sheet.left,
            topAligned: !!box && !!sheet && Math.abs(box.top - sheet.top) <= 2 };
        };
        const all = async () => ({
          attack: await open("#attack-button"),
          defend: await open("#defend-button"),
          check: await open('.knavery-ability-name[data-ability="STR"]'),
        });
        pc.sheet.setPosition({ left: 120, top: 60 });
        await wait(400);
        out.leftSide = await all();
        // Near the sidebar: no room right, so left of the sheet, past its rail.
        const sidebar = ui.sidebar?.element?.getBoundingClientRect().left ?? window.innerWidth;
        pc.sheet.setPosition({ left: Math.round(sidebar - pc.sheet.position.width - 20), top: 60 });
        await wait(400);
        out.rightSide = await all();
        out.railLeft = el().classList.contains("knavery-rail-left");

        // The Attack and Defend pair: two halves of one line while players roll to defend; off, Attack alone.
        pc.sheet.setPosition({ left: 120, top: 60 });
        const pair = () => {
          const p = el().querySelector(".knavery-vital-buttons .kn-vital-pair");
          const at = rect(el().querySelector("#attack-button"));
          const de = rect(el().querySelector("#defend-button"));
          const rest = rect(el().querySelector("#rest-button"));
          return {
            pair: !!p, inPair: !!p?.querySelector("#attack-button") && !!p?.querySelector("#defend-button"),
            defend: !!de, attack: !!at,
            sameTop: !!at && !!de && at.top === de.top, sameHeight: !!at && !!de && (at.bottom - at.top) === (de.bottom - de.top),
            halves: !!at && !!de && Math.abs((at.right - at.left) - (de.right - de.left)) <= 2,
            restHeight: !!at && !!rest && Math.abs((at.bottom - at.top) - (rest.bottom - rest.top)) <= 1,
            fits: [...(p?.querySelectorAll("button") ?? [])].every((b) => b.scrollWidth <= b.clientWidth + 1),
          };
        };
        out.on = pair();
        await game.settings.set(ns, "defend-roll", false);
        await pc.sheet.render({ force: true });
        await wait(700);
        out.off = pair();
        await pc.sheet.close();
        return out;
      } finally {
        for (const x of prompts()) x.close();
        await game.settings.set(ns, "defend-roll", keep.defend);
        await pc?.delete();
      }
    }, [SYS, TIME_SCALE], { label: "part 62's checks" });
    for (const side of ["leftSide", "rightSide"]) {
      const s = r[side] ?? {};
      const want = side === "leftSide" ? "right" : "left";
      for (const kind of ["attack", "defend", "check"]) {
        const w = s[kind] ?? {};
        ok(w.opened && !w.overSheet && !w.overRail && w[want] && w.topAligned,
          `${kind === "check" ? "a check" : kind === "attack" ? "Attack" : "Defend"} opens ${want} of the sheet ${side === "leftSide" ? "with room beside it" : "near the sidebar"}, top-aligned, over neither the sheet nor its rail`,
          JSON.stringify(w));
      }
    }
    const on = r.on ?? {};
    ok(on.pair && on.inPair && on.sameTop && on.sameHeight && on.halves && on.restHeight && on.fits,
      "while players roll to defend, Attack and Defend share one line as two equal halves, as tall as Rest, their words whole", JSON.stringify(on));
    const off = r.off ?? {};
    ok(off.pair === false && off.defend === false && off.attack, "with the switch off, Attack stands alone and the Knave page has no Defend", JSON.stringify(off));
  });

  await section("63. No repeats (user, 2026-12-23, \"stop the repeats\"): Roll Everything draws two different careers; a spellbook draw never gives a spell twice, nor does the GM's check of a player's spell rows. And the cleanup's shared pieces: compendium.js drawRowExcept, the builder's hit points through rollHpForLevel, the kit's ammo stack (kitAmmoData).", async () => {
    const r = await writeInPage(gm, async ([sys, scale]) => {
      const until = async (fn, ms = 10000) => {
        const end = Date.now() + ms * scale;
        for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await new Promise((res) => setTimeout(res, 150)); }
      };
      const ns = "base-knavery";
      const C = await import(`${sys}/compendium.js`);
      const G = await import(`${sys}/character-generator.js`);
      const CB = await import(`${sys}/character-builder.js`);
      const R = await import(`${sys}/rules.js`);
      const keep = {
        rules: Object.keys((await import(`${sys}/config.js`)).RULES_PRESETS["2e"]).map((k) => [k, game.settings.get(ns, k)]),
        level: game.settings.get(ns, "min-creation-level"),
        five: game.settings.get(ns, "hp-take-5"),
        tables: [],
      };
      const out = {};
      const builders = () => [...foundry.applications.instances.values()].filter((x) => x.constructor.name === "KnaveryCharacterBuilder");
      const rows = (names) => names.map((n, i) => ({ type: "text", name: n, description: n, range: [i + 1, i + 1], weight: 1 }));
      try {
        await R.applyRules("2e");
        // 1. drawRowExcept on a three-row table: avoiding two always gives the third; avoiding all three, nothing.
        const t = await RollTable.create({ name: "Probe Draw Except", formula: "1d3", results: rows(["Probe A", "Probe B", "Probe C"]) });
        keep.tables.push(t.id);
        const ids = t.results.contents.map((x) => x.id);
        const thirds = [];
        for (let i = 0; i < 8; i++) thirds.push((await C.drawRowExcept("Probe Draw Except", ids.slice(0, 2)))?.result.id ?? null);
        out.except = { third: thirds.every((x) => x === ids[2]), none: (await C.drawRowExcept("Probe Draw Except", ids)) === null };

        // 2. Spellbooks from the world's spell list: no spell twice; a list shorter than the count gives what it has; a
        // held row is never drawn; the GM's check of a player's rows draws a repeated id afresh.
        const spellTable = await C.findTable(C.spellTableName());
        const n = spellTable ? C.realResults(spellTable).length : 0;
        out.spellN = n;
        if (n) {
          const want = n <= 3 ? n + 1 : 3;
          const drawn = await G.drawSpellRows(want);
          const got = drawn.rows.map((x) => x.id);
          const held = got.slice(0, 1);
          const more = await G.drawSpellRows(Math.min(2, n - 1), held);
          out.spells = {
            want, got: got.length, distinct: new Set(got).size === got.length, count: got.length === Math.min(want, n), missing: drawn.missing,
            notHeld: more.rows.every((x) => !held.includes(x.id)),
          };
          if (n >= 2) {
            const items = await G.validSpellRows([got[0], got[0]], 2);
            out.spells.valid = { count: items.length, distinct: new Set(items.map((i) => i.name)).size === items.length };
          }
        }

        // 3. Roll Everything's two careers differ: on a two-row Careers table (made here when the world has none), every time.
        let careers = game.tables.getName("Careers");
        out.ownCareers = !careers;
        if (!careers) {
          careers = await RollTable.create({ name: "Careers", formula: "1d2", results: rows(["Probe Ox: yoke", "Probe Cat: bell"]) });
          keep.tables.push(careers.id);
        }
        const pairs = [];
        for (let i = 0; i < (out.ownCareers ? 4 : 2); i++) pairs.push((await G.buildCharacter({ level: 1 })).careers.map((c) => c.name));
        out.careers = { pairs, distinct: pairs.every((p) => p.length === 2 && p[0] !== p[1]) };

        // 4. The builder's hit points come from rollHpForLevel: a level-3 knave's three steps, each with its line, the last
        // step's max the section's.
        await game.settings.set(ns, "min-creation-level", 3);
        await game.settings.set(ns, "hp-take-5", false);
        await CB.KnaveryCharacterBuilder.open();
        const app = await until(() => builders().find((x) => x.rendered));
        await app.rollHp();
        const st = app.draft.hp.steps;
        out.hp = {
          levels: st.map((s) => s.level), lines: st.every((s) => typeof s.line === "string" && s.line.length > 0),
          rolled: st.every((s) => Number.isInteger(s.rolled)), max: app.draft.hp.max === st.at(-1)?.max,
        };

        // 5. The kit's ammo stack: twenty arrows as item data; an unknown kind, nothing.
        const arrows = await G.kitAmmoData("arrows");
        out.ammo = { qty: arrows?.system?.quantity ?? null, type: arrows?.type ?? null, none: (await G.kitAmmoData("probe-nothing")) === null };
        return out;
      } finally {
        for (const x of builders()) x.close();
        for (const [k, v] of keep.rules) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        await game.settings.set(ns, "min-creation-level", keep.level);
        await game.settings.set(ns, "hp-take-5", keep.five);
        for (const id of keep.tables) await game.tables.get(id)?.delete();
      }
    }, [SYS, TIME_SCALE], { label: "part 63's checks" });
    ok(r.except?.third && r.except.none, "drawRowExcept gives a row not avoided (the third of three, every time) and nothing when every row is avoided", JSON.stringify(r.except));
    const sp = r.spells ?? {};
    ok(r.spellN === 0 || (sp.distinct && sp.count && sp.missing === false && sp.notHeld && (r.spellN < 2 || (sp.valid?.count === 2 && sp.valid.distinct))),
      "a spellbook draw never gives a spell twice (a list shorter than the count gives what it has), never a held one, and the GM's check of a player's rows draws a repeated spell afresh",
      JSON.stringify({ n: r.spellN, ...sp }));
    ok(r.careers?.distinct, `Roll Everything draws two different careers${r.ownCareers ? " (a two-row table, four times)" : ""}`, JSON.stringify(r.careers));
    const hp = r.hp ?? {};
    ok(JSON.stringify(hp.levels) === "[1,2,3]" && hp.lines && hp.rolled && hp.max,
      "the builder's hit points come from rollHpForLevel: a level-3 knave has three steps, each with its line, the last one's max the section's", JSON.stringify(hp));
    ok(r.ammo?.qty === 20 && r.ammo.type === "item" && r.ammo.none, "kitAmmoData gives the kit's twenty arrows as item data, and nothing for an unknown kind", JSON.stringify(r.ammo));
  });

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
