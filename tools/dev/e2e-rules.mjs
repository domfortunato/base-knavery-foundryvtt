#!/usr/bin/env node
/**
 * The GM's procedures and the Knave 1e rules: time and hazards, lights and fatigue; morale and wages; Backstory
 * and the Knave-page traits; item badges; the Knave 1e rules and their second bundle (quality and wear, copper
 * prices, coin slots, daily wages); the Party tab, treasure to XP, selling and free repair; the spell generator; the
 * GM's dashboard button, rail, Guide and Dice page; the Configure windows; Toggles and the portrait galleries; combat
 * by side; the 0.3.0 audit's rules; Create Item; the review #3 fixes. Parts 22 to 37.
 *
 *   FOUNDRY_URL=http://<your-foundry-host>:30000 node tools/dev/e2e-rules.mjs   (npm run dev:rules)
 *
 * Runs on the probe fleet, never from the workstation (CLAUDE.md). Split from the chargen probe on 2026-12-24;
 * the parts keep their numbers. The harness (parts.mjs) opens the GM's, Alice's and Bob's pages, makes two probe
 * knaves, and deletes everything named "Probe …" at the end; withSettings puts the settings back.
 */
import { SHOTS, TIME_SCALE, writeInPage } from "./lib.mjs";
import { partProbe } from "./parts.mjs";

await partProbe("e2e-rules.mjs", async ({ gm, alice, ok, T, SYS, sheet, ids, made, section, closeDialogs }) => {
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
});
