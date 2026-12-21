#!/usr/bin/env node
/**
 * Two-tab probe: one tab of each user does the once-only jobs (module/duty.js).
 *
 *   FOUNDRY_URL=http://<your-foundry-host>:30000 node tools/dev/e2e-tabs.mjs
 *
 * The GM in two tabs of one browser, Alice in another browser.
 *   1. The first GM tab is the duty tab, the second waits, by a Web Lock (the pages reach the server through a
 *      relay on 127.0.0.1, which the browser trusts as it would https).
 *   2. Alice asks the GM for a character: one is made, not one a tab.
 *   3. A change made in the second tab posts one change-log card; an item added in the first, one.
 *   3b. A lead-out request (Alice's, sent twice; the second GM tab's) makes one mule, one cart.
 *   4. The duty tab closes: the second takes over, and Alice's next character is made once.
 *   5. The lease (forced, as on plain http): the first tab holds it, the second answers for it when the
 *      first closes, and a new tab takes over a lease whose holder no longer answers.
 */
import net from "node:net";
import { chromium } from "playwright";

// A Web Lock needs a secure page, and the fleet reaches its boxes over plain http. A relay on 127.0.0.1 (which the
// browser trusts, as it would https) passes every byte to the server, so the pages, the joins and the sockets go
// through it. Part 5 forces the lease that plain http uses.
const server = new URL(process.env.FOUNDRY_URL ?? "http://localhost:30000");
const relay = net.createServer((client) => {
  const upstream = net.connect(Number(server.port || 80), server.hostname);
  const end = () => { client.destroy(); upstream.destroy(); };
  client.on("error", end);
  upstream.on("error", end);
  client.pipe(upstream).pipe(client);
});
await new Promise((resolve) => { relay.listen(0, "127.0.0.1", resolve); });
relay.unref();
process.env.FOUNDRY_URL = `http://127.0.0.1:${relay.address().port}`;
const {
  FOUNDRY_URL, TIME_SCALE, VIEWPORT, dismissChrome, joinAs, joinAsGM, watchErrors, watchdog, writeInPage,
} = await import("./lib.mjs");

let failures = 0;
const ok = (cond, label, extra = "") => {
  if (cond) console.log(`  ok    ${label}`);
  else { failures++; console.error(`  FAIL  ${label} ${extra}`); }
};

const browser = await chromium.launch();
watchdog(300000, "e2e-tabs", () => browser.close());
const errors = [];
const track = (page) => { errors.push(watchErrors(page)); return page; };

/** A second tab of a signed-in browser: straight to the game, no join form. */
const openGame = async (page) => {
  await page.goto(`${FOUNDRY_URL}/game`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction(() => globalThis.game?.ready === true, null, { timeout: 90000 * TIME_SCALE });
  await dismissChrome(page);
};
const duty = (page) => writeInPage(page, async () => {
  await game.knavery.duty.settled();
  return { tab: game.knavery.duty.isTab(), gm: game.knavery.duty.isGM(), mode: game.knavery.duty.mode() };
}, null, { label: "the tab's duty election settled" });
const waitDuty = (page, timeout = 25000) => page.waitForFunction(() => game.knavery.duty.isTab(), null, { timeout: timeout * TIME_SCALE });

const ctxG = await browser.newContext({ viewport: VIEWPORT });
const A = track(await ctxG.newPage());
await joinAsGM(A);
const ids = await writeInPage(A, async () => {
  const keep = {
    gen: game.settings.get("base-knavery", "allow-player-generate"),
    log: game.settings.get("base-knavery", "change-log"),
  };
  await game.settings.set("base-knavery", "allow-player-generate", true);
  await game.settings.set("base-knavery", "change-log", true);
  for (const a of game.actors.filter((x) => x.name.startsWith("Probe Tabs"))) await a.delete();
  const pc = await Actor.create({ name: "Probe Tabs PC", type: "character", system: { coins: 10 } });
  return { keep, pc: pc.id, lease: `base-knavery.duty.${game.world.id}.${game.user.id}`, secure: window.isSecureContext };
}, null, { label: "the probe's settings and knave made" });
const B = track(await ctxG.newPage());
await openGame(B);
const alice = track(await (await browser.newContext({ viewport: VIEWPORT })).newPage());
await joinAs(alice, "Alice");

// 1. Two GM tabs: one duty tab.
ok(ids.secure, "the page is a secure context, so the tabs use a Web Lock", JSON.stringify(ids.secure));
const expectMode = "lock";
const dA = await duty(A);
const dB = await duty(B);
ok(dA.tab && dA.gm && dA.mode === expectMode, `the first GM tab does the GM's jobs (${expectMode})`, JSON.stringify(dA));
ok(!dB.tab && !dB.gm && dB.mode === expectMode, "the second GM tab waits", JSON.stringify(dB));

/** Alice asks the GM for a character; how many came of it. */
const madeFor = async (gm, name) => {
  await alice.evaluate((n) => game.socket.emit("system.base-knavery", { action: "generatePC", level: 1, name: n }), name);
  await gm.waitForFunction((n) => game.actors.some((a) => a.name === n), name, { timeout: 30000 * TIME_SCALE });
  await gm.waitForTimeout(3000 * TIME_SCALE);
  return gm.evaluate((n) => game.actors.filter((a) => a.name === n).length, name);
};

// 2. A player's request: once.
const one = await madeFor(A, "Probe Tabs One");
ok(one === 1, "Alice's character is made once, not once a GM tab", `made ${one}`);

// 3. The change log: the tab that made the change posts its card.
const logs = (page) => page.evaluate((id) => game.messages
  .filter((m) => m.getFlag("base-knavery", "changeLog") && m.speaker?.actor === id).length, ids.pc);
const logged = async (page, before) => {
  await page.waitForFunction(([id, n]) => game.messages
    .filter((m) => m.getFlag("base-knavery", "changeLog") && m.speaker?.actor === id).length > n, [ids.pc, before],
  { timeout: 15000 * TIME_SCALE }).catch(() => {});
  await page.waitForTimeout(2500 * TIME_SCALE);
  return (await logs(page)) - before;
};
let before = await logs(A);
await writeInPage(B, (id) => game.actors.get(id).update({ "system.coins": 25 }), ids.pc, { label: "the knave's coins changed in the second tab" });
const coinCards = await logged(A, before);
ok(coinCards === 1, "a change made in the second tab posts one change-log card", `posted ${coinCards}`);
before = await logs(A);
await writeInPage(A, (id) => game.actors.get(id).createEmbeddedDocuments("Item", [{ name: "Probe Tabs Rope", type: "item" }]), ids.pc, { label: "a rope added in the first tab" });
const itemCards = await logged(A, before);
ok(itemCards === 1, "an item added in the first tab posts one change-log card", `posted ${itemCards}`);

// 3b. Animals and vehicles (1.0.0): a request to lead a mule out reaches both GM tabs, and one mule is made. Alice
// sends hers twice for her knave's mule; the second GM tab asks for the cart, which only the duty tab may make.
const rider = await writeInPage(A, async () => {
  const al = game.users.getName("Alice");
  const pc = await Actor.create({ name: "Probe Tabs Rider", type: "character", ownership: { default: 0, [al.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } });
  const made = await pc.createEmbeddedDocuments("Item", [
    { name: "Probe Tabs Mule", type: "transport", system: { capacity: 50 } },
    { name: "Probe Tabs Cart", type: "transport", system: { capacity: 200 } },
  ], { knNoLog: true });
  // By name: documents created together need not come back in the order they were asked for.
  const mule = made.find((d) => d.name === "Probe Tabs Mule");
  const cart = made.find((d) => d.name === "Probe Tabs Cart");
  return { pc: pc.id, mule: mule.uuid, cart: cart.uuid, order: made.map((d) => d.name), messages: game.messages.map((m) => m.id) };
}, null, { label: "the rider and its mule and cart made" });
console.log(`  info  3b: the rows came back as ${rider.order.join(", ")}`);
/** What the lead-outs left: the rider's animals and vehicles, and the rows still on its sheet. */
const leftover = () => A.evaluate((pc) => JSON.stringify({
  npcs: game.actors.filter((a) => a.name.startsWith("Probe Tabs") && a.type === "npc")
    .map((a) => `${a.name}/${a.system.role}/${a.system.employer === pc ? "rider" : a.system.employer}`),
  rows: game.actors.get(pc)?.items.map((i) => i.name) ?? null,
}), rider.pc).catch((e) => String(e));
let made3b = "";
/** How many animals or vehicles named `name` belong to the rider, once the duty tab has had time to make a second. */
const ledOut = async (name) => {
  await A.waitForFunction(([pc, n]) => game.actors.some((a) => a.type === "npc" && a.system.employer === pc && a.name === n),
    [rider.pc, name], { timeout: 15000 * TIME_SCALE }).catch(() => {});
  await A.waitForTimeout(3000 * TIME_SCALE);
  return A.evaluate(([pc, n]) => game.actors.filter((a) => a.type === "npc" && a.system.role === "transport"
    && a.system.employer === pc && a.name === n).length, [rider.pc, name]);
};
let mules = 0;
let carts = 0;
let failed = null;
try {
  await alice.evaluate((uuid) => {
    for (let i = 0; i < 2; i++) game.socket.emit("system.base-knavery", { action: "leadOutTransport", itemUuid: uuid });
  }, rider.mule);
  mules = await ledOut("Probe Tabs Mule");
  await writeInPage(B, async (uuid) => {
    const { requestLeadOut } = await import("/systems/base-knavery/module/transport.js");
    await requestLeadOut(fromUuidSync(uuid));
  }, rider.cart, { label: "the second tab's lead-out request for the cart" });
  carts = await ledOut("Probe Tabs Cart");
  if (mules !== 1 || carts !== 1) made3b = `; ${await leftover()}`;
} catch (e) {
  failed = String(e?.message ?? e).split("\n")[0];
} finally {
  await writeInPage(A, async (r) => {
    const mine = game.actors.filter((a) => a.id === r.pc || (a.type === "npc" && a.system.employer === r.pc));
    for (const a of mine) await a.delete();
    const fresh = game.messages.filter((m) => !r.messages.includes(m.id)).map((m) => m.id);
    if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
  }, rider, { label: "the rider and its animals deleted" }).catch(() => {});
}
ok(mules === 1, "with two GM tabs open, Alice's lead-out request, sent twice, makes one mule", `made ${mules}${failed ? `; threw ${failed}` : ""}${made3b}`);
ok(carts === 1, "the second GM tab's lead-out goes to the duty tab and makes one cart", `made ${carts}${failed ? `; threw ${failed}` : ""}${made3b}`);

// 4. The duty tab closes: the other takes over.
await A.close();
const tookOver = await waitDuty(B).then(() => true, () => false);
ok(tookOver, "closing the duty tab hands the GM's jobs to the other tab");
const two = await madeFor(B, "Probe Tabs Two");
ok(two === 1, "after the hand-over, Alice's next character is made once", `made ${two}`);
await ctxG.close();
await alice.waitForFunction(() => !game.users.find((u) => u.isGM)?.active, null, { timeout: 15000 * TIME_SCALE }).catch(() => {});

// 5. The lease, as on plain http.
const ctxL = await browser.newContext({ viewport: VIEWPORT });
await ctxL.addInitScript(() => localStorage.setItem("base-knavery.duty-mode", "lease"));
const C = track(await ctxL.newPage());
await joinAsGM(C);
const D = track(await ctxL.newPage());
await openGame(D);
const dC = await duty(C);
const dD = await duty(D);
ok(dC.tab && dC.mode === "lease" && !dD.tab && dD.mode === "lease", "lease: the first tab holds it, the second waits",
  JSON.stringify({ dC, dD }));
const three = await madeFor(C, "Probe Tabs Three");
ok(three === 1, "lease: Alice's character is made once", `made ${three}`);
await C.close();
const leaseOver = await waitDuty(D).then(() => true, () => false);
ok(leaseOver, "lease: closing the holder hands it to the other tab");
const four = await madeFor(D, "Probe Tabs Four");
ok(four === 1, "lease: after the hand-over, Alice's next character is made once", `made ${four}`);
await D.close();
// A lease left by a tab that died without closing: a new tab asks, hears nothing, and takes over.
const E = track(await ctxL.newPage());
await E.addInitScript((key) => localStorage.setItem(key, JSON.stringify({ tab: "probe-ghost", at: Date.now() })), ids.lease);
await openGame(E);
const dE = await duty(E);
ok(dE.tab && dE.gm, "lease: a new tab takes over a lease whose holder no longer answers", JSON.stringify(dE));

// Cleanup.
await writeInPage(E, async ({ keep }) => {
  const mine = game.actors.filter((x) => x.name.startsWith("Probe Tabs"));
  const ids = new Set(mine.map((a) => a.id));
  const cards = game.messages.filter((m) => ids.has(m.speaker?.actor)).map((m) => m.id);
  if (cards.length) await ChatMessage.implementation.deleteDocuments(cards);
  for (const a of mine) await a.delete();
  await game.settings.set("base-knavery", "allow-player-generate", keep.gen);
  await game.settings.set("base-knavery", "change-log", keep.log);
}, ids, { label: "the probe's knaves, cards and settings cleaned up" });
const real = errors.flat().filter((e) => !/favicon|DEPRECATED/i.test(e));
ok(real.length === 0, "no console errors", `\n    ${real.join("\n    ")}`);
await browser.close();
console.log(failures ? `\n${failures} failed.` : "\nall passed.");
process.exit(failures ? 1 : 0);
