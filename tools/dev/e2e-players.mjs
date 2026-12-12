#!/usr/bin/env node
/**
 * Multi-user probe: the GM and two players (Alice, Bob) in three browsers.
 *
 *   FOUNDRY_URL=http://<your-foundry-host>:30000 node tools/dev/e2e-players.mjs
 *
 *   1. GM asks Alice for a save with a reason; Alice's client prompts with
 *      the reason and a locked difficulty; the result lands on the dashboard.
 *   2. Alice gives an item to Bob's character; Bob accepts on the chat card.
 *   3. Alice edits her sheet by hand; the change-log card reaches the GM.
 *   4. Alice prints her sheet (a new window opens).
 *   5. Alice (no actor-create permission) creates a character through the GM.
 *   6. The GM's rulebook: Alice cannot open it until the GM lets players read
 *      it; then the GM's "show this page" opens it on Alice's client.
 *   7. Show to all, under a sheet's portrait: the GM's monster reaches both
 *      players without its name; Alice's own portrait reaches the GM and Bob;
 *      a forged message from Bob reaches nobody; a blank portrait has no link.
 */
import path from "node:path";
import fs from "node:fs";
import { chromium } from "playwright";
import {
  SHOTS, VIEWPORT, joinAs, joinAsGM, useProbeRulebook, waitForRulebook, watchErrors, watchdog,
} from "./lib.mjs";

const OUT = SHOTS;
fs.mkdirSync(OUT, { recursive: true });
let failures = 0;
const ok = (cond, label, extra = "") => {
  if (cond) console.log(`  ok    ${label}`);
  else { failures++; console.error(`  FAIL  ${label} ${extra}`); }
};

const browser = await chromium.launch();
watchdog(300000, "e2e-players", () => browser.close());
const ctx = () => browser.newContext({ viewport: VIEWPORT });
const gm = await (await ctx()).newPage();
const alice = await (await ctx()).newPage();
const bob = await (await ctx()).newPage();
const errors = [...[gm, alice, bob].map(watchErrors)];

await joinAsGM(gm);
const ids = await gm.evaluate(async () => {
  for (const a of game.actors.filter((x) => x.name.startsWith("Probe"))) await a.delete();
  const A = game.users.getName("Alice"); const B = game.users.getName("Bob");
  const O = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
  const a = await Actor.create({ name: "Probe Alice PC", type: "character", ownership: { default: 0, [A.id]: O }, system: { coins: 100, hp: { value: 4, max: 4 } } });
  const b = await Actor.create({ name: "Probe Bob PC", type: "character", ownership: { default: 0, [B.id]: O } });
  const [lamp] = await a.createEmbeddedDocuments("Item", [{ name: "Probe Lantern", type: "item", system: { slots: 1, cost: 20 } }]);
  for (const m of game.messages.contents.slice(-50)) if (m.speaker?.alias === "Probe") await m.delete();
  return { a: a.id, b: b.id, lamp: lamp.id };
});
await joinAs(alice, "Alice");
await joinAs(bob, "Bob");

// 1. Roll request with a reason.
await gm.evaluate(() => game.knavery.openDashboard());
await gm.waitForSelector("#knavery-gm-dashboard .dash-pc", { timeout: 10000 });
await gm.locator(`#knavery-gm-dashboard input[name="pc"][value="${ids.a}"]`).check();
await gm.locator('#knavery-gm-dashboard select[name="check"]').selectOption("save:poison");
await gm.locator('#knavery-gm-dashboard input[name="difficulty"]').fill("7");
await gm.locator('#knavery-gm-dashboard input[name="reason"]').fill("The dart was poisoned");
await gm.locator('#knavery-gm-dashboard button[data-action="sendRequest"]').click();
await alice.waitForSelector(".knavery-roll-prompt", { timeout: 15000 });
const prompt = await alice.evaluate(() => {
  const el = document.querySelector(".knavery-roll-prompt");
  return { reason: el.querySelector(".roll-reason")?.textContent.trim(), diff: el.querySelector('input[name="difficulty"]')?.value, locked: el.querySelector('input[name="difficulty"]')?.readOnly };
});
ok(prompt.reason?.includes("The dart was poisoned"), "Alice's prompt shows the GM's reason", JSON.stringify(prompt));
ok(prompt.diff === "7" && prompt.locked, "the GM's difficulty is preset and locked", JSON.stringify(prompt));
await alice.locator(".knavery-roll-prompt").screenshot({ path: path.join(OUT, "request-prompt.png") });
await alice.locator('.knavery-roll-prompt button[data-action="normal"]').click();
await gm.waitForSelector("#knavery-gm-dashboard .request li.state-success, #knavery-gm-dashboard .request li.state-failure", { timeout: 15000 });
ok(true, "the result came back to the dashboard");
await gm.locator("#knavery-gm-dashboard").screenshot({ path: path.join(OUT, "dashboard-results.png") });
// 1b. A request to everyone with the edge set: All ticks every character; each player gets only the GM's edge.
await gm.locator('#knavery-gm-dashboard .dash-select-all').click();
const ticked = await gm.evaluate(([a, b]) => [a, b].every((x) => document.querySelector(`#knavery-gm-dashboard input[name="pc"][value="${x}"]`)?.checked), [ids.a, ids.b]);
await gm.locator('#knavery-gm-dashboard select[name="check"]').selectOption("ability:STR");
await gm.locator('#knavery-gm-dashboard select[name="edge"]').selectOption("advantage");
await gm.locator('#knavery-gm-dashboard input[name="difficulty"]').fill("3");
await gm.locator('#knavery-gm-dashboard input[name="reason"]').fill("Probe: lift the portcullis");
await gm.locator('#knavery-gm-dashboard button[data-action="sendRequest"]').click();
const edgeSide = async (page) => {
  await page.waitForSelector(".knavery-roll-prompt .roll-locked-edge", { timeout: 15000 });
  return page.evaluate(() => {
    const el = document.querySelector(".knavery-roll-prompt");
    return { buttons: [...el.querySelectorAll("footer button")].map((b) => b.dataset.action).join(), note: el.querySelector(".roll-locked-edge")?.textContent.trim(),
      diff: el.querySelector('input[name="difficulty"]')?.value };
  });
};
const ae = await edgeSide(alice);
const be = await edgeSide(bob);
ok(ticked && ae.buttons === "advantage" && be.buttons === "advantage" && ae.note === "The GM set this roll: Advantage." && ae.diff === "3",
  "All ticks every character, and a request with Advantage set leaves each player only that button", JSON.stringify({ ticked, ae, be }));
await alice.locator('.knavery-roll-prompt button[data-action="advantage"]').click();
await bob.locator('.knavery-roll-prompt button[data-action="advantage"]').click();
await gm.waitForFunction(() => document.querySelectorAll("#knavery-gm-dashboard .request:first-child li.state-success, #knavery-gm-dashboard .request:first-child li.state-failure").length === 2, null, { timeout: 15000 });
const edgeCards = await gm.evaluate(([a, b]) => {
  const msgs = game.messages.contents.slice(-6).filter((m) => m.getFlag("base-knavery", "check")?.target === 14);
  return { n: msgs.length, edge: msgs.every((m) => /Advantage/.test(m.content)), who: msgs.map((m) => m.speaker.actor).sort().join() === [a, b].sort().join(),
    head: document.querySelector("#knavery-gm-dashboard .request:first-child .request-head")?.textContent.replace(/\s+/g, " ").trim() };
}, [ids.a, ids.b]);
ok(edgeCards.n === 2 && edgeCards.edge && edgeCards.who && /vs 14, Advantage/.test(edgeCards.head ?? ""),
  "both roll with Advantage against 14 (difficulty 3), and the results list says so", JSON.stringify(edgeCards));
await gm.evaluate(() => foundry.applications.instances.get("knavery-gm-dashboard")?.close());

// 2. Alice gives the lantern to Bob's character; Bob accepts.
await alice.evaluate((id) => game.actors.get(id).sheet.render(true), ids.a);
// The sheet opens on the Knave page; the item list is on the rail's Inventory page.
await alice.waitForSelector('.knavery.sheet.actor nav.knavery-tab-rail button[data-tab="inventory"]', { timeout: 15000 });
await alice.locator('.knavery.sheet.actor nav.knavery-tab-rail button[data-tab="inventory"]').click();
await alice.waitForSelector(".knavery.sheet.actor .item-give", { timeout: 15000 });
await alice.locator(".knavery.sheet.actor .item-give").first().click();
await alice.waitForSelector('input[name="offerTarget"]', { timeout: 10000 });
await alice.locator(`input[name="offerTarget"][value="Actor.${ids.b}"]`).check();
await alice.locator('button[data-action="offer"]').click();
await bob.waitForFunction(() => [...document.querySelectorAll(".knavery-offer-actions button")].length > 0, null, { timeout: 15000 });
await bob.locator(".knavery-offer-actions button").first().click();
await gm.waitForFunction(([a, b]) => game.actors.get(b).items.getName("Probe Lantern") && !game.actors.get(a).items.getName("Probe Lantern"), [ids.a, ids.b], { timeout: 15000 });
ok(true, "the lantern moved from Alice's character to Bob's");

// 3. Change log: Alice edits her coins by hand.
const beforeLogs = await gm.evaluate(() => game.messages.filter((m) => m.getFlag("base-knavery", "changeLog")).length);
await alice.locator('.knavery.sheet.actor nav.knavery-tab-rail button[data-tab="knave"]').click();
await alice.locator('.knavery.sheet.actor input[name="system.coins"]').fill("250");
await alice.locator('.knavery.sheet.actor input[name="system.coins"]').press("Tab");
await gm.waitForFunction((n) => game.messages.filter((m) => m.getFlag("base-knavery", "changeLog")).length > n, beforeLogs, { timeout: 15000 });
const log = await gm.evaluate(() => {
  const m = game.messages.filter((x) => x.getFlag("base-knavery", "changeLog")).at(-1);
  return { entries: m.getFlag("base-knavery", "changeLog").entries, whisper: m.whisper.length };
});
ok(log.entries.some((e) => e.p === "system.coins" && e.to === 250), "the change log records 100 → 250 coins", JSON.stringify(log));

// 4. Print.
const [popup] = await Promise.all([
  alice.context().waitForEvent("page", { timeout: 15000 }),
  alice.locator('.knavery.sheet.actor .window-header button[data-action="printSheet"]').click(),
]);
await popup.waitForLoadState("domcontentloaded");
await popup.waitForFunction(() => document.querySelector("h1")?.textContent.includes("Probe Alice PC"), null, { timeout: 15000 });
ok(true, "print opens a page with the character");
await popup.close();

// 5. Player creation through the GM.
const canCreate = await alice.evaluate(() => game.user.can("ACTOR_CREATE"));
alice.evaluate(() => { game.knavery.createCharacterInteractive(); });
await alice.waitForSelector(".knavery-create", { timeout: 10000 });
await alice.locator('.knavery-create input[name="name"]').fill("Probe Relay");
// The dice decide unless the player ticks this (2026-11-14).
await alice.locator('.knavery-create input[name="place"]').check();
await alice.locator('.knavery-create button[data-action="random"]').click();
// Random creation first asks where the 3 ability points go: STR 2, INT 1.
await alice.waitForSelector(".knavery-points .kn-points-row", { timeout: 10000 });
const step = (k, d) => alice.locator(`.knavery-points .kn-points-row[data-ability="${k}"] [data-delta="${d}"]`).click();
const assignOff = await alice.locator('.knavery-points button[data-action="assign"]').isDisabled();
await step("STR", 1); await step("STR", 1); await step("INT", 1);
const plusOff = await alice.locator('.knavery-points .kn-points-row[data-ability="DEX"] [data-delta="1"]').isDisabled();
ok(assignOff && plusOff, "the points window allows exactly 3 points, Assign only once all are placed", JSON.stringify({ assignOff, plusOff }));
await alice.locator('.knavery-points button[data-action="assign"]').click();
await gm.waitForFunction(() => game.actors.getName("Probe Relay"), null, { timeout: 30000 });
await gm.waitForFunction(() => game.actors.getName("Probe Relay")?.items.size > 0, null, { timeout: 30000 }).catch(() => {});
const relay = await gm.evaluate(() => {
  const a = game.actors.getName("Probe Relay");
  const s = a._source.system;
  return {
    owner: a.testUserPermission(game.users.getName("Alice"), "OWNER"), level: a.system.level,
    str: s.abilities.STR.value, int: s.abilities.INT.value,
    rest: ["DEX", "CON", "WIS", "CHA"].reduce((n, k) => n + s.abilities[k].value, 0),
  };
});
ok(!canCreate && relay.owner, "Alice (no create permission) got a character created by the GM", JSON.stringify({ canCreate, relay }));
ok(relay.level > 1 || (relay.str === 2 && relay.int === 1 && relay.rest === 0), "the GM built it from Alice's placed points", JSON.stringify(relay));

// 6. The rulebook: closed to players, then shown to them by the GM.
await useProbeRulebook(gm, { forPlayers: false });
await alice.waitForFunction(() => game.settings.get("base-knavery", "rulebook-pdf") !== "", null, { timeout: 10000 });
const closed = await alice.evaluate(() => game.knavery.openRulebook() === null);
ok(closed, "Alice cannot open the rulebook while players may not read it");
await gm.evaluate(() => game.settings.set("base-knavery", "rulebook-for-players", true));
await alice.waitForFunction(() => game.settings.get("base-knavery", "rulebook-for-players"), null, { timeout: 10000 });
await gm.evaluate(() => game.knavery.showRulebookPage(1));
await waitForRulebook(alice);
ok(true, "the GM's \"show this page\" opens the rulebook on Alice's client");
await alice.locator("#knavery-rulebook").screenshot({ path: path.join(OUT, "rulebook-shown.png") });
await alice.evaluate(() => foundry.applications.instances.get("knavery-rulebook")?.close());

// 7. Show to all: the link under a sheet's portrait puts it on every other user's screen (2026-12-12).
const popouts = (page) => page.evaluate(() => [...foundry.applications.instances.values()]
  .filter((a) => a instanceof foundry.applications.apps.ImagePopout && a.rendered)
  .map((a) => ({ src: a.options.src, title: a.options.window.title ?? "" })));
const closePopouts = (page) => page.evaluate(() => Promise.all([...foundry.applications.instances.values()]
  .filter((a) => a instanceof foundry.applications.apps.ImagePopout).map((a) => a.close())));
const waitPopout = (page, src) => page.waitForFunction((s) => [...foundry.applications.instances.values()]
  .some((a) => a instanceof foundry.applications.apps.ImagePopout && a.rendered && a.options.src === s), src, { timeout: 15000 });
const openSheet = async (page, id) => {
  const sheetId = await page.evaluate(async (x) => { const s = game.actors.get(x).sheet; await s.render({ force: true }); return s.id; }, id);
  await page.waitForSelector(`[id="${sheetId}"] .knavery-head`, { timeout: 15000 });
  return `[id="${sheetId}"]`;
};
const SKULL = "icons/svg/skull.svg";
const ALICE_IMG = "systems/base-knavery/art/jon-aspeheim/portraits/dwarf_02.webp";
const monsterId = await gm.evaluate(async (img) => (await Actor.create({
  name: "Probe Portrait Monster", type: "npc", img, ownership: { default: 0 }, system: { role: "monster" },
})).id, SKULL);
const monsterSheet = await openSheet(gm, monsterId);
const place = await gm.evaluate((sel) => {
  const root = document.querySelector(sel);
  const img = root.querySelector(".portrait-wrap .portrait")?.getBoundingClientRect();
  const link = root.querySelector('.portrait-show[data-action="showPortrait"]')?.getBoundingClientRect();
  return img && link ? { under: link.top >= img.bottom - 1, inside: link.left >= img.left - 1 && link.right <= img.right + 1, text: root.querySelector(".portrait-show").textContent.trim() } : null;
}, monsterSheet);
ok(place?.under && place?.inside && place?.text === "Show to all", "the GM's monster sheet has Show to all under its portrait", JSON.stringify(place));
await gm.locator(`${monsterSheet} [data-action="showPortrait"]`).click();
await waitPopout(alice, SKULL);
await waitPopout(bob, SKULL);
await gm.locator(`${monsterSheet} [data-action="showPortrait"]`).click();
await gm.waitForTimeout(2000);
const [mA, mB, mG] = [await popouts(alice), await popouts(bob), await popouts(gm)];
ok(mA.length === 1 && mB.length === 1 && mA[0].title === "" && mB[0].title === "",
  "the GM's Show to all puts the monster on Alice's and Bob's screens without its name, once after two clicks", JSON.stringify({ mA, mB }));
ok(mG.length === 0, "the GM, who clicked, gets no picture", JSON.stringify(mG));
await alice.locator(".image-popout").screenshot({ path: path.join(OUT, "portrait-shown.png") }).catch(() => {});
await Promise.all([alice, bob, gm].map(closePopouts));
await gm.evaluate((id) => game.actors.get(id).sheet.close(), monsterId);

const aliceSheet = await openSheet(alice, ids.a);
await alice.evaluate(([id, img]) => game.actors.get(id).update({ img }), [ids.a, ALICE_IMG]);
await alice.waitForSelector(`${aliceSheet} [data-action="showPortrait"]`, { timeout: 15000 });
await alice.locator(`${aliceSheet} [data-action="showPortrait"]`).click();
await waitPopout(gm, ALICE_IMG);
await waitPopout(bob, ALICE_IMG);
await alice.waitForTimeout(1000);
const [aG, aB, aA] = [await popouts(gm), await popouts(bob), await popouts(alice)];
ok(aG[0]?.title === "Probe Alice PC" && aB.length === 1 && aA.length === 0,
  "Alice's Show to all on her own character reaches the GM (with the name) and Bob, not herself", JSON.stringify({ aG, aB, aA }));
await Promise.all([alice, bob, gm].map(closePopouts));

await bob.evaluate((uuid) => {
  game.socket.emit("system.base-knavery", { action: "showPortrait", uuid, img: "icons/svg/eye.svg", name: "Forged" });
  game.socket.emit("system.base-knavery", { action: "showPortrait", uuid: "Actor.noSuchActor00000", img: "icons/svg/eye.svg", name: "Forged" });
}, `Actor.${ids.a}`);
await gm.waitForTimeout(2000);
const [fG, fA] = [await popouts(gm), await popouts(alice)];
ok(fG.length === 0 && fA.length === 0, "a Show to all Bob forges for Alice's character, or for no actor, reaches nobody", JSON.stringify({ fG, fA }));
const bobSheet = await openSheet(bob, ids.b);
const blank = await bob.evaluate((sel) => document.querySelectorAll(`${sel} [data-action="showPortrait"]`).length, bobSheet);
ok(blank === 0, "Bob's character, still on the blank portrait, has no Show to all", String(blank));
await bob.evaluate((id) => game.actors.get(id).sheet.close(), ids.b);

// Cleanup.
await gm.evaluate(async () => {
  for (const a of game.actors.filter((x) => x.name.startsWith("Probe"))) await a.delete();
  await game.settings.set("base-knavery", "rulebook-pdf", "");
  await game.settings.set("base-knavery", "rulebook-for-players", false);
  await game.settings.set("base-knavery", "rulebook-page-offset", 6);
});
const real = errors.flat().filter((e) => !/favicon|DEPRECATED/i.test(e));
ok(real.length === 0, "no console errors", `\n    ${real.join("\n    ")}`);
await browser.close();
console.log(failures ? `\n${failures} failed.` : "\nall passed.");
process.exit(failures ? 1 : 0);
