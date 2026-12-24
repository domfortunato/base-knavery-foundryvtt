#!/usr/bin/env node
/**
 * Fighting and its gear: ammo and the kit's ammo; the review #4 fixes; career items as the shop's items; lit lights
 * on tokens; Defend rolls; bundled stacks' sale price; natural attacks that never break; a Knave 1e natural 20 that
 * misses and DEX for ranged attacks; the review #5 fixes. Parts 42 to 50.
 *
 *   FOUNDRY_URL=http://<your-foundry-host>:30000 node tools/dev/e2e-combat.mjs   (npm run dev:combat)
 *
 * Runs on the probe fleet, never from the workstation (CLAUDE.md). Split from the chargen probe on 2026-12-24;
 * the parts keep their numbers. The harness (parts.mjs) opens the GM's, Alice's and Bob's pages, makes two probe
 * knaves, and deletes everything named "Probe …" at the end; withSettings puts the settings back.
 */
import { SHOTS, TIME_SCALE, writeInPage, dismissChrome } from "./lib.mjs";
import { partProbe } from "./parts.mjs";

await partProbe("e2e-combat.mjs", async ({ gm, alice, bob, ok, T, SYS, SET, sheet, ids, made, settle, section }) => {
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
});
