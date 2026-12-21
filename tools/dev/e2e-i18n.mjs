#!/usr/bin/env node
/**
 * The interface in another language (localization plan, Phase 1, 2026-11-15).
 *
 * No real translation exists yet, so the probe makes one in the page: every string Foundry has
 * loaded (the system's and core's) becomes a marked test language, ⟦Ŝłöţš …⟧, accented and about
 * 40% longer, with its {placeholders} and HTML kept. Then it opens the system's windows and:
 *   - lists any English left outside the marks (text the code writes itself, not through the
 *     language file), allowing the world's own names (actors, items, tables, users);
 *   - lists labels the longer words clip (text cut by overflow, ellipsis or nowrap);
 *   - takes a screenshot of each window for a person to look at;
 *   - checks plurals at 0, 1, 2, 5 and 22 under Polish rules (one, few, many).
 * Leftover English fails; clipping is listed as notes with its screenshot (the layout is judged
 * by eye first, then the worst cases fixed and turned into checks).
 *
 *   FOUNDRY_URL=http://<your-foundry-host>:30000 node tools/dev/e2e-i18n.mjs   (npm run dev:i18n; fleet only)
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { SHOTS, TIME_SCALE, VIEWPORT, joinAsGM, watchErrors, watchdog, withSettings, writeInPage } from "./lib.mjs";

/** A wait in milliseconds, scaled for a slow server (MB_TIME_SCALE). */
const T = (ms) => Math.round(ms * TIME_SCALE);

const OUT = path.join(SHOTS, "i18n");
fs.mkdirSync(OUT, { recursive: true });
let failures = 0;
const ok = (cond, label, extra = "") => {
  if (cond) console.log(`  ok    ${label}`);
  else { failures++; console.error(`  FAIL  ${label} ${extra}`); }
};
const note = (label, lines) => {
  console.log(`  note  ${label}`);
  for (const l of lines) console.log(`          ${l}`);
};

const browser = await chromium.launch();
watchdog(300000, "i18n", () => browser.close());
const page = await browser.newPage({ viewport: VIEWPORT });
const errors = watchErrors(page);
await joinAsGM(page);

/** Turn every loaded string into the test language (in the page; nothing is written to disk). */
await page.evaluate(() => {
  const accents = { a: "á", e: "é", i: "í", o: "ö", u: "ü", c: "ç", n: "ñ", s: "š", z: "ž", y: "ý", A: "Á", E: "É", I: "Í", O: "Ö", U: "Ü", C: "Ç", N: "Ñ", S: "Š" };
  const pseudo = (s) => {
    // Keep {placeholders} and <tags> as they are; accent the words between them.
    const parts = s.split(/(\{[^}]+\}|<[^>]+>|&[a-z#0-9]+;)/gi);
    const body = parts.map((p, i) => (i % 2 ? p : p.replace(/[A-Za-z]/g, (ch) => accents[ch] ?? ch))).join("");
    const words = s.replace(/\{[^}]+\}|<[^>]+>/g, "").trim();
    const pad = words ? " " + "·".repeat(Math.max(1, Math.round(words.length * 0.4))) : "";
    return words ? `⟦${body}${pad}⟧` : s;
  };
  const walk = (o) => {
    for (const [k, v] of Object.entries(o)) {
      if (typeof v === "string") o[k] = pseudo(v);
      else if (v && typeof v === "object") walk(v);
    }
  };
  walk(game.i18n.translations);
  if (game.i18n._fallback) walk(game.i18n._fallback);
});

const report = { english: new Map(), clipped: [] };

/** English left outside the marks in an element, and the labels it clips. */
const inspect = async (selector, name) => {
  await page.waitForTimeout(600);
  const loc = page.locator(selector).first();
  if (!(await loc.count())) { report.english.set(`${name}: (window not found: ${selector})`, 1); return; }
  await loc.screenshot({ path: path.join(OUT, `${name}.png`) }).catch(() => {});
  const found = await page.evaluate(async (sel) => {
    const root = document.querySelector(sel);
    const names = new Set();
    const addName = (n) => { for (const w of String(n ?? "").split(/[^\p{L}]+/u)) if (w) names.add(w.toLowerCase()); };
    for (const c of [game.actors, game.items, game.tables, game.users, game.scenes, game.macros, game.journal]) for (const d of c) addName(d.name);
    for (const a of game.actors) for (const i of a.items) addName(i.name);
    for (const p of game.packs) for (const e of p.index) addName(e.name);
    for (const t of game.tables) for (const r of t.results) addName(r.name);
    addName(game.world.title); addName(game.system.title);
    // The art credits' artists, works and licences are proper names: they stay as written.
    const { ART_CREDITS } = await import("/systems/base-knavery/module/welcome-data.js");
    for (const a of ART_CREDITS) { addName(a.name); addName(a.by); addName(a.license); addName(a.url); }
    // Text of form fields is data, not interface.
    const text = [...root.querySelectorAll("*")].filter((el) => !el.closest("input, textarea, select, .editor-content, .prosemirror, [contenteditable]"))
      .flatMap((el) => [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent))
      .concat([...root.querySelectorAll("[data-tooltip-text], [placeholder], [aria-label], [title]")].map((el) => el.getAttribute("data-tooltip-text") || el.getAttribute("placeholder") || el.getAttribute("aria-label") || el.getAttribute("title") || ""))
      .join("\n");
    // Marks can span several text nodes (a string with <b> inside): remove everything inside ⟦…⟧ first.
    // Raw keys core leaves in its own elements (FILES.BrowseTooltip in the file picker) are not ours.
    const outside = text.replace(/⟦[\s\S]*?⟧/g, " ").replace(/[⟦⟧]/g, " ").replace(/\b[A-Z][A-Z0-9]+(\.[A-Za-z0-9]+)+\b/g, " ");
    const english = [...new Set(outside.match(/\p{L}{3,}/gu) ?? [])].filter((w) => !names.has(w.toLowerCase()) && !/[^\x00-\x7F]/.test(w));
    const clipped = [...root.querySelectorAll("label, button, span, th, td, h1, h2, h3, h4, a, .form-group > *, li")]
      .filter((el) => el.offsetParent && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 2)
      .filter((el) => { const cs = getComputedStyle(el); return cs.overflow !== "visible" || cs.textOverflow === "ellipsis" || cs.whiteSpace === "nowrap"; })
      .map((el) => `${el.tagName.toLowerCase()}${el.className ? "." + String(el.className).trim().split(/\s+/).join(".") : ""}: ${el.textContent.trim().slice(0, 40)}`);
    return { english, clipped: [...new Set(clipped)].slice(0, 15) };
  }, selector);
  for (const w of found.english) report.english.set(`${name}: ${w}`, 1);
  for (const c of found.clipped) report.clipped.push(`${name} | ${c}`);
};

await withSettings(page, async () => {
  const id = await writeInPage(page, async () => {
    for (const a of game.actors.filter((x) => x.name.startsWith("Probe"))) await a.delete();
    const a = await game.knavery.createCharacter({ mode: "random", level: 2, name: "Probe Polyglot" });
    await a.update({ "system.coins": 1234, "system.xp": 1500 });
    return a.id;
  }, null, { label: "the probe knave created" });
  const npcId = await writeInPage(page, async () => (await Actor.create({ name: "Probe Gobelin", type: "npc" })).id, null, { label: "the probe NPC created" });

  // The character sheet, every page.
  await writeInPage(page, (x) => game.actors.get(x).sheet.render(true), id, { label: "the knave's sheet opened" });
  await page.waitForSelector(".knavery.sheet.actor", { timeout: 15000 });
  await inspect(".knavery.sheet.actor", "sheet-knave");
  for (const tab of ["inventory", "growth", "description"]) {
    await page.locator(`.knavery.sheet.actor nav.knavery-tab-rail button[data-tab="${tab}"]`).click();
    await inspect(".knavery.sheet.actor", `sheet-${tab}`);
  }
  await writeInPage(page, (x) => game.actors.get(x).sheet.close(), id, { label: "the knave's sheet closed" });
  // The knave's mule (1.0.0): the Inventory's "With you" line and the rest card's line for a ration eaten from the mule
  // come from the language file and fit. The leg waits a bounded time, and deletes its mule and its chat cards.
  const leftKeep = await page.evaluate(() => game.messages.map((m) => m.id));
  let packed = null;
  let withYouLine = {};
  let restLine = {};
  try {
    // Inside the try: a setup that throws fails the check, and the finally still cleans up.
    packed = await writeInPage(page, async (x) => {
      const { isRations } = await import("/systems/base-knavery/module/documents/actor.js");
      const knave = game.actors.get(x);
      // The probe knave's own rations go, so its rest eats the mule's.
      const own = knave.items.filter((i) => isRations(i)).map((i) => i.id);
      if (own.length) await knave.deleteEmbeddedDocuments("Item", own, { knNoLog: true });
      const mule = await Actor.create({
        name: "Probe Polyglot Mule", type: "npc", system: { role: "transport", level: 0, hp: { value: 0, max: 0 }, capacity: 50, employer: x },
      });
      await mule.createEmbeddedDocuments("Item", [{ name: "Probe Rations", type: "item", system: { slots: 1, quantity: 2 } }], { knNoLog: true });
      const sheet = game.actors.get(x).sheet;
      await sheet.render({ force: true });
      sheet.changeTab("inventory", "primary");
      return { mule: mule.id };
    }, id, { label: "the knave's mule packed" });
    await page.waitForSelector(".knavery.sheet.actor .kn-with-you .kn-with-you-entry", { timeout: T(10000) }).catch(() => {});
    await inspect(".knavery.sheet.actor", "sheet-inventory-with-you");
    withYouLine = await page.evaluate(() => {
      const line = document.querySelector(".knavery.sheet.actor .kn-with-you");
      // Fits: nothing in the line runs past its own width or the sheet's.
      const page = line?.closest(".knavery-page-inventory");
      const fits = !!line && line.scrollWidth <= line.clientWidth + 2
        && [...line.children].every((el) => el.getBoundingClientRect().right <= page.getBoundingClientRect().right + 2);
      return { label: line?.querySelector(".kn-with-you-label")?.textContent.trim() ?? null, entry: line?.querySelector(".kn-with-you-entry")?.textContent.trim() ?? null,
        tip: line?.dataset.tooltip ? game.i18n.localize(line.dataset.tooltip) : null, fits };
    });
    await writeInPage(page, (x) => game.actors.get(x).sheet.close(), id, { label: "the knave's sheet closed after the With you check" });
    restLine = await writeInPage(page, async ([x, m, scale]) => {
      const knave = game.actors.get(x);
      const seen = new Set(game.messages.map((msg) => msg.id));
      const res = await Promise.race([
        knave.rest({ slept: true, ate: true }).then(() => "done", (e) => `threw: ${e?.message ?? e}`),
        new Promise((r) => setTimeout(() => r("timeout"), 10000 * scale)),
      ]);
      const msg = game.messages.contents.findLast((c) => !seen.has(c.id) && c.content.includes("kind-rest")) ?? null;
      const want = game.i18n.format("KNAVERY.RestCard.AteFrom", { item: "Probe Rations", left: 1, carrier: game.actors.get(m)?.name });
      const lines = msg ? [...new DOMParser().parseFromString(msg.content, "text/html").body.querySelectorAll("li")].map((li) => li.textContent.trim()) : [];
      return { res, id: msg?.id ?? null, line: lines.find((l) => l === want) ?? null, lines };
    }, [id, packed.mule, TIME_SCALE], { label: "the knave's rest that eats from the mule" });
    if (restLine.id) {
      const card = `#chat .chat-message[data-message-id="${restLine.id}"]`;
      await page.waitForSelector(card, { timeout: T(5000) }).catch(() => {});
      await inspect(card, "chat-rest-from-mule");
    }
  } catch (e) {
    // A step that threw fails the check below (with the reason) instead of ending the probe.
    withYouLine = { ...withYouLine, error: String(e?.message ?? e).split("\n")[0] };
  } finally {
    // The sheet closed; the mule and every chat card the leg made, deleted.
    await writeInPage(page, async ([x, m, keep, scale]) => {
      await game.actors.get(x)?.sheet?.close();
      // By id, else by name (a setup that threw after making it).
      const mules = m ? [game.actors.get(m)].filter(Boolean) : game.actors.filter((a) => a.name === "Probe Polyglot Mule");
      for (const mule of mules) {
        await mule.sheet?.close();
        await mule.delete();
      }
      for (let i = 0; i < 2; i++) {
        const fresh = game.messages.filter((msg) => !keep.includes(msg.id)).map((msg) => msg.id);
        if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
        await new Promise((res) => setTimeout(res, 500 * scale));
      }
    }, [id, packed?.mule ?? null, leftKeep, TIME_SCALE], { label: "the mule and its leg's chat cards deleted" }).catch(() => {});
  }
  ok([withYouLine.label, withYouLine.entry, withYouLine.tip, restLine.line].every((t) => typeof t === "string" && t.startsWith("⟦")) && withYouLine.fits,
    "the Inventory's With you line (its label, the mule's entry, its tooltip) and the rest card's line for a ration eaten from the mule come from the language file, and the longer line fits the sheet",
    JSON.stringify({ withYouLine, restLine }));
  // An NPC sheet and a weapon's sheet.
  await writeInPage(page, (x) => game.actors.get(x).sheet.render(true), npcId, { label: "the NPC's sheet opened" });
  await inspect(".knavery.sheet.actor", "npc-sheet");
  await writeInPage(page, (x) => game.actors.get(x).sheet.close(), npcId, { label: "the NPC's sheet closed" });
  await writeInPage(page, async (x) => {
    const a = game.actors.get(x);
    const w = a.items.find((i) => i.type === "weapon") ?? (await a.createEmbeddedDocuments("Item", [{ name: "Probe Spear", type: "weapon", system: { damage: "d6" } }]))[0];
    w.sheet.render(true);
  }, id, { label: "a weapon's sheet opened" });
  await inspect(".knavery.sheet.item", "item-sheet");
  await page.evaluate(() => { for (const app of foundry.applications.instances.values()) if (app.document instanceof Item) app.close(); });

  // The dashboard, every page.
  await writeInPage(page, () => game.knavery.openDashboard(), null, { label: "the dashboard opened" });
  await page.waitForSelector("#knavery-gm-dashboard", { timeout: 15000 });
  for (const tab of ["requests", "damage", "time", "party", "dice", "xp", "market", "tools", "tables"]) {
    await page.evaluate((t) => foundry.applications.instances.get("knavery-gm-dashboard").changeTab(t, "primary"), tab);
    await inspect("#knavery-gm-dashboard", `dashboard-${tab}`);
  }
  await writeInPage(page, () => foundry.applications.instances.get("knavery-gm-dashboard").close(), null, { label: "the dashboard closed" });

  // The Configure windows.
  for (const menu of ["general", "generation", "inventory", "hacks", "rulebook", "printing"]) {
    await writeInPage(page, async (m) => { const M = game.settings.menus.get(`base-knavery.${m}`).type; await new M().render({ force: true }); }, menu, { label: "a Configure window opened" });
    await inspect(`#knavery-settings-${menu}`, `configure-${menu}`);
    await writeInPage(page, (m) => foundry.applications.instances.get(`knavery-settings-${m}`)?.close(), menu, { label: "a Configure window closed" });
  }

  // The welcome window, the Attack window, Create Item, the importer (dialogs are left open, then closed).
  await writeInPage(page, () => game.knavery.openWelcome(), null, { label: "the welcome window opened" });
  await inspect("#knavery-welcome", "welcome");
  await writeInPage(page, () => foundry.applications.instances.get("knavery-welcome")?.close(), null, { label: "the welcome window closed" });
  // A ranged weapon and its ammo (1.0.0): the item sheet's Ammo field, the Attack window's count and the card's line.
  // The leg answers only the Attack window it opens, waits a bounded time, and deletes its items and chat cards.
  const ammo = await writeInPage(page, async (x) => {
    const messages = game.messages.map((m) => m.id);
    // By name, not position: the documents can come back in another order.
    const made = await game.actors.get(x).createEmbeddedDocuments("Item", [
      { name: "Probe Longbow", type: "weapon", system: { damage: "d6", hands: 2, attackType: "ranged", ammoType: "arrows", equipped: true } },
      { name: "Probe Arrows", type: "item", system: { quantity: 3, bundle: 20 } },
    ], { knNoLog: true });
    const bow = made.find((i) => i.name === "Probe Longbow");
    const arrows = made.find((i) => i.name === "Probe Arrows");
    bow.sheet.render(true);
    return { bow: bow.id, arrows: arrows.id, messages };
  }, id, { label: "the Longbow and arrows made" });
  let ammoField = {};
  let ammoTag = null;
  let shot = {};
  try {
    await page.waitForSelector(".knavery.sheet.item .kn-ammo-field", { timeout: T(10000) }).catch(() => {});
    await inspect(".knavery.sheet.item", "item-sheet-ranged");
    ammoField = await page.evaluate(() => {
      const field = document.querySelector('.knavery.sheet.item .kn-ammo-field');
      return { label: field?.querySelector("label")?.textContent.trim() ?? null, placeholder: field?.querySelector("input")?.getAttribute("placeholder") ?? null };
    });
    await page.evaluate(() => { for (const app of foundry.applications.instances.values()) if (app.document instanceof Item) app.close(); });
    // The Attack window this step opens, never another on the page: marked, so the inspection and the clicks find it.
    const opened = await page.evaluate(async ([x, scale]) => {
      const prompts = () => [...foundry.applications.instances.values()]
        .filter((a) => a instanceof foundry.applications.api.DialogV2 && a.element?.classList.contains("knavery-roll-prompt"));
      const old = new Set(prompts());
      const { openAttack } = await import("/systems/base-knavery/module/rolls.js");
      globalThis.knProbeAttack = openAttack(game.actors.get(x)).then(() => true, () => true);
      const end = Date.now() + 10000 * scale;
      let app = null;
      while (!app && Date.now() < end) {
        app = prompts().find((a) => !old.has(a) && a.rendered) ?? null;
        if (!app) await new Promise((res) => setTimeout(res, 100));
      }
      app?.element.setAttribute("data-kn-probe", "attack");
      return !!app;
    }, [id, TIME_SCALE]);
    await inspect('.knavery-roll-prompt[data-kn-probe="attack"]', "attack-window");
    // The Longbow's row and its count; then the shot, whose card carries the ammo line.
    ammoTag = opened ? await page.evaluate((bowId) => {
      const dlg = document.querySelector('.knavery-roll-prompt[data-kn-probe="attack"]');
      const input = dlg?.querySelector(`input[name="weapon"][value="${bowId}"]`);
      if (input) { input.checked = true; input.dispatchEvent(new Event("change", { bubbles: true })); }
      const dmg = dlg?.querySelector('input[name="rollDamage"]');
      if (dmg) dmg.checked = false;
      const target = dlg?.querySelector('select[name="target"]');
      if (target) target.value = "";
      return input?.closest(".kn-attack-weapon")?.querySelector(".kn-ammo-tag")?.textContent.trim() ?? null;
    }, ammo.bow) : null;
    shot = opened ? await writeInPage(page, async (scale) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const seen = new Set(game.messages.map((m) => m.id));
      const straight = document.querySelector('.knavery-roll-prompt[data-kn-probe="attack"] footer button[data-action="normal"]');
      if (!straight) return { clicked: false };
      straight.click();
      const settled = await Promise.race([globalThis.knProbeAttack, wait(15000 * scale).then(() => false)]);
      if (!settled) return { clicked: true, settled: false };
      const end = Date.now() + 10000 * scale;
      let msg = null;
      while (!msg && Date.now() < end) {
        msg = game.messages.contents.findLast((m) => !seen.has(m.id) && m.getFlag("base-knavery", "attack")) ?? null;
        if (!msg) await wait(100);
      }
      const card = msg ? new DOMParser().parseFromString(msg.content, "text/html").body : null;
      return { clicked: true, settled: true, id: msg?.id ?? null, note: card?.querySelector(".kn-ammo-note")?.textContent.trim() ?? null };
    }, TIME_SCALE, { label: "the Longbow's shot" }) : { opened: false };
    if (shot.id) {
      const card = `#chat .chat-message[data-message-id="${shot.id}"]`;
      await page.waitForSelector(card, { timeout: T(5000) }).catch(() => {});
      await inspect(card, "chat-ammo");
    }
  } finally {
    // The window closed; the leg's items and every chat card it made, deleted.
    await writeInPage(page, async ([x, q, scale]) => {
      for (const app of [...foundry.applications.instances.values()]) {
        if (app instanceof foundry.applications.api.DialogV2 && app.element?.dataset.knProbe === "attack") await app.close();
      }
      delete globalThis.knProbeAttack;
      const actor = game.actors.get(x);
      const rows = [q.bow, q.arrows].filter((i) => actor?.items.has(i));
      if (rows.length) await actor.deleteEmbeddedDocuments("Item", rows, { knNoLog: true });
      for (let i = 0; i < 2; i++) {
        const fresh = game.messages.filter((m) => !q.messages.includes(m.id)).map((m) => m.id);
        if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
        await new Promise((res) => setTimeout(res, 500 * scale));
      }
    }, [id, ammo, TIME_SCALE], { label: "the ammo leg's window, items and chat cards cleared" }).catch(() => {});
  }
  ok([ammoField.label, ammoField.placeholder, ammoTag, shot.note].every((t) => typeof t === "string" && t.startsWith("⟦")),
    "the ranged weapon's Ammo field, the Attack window's ammo count and the card's ammo line come from the language file",
    JSON.stringify({ ammoField, ammoTag, shot }));
  await page.evaluate(() => { for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DialogV2) app.close(); });
  await page.evaluate(() => { game.knavery.openCreateItem(); });
  await inspect(".knavery-create-item", "create-item");
  // A ranged weapon in Create Item shows its Ammo field (after the window's own re-render).
  await page.evaluate(() => {
    const sel = document.querySelector('.knavery-create-item select[name="attackType"]');
    if (sel) { sel.value = "ranged"; sel.dispatchEvent(new Event("change", { bubbles: true })); }
  });
  const ciShown = await page.waitForSelector(".knavery-create-item .kn-ammo-field", { timeout: T(5000) }).then(() => true, () => false);
  await inspect(".knavery-create-item", "create-item-ranged");
  const ciAmmo = await page.evaluate(() => {
    const field = document.querySelector(".knavery-create-item .kn-ammo-field");
    return { label: field?.querySelector("label")?.textContent.trim() ?? null, placeholder: field?.querySelector("input")?.getAttribute("placeholder") ?? null };
  });
  ok(ciShown && [ciAmmo.label, ciAmmo.placeholder].every((t) => typeof t === "string" && t.startsWith("⟦")),
    "Create Item shows a ranged weapon's Ammo field, its label and placeholder from the language file", JSON.stringify({ ciShown, ciAmmo }));
  await page.evaluate(() => { for (const app of [...foundry.applications.instances.values()]) if (app.id !== "sidebar" && app.options?.classes?.includes?.("knavery") && !(app.document)) app.close(); });
  await page.evaluate(() => { game.knavery.openTableImporter(); });
  await inspect(".knavery-importer-dialog", "table-importer");
  // Use as: the system's 25 tables in the dashboard's order, then the three 2e market aisles.
  const useAs = await page.evaluate(() => [...document.querySelectorAll('.knavery-importer-dialog select[name="useAs"] option')]
    .map((o) => o.value).filter(Boolean));
  ok(useAs.length === 28 && useAs.slice(0, 4).join() === "Careers,Spells,Names,Surnames" && useAs.at(-1) === "Market: Gear"
    && !useAs.includes("Surname Endings"), "the importer's Use as lists the 25 system tables and three market aisles", JSON.stringify(useAs));
  await page.evaluate(() => { for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DialogV2) app.close(); });

  // Chat cards: a damage card with wounds (a plural) and the clock's hazard card.
  await writeInPage(page, async (x) => {
    const a = game.actors.get(x);
    await a.update({ "system.hp.value": 1 });
    await a.applyDamage?.(6, { source: "Probe" });
  }, id, { label: "the knave's damage card" });
  await inspect("#chat .chat-message:last-child", "chat-damage");

  // Plurals under Polish rules: one (1), few (2, 22), many (0, 5).
  const plural = await page.evaluate(async () => {
    const { P } = await import("/systems/base-knavery/module/i18n.js");
    const save = Object.getOwnPropertyDescriptor(game.i18n, "pluralRules");
    Object.defineProperty(game.i18n, "pluralRules", { value: new Intl.PluralRules("pl"), configurable: true });
    foundry.utils.setProperty(game.i18n.translations, "KNAVERY.ProbePlural", { one: "{n} one", few: "{n} few", many: "{n} many", other: "{n} other" });
    const out = [0, 1, 2, 5, 22].map((n) => P("KNAVERY.ProbePlural", n));
    out.push(P("KNAVERY.NSlots", 5));
    if (save) Object.defineProperty(game.i18n, "pluralRules", save); else delete game.i18n.pluralRules;
    return out;
  });
  ok(plural.slice(0, 5).join("|") === "0 many|1 one|2 few|5 many|22 few", "plurals pick Polish's one, few and many forms", plural.join(" | "));
  ok(/^⟦/.test(plural[5]), "a language without a form falls back to its other form", plural[5]);

  await writeInPage(page, async (ids) => { for (const x of ids) await game.actors.get(x)?.delete(); }, [id, npcId], { label: "the probe's actors deleted" });
});

const english = [...report.english.keys()];
ok(english.length === 0, "no English left outside the language file in the system's windows", `\n    ${english.join("\n    ")}`);
if (report.clipped.length) note(`${report.clipped.length} label(s) the longer words clip (screenshots in ${path.basename(OUT)}/):`, report.clipped);
else console.log("  ok    no label clipped by the longer words");
const real = errors.flat().filter((e) => !/favicon|DEPRECATED/i.test(e));
ok(real.length === 0, "no console errors", `\n    ${real.join("\n    ")}`);
await browser.close();
console.log(failures ? `\n${failures} failed.` : "\nall passed.");
process.exit(failures ? 1 : 0);
