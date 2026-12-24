#!/usr/bin/env node
/**
 * Base Knavery's text at a Font Scale above Foundry's default (user, 2026-12-23: the small print should grow with
 * Foundry's text size, as Foundry's own does). Foundry sets the page's root size from each user's Font Scale (16px by
 * default, 18px a step up); a fixed `font-size: 12px` stays put while Foundry's rem sizes grow.
 *
 * Shoots the windows a GM and a player meet most at an 18px root, twice: with the stylesheet as it is ("now") and with
 * every fixed px font size turned into Foundry's rem sizes in the page ("rem": var(--font-size-N) where Foundry has
 * one, else N/16 rem), so a run showed the pass before the stylesheet changed. The stylesheet is converted since
 * 2026-12-23 (the user's go-ahead on these shots), so the two now match: the shots show the windows at the larger
 * scale. Shots land in <MB_SHOTS>/fontscale/ as <window>-now.png and <window>-rem.png.
 *
 * Checks: the stylesheet has no fixed px font size left; each shot was taken; at the default 16px root the conversion
 * changes no element's computed font size, so nobody at the default Font Scale sees a change; on the character sheet, in
 * both editions at 16px and 18px, each ability's defense sits right of its name and tagline, and no tagline of four
 * words or more ends on a word or two alone (or runs past its column); a sheet opened afresh at 18px fits its Knave page
 * with no scrolling, 536px wide (476px grown with the text), and shows Attack and Defend whole (2026-12-24); no console
 * errors.
 *
 *   FOUNDRY_URL=http://<your-foundry-host>:30000 node tools/dev/e2e-fontscale.mjs   (npm run dev:fontscale; fleet only)
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { SHOTS, VIEWPORT, joinAsGM, watchErrors, watchdog, withSettings, writeInPage } from "./lib.mjs";

const OUT = path.join(SHOTS, "fontscale");
fs.mkdirSync(OUT, { recursive: true });
let failures = 0;
const ok = (cond, label, extra = "") => {
  if (cond) console.log(`  ok    ${label}`);
  else { failures++; console.error(`  FAIL  ${label} ${extra}`); }
};

const browser = await chromium.launch();
watchdog(300000, "fontscale", () => browser.close());
const page = await browser.newPage({ viewport: { width: VIEWPORT.width, height: 1100 }, deviceScaleFactor: 1 });
const errors = watchErrors(page);
await joinAsGM(page);

// The stylesheet as it is, or converted in the page; the root size as a Font Scale sets it (game.mjs configureUI).
const setStyle = (mode, root) => page.evaluate(async ([m, r]) => {
  const st = window.knFontStyle ??= [...document.querySelectorAll("style")].find((s) => s.textContent.includes("systems/base-knavery/css/knavery.css"));
  window.knFontOriginal ??= st.textContent;
  if (m === "rem") {
    window.knFontRem ??= await (async () => {
      const css = await (await fetch("/systems/base-knavery/css/knavery.css")).text();
      // Nothing left to convert (the stylesheet is rem since 2026-12-23): the page keeps the stylesheet as its Foundry
      // build loads it. Swapping in an inlined copy changed the cascade on 14.369 (its 16px check read 14px as 16px).
      if (!/font-size: *[0-9.]+px/.test(css)) return "";
      const VARS = new Set([10, 11, 12, 13, 14, 15, 16, 18, 20, 24, 28, 32]);
      const converted = css
        .replace(/font-size: *([0-9.]+)px/g, (_, n) => (VARS.has(Number(n)) ? `font-size: var(--font-size-${n})` : `font-size: ${Number(n) / 16}rem`))
        .replaceAll('url("../../../ui/', 'url("/ui/').replaceAll('url("../', 'url("/systems/base-knavery/');
      return `@layer system {\n${converted}\n}`;
    })();
    st.textContent = window.knFontRem || window.knFontOriginal;
  } else st.textContent = window.knFontOriginal;
  document.documentElement.style.fontSize = `${r}px`;
  await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
  // A header control eases its size: measured mid-way it reads between the two roots. Finish the transitions first.
  for (const a of document.getAnimations()) if (a instanceof CSSTransition) a.finish();
}, [mode, root]);

// Every element's computed font size in a window, to compare the two stylesheets at the default root.
const sizesIn = (selector) => page.evaluate((sel) => {
  const el = [...document.querySelectorAll(sel)].at(-1);
  return el ? [...el.querySelectorAll("*")].map((e) => getComputedStyle(e).fontSize) : null;
}, selector);

const taken = [];
const same16 = [];
const taglines = [];
let fresh = null;
const shoot = async (selector, name) => {
  await page.mouse.move(2, 2);
  // At the default root the conversion must change nothing.
  await setStyle("now", 16);
  const before = await sizesIn(selector);
  await setStyle("rem", 16);
  const after = await sizesIn(selector);
  const diff = before && after ? before.map((v, i) => (v === after[i] ? null : `${i}: ${v} -> ${after[i]}`)).filter(Boolean) : ["no window"];
  same16.push([name, diff]);
  for (const mode of ["now", "rem"]) {
    await setStyle(mode, 18);
    await page.waitForTimeout(500);
    const loc = page.locator(selector).last();
    if (!(await loc.count())) return;
    await loc.screenshot({ path: path.join(OUT, `${name}-${mode}.png`) });
    taken.push(`${name}-${mode}`);
  }
  await setStyle("now", 16);
};
const closeAll = () => page.evaluate(() => { for (const app of [...foundry.applications.instances.values()]) if (app.id !== "sidebar" && app.element?.classList?.contains("knavery")) app.close(); });

await withSettings(page, async () => {
  // The light (parchment) scheme, the one the user plays in; a client setting, gone with this browser.
  await writeInPage(page, () => game.settings.set("core", "uiConfig", foundry.utils.mergeObject(game.settings.get("core", "uiConfig"), { colorScheme: { applications: "light", interface: "light" } })), null, { label: "the light colour scheme set" });
  const ids = await writeInPage(page, async () => {
    for (const a of game.actors.filter((x) => x.name.startsWith("Probe Font"))) await a.delete();
    const pc = await game.knavery.createCharacter({ mode: "random", level: 3, name: "Probe Font Knave" });
    await pc.update({ "system.coins": 340, "system.xp": 2600, "system.generationEnabled": false, "system.hp.value": 4 }, { knCreation: true });
    const made = await pc.createEmbeddedDocuments("Item", [
      { name: "Sword", type: "weapon", system: { damage: "d6", attackType: "melee", equipped: true, slots: 1, hands: 1 } },
      { name: "Torch", type: "item", system: { slots: 1, quantity: 3 } },
    ]);
    await made.find((d) => d.name === "Torch")?.update({ "system.lit": true });
    const pack = game.packs.get("base-knavery.monsters");
    const entry = (await pack.getIndex()).find((e) => /ogre|wolf|goblin/i.test(e.name)) ?? (await pack.getIndex()).contents[0];
    const npc = await Actor.create({ ...(await pack.getDocument(entry._id)).toObject(), name: "Probe Font Monster", folder: null });
    return { pc: pc.id, npc: npc.id };
  }, null, { label: "a knave and a monster made" });
  await closeAll();
  await page.waitForTimeout(500);

  // The character sheet: the Knave page, then Inventory.
  await writeInPage(page, async (x) => { const s = game.actors.get(x).sheet; await s.render(true); s.setPosition({ left: 200, top: 20, height: 900 }); }, ids.pc, { label: "the character sheet opened" });
  await page.waitForSelector(".knavery.sheet.actor", { timeout: 15000 });
  await shoot(".knavery.sheet.actor", "sheet-knave");

  // The ability taglines (user, 2026-12-23): the sheet 476px wide, the defense where it was (right of the name and
  // tagline), the tagline breaking only between its items on even lines. Both editions' sets, the default root and a
  // step up.
  for (const edition of ["2e", "1e"]) {
    await writeInPage(page, async (x) => {
      const R = await import("/systems/base-knavery/module/rules.js");
      await R.applyRules(x.edition);
      await game.actors.get(x.pc).sheet.render(true);
    }, { pc: ids.pc, edition }, { label: `the ${edition} rules applied` });
    await page.waitForTimeout(600);
    for (const root of [16, 18]) {
      await setStyle("now", root);
      taglines.push(...await page.evaluate(([ed, r]) => {
        const sheet = [...document.querySelectorAll(".knavery.sheet.actor")].at(-1);
        return [...sheet.querySelectorAll(".knavery-ability")].map((row) => {
          const hint = row.querySelector(".knavery-ability-hint"), name = row.querySelector(".knavery-ability-name");
          const def = row.querySelector(".ability-defense"), box = row.querySelector(".knavery-ability-words").getBoundingClientRect();
          const byTop = new Map();
          const walk = document.createTreeWalker(hint, NodeFilter.SHOW_TEXT);
          for (let n = walk.nextNode(); n; n = walk.nextNode()) for (const m of n.textContent.matchAll(/\S+/g)) {
            const range = document.createRange(); range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length);
            const b = range.getBoundingClientRect(), top = Math.round(b.top / 4);
            const line = byTop.get(top) ?? { words: [], left: b.left, right: b.right };
            line.words.push(m[0]); line.left = Math.min(line.left, b.left); line.right = Math.max(line.right, b.right);
            byTop.set(top, line);
          }
          const lines = [...byTop.entries()].sort((a, b) => a[0] - b[0]).map(([, l]) => l);
          const words = lines.reduce((t, l) => t + l.words.length, 0), widest = Math.max(...lines.map((l) => l.right - l.left));
          const last = lines.at(-1);
          const nb = name.getBoundingClientRect(), db = def?.getBoundingClientRect();
          return {
            at: `${ed} ${r}px ${row.querySelector("[data-ability]")?.dataset.ability}`,
            text: lines.map((l) => l.words.join(" ")).join(" / "),
            // A tail: one or two words much shorter than the longest line, or a line of one word. A tagline of three
            // words or fewer cannot always be helped (Knave 1e's Charisma is wider than the column), so it is left out.
            tail: words > 3 && lines.length > 1 && ((last.words.length <= 2 && last.right - last.left < 0.65 * widest) || lines.some((l) => l.words.length === 1)),
            beside: !!db && db.left >= box.right - 1 && db.top < box.bottom && db.bottom > box.top,
            over: lines.some((l) => l.right > box.right + 1),
          };
        });
      }, [edition, root]));
    }
  }
  // A sheet opened afresh a step up (user, 2026-12-24: a new sheet opened short and scrolling, Defend cut off): with the
  // root already at 18px and players rolling to defend, it fits its Knave page once the fit has followed the late fonts
  // and logo (actor-sheet.js #fitKnavePage, about 3 s), and Attack | Defend each show their whole label.
  await writeInPage(page, async (x) => {
    await game.settings.set("base-knavery", "defend-roll", true);
    await game.actors.get(x).sheet.close();
  }, ids.pc, { label: "players roll to defend; the sheet closed" });
  await setStyle("now", 18);
  await writeInPage(page, async (x) => { await game.actors.get(x).sheet.render(true); }, ids.pc, { label: "the sheet opened afresh at 18px" });
  await page.waitForTimeout(3600);
  fresh = await page.evaluate(() => {
    const sheet = [...document.querySelectorAll(".knavery.sheet.actor")].at(-1);
    const content = sheet?.querySelector(".window-content");
    return {
      width: sheet ? Math.round(sheet.getBoundingClientRect().width) : null,
      extra: content ? content.scrollHeight - content.clientHeight : null,
      pair: [...(sheet?.querySelectorAll(".kn-vital-pair button") ?? [])].map((b) => ({ id: b.id, scroll: b.scrollWidth, client: b.clientWidth })),
    };
  });
  await setStyle("now", 16);
  await writeInPage(page, async (x) => { game.actors.get(x).sheet.changeTab("inventory", "primary"); }, ids.pc, { label: "the Inventory page shown" });
  await shoot(".knavery.sheet.actor", "sheet-inventory");
  await writeInPage(page, (x) => game.actors.get(x).sheet.close(), ids.pc, { label: "the character sheet closed" });

  // A monster's sheet.
  await writeInPage(page, async (x) => { const s = game.actors.get(x).sheet; await s.render(true); s.setPosition({ left: 200, top: 20 }); }, ids.npc, { label: "the monster's sheet opened" });
  await page.waitForSelector(".knavery.sheet.actor", { timeout: 15000 });
  await shoot(".knavery.sheet.actor", "sheet-npc");
  await writeInPage(page, (x) => game.actors.get(x).sheet.close(), ids.npc, { label: "the monster's sheet closed" });

  // The GM dashboard's Party page.
  await writeInPage(page, async () => { await game.knavery.openDashboard("party"); }, null, { label: "the dashboard's Party page opened" });
  await page.waitForSelector("#knavery-gm-dashboard", { timeout: 15000 });
  await shoot("#knavery-gm-dashboard", "dashboard-party");
  await writeInPage(page, () => foundry.applications.instances.get("knavery-gm-dashboard")?.close(), null, { label: "the dashboard closed" });

  // The Attack window, and a check's chat card.
  await page.evaluate((x) => { import("/systems/base-knavery/module/rolls.js").then((m) => m.openAttack(game.actors.get(x))); }, ids.pc);
  await page.waitForSelector(".knavery-roll-prompt", { timeout: 15000 });
  await shoot(".knavery-roll-prompt", "attack-window");
  await page.evaluate(() => { for (const app of [...foundry.applications.instances.values()]) if (app.element?.classList?.contains("knavery-roll-prompt")) app.close(); });
  // The card in its own window (core's ChatPopout): the sidebar's copy shot black.
  await writeInPage(page, async (x) => {
    const before = game.messages.size;
    await game.knavery.rollCheck(game.actors.get(x), "STR", { edge: "normal", reason: "Probe Font" });
    for (let i = 0; i < 40 && game.messages.size === before; i++) await new Promise((res) => setTimeout(res, 100));
    const message = game.messages.contents.at(-1);
    const popout = new foundry.applications.sidebar.apps.ChatPopout({ message });
    await popout.render({ force: true, position: { left: 200, top: 20 } });
  }, ids.pc, { label: "a check rolled and its card shown" });
  await page.waitForSelector(".chat-popout", { timeout: 15000 });
  await shoot(".chat-popout", "chat-card");
  await page.evaluate(() => { for (const app of [...foundry.applications.instances.values()]) if (app.element?.classList?.contains("chat-popout")) app.close(); });

  await writeInPage(page, async (x) => {
    for (const id of [x.pc, x.npc]) await game.actors.get(id)?.delete();
    for (const m of game.messages.filter((y) => y.content?.includes?.("Probe Font") || y.flavor?.includes?.("Probe Font"))) await m.delete();
  }, ids, { label: "the probe's actors and card deleted" });
});

const fixed = await page.evaluate(async () => [...(await (await fetch("/systems/base-knavery/css/knavery.css")).text())
  .matchAll(/font-size: *[0-9.]+px/g)].length);
ok(fixed === 0, "the stylesheet sizes text only in core's rem tokens: no fixed px font size (user, 2026-12-23)", `${fixed} left`);
ok(taglines.length === 24 && taglines.every((t) => t.beside),
  "every ability's defense sits right of its name and tagline, in both editions at 16px and 18px (user, 2026-12-23)", JSON.stringify(taglines.filter((t) => !t.beside).map((t) => t.at)));
ok(taglines.length === 24 && !taglines.some((t) => t.tail || t.over),
  "no tagline of four words or more ends on a word or two alone or keeps a one-word line, and none runs past its column (user, 2026-12-23)",
  JSON.stringify(taglines.filter((t) => t.tail || t.over).map((t) => `${t.at}: ${t.text}${t.over ? " (over)" : ""}`)));
ok(Math.abs((fresh?.width ?? 0) - 536) <= 1,
  "a character sheet opened at 18px is 536px wide, 476px grown with the text (user, 2026-12-24)", JSON.stringify(fresh));
ok(fresh?.extra !== null && fresh?.extra !== undefined && fresh.extra <= 1,
  "a sheet opened afresh at 18px fits its Knave page: no scrolling once its fonts and logo are in (user, 2026-12-24)", JSON.stringify(fresh));
ok(fresh?.pair.length === 2 && fresh.pair.every((b) => b.scroll <= b.client),
  "at 18px Attack and Defend each show their whole label (user, 2026-12-24)", JSON.stringify(fresh?.pair));
ok(taken.length === 12, `the 12 screenshots were taken (${OUT})`, `only: ${taken.join(", ")}`);
for (const [name, diff] of same16) {
  ok(diff.length === 0, `at the default 16px root, the converted stylesheet leaves ${name}'s font sizes as they are`, diff.slice(0, 6).join("; "));
}
const real = errors.flat().filter((e) => !/favicon|DEPRECATED/i.test(e));
ok(real.length === 0, "no console errors", `\n    ${real.join("\n    ")}`);
await browser.close();
console.log(failures ? `\n${failures} failed.` : "\nall passed.");
process.exit(failures ? 1 : 0);
