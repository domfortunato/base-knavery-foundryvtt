#!/usr/bin/env node
/**
 * Items and what carries them: keys, not English names; maneuvers; Post to chat; relic blessings; animals and
 * vehicles (lead-out, blank HP, packed gear, Create NPC's kind and the Marketplace on NPC sheets, who plays it, the
 * party member and the sheet's edition, Let it go); the thumb rail's side; AC for now; Rules as Written and Homebrew
 * Rules; shared slots; melee or ranged weapons; the more-below arrow. Parts 38 to 41m.
 *
 *   FOUNDRY_URL=http://<your-foundry-host>:30000 node tools/dev/e2e-items.mjs   (npm run dev:items)
 *
 * Runs on the probe fleet, never from the workstation (CLAUDE.md). Split from the chargen probe on 2026-12-24;
 * the parts keep their numbers. The harness (parts.mjs) opens the GM's, Alice's and Bob's pages, makes two probe
 * knaves, and deletes everything named "Probe …" at the end; withSettings puts the settings back.
 */
import { SHOTS, TIME_SCALE, writeInPage } from "./lib.mjs";
import { partProbe } from "./parts.mjs";

await partProbe("e2e-items.mjs", async ({ gm, alice, bob, ok, T, SYS, SET, sheet, ids, made, inputs, settle, section, closeDialogs }) => {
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
});
