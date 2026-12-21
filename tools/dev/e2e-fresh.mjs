#!/usr/bin/env node
/**
 * The fresh world (0.3.0, plan item 14): a world no Game Master has opened plays Knave 1e as
 * written; then it gets the GM's real Knave 2e book: its tables built, the offer, the switch to 2e,
 * and what the switch leaves alone. Runs on the fleet's `base-knavery-fresh` row (world
 * `knavery-fresh`, the user's PDF staged into knavery-rulebook/ of that world's user data), never on
 * knavery-dev and never from the workstation (CLAUDE.md). The PDF is found in the folder, not named.
 *
 *   FOUNDRY_URL=http://<box>:30000 node tools/dev/e2e-fresh.mjs
 *
 *   1. The stamp: a new world plays Knave 1e, every rule at the 1e preset.
 *   1b. Dropped Items (2026-12-20): the first GM login makes one, empty, in the Party folder, Owner for
 *      everyone.
 *   2. A random knave the 1e way: lowest of 3d6, no careers, no coins, two rations and a weapon,
 *      a name from the system's list, 1e spells, 1e d6 initiative.
 *   3. The book: the PDF in knavery-rulebook/ is set, its tables read and written: Careers and
 *      Spells with 100 rows, the spell items compendium.
 *   3b. Every PDF in the folder reads as the same book (the itch.io PDF, DriveThruRPG's "Pages" and
 *      its "Spreads", two book pages to a landscape page; 2026-12-07): 88 book pages, every table
 *      complete, the same rows as the first, compared by digest so no book text reaches the report.
 *   4. The offer: Knave 2e rules? Yes. The world plays 2e; the stamp stays 1e; the old knave is
 *      untouched; a new knave gets careers and coins; the Spells table takes over from 1e's.
 *   4b. Career items become the shop's items (user, 2026-12-20): the book's careers give Candles ×10,
 *      Arrows ×20 and the shop's lengths; only counts and the shop's item names are printed.
 *   5. A rebuild keeps the GM's edit and replaces an untouched table.
 */
import fs from "node:fs";
import { chromium } from "playwright";
import { SHOTS, VIEWPORT, joinAsGM, watchErrors, watchdog, writeInPage } from "./lib.mjs";

const SYS = "/systems/base-knavery/module";
fs.mkdirSync(SHOTS, { recursive: true });
let failures = 0;
const ok = (cond, label, extra = "") => {
  if (cond) console.log(`  ok    ${label}`);
  else { failures++; console.error(`  FAIL  ${label} ${extra}`); }
};

const browser = await chromium.launch();
watchdog(900000, "e2e-fresh", () => browser.close());
const gm = await (await browser.newContext({ viewport: VIEWPORT })).newPage();
const errors = [watchErrors(gm)];
await joinAsGM(gm);
await gm.waitForFunction(() => globalThis.game?.ready, null, { timeout: 60000 });
await gm.waitForTimeout(2000);
await writeInPage(gm, () => foundry.applications.instances.get("knavery-welcome")?.close(), null, { label: "the welcome window closed" });

// 1. The stamp.
const stamp = await gm.evaluate(async (sys) => {
  const ns = "base-knavery";
  const R = await import(`${sys}/rules.js`);
  const { RULES_PRESETS } = await import(`${sys}/config.js`);
  const off = Object.entries(RULES_PRESETS["1e"]).filter(([k, v]) => game.settings.get(ns, k) !== v).map(([k]) => k);
  return {
    stamp: game.settings.get(ns, "rules-stamp"), rules: R.currentRules(), off, users: game.users.size,
    actors: game.actors.size, keys: (game.settings.get(ns, "rules-keys") ?? []).length,
  };
}, SYS);
ok(stamp.stamp === "1e" && stamp.rules === "1e" && stamp.off.length === 0 && stamp.keys > 10,
  "a world no GM had opened is stamped Knave 1e, every rule at the 1e preset", JSON.stringify(stamp));

// 1b. Dropped Items: made at the first GM login, after the Party folder.
await gm.waitForFunction(() => game.actors.some((a) => a.type === "pile" && a.getFlag("base-knavery", "droppedItems") === true),
  null, { timeout: 20000 }).catch(() => {});
const pile = await gm.evaluate(async (sys) => {
  const { findDroppedItems } = await import(`${sys}/dropped.js`);
  const { partyFolder } = await import(`${sys}/party.js`);
  const count = game.actors.filter((a) => a.type === "pile").length;
  const p = findDroppedItems();
  const folder = partyFolder();
  return p ? {
    count, name: p.name, inParty: !!folder && p.folder?.id === folder.id, items: p.items.size,
    owner: p.ownership.default === CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER,
  } : { count };
}, SYS);
ok(pile.count === 1 && pile.name === "Dropped Items" && pile.inParty && pile.owner && pile.items === 0,
  "the first GM login makes one Dropped Items, empty, in the Party folder, Owner for everyone", JSON.stringify(pile));

// 2. A knave the 1e way.
const knave = await writeInPage(gm, async (sys) => {
  const ns = "base-knavery";
  const cg = await import(`${sys}/character-generator.js`);
  const { spellTableName } = await import(`${sys}/compendium.js`);
  const { TABLES } = await import(`${sys}/config.js`);
  const a = await cg.createCharacter({ mode: "random", name: "", owner: null });
  const s = a.system;
  const out = {
    id: a.id, name: a.name, twoWords: /^\S+ \S+$/.test(a.name) && a.name !== game.i18n.localize("KNAVERY.DefaultCharacterName"),
    coins: s.coins, careers: a.items.filter((i) => i.type === "career").length,
    rations: a.items.find((i) => /\brations?\b/i.test(i.name))?.system.quantity ?? 0,
    weapons: a.items.filter((i) => i.type === "weapon").length,
    abilities: Object.fromEntries(Object.entries(s.abilities).map(([k, v]) => [k, v.value])),
    hpMax: s.hp.max, spellTable: spellTableName(), spells1e: TABLES.spells1e,
    // The edition it was built for (2026-12-13), and its sheet's footer label.
    builtFor: a.getFlag(ns, "builtFor") ?? null, wantLabel: game.i18n.localize("KNAVERY.SheetEdition.1e"),
  };
  if (!a.sheet.rendered) a.sheet.render(true);
  for (let i = 0; i < 50 && !a.sheet.element?.querySelector(".knavery-compat-footer"); i++) await new Promise((res) => setTimeout(res, 100));
  out.label = a.sheet.element?.querySelector(".kn-sheet-edition")?.textContent.trim() ?? null;
  await a.sheet.close();
  const combat = await Combat.create({});
  await combat.createEmbeddedDocuments("Combatant", [{ actorId: a.id }]);
  await combat.startCombat();
  out.initiative = combat.getFlag(ns, "groupInitiative")?.how ?? null;
  await combat.delete();
  return out;
}, SYS, { label: "the 1e knave made and checked" });
const abilityValues = Object.values(knave.abilities);
ok(knave.twoWords && knave.coins === 0 && knave.careers === 0 && knave.rations === 2 && knave.weapons >= 1,
  "a random knave: a name from the system's list, no coins, no careers, two rations and a weapon of choice", JSON.stringify(knave));
ok(abilityValues.length === 6 && abilityValues.every((v) => v >= 1 && v <= 6) && knave.hpMax >= 1 && knave.hpMax <= 8,
  "abilities from the lowest of 3d6, first-level HP from 1d8", JSON.stringify({ abilities: knave.abilities, hp: knave.hpMax }));
ok(knave.spellTable === knave.spells1e && knave.initiative === "d6", "Knave 1e's spells and d6 initiative", JSON.stringify({ table: knave.spellTable, initiative: knave.initiative }));
ok(knave.builtFor === "1e" && knave.label === knave.wantLabel, "the knave is stamped as built for Knave 1e, and its sheet's footer reads \"1e sheet\"", JSON.stringify({ builtFor: knave.builtFor, label: knave.label }));

// 3. The book.
const book = await writeInPage(gm, async (sys) => {
  const ns = "base-knavery";
  const FP = foundry.applications.apps.FilePicker.implementation;
  const listing = await FP.browse("data", "knavery-rulebook").catch(() => ({ files: [] }));
  const pdf = (listing.files ?? []).find((f) => /\.pdf$/i.test(f));
  if (!pdf) return { pdf: null };
  await game.settings.set(ns, "rulebook-pdf", decodeURIComponent(pdf));
  const t0 = Date.now();
  const m = await import(`${sys}/rulebook-import.js`);
  const { tables, pages } = await m.readRulebookTables();
  const read = Date.now() - t0;
  // A digest of each table's rows, for 3b.
  const hash = (text) => { let h = 5381; for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
  const digests = Object.fromEntries(tables.map((t) => [t.name, hash(JSON.stringify(t.rows))]));
  const report = await m.writeRulebookTables(tables);
  const sizes = Object.fromEntries(["Careers", "Spells", "Names", "Weather", "Signs"].map((n) => [n, game.tables.getName(n)?.results.size ?? 0]));
  const spellPack = game.packs.get("world.rulebook-spells");
  const spellItems = spellPack ? (await spellPack.getIndex()).size : 0;
  return { pdf, pages, read, ms: Date.now() - t0, tables: tables.length, created: report.created.length, kept: report.kept.length, sizes, spellItems, digests };
}, SYS, { label: "the book's tables built", timeout: 900000 });
ok(book.pdf && book.pages > 50, "the GM's own PDF sits in knavery-rulebook/ and is set as the rulebook", JSON.stringify({ pdf: book.pdf, pages: book.pages }));
ok(book.created >= 40 && book.sizes.Careers === 100 && book.sizes.Spells === 100 && book.sizes.Names >= 100 && book.sizes.Weather === 11,
  "the book's tables are built: Careers and Spells with 100 rows, Names, Weather", JSON.stringify({ created: book.created, kept: book.kept, sizes: book.sizes, ms: book.ms }));
ok(book.spellItems >= 100, "a spellbook and a scroll per spell in the world's compendium", String(book.spellItems));

// 3b. Every PDF in the folder reads as the same book.
const editions = await writeInPage(gm, async ([sys, first, digests]) => {
  const FP = foundry.applications.apps.FilePicker.implementation;
  const m = await import(`${sys}/rulebook-import.js`);
  const r = await import(`${sys}/rulebook.js`);
  const listing = await FP.browse("data", "knavery-rulebook").catch(() => ({ files: [] }));
  const hash = (text) => { let h = 5381; for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
  const out = [];
  for (const file of (listing.files ?? []).filter((f) => /\.pdf$/i.test(f) && f !== first)) {
    const path = decodeURIComponent(file);
    const t0 = Date.now();
    const { tables, pages } = await m.readRulebookTables({ path });
    const layout = await r.rulebookLayout(path);
    out.push({
      file: path.split("/").pop(), pages, ms: Date.now() - t0,
      pdfPages: layout?.length ? Math.max(...layout.map((p) => p.pdf)) : null, layoutPages: layout?.length ?? null,
      complete: tables.filter((t) => t.rows.length === t.last - t.first + 1 && !t.duplicates.length).length, tables: tables.length,
      differ: tables.filter((t) => hash(JSON.stringify(t.rows)) !== digests[t.name]).map((t) => t.name),
    });
  }
  return out;
}, [SYS, book.pdf, book.digests], { label: "the other PDFs read", timeout: 900000 });
ok(editions.length >= 2, "the other editions are staged beside it (DriveThruRPG's Pages and Spreads)", JSON.stringify(editions.map((e) => e.file)));
for (const e of editions) {
  ok(e.pages === book.pages && e.layoutPages === book.pages && e.complete === e.tables && e.tables === book.tables && !e.differ.length,
    `${e.file} (${e.pdfPages} PDF pages) reads as the same ${book.pages}-page book: every table complete, the same rows`,
    JSON.stringify({ pages: e.pages, layoutPages: e.layoutPages, complete: `${e.complete}/${e.tables}`, differ: e.differ, ms: e.ms }));
}
ok(editions.some((e) => e.pdfPages < e.pages), "one of them is a spreads PDF (two book pages to a PDF page)",
  JSON.stringify(editions.map((e) => [e.file, e.pdfPages, e.pages])));

// 4. The offer.
const offerPromise = writeInPage(gm, async (sys) => (await import(`${sys}/rules.js`)).offerRulesSwitch(), SYS, { label: "the Knave 2e rules offer" });
await gm.waitForSelector('.knavery-rules-switch button[data-action="yes"]', { timeout: 20000 });
await gm.screenshot({ path: `${SHOTS}/fresh-offer.png` });
await gm.locator('.knavery-rules-switch button[data-action="yes"]').click();
const switched = await offerPromise;
const after = await writeInPage(gm, async ([sys, id]) => {
  const ns = "base-knavery";
  const R = await import(`${sys}/rules.js`);
  const cg = await import(`${sys}/character-generator.js`);
  const { spellTableName } = await import(`${sys}/compendium.js`);
  const old = game.actors.get(id);
  const b = await cg.createCharacter({ mode: "random", name: "", owner: null });
  const out = {
    rules: R.currentRules(), stamp: game.settings.get(ns, "rules-stamp"), spellTable: spellTableName(),
    old: { coins: old.system.coins, careers: old.items.filter((i) => i.type === "career").length, items: old.items.size,
      abilities: Object.fromEntries(Object.entries(old.system.abilities).map(([k, v]) => [k, v.value])) },
    fresh: { coins: b.system.coins, careers: b.items.filter((i) => i.type === "career").length, name: b.name },
    initiative: game.settings.get(ns, "initiative-rule"), advantage: game.settings.get(ns, "advantage-mode"),
  };
  await b.delete();
  return out;
}, [SYS, knave.id], { label: "the 2e knave made after the switch" });
ok(switched === true && after.rules === "2e" && after.stamp === "1e" && after.initiative === "2e-leaders" && after.advantage === "raw",
  "Yes to the offer: the world plays Knave 2e (leaders' initiative, ±5 advantage); the stamp stays 1e", JSON.stringify({ switched, rules: after.rules, stamp: after.stamp, initiative: after.initiative, advantage: after.advantage }));
ok(after.old.coins === 0 && after.old.careers === 0 && JSON.stringify(after.old.abilities) === JSON.stringify(knave.abilities),
  "the knave made under 1e is untouched by the switch", JSON.stringify(after.old));
ok(after.fresh.careers === 2 && after.fresh.coins > 0 && after.spellTable === "Spells",
  "a knave made now gets two careers and coins, and the book's Spells table has taken over", JSON.stringify({ fresh: after.fresh, spellTable: after.spellTable }));

// 4b. Career items become the shop's items (user, 2026-12-20). The careers built from the book whose items read as a
// count of candles or arrows, or as a length, are granted to a probe knave. The report holds only counts and the
// shop's own item names: never a career's name or any other row text from the book.
const careerItems = await writeInPage(gm, async (sys) => {
  const ns = "base-knavery";
  const G = await import(`${sys}/character-generator.js`);
  const keys = await import(`${sys}/keys.js`);
  const AD = await import(`${sys}/documents/actor.js`);
  const { plainText, realResults, resultText } = await import(`${sys}/compendium.js`);
  // Before this change there was no parser to call: the check fails, the probe does not throw.
  if (typeof G.countedName !== "function" || typeof G.measuredName !== "function" || typeof keys.kindOfWords !== "function") return { helpers: false };
  const careers = [];
  for (const r of realResults(game.tables.getName("Careers"))) careers.push(await G.careerFromResult(r, plainText(resultText(r))));
  const entries = (c) => (c.system?.startingItems ?? []).map(String);
  const kindOf = (e) => { const c = G.countedName(e); return c ? keys.kindOfWords(c.name) : null; };
  const candle = careers.filter((c) => entries(c).some((e) => kindOf(e) === "candle"));
  const arrows = careers.filter((c) => entries(c).some((e) => kindOf(e) === "arrows"));
  const length = careers.filter((c) => entries(c).some((e) => !G.countedName(e) && G.measuredName(e)));
  const knave = await Actor.create({ name: "Probe Fresh Careers", type: "character", system: { level: 1, generationEnabled: true, hp: { value: 4, max: 4 } } });
  const rows = [];
  try {
    for (const career of new Set([candle[0], arrows[0], length[0]].filter(Boolean))) {
      const made = await G.addCareer(knave, career, { grantItems: true, knNoLog: true });
      rows.push(...knave.items.filter((i) => i.getFlag(ns, "fromCareer") === made.id));
    }
    // Only the shop's own items leave the page.
    const shop = (want) => rows.filter((i) => want.includes(keys.docKey(i))).map((i) => ({ name: i.name, qty: i.system.quantity, slots: AD.slotsForItem(i) }));
    return {
      helpers: true, careers: careers.length, counts: { candle: candle.length, arrows: arrows.length, length: length.length },
      candles: shop(["candles"]), arrows: shop(["arrows"]),
      lengths: shop(["rope-50", "pole-10", "rope-50-ft", "pole-10-ft", "chain-10-ft", "twine-300-ft"]),
    };
  } finally {
    await knave.delete();
  }
}, SYS, { label: "the careers' items granted" });
const ci = careerItems ?? {};
ok(ci.helpers && ci.counts?.candle >= 1 && ci.counts.arrows >= 1 && ci.candles?.length >= 1 && ci.candles.every((i) => i.name === "Candles" && i.qty === 10 && i.slots === 1)
  && ci.arrows?.length >= 1 && ci.arrows.every((i) => i.name === "Arrows" && i.qty === 20 && i.slots === 1),
  "the book's careers give candles and arrows as the shop's stacks: Candles ×10 and Arrows ×20, one slot each", JSON.stringify(ci));
ok(ci.helpers && ci.counts?.length >= 1 && ci.lengths?.length >= 1 && ci.lengths.every((i) => i.qty === 1 && i.slots === 1),
  "a career's length gives the shop's item of that length", JSON.stringify({ counts: ci.counts, lengths: ci.lengths }));

// 5. A rebuild keeps the GM's edit.
const rebuild = await writeInPage(gm, async (sys) => {
  const m = await import(`${sys}/rulebook-import.js`);
  const weather = game.tables.getName("Weather");
  const row = weather.results.contents[1];
  await weather.updateEmbeddedDocuments("TableResult", [{ _id: row.id, name: "Probe edit", description: "Probe edit" }]);
  const { tables } = await m.readRulebookTables();
  const report = await m.writeRulebookTables(tables);
  const kept = game.tables.getName("Weather").results.contents[1];
  return { kept: report.kept.includes("Weather"), replaced: report.replaced.includes("Signs"), edit: kept.name === "Probe edit" || kept.description === "Probe edit", status: m.tableStatus("Weather") };
}, SYS, { label: "the tables rebuilt", timeout: 900000 });
ok(rebuild.kept && rebuild.replaced && rebuild.edit, "a rebuild keeps the table the GM edited and replaces an untouched one", JSON.stringify(rebuild));

// Cleanup: the probe's knave; the tables stay (the box returns to pristine before the next run).
await writeInPage(gm, async (id) => { await game.actors.get(id)?.delete(); }, knave.id, { label: "the probe's knave deleted" });
const real = errors.flat().filter((e) => !/favicon|DEPRECATED/i.test(e));
ok(real.length === 0, "no console errors", `\n    ${real.join("\n    ")}`);
await browser.close();
console.log(failures ? `\n${failures} failed.` : "\nall passed.");
process.exit(failures ? 1 : 0);
