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
 *   7. Show to all, under a sheet's portrait: it asks first, Hide the name
 *      ticked; the GM's monster reaches both players without its name, and
 *      with it once unticked; Cancel shows nothing; Alice's own portrait
 *      reaches the GM and Bob, nameless; a forged message from Bob reaches
 *      nobody; a blank portrait has no link. Title bars: "NPC:", "PC:" and
 *      the player's name.
 *   8. The Party folder and its Party page (a hireling dragged in, a knave
 *      moved out and back); new characters Friendly, Observer, filed in the
 *      folder, out of Char Gen Mode; Bob reads Alice's sheet but cannot roll
 *      from it; a lit torch hangs a flame on the rail; the GM's one starting
 *      level reaches a player's Create Character.
 *   9. Post to chat (1.0.0): Bob opens a row of Alice's sheet and finds no
 *      link; the action or the call forged for her item posts nothing; the
 *      card Alice posts reaches Bob without its secret text.
 *  10. Relic blessings (1.0.0): Alice, at CHA 1, switches one relic's
 *      blessing on from her own sheet and is refused the second, with a
 *      warning naming CHA; the change log records her switch; Bob reads the
 *      Blessed tag on her sheet but gets no switch.
 *  11. Animals and vehicles (1.0.0): Alice buys a mule from her own client;
 *      one animal is made, its sheet opens for her, she owns it and Bob
 *      observes it; she drags a ration onto it; Bob's forged Lead out for a
 *      cart on her knave makes nothing, and hers then makes it.
 *  12. Animals and vehicles, offers (1.0.0): Bob's Give window lists Alice's
 *      mule under "Animals and vehicles"; his drop on it becomes an offer,
 *      Alice accepts from her client, and the item lands on the mule.
 *  13. Ammo (1.0.0): Alice's bow shot from her own client spends one of her
 *      arrows and its card says how many are left; Bob calling the attack or
 *      the API for her knave opens no window, posts nothing, spends nothing.
 *  14. Animals and vehicles, handed over (1.0.0): the GM sets Alice's mule
 *      to belong to Bob's knave; Bob owns it, loads a ration onto it from
 *      his own client, and his rest, with no ration on his knave, eats it
 *      from the mule, the rest card naming the mule.
 *  15. Animals and vehicles, the GM's fields (user ruling 2026-12-13): Alice's
 *      writes to her mule's slots, crew, speed and role change nothing (her HP
 *      beside them land); her mule sheet shows those four disabled, its name
 *      not; the GM's write goes through; on her hireling the Role select offers
 *      no Animal or vehicle and her change of its role to one is dropped.
 *  15b. A mule waiting for its Lead out: Alice's write to the row's Capacity,
 *      Crew and Speed changes nothing (its name beside them lands); its item
 *      sheet shows those three disabled to her; the GM's write goes through.
 *  16. Dropped Items (user, 2026-12-20): the world's pile, in the Party folder,
 *      everyone's; Alice's Drop puts her dagger on it, unequipped, under the
 *      active scene, with a public line and no change-log card; Bob sees it
 *      under the scene, takes it onto his knave, has no Delete, reads its
 *      sheet only, and cannot rename or delete the pile; a drop with no active
 *      scene lands under "No scene"; the GM's Delete removes it.
 *  17. The GM sends the Defend window (user, 2026-12-20): from the Requests
 *      page (Defend roll, the goblin, Attacker has Advantage) Alice's window
 *      opens on the goblin with one button and the reason, and the log takes
 *      her result; from the goblin's Attack window, Let the player defend
 *      sends her a window locked to its spear with the GM's +2 as −2 and no
 *      attack card; unticked, the GM rolls; Bob's forged request opens nothing.
 */
import path from "node:path";
import fs from "node:fs";
import { chromium } from "playwright";
import {
  SHOTS, TIME_SCALE, VIEWPORT, joinAs, joinAsGM, useProbeRulebook, waitForRulebook, watchErrors, watchdog, writeInPage,
} from "./lib.mjs";

const OUT = SHOTS;
/** A wait scaled for a slow box (MB_TIME_SCALE), as the other probes' T(). */
const T = (ms) => ms * TIME_SCALE;
fs.mkdirSync(OUT, { recursive: true });
let failures = 0;
const ok = (cond, label, extra = "") => {
  if (cond) console.log(`  ok    ${label}`);
  else { failures++; console.error(`  FAIL  ${label} ${extra}`); }
};

const browser = await chromium.launch();
watchdog(780000, "e2e-players", () => browser.close());
const ctx = () => browser.newContext({ viewport: VIEWPORT });
const gm = await (await ctx()).newPage();
const alice = await (await ctx()).newPage();
const bob = await (await ctx()).newPage();
const errors = [...[gm, alice, bob].map(watchErrors)];

await joinAsGM(gm);
const ids = await writeInPage(gm, async () => {
  for (const a of game.actors.filter((x) => x.name.startsWith("Probe"))) await a.delete();
  const A = game.users.getName("Alice"); const B = game.users.getName("Bob");
  const O = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
  const a = await Actor.create({ name: "Probe Alice PC", type: "character", ownership: { default: 0, [A.id]: O }, system: { coins: 100, hp: { value: 4, max: 4 } } });
  const b = await Actor.create({ name: "Probe Bob PC", type: "character", ownership: { default: 0, [B.id]: O } });
  const [lamp] = await a.createEmbeddedDocuments("Item", [{ name: "Probe Lantern", type: "item", system: { slots: 1, cost: 20 } }]);
  for (const m of game.messages.contents.slice(-50)) if (m.speaker?.alias === "Probe") await m.delete();
  return { a: a.id, b: b.id, lamp: lamp.id };
}, null, { label: "the probe actors made" });
await joinAs(alice, "Alice");
await joinAs(bob, "Bob");

// 1. Roll request with a reason.
await writeInPage(gm, () => game.knavery.openDashboard("requests"), null, { label: "the dashboard opened on Requests" });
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
await writeInPage(gm, () => foundry.applications.instances.get("knavery-gm-dashboard")?.close(), null, { label: "the dashboard closed" });

// 2. Alice gives the lantern to Bob's character; Bob accepts.
await writeInPage(alice, (id) => game.actors.get(id).sheet.render(true), ids.a, { label: "Alice's sheet opened" });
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

// 5. Player creation through the GM: the one-window builder (2026-12-22), the 3 points placed by hand.
const canCreate = await alice.evaluate(() => game.user.can("ACTOR_CREATE"));
alice.evaluate(() => { game.knavery.createCharacterInteractive(); });
await alice.waitForSelector('.knavery-create-chooser button[data-action="builder"]', { timeout: 15000 });
await alice.locator('.knavery-create-chooser button[data-action="builder"]').click();
await alice.waitForSelector(".knavery-builder .kn-builder-foot", { timeout: 15000 });
await alice.locator('.knavery-builder input[name="first-name"]').fill("Probe");
await alice.locator('.knavery-builder input[name="last-name"]').fill("Relay");
// The dice decide unless the player ticks this (2026-11-14); ticked, the steppers place the points: STR 2, INT 1.
await alice.locator('.knavery-builder input[name="place"]').check();
await alice.waitForSelector(".knavery-builder .kn-points-row", { timeout: 10000 });
const step = (k, d) => alice.locator(`.knavery-builder .kn-points-row[data-ability="${k}"] [data-delta="${d}"]`).click();
await step("STR", 1); await step("STR", 1); await step("INT", 1);
await alice.waitForFunction(() => {
  const row = document.querySelector('.knavery-builder .kn-points-row[data-ability="INT"]');
  return row && row.querySelector("input").value === "1";
}, null, { timeout: 10000 });
const plusOff = await alice.locator('.knavery-builder .kn-points-row[data-ability="DEX"] [data-delta="1"]').isDisabled();
ok(plusOff, "the abilities section allows exactly 3 placed points", JSON.stringify({ plusOff }));
await alice.locator('.knavery-builder button[data-action="create"]').click();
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
await writeInPage(gm, () => game.settings.set("base-knavery", "rulebook-for-players", true), null, { label: "the rulebook opened to players" });
await alice.waitForFunction(() => game.settings.get("base-knavery", "rulebook-for-players"), null, { timeout: 10000 });
await gm.evaluate(() => game.knavery.showRulebookPage(1));
await waitForRulebook(alice);
ok(true, "the GM's \"show this page\" opens the rulebook on Alice's client");
await alice.locator("#knavery-rulebook").screenshot({ path: path.join(OUT, "rulebook-shown.png") });
await writeInPage(alice, () => foundry.applications.instances.get("knavery-rulebook")?.close(), null, { label: "the rulebook closed" });

// 7. Show to all: the link under a sheet's portrait puts it on every other user's screen (2026-12-12).
const popouts = (page) => page.evaluate(() => [...foundry.applications.instances.values()]
  .filter((a) => a instanceof foundry.applications.apps.ImagePopout && a.rendered)
  .map((a) => ({ src: a.options.src, title: a.options.window.title ?? "" })));
const closePopouts = (page) => writeInPage(page, () => Promise.all([...foundry.applications.instances.values()]
  .filter((a) => a instanceof foundry.applications.apps.ImagePopout).map((a) => a.close())), null, { label: "the picture windows closed" });
const waitPopout = (page, src) => page.waitForFunction((s) => [...foundry.applications.instances.values()]
  .some((a) => a instanceof foundry.applications.apps.ImagePopout && a.rendered && a.options.src === s), src, { timeout: 15000 });
const openSheet = async (page, id) => {
  const sheetId = await writeInPage(page, async (x) => { const s = game.actors.get(x).sheet; await s.render({ force: true }); return s.id; }, id, { label: "the sheet opened" });
  // The sheet keeps the page it was last on (the lit-torch step leaves Alice's on Inventory), so the Knave page's
  // head may be rendered but hidden: wait for the window, and for the head to exist.
  await page.waitForSelector(`[id="${sheetId}"]`, { state: "visible", timeout: T(15000) });
  await page.waitForSelector(`[id="${sheetId}"] .knavery-head`, { state: "attached", timeout: T(15000) });
  return `[id="${sheetId}"]`;
};
const SKULL = "icons/svg/skull.svg";
// Show to all asks first (2026-12-20): a yes/no with Hide the name, ticked. Answered here as told; what it showed back.
const ASK = ".application.kn-show-ask";
const askShow = async (page, sheet, { reveal = false, cancel = false, shot = null } = {}) => {
  await page.locator(`${sheet} [data-action="showPortrait"]`).click();
  await page.waitForSelector(`${ASK} input[name="hideName"]`, { state: "visible", timeout: T(10000) });
  const seen = await page.evaluate((d) => ({
    hide: document.querySelector(`${d} input[name="hideName"]`)?.checked ?? null,
    question: document.querySelector(`${d} .kn-show-question`)?.textContent.trim() ?? "",
  }), ASK);
  if (shot) await page.locator(ASK).screenshot({ path: path.join(OUT, shot) }).catch(() => {});
  if (reveal) await page.locator(`${ASK} input[name="hideName"]`).uncheck();
  await page.locator(`${ASK} button[data-action="${cancel ? "cancel" : "show"}"]`).click();
  await page.waitForSelector(ASK, { state: "detached", timeout: T(10000) });
  return seen;
};
const waitTitled = (page, src, title) => page.waitForFunction(([s, t]) => [...foundry.applications.instances.values()]
  .some((a) => a instanceof foundry.applications.apps.ImagePopout && a.rendered && a.options.src === s && a.options.window.title === t),
[src, title], { timeout: T(15000) });
const ALICE_IMG = "systems/base-knavery/art/jon-aspeheim/portraits/dwarf_02.webp";
const monsterId = await writeInPage(gm, async (img) => (await Actor.create({
  name: "Probe Portrait Monster", type: "npc", img, ownership: { default: 0 }, system: { role: "monster" },
})).id, SKULL, { label: "the portrait monster made" });
const monsterSheet = await openSheet(gm, monsterId);
const place = await gm.evaluate((sel) => {
  const root = document.querySelector(sel);
  const img = root.querySelector(".portrait-wrap .portrait")?.getBoundingClientRect();
  const link = root.querySelector('.portrait-show[data-action="showPortrait"]')?.getBoundingClientRect();
  return img && link ? { under: link.top >= img.bottom - 1, inside: link.left >= img.left - 1 && link.right <= img.right + 1, text: root.querySelector(".portrait-show").textContent.trim() } : null;
}, monsterSheet);
ok(place?.under && place?.inside && place?.text === "Show to all", "the GM's monster sheet has Show to all under its portrait", JSON.stringify(place));
const npcTitle = await gm.evaluate((sel) => document.querySelector(`${sel} .window-title`)?.textContent.trim() ?? "", monsterSheet);
ok(npcTitle === "NPC: Probe Portrait Monster", "the monster's sheet is titled NPC: and its name", npcTitle);
const ask1 = await askShow(gm, monsterSheet, { shot: "portrait-ask.png" });
ok(ask1.hide === true && /Probe Portrait Monster/.test(ask1.question),
  "the GM's Show to all asks first, naming the monster, with Hide the name ticked", JSON.stringify(ask1));
await waitPopout(alice, SKULL);
await waitPopout(bob, SKULL);
await askShow(gm, monsterSheet);
await gm.waitForTimeout(T(2000));
const [mA, mB, mG] = [await popouts(alice), await popouts(bob), await popouts(gm)];
ok(mA.length === 1 && mB.length === 1 && mA[0].title === "" && mB[0].title === "",
  "the GM's Show to all puts the monster on Alice's and Bob's screens without its name, once after two shows", JSON.stringify({ mA, mB }));
ok(mG.length === 0, "the GM, who clicked, gets no picture", JSON.stringify(mG));
await alice.locator(".image-popout").screenshot({ path: path.join(OUT, "portrait-shown.png") }).catch(() => {});
// Hide the name unticked: the open pictures open again, named.
await askShow(gm, monsterSheet, { reveal: true });
const named = await Promise.all([alice, bob].map((p) => waitTitled(p, SKULL, "Probe Portrait Monster").then(() => true, () => false)));
await gm.waitForTimeout(T(1000));
const [rA, rB] = [await popouts(alice), await popouts(bob)];
ok(named.every(Boolean) && rA.length === 1 && rB.length === 1 && rA[0].title === "Probe Portrait Monster" && rB[0].title === "Probe Portrait Monster",
  "with Hide the name unticked, the picture opens again on both players' screens with the monster's name, still once", JSON.stringify({ named, rA, rB }));
await Promise.all([alice, bob, gm].map(closePopouts));
// Cancel shows nothing.
await askShow(gm, monsterSheet, { cancel: true });
await gm.waitForTimeout(T(2000));
const [cA, cB] = [await popouts(alice), await popouts(bob)];
ok(cA.length === 0 && cB.length === 0, "the GM's Cancel in the ask shows the picture to nobody", JSON.stringify({ cA, cB }));
await writeInPage(gm, (id) => game.actors.get(id).sheet.close(), monsterId, { label: "the monster's sheet closed" });

const aliceSheet = await openSheet(alice, ids.a);
await writeInPage(alice, ([id, img]) => game.actors.get(id).update({ img }), [ids.a, ALICE_IMG], { label: "Alice's portrait set" });
await alice.waitForSelector(`${aliceSheet} [data-action="showPortrait"]`, { timeout: 15000 });
await askShow(alice, aliceSheet);
await waitPopout(gm, ALICE_IMG);
await waitPopout(bob, ALICE_IMG);
await alice.waitForTimeout(1000);
const [aG, aB, aA] = [await popouts(gm), await popouts(bob), await popouts(alice)];
ok(aG.length === 1 && aG[0].title === "" && aB.length === 1 && aB[0].title === "" && aA.length === 0,
  "Alice's Show to all on her own character, Hide the name left ticked, reaches the GM and Bob without the name, not herself", JSON.stringify({ aG, aB, aA }));
await Promise.all([alice, bob, gm].map(closePopouts));

await bob.evaluate((uuid) => {
  game.socket.emit("system.base-knavery", { action: "showPortrait", uuid, img: "icons/svg/eye.svg", name: "Forged", reveal: true });
  game.socket.emit("system.base-knavery", { action: "showPortrait", uuid: "Actor.noSuchActor00000", img: "icons/svg/eye.svg", name: "Forged", reveal: true });
}, `Actor.${ids.a}`);
await gm.waitForTimeout(2000);
const [fG, fA] = [await popouts(gm), await popouts(alice)];
ok(fG.length === 0 && fA.length === 0, "a Show to all Bob forges for Alice's character, or for no actor, reaches nobody", JSON.stringify({ fG, fA }));
const bobSheet = await openSheet(bob, ids.b);
const blank = await bob.evaluate((sel) => document.querySelectorAll(`${sel} [data-action="showPortrait"]`).length, bobSheet);
ok(blank === 0, "Bob's character, still on the blank portrait, has no Show to all", String(blank));
// Title bars (user, 2026-12-20): a character no player is named for reads "PC:", one Bob owns by name his name.
const titles = await writeInPage(gm, async (b) => {
  const pc = await Actor.create({ name: "Probe Title PC", type: "character", ownership: { default: 0 } });
  const out = { pc: pc.sheet.title, bob: game.actors.get(b).sheet.title };
  await pc.delete();
  return out;
}, ids.b, { label: "the title check's character made and deleted" });
ok(titles.pc === "PC: Probe Title PC" && titles.bob === "Bob: Probe Bob PC",
  "a character with no player is titled PC: and its name, and Bob's knave Bob: and its name", JSON.stringify(titles));
// The Wounded and Overburdened banners have a fill (user, 2026-12-20: white text on the parchment before).
const banners = await writeInPage(gm, async () => {
  const wait = (ms) => new Promise((res) => setTimeout(res, ms));
  const pc = await Actor.create({ name: "Probe Banner PC", type: "character", ownership: { default: 0 }, system: { wounds: 1 } });
  await pc.createEmbeddedDocuments("Item", [{ name: "Probe Anvil", type: "item", system: { slots: 30 } }], { knNoLog: true });
  await pc.sheet.render({ force: true });
  await wait(900);
  // WCAG relative luminance; null for a transparent fill.
  const lum = (c) => {
    const m = c.match(/[\d.]+/g)?.map(Number) ?? [];
    if (m.length >= 4 && m[3] === 0) return null;
    const [r, g, b] = m.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const out = {};
  for (const key of ["wounded", "overburdened"]) {
    const el = pc.sheet.element.querySelector(`.status-banner.status-${key}`);
    if (!el) { out[key] = null; continue; }
    const cs = getComputedStyle(el);
    const bg = lum(cs.backgroundColor);
    const fg = lum(cs.color);
    out[key] = { bg: cs.backgroundColor, fg: cs.color,
      ratio: bg === null || fg === null ? 0 : Math.round(((Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05)) * 10) / 10 };
  }
  await pc.sheet.close();
  await pc.delete();
  return out;
}, null, { label: "the banner character made, shown and deleted" });
ok(banners.wounded?.ratio >= 4.5 && banners.overburdened?.ratio >= 4.5,
  "the Wounded and Overburdened banners have a fill their text reads on (4.5:1 or better)", JSON.stringify(banners));
await writeInPage(bob, (id) => game.actors.get(id).sheet.close(), ids.b, { label: "Bob's sheet closed" });

// 8. The Party folder, Observer, the lit-light flame, one starting level (user, 2026-12-12).
const PARTY = "/systems/base-knavery/module/party.js";
await gm.waitForFunction(() => game.settings.get("base-knavery", "party-folder-made"), null, { timeout: 20000 });
const made = await writeInPage(gm, async ([p, a, b]) => {
  const { partyFolder, partyMembers } = await import(p);
  const folder = partyFolder();
  const relay = game.actors.getName("Probe Relay");
  const hire = await Actor.create({ name: "Probe Party Hireling", type: "npc", system: { role: "hireling" } });
  const before = partyMembers().map((x) => x.id);
  await hire.update({ folder: folder.id });
  const after = partyMembers().map((x) => x.id);
  return {
    folder: folder?.name ?? null,
    filed: [a, b, relay?.id].map((x) => game.actors.get(x)?.folder?.id === folder?.id),
    relay: relay ? {
      observer: relay.ownership.default === CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER,
      friendly: relay.prototypeToken.disposition === CONST.TOKEN_DISPOSITIONS.FRIENDLY,
      gen: relay.system.generationEnabled,
    } : null,
    hireBefore: before.includes(hire.id), hireAfter: after.includes(hire.id), hire: hire.id,
  };
}, [PARTY, ids.a, ids.b], { label: "the hireling made and filed in the Party folder" });
ok(made.folder && made.filed.every(Boolean), "the world has a Party folder, and the new characters were filed in it", JSON.stringify(made));
ok(made.relay?.observer && made.relay.friendly && made.relay.gen === false,
  "the character the GM made for Alice is Friendly, Observer for everyone, and out of Char Gen Mode", JSON.stringify(made.relay));
ok(!made.hireBefore && made.hireAfter, "a hireling joins the party once dragged into the folder", JSON.stringify(made));

// The Party page: the note, the hireling's row with its role, a knave moved out and back in.
await writeInPage(gm, () => game.knavery.openDashboard("party"), null, { label: "the dashboard opened on Party" });
const D = "#knavery-gm-dashboard";
await gm.waitForSelector(`${D} .dash-party-note`, { timeout: 10000 });
const row = (id) => `${D} .dash-party-row[data-actor-id="${id}"]`;
await gm.waitForSelector(row(made.hire), { timeout: 10000 });
const page = await gm.evaluate(([D, a, h]) => ({
  note: document.querySelector(`${D} .dash-party-note`)?.textContent.trim() ?? "",
  alice: !!document.querySelector(`${D} .dash-party-row[data-actor-id="${a}"]`),
  hire: document.querySelector(`${D} .dash-party-row[data-actor-id="${h}"]`)?.textContent.replace(/\s+/g, " ").trim() ?? "",
}), [D, ids.a, made.hire]);
ok(/Only characters in the Party folder/.test(page.note) && page.alice && /Hireling/.test(page.hire),
  "the Party page says only the Party folder counts, and lists Alice's knave and the hireling with its role", JSON.stringify(page));
await writeInPage(gm, (id) => game.actors.get(id).update({ folder: null }), ids.b, { label: "Bob's knave moved out of the Party folder" });
await gm.waitForSelector(`${D} .dash-party-unfiled`, { timeout: 10000 });
const out = await gm.evaluate(([D, b]) => ({
  line: document.querySelector(`${D} .dash-party-unfiled`)?.textContent.trim() ?? "",
  row: !!document.querySelector(`${D} .dash-party-row[data-actor-id="${b}"]`),
}), [D, ids.b]);
ok(/Probe Bob PC/.test(out.line) && !out.row, "Bob's knave moved out leaves the page, and the page names him as outside the folder", JSON.stringify(out));
await gm.screenshot({ path: path.join(OUT, "dashboard-party-folder.png") });
await gm.locator(`${D} button[data-action="moveIntoParty"]`).click();
await gm.waitForSelector(row(ids.b), { timeout: 10000 });
ok(true, "Move them in brings Bob's knave back onto the Party page");
await gm.evaluate(async () => {
  const app = foundry.applications.instances.get("knavery-gm-dashboard");
  app.changeTab("xp", "primary");
});
const xpRows = await gm.evaluate(([D, a, h]) => ({
  alice: !!document.querySelector(`${D} input[name="xpPc"][value="${a}"]`),
  hire: !!document.querySelector(`${D} input[name="xpPc"][value="${h}"]`),
}), [D, ids.a, made.hire]);
ok(xpRows.alice && !xpRows.hire, "the XP page lists the Party folder's characters, not its hireling", JSON.stringify(xpRows));

// Bob reads Alice's sheet (Observer) but cannot roll from it.
const readSheet = await openSheet(bob, ids.a);
const read = await bob.evaluate((sel) => {
  const root = document.querySelector(sel);
  return {
    limited: !!root.querySelector(".knavery-limited-sheet"),
    rail: root.querySelectorAll("nav.knavery-tab-rail button[data-action=\"tab\"]:not(:disabled)").length,
    nameLocked: root.querySelector('input[name="name"]')?.disabled ?? null,
    attack: root.querySelector('nav.knavery-tab-rail button[data-action="attack"]')?.disabled ?? null,
  };
}, readSheet);
const chatBefore = await gm.evaluate(() => game.messages.size);
await bob.evaluate((sel) => document.querySelector(`${sel} [data-action="rollAbility"]`)?.click(), readSheet);
await bob.waitForTimeout(1500);
const chatAfter = await gm.evaluate(() => game.messages.size);
ok(!read.limited && read.rail >= 3 && read.nameLocked === true && read.attack === true && chatAfter === chatBefore,
  "Bob reads all of Alice's sheet, cannot change it, and its rolls and Attack do nothing for him", JSON.stringify({ read, chatBefore, chatAfter }));

// A lit torch hangs a flame on the rail; putting it out takes it away.
const aliceOwn = await openSheet(alice, ids.a);
const torchId = await writeInPage(gm, async (a) => (await game.actors.get(a).createEmbeddedDocuments("Item", [
  { name: "Torch", type: "item", system: { slots: 1, lit: false } }]))[0].id, ids.a, { label: "a torch given to Alice's knave" });
await alice.waitForTimeout(1000);
const flameUnlit = await alice.evaluate((sel) => !!document.querySelector(`${sel} .knavery-rail-light`), aliceOwn);
await writeInPage(gm, ([a, t]) => game.actors.get(a).items.get(t).update({ "system.lit": true }), [ids.a, torchId], { label: "the torch lit" });
await alice.waitForSelector(`${aliceOwn} .knavery-rail-light`, { timeout: 10000 });
const flame = await alice.evaluate((sel) => document.querySelector(`${sel} .knavery-rail-light`)?.dataset.tooltipText ?? "", aliceOwn);
await bob.waitForSelector(`${readSheet} .knavery-rail-light`, { timeout: 10000 });
const bobFlame = await bob.evaluate((sel) => document.querySelector(`${sel} .knavery-rail-light`)?.disabled, readSheet);
await alice.locator(`${aliceOwn} .knavery-rail-light`).click();
const tab = await alice.evaluate((id) => game.actors.get(id).sheet.tabGroups.primary, ids.a);
await alice.locator(aliceOwn).screenshot({ path: path.join(OUT, "sheet-lit-light.png") }).catch(() => {});
ok(!flameUnlit && /Torch/.test(flame) && bobFlame === false && tab === "inventory",
  "a lit torch puts a flame on the rail (Bob sees it too), and the flame turns to the Inventory page", JSON.stringify({ flameUnlit, flame, bobFlame, tab }));
// The GM puts it out from the Party page (user, 2026-12-20): the lit flame there is a link.
await gm.evaluate(() => foundry.applications.instances.get("knavery-gm-dashboard").changeTab("party", "primary"));
const litLink = `${D} .dash-party-light.lit[data-action="putOutLight"][data-item-id="${torchId}"]`;
const putOut = await gm.waitForSelector(litLink, { timeout: T(10000) }).then(async () => {
  await gm.locator(litLink).click();
  const unlit = await gm.waitForFunction(([a, t]) => game.actors.get(a)?.items.get(t)?.system.lit === false, [ids.a, torchId], { timeout: T(10000) }).then(() => true, () => false);
  const gone = await alice.waitForFunction((sel) => !document.querySelector(`${sel} .knavery-rail-light`), aliceOwn, { timeout: T(10000) }).then(() => true, () => false);
  const plain = await gm.waitForFunction(([D, a]) => {
    const row = document.querySelector(`${D} .dash-party-row[data-actor-id="${a}"]`);
    return row && !row.querySelector('[data-action="putOutLight"]') && /Torch/.test(row.querySelector(".dash-party-light")?.textContent ?? "");
  }, [D, ids.a], { timeout: T(10000) }).then(() => true, () => false);
  return { unlit, gone, plain };
}).catch((e) => ({ error: String(e?.message ?? e).split("\n")[0] }));
ok(putOut.unlit && putOut.gone && putOut.plain,
  "the GM's click on the lit torch on the Party page puts it out: Alice's rail loses the flame and the row's torch is no longer a link", JSON.stringify(putOut));
await writeInPage(gm, ([a, t]) => game.actors.get(a).items.get(t).update({ "system.lit": true }), [ids.a, torchId], { label: "the torch lit again" });
await alice.waitForSelector(`${aliceOwn} .knavery-rail-light`, { timeout: T(10000) });
await writeInPage(gm, ([a, t]) => game.actors.get(a).items.get(t).delete(), [ids.a, torchId], { label: "the torch deleted" });
await alice.waitForFunction((sel) => !document.querySelector(`${sel} .knavery-rail-light`), aliceOwn, { timeout: 10000 });
ok(true, "dropping the torch takes the flame away");
await writeInPage(alice, (id) => game.actors.get(id).sheet.close(), ids.a, { label: "Alice's sheet closed" });
await writeInPage(bob, (id) => game.actors.get(id).sheet.close(), ids.a, { label: "Bob's view of Alice's sheet closed" });

// One starting level, on the Toggles page, for every new character.
const keepLevel = await gm.evaluate(() => game.settings.get("base-knavery", "min-creation-level"));
await gm.evaluate(() => foundry.applications.instances.get("knavery-gm-dashboard").changeTab("tools", "primary"));
await gm.locator(`${D} select[name="startLevel"]`).selectOption("2");
await alice.waitForFunction(() => Number(game.settings.get("base-knavery", "min-creation-level")) === 2, null, { timeout: 10000 });
alice.evaluate(() => { game.knavery.createCharacterInteractive(); });
await alice.waitForSelector('.knavery-create-chooser button[data-action="builder"]', { timeout: 15000 });
await alice.locator('.knavery-create-chooser button[data-action="builder"]').click();
await alice.waitForSelector(".knavery-builder .kn-create-level", { timeout: 15000 });
const win = await alice.evaluate(() => ({
  line: document.querySelector(".knavery-builder .kn-create-level")?.textContent.trim() ?? "",
  select: !!document.querySelector('.knavery-builder select[name="level"]'),
}));
await alice.locator('.knavery-builder input[name="first-name"]').fill("Probe");
await alice.locator('.knavery-builder input[name="last-name"]').fill("Started");
await alice.locator('.knavery-builder button[data-action="create"]').click();
// Creation turns Char Gen Mode off in its own write after the gear lands: wait for both.
await gm.waitForFunction(() => {
  const a = game.actors.getName("Probe Started");
  return a?.items.size > 0 && a.system.generationEnabled === false;
}, null, { timeout: T(30000) }).catch(() => {});
const started = await gm.evaluate(() => {
  const a = game.actors.getName("Probe Started");
  return a ? { level: a.system.level, gen: a.system.generationEnabled } : null;
});
ok(/level 2/.test(win.line) && !win.select && started?.level === 2 && started.gen === false,
  "the GM's starting level reaches Alice's Create Character (no level to choose), and her knave starts there", JSON.stringify({ win, started }));
await writeInPage(gm, (lvl) => game.settings.set("base-knavery", "min-creation-level", lvl), keepLevel, { label: "the starting level put back" });
await writeInPage(gm, () => foundry.applications.instances.get("knavery-gm-dashboard")?.close(), null, { label: "the dashboard closed" });

// 9. Post to chat (1.0.0, issue #2): the item's owner or the GM only; a card Alice posts reaches Bob.
const ROLLS = "/systems/base-knavery/module/rolls.js";
const charm = await writeInPage(gm, async (a) => {
  const [it] = await game.actors.get(a).createEmbeddedDocuments("Item", [{
    name: "Probe Chat Charm", type: "item",
    system: { description: '<p>Hums near silver.</p><section class="secret" id="secret-probe-charm"><p>Probe secret: it lies.</p></section>' },
  }], { knNoLog: true });
  return { id: it.id, uuid: it.uuid };
}, ids.a, { label: "the chat charm given to Alice's knave" });
const charmRow = (sel) => `${sel} .knavery-items-list-row[data-item-id="${charm.id}"]`;
/** Open the charm's row (its name) on the Inventory page of the sheet at `sel`; true once its description shows. */
const openCharm = async (page, sel) => {
  await page.evaluate((id) => game.actors.get(id).sheet.changeTab("inventory", "primary"), ids.a);
  const title = await page.waitForSelector(`${charmRow(sel)} .knavery-item-title`, { state: "attached", timeout: T(15000) }).catch(() => null);
  if (!title) return false;
  await page.evaluate((s) => document.querySelector(`${s} .knavery-item-title`)?.click(), charmRow(sel));
  return !!(await page.waitForSelector(`${charmRow(sel)} .knavery-item-description`, { state: "attached", timeout: T(15000) }).catch(() => null));
};
// Bob reads Alice's sheet: he may open the row, and finds no link in it.
const bobCharm = await openSheet(bob, ids.a);
const bobOpened = await openCharm(bob, bobCharm);
const bobLinks = await bob.evaluate((s) => document.querySelectorAll(`${s} [data-action="itemShowChat"]`).length, charmRow(bobCharm));
// The action and the card's own function, forged for Alice's item: nothing is posted.
await bob.waitForTimeout(T(1000));
const bobId = await bob.evaluate(() => game.user.id);
const posted = (id) => game.messages.filter((m) => m.author?.id === id || m.getFlag("base-knavery", "itemCard")).length;
const postsBefore = await gm.evaluate(posted, bobId);
const forged = await writeInPage(bob, async ([s, a, itemId, rolls]) => {
  const desc = document.querySelector(`${s} .knavery-item-description`);
  const link = document.createElement("a");
  link.dataset.action = "itemShowChat";
  desc?.append(link);
  link.click();
  let call;
  try {
    const { postItemCard } = await import(rolls);
    call = typeof postItemCard === "function" ? await postItemCard(game.actors.get(a).items.get(itemId)) : "missing";
  } catch (e) { call = `threw: ${e?.message ?? e}`; }
  return { clicked: !!desc, call: call === null ? null : String(call) };
}, [charmRow(bobCharm), ids.a, charm.id, ROLLS], { label: "Bob's forged Post to chat" });
await bob.waitForTimeout(T(1500));
const postsAfter = await gm.evaluate(posted, bobId);
ok(bobOpened && bobLinks === 0 && forged.clicked && forged.call === null && postsAfter === postsBefore,
  "Bob opens Alice's row and finds no Post to chat; the action and the call for her item post nothing", JSON.stringify({ bobOpened, bobLinks, forged, postsBefore, postsAfter }));
// Alice posts it from her own sheet, in public: the card reaches Bob, without the secret text.
const aliceCharm = await openSheet(alice, ids.a);
const keepMode = await alice.evaluate(() => game.settings.get("core", "messageMode"));
await writeInPage(alice, () => game.settings.set("core", "messageMode", "public"), null, { label: "Alice's message mode set to public" });
const aliceOpened = await openCharm(alice, aliceCharm);
const aliceLink = await alice.evaluate((s) => {
  const link = document.querySelector(`${s} .knavery-item-description [data-action="itemShowChat"]`);
  link?.click();
  return !!link;
}, charmRow(aliceCharm));
const reached = await bob.waitForFunction((uuid) => game.messages.contents.some((m) => m.getFlag("base-knavery", "itemCard")?.uuid === uuid),
  charm.uuid, { timeout: T(15000) }).then(() => true, () => false);
const seenCard = reached ? await bob.evaluate((uuid) => {
  const m = game.messages.contents.findLast((x) => x.getFlag("base-knavery", "itemCard")?.uuid === uuid);
  const shown = document.querySelector(`#chat .chat-message[data-message-id="${m.id}"] .knavery-roll-card.kind-item`);
  const card = shown ?? new DOMParser().parseFromString(m.content, "text/html").body.querySelector(".knavery-roll-card.kind-item");
  return {
    id: m.id, card: !!card, name: card?.querySelector(".card-title h3")?.textContent.trim() ?? "",
    text: /Hums near silver/.test(card?.textContent ?? ""), secret: /Probe secret/.test(m.content), whisper: m.whisper.length,
  };
}, charm.uuid) : null;
await writeInPage(alice, (mode) => game.settings.set("core", "messageMode", mode), keepMode, { label: "Alice's message mode put back" });
ok(aliceOpened && aliceLink && seenCard?.card && seenCard.name === "Probe Chat Charm" && seenCard.text && !seenCard.secret && seenCard.whisper === 0,
  "Alice posts her item's card from its opened row, and it reaches Bob without its secret text", JSON.stringify({ aliceOpened, aliceLink, seenCard }));
await writeInPage(gm, async ([a, itemId, uuid]) => {
  for (const m of game.messages.filter((x) => x.getFlag("base-knavery", "itemCard")?.uuid === uuid)) await m.delete();
  await game.actors.get(a).items.get(itemId)?.delete({ knNoLog: true });
}, [ids.a, charm.id, charm.uuid], { label: "the chat charm and its cards removed" });
await writeInPage(alice, (id) => game.actors.get(id).sheet.close(), ids.a, { label: "Alice's sheet closed" });
await writeInPage(bob, (id) => game.actors.get(id).sheet.close(), ids.a, { label: "Bob's view of Alice's sheet closed" });

// 10. Relic blessings (1.0.0, issue #2): Alice, her knave's CHA set to 1 for the step, switches one blessing on from
// her own client and is refused the second, with a warning naming CHA; her switch reaches the change log; Bob, reading
// her sheet, sees the Blessed tag but no switch. Her CHA and the relics are put back afterwards.
const LAMP = "Probe Relic Lamp";
const relics = await writeInPage(gm, async ([a, lampName]) => {
  const actor = game.actors.get(a);
  const cha = actor._source.system.abilities.CHA.value;
  await actor.update({ "system.abilities.CHA.value": 1 }, { knNoLog: true });
  const madeLamp = await actor.createEmbeddedDocuments("Item", [
    { name: lampName, type: "item", system: { kind: "relic", blessing: "Lights itself at dusk" } },
    { name: "Probe Relic Key", type: "item", system: { kind: "relic", blessing: "Opens one lock a day" } },
  ], { knNoLog: true });
  // By name, not position: the documents can come back in another order.
  const lamp = madeLamp.find((i) => i.name === lampName);
  const key = madeLamp.find((i) => i.name === "Probe Relic Key");
  return { cha, lamp: lamp.id, key: key.id };
}, [ids.a, LAMP], { label: "two relics given and CHA set to 1" });
const relicRow = (sel, id) => `${sel} .knavery-items-list-row[data-item-id="${id}"]`;
let relicStep = null;
try {
  const aliceRelics = await openSheet(alice, ids.a);
  await alice.evaluate((id) => game.actors.get(id).sheet.changeTab("inventory", "primary"), ids.a);
  await alice.waitForSelector(relicRow(aliceRelics, relics.key), { state: "attached", timeout: T(15000) }).catch(() => null);
  // Alice's warnings, kept while the step runs.
  await alice.evaluate(() => {
    const seen = globalThis.knProbeWarns = [];
    const prev = ui.notifications.warn;
    globalThis.knProbeWarnRestore = Object.hasOwn(ui.notifications, "warn") ? () => { ui.notifications.warn = prev; } : () => { delete ui.notifications.warn; };
    ui.notifications.warn = function (m, o) {
      seen.push(o?.format ? game.i18n.format(String(m), o.format) : String(m));
      return prev.call(this, m, o);
    };
  });
  const flip = (id) => alice.evaluate((s) => {
    const el = document.querySelector(`${s} [data-action="itemToggleBlessing"]`);
    el?.click();
    return !!el;
  }, relicRow(aliceRelics, id));
  const logsBefore = await gm.evaluate(() => game.messages.contents.map((m) => m.id));
  const first = await flip(relics.lamp);
  const lampOn = await gm.waitForFunction(([a, i]) => game.actors.get(a).items.get(i)?.system.blessingActive === true,
    [ids.a, relics.lamp], { timeout: T(10000) }).then(() => true, () => false);
  // Her sheet has redrawn with the lamp on before the second click.
  await alice.waitForSelector(`${relicRow(aliceRelics, relics.lamp)} .blessed-tag`, { state: "attached", timeout: T(10000) }).catch(() => null);
  const second = await flip(relics.key);
  await alice.waitForTimeout(T(1500));
  const keyOn = await gm.evaluate(([a, i]) => game.actors.get(a).items.get(i)?.system.blessingActive ?? null, [ids.a, relics.key]);
  const warned = await alice.evaluate(() => globalThis.knProbeWarns ?? []);
  // The change log: a card from Alice's switch, its entry a blessing switched on.
  const logged = await gm.waitForFunction(([old, name]) => game.messages.contents.some((m) => !old.includes(m.id)
    && (m.getFlag("base-knavery", "changeLog")?.entries ?? []).some((e) => e.k === "bless" && e.on === true && e.name === name)),
  [logsBefore, LAMP], { timeout: T(15000) }).then(() => true, () => false);
  // Bob reads her sheet: the tag, no switch.
  const bobRelics = await openSheet(bob, ids.a);
  await bob.evaluate((id) => game.actors.get(id).sheet.changeTab("inventory", "primary"), ids.a);
  await bob.waitForSelector(relicRow(bobRelics, relics.lamp), { state: "attached", timeout: T(15000) }).catch(() => null);
  const bobView = await bob.evaluate(([s, lampRow]) => ({
    toggles: document.querySelectorAll(`${s} [data-action="itemToggleBlessing"]`).length,
    tag: !!document.querySelector(`${lampRow} .blessed-tag`),
  }), [bobRelics, relicRow(bobRelics, relics.lamp)]);
  relicStep = { first, lampOn, second, keyOn, warned, logged, bobView };
} finally {
  await alice.evaluate(() => { globalThis.knProbeWarnRestore?.(); delete globalThis.knProbeWarnRestore; delete globalThis.knProbeWarns; }).catch(() => {});
  await writeInPage(gm, async ([a, r, names]) => {
    const actor = game.actors.get(a);
    for (const m of game.messages.filter((x) => (x.getFlag("base-knavery", "changeLog")?.entries ?? []).some((e) => e.k === "bless" && names.includes(e.name)))) await m.delete();
    await actor.deleteEmbeddedDocuments("Item", [r.lamp, r.key].filter((id) => actor.items.has(id)), { knNoLog: true });
    await actor.update({ "system.abilities.CHA.value": r.cha }, { knNoLog: true });
  }, [ids.a, relics, [LAMP, "Probe Relic Key"]], { label: "the relics and Alice's CHA put back" }).catch(() => {});
  await writeInPage(alice, (id) => game.actors.get(id).sheet.close(), ids.a, { label: "Alice's sheet closed after the relics" }).catch(() => {});
  await writeInPage(bob, (id) => game.actors.get(id).sheet.close(), ids.a, { label: "Bob's view of Alice's sheet closed after the relics" }).catch(() => {});
}
const rs = relicStep ?? {};
ok(rs.first && rs.lampOn && rs.second && rs.keyOn === false && rs.warned?.some((t) => /CHA/.test(t) && /blessing/i.test(t)),
  "Alice (CHA 1) switches one relic's blessing on from her own sheet, and the second is refused with a warning naming CHA", JSON.stringify(rs));
ok(rs.logged, "Alice's switch reaches the change log as a blessing switched on", JSON.stringify({ logged: rs.logged }));
ok(rs.bobView?.toggles === 0 && rs.bobView.tag, "Bob, reading Alice's sheet, sees the Blessed tag but no switch", JSON.stringify(rs.bobView));

// 11. Animals and vehicles (1.0.0, issue #2): Alice buys a mule (Knave 1e's Donkey/Pack Horse on that price list) from
// her own client; one animal is made, with a sheet of its own that she owns and Bob observes; she drags a ration onto
// it; Bob's forged Lead out for a cart on her knave makes nothing, and her own Lead out then makes it. Her coins and
// the shop switch are put back; every animal, row and chat card the step made is deleted.
const MODS = "/systems/base-knavery/module";
const haul = await writeInPage(gm, async (a) => {
  const ns = "base-knavery";
  const actor = game.actors.get(a);
  const keep = { coins: actor._source.system.coins, shop: game.settings.get(ns, "allow-player-marketplace"), messages: game.messages.map((m) => m.id) };
  await game.settings.set(ns, "allow-player-marketplace", true);
  await actor.update({ "system.coins": 1000 }, { knNoLog: true });
  const madeRation = await actor.createEmbeddedDocuments("Item", [
    { name: "Probe Mule Ration", type: "item", system: { slots: 1, quantity: 1 } },
    { name: "Probe Cart", type: "transport", system: { capacity: 200 } },
  ], { knNoLog: true });
  // By name, not position: the documents can come back in another order.
  const ration = madeRation.find((i) => i.name === "Probe Mule Ration");
  const cart = madeRation.find((i) => i.name === "Probe Cart");
  return { keep, ration: ration.id, cart: cart.id, cartUuid: cart.uuid };
}, ids.a, { label: "the haul step set up" });
/** The animals and vehicles that belong to Alice's knave and carry `name`, as the GM's client sees them. */
const carriersNamed = (name) => gm.evaluate(([a, n]) => game.actors.filter((x) => x.type === "npc" && x.system.role === "transport"
  && x.system.employer === a && x.name === n).map((x) => x.id), [ids.a, name]);
let haulStep = null;
try {
  // Alice's shop, opened from her client once the switch has reached it: the window her step opened, its Buy button.
  const bought = await writeInPage(alice, async ([a, scale, mods]) => {
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    const until = async (fn, ms) => {
      const end = Date.now() + ms * scale;
      let v = fn();
      while (!v && Date.now() < end) { await wait(100); v = fn(); }
      return v;
    };
    await until(() => game.settings.get("base-knavery", "allow-player-marketplace") === true, 10000);
    const M = await import(`${mods}/marketplace.js`);
    const before = new Set(foundry.applications.instances.values());
    await M.openMarketplace(game.actors.get(a));
    const shop = await until(() => [...foundry.applications.instances.values()]
      .find((x) => !before.has(x) && x.element?.classList.contains("knavery-marketplace")), 5000);
    const row = await until(() => shop?.element?.querySelector('.mkt-row[data-name="mule"], .mkt-row[data-name="donkey/pack horse"]'), 5000);
    const btn = row?.querySelector(".mkt-buy");
    const name = row?.querySelector(".mkt-name")?.textContent.trim() ?? null;
    if (!btn || btn.disabled) { await shop?.close(); return { shop: !!shop, row: !!row, name, clicked: false }; }
    btn.click();
    await wait(200);
    const freed = !!(await until(() => !btn.isConnected || !btn.disabled, 15000));
    await shop.close();
    return { shop: true, row: true, name, clicked: true, freed };
  }, [ids.a, TIME_SCALE, MODS], { label: "Alice buys a mule from her shop" });
  // The duty GM makes the animal, then deletes the row: the last write.
  const made = bought.name ? await gm.waitForFunction(([a, n]) => game.actors.some((x) => x.type === "npc" && x.system.role === "transport"
    && x.system.employer === a && x.name === n) && !game.actors.get(a).items.some((i) => i.name === n),
  [ids.a, bought.name], { timeout: T(15000) }).then(() => true, () => false) : false;
  await gm.waitForTimeout(T(1500));
  const muleIds = bought.name ? await carriersNamed(bought.name) : [];
  const mule = muleIds.length ? await gm.evaluate((id) => {
    const m = game.actors.get(id);
    const al = game.users.getName("Alice"); const bo = game.users.getName("Bob");
    return { id, aliceOwns: m.testUserPermission(al, "OWNER"), bobObserves: m.testUserPermission(bo, "OBSERVER"), bobOwns: m.testUserPermission(bo, "OWNER") };
  }, muleIds[0]) : null;
  // Its sheet opens on Alice's client, on its Inventory page.
  const aliceSheet = mule ? await alice.waitForFunction((id) => game.actors.get(id)?.sheet?.rendered, mule.id, { timeout: T(10000) })
    .then(() => alice.evaluate((id) => ({ open: true, tab: game.actors.get(id).sheet.tabGroups.primary ?? null }), mule.id), () => ({ open: false })) : { open: false };
  // Alice drags the ration from her knave onto the mule, from her own client. Only once she owns it, and bounded: a
  // drop on a sheet she does not own becomes an offer whose window nobody answers.
  const dragged = mule?.aliceOwns ? await writeInPage(alice, async ([a, muleId, rationId, scale]) => {
    const m = game.actors.get(muleId);
    const ration = game.actors.get(a)?.items.get(rationId);
    if (!m || !ration) return { dragged: false, found: { mule: !!m, ration: !!ration } };
    const before = new Set(foundry.applications.instances.values());
    const res = await Promise.race([
      m.sheet._onDropItem(new DragEvent("drop"), ration).then(() => "done", (e) => `threw: ${e?.message ?? e}`),
      new Promise((r) => setTimeout(() => r("timeout"), 10000 * scale)),
    ]);
    if (res === "timeout") {
      for (const app of [...foundry.applications.instances.values()]) {
        if (!before.has(app) && app instanceof foundry.applications.api.DialogV2) await app.close();
      }
    }
    return { dragged: res === "done", res };
  }, [ids.a, mule.id, haul.ration, TIME_SCALE], { label: "Alice drags a ration onto the mule" }) : { dragged: false, skipped: "Alice does not own the mule" };
  const rationMoved = dragged.dragged ? await gm.waitForFunction(([a, muleId]) => game.actors.get(muleId)?.items.getName("Probe Mule Ration")
    && !game.actors.get(a).items.getName("Probe Mule Ration"), [ids.a, mule.id], { timeout: T(10000) }).then(() => true, () => false) : false;
  // Bob, reading Alice's sheet: no Lead out on her cart's row; the control forged into it, the call, and the request
  // sent straight down the socket make nothing.
  const cartRow = (sel) => `${sel} .knavery-items-list-row[data-item-id="${haul.cart}"]`;
  const bobSheet = await openSheet(bob, ids.a);
  await bob.evaluate((id) => game.actors.get(id).sheet.changeTab("inventory", "primary"), ids.a);
  await bob.waitForSelector(cartRow(bobSheet), { state: "attached", timeout: T(15000) }).catch(() => null);
  const forged = await writeInPage(bob, async ([s, row, uuid, mods]) => {
    const links = document.querySelectorAll(`${s} [data-action="itemLeadOut"]`).length;
    const el = document.querySelector(row);
    const link = document.createElement("a");
    link.dataset.action = "itemLeadOut";
    el?.append(link);
    link.click();
    let call;
    try {
      const { requestLeadOut } = await import(`${mods}/transport.js`);
      call = typeof requestLeadOut === "function" ? await requestLeadOut(fromUuidSync(uuid)) : "missing";
    } catch (e) { call = `threw: ${e?.message ?? e}`; }
    game.socket.emit("system.base-knavery", { action: "leadOutTransport", itemUuid: uuid });
    return { links, clicked: !!el, call };
  }, [bobSheet, cartRow(bobSheet), haul.cartUuid, MODS], { label: "Bob's forged Lead out for the cart" });
  await bob.waitForTimeout(T(3000));
  const afterForge = { carts: (await carriersNamed("Probe Cart")).length,
    rowStays: await gm.evaluate(([a, c]) => game.actors.get(a).items.has(c), [ids.a, haul.cart]) };
  // Alice's own Lead out on the same row makes it.
  const aliceView = await openSheet(alice, ids.a);
  await alice.evaluate((id) => game.actors.get(id).sheet.changeTab("inventory", "primary"), ids.a);
  await alice.waitForSelector(`${cartRow(aliceView)} [data-action="itemLeadOut"]`, { state: "attached", timeout: T(15000) }).catch(() => null);
  const aliceLink = await alice.evaluate((s) => {
    const el = document.querySelector(`${s} [data-action="itemLeadOut"]`);
    el?.click();
    return !!el;
  }, cartRow(aliceView));
  const cartMade = aliceLink ? await gm.waitForFunction(([a, c]) => game.actors.some((x) => x.type === "npc" && x.system.role === "transport"
    && x.system.employer === a && x.name === "Probe Cart") && !game.actors.get(a).items.has(c),
  [ids.a, haul.cart], { timeout: T(15000) }).then(() => true, () => false) : false;
  await gm.waitForTimeout(T(1000));
  const carts = (await carriersNamed("Probe Cart")).length;
  haulStep = { bought, made, n: muleIds.length, mule, aliceSheet, dragged, rationMoved, forged, afterForge, aliceLink, cartMade, carts };
} catch (e) {
  // A wait that timed out fails the step's checks (with the reason) instead of ending the probe.
  haulStep = { error: String(e?.message ?? e).split("\n")[0] };
} finally {
  await writeInPage(gm, async ([a, b, keep]) => {
    const ns = "base-knavery";
    const actor = game.actors.get(a);
    for (const x of game.actors.filter((y) => y.type === "npc" && y.system.role === "transport" && [a, b].includes(y.system.employer))) {
      await x.sheet?.close();
      await x.delete();
    }
    const rows = actor.items.filter((i) => ["Probe Mule Ration", "Probe Cart", "Mule", "Donkey/Pack Horse"].includes(i.name)).map((i) => i.id);
    if (rows.length) await actor.deleteEmbeddedDocuments("Item", rows, { knNoLog: true });
    await actor.update({ "system.coins": keep.coins }, { knNoLog: true });
    await game.settings.set(ns, "allow-player-marketplace", keep.shop);
    for (let i = 0; i < 2; i++) {
      const fresh = game.messages.filter((m) => !keep.messages.includes(m.id)).map((m) => m.id);
      if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
      await new Promise((res) => setTimeout(res, 500));
    }
  }, [ids.a, ids.b, haul.keep], { label: "the haul step cleaned up" }).catch(() => {});
  for (const page of [alice, bob]) {
    await page.evaluate(() => {
      for (const app of [...foundry.applications.instances.values()]) if (app.element?.classList.contains("knavery-marketplace")) app.close();
    }).catch(() => {});
    await writeInPage(page, (id) => game.actors.get(id).sheet.close(), ids.a, { label: "a player's view of Alice's sheet closed after the haul" }).catch(() => {});
  }
}
const hs = haulStep ?? {};
ok(hs.bought?.clicked && hs.made && hs.n === 1 && hs.mule?.aliceOwns && hs.mule.bobObserves && !hs.mule.bobOwns,
  "Alice buys a mule from her own client: one animal is made, her row leaves her knave, Alice owns it and Bob observes it",
  JSON.stringify({ error: hs.error, bought: hs.bought, made: hs.made, n: hs.n, mule: hs.mule }));
ok(hs.aliceSheet?.open && hs.aliceSheet.tab === "inventory", "the mule's sheet opens on Alice's client, on its Inventory page", JSON.stringify(hs.aliceSheet));
ok(hs.dragged?.dragged && hs.rationMoved, "Alice drags a ration from her knave onto the mule from her own client, and it moves", JSON.stringify({ dragged: hs.dragged, moved: hs.rationMoved }));
ok(hs.forged?.links === 0 && hs.forged.clicked && hs.forged.call === false && hs.afterForge?.carts === 0 && hs.afterForge.rowStays
  && hs.aliceLink && hs.cartMade && hs.carts === 1,
"Bob finds no Lead out on Alice's cart, and his forged control, call and socket request make nothing, the row staying; Alice's own Lead out then makes one cart",
JSON.stringify({ forged: hs.forged, afterForge: hs.afterForge, aliceLink: hs.aliceLink, cartMade: hs.cartMade, carts: hs.carts }));

// 12. Animals and vehicles (1.0.0, issue #2): Alice's mule, which Bob only observes. Bob's Give window lists it under
// "Animals and vehicles"; his drop of an item onto it becomes an offer, which Alice accepts from her own client, and the
// item lands on the mule. The mule, the item and every chat card the step made are deleted.
const gift = await writeInPage(gm, async ([a, b]) => {
  const { OBSERVER, OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
  const al = game.users.getName("Alice");
  const messages = game.messages.map((m) => m.id);
  const mule = await Actor.create({
    name: "Probe Offer Mule", type: "npc", ownership: { default: OBSERVER, [al.id]: OWNER }, prototypeToken: { actorLink: true },
    system: { role: "transport", level: 0, hp: { value: 0, max: 0 }, capacity: 50, employer: a },
  });
  const [item] = await game.actors.get(b).createEmbeddedDocuments("Item", [
    { name: "Probe Mule Gift", type: "item", system: { slots: 1 } }], { knNoLog: true });
  return { messages, alice: al.id, mule: mule.id, muleUuid: mule.uuid, item: item.id };
}, [ids.a, ids.b], { label: "the offer mule and Bob's gift made" });
let giftStep = null;
try {
  // Bob's client has the mule and his gift before the step starts.
  await bob.waitForFunction(([m, b, i]) => !!game.actors.get(m) && !!game.actors.get(b)?.items.get(i),
    [gift.mule, ids.b, gift.item], { timeout: T(10000) });
  // Bob's Give window for his gift (the window his step opened): the group the mule is listed under. Closed unanswered.
  const picker = await writeInPage(bob, async ([b, itemId, muleUuid, scale, mods]) => {
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    const until = async (fn, ms) => {
      const end = Date.now() + ms * scale;
      let v = fn();
      while (!v && Date.now() < end) { await wait(100); v = fn(); }
      return v;
    };
    const fresh = (before) => [...foundry.applications.instances.values()]
      .filter((x) => !before.has(x) && x instanceof foundry.applications.api.DialogV2);
    const { promptOfferTarget } = await import(`${mods}/item-offer.js`);
    const before = new Set(foundry.applications.instances.values());
    const pending = promptOfferTarget(game.actors.get(b).items.get(itemId)).then(() => "closed", (e) => `threw: ${e?.message ?? e}`);
    const win = await until(() => fresh(before).find((x) => x.rendered && x.element?.querySelector('input[name="offerTarget"]')), 5000);
    const groups = [];
    for (const el of win?.element?.querySelectorAll(".kn-pick-list > *") ?? []) {
      if (el.matches("h4.knavery-offer-group")) groups.push({ label: el.textContent.trim(), targets: [] });
      else if (el.matches("label.kn-pick-row")) groups.at(-1)?.targets.push(el.querySelector('input[name="offerTarget"]')?.value ?? "");
    }
    for (const x of fresh(before)) await x.close();
    const res = await Promise.race([pending, wait(5000 * scale).then(() => "timeout")]);
    return {
      dialog: !!win, res, want: game.i18n.localize("KNAVERY.Offer.GroupTransport"),
      group: groups.find((g) => g.targets.includes(muleUuid))?.label ?? null, groups: groups.map((g) => `${g.label} (${g.targets.length})`),
    };
  }, [ids.b, gift.item, gift.muleUuid, TIME_SCALE, MODS], { label: "Bob's Give window read and closed" });
  // Bob drops the gift on the mule: not his, so the drop asks to offer it; he answers the window his drop opened.
  const dropped = await writeInPage(bob, async ([b, itemId, muleId, scale]) => {
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    const until = async (fn, ms) => {
      const end = Date.now() + ms * scale;
      let v = fn();
      while (!v && Date.now() < end) { await wait(100); v = fn(); }
      return v;
    };
    const fresh = (before) => [...foundry.applications.instances.values()]
      .filter((x) => !before.has(x) && x instanceof foundry.applications.api.DialogV2);
    const mule = game.actors.get(muleId);
    const item = game.actors.get(b)?.items.get(itemId);
    if (!mule || !item) return { dropped: false, found: { mule: !!mule, item: !!item } };
    const before = new Set(foundry.applications.instances.values());
    const pending = mule.sheet._onDropItem(new DragEvent("drop"), item).then(() => "done", (e) => `threw: ${e?.message ?? e}`);
    const win = await until(() => fresh(before).find((x) => x.rendered && x.element?.querySelector('button[data-action="yes"]')), 5000);
    const yes = win?.element?.querySelector('button[data-action="yes"]') ?? null;
    yes?.click();
    const res = await Promise.race([pending, wait(10000 * scale).then(() => "timeout")]);
    if (res !== "done") for (const x of fresh(before)) await x.close();
    return { owner: mule.isOwner, confirm: !!yes, res, dropped: res === "done" && !!yes };
  }, [ids.b, gift.item, gift.mule, TIME_SCALE], { label: "Bob drops his gift on the mule" });
  // The offer card for the mule, then Alice's Accept on it, from her client.
  const cardId = dropped.dropped ? await gm.waitForFunction((mu) => game.messages.contents
    .find((m) => m.getFlag("base-knavery", "itemOffer")?.targetActorUuid === mu)?.id ?? false, gift.muleUuid, { timeout: T(10000) })
    .then((h) => h.jsonValue(), () => null) : null;
  const accepted = cardId ? await alice.evaluate(async ([id, scale]) => {
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    const until = async (fn, ms) => {
      const end = Date.now() + ms * scale;
      let v = fn();
      while (!v && Date.now() < end) { await wait(100); v = fn(); }
      return v;
    };
    const label = game.i18n.localize("KNAVERY.Offer.Accept");
    const btn = await until(() => [...document.querySelectorAll(`.chat-message[data-message-id="${id}"] .knavery-offer-actions button`)]
      .find((x) => x.textContent.trim() === label), 10000);
    btn?.click();
    return { button: !!btn };
  }, [cardId, TIME_SCALE]) : { button: false };
  // The last write is the card marked settled, after the item lands on the mule and leaves Bob's knave.
  const landed = accepted.button ? await gm.waitForFunction(([mu, b, id]) => !!game.actors.get(mu)?.items.getName("Probe Mule Gift")
    && !game.actors.get(b)?.items.getName("Probe Mule Gift") && game.messages.get(id)?.getFlag("base-knavery", "itemOffer")?.settled === true,
  [gift.mule, ids.b, cardId], { timeout: T(15000) }).then(() => true, () => false) : false;
  const after = await gm.evaluate(([mu, b, id]) => {
    const flag = game.messages.get(id)?.getFlag("base-knavery", "itemOffer");
    return {
      onMule: !!game.actors.get(mu)?.items.getName("Probe Mule Gift"), onBob: !!game.actors.get(b)?.items.getName("Probe Mule Gift"),
      state: flag?.state ?? null, acceptor: flag?.acceptorUserId ?? null,
    };
  }, [gift.mule, ids.b, cardId]);
  giftStep = { picker, dropped, cardId, accepted, landed, after };
} catch (e) {
  // A wait that timed out fails the step's check (with the reason) instead of ending the probe.
  giftStep = { error: String(e?.message ?? e).split("\n")[0] };
} finally {
  for (const page of [alice, bob]) {
    await page.evaluate(() => {
      for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DialogV2) app.close();
    }).catch(() => {});
  }
  await writeInPage(gm, async ([mu, b, keep, scale]) => {
    const mule = game.actors.get(mu);
    await mule?.sheet?.close();
    await mule?.delete();
    const giver = game.actors.get(b);
    const rows = giver?.items.filter((i) => i.name === "Probe Mule Gift").map((i) => i.id) ?? [];
    if (rows.length) await giver.deleteEmbeddedDocuments("Item", rows, { knNoLog: true });
    for (let i = 0; i < 2; i++) {
      const fresh = game.messages.filter((m) => !keep.includes(m.id)).map((m) => m.id);
      if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
      await new Promise((res) => setTimeout(res, 500 * scale));
    }
  }, [gift.mule, ids.b, gift.messages, TIME_SCALE], { label: "the offer step cleaned up" }).catch(() => {});
}
const gs = giftStep ?? {};
ok(gs.picker?.dialog && gs.picker.res === "closed" && gs.picker.group === gs.picker.want
  && gs.dropped?.dropped && gs.dropped.owner === false && gs.cardId && gs.accepted?.button && gs.landed
  && gs.after?.onMule && !gs.after.onBob && gs.after.acceptor === gift.alice,
"Bob's Give window lists Alice's mule under Animals and vehicles; his drop on it (he only observes it) becomes an offer that Alice accepts from her client, and the item lands on the mule",
JSON.stringify(gs));

// 13. Ammo (1.0.0, issue #2): Alice's bow shot, from her own client, spends one of her three arrows and says 2 are left.
// Bob, who only observes her knave, calls the attack and the API for it: no window opens, nothing posts, nothing is
// spent. The items, the setting and every chat card the step made are put back.
const quiver = await writeInPage(gm, async (a) => {
  const ns = "base-knavery";
  const messages = game.messages.map((m) => m.id);
  // Before 1.0.0 the setting does not exist: the step's checks fail instead of the probe ending.
  const registered = game.settings.settings.has(`${ns}.ranged-ammo`);
  const was = registered ? game.settings.get(ns, "ranged-ammo") : null;
  // The items first, the setting last: a failure in between takes the items back before the step's finally exists.
  const actor = game.actors.get(a);
  const madeBow = await actor.createEmbeddedDocuments("Item", [
    { name: "Probe Ammo Bow", type: "weapon", system: { damage: "d6", hands: 2, attackType: "ranged", ammoType: "arrows", equipped: true } },
    { name: "Probe Arrows", type: "item", system: { quantity: 3, bundle: 20, cost: 5 } },
  ], { knNoLog: true });
  // By name, not position: the documents can come back in another order.
  const bow = madeBow.find((i) => i.name === "Probe Ammo Bow");
  const arrows = madeBow.find((i) => i.name === "Probe Arrows");
  try {
    if (registered && was !== true) await game.settings.set(ns, "ranged-ammo", true);
  } catch (e) {
    await actor.deleteEmbeddedDocuments("Item", [bow.id, arrows.id], { knNoLog: true });
    throw e;
  }
  return { messages, registered, was, bow: bow.id, arrows: arrows.id };
}, ids.a, { label: "the bow, arrows and ammo switch set up" });
let ammoStep = null;
try {
  // Alice's client has the bow, the arrows and the switch on before she shoots.
  await alice.waitForFunction(([a, b, q]) => !!game.actors.get(a)?.items.get(b) && game.actors.get(a).items.get(q)?.system.quantity === 3,
    [ids.a, quiver.bow, quiver.arrows], { timeout: T(10000) });
  const shot = await writeInPage(alice, async ([a, bowId, scale, mods]) => {
    const ns = "base-knavery";
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    const until = async (fn, ms) => {
      const end = Date.now() + ms * scale;
      let v = fn();
      while (!v && Date.now() < end) { await wait(100); v = fn(); }
      return v;
    };
    if (game.settings.settings.has(`${ns}.ranged-ammo`)) await until(() => game.settings.get(ns, "ranged-ammo") === true, 5000);
    const actor = game.actors.get(a);
    const { openAttack } = await import(`${mods}/rolls.js`);
    const { P } = await import(`${mods}/i18n.js`);
    const label = game.i18n.localize("KNAVERY.Ammo.Kind.arrows");
    const prompts = () => [...foundry.applications.instances.values()]
      .filter((x) => x instanceof foundry.applications.api.DialogV2 && x.element?.classList.contains("knavery-roll-prompt"));
    const seen = new Set(game.messages.map((m) => m.id));
    const old = new Set(prompts());
    const pr = openAttack(actor);
    const app = await until(() => prompts().find((x) => !old.has(x) && x.rendered), 10000);
    const dlg = app?.element ?? null;
    if (!dlg) return { dialog: false };
    await wait(300 * scale);
    const input = dlg.querySelector(`input[name="weapon"][value="${bowId}"]`);
    if (input) { input.checked = true; input.dispatchEvent(new Event("change", { bubbles: true })); }
    const tag = input?.closest(".kn-attack-weapon")?.querySelector(".kn-ammo-tag")?.textContent.trim() ?? null;
    const target = dlg.querySelector('select[name="target"]');
    if (target) target.value = "";
    const dmg = dlg.querySelector('input[name="rollDamage"]');
    if (dmg) dmg.checked = false;
    const straight = dlg.querySelector('footer button[data-action="normal"]');
    if (!straight) { await app.close(); return { dialog: true, tag, clicked: false }; }
    straight.click();
    const settled = await Promise.race([pr.then(() => true, () => true), wait(15000 * scale).then(() => false)]);
    if (!settled) { await app.close(); return { dialog: true, tag, clicked: true, settled: false }; }
    const msg = await until(() => game.messages.contents.findLast((m) => !seen.has(m.id) && m.speaker?.actor === a && m.getFlag(ns, "attack")), 10000);
    const card = msg ? new DOMParser().parseFromString(msg.content, "text/html").body : null;
    return {
      dialog: true, clicked: true, settled: true, tag, wantTag: P("KNAVERY.Ammo.Count", 3, { ammo: label }),
      msg: !!msg, note: card?.querySelector(".card-note.kn-ammo-note")?.textContent.trim() ?? null,
      wantNote: P("KNAVERY.Ammo.Spent", 2, { ammo: label }),
    };
  }, [ids.a, quiver.bow, TIME_SCALE, MODS], { label: "Alice shoots her bow" });
  // The spend is written before the card posts: the card reaching the GM with 2 left is the last write.
  const spentTo2 = shot.msg ? await gm.waitForFunction(([a, q]) => game.actors.get(a)?.items.get(q)?.system.quantity === 2,
    [ids.a, quiver.arrows], { timeout: T(10000) }).then(() => true, () => false) : false;
  // Bob's client sees the 2 left before he tries.
  await bob.waitForFunction(([a, q]) => game.actors.get(a)?.items.get(q)?.system.quantity === 2,
    [ids.a, quiver.arrows], { timeout: T(10000) }).catch(() => null);
  // Bob: the attack and the API for Alice's knave. A window that opens is followed through (the old way posted a card
  // as her knave), and bounded.
  const forged = await writeInPage(bob, async ([a, bowId, scale, mods]) => {
    const ns = "base-knavery";
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    const until = async (fn, ms) => {
      const end = Date.now() + ms * scale;
      let v = fn();
      while (!v && Date.now() < end) { await wait(100); v = fn(); }
      return v;
    };
    const actor = game.actors.get(a);
    const bow = actor?.items.get(bowId);
    const { rollAttack } = await import(`${mods}/rolls.js`);
    const prompts = () => [...foundry.applications.instances.values()]
      .filter((x) => x instanceof foundry.applications.api.DialogV2 && x.element?.classList.contains("knavery-roll-prompt"));
    const tryOne = async (call) => {
      const old = new Set(prompts());
      let pr;
      try { pr = Promise.resolve(call()).then((v) => (v === null || v === undefined ? "nothing" : "a roll"), (e) => `threw: ${e?.message ?? e}`); } catch (e) { return { res: `threw: ${e?.message ?? e}`, window: false }; }
      const app = await until(() => prompts().find((x) => !old.has(x) && x.rendered), 1500);
      if (app) app.element?.querySelector('footer button[data-action="normal"]')?.click();
      const res = await Promise.race([pr, wait(10000 * scale).then(() => "timeout")]);
      for (const x of prompts()) if (!old.has(x)) await x.close();
      return { res, window: !!app };
    };
    return {
      notOwner: !!actor && !actor.isOwner, bow: !!bow,
      call: await tryOne(() => rollAttack(actor, bow)),
      api: await tryOne(() => game.knavery.rollAttack(actor, bow)),
      left: bow ? actor.items.find((i) => i.name === "Probe Arrows")?.system.quantity ?? null : null,
    };
  }, [ids.a, quiver.bow, TIME_SCALE, MODS], { label: "Bob's forged attacks for Alice's knave" });
  await gm.waitForTimeout(T(2000));
  const after = await gm.evaluate(([a, q, keep]) => ({
    left: game.actors.get(a)?.items.get(q)?.system.quantity ?? null,
    attackCards: game.messages.filter((m) => !keep.includes(m.id) && m.speaker?.actor === a && m.getFlag("base-knavery", "attack")).length,
  }), [ids.a, quiver.arrows, quiver.messages]);
  ammoStep = { shot, spentTo2, forged, after };
} catch (e) {
  // A wait that timed out fails the step's checks (with the reason) instead of ending the probe.
  ammoStep = { error: String(e?.message ?? e).split("\n")[0] };
} finally {
  for (const page of [alice, bob]) {
    await page.evaluate(() => {
      for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DialogV2) app.close();
    }).catch(() => {});
  }
  await writeInPage(gm, async ([a, q, scale]) => {
    const ns = "base-knavery";
    const actor = game.actors.get(a);
    const rows = [q.bow, q.arrows].filter((id) => actor?.items.has(id));
    if (rows.length) await actor.deleteEmbeddedDocuments("Item", rows, { knNoLog: true });
    if (q.registered && game.settings.get(ns, "ranged-ammo") !== q.was) await game.settings.set(ns, "ranged-ammo", q.was);
    for (let i = 0; i < 2; i++) {
      const fresh = game.messages.filter((m) => !q.messages.includes(m.id)).map((m) => m.id);
      if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
      await new Promise((res) => setTimeout(res, 500 * scale));
    }
  }, [ids.a, quiver, TIME_SCALE], { label: "the ammo step cleaned up" }).catch(() => {});
}
const am = ammoStep ?? {};
ok(quiver.registered && am.shot?.msg && am.shot.tag === am.shot.wantTag && am.shot.note === am.shot.wantNote && am.spentTo2,
  "Alice's bow shot from her own client: the Attack window shows her 3 arrows, the card says 2 are left, and her stack holds 2",
  JSON.stringify({ registered: quiver.registered, error: am.error, shot: am.shot, spentTo2: am.spentTo2 }));
ok(am.forged?.notOwner && am.forged.bow && am.forged.call?.res === "nothing" && !am.forged.call.window
  && am.forged.api?.res === "nothing" && !am.forged.api.window && am.after?.left === 2 && am.after.attackCards === 1,
"Bob, observing Alice's knave, calls the attack and the API for it: no window opens, no card posts as her knave, and her arrows stay at 2",
JSON.stringify({ error: am.error, forged: am.forged, after: am.after }));

// 14. Animals and vehicles, handed over (1.0.0, issue #2): the GM sets a mule of Alice's knave to belong to Bob's knave,
// and Bob owns it. From his own client he drags a ration from his knave onto it, and his rest, with no ration left on his
// knave, eats it from the mule, the rest card naming the mule, last. The mule, the rows and every chat card the step
// made are deleted.
const handKeep = await gm.evaluate(() => game.messages.map((m) => m.id));
let handed = null;
let handStep = null;
try {
  // Inside the try: a setup that throws fails the step's checks, and the finally still cleans up.
  handed = await writeInPage(gm, async ([a, b]) => {
    const { OBSERVER, OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
    const { isRations } = await import("/systems/base-knavery/module/documents/actor.js");
    const al = game.users.getName("Alice");
    const bobPc = game.actors.get(b);
    // Bob's knave carries no other ration (by kind, as the rest reads it; the probe's own rows, if a step left any).
    const old = bobPc.items.filter((i) => isRations(i)).map((i) => i.id);
    if (old.length) await bobPc.deleteEmbeddedDocuments("Item", old, { knNoLog: true });
    const mule = await Actor.create({
      name: "Probe Handed Mule", type: "npc", ownership: { default: OBSERVER, [al.id]: OWNER }, prototypeToken: { actorLink: true },
      system: { role: "transport", level: 0, hp: { value: 0, max: 0 }, capacity: 50, employer: a },
    });
    const [ration] = await bobPc.createEmbeddedDocuments("Item", [
      { name: "Probe Handed Rations", type: "item", system: { slots: 1, quantity: 1 } }], { knNoLog: true });
    return { mule: mule.id, ration: ration.id };
  }, [ids.a, ids.b], { label: "the handed mule and Bob's ration made" });
  // The GM hands it to Bob's knave; the ownership rewrite on the duty GM is the last write.
  await writeInPage(gm, ([m, b]) => game.actors.get(m).update({ "system.employer": b }), [handed.mule, ids.b], { label: "the mule handed to Bob's knave" });
  const bobOwnsIt = await gm.waitForFunction(([m]) => {
    const mule = game.actors.get(m);
    const al = game.users.getName("Alice"); const bo = game.users.getName("Bob");
    return !!mule && mule.testUserPermission(bo, "OWNER") && !mule.testUserPermission(al, "OWNER");
  }, [handed.mule], { timeout: T(10000) }).then(() => true, () => false);
  // Bob's client knows it is his, and has his ration, before he loads it.
  const bobSees = bobOwnsIt ? await bob.waitForFunction(([m, b, q]) => game.actors.get(m)?.isOwner === true && !!game.actors.get(b)?.items.get(q),
    [handed.mule, ids.b, handed.ration], { timeout: T(10000) }).then(() => true, () => false) : false;
  // Bob drags the ration onto the mule from his own client: a move, bounded (a drop he did not own would ask to offer it).
  const loaded = bobSees ? await writeInPage(bob, async ([b, m, q, scale]) => {
    const mule = game.actors.get(m);
    const ration = game.actors.get(b)?.items.get(q);
    if (!mule || !ration) return { dragged: false, found: { mule: !!mule, ration: !!ration } };
    const before = new Set(foundry.applications.instances.values());
    const res = await Promise.race([
      mule.sheet._onDropItem(new DragEvent("drop"), ration).then(() => "done", (e) => `threw: ${e?.message ?? e}`),
      new Promise((r) => setTimeout(() => r("timeout"), 10000 * scale)),
    ]);
    if (res === "timeout") {
      for (const app of [...foundry.applications.instances.values()]) {
        if (!before.has(app) && app instanceof foundry.applications.api.DialogV2) await app.close();
      }
    }
    return { dragged: res === "done", res, owner: mule.isOwner };
  }, [ids.b, handed.mule, handed.ration, TIME_SCALE], { label: "Bob drags his ration onto the mule" }) : { dragged: false, skipped: "Bob does not own the mule" };
  // The delete on his knave is the move's last write; his own client must see it too before he rests.
  const moved = loaded.dragged ? await gm.waitForFunction(([b, m]) => game.actors.get(m)?.items.getName("Probe Handed Rations")
    && !game.actors.get(b)?.items.getName("Probe Handed Rations"), [ids.b, handed.mule], { timeout: T(10000) }).then(() => true, () => false) : false;
  if (moved) {
    await bob.waitForFunction(([b, m]) => game.actors.get(m)?.items.getName("Probe Handed Rations")
      && !game.actors.get(b)?.items.getName("Probe Handed Rations"), [ids.b, handed.mule], { timeout: T(10000) }).catch(() => null);
  }
  // Bob rests from his own client, bounded: no ration on his knave, so one comes off the mule.
  const rested = moved ? await writeInPage(bob, async ([b, m, scale]) => {
    const knave = game.actors.get(b);
    const res = await Promise.race([
      knave.rest({ slept: true, ate: true }).then(() => "done", (e) => `threw: ${e?.message ?? e}`),
      new Promise((r) => setTimeout(() => r("timeout"), 10000 * scale)),
    ]);
    return { res, want: game.i18n.format("KNAVERY.RestCard.AteFrom", { item: "Probe Handed Rations", left: 0, carrier: game.actors.get(m)?.name }) };
  }, [ids.b, handed.mule, TIME_SCALE], { label: "Bob rests" }) : { res: "skipped" };
  // On the GM's client: the mule's ration gone (one of one: deleted), then the rest card, the last message.
  const eaten = rested.res === "done" ? await gm.waitForFunction(([m]) => !game.actors.get(m)?.items.getName("Probe Handed Rations"),
    [handed.mule], { timeout: T(10000) }).then(() => true, () => false) : false;
  const card = rested.res === "done" ? await gm.waitForFunction(([b, keep]) => game.messages.contents
    .some((x) => !keep.includes(x.id) && x.speaker?.actor === b && x.content.includes("kind-rest")), [ids.b, handKeep], { timeout: T(10000) })
    .then(() => true, () => false) : false;
  await gm.waitForTimeout(T(1000));
  const after = await gm.evaluate(([b, keep]) => {
    const last = game.messages.contents.at(-1);
    const body = last && !keep.includes(last.id) ? new DOMParser().parseFromString(last.content, "text/html").body : null;
    return {
      last: !!body?.querySelector(".kind-rest") && last.speaker?.actor === b,
      lines: [...(body?.querySelectorAll("li") ?? [])].map((li) => li.textContent.trim()),
    };
  }, [ids.b, handKeep]);
  handStep = { bobOwnsIt, bobSees, loaded, moved, rested, eaten, card, after };
} catch (e) {
  // A wait that timed out fails the step's checks (with the reason) instead of ending the probe.
  handStep = { error: String(e?.message ?? e).split("\n")[0] };
} finally {
  for (const page of [alice, bob]) {
    await page.evaluate(() => {
      for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DialogV2) app.close();
    }).catch(() => {});
  }
  await writeInPage(gm, async ([m, b, keep, scale]) => {
    // By id, else by name (a setup that threw after making it).
    const mules = m ? [game.actors.get(m)].filter(Boolean) : game.actors.filter((x) => x.name === "Probe Handed Mule");
    for (const mule of mules) {
      await mule.sheet?.close();
      await mule.delete();
    }
    const knave = game.actors.get(b);
    const rows = knave?.items.filter((i) => i.name === "Probe Handed Rations").map((i) => i.id) ?? [];
    if (rows.length) await knave.deleteEmbeddedDocuments("Item", rows, { knNoLog: true });
    for (let i = 0; i < 2; i++) {
      const fresh = game.messages.filter((x) => !keep.includes(x.id)).map((x) => x.id);
      if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
      await new Promise((res) => setTimeout(res, 500 * scale));
    }
  }, [handed?.mule ?? null, ids.b, handKeep, TIME_SCALE], { label: "the handed-over step cleaned up" }).catch(() => {});
}
const hd = handStep ?? {};
ok(hd.bobOwnsIt && hd.bobSees && hd.loaded?.dragged && hd.loaded.owner && hd.moved,
  "the GM sets Alice's mule to belong to Bob's knave: Bob owns it, and from his own client his ration dragged onto it moves",
  JSON.stringify({ error: hd.error, bobOwnsIt: hd.bobOwnsIt, bobSees: hd.bobSees, loaded: hd.loaded, moved: hd.moved }));
ok(hd.rested?.res === "done" && hd.eaten && hd.card && hd.after?.last && hd.after.lines?.includes(hd.rested.want),
  "Bob rests from his own client with no ration on his knave: it eats the mule's, and the rest card, the last message, names the mule",
  JSON.stringify({ error: hd.error, rested: hd.rested, eaten: hd.eaten, card: hd.card, after: hd.after }));

// 15. Animals and vehicles, the GM's fields (user ruling 2026-12-13): Alice owns a mule. From her own client her writes
// to its slots, crew, speed and role, flat and then expanded, change none of them as the GM reads them, while the HP in
// the same write go through, and she is warned; on her open mule sheet those four inputs are disabled and its name is
// not; the GM's own write to its slots goes through and reaches her sheet. On a hireling she owns, her Role select
// offers no Animal or vehicle, and her change of its role to one (with slots) is dropped. The mule, the hireling and
// every chat card the step made are deleted.
const lockKeep = await gm.evaluate(() => game.messages.map((m) => m.id));
let locked = null;
let lockStep = null;
try {
  // Inside the try: a setup that throws fails the step's checks, and the finally still cleans up.
  locked = await writeInPage(gm, async (a) => {
    const { OBSERVER, OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
    const al = game.users.getName("Alice");
    const mule = await Actor.create({
      name: "Probe Locked Mule", type: "npc", ownership: { default: OBSERVER, [al.id]: OWNER }, prototypeToken: { actorLink: true },
      system: { role: "transport", level: 0, hp: { value: 0, max: 0 }, capacity: 50, crew: 1, speed: "40'", employer: a },
    });
    const hire = await Actor.create({
      name: "Probe Locked Hireling", type: "npc", ownership: { default: 0, [al.id]: OWNER },
      system: { role: "hireling", level: 1, hp: { value: 3, max: 3 }, morale: 7 },
    });
    return { mule: mule.id, hire: hire.id };
  }, ids.a, { label: "the locked mule and hireling made" });
  /** The mule's four GM-only fields and its Max HP, as the GM's client reads them. */
  const gmReads = (id) => gm.evaluate((m) => {
    const s = game.actors.get(m)?.system;
    return s ? { capacity: s.capacity, crew: s.crew, speed: s.speed, role: s.role, hpMax: s.hp.max } : null;
  }, id);
  // Alice's client has both and owns both before she writes.
  const aliceOwns = await alice.waitForFunction(([m, h]) => game.actors.get(m)?.isOwner === true && game.actors.get(h)?.isOwner === true,
    [locked.mule, locked.hire], { timeout: T(10000) }).then(() => true, () => false);
  // Her writes, each awaited and bounded: flat keys, then expanded ones with her Max HP, which may change, riding along.
  const writes = aliceOwns ? await writeInPage(alice, async ([m, scale]) => {
    const mule = game.actors.get(m);
    const bounded = (p) => Promise.race([
      p.then(() => "done", (e) => `threw: ${e?.message ?? e}`),
      new Promise((r) => setTimeout(() => r("timeout"), 10000 * scale)),
    ]);
    // The warnings her client shows meanwhile, by key.
    const warns = [];
    const hadOwn = Object.hasOwn(ui.notifications, "warn");
    const prevWarn = ui.notifications.warn;
    ui.notifications.warn = function (msg, opts) { warns.push(String(msg)); return prevWarn.call(this, msg, opts); };
    try {
      const flat = await bounded(mule.update({ "system.capacity": 999, "system.crew": 9, "system.speed": "999'", "system.role": "monster" }));
      const expanded = await bounded(mule.update({ system: { capacity: 998, crew: 8, speed: "998'", role: "hireling", hp: { max: 4 } } }));
      return { flat, expanded, warned: warns.filter((k) => k === "KNAVERY.Notify.GmOnlyField").length };
    } finally {
      if (hadOwn) ui.notifications.warn = prevWarn;
      else delete ui.notifications.warn;
    }
  }, [locked.mule, TIME_SCALE], { label: "Alice's writes to the mule's locked fields" }) : { skipped: "Alice's client does not own the mule" };
  // Her Max HP is the last write that may land: once the GM's client has it, nothing of hers is still on the way.
  const hpLanded = writes.expanded === "done" ? await gm.waitForFunction((m) => game.actors.get(m)?.system.hp.max === 4,
    locked.mule, { timeout: T(10000) }).then(() => true, () => false) : false;
  await gm.waitForTimeout(T(1000));
  const afterAlice = await gmReads(locked.mule);
  // Her mule sheet, on its first page: the four inputs disabled, its name and HP not.
  const muleSheet = await openSheet(alice, locked.mule);
  await alice.evaluate((m) => game.actors.get(m).sheet.changeTab("knave", "primary"), locked.mule);
  const inputs = await alice.evaluate((s) => {
    const root = document.querySelector(s);
    const off = (name) => { const el = root?.querySelector(`[name="${name}"]`); return el ? el.disabled : null; };
    return {
      role: off("system.role"), speed: off("system.speed"), capacity: off("system.capacity"), crew: off("system.crew"),
      name: off("name"), hpMax: off("system.hp.max"), employer: off("system.employer"),
    };
  }, muleSheet);
  // The GM's own write to its slots goes through, and reaches Alice's open sheet (its input still disabled).
  const gmRes = await writeInPage(gm, ([m, scale]) => Promise.race([
    game.actors.get(m).update({ "system.capacity": 60 }).then(() => "done", (e) => `threw: ${e?.message ?? e}`),
    new Promise((r) => setTimeout(() => r("timeout"), 10000 * scale)),
  ]), [locked.mule, TIME_SCALE], { label: "the GM's write to the mule's slots" });
  const gmWrite = { res: gmRes, ...(await gmReads(locked.mule)) };
  const reached = await alice.waitForFunction((s) => {
    const el = document.querySelector(`${s} [name="system.capacity"]`);
    return el?.value === "60" ? { value: el.value, disabled: el.disabled } : false;
  }, muleSheet, { timeout: T(10000) }).then((h) => h.jsonValue(), () => null);
  // The hireling: her Role select (usable) offers no Animal or vehicle; her change of its role to one, with slots and a
  // morale that may change riding along, keeps only the morale.
  const hireSheet = await openSheet(alice, locked.hire);
  await alice.evaluate((h) => game.actors.get(h).sheet.changeTab("knave", "primary"), locked.hire);
  const roleSelect = await alice.evaluate((s) => {
    const sel = document.querySelector(`${s} select[name="system.role"]`);
    return sel ? { disabled: sel.disabled, transport: !!sel.querySelector('option[value="transport"]'), n: sel.options.length } : null;
  }, hireSheet);
  const hireWrite = await writeInPage(alice, async ([h, scale]) => {
    const res = await Promise.race([
      game.actors.get(h).update({ "system.role": "transport", "system.capacity": 40, "system.morale": 8 })
        .then(() => "done", (e) => `threw: ${e?.message ?? e}`),
      new Promise((r) => setTimeout(() => r("timeout"), 10000 * scale)),
    ]);
    return { res };
  }, [locked.hire, TIME_SCALE], { label: "Alice's write to the hireling's role" });
  const moraleLanded = hireWrite.res === "done" ? await gm.waitForFunction((h) => game.actors.get(h)?.system.morale === 8,
    locked.hire, { timeout: T(10000) }).then(() => true, () => false) : false;
  await gm.waitForTimeout(T(1000));
  const hireAfter = await gm.evaluate((h) => {
    const s = game.actors.get(h)?.system;
    return s ? { role: s.role, capacity: s.capacity, morale: s.morale } : null;
  }, locked.hire);
  lockStep = { aliceOwns, writes, hpLanded, afterAlice, inputs, gmWrite, reached, roleSelect, hireWrite, moraleLanded, hireAfter };
} catch (e) {
  // A wait that timed out fails the step's checks (with the reason) instead of ending the probe.
  lockStep = { error: String(e?.message ?? e).split("\n")[0] };
} finally {
  await alice.evaluate((list) => {
    for (const id of list) game.actors.get(id)?.sheet?.close();
  }, [locked?.mule, locked?.hire].filter(Boolean)).catch(() => {});
  await writeInPage(gm, async ([list, keep, scale]) => {
    // By id, else by name (a setup that threw after making them).
    const made = list.length ? list.map((id) => game.actors.get(id)).filter(Boolean)
      : game.actors.filter((x) => ["Probe Locked Mule", "Probe Locked Hireling"].includes(x.name));
    for (const actor of made) {
      await actor.sheet?.close();
      await actor.delete();
    }
    for (let i = 0; i < 2; i++) {
      const fresh = game.messages.filter((x) => !keep.includes(x.id)).map((x) => x.id);
      if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
      await new Promise((res) => setTimeout(res, 500 * scale));
    }
  }, [[locked?.mule, locked?.hire].filter(Boolean), lockKeep, TIME_SCALE], { label: "the locked-fields step cleaned up" }).catch(() => {});
}
const lk = lockStep ?? {};
ok(lk.aliceOwns && lk.writes?.flat === "done" && lk.writes.expanded === "done" && lk.hpLanded
  && lk.afterAlice?.capacity === 50 && lk.afterAlice.crew === 1 && lk.afterAlice.speed === "40'" && lk.afterAlice.role === "transport"
  && lk.afterAlice.hpMax === 4 && lk.writes.warned >= 1,
"Alice's writes to her mule's slots, crew, speed and role, flat and expanded, change none of them as the GM reads them, while her Max HP in the same write lands, and she is warned",
JSON.stringify({ error: lk.error, aliceOwns: lk.aliceOwns, writes: lk.writes, hpLanded: lk.hpLanded, afterAlice: lk.afterAlice }));
ok(lk.inputs?.role === true && lk.inputs.speed === true && lk.inputs.capacity === true && lk.inputs.crew === true
  && lk.inputs.name === false && lk.inputs.hpMax === false && lk.inputs.employer === true,
"on Alice's open mule sheet its Role, Speed, Slots and Crew are disabled, as Belongs to is, and its name and HP are not",
JSON.stringify({ error: lk.error, inputs: lk.inputs }));
ok(lk.gmWrite?.capacity === 60 && lk.reached?.value === "60" && lk.reached.disabled === true,
  "the GM's own write to the mule's slots goes through and reaches Alice's sheet, where the input stays disabled",
  JSON.stringify({ error: lk.error, gmWrite: lk.gmWrite, reached: lk.reached }));
ok(lk.roleSelect?.disabled === false && lk.roleSelect.transport === false && lk.hireWrite?.res === "done" && lk.moraleLanded
  && lk.hireAfter?.role === "hireling" && lk.hireAfter.capacity === 0 && lk.hireAfter.morale === 8,
"on a hireling Alice owns, her Role select offers no Animal or vehicle, and her change of its role to one, with slots, is dropped while the morale beside it lands",
JSON.stringify({ error: lk.error, roleSelect: lk.roleSelect, hireWrite: lk.hireWrite, moraleLanded: lk.moraleLanded, hireAfter: lk.hireAfter }));

// 15b. A mule still waiting for its Lead out (user ruling 2026-12-13, "close the mule gap"): the transport row on Alice's
// knave keeps what it was bought with. Her write to its Capacity, Crew and Speed changes none of them as the GM reads
// them, while its name in the same write lands, and she is warned; its item sheet shows those three disabled for her;
// the GM's own write goes through. The row and every chat card the step made are deleted.
const waitKeep = await gm.evaluate(() => game.messages.map((m) => m.id));
let waiting = null;
let waitStep = null;
try {
  waiting = await writeInPage(gm, async (a) => {
    const [row] = await game.actors.get(a).createEmbeddedDocuments("Item", [
      { name: "Probe Waiting Cart", type: "transport", system: { capacity: 200, crew: 1, speed: "30'" } },
    ], { knNoLog: true });
    return row.id;
  }, ids.a, { label: "the waiting cart row made" });
  const rowReads = () => gm.evaluate(([a, r]) => {
    const it = game.actors.get(a)?.items.get(r);
    return it ? { name: it.name, capacity: it.system.capacity, crew: it.system.crew, speed: it.system.speed } : null;
  }, [ids.a, waiting]);
  const aliceHas = await alice.waitForFunction(([a, r]) => game.actors.get(a)?.items.get(r)?.isOwner === true,
    [ids.a, waiting], { timeout: T(10000) }).then(() => true, () => false);
  const write = aliceHas ? await writeInPage(alice, async ([a, r, scale]) => {
    const warns = [];
    const hadOwn = Object.hasOwn(ui.notifications, "warn");
    const prevWarn = ui.notifications.warn;
    ui.notifications.warn = function (msg, opts) { warns.push(String(msg)); return prevWarn.call(this, msg, opts); };
    try {
      const res = await Promise.race([
        game.actors.get(a).items.get(r).update({ name: "Probe Waiting Wagon", system: { capacity: 800, crew: 9, speed: "99'" } })
          .then(() => "done", (e) => `threw: ${e?.message ?? e}`),
        new Promise((done) => setTimeout(() => done("timeout"), 10000 * scale)),
      ]);
      return { res, warned: warns.filter((k) => k === "KNAVERY.Notify.GmOnlyField").length };
    } finally {
      if (hadOwn) ui.notifications.warn = prevWarn;
      else delete ui.notifications.warn;
    }
  }, [ids.a, waiting, TIME_SCALE], { label: "Alice's write to the waiting cart" }) : { skipped: "Alice's client does not own the row" };
  // The name is the last write that may land: once the GM's client has it, nothing of hers is still on the way.
  const nameLanded = write.res === "done" ? await gm.waitForFunction(([a, r]) => game.actors.get(a)?.items.get(r)?.name === "Probe Waiting Wagon",
    [ids.a, waiting], { timeout: T(10000) }).then(() => true, () => false) : false;
  await gm.waitForTimeout(T(1000));
  const afterAlice = await rowReads();
  // Its item sheet in Alice's client: the three inputs disabled, its name not.
  const sheetSel = await writeInPage(alice, async ([a, r]) => {
    const s = game.actors.get(a).items.get(r).sheet;
    await s.render({ force: true });
    return `[id="${s.id}"]`;
  }, [ids.a, waiting], { label: "the waiting cart's sheet opened" });
  await alice.waitForSelector(`${sheetSel} [name="system.capacity"]`, { state: "attached", timeout: T(15000) });
  const inputs = await alice.evaluate((sel) => {
    const root = document.querySelector(sel);
    const off = (name) => { const el = root?.querySelector(`[name="${name}"]`); return el ? el.disabled : null; };
    return { capacity: off("system.capacity"), crew: off("system.crew"), speed: off("system.speed"), name: off("name") };
  }, sheetSel);
  const gmRes = await writeInPage(gm, ([a, r, scale]) => Promise.race([
    game.actors.get(a).items.get(r).update({ "system.capacity": 150 }).then(() => "done", (e) => `threw: ${e?.message ?? e}`),
    new Promise((done) => setTimeout(() => done("timeout"), 10000 * scale)),
  ]), [ids.a, waiting, TIME_SCALE], { label: "the GM's write to the waiting cart" });
  const gmWrite = { res: gmRes, ...(await rowReads()) };
  waitStep = { aliceHas, write, nameLanded, afterAlice, inputs, gmWrite };
} catch (e) {
  waitStep = { error: String(e?.message ?? e).split("\n")[0] };
} finally {
  await writeInPage(alice, ([a, r]) => game.actors.get(a)?.items.get(r)?.sheet?.close(), [ids.a, waiting], { label: "the waiting cart's sheet closed" }).catch(() => {});
  await writeInPage(gm, async ([a, r, keep, scale]) => {
    const actor = game.actors.get(a);
    const rows = r ? [actor?.items.get(r)].filter(Boolean)
      : (actor?.items.filter((i) => ["Probe Waiting Cart", "Probe Waiting Wagon"].includes(i.name)) ?? []);
    if (rows.length) await actor.deleteEmbeddedDocuments("Item", rows.map((i) => i.id), { knNoLog: true });
    for (let i = 0; i < 2; i++) {
      const fresh = game.messages.filter((x) => !keep.includes(x.id)).map((x) => x.id);
      if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
      await new Promise((res) => setTimeout(res, 500 * scale));
    }
  }, [ids.a, waiting, waitKeep, TIME_SCALE], { label: "the waiting-cart step cleaned up" }).catch(() => {});
}
const wt = waitStep ?? {};
ok(wt.aliceHas && wt.write?.res === "done" && wt.nameLanded && wt.afterAlice?.name === "Probe Waiting Wagon"
  && wt.afterAlice.capacity === 200 && wt.afterAlice.crew === 1 && wt.afterAlice.speed === "30'" && wt.write.warned >= 1,
"a mule waiting for its Lead out: Alice's write to its Capacity, Crew and Speed changes none of them, while its name in the same write lands, and she is warned",
JSON.stringify({ error: wt.error, aliceHas: wt.aliceHas, write: wt.write, nameLanded: wt.nameLanded, afterAlice: wt.afterAlice }));
ok(wt.inputs?.capacity === true && wt.inputs.crew === true && wt.inputs.speed === true && wt.inputs.name === false
  && wt.gmWrite?.res === "done" && wt.gmWrite.capacity === 150,
"its item sheet shows Alice its Capacity, Crew and Speed disabled and its name not, and the GM's own write to its Capacity goes through",
JSON.stringify({ error: wt.error, inputs: wt.inputs, gmWrite: wt.gmWrite }));

// 16. Dropped Items (user, 2026-12-20, after Vaults of Varn): the world's pile, made at the GM's login in the Party
// folder and owned by everyone. Alice drops her equipped dagger from her own sheet: it lands on the pile unequipped,
// stamped with the active scene and her knave, leaves her knave, and a public line names it (no change-log card).
// Bob sees it under the scene on the pile's sheet, has Take but no Delete, reads its item sheet only, cannot rename or
// delete the pile, and takes it onto his knave, the stamp gone. With no active scene a drop lands under "No scene";
// the GM's Delete removes it. The scene, the items and every chat card the step made are put back.
const PILE = "/systems/base-knavery/module/dropped.js";
const dropKeep = await gm.evaluate(() => game.messages.map((m) => m.id));
// The scene active before the step, read outside it: a setup that throws after activating its own still puts it back.
const sceneKeep = await gm.evaluate(() => game.scenes.active?.id ?? null);
let drop = null;
let dropStep = null;
try {
  await gm.waitForFunction(() => game.actors.some((a) => a.type === "pile" && a.getFlag("base-knavery", "droppedItems") === true),
    null, { timeout: T(20000) }).catch(() => {});
  drop = await writeInPage(gm, async ([p, party, a]) => {
    const { findDroppedItems } = await import(p);
    const { partyFolder } = await import(party);
    const pile = findDroppedItems();
    const scene = await Scene.create({ name: "Probe Drop Scene", width: 1000, height: 1000, grid: { size: 100 }, tokenVision: false });
    await scene.activate();
    const knave = game.actors.get(a);
    // By name: from 14.369 a create's documents may come back out of order.
    const made = await knave.createEmbeddedDocuments("Item", [
      { name: "Probe Drop Dagger", type: "weapon", system: { slots: 1, equipped: true, damage: "d6" } },
      { name: "Probe Drop Chalk", type: "item", system: { slots: 1, quantity: 3 } },
    ], { knNoLog: true });
    const dagger = made.find((i) => i.name === "Probe Drop Dagger");
    const chalk = made.find((i) => i.name === "Probe Drop Chalk");
    return {
      pile: pile ? {
        id: pile.id, name: pile.name, type: pile.type, inParty: !!pile.folder && pile.folder.id === partyFolder()?.id,
        owner: pile.ownership.default === CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER, linked: pile.prototypeToken.actorLink === true,
        // The system's chest, white on a black square, never core's white-on-nothing chest (user, 2026-12-21).
        img: pile.img, token: pile.prototypeToken.texture.src,
      } : null,
      scene: scene.id, dagger: dagger.id, chalk: chalk.id, equipped: dagger.system.equipped,
    };
  }, [PILE, PARTY, ids.a], { label: "the drop step's scene and items made" });
  if (!drop.pile) throw new Error("the world has no Dropped Items");
  const pileId = drop.pile.id;
  // Foundry's white icons on parchment (user, 2026-12-21): a world item with core's chest sits on a black tile in the
  // Items sidebar; the pile's own picture, the system's chest, needs none.
  drop.tile = await writeInPage(gm, async ([pileId, scale]) => {
    const wait = (ms) => new Promise((res) => setTimeout(res, ms * scale));
    const item = await Item.implementation.create({ name: "Probe Core Icon", type: "item", img: "icons/svg/chest.svg" });
    try {
      ui.sidebar.changeTab("items", "primary");
      await wait(600);
      const thumb = document.querySelector(`#items .directory-item[data-entry-id="${item.id}"] img.thumbnail`);
      ui.sidebar.changeTab("actors", "primary");
      await wait(600);
      const pileThumb = document.querySelector(`#actors .directory-item[data-entry-id="${pileId}"] img.thumbnail`);
      return {
        core: thumb ? getComputedStyle(thumb).backgroundColor : null,
        pile: pileThumb ? getComputedStyle(pileThumb).backgroundColor : null,
        pileSrc: pileThumb?.getAttribute("src") ?? null,
      };
    } finally {
      await item.delete();
      ui.sidebar.changeTab("chat", "primary");
    }
  }, [pileId, TIME_SCALE], { label: "the sidebar's core-icon tile" }).catch((e) => ({ error: String(e?.message ?? e) }));
  // Alice drops the dagger from her own sheet, once her client has it and the scene.
  await alice.waitForFunction(([a, d, s]) => !!game.actors.get(a)?.items.get(d) && game.scenes.active?.id === s,
    [ids.a, drop.dagger, drop.scene], { timeout: T(15000) });
  const dropSheet = await openSheet(alice, ids.a);
  await alice.evaluate((id) => game.actors.get(id).sheet.changeTab("inventory", "primary"), ids.a);
  const dropRow = `${dropSheet} .knavery-items-list-row[data-item-id="${drop.dagger}"]`;
  await alice.waitForSelector(`${dropRow} [data-action="itemDrop"]`, { state: "visible", timeout: T(10000) });
  await alice.locator(dropRow).screenshot({ path: path.join(OUT, "drop-control.png") }).catch(() => {});
  await alice.locator(`${dropRow} [data-action="itemDrop"]`).click();
  // The chat line is the drop's last write.
  const lined = await gm.waitForFunction(() => game.messages.contents.some((m) => m.getFlag("base-knavery", "droppedLine")
    && /Probe Drop Dagger/.test(m.content)), null, { timeout: T(15000) }).then(() => true, () => false);
  await gm.waitForTimeout(T(1000));
  const landed = await gm.evaluate(([p, a, d, keep]) => {
    const pile = game.actors.get(p);
    const copy = pile?.items.find((i) => i.name === "Probe Drop Dagger");
    const fresh = game.messages.filter((m) => !keep.includes(m.id));
    const line = fresh.find((m) => m.getFlag("base-knavery", "droppedLine"));
    return {
      copy: copy ? { id: copy.id, equipped: copy.system.equipped, flag: copy.getFlag("base-knavery", "dropped") ?? null } : null,
      left: !!game.actors.get(a)?.items.get(d),
      line: line ? { text: line.content.replace(/<[^>]+>/g, "").trim(), whisper: line.whisper.length, speaker: line.speaker?.alias ?? "" } : null,
      logCards: fresh.filter((m) => m.getFlag("base-knavery", "changeLog")).length,
    };
  }, [pileId, ids.a, drop.dagger, dropKeep]);
  const bobLine = await bob.waitForFunction(() => game.messages.contents.some((m) => m.getFlag("base-knavery", "droppedLine")
    && /Probe Drop Dagger/.test(m.content) && m.visible), null, { timeout: T(10000) }).then(() => true, () => false);
  await writeInPage(alice, (id) => game.actors.get(id).sheet.close(), ids.a, { label: "Alice's sheet closed after the drop" });

  // Bob on the pile's sheet.
  const copyId = landed.copy?.id ?? null;
  const pileSel = await writeInPage(bob, async (p) => { const s = game.actors.get(p).sheet; await s.render({ force: true }); return `[id="${s.id}"]`; },
    pileId, { label: "the pile's sheet opened for Bob" });
  const bobRow = `${pileSel} .kn-pile-row[data-item-id="${copyId}"]`;
  await bob.waitForSelector(bobRow, { state: "visible", timeout: T(10000) });
  const bobView = await bob.evaluate(([sel, row]) => {
    const r = document.querySelector(row);
    return {
      group: r?.closest(".kn-pile-group")?.querySelector(".kn-pile-scene")?.textContent.trim() ?? "",
      by: r?.querySelector(".kn-pile-by")?.textContent.trim() ?? "",
      take: !!r?.querySelector('[data-action="pileTake"]'),
      del: !!r?.querySelector('[data-action="pileDelete"]'),
      nameLocked: document.querySelector(`${sel} input[name="name"]`)?.disabled ?? null,
    };
  }, [pileSel, bobRow]);
  await bob.locator(pileSel).screenshot({ path: path.join(OUT, "dropped-items.png") }).catch(() => {});
  // Its item sheet, in Bob's client: read only.
  const itemRead = await writeInPage(bob, async ([p, c]) => {
    const s = game.actors.get(p).items.get(c).sheet;
    await s.render({ force: true });
    const out = { editable: s.isEditable, name: s.element?.querySelector('[name="name"]')?.disabled ?? null };
    await s.close();
    return out;
  }, [pileId, copyId], { label: "the dropped dagger's sheet opened for Bob" });
  // Bob's rename and delete of the pile itself: dropped, with the warning.
  const forged = await writeInPage(bob, async ([p, scale]) => {
    const warns = [];
    const hadOwn = Object.hasOwn(ui.notifications, "warn");
    const prevWarn = ui.notifications.warn;
    ui.notifications.warn = function (msg, opts) { warns.push(String(msg)); return prevWarn.call(this, msg, opts); };
    const bound = (promise) => Promise.race([promise.then(() => "done", (e) => `threw: ${e?.message ?? e}`),
      new Promise((done) => setTimeout(() => done("timeout"), 10000 * scale))]);
    try {
      const rename = await bound(game.actors.get(p).update({ name: "Probe Bob's Pile" }));
      const del = await bound(game.actors.get(p).delete());
      return { rename, del, warned: warns.filter((k) => k === "KNAVERY.Dropped.Protected").length };
    } finally {
      if (hadOwn) ui.notifications.warn = prevWarn;
      else delete ui.notifications.warn;
    }
  }, [pileId, TIME_SCALE], { label: "Bob's rename and delete of the pile" });
  await gm.waitForTimeout(T(1000));
  const pileAfter = await gm.evaluate(([p, name]) => ({ there: !!game.actors.get(p), name: game.actors.get(p)?.name === name }), [pileId, drop.pile.name]);

  // Bob takes it: onto his knave (his only one, or the one he picks in the chooser).
  await bob.locator(`${bobRow} [data-action="pileTake"]`).click();
  await bob.waitForSelector(".kn-take-ask select[name=\"who\"]", { state: "visible", timeout: T(2500) }).then(async () => {
    await bob.locator(".kn-take-ask select[name=\"who\"]").selectOption(ids.b);
    await bob.locator(".kn-take-ask button[data-action=\"take\"]").click();
  }, () => {});
  const taken = await gm.waitForFunction(([p, c, b]) => !game.actors.get(p)?.items.get(c)
    && game.actors.get(b)?.items.some((i) => i.name === "Probe Drop Dagger"), [pileId, copyId, ids.b], { timeout: T(15000) })
    .then(() => true, () => false);
  const onBob = await gm.evaluate((b) => {
    const it = game.actors.get(b)?.items.find((i) => i.name === "Probe Drop Dagger");
    return it ? { flag: it.getFlag("base-knavery", "dropped") ?? null } : null;
  }, ids.b);

  // No active scene: Alice's drop lands under "No scene"; then the GM's Delete.
  await writeInPage(gm, (s) => game.scenes.get(s).update({ active: false }), drop.scene, { label: "the drop scene put away" });
  await alice.waitForFunction(() => !game.scenes.active, null, { timeout: T(10000) });
  await writeInPage(alice, ([a, c]) => game.knavery.dropItem(game.actors.get(a).items.get(c)), [ids.a, drop.chalk], { label: "Alice drops the chalk with no scene" });
  const chalkCopy = await gm.waitForFunction((p) => game.actors.get(p)?.items.find((i) => i.name === "Probe Drop Chalk")?.id ?? null,
    pileId, { timeout: T(10000) }).then((h) => h.jsonValue(), () => null);
  const chalkRow = `${pileSel} .kn-pile-row[data-item-id="${chalkCopy}"]`;
  const noScene = await bob.waitForSelector(chalkRow, { state: "visible", timeout: T(10000) }).then(() => bob.evaluate((row) => {
    const r = document.querySelector(row);
    return { group: r?.closest(".kn-pile-group")?.querySelector(".kn-pile-scene")?.textContent.trim() ?? "", qty: r?.querySelector(".kn-pile-qty")?.textContent.trim() ?? "" };
  }, chalkRow), () => null);
  const chalkFlag = await gm.evaluate(([p, c]) => game.actors.get(p)?.items.get(c)?.getFlag("base-knavery", "dropped") ?? null, [pileId, chalkCopy]);
  // The GM's Delete, from the pile's sheet, through its confirm.
  const gmPile = await writeInPage(gm, async (p) => { const s = game.actors.get(p).sheet; await s.render({ force: true }); return `[id="${s.id}"]`; },
    pileId, { label: "the pile's sheet opened for the GM" });
  const gmRow = `${gmPile} .kn-pile-row[data-item-id="${chalkCopy}"]`;
  await gm.waitForSelector(`${gmRow} [data-action="pileDelete"]`, { state: "visible", timeout: T(10000) });
  await gm.locator(`${gmRow} [data-action="pileDelete"]`).click();
  await gm.waitForSelector(".application.dialog button[data-action=\"yes\"]", { state: "visible", timeout: T(10000) });
  await gm.locator(".application.dialog button[data-action=\"yes\"]").click();
  const gmDeleted = await gm.waitForFunction(([p, c]) => !game.actors.get(p)?.items.get(c), [pileId, chalkCopy], { timeout: T(10000) })
    .then(() => true, () => false);
  dropStep = { landed, lined, bobLine, bobView, itemRead, forged, pileAfter, taken, onBob, noScene, chalkFlag, gmDeleted };
} catch (e) {
  // A wait that timed out fails the step's checks (with the reason) instead of ending the probe.
  dropStep = { error: String(e?.message ?? e).split("\n")[0] };
} finally {
  for (const page of [alice, bob, gm]) {
    await writeInPage(page, async () => {
      for (const app of [...foundry.applications.instances.values()]) {
        const doc = app.document;
        if (doc?.type === "pile" || doc?.parent?.type === "pile" || app instanceof foundry.applications.api.DialogV2) await app.close();
      }
    }, null, { label: "the pile's windows closed" }).catch(() => {});
  }
  await writeInPage(gm, async ([d, a, b, keep, scale, before]) => {
    if (before && !game.scenes.get(before)?.active) await game.scenes.get(before)?.activate();
    if (d?.scene) await game.scenes.get(d.scene)?.delete();
    else for (const s of game.scenes.filter((x) => x.name === "Probe Drop Scene")) await s.delete();
    const names = ["Probe Drop Dagger", "Probe Drop Chalk"];
    for (const actor of [game.actors.get(a), game.actors.get(b), ...game.actors.filter((x) => x.type === "pile")].filter(Boolean)) {
      const rows = actor.items.filter((i) => names.includes(i.name)).map((i) => i.id);
      if (rows.length) await actor.deleteEmbeddedDocuments("Item", rows, { knNoLog: true });
    }
    for (let i = 0; i < 2; i++) {
      const fresh = game.messages.filter((x) => !keep.includes(x.id)).map((x) => x.id);
      if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
      await new Promise((res) => setTimeout(res, 500 * scale));
    }
  }, [drop, ids.a, ids.b, dropKeep, TIME_SCALE, sceneKeep], { label: "the drop step cleaned up" }).catch(() => {});
}
const dr = dropStep ?? {};
ok(drop?.pile?.type === "pile" && drop.pile.inParty && drop.pile.owner && drop.pile.linked && drop.pile.name === "Dropped Items",
  "the world has Dropped Items: an item pile in the Party folder, Owner for everyone, its token linked", JSON.stringify({ error: dr.error, pile: drop?.pile }));
ok(drop?.pile?.img === "systems/base-knavery/icons/chest.svg" && drop.pile.token === drop.pile.img
  && drop.tile?.core === "rgb(0, 0, 0)" && drop.tile.pileSrc === drop.pile.img && drop.tile.pile !== "rgb(0, 0, 0)",
  "Dropped Items wears the system's chest (white on a black square, its token too), readable on the parchment sidebar; a world item with Foundry's white chest sits on a black tile there",
  JSON.stringify({ error: dr.error, pile: drop?.pile, tile: drop?.tile }));
ok(drop?.equipped === true && dr.lined && dr.landed?.copy && dr.landed.copy.equipped === false && dr.landed.copy.flag?.scene === drop.scene
  && dr.landed.copy.flag.by === "Probe Alice PC" && dr.landed.left === false,
"Alice's Drop puts her equipped dagger on Dropped Items, unequipped, stamped with the active scene and her knave, and takes it off her knave",
JSON.stringify({ error: dr.error, equipped: drop?.equipped, lined: dr.lined, landed: dr.landed }));
ok(dr.landed?.line?.whisper === 0 && /Probe Alice PC drops Probe Drop Dagger in Probe Drop Scene/.test(dr.landed.line.text)
  && dr.landed.line.speaker === "Probe Alice PC" && dr.bobLine && dr.landed.logCards === 0,
"the drop's chat line, spoken by her knave, names the dagger and the scene, reaches Bob, and no change-log card is posted",
JSON.stringify({ error: dr.error, line: dr.landed?.line, bobLine: dr.bobLine, logCards: dr.landed?.logCards }));
ok(dr.bobView?.group === "Probe Drop Scene" && /Probe Alice PC/.test(dr.bobView.by) && dr.bobView.take && !dr.bobView.del && dr.bobView.nameLocked === true
  && dr.itemRead?.editable === false && dr.itemRead.name === true,
"on the pile's sheet Bob finds the dagger under the scene, dropped by Alice's knave, with Take and no Delete; its item sheet is read only to him",
JSON.stringify({ error: dr.error, bobView: dr.bobView, itemRead: dr.itemRead }));
ok(dr.forged?.rename === "done" && dr.forged.warned >= 1 && dr.pileAfter?.there && dr.pileAfter.name,
  "Bob's rename and delete of Dropped Items change nothing, and he is warned", JSON.stringify({ error: dr.error, forged: dr.forged, pileAfter: dr.pileAfter }));
ok(dr.taken && dr.onBob && dr.onBob.flag === null, "Bob's Take moves the dagger onto his knave, the drop's stamp gone",
  JSON.stringify({ error: dr.error, taken: dr.taken, onBob: dr.onBob }));
ok(dr.noScene?.group === "No scene" && dr.noScene.qty === "×3" && dr.chalkFlag && dr.chalkFlag.scene === null && dr.gmDeleted,
  "with no active scene Alice's drop lands under No scene, its whole stack, and the GM's Delete removes it",
  JSON.stringify({ error: dr.error, noScene: dr.noScene, chalkFlag: dr.chalkFlag, gmDeleted: dr.gmDeleted }));

// 17. The GM sends the Defend window (user, 2026-12-20): from the dashboard's Requests page, Defend roll for Alice's knave
// against the goblin with Attacker has Advantage, her window opens on the goblin (which she may change) with that one
// button and the reason, her card says Attacker has advantage and the log takes its result. From the goblin's Attack
// window, the GM's: Let the player defend shows ticked, naming Alice; Roll with Advantage and a +2 post no attack card,
// and Alice's window opens locked to the goblin's spear, its edge Attacker has advantage and −2; her roll lands in the log.
// Unticked, the GM's roll posts the usual attack card and Alice gets no window. Bob's forged request opens nothing.
const defKeep = await gm.evaluate(() => ({
  messages: game.messages.map((m) => m.id), scene: game.scenes.active?.id ?? null,
  settings: Object.fromEntries(["defend-roll", "roll-damage-default"].map((k) => [k, game.settings.get("base-knavery", k)])),
}));
// Alice's chat mode, public for the step (a blind roll would hide her own card's content), put back after.
const aliceMode = await alice.evaluate(() => game.settings.get("core", "messageMode"));
let def = null;
let defStep = null;
try {
  def = await writeInPage(gm, async (a) => {
    const ns = "base-knavery";
    if (!game.settings.get(ns, "defend-roll")) await game.settings.set(ns, "defend-roll", true);
    if (game.settings.get(ns, "roll-damage-default")) await game.settings.set(ns, "roll-damage-default", false);
    const goblin = await Actor.create({
      name: "Probe Defend Goblin", type: "npc", ownership: { default: 0 }, prototypeToken: { actorLink: true },
      system: { role: "monster", level: 2, hp: { value: 6, max: 6 } },
    });
    const [spear] = await goblin.createEmbeddedDocuments("Item", [
      { name: "Probe Defend Spear", type: "weapon", system: { damage: "d6", attackType: "melee", hands: 1, equipped: true } },
    ], { knNoLog: true });
    const scene = await Scene.create({ name: "Probe Defend Request Scene", width: 1000, height: 800, grid: { size: 100 }, tokenVision: false });
    const { HOSTILE, FRIENDLY } = CONST.TOKEN_DISPOSITIONS;
    const knaveTok = (await game.actors.get(a).getTokenDocument({ x: 100, y: 100, disposition: FRIENDLY, actorLink: true })).toObject();
    const goblinTok = (await goblin.getTokenDocument({ x: 300, y: 100, disposition: HOSTILE, displayName: CONST.TOKEN_DISPLAY_MODES.HOVER })).toObject();
    const placed = await scene.createEmbeddedDocuments("Token", [knaveTok, goblinTok]);
    await scene.activate();
    return {
      scene: scene.id, goblin: goblin.id, spear: spear.id,
      knaveTok: placed.find((t) => t.actorId === a)?.id ?? null, goblinTok: placed.find((t) => t.actorId === goblin.id)?.id ?? null,
      aliceId: game.users.getName("Alice").id,
    };
  }, ids.a, { label: "the defend request step's scene made" });
  for (const page of [gm, alice]) {
    await page.waitForFunction(([s, toks]) => canvas.ready && canvas.scene?.id === s && toks.every((t) => canvas.tokens.get(t)),
      [def.scene, [def.knaveTok, def.goblinTok]], { timeout: T(30000) });
  }
  await alice.waitForFunction(() => game.settings.get("base-knavery", "defend-roll") === true, null, { timeout: T(10000) });
  await writeInPage(alice, () => game.settings.set("core", "messageMode", "public"), null, { label: "Alice's chat mode public for the defend requests" });
  // Alice presses one of her Defend window's buttons, its d20 fixed at 15: the card it posts.
  const aliceDefends = (action) => writeInPage(alice, async ([act, scale]) => {
    const until = async (fn, ms) => { const end = Date.now() + ms * scale; let v = fn(); while (!v && Date.now() < end) { await new Promise((r) => setTimeout(r, 100)); v = fn(); } return v; };
    const dlg = await until(() => document.querySelector(".knavery-defend-prompt"), 15000);
    if (!dlg) return { open: false };
    const form = dlg.querySelector("form") ?? dlg;
    const out = {
      open: true, reason: form.querySelector(".roll-reason")?.textContent.trim() ?? "", locked: form.querySelector(".roll-locked-edge")?.textContent.trim() ?? "",
      footer: [...dlg.querySelectorAll("footer button")].map((b) => {
        const sub = b.querySelector(".kn-edge-sub")?.textContent.trim() ?? "";
        return { action: b.dataset.action, text: b.textContent.replace(sub, "").trim(), sub };
      }),
      attacker: form.querySelector('select[name="attacker"]')?.value ?? null, attackerLocked: form.querySelector('select[name="attacker"]')?.disabled ?? null,
      rows: [...form.querySelectorAll('input[name="defendAttack"]')].map((i) => ({ value: i.value, checked: i.checked, disabled: i.disabled })),
      modifier: form.querySelector('input[name="modifier"]')?.value ?? null, modifierLocked: form.querySelector('input[name="modifier"]')?.readOnly ?? null,
    };
    const before = new Set(game.messages.map((m) => m.id));
    const real = CONFIG.Dice.randomUniform;
    CONFIG.Dice.randomUniform = () => (20.5 - 15) / 20;
    let m = null;
    try {
      dlg.querySelector(`footer button[data-action="${act}"]`)?.click();
      m = await until(() => game.messages.contents.findLast((x) => !before.has(x.id) && x.getFlag("base-knavery", "defend")), 8000);
    } finally { CONFIG.Dice.randomUniform = real; }
    const f = m?.getFlag("base-knavery", "defend") ?? null;
    const card = m ? (await m.renderHTML()).querySelector(".knavery-roll-card") : null;
    out.card = m ? {
      edge: card?.querySelector(".card-edge")?.textContent.trim() ?? "", formula: card?.querySelector(".dice-formula")?.textContent.trim() ?? "",
      requestId: f?.requestId ?? null, attacker: f?.attacker ?? null, attack: f?.attack ?? null, success: f?.success ?? null,
    } : null;
    return out;
  }, [action, TIME_SCALE], { label: "Alice's defend from the GM's request" });
  // The newest entry on the dashboard's Results, once it is this request's (its head with or without the reason) and has
  // a result: an earlier entry that already has one is never read for it.
  const logged = async (reason) => {
    await gm.waitForFunction((why) => {
      const req = document.querySelector("#knavery-gm-dashboard .request-log .request");
      const head = req?.querySelector(".request-head")?.textContent ?? "";
      return /Defend against/.test(head) && head.includes("lunges") === !!why && !!req.querySelector("li:is(.state-success, .state-failure)");
    }, reason, { timeout: T(15000) }).catch(() => {});
    return gm.evaluate(() => {
      const req = document.querySelector("#knavery-gm-dashboard .request-log .request");
      const li = req?.querySelector("li");
      return { head: req?.querySelector(".request-head")?.textContent.replace(/\s+/g, " ").trim() ?? "", state: li?.className ?? "", note: li?.querySelector(".request-note")?.textContent.trim() ?? "" };
    });
  };

  // A. The Requests page.
  await writeInPage(gm, () => game.knavery.openDashboard("requests"), null, { label: "the dashboard opened on Requests for a defend roll" });
  await gm.waitForSelector("#knavery-gm-dashboard select[name=\"check\"]", { timeout: T(10000) });
  await gm.evaluate((a) => {
    for (const b of document.querySelectorAll('#knavery-gm-dashboard input[name="pc"]')) b.checked = b.value === a;
  }, ids.a);
  await gm.locator('#knavery-gm-dashboard select[name="check"]').selectOption("defend:roll");
  const page = await gm.evaluate(() => {
    const root = document.querySelector("#knavery-gm-dashboard");
    const shown = (sel) => [...root.querySelectorAll(sel)].some((el) => !el.closest("[hidden]"));
    return {
      difficulty: shown(".dash-request-difficulty"), edge: shown(".dash-request-edge"), defend: shown(".dash-request-defend"),
      attackers: [...root.querySelectorAll('select[name="defendAttacker"] option')].map((o) => o.textContent.trim()),
      edges: [...root.querySelectorAll('select[name="defendEdge"] option')].map((o) => o.textContent.trim()),
    };
  });
  // Set as a choice would (the Attacker list refills itself on focus, which a scripted pick need not wait for).
  await gm.evaluate((tok) => {
    for (const [name, value] of [["defendAttacker", tok], ["defendEdge", "disadvantage"]]) {
      const sel = document.querySelector(`#knavery-gm-dashboard select[name="${name}"]`);
      if (sel) { sel.value = value; sel.dispatchEvent(new Event("change", { bubbles: true })); }
    }
  }, def.goblinTok);
  await gm.locator('#knavery-gm-dashboard input[name="reason"]').fill("Probe: the goblin lunges");
  await gm.locator("#knavery-gm-dashboard").screenshot({ path: path.join(OUT, "dashboard-defend.png") }).catch(() => {});
  await gm.locator('#knavery-gm-dashboard button[data-action="sendRequest"]').click();
  const fromPage = await aliceDefends("attackerAdvantage");
  const pageLog = await logged(true);
  const gmCard = await gm.evaluate((keep) => {
    const m = game.messages.contents.findLast((x) => !keep.includes(x.id) && /kind-request/.test(x.content) && /Defend against/.test(x.content));
    return m ? m.content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() : null;
  }, defKeep.messages);

  // B. The goblin's Attack window, the GM's, its target Alice's knave.
  const openAttack = () => writeInPage(gm, async ([g, w, tok, scale]) => {
    canvas.tokens.setTargets([tok], { mode: "replace" });
    const actor = game.actors.get(g);
    globalThis.knProbeAttack = game.knavery.rollAttack(actor, actor.items.get(w));
    const end = Date.now() + 10000 * scale;
    while (!document.querySelector(".knavery-roll-prompt") && Date.now() < end) await new Promise((r) => setTimeout(r, 100));
    const dlg = document.querySelector(".knavery-roll-prompt");
    const box = dlg?.querySelector(".kn-let-defend");
    return {
      open: !!dlg, target: dlg?.querySelector('select[name="target"]')?.value ?? null,
      box: box ? { shown: !box.hidden, checked: box.querySelector('input[name="letDefend"]')?.checked ?? null, hint: box.querySelector(".kn-let-defend-hint")?.textContent.trim() ?? "" } : null,
    };
  }, [def.goblin, def.spear, def.knaveTok, TIME_SCALE], { label: "the goblin's Attack window opened" });
  const attackCards = () => gm.evaluate((keep) => game.messages.filter((m) => !keep.includes(m.id) && m.getFlag("base-knavery", "attack")).length, defKeep.messages);
  const atk = await openAttack();
  await gm.locator(".knavery-roll-prompt").screenshot({ path: path.join(OUT, "attack-let-defend.png") }).catch(() => {});
  const cardsBefore = await attackCards();
  await gm.locator('.knavery-roll-prompt input[name="modifier"]').fill("2");
  await gm.locator('.knavery-roll-prompt footer button[data-action="advantage"]').click();
  await alice.waitForSelector(".knavery-defend-prompt", { timeout: T(15000) }).catch(() => {});
  await alice.locator(".knavery-defend-prompt").screenshot({ path: path.join(OUT, "defend-request.png") }).catch(() => {});
  const fromAttack = await aliceDefends("attackerAdvantage");
  const attackLog = await logged(false);
  const noCard = (await attackCards()) === cardsBefore;
  await writeInPage(gm, async () => { await globalThis.knProbeAttack; delete globalThis.knProbeAttack; return true; }, null, { label: "the GM's attack finished" });

  // C. Unticked: the GM rolls the attack.
  const atk2 = await openAttack();
  await gm.locator('.knavery-roll-prompt input[name="letDefend"]').uncheck();
  await gm.locator('.knavery-roll-prompt footer button[data-action="normal"]').click();
  const rolled = await gm.waitForFunction(([keep, n]) => game.messages.filter((m) => !keep.includes(m.id) && m.getFlag("base-knavery", "attack")).length > n,
    [defKeep.messages, cardsBefore], { timeout: T(10000) }).then(() => true, () => false);
  await writeInPage(gm, async () => { await globalThis.knProbeAttack; delete globalThis.knProbeAttack; return true; }, null, { label: "the GM's own attack finished" });
  await alice.waitForTimeout(T(1500));
  const quiet = await alice.evaluate(() => !document.querySelector(".knavery-defend-prompt"));

  // D. Bob's forged request for Alice's knave.
  await bob.evaluate(([a, tok, s, alc]) => game.socket.emit("system.base-knavery", {
    action: "requestRoll", kind: "defend", actorId: a, requestId: "probeForged", attackerId: tok, sceneId: s, edge: "normal", lock: true, recipients: [alc],
  }), [ids.a, def.goblinTok, def.scene, def.aliceId]);
  await alice.waitForTimeout(T(2000));
  const forgedQuiet = await alice.evaluate(() => !document.querySelector(".knavery-defend-prompt"));
  defStep = { page, fromPage, pageLog, gmCard, atk, fromAttack, attackLog, noCard, atk2, rolled, quiet, forgedQuiet };
} catch (e) {
  defStep = { error: String(e?.message ?? e).split("\n")[0] };
} finally {
  await writeInPage(alice, (mode) => game.settings.set("core", "messageMode", mode), aliceMode, { label: "Alice's chat mode put back" }).catch(() => {});
  for (const p of [alice, bob, gm]) {
    await writeInPage(p, async () => {
      for (const app of [...foundry.applications.instances.values()]) {
        if (app.element?.classList?.contains("knavery-roll-prompt")) await app.close();
      }
      canvas.tokens?.setTargets([], { mode: "replace" });
      delete globalThis.knProbeAttack;
    }, null, { label: "the defend request step's windows closed" }).catch(() => {});
  }
  await writeInPage(gm, async ([d, keep, scale]) => {
    const ns = "base-knavery";
    for (const [k, v] of Object.entries(keep.settings)) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
    if (keep.scene && !game.scenes.get(keep.scene)?.active) await game.scenes.get(keep.scene)?.activate();
    if (d?.scene) await game.scenes.get(d.scene)?.delete();
    else for (const s of game.scenes.filter((x) => x.name === "Probe Defend Request Scene")) await s.delete();
    for (const a of game.actors.filter((x) => x.name === "Probe Defend Goblin")) await a.delete();
    for (let i = 0; i < 2; i++) {
      const fresh = game.messages.filter((x) => !keep.messages.includes(x.id)).map((x) => x.id);
      if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
      await new Promise((res) => setTimeout(res, 500 * scale));
    }
  }, [def, defKeep, TIME_SCALE], { label: "the defend request step cleaned up" }).catch(() => {});
}
const df = defStep ?? {};
const oneButton = (w) => w?.footer?.length === 1 && w.footer[0].action === "attackerAdvantage"
  && w.footer[0].text === "Attacker has Advantage" && /^meet or beat \d+$/.test(w.footer[0].sub ?? "");
ok(df.page?.defend && !df.page.difficulty && !df.page.edge && JSON.stringify(df.page.attackers) === JSON.stringify(["The player chooses", "Probe Defend Goblin"])
  && JSON.stringify(df.page.edges) === JSON.stringify(["The player chooses", "Attacker has Advantage", "Straight Roll", "Attacker has Disadvantage"]),
"the Requests page's Defend roll hides the difficulty and the check's edge, and shows the Attacker (the scene's goblin, or the player's choice) and the edge in the attacker's words",
JSON.stringify({ error: df.error, page: df.page }));
ok(df.fromPage?.open && df.fromPage.reason === "Probe: the goblin lunges" && df.fromPage.locked === "The GM set this roll: Attacker has advantage."
  && oneButton(df.fromPage) && df.fromPage.attacker === def?.goblinTok && df.fromPage.attackerLocked === false
  && df.fromPage.card?.edge === "Attacker has advantage" && !!df.fromPage.card.requestId && df.fromPage.card.attacker === "Probe Defend Goblin",
"sent from the Requests page, Alice's Defend window opens on the goblin, which she may change, with the GM's reason and the one button Attacker has Advantage; her card says Attacker has advantage and answers the request",
JSON.stringify({ error: df.error, fromPage: df.fromPage }));
ok(/Defend against Probe Defend Goblin \(Attacker has advantage\)/.test(df.pageLog?.head ?? "") && /state-(success|failure)/.test(df.pageLog?.state ?? "")
  && /The attack (misses|hits)/.test(df.pageLog?.note ?? "") && /Defend against Probe Defend Goblin/.test(df.gmCard ?? "") && /Probe Alice PC: roll to defend\. Attacker has advantage\./.test(df.gmCard ?? ""),
"the dashboard's Results show the defend request with its edge and whether the attack missed or hit, and the table's card names the goblin, the knave and the edge",
JSON.stringify({ error: df.error, log: df.pageLog, card: df.gmCard }));
ok(df.atk?.open && df.atk.target === def?.knaveTok && df.atk.box?.shown && df.atk.box.checked === true && /^Alice will roll to defend instead\./.test(df.atk.box.hint),
"the goblin's Attack window, the GM's, aimed at Alice's knave, shows Let the player defend ticked, naming Alice",
JSON.stringify({ error: df.error, atk: df.atk }));
ok(df.noCard === true && df.fromAttack?.open && df.fromAttack.attackerLocked === true && df.fromAttack.attacker === def?.goblinTok
  && df.fromAttack.rows?.length === 1 && df.fromAttack.rows[0].value === def?.spear && df.fromAttack.rows[0].disabled === true
  && df.fromAttack.modifier === "-2" && df.fromAttack.modifierLocked === true && oneButton(df.fromAttack) && df.fromAttack.card?.edge === "Attacker has advantage"
  && df.fromAttack.card.attack === "Probe Defend Spear" && /Attacker has advantage/.test(df.attackLog?.head ?? "") && /state-(success|failure)/.test(df.attackLog?.state ?? ""),
"Roll with Advantage and a +2 from it post no attack card; Alice's window opens locked to the goblin's spear with the GM's −2 fixed and the one button Attacker has Advantage, and her roll lands in the log",
JSON.stringify({ error: df.error, noCard: df.noCard, fromAttack: df.fromAttack, log: df.attackLog }));
ok(df.atk2?.box?.shown && df.rolled === true && df.quiet === true,
  "unticked, the GM's roll posts the usual attack card and Alice gets no window", JSON.stringify({ error: df.error, atk2: df.atk2, rolled: df.rolled, quiet: df.quiet }));
ok(df.forgedQuiet === true, "Bob's forged defend request for Alice's knave opens nothing", JSON.stringify({ error: df.error, forgedQuiet: df.forgedQuiet }));

// Cleanup.
await writeInPage(gm, async () => {
  for (const a of game.actors.filter((x) => x.name.startsWith("Probe"))) await a.delete();
  await game.settings.set("base-knavery", "rulebook-pdf", "");
  await game.settings.set("base-knavery", "rulebook-for-players", false);
  await game.settings.set("base-knavery", "rulebook-page-offset", 6);
}, null, { label: "the probe's cleanup" });
const real = errors.flat().filter((e) => !/favicon|DEPRECATED/i.test(e));
ok(real.length === 0, "no console errors", `\n    ${real.join("\n    ")}`);
await browser.close();
console.log(failures ? `\n${failures} failed.` : "\nall passed.");
process.exit(failures ? 1 : 0);
