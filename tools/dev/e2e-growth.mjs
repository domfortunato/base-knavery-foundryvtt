#!/usr/bin/env node
/**
 * Creation and growth: who may edit abilities, level and XP (Char Gen Mode, the GM's switch); the Level Up arrow
 * and window; the HP rules; random creation and its spellbooks; the GM's notes; the dashboard's XP tab; the ability
 * roll link; the footer; traits; careers at level 1; the chooser and the builder for a player; Knave 1e's spell list
 * and rule hacks; the narrow sheet, its Attack window and the welcome window; the Knave page; a blank sheet built by
 * the rules and the Attack window's Target; Rest by the book and compact attack cards; labels that fit, Create NPC,
 * spell items, item order and rations per slot; the review #2 fixes. Parts 1 to 21.
 *
 *   FOUNDRY_URL=http://<your-foundry-host>:30000 node tools/dev/e2e-growth.mjs   (npm run dev:growth)
 *
 * Runs on the probe fleet, never from the workstation (CLAUDE.md). Split from the chargen probe on 2026-12-24;
 * the parts keep their numbers. The harness (parts.mjs) opens the GM's, Alice's and Bob's pages, makes two probe
 * knaves, and deletes everything named "Probe …" at the end; withSettings puts the settings back.
 */
import { SHOTS, writeInPage } from "./lib.mjs";
import { partProbe } from "./parts.mjs";

await partProbe("e2e-growth.mjs", async ({ gm, alice, bob, ok, T, SYS, SET, sheet, ids, made, openAs, inputs, settle, section, closeDialogs, dropProbePack }) => {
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
});
