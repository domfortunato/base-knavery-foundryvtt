#!/usr/bin/env node
/**
 * Create Knave and the one-window builder: the 2026-12-22 batch (the Overdrive glyph, the rulebook button, Take 5
 * HP); the builder's locks, picks and Create; Roll Everything, names and ability points; the kit picker and the kit's
 * offer; trait dice and the Failed Career; named weapons; one hand or two; leaving gear and putting it back; abilities
 * by the book; the Spellbooks section; roll windows beside the sheet; no repeated careers or spells. Parts 51 to 63.
 *
 *   FOUNDRY_URL=http://<your-foundry-host>:30000 node tools/dev/e2e-builder.mjs   (npm run dev:builder)
 *
 * Runs on the probe fleet, never from the workstation (CLAUDE.md). Split from the chargen probe on 2026-12-24;
 * the parts keep their numbers. The harness (parts.mjs) opens the GM's, Alice's and Bob's pages, makes two probe
 * knaves, and deletes everything named "Probe …" at the end; withSettings puts the settings back.
 */
import { TIME_SCALE, writeInPage } from "./lib.mjs";
import { partProbe } from "./parts.mjs";

await partProbe("e2e-builder.mjs", async ({ gm, alice, ok, SYS, sheet, ids, made, section }) => {
  await section("51. Batch 2026-12-22: the dashboard's buttons wear Lorc's Overdrive (a CSS mask, no clipboard left on the HUD button); a book button in the left toolbar opens the rulebook, the GM's always and under the dashboard's, a player's only while a book is set and Players may read it is on, leaving when it goes off; Hit points: take 5 or roll (Configure Homebrew Rules, off by default, after Ranged ammo): on, the Create Character chooser asks Take 5 (ticked) or Roll 1d6 and the builder's HP section carries it on, createCharacter with take5 makes a 5 HP knave and with roll the 1d6's face, Level Up adds +5 taken or the 1d6 rolled and its window carries the radio with the Take-5 hint; off, no radio; the Guide says so on Homebrew Rules, the rulebook page says a Spreads PDF names its sheets, and the players' Defending explains Roll with.", async () => {
    let r = null;
    let a = null;
    let gone = null;
    let restored = false;
    try {
      r = await writeInPage(gm, async ([sys, scale]) => {
        const ns = "base-knavery";
        const F = (k, d) => game.i18n.format(k, d);
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const until = async (fn, ms = 8000) => {
          const end = Date.now() + ms * scale;
          for (;;) {
            const v = await fn();
            if (v) return v;
            if (Date.now() > end) return null;
            await wait(100);
          }
        };
        const keep = globalThis.knProbeBatch51 = {
          settings: Object.fromEntries(["hp-take-5", "rulebook-for-players", "rulebook-pdf"].map((k) => [k, game.settings.get(ns, k)])),
          actors: [], messages: game.messages.map((m) => m.id),
        };
        const S = await import(`${sys}/settings.js`);
        const LU = await import(`${sys}/level-up.js`);
        const CG = await import(`${sys}/character-generator.js`);
        const out = {};
        // 1. The setting, in the Homebrew group right after Ranged ammo.
        const cfg = game.settings.settings.get(`${ns}.hp-take-5`);
        const homebrew = S.SETTING_GROUPS?.find((g) => g.id === "homebrew")?.keys ?? [];
        out.setting = {
          has: !!cfg, boolean: cfg?.type === Boolean, default: cfg?.default ?? null, scope: cfg?.scope ?? null,
          afterAmmo: homebrew.indexOf("hp-take-5") === homebrew.indexOf("ranged-ammo") + 1,
        };
        if (!out.setting.has) return out;
        // 2. The overdrive glyph on the dashboard's buttons: drawn in a ::before (as Font Awesome's), so core's
        // scene-tool BUTTON wearing the class keeps its 32px square beside its peers (met hand-testing, 2026-12-22).
        const hudIcon = document.querySelector("#knavery-dashboard-hud i");
        const bs = hudIcon ? getComputedStyle(hudIcon, "::before") : null;
        // Only the ACTIVE control group's tools are in the DOM: bring the tokens group up first.
        await ui.controls.activate({ control: "tokens" });
        const tool = await until(() => document.querySelector('[data-tool="knaveryDashboard"]'), 4000);
        // Each tool button sits in its own <li>: look for a peer across the whole menu, core's select first.
        const peer = document.querySelector('[data-tool="select"]')
          ?? tool?.closest("menu, ol, ul, div")?.querySelector('button[data-tool]:not([data-tool="knaveryDashboard"])');
        const rect = (el) => { const r = el.getBoundingClientRect(); return Math.round(r.width) + "x" + Math.round(r.height); };
        out.icon = {
          hud: !!hudIcon?.classList.contains("kn-icon-overdrive"),
          clipboard: !!document.querySelector("#knavery-dashboard-hud .fa-clipboard-list"),
          mask: /overdrive\.svg/.test((bs?.maskImage ?? "") + (bs?.webkitMaskImage ?? "")),
          actors: !!document.querySelector("#knavery-directory-buttons i.kn-icon-overdrive"),
          settingsTab: !!document.querySelector(".knavery-sidebar-tools i.kn-icon-overdrive"),
          toolSquare: !!tool && !!peer
            && Math.abs(tool.getBoundingClientRect().width - peer.getBoundingClientRect().width) < 2
            && Math.abs(tool.getBoundingClientRect().height - peer.getBoundingClientRect().height) < 2,
          toolSizes: (tool ? rect(tool) : "no tool") + " vs " + (peer ? rect(peer) : "no peer"),
        };
        // 3. The rulebook's book button: the GM's always, under the dashboard's; a player's once the book is shared.
        const book = document.getElementById("knavery-rulebook-hud");
        out.book = {
          gm: !!book, under: book?.previousElementSibling?.id === "knavery-dashboard-hud",
          icon: !!book?.querySelector("i.fa-book-open"),
        };
        await game.settings.set(ns, "rulebook-pdf", "knavery-rulebook/probe-book.pdf");
        await game.settings.set(ns, "rulebook-for-players", true);
        // 4. Take 5 hit points.
        await game.settings.set(ns, "hp-take-5", true);
        const closeDialog = async (mark) => {
          [...foundry.applications.instances.values()].find((x) => x.element?.matches?.(mark) || x.element?.querySelector?.(mark))?.close();
          await until(() => !document.querySelector(mark), 4000);
        };
        game.knavery.createCharacterInteractive();
        let dlg = await until(() => document.querySelector(".knavery-create-chooser"), 20000);
        out.createOn = dlg ? {
          take5: !!dlg.querySelector('input[name="hp-choice"][value="take5"]'),
          ticked: dlg.querySelector('input[name="hp-choice"][value="take5"]')?.checked === true,
          roll: !!dlg.querySelector('input[name="hp-choice"][value="roll"]'),
          // The radios say whose offer this is (user, 2026-12-22), and the builder tile glows.
          offer: !!dlg.querySelector(".kn-create-hp-offer"),
          // Round 4: the offer at full size, the chooser's 16px gaps tightened (user, same day).
          offerSize: parseFloat(getComputedStyle(dlg.querySelector(".kn-create-hp-offer"))?.fontSize) || 0,
          // The offer in the user's words, on one line (user, 2026-12-23); the tiles' titles and
          // hints balance their lines, and none ends on a lone word (the no-lone-words rule).
          offerLines: (() => {
            const p = dlg.querySelector(".kn-create-hp-offer");
            const cs = p && getComputedStyle(p);
            return cs ? {
              text: p.textContent.trim(),
              lines: Math.round(p.getBoundingClientRect().height / (parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2)),
            } : null;
          })(),
          subsBalanced: [...dlg.querySelectorAll(".form-footer .kn-create-sub")].map((s) => {
            const cs = getComputedStyle(s);
            return (cs.textWrapStyle ?? cs.textWrap ?? "").includes("balance");
          }),
          titlesBalanced: [...dlg.querySelectorAll(".form-footer button > span:not(.kn-create-sub)")].map((s) => {
            const cs = getComputedStyle(s);
            return (cs.textWrapStyle ?? cs.textWrap ?? "").includes("balance");
          }),
          // Each tile's title and hint: the words on its last line, by where each word sits.
          loneWords: [...dlg.querySelectorAll(".form-footer button > span")].map((el) => {
            const tops = [];
            const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
            for (let n = walker.nextNode(); n; n = walker.nextNode()) {
              for (const m of n.data.matchAll(/\S+/g)) {
                const range = document.createRange();
                range.setStart(n, m.index);
                range.setEnd(n, m.index + m[0].length);
                const b = range.getBoundingClientRect();
                if (b.width) tops.push(b.top);
              }
            }
            const lines = [];
            for (const t of tops) {
              if (!lines.length || t - lines.at(-1).top > 4) lines.push({ top: t, words: 1 });
              else lines.at(-1).words += 1;
            }
            return { text: el.textContent.trim(), lines: lines.length, last: lines.at(-1)?.words ?? 0 };
          }).filter((x) => x.lines > 1 && x.last < 2),
          contentGap: parseFloat(getComputedStyle(dlg.querySelector(".dialog-content"))?.rowGap) || 0,
          glow: getComputedStyle(dlg.querySelector('.form-footer button[data-action="builder"]')).boxShadow !== "none",
        } : null;
        // The choice rides into the builder's own HP section, still ticked on Take 5. The section
        // explains the offer, and taking the 5 rolls nothing: one line, no die (user, 2026-12-22,
        // "rerolling Hit points makes no sense").
        dlg?.querySelector('.form-footer button[data-action="builder"]')?.click();
        dlg = await until(() => document.querySelector(".knavery-builder .kn-builder-foot") && document.querySelector(".knavery-builder"), 20000);
        const hpSec = () => document.querySelector('.knavery-builder [data-section="hp"]');
        out.builderOn = dlg ? {
          take5: !!dlg.querySelector('input[name="hp-choice"][value="take5"]'),
          ticked: dlg.querySelector('input[name="hp-choice"][value="take5"]')?.checked === true,
          offer: hpSec()?.querySelector(".kn-b-hint")?.textContent.trim() === game.i18n.localize("KNAVERY.Chooser.HpOffer"),
          // One line here too.
          offerOneLine: (() => {
            const h = hpSec()?.querySelector(".kn-b-hint");
            const cs = h && getComputedStyle(h);
            return !!h && Math.round(h.getBoundingClientRect().height / (parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2)) === 1;
          })(),
          noDie: !hpSec()?.querySelector(".kn-b-die"),
          tookLine: [...(hpSec()?.querySelectorAll(".kn-b-note") ?? [])].map((n) => n.textContent.trim()),
        } : null;
        // Chancing the roll brings the die back, and each level's line says what the rule did.
        const rollRadio = dlg?.querySelector('input[name="hp-choice"][value="roll"]');
        if (rollRadio) {
          rollRadio.checked = true;
          rollRadio.dispatchEvent(new Event("change", { bubbles: true }));
          await until(() => hpSec()?.querySelector(".kn-b-die"), 8000);
          out.builderRoll = {
            die: !!hpSec()?.querySelector(".kn-b-die"),
            lines: [...(hpSec()?.querySelectorAll(".kn-b-note") ?? [])].map((n) => n.textContent.trim()),
          };
        }
        await closeDialog(".knavery-builder");
        // The API: Take 5 gives a 5 HP knave; the roll, with every die at its top face, a 6.
        const k5 = await CG.createCharacter({ mode: "random", level: 1, name: "Probe Take5 Knave", hp: "take5" });
        if (k5) keep.actors.push(k5.id);
        out.take5 = { max: k5?._source.system.hp.max ?? null, value: k5?._source.system.hp.value ?? null };
        const real = CONFIG.Dice.randomUniform;
        CONFIG.Dice.randomUniform = () => 0.0001;
        let k6 = null;
        try {
          k6 = await CG.createCharacter({ mode: "random", level: 1, name: "Probe Roll6 Knave", hp: "roll" });
        } finally { CONFIG.Dice.randomUniform = real; }
        if (k6) keep.actors.push(k6.id);
        out.rolled = { max: k6?._source.system.hp.max ?? null };
        // Level up: +5 taken, the 1d6 rolled.
        await LU.applyLevelUp(k5, ["STR", "DEX", "CON"], { take5: true });
        out.lvl5 = k5._source.system.hp.max;
        CONFIG.Dice.randomUniform = () => 0.0001;
        try {
          await LU.applyLevelUp(k5, ["STR", "DEX", "CON"], { take5: false });
        } finally { CONFIG.Dice.randomUniform = real; }
        out.lvl6 = k5._source.system.hp.max;
        // The Level Up window carries the radio and the Take-5 hint.
        out.hint = LU.hpRuleHint(2, 5);
        out.hintWant = F("KNAVERY.HpHint.TakeFive", { max: 5 });
        out.windowHintWant = F("KNAVERY.HpHint.TakeFive", { max: k5._source.system.hp.max });
        await k5.update({ "system.xp": 100000 }, { knNoLog: true });
        LU.openLevelUp(k5);
        dlg = await until(() => document.querySelector(".kn-levelup")?.closest(".application") ?? null);
        out.lvlWindow = dlg ? {
          radio: !!dlg.querySelector('.kn-levelup-hp input[name="hp"][value="take5"]'),
          hint: dlg.querySelector(".kn-levelup .hint")?.textContent.trim() ?? "",
        } : null;
        await closeDialog(".kn-levelup");
        // The light theme's input glow (core's --input-box-shadow) must not paint a square inside the round
        // ability circles or the shield (user, 2026-12-22, Phoebe's screenshot).
        await k5.sheet.render(true);
        await until(() => k5.sheet.element?.querySelector(".knavery-ability-circle input"));
        const circle = k5.sheet.element.querySelector(".knavery-ability-circle input");
        const shieldIn = k5.sheet.element.querySelector(".knavery-shield input.ac-input");
        out.naked = {
          circle: circle ? getComputedStyle(circle).boxShadow : null,
          shield: shieldIn ? getComputedStyle(shieldIn).boxShadow : null,
        };
        await k5.sheet.close();
        // Off: no radio.
        await game.settings.set(ns, "hp-take-5", false);
        game.knavery.createCharacterInteractive();
        dlg = await until(() => document.querySelector(".knavery-create-chooser"), 20000);
        out.createOff = dlg ? { radio: !!dlg.querySelector('input[name="hp-choice"]'), offer: !!dlg.querySelector(".kn-create-hp-offer") } : null;
        await closeDialog(".knavery-create-chooser");
        // 5. The Guide.
        const guide = await game.packs.get(`${ns}.guide`).getDocuments();
        const pageText = (name) => guide[0]?.pages.find((p) => p.name === name)?.text.content ?? "";
        const rolling = pageText("Rolling and Fighting (players)");
        out.guide = {
          homebrew: /Hit points: take 5 or roll/.test(pageText("Rules: Knave, Knave 2e or a Mix (GM)")),
          rulebook: /Spreads PDF says so in a strip/.test(pageText("Your Rulebook and the Tables (GM)")),
          defending: /Defend with/.test(rolling) && /opposed check/.test(rolling),
        };
        return out;
      }, [SYS, TIME_SCALE], { label: "part 51's checks" });

      // Alice's book button appears while the book is shared.
      a = await writeInPage(alice, async (scale) => {
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const end = Date.now() + 10000 * scale;
        let btn = null;
        while (!btn && Date.now() < end) { btn = document.getElementById("knavery-rulebook-hud"); if (!btn) await wait(200); }
        return btn ? {
          shown: true, icon: !!btn.querySelector("i.fa-book-open"), top: btn.parentElement?.id === "ui-left-column-1",
          dashboard: !!document.getElementById("knavery-dashboard-hud"),
        } : { shown: false };
      }, TIME_SCALE, { label: "Alice's book button" });
    } finally {
      restored = await writeInPage(gm, async ([scale]) => {
        const ns = "base-knavery";
        const keep = globalThis.knProbeBatch51;
        if (!keep) return false;
        for (const [k, v] of Object.entries(keep.settings)) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        for (const id of keep.actors) await game.actors.get(id)?.delete();
        for (let i = 0; i < 2; i++) {
          const fresh = game.messages.filter((m) => !keep.messages.includes(m.id)).map((m) => m.id);
          if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
          await new Promise((res) => setTimeout(res, 500 * scale));
        }
        delete globalThis.knProbeBatch51;
        return Object.entries(keep.settings).every(([k, v]) => game.settings.get(ns, k) === v)
          && keep.actors.every((id) => !game.actors.has(id)) && game.messages.every((m) => keep.messages.includes(m.id));
      }, [TIME_SCALE], { label: "part 51's cleanup" }).catch(() => false);
      // The book shared no more: Alice's button leaves.
      gone = await writeInPage(alice, async (scale) => {
        const wait = (ms) => new Promise((res) => setTimeout(res, ms));
        const end = Date.now() + 10000 * scale;
        while (document.getElementById("knavery-rulebook-hud") && Date.now() < end) await wait(200);
        return !document.getElementById("knavery-rulebook-hud");
      }, TIME_SCALE, { label: "Alice's book button gone" }).catch(() => null);
    }
    const x = r ?? {};
    const has = (o, want) => !!o && Object.entries(want).every(([k, v]) => o[k] === v);
    ok(has(x.setting, { has: true, boolean: true, default: false, scope: "world", afterAmmo: true }),
      "Hit points: take 5 or roll is a world switch, off by default, in Configure Homebrew Rules right after Ranged ammo", JSON.stringify(x.setting ?? null));
    ok(has(x.icon, { hud: true, clipboard: false, mask: true, actors: true, settingsTab: true, toolSquare: true }),
      "the dashboard's buttons wear Lorc's Overdrive: the HUD button's glyph is the masked overdrive.svg (a ::before) with no clipboard left, the Actors-header and Settings-sidebar buttons carry it too, and the scene tool stays as square as its peers",
      JSON.stringify(x.icon ?? null));
    ok(has(x.book, { gm: true, under: true, icon: true }),
      "the GM's book button sits under the dashboard's in the left toolbar, a book glyph, before any book is set", JSON.stringify(x.book ?? null));
    ok(a?.shown === true && a.icon === true && a.top === true && a.dashboard === false,
      "with a book set and Players may read it on, Alice gets the book button at the top of her left toolbar, and no dashboard button", JSON.stringify(a ?? null));
    ok(gone === true, "the book shared no more, Alice's button leaves without a reload", JSON.stringify({ gone }));
    ok(has(x.createOn, { take5: true, ticked: true, roll: true, offer: true, glow: true }) && has(x.builderOn, { take5: true, ticked: true })
      && x.createOn?.offerSize >= 14 && x.createOn.contentGap > 0 && x.createOn.contentGap <= 10
      && x.createOn.offerLines?.text === "Game Master's offer: 5 hit points or roll 1d6 per level" && x.createOn.offerLines.lines === 1
      && x.createOn.subsBalanced?.length >= 2 && x.createOn.subsBalanced.every(Boolean)
      && x.createOn.titlesBalanced?.length >= 2 && x.createOn.titlesBalanced.every(Boolean) && x.createOn.loneWords?.length === 0
      && x.builderOn?.offerOneLine === true
      && has(x.createOff, { radio: false, offer: false }),
    "the chooser asks Take 5 (ticked) or Roll 1d6 while the switch is on — the Game Master's offer said above the radios at full size, in the user's words on one line (in the builder too), the tiles' titles and hints balanced with no word alone on a last line, the chooser's gaps tightened, the builder tile glowing, the builder's HP section carrying it — and not at all once it is off",
    JSON.stringify({ on: x.createOn ?? null, builder: x.builderOn ?? null, off: x.createOff ?? null }));
    ok(x.builderOn?.offer === true && x.builderOn.noDie === true
      && x.builderOn.tookLine?.length === 1 && /Took 5 each level/.test(x.builderOn.tookLine[0])
      && x.builderRoll?.die === true && /^Level 1: /.test(x.builderRoll.lines?.[0] ?? ""),
    "the builder's HP section states the offer; taking the 5 shows one line and no die, and chancing the roll brings the die and the level lines back (user, 2026-12-22)",
    JSON.stringify({ on: x.builderOn ?? null, roll: x.builderRoll ?? null }));
    ok(has(x.take5, { max: 5, value: 5 }) && has(x.rolled, { max: 6 }),
      "createCharacter: Take 5 makes a 5 HP knave; the roll, every die at its top face, a 6 HP one", JSON.stringify({ take5: x.take5, rolled: x.rolled }));
    ok(x.lvl5 === 10 && x.lvl6 === 16,
      "Level Up: +5 taken makes 10, then the 1d6 rolled (a 6) makes 16 — the edition's reroll rule is replaced", JSON.stringify({ lvl5: x.lvl5, lvl6: x.lvl6 }));
    ok(!!x.hint && x.hint === x.hintWant && has(x.lvlWindow, { radio: true }) && x.lvlWindow.hint === x.windowHintWant,
      "the HP hint reads the Take-5 sentence, in the Level Up window too, whose radio is there", JSON.stringify({ hint: x.hint, window: x.lvlWindow ?? null, want: x.windowHintWant }));
    ok(has(x.guide, { homebrew: true, rulebook: true, defending: true }),
      "the Guide: Homebrew Rules lists Hit points: take 5 or roll; the rulebook page says a Spreads PDF names its sheets; the players' Defending explains Defend with",
      JSON.stringify(x.guide ?? null));
    ok(x.naked?.circle === "none" && x.naked?.shield === "none",
      "the light theme's input glow paints no square inside the round ability circles or the shield (user, 2026-12-22)",
      JSON.stringify(x.naked ?? null));
    ok(restored === true, "the settings, actors and chat cards the part made are put back or deleted", JSON.stringify({ restored }));
  });

  /* ------------------------------------------------------------------ */
  await section("52. The one-window builder: locks, picks, spells follow INT, Create writes the build, Roll Character applies.", async () => {
    const r = await writeInPage(gm, async ([sys, scale]) => {
      const until = async (fn, ms = 10000) => {
        const end = Date.now() + ms * scale;
        for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await new Promise((res) => setTimeout(res, 150)); }
      };
      const ns = "base-knavery";
      const CB = await import(`${sys}/character-builder.js`);
      const G = await import(`${sys}/character-generator.js`);
      const LU = await import(`${sys}/level-up.js`);
      const R = await import(`${sys}/rules.js`);
      const keep = {
        level: game.settings.get(ns, "min-creation-level"),
        rules: Object.keys((await import(`${sys}/config.js`)).RULES_PRESETS["2e"]).map((k) => [k, game.settings.get(ns, k)]),
        actors: [], tables: [],
      };
      const out = {};
      try {
        // A 2e world at level 1, with a Careers table of this part's own: deterministic careers and spellbooks.
        await R.applyRules("2e");
        await game.settings.set(ns, "min-creation-level", 1);
        // The 100 Knave 1e spells: the probe world's own Spells table holds two, and starting spellbooks never repeat a
        // spell, so INT 3 would make only two books (keep.rules restores spell-list, one of the edition presets).
        await game.settings.set(ns, "spell-list", "1e");
        const rows = ["Tinker: hammer, twine", "Falconer: falcon, glove", "Gravedigger: shovel, lantern"];
        const existing = game.tables.getName("Careers");
        const table = existing ?? await RollTable.create({
          name: "Careers", formula: "1d3",
          results: rows.map((t, i) => ({ type: "text", name: t, range: [i + 1, i + 1], weight: 1 })),
        });
        if (!existing) keep.tables.push(table.id);

        await CB.KnaveryCharacterBuilder.open();
        const app = await until(() => [...foundry.applications.instances.values()].find((x) => x.constructor.name === "KnaveryCharacterBuilder" && x.rendered));
        out.sections = [...app.element.querySelectorAll(".kn-b-section")].map((x) => x.dataset.section);

        // A locked section holds through Roll everything.
        app.draft.locks.abilities = true;
        const held = JSON.stringify(app.draft.abilities.base);
        await app.rollAll();
        out.lockHeld = JSON.stringify(app.draft.abilities.base) === held;
        app.draft.locks.abilities = false;

        // Spells follow INT: 3 points placed in INT make three spellbooks in the kit.
        app.draft.abilities = { mode: "points", base: { STR: 0, DEX: 0, CON: 0, INT: 3, WIS: 0, CHA: 0 }, rolls: null, swap: null, faces: null, raises: [] };
        await app.rollAbilities();
        out.spells3 = app.draft.spells.rows.length === 3;
        await app.render();
        out.kitRows = app.element.querySelectorAll('[data-section="kit"] .kn-b-items li:not(.kn-b-items-head)').length;
        // The spellbooks in their own section (round 9), one row each.
        out.spellRows = app.element.querySelectorAll('[data-section="spells"] li.kn-b-spell:not(.kn-b-spell-open)').length;
        out.careerNames = app.draft.careers.filter(Boolean).map((c) => c.career.name);
        out.careerItems = app.draft.careers.filter(Boolean).every((c) => c.items.length > 0);
        // Every career item has its own Kit row (spellbooks left the Kit in round 9; the careers come from the world's table).
        out.careerItemCount = app.draft.careers.filter(Boolean).reduce((n, c) => n + c.items.length, 0);
        out.hpHead = app.element.querySelector('[data-section="hp"] .kn-b-hp-max')?.textContent.trim() ?? "";
        out.hpShown = app.draft.hp.max;

        // Create writes exactly the build: abilities, HP, coins, careers, traits, the portrait.
        app.draft.name = "Probe Builder Knave";
        const expect = {
          hp: app.draft.hp.max, coins: app.draft.coins, traits: { ...app.draft.traits },
          img: app.draft.portrait?.img ?? null, careers: [...out.careerNames].sort(),
        };
        app.element.querySelector('button[data-action="create"]').click();
        const pc = await until(() => { const a = game.actors.getName("Probe Builder Knave"); return a?.items.size > 0 && a.system.generationEnabled === false ? a : null; }, 30000);
        if (pc) keep.actors.push(pc.id);
        const src = pc?._source.system;
        out.made = !!pc && !document.querySelector(".knavery-builder");
        out.wrote = !!pc && src.abilities.INT.value === 3 && src.abilities.STR.value === 0
          && src.hp.max === expect.hp && src.coins === expect.coins
          && (!expect.img || pc.img === expect.img)
          && Object.entries(expect.traits).every(([k, v]) => src.traits[k] === v)
          && pc.items.filter((i) => i.type === "career").map((i) => i.name).sort().join() === expect.careers.join()
          && pc.items.filter((i) => i.type === "spellbook").length === 3;
        out.summaryCard = game.messages.contents.slice(-6).some((m) => m.getFlag(ns, "generation") && /Probe Builder Knave/.test(m.content));
        pc?.sheet.close();

        // Roll Character opens the same window and lands the build on the knave, after a confirmation.
        await CB.regenerateCharacter(pc);
        const app2 = await until(() => [...foundry.applications.instances.values()].find((x) => x.constructor.name === "KnaveryCharacterBuilder" && x.rendered && x.applyTo === pc));
        out.applyLabel = app2?.element.querySelector(".kn-b-create-label")?.textContent.trim() ?? "";
        app2.draft.name = "Probe Builder Reborn";
        app2.element.querySelector('button[data-action="create"]').click();
        const confirm = await until(() => [...foundry.applications.instances.values()].find((x) => x instanceof foundry.applications.api.DialogV2 && x.rendered));
        confirm?.element.querySelector('button[data-action="yes"]')?.click();
        out.applied = !!await until(() => game.actors.get(pc.id)?.name === "Probe Builder Reborn"
          && game.actors.get(pc.id).items.size > 0 && !document.querySelector(".knavery-builder"), 30000);

        // The request validators: raises, HP steps and gear rows are held to the dice and the tables.
        out.raisesOk = !!G.validRaises([["STR", "DEX", "CON"]], 2);
        out.raisesBad = G.validRaises([["STR", "STR", "CON"]], 2) === null && G.validRaises([["STR", "DEX", "CON"]], 3) === null;
        const b1 = LU.hpStepBounds(1, {});
        out.hpStepsOk = !!G.validHpSteps([b1.max], 1, null);
        out.hpStepsBad = G.validHpSteps([b1.max + 1], 1, null) === null && G.validHpSteps([b1.max], 2, null) === null;
        const choice = await G.careerChoiceList();
        out.careerResolve = (await G.resolveCareerChoice(choice[0]?.value))?.name === choice[0]?.label;
        out.careerForged = (await G.resolveCareerChoice("row:no-such-row")) === null && (await G.resolveCareerChoice(12)) === null;
        return out;
      } finally {
        for (const id of keep.actors) await game.actors.get(id)?.delete();
        for (const id of keep.tables) await game.tables.get(id)?.delete();
        for (const [k, v] of keep.rules) await game.settings.set(ns, k, v);
        await game.settings.set(ns, "min-creation-level", keep.level);
        for (const m of game.messages.contents.slice(-8).filter((m) => /Probe Builder/.test(m.content))) await m.delete();
        [...foundry.applications.instances.values()].find((x) => x.constructor.name === "KnaveryCharacterBuilder")?.close();
      }
    }, [SYS, TIME_SCALE], { label: "part 52's checks" });
    ok(["name", "abilities", "careers", "hp", "kit", "traits", "portrait"].every((x) => r.sections.includes(x)),
      "the builder stacks every section: name, abilities, careers, hit points, kit, traits, portrait", JSON.stringify(r.sections));
    ok(r.lockHeld === true, "a locked section holds through Roll everything unlocked", JSON.stringify({ lockHeld: r.lockHeld }));
    ok(r.spells3 === true && r.spellRows === 3 && r.kitRows >= r.careerItemCount && r.careerNames.length === 2 && r.careerItems,
      "three points in INT make three spellbooks in the Spellbooks section, and both careers bring their items into the kit list",
      JSON.stringify({ spells3: r.spells3, spellRows: r.spellRows, kitRows: r.kitRows, careerItemCount: r.careerItemCount, careers: r.careerNames, items: r.careerItems }));
    ok(Number(r.hpHead) === r.hpShown, "the Hit points section shows the rolled HP", JSON.stringify({ hpHead: r.hpHead, hp: r.hpShown }));
    ok(r.made && r.wrote && r.summaryCard,
      "Create writes exactly what the window showed — abilities, HP, coins, careers, traits, portrait — and whispers the summary card",
      JSON.stringify({ made: r.made, wrote: r.wrote, card: r.summaryCard }));
    ok(r.applyLabel.startsWith("Apply to") && r.applied === true,
      "Roll Character opens the builder as Apply to the knave, confirms, and lands the new build on it",
      JSON.stringify({ label: r.applyLabel, applied: r.applied }));
    ok(r.raisesOk && r.raisesBad && r.hpStepsOk && r.hpStepsBad && r.careerResolve && r.careerForged,
      "a player's request is held to the rules: raises are three different abilities a level, HP steps stay inside their dice, careers resolve only to real rows or career items",
      JSON.stringify({ raises: [r.raisesOk, r.raisesBad], hp: [r.hpStepsOk, r.hpStepsBad], careers: [r.careerResolve, r.careerForged] }));
  });

  await section("53. Create Knave: Roll Everything at once; forename and surname with dice and pick lists; Place the ability points covers the level's allowance and unticks; named portrait samples, double-click to the browser; Knave 2e p4's weapons and armor and the kit's offers in the kit picker (user, 2026-12-22 and 2026-12-23).", async () => {
    const r = await writeInPage(gm, async ([sys, scale]) => {
      const until = async (fn, ms = 10000) => {
        const end = Date.now() + ms * scale;
        for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await new Promise((res) => setTimeout(res, 150)); }
      };
      const ns = "base-knavery";
      const out = {};
      const keep = { actors: [] };
      try {
        // 0. The sidebar button reads Create Knave (user, 2026-12-22: "DUDE").
        out.button = document.querySelector("#knavery-directory-buttons button")?.textContent.trim() ?? "";

        // 1. Roll Everything: a whole knave at once, no builder window.
        game.knavery.createCharacterInteractive();
        let ch = await until(() => document.querySelector(".knavery-create-chooser"), 20000);
        const before = new Set(game.actors.map((a) => a.id));
        ch?.querySelector('.form-footer button[data-action="roll"]')?.click();
        const pc = await until(() => game.actors.find((a) => !before.has(a.id) && a.type === "character"
          && a.system.generationEnabled === false && a.items.size > 0), 30000);
        if (pc) keep.actors.push(pc.id);
        out.rolledAtOnce = !!pc && !document.querySelector(".knavery-builder");
        // Armed like a player would be (user, 2026-12-22, "not assigning a weapon or armor???"):
        // in a careers world the knave carries a weapon and armor, unless the kit already filled
        // every slot (rollRandomArms adds only what fits).
        out.rolledArms = pc ? {
          weapons: pc.items.filter((i) => i.type === "weapon").length,
          armor: pc.items.filter((i) => i.type === "armor").length,
          free: (pc.system.slotsMax ?? 0) - pc.calcSlotsUsed(),
        } : null;
        // The GM's recommended rations and torches come aboard, and nothing goes past the slots
        // (user, 2026-12-23), unless the card names what was set aside for them.
        const KEYS = await import(`${sys}/keys.js`);
        const card = game.messages.contents.slice(-6).reverse().find((m) => m.getFlag(ns, "generation"));
        const setAsideLine = !!card && card.content.includes(game.i18n.format("KNAVERY.Gen.SetAside", { list: "" }).replace(/[.:\s]+$/, ""));
        out.rolledKit = pc ? {
          rations: pc.items.some((i) => KEYS.isKind(i, "rations")),
          torch: pc.items.some((i) => KEYS.isKind(i, "torch")),
          used: pc.calcSlotsUsed(), max: pc.system.slotsMax ?? 0, setAsideLine,
          leftBehind: !!card && /Left behind/.test(card.content),
        } : null;
        await pc?.sheet?.close();

        // 2. The builder through the chooser.
        game.knavery.createCharacterInteractive();
        ch = await until(() => document.querySelector(".knavery-create-chooser"), 20000);
        ch?.querySelector('.form-footer button[data-action="builder"]')?.click();
        const app = await until(() => [...foundry.applications.instances.values()].find((x) => x.constructor.name === "KnaveryCharacterBuilder" && x.rendered), 20000);
        const el = () => app.element;

        // Each die shows what it rolls on (user, 2026-12-23): a table's formula, else its list's
        // length — two d10s for a d100, a d6 for the abilities, the pair of dice for the kit.
        const CB = await import(`${sys}/character-builder.js`);
        const LU0 = await import(`${sys}/level-up.js`);
        const R0 = await import(`${sys}/rules.js`);
        const dieOf = (sel) => el().querySelector(sel)?.querySelector("i")?.className ?? null;
        const pair = el().querySelector("i.kn-d100");
        out.dice = {
          first: dieOf('button[data-action="rollNamePart"][data-part="first"]'), wantFirst: CB.dieIcon(app.dice.first),
          last: dieOf('button[data-action="rollNamePart"][data-part="last"]'), wantLast: CB.dieIcon(app.dice.last),
          name: dieOf('[data-section="name"] .kn-b-head .kn-b-die'),
          abilities: dieOf('[data-section="abilities"] .kn-b-head .kn-b-die'),
          kit: dieOf('[data-section="kit"] .kn-b-head .kn-b-die'),
          portrait: dieOf('[data-section="portrait"] .kn-b-head .kn-b-die'),
          careers: R0.usesCareers() ? dieOf('[data-section="careers"] .kn-b-head .kn-b-die') : "off",
          wantCareers: R0.usesCareers() ? CB.dieIcon(app.dice.careers) : "off",
          hp: dieOf('[data-section="hp"] .kn-b-head .kn-b-die'),
          wantHp: R0.takeFiveHp() ? null : CB.dieIcon(LU0.firstLevelHpFormula()),
          pure: [CB.dieIcon("1d100"), CB.dieIcon("1d20"), CB.dieIcon("1d4 + 2"), CB.dieIcon("1d6 + 1d8"), CB.dieIcon(12), CB.dieIcon(37), CB.dieIcon(null),
            CB.dieIcon("1d3"), CB.dieIcon("1d200"), CB.dieIcon(250)],
          // The d100 is this project's drawing of two d10s, a mask in the text colour.
          pairMask: pair ? (getComputedStyle(pair).maskImage || getComputedStyle(pair).webkitMaskImage || "") : "none shown",
        };

        // The name: two labelled fields, rolled, joined in the draft; typing renames Create.
        const first = el().querySelector('input[name="first-name"]');
        const last = el().querySelector('input[name="last-name"]');
        out.nameFields = {
          two: !!first && !!last,
          rolled: !!first?.value,
          joined: app.draft.name === [first?.value, last?.value].filter(Boolean).join(" "),
          labeled: !!el().querySelector('label[for="kn-b-first-name"]') && !!el().querySelector('label[for="kn-b-last-name"]'),
          lists: el().querySelectorAll('button[data-action="pickNamePart"]').length === 2
            && el().querySelectorAll('button[data-action="rollNamePart"]').length === 2,
        };
        first.value = "Probe";
        first.dispatchEvent(new Event("input", { bubbles: true }));
        last.value = "Chooser";
        last.dispatchEvent(new Event("input", { bubbles: true }));
        out.createLabel = el().querySelector(".kn-b-create-label")?.textContent.trim() ?? "";

        // The pick list: the forename's list icon opens a searchable list, and a click takes the name.
        el().querySelector('button[data-action="pickNamePart"][data-part="first"]')?.click();
        const choice = await until(() => document.querySelector(".kn-b-name-picker .kn-b-name-choice"), 8000);
        out.namePick = { rows: document.querySelectorAll(".kn-b-name-picker .kn-b-name-choice").length };
        const pickedName = choice?.dataset.name ?? null;
        choice?.click();
        out.namePick.took = !!await until(() => el().querySelector('input[name="first-name"]')?.value === pickedName
          && !document.querySelector(".kn-b-name-picker"), 8000);

        // 3. The place box ticks AND unticks (it could never be unticked before), and places the first level's 3
        // points; each level above 1 keeps its row of three picks (Knave 2e p4, p6; user, 2026-12-23).
        const place = el().querySelector('input[name="place"]');
        place.checked = true;
        place.dispatchEvent(new Event("change", { bubbles: true }));
        out.placeOn = !!await until(() => app.draft.abilities?.mode === "points" && el().querySelector(".kn-points"), 8000);
        const want = 3;
        out.placeBudget = {
          want,
          left: el().querySelector(".kn-points-left")?.textContent.trim() ?? "",
          label: el().querySelector(".kn-b-place")?.textContent.trim() ?? "",
          level: app.draft.level,
          raises: app.draft.abilities.raises.length,
          rows: el().querySelectorAll('[data-section="abilities"] .kn-b-level-row').length,
        };
        const place2 = await until(() => el().querySelector('input[name="place"]:checked'), 8000);
        // A real toggle while checked (user, 2026-12-22, "it should be a toggle!!!"): core paints a
        // duotone glyph on BOTH pseudo-elements of a checked box (foundry2.css :checked::after), so
        // the switch must clear ::after too, and stand its 40px track wide.
        out.placeLook = place2 ? {
          after: getComputedStyle(place2, "::after").content,
          width: Math.round(place2.getBoundingClientRect().width),
          isSwitch: place2.classList.contains("kn-switch"),
        } : null;
        place2.checked = false;
        place2.dispatchEvent(new Event("change", { bubbles: true }));
        out.placeOff = !!await until(() => app.draft.abilities?.mode !== "points" && !el().querySelector(".kn-points")
          && el().querySelector('input[name="place"]') && !el().querySelector('input[name="place"]:checked'), 8000);

        // 4. The kit picker (user, 2026-12-23): one button, "Click here to add weapons, armor, or other gear", opens a
        // window with the two boxes and the groups; each row names its slots and a + takes it, the boxes
        // following; ammo shows only once a weapon that shoots it is taken, and goes with it; what would not
        // fit has its + off and says what it needs, and a forced + is refused; a reroll that leaves less
        // room sets the newest picks aside; the kit list's × puts each back; Done and the builder close it.
        const R = await import(`${sys}/rules.js`);
        out.armsOn = R.usesCareers();
        const addBtn = el().querySelector('button[data-action="openKitPicker"]');
        out.arms = { button: !!addBtn, select: !!el().querySelector('select[name="arms-add"]') };
        if (addBtn) {
          out.arms.label = addBtn.textContent.trim() === game.i18n.localize("KNAVERY.Builder.ArmsAdd")
            && game.i18n.localize("KNAVERY.Builder.ArmsAdd") === "Click here to add weapons, armor, or other gear";
          // A known slate: no careers, no spellbooks, CON 3 — thirteen slots, the coins under one.
          app.draft.careers = [null, null];
          app.draft.spells = { rows: [], missing: false };
          app.draft.abilities.base.CON = 3;
          await app.render();
          // Nothing greyed in the kit list: only what the knave starts with, under its head.
          out.arms.list = {
            head: !!el().querySelector(".kn-b-items li.kn-b-items-head"),
            noBoxes: !el().querySelector(".kn-b-items input.kn-b-take"),
            noGrey: !el().querySelector(".kn-b-items li.kn-b-left, .kn-b-items li.kn-b-noroom"),
          };
          el().querySelector('button[data-action="openKitPicker"]').click();
          const picker = await until(() => (app.picker?.rendered ? app.picker : null), 8000);
          const pel = () => app.picker?.element;
          const group = (key) => pel()?.querySelector(`.kn-kp-group[data-group="${key}"]`);
          const row = (sel) => pel()?.querySelector(sel);
          const capText = (root) => root?.querySelector(".kn-b-cap-slots .kn-b-cap-val")?.textContent.trim() ?? null;
          const sameBoxes = () => capText(pel()) !== null && capText(pel()) === capText(el())
            && pel().querySelector(".kn-b-cap-ac .kn-b-cap-val")?.textContent.trim() === el().querySelector(".kn-b-cap-ac .kn-b-cap-val")?.textContent.trim();
          out.arms.picker = picker ? {
            boxes: sameBoxes(),
            groups: ["recommended", "kit", "weapons", "armor"].every((k) => !!group(k)),
            noAmmo: !group("ammo"),
            rec: ["rations", "torches"].every((k) => !!group("recommended")?.querySelector(`.kn-kp-row[data-key="${k}"]`)),
            labelled: [...pel().querySelectorAll(".kn-kp-row .kn-kp-slots")].every((s) => /^(no slot|\d+ slots?|needs \d+ · \d+ free)$/.test(s.textContent.trim())),
            search: !!pel().querySelector("input.kn-kp-filter"),
          } : null;
          if (picker) {
            const armsRows = () => [...pel().querySelectorAll('.kn-kp-group[data-group="weapons"] .kn-kp-row, .kn-kp-group[data-group="armor"] .kn-kp-row')];
            const fitting = () => armsRows().filter((r) => r.querySelector('button[data-action="pickAdd"]:not([disabled])')).map((r) => r.dataset.name);
            const blockedRows = () => armsRows().filter((r) => r.querySelector('button[data-action="pickAdd"][disabled]'));
            const addArms = async (name) => {
              const n = app.draft.arms.length;
              const r = armsRows().find((x) => x.dataset.name === name);
              r?.querySelector('button[data-action="pickAdd"]')?.click();
              return !!await until(() => app.draft.arms.length === n + 1 && sameBoxes(), 8000);
            };
            // The rope, taken first, is the oldest pick: the set-aside below leaves it.
            row('.kn-kp-row[data-key="rope"] button[data-action="pickAdd"]')?.click();
            out.arms.rope = !!await until(() => app.draft.kitTake.rope === true
              && row('.kn-kp-row[data-key="rope"]')?.classList.contains("kn-kp-taken")
              && el().querySelector('.kn-b-items button[data-action="removeTake"][data-take="rope"]') && sameBoxes(), 8000);
            // A Bow brings the ammo offer; taking the arrows, then putting the Bow back, takes the arrows away too.
            const bowName = armsRows().map((r) => r.dataset.name).find((n) => n === "Bow") ?? null;
            out.arms.ammo = { bow: bowName };
            if (bowName && await addArms(bowName)) {
              out.arms.ammo.offered = !!await until(() => group("recommended")?.querySelector('.kn-kp-row[data-key="arrows"] .kn-b-rec'), 8000);
              row('.kn-kp-row[data-key="arrows"] button[data-action="pickAdd"]')?.click();
              out.arms.ammo.taken = !!await until(() => app.draft.kitTake.arrows === true
                && el().querySelector('.kn-b-items button[data-action="removeTake"][data-take="arrows"]'), 8000);
              const n = app.draft.arms.length;
              armsRows().find((x) => x.dataset.name === bowName)?.querySelector('button[data-action="pickRemove"]')?.click();
              out.arms.ammo.gone = !!await until(() => app.draft.arms.length === n - 1 && app.draft.kitTake.arrows !== true
                && !pel()?.querySelector('.kn-kp-row[data-key="arrows"]') && !el().querySelector('.kn-b-items [data-take="arrows"]'), 8000);
            }
            const firstPick = fitting()[0];
            out.arms.option = firstPick ?? null;
            out.arms.added = !!firstPick && await addArms(firstPick)
              && [...el().querySelectorAll(".kn-b-items .kn-b-item-name")].some((x) => x.textContent.trim().startsWith(firstPick))
              && !!armsRows().find((x) => x.dataset.name === firstPick)?.querySelector(".kn-kp-count")?.textContent.includes("×1");
            // Fill until a row no longer fits: every pick lands, and the count never turns red.
            for (let i = 0; i < 16 && fitting().length && !blockedRows().length; i++) {
              if (!await addArms(fitting()[0])) break;
            }
            out.arms.greyed = blockedRows().length > 0
              && blockedRows().every((r) => /^needs \d+ · \d+ free$/.test(r.querySelector(".kn-kp-slots")?.textContent.trim()));
            out.arms.neverRed = !el().querySelector(".kn-b-cap-slots.peril") && !pel().querySelector(".kn-b-cap-slots.peril");
            // A greyed + forced through is refused: nothing lands.
            const blocked = blockedRows()[0];
            if (blocked) {
              const n = app.draft.arms.length;
              const b = blocked.querySelector('button[data-action="pickAdd"]');
              b.disabled = false;
              b.click();
              await new Promise((res) => setTimeout(res, 1500 * scale));
              out.arms.refused = app.draft.arms.length === n && !el().querySelector(".kn-b-cap-slots.peril");
            }
            // Fill every slot that is left, then take room away (CON 3 to 0): the newest picks are
            // set aside and named; the rope stays.
            for (let i = 0; i < 16 && fitting().length; i++) {
              if (!await addArms(fitting()[0])) break;
            }
            const had = app.draft.arms.map((a) => a.name);
            app.draft.abilities.base.CON = 0;
            await app.render();
            const note = await until(() => el().querySelector(".kn-b-set-aside"), 8000);
            out.arms.setAside = {
              note: !!note,
              fewer: app.draft.arms.length < had.length,
              oldestKept: app.draft.arms.every((a, i) => a.name === had[i]),
              rope: app.draft.kitTake.rope === true,
              fits: !el().querySelector(".kn-b-cap-slots.peril"),
              // The open picker follows the builder's render.
              follows: !!await until(() => sameBoxes(), 8000),
            };
            // Done closes the picker; the button opens it again.
            pel().querySelector('button[data-action="pickDone"]')?.click();
            out.arms.done = !!await until(() => !app.picker?.rendered, 8000);
          }
          // The kit list's × takes each back: the weapons and armor, then the rope.
          while (el().querySelector('button[data-action="removeArms"]')) {
            const n = app.draft.arms.length;
            el().querySelector('button[data-action="removeArms"]').click();
            if (!await until(() => app.draft.arms.length === n - 1, 8000)) break;
          }
          el().querySelector('button[data-action="removeTake"][data-take="rope"]')?.click();
          out.arms.removed = !!await until(() => app.draft.arms.length === 0 && app.draft.kitTake.rope !== true
            && !el().querySelector('button[data-action="removeArms"], button[data-action="removeTake"]'), 8000);
          // Opened again, the picker closes with the builder (below, app.close()).
          el().querySelector('button[data-action="openKitPicker"]')?.click();
          out.arms.reopened = !!await until(() => app.picker?.rendered, 8000);
          globalThis.knProbePicker = app.picker;
        }

        // 5. The portrait samples: at most one NAMED tile per gallery that is on; a click picks it,
        // a double-click opens that gallery in the portrait browser, as the big portrait does.
        const ART = await import(`${sys}/art.js`);
        const on = ART.GALLERIES.filter((g) => g.id !== "gameicons" && ART.galleryOn(g.id)).length;
        const tiles = await until(() => { const t = el().querySelectorAll(".kn-b-portrait-pick"); return t.length ? t : null; }, 8000);
        out.portrait = { tiles: tiles?.length ?? 0, withinOn: (tiles?.length ?? 0) >= 1 && (tiles?.length ?? 0) <= on };
        if (tiles?.length) {
          out.portrait.named = el().querySelectorAll(".kn-b-portrait-name").length === tiles.length;
          out.portrait.bigOpens = !!el().querySelector('button[data-action="openPortraits"] img.kn-b-portrait');
          const pickImg = tiles[tiles.length - 1].querySelector("img")?.getAttribute("src");
          tiles[tiles.length - 1].click();
          out.portrait.picked = !!await until(() => app.draft.portrait?.img === pickImg
            && el().querySelector(".kn-b-portrait")?.getAttribute("src") === pickImg, 8000);
          out.portrait.marked = !!await until(() => el().querySelector(".kn-b-portrait-pick.kn-b-chosen"), 8000);
          el().querySelector(".kn-b-portrait-pick.kn-b-chosen")?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
          out.portrait.gallery = !!await until(() => document.querySelector(".knavery-portrait-gallery"), 8000);
          await [...foundry.applications.instances.values()].find((x) => x.element?.querySelector?.(".knavery-portrait-gallery"))?.close();
        }
        await app.close();
        if (out.arms?.reopened) out.arms.closedWithBuilder = !!await until(() => !globalThis.knProbePicker?.rendered, 8000);
        delete globalThis.knProbePicker;
        return out;
      } finally {
        for (const id of keep.actors) await game.actors.get(id)?.delete();
        for (const x of [...foundry.applications.instances.values()]) {
          if (x.constructor.name === "KnaveryCharacterBuilder" || x.constructor.name === "KnaveryKitPicker" || x.element?.classList?.contains("kn-b-name-picker")
            || x.element?.querySelector?.(".knavery-portrait-gallery")) x.close();
        }
        for (const m of game.messages.contents.slice(-6).filter((m) => m.getFlag(ns, "generation"))) await m.delete();
      }
    }, [SYS, TIME_SCALE], { label: "part 53's checks" });
    ok(r.button === "Create Knave", "the Actors sidebar's button reads Create Knave (user, 2026-12-22)", JSON.stringify({ button: r.button }));
    ok(r.rolledAtOnce === true, "Roll Everything makes the knave at once: Char Gen Mode off, gear aboard, no builder window", JSON.stringify({ rolledAtOnce: r.rolledAtOnce }));
    const rk = r.rolledKit ?? {};
    ok(!r.armsOn || (((rk.rations && rk.torch) || rk.setAsideLine) && (rk.used <= rk.max || rk.setAsideLine) && rk.leftBehind === false),
      "Roll Everything takes the GM's recommended rations and torches and stays inside its slots, else its card names what was set aside; no Left behind line (user, 2026-12-23)",
      JSON.stringify({ armsOn: r.armsOn, ...rk }));
    const dz = r.dice ?? {};
    ok(dz.first === dz.wantFirst && dz.last === dz.wantLast && dz.abilities === "fas fa-dice-d6" && dz.kit === "fas fa-dice"
      && dz.portrait === "fas fa-dice" && dz.name === (dz.wantFirst === dz.wantLast ? dz.wantFirst : "fas fa-dice") && dz.careers === dz.wantCareers && (dz.wantHp === null || dz.hp === dz.wantHp)
      && JSON.stringify(dz.pure) === JSON.stringify(["kn-d100", "fas fa-dice-d20", "fas fa-dice-d4", "fas fa-dice", "fas fa-dice-d12", "kn-d100", "fas fa-dice",
        "fas fa-dice-d4", "kn-d100", "kn-d100"])
      && (dz.pairMask === "none shown" || dz.pairMask.includes("icons/d100.svg")),
    "each builder die shows what it rolls on: the smallest die that holds its table (two d10s for a d100, a d4 for a d3), the d100 past 100 rows too (the user: Name's dice all percentile), the pair for several rolls — a d6 for the abilities, the hit points' own die, the pair for the kit and portrait; the d100 wears the two-d10 drawing (user, 2026-12-23)",
    JSON.stringify(dz));
    ok(!r.armsOn || !!r.rolledArms && ((r.rolledArms.weapons >= 1 && r.rolledArms.armor >= 1) || r.rolledArms.free < 1),
      "Roll Everything arms the knave like a player would: a weapon and armor aboard in a careers world, unless the kit left no slot (user, 2026-12-22)",
      JSON.stringify({ armsOn: r.armsOn, ...r.rolledArms }));
    ok(r.nameFields?.two && r.nameFields.rolled && r.nameFields.joined && r.nameFields.labeled && r.nameFields.lists && r.createLabel === "Create Probe Chooser",
      "the name is two labelled fields, each with its die and pick list, rolled and joined, and typing renames the Create button",
      JSON.stringify({ ...r.nameFields, label: r.createLabel }));
    ok(r.namePick?.rows >= 1 && r.namePick.took === true,
      "the forename's pick list opens with the table's names, and a click takes one into the field", JSON.stringify(r.namePick ?? null));
    ok(r.placeOn === true && r.placeOff === true,
      "Place the ability points myself ticks to the steppers and unticks back to rolled scores", JSON.stringify({ on: r.placeOn, off: r.placeOff }));
    ok(r.placeBudget?.label.includes("3 first-level") && r.placeBudget.left.includes("3")
      && r.placeBudget.raises === r.placeBudget.level - 1 && r.placeBudget.rows === r.placeBudget.level - 1,
      "placing covers the first level's 3 points: the box names them, the points left show them, and each level above 1 keeps its row of picks (Knave 2e p4, p6)",
      JSON.stringify(r.placeBudget ?? null));
    ok(r.placeLook?.after === "none" && r.placeLook.width >= 40 && r.placeLook.isSwitch === true,
      "the place switch is a clean toggle while checked: core's duotone ::after glyph cleared and the 40px track whole (user, 2026-12-22)",
      JSON.stringify(r.placeLook ?? null));
    const sa = r.arms?.setAside ?? {};
    const kp = r.arms?.picker ?? {};
    const am = r.arms?.ammo ?? {};
    ok(r.armsOn
      ? (r.arms?.button && !r.arms.select && r.arms.label === true && r.arms.list?.head && r.arms.list.noBoxes && r.arms.list.noGrey
        && kp.boxes && kp.groups && kp.noAmmo && kp.rec && kp.labelled && kp.search)
      : r.arms?.button === false && r.arms?.select === false,
    "the Kit's one button reads Click here to add weapons, armor, or other gear and opens the kit picker; the kit list shows only what the knave starts with, under a Starting kit | Slots head, nothing greyed; the picker shows the same Slots and Armor Class boxes, the GM's recommended rations and torches, the rest of the kit, the weapons and armor, each row naming its slots, a search box, and no ammunition while no ranged weapon is taken (user, 2026-12-23; absent outside a careers kit)",
    JSON.stringify({ armsOn: r.armsOn, ...r.arms, setAside: undefined }));
    ok(!r.armsOn || (r.arms?.rope === true && (am.bow === null || (am.offered && am.taken && am.gone))),
      "the picker's + takes the rope (Taken, with its × in the kit list, the boxes following); a Bow brings the arrows offer, the arrows are taken, and putting the Bow back takes the arrows and the offer away (user, 2026-12-23: ammunition only with a weapon that shoots it)",
      JSON.stringify({ rope: r.arms?.rope, ammo: am }));
    ok(!r.armsOn || (r.arms?.added === true && r.arms.greyed === true && r.arms.neverRed === true && r.arms.refused === true
      && sa.note && sa.fewer && sa.oldestKept && sa.rope && sa.fits && sa.follows && r.arms.done === true && r.arms.removed === true
      && r.arms.reopened === true && r.arms.closedWithBuilder === true),
    "a weapon or armor pick lands in the kit list (×1 in the picker); what would not fit has its + off and reads \"needs n · m free\", a forced + refused, the count never red; CON 3 to 0 sets the newest picks aside, named, the oldest and the rope kept, the open picker following; Done closes it; the list's × puts each back; the picker closes with the builder",
    JSON.stringify({ armsOn: r.armsOn, added: r.arms?.added, greyed: r.arms?.greyed, neverRed: r.arms?.neverRed, refused: r.arms?.refused,
      setAside: sa, done: r.arms?.done, removed: r.arms?.removed, reopened: r.arms?.reopened, closed: r.arms?.closedWithBuilder }));
    ok(r.portrait?.withinOn && r.portrait.named === true && r.portrait.bigOpens === true && r.portrait.picked === true && r.portrait.marked === true
      && r.portrait.gallery === true,
    "the portrait row samples each gallery that is on, named; a click becomes the portrait, marked chosen, and a double-click opens the portrait browser",
    JSON.stringify(r.portrait ?? null));
  });

  await section("54. The kit is Knave 2e p4's offer, taken in the kit picker; ammunition only with a weapon that shoots it; nothing given unasked — the coins ticked, the GM recommending rations and torches (user, 2026-12-23); what was taken arrives at Create; an offer that would not fit is off and refused; Roll Everything takes the rations, torches and only its own weapons' ammo; the Game Master's coins-per-level formula pays a start above level 1, inside the socket's bounds; a spreads book's viewer URL opens fitted on the first spread.", async () => {
    const r = await writeInPage(gm, async ([sys, scale]) => {
      const until = async (fn, ms = 10000) => {
        const end = Date.now() + ms * scale;
        for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await new Promise((res) => setTimeout(res, 150)); }
      };
      const ns = "base-knavery";
      const CB = await import(`${sys}/character-builder.js`);
      const G = await import(`${sys}/character-generator.js`);
      const R = await import(`${sys}/rules.js`);
      const keep = {
        coins: game.settings.get(ns, "level-coins"),
        rules: Object.keys((await import(`${sys}/config.js`)).RULES_PRESETS["2e"]).map((k) => [k, game.settings.get(ns, k)]),
        actors: [], tables: [],
      };
      const out = {};
      try {
        // A 2e world with no coins-per-level formula and a Careers table of this part's own.
        await R.applyRules("2e");
        await game.settings.set(ns, "level-coins", "");
        const rows = ["Tinker: hammer, twine", "Gravedigger: shovel, lantern"];
        const existing = game.tables.getName("Careers");
        const table = existing ?? await RollTable.create({
          name: "Careers", formula: "1d2",
          results: rows.map((t, i) => ({ type: "text", name: t, range: [i + 1, i + 1], weight: 1 })),
        });
        if (!existing) keep.tables.push(table.id);

        await CB.KnaveryCharacterBuilder.open();
        const app = await until(() => [...foundry.applications.instances.values()].find((x) => x.constructor.name === "KnaveryCharacterBuilder" && x.rendered));
        const el = () => app.element;
        const kit = () => el().querySelector('[data-section="kit"]');

        // 1. The offer lives in the kit picker (user, 2026-12-23: "it should all be moved to the menu", nothing
        // greyed out): the kit list starts with no offer row, the coins ticked; the hints say the GM recommends
        // rations and torches; the picker lists them under Recommended by the GM, the rope under Other gear,
        // and no ammunition while no weapon that shoots it is taken.
        const pel = () => app.picker?.element;
        const group = (key) => pel()?.querySelector(`.kn-kp-group[data-group="${key}"]`);
        const hints = () => [...kit().querySelectorAll("p.kn-b-hint")].map((p) => p.textContent.trim());
        kit().querySelector('button[data-action="openKitPicker"]')?.click();
        const picker = await until(() => (app.picker?.rendered ? app.picker : null), 8000);
        const headInk = (key) => (group(key) ? getComputedStyle(group(key).querySelector("h4")).color : null);
        out.offer = {
          noOffers: !kit().querySelector('.kn-b-items [data-take], .kn-b-items .kn-b-left, .kn-b-items .kn-b-noroom'),
          coinsOn: !!kit().querySelector('.kn-b-coins input.kn-b-take[data-take="coins"]:checked'),
          hint: hints().includes(game.i18n.localize("KNAVERY.Builder.KitOffer")),
          shopHint: hints().some((t) => /Marketplace/.test(t)),
          picker: !!picker,
          rec: ["rations", "torches"].every((k) => !!group("recommended")?.querySelector(`.kn-kp-row[data-key="${k}"]`)),
          recHead: group("recommended")?.querySelector("h4")?.textContent.trim() === game.i18n.localize("KNAVERY.Builder.PickRecommended"),
          recInk: !!headInk("recommended") && headInk("recommended") !== headInk("kit"),
          rope: !!group("kit")?.querySelector('.kn-kp-row[data-key="rope"]'),
          noAmmo: !group("ammo"),
          // The spellbooks left the picker for their own section (round 9): nothing in it starts taken.
          nothingTaken: !pel()?.querySelector(".kn-kp-row.kn-kp-taken"),
          noSpellGroup: !group("spells"),
        };

        // 2. The picker's + takes rations and torches, the coins' box puts the purse back: the kit list
        // shows them with their ×, no rope; the coins line dims and the purse reads 0; Create makes exactly that.
        const take = async (key) => {
          pel()?.querySelector(`.kn-kp-row[data-key="${key}"] button[data-action="pickAdd"]`)?.click();
          return !!await until(() => app.draft.kitTake?.[key] === true
            && kit().querySelector(`.kn-b-items button[data-action="removeTake"][data-take="${key}"]`)
            && pel()?.querySelector(`.kn-kp-row[data-key="${key}"]`)?.classList.contains("kn-kp-taken"), 8000);
        };
        const coinsBox = () => kit().querySelector('input.kn-b-take[data-take="coins"]');
        let coinsOff = false;
        if (coinsBox()) {
          coinsBox().checked = false;
          coinsBox().dispatchEvent(new Event("change", { bubbles: true }));
          coinsOff = !!await until(() => app.draft.kitTake?.coins === false && coinsBox()?.checked === false, 8000);
        }
        out.ticked = await take("rations") && await take("torches") && coinsOff;
        out.look = {
          listed: ["rations", "torches"].every((k) => !!kit().querySelector(`.kn-b-items [data-take="${k}"]`)),
          rope: !kit().querySelector('.kn-b-items [data-take="rope"]'),
          coins: !!await until(() => kit().querySelector(".kn-b-coins.kn-b-left"), 8000),
          zero: app.draft.coins === 0,
        };
        await app.picker?.close();
        app.draft.name = "Probe Kit Offer";
        el().querySelector('button[data-action="create"]').click();
        const pc = await until(() => { const a = game.actors.getName("Probe Kit Offer"); return a?.items.size > 0 && a.system.generationEnabled === false ? a : null; }, 30000);
        if (pc) keep.actors.push(pc.id);
        const pcCard = game.messages.contents.slice(-4).find((m) => m.getFlag(ns, "generation") && m.content.includes("Probe Kit Offer"));
        out.made = pc ? {
          rations: !!pc.items.getName("Rations"),
          torch: !!pc.items.getName("Torch"),
          arrows: !!pc.items.getName("Arrows"),
          rope: !!pc.items.getName("Rope (50')"),
          coins: pc.system.coins,
          lines: !!pcCard && !/Left behind/.test(pcCard.content) && !/Set aside/.test(pcCard.content),
        } : null;

        // 3. An offer that would not fit has its + off, says what it needs and is refused (user, 2026-12-23): a
        // second window, no careers or spellbooks, CON 0, weapons and armor taken in its picker until no slot is left.
        await CB.KnaveryCharacterBuilder.open();
        const app2 = await until(() => [...foundry.applications.instances.values()].find((x) => x.constructor.name === "KnaveryCharacterBuilder" && x.rendered && x !== app));
        if (app2) {
          app2.draft.careers = [null, null];
          app2.draft.spells = { rows: [], missing: false };
          app2.draft.abilities.base.CON = 0;
          await app2.render();
          app2.element.querySelector('button[data-action="openKitPicker"]')?.click();
          await until(() => app2.picker?.rendered, 8000);
          const pel2 = () => app2.picker?.element;
          const fitting = () => [...(pel2()?.querySelectorAll('.kn-kp-group[data-group="weapons"] .kn-kp-row, .kn-kp-group[data-group="armor"] .kn-kp-row') ?? [])]
            .filter((r) => r.querySelector('button[data-action="pickAdd"]:not([disabled])'));
          for (let i = 0; i < 16 && fitting().length; i++) {
            const n = app2.draft.arms.length;
            fitting()[0].querySelector('button[data-action="pickAdd"]').click();
            if (!await until(() => app2.draft.arms.length === n + 1, 8000)) break;
          }
          const rowOf = () => pel2()?.querySelector('.kn-kp-row[data-key="rations"]');
          const btn = () => rowOf()?.querySelector('button[data-action="pickAdd"]');
          await until(() => btn()?.disabled, 8000);
          out.noRoom = {
            greyed: btn()?.disabled === true && rowOf()?.classList.contains("kn-kp-noroom")
              && /^needs \d+ · \d+ free$/.test(rowOf()?.querySelector(".kn-kp-slots")?.textContent.trim() ?? ""),
            tip: btn()?.dataset.tooltip === "KNAVERY.Builder.NoRoom",
          };
          // Forced through anyway, the + is refused.
          if (btn()) {
            btn().disabled = false;
            btn().click();
            await new Promise((res) => setTimeout(res, 1500 * scale));
            out.noRoom.refused = app2.draft.kitTake.rations !== true && !app2.element.querySelector('.kn-b-items [data-take="rations"]')
              && !app2.element.querySelector(".kn-b-cap-slots.peril");
          }
          await app2.close();
        }

        // 4. Roll Everything (no picker): the coins, rations and torches, and only the ammo its own
        // weapons shoot — never the quiver without a bow (user, 2026-12-23) — inside its slots.
        // CON 3 by points leaves room; the arms pinned for the bow and sling cases.
        const SL = await import(`${sys}/documents/actor.js`);
        const KEYS = await import(`${sys}/keys.js`);
        const con3 = { STR: 0, DEX: 0, CON: 3, INT: 0, WIS: 0, CHA: 0 };
        const shape = async (built) => {
          const careerItems = [];
          for (const c of built.careers) for (const e of c.system?.startingItems ?? []) { const d = await G.resolveStartingItem(e); if (d) careerItems.push(d); }
          const all = [...built.items, ...careerItems];
          const shot = new Set(all.map(G.kitAmmoKind).filter(Boolean));
          const ammoKinds = Object.entries(built.kitTake ?? {}).filter(([, v]) => v).map(([k]) => k);
          const used = all.reduce((n, i) => n + SL.slotsForItem(i), 0) + G.kitCoinSlots(built.system.coins) + ammoKinds.length;
          return {
            kitTake: built.kitTake,
            rations: built.items.some((i) => KEYS.isKind(i, "rations")),
            torch: built.items.some((i) => KEYS.isKind(i, "torch")),
            rope: built.items.some((i) => i.name === "Rope (50')"),
            ammoShot: ammoKinds.every((k) => shot.has(k)),
            setAside: built.notes.filter((n) => /Set aside/.test(n)),
            used, max: 10 + (built.system.abilities.CON.value ?? 0),
          };
        };
        out.roll = {
          none: await shape(await G.buildCharacter({ level: 1, abilities: con3, picks: { arms: [] } })),
          bow: await shape(await G.buildCharacter({ level: 1, abilities: con3, picks: { arms: ["Bow"] } })),
          sling: await shape(await G.buildCharacter({ level: 1, abilities: con3, picks: { arms: ["Sling"] } })),
          random: [],
        };
        for (let i = 0; i < 3; i++) out.roll.random.push(await shape(await G.buildCharacter({ level: 1 })));

        // 3. Coins per level above the first (the Game Master's formula, user 2026-12-22): a level-3
        // build adds two payouts to the 3d6×10 base, the card says so, and the socket's validators
        // take only a purse inside the widened bounds.
        await game.settings.set(ns, "level-coins", "1000");
        out.bounds = await G.levelCoinsBounds(3);
        const built = await G.buildCharacter({ level: 3 });
        out.levelCoins = {
          coins: built.system.coins,
          inRange: built.system.coins >= 2030 && built.system.coins <= 2180,
          note: built.notes.some((n) => n.includes("1000")),
        };
        out.coinsValid = {
          low: await G.validCoins(2030, 3, null) === 2030,
          under: await G.validCoins(2029, 3, null) === null,
          forged: await G.validCoins(29, 3, null) === null,
          noBase: await G.validCoins(2000, 3, { coins: false }) === 2000 && await G.validCoins(1999, 3, { coins: false }) === null,
          take: JSON.stringify(G.validKitTake({ rations: true, bogus: true, coins: false, rope: "yes" })) === JSON.stringify({ coins: false, rations: true })
            && G.validKitTake(null) === null && JSON.stringify(G.validKitTake({})) === "{}",
        };

        // 4. A spreads book (pure): the layout marks spreads, printed page 2 is PDF sheet 2's left
        // half, and the viewer URL carries page-fit so pdf.js sizes to the landscape sheet, never
        // a zoom remembered from the portrait cover (user, 2026-12-22).
        const RB = await import(`${sys}/rulebook.js`);
        const layout = [
          { pdf: 1, half: "full" },
          { pdf: 2, half: "left" }, { pdf: 2, half: "right" },
          { pdf: 3, half: "left" }, { pdf: 3, half: "right" },
        ];
        const url = RB.viewerUrl("knavery-rulebook/probe.pdf", { page: 2, offset: 0, layout, fit: RB.hasSpreads(layout) });
        const plain = RB.viewerUrl("knavery-rulebook/probe.pdf", { page: 2, offset: 0, layout: [{ pdf: 1, half: "full" }, { pdf: 2, half: "full" }] });
        out.spreads = {
          has: RB.hasSpreads(layout) === true && RB.hasSpreads([{ pdf: 1, half: "full" }]) === false,
          firstSpread: RB.toPrinted(2, 0, layout) === 2,
          fitted: /#page=2&zoom=page-fit$/.test(url),
          plain: /#page=2$/.test(plain),
        };
        return out;
      } finally {
        for (const id of keep.actors) await game.actors.get(id)?.delete();
        for (const id of keep.tables) await game.tables.get(id)?.delete();
        for (const [k, v] of keep.rules) await game.settings.set(ns, k, v);
        await game.settings.set(ns, "level-coins", keep.coins);
        for (const m of game.messages.contents.slice(-8).filter((m) => /Probe Kit Offer/.test(m.content))) await m.delete();
        for (const x of [...foundry.applications.instances.values()]) {
          if (x.constructor.name === "KnaveryCharacterBuilder" || x.constructor.name === "KnaveryKitPicker") x.close();
        }
      }
    }, [SYS, TIME_SCALE], { label: "part 54's checks" });
    const of = r.offer ?? {};
    ok(of.noOffers === true && of.coinsOn === true && of.hint === true && of.shopHint === true && of.picker === true && of.rec === true
      && of.recHead === true && of.recInk === true && of.rope === true && of.noAmmo === true && of.nothingTaken === true && of.noSpellGroup === true,
    "the kit list starts with no offer and nothing greyed, the coins ticked, the hints naming the GM's rations and torches and the Marketplace; the picker lists rations and torches under Recommended by the GM (its own ink), the rope under Other gear, nothing taken, no ammunition without a weapon that shoots it and no Spellbooks group (user, 2026-12-23)",
    JSON.stringify(of));
    ok(r.ticked === true && r.look?.listed === true && r.look.rope === true && r.look.coins === true && r.look.zero === true,
      "the picker's + takes the rations and torches into the kit list, each with its ×, no rope; unticking the coins dims their line and the purse reads 0",
      JSON.stringify({ ticked: r.ticked, ...r.look }));
    ok(r.made?.rations === true && r.made.torch === true && r.made.arrows === false && r.made.rope === false
      && r.made.coins === 0 && r.made.lines === true,
    "Create makes exactly what was taken — rations and torches, no rope, no arrows, no coins — and the card has no Left behind or Set aside line",
    JSON.stringify(r.made ?? null));
    ok(r.noRoom?.greyed === true && r.noRoom.tip === true && r.noRoom.refused === true,
      "with no slot left the picker's rations row has its + off, reads \"needs n · m free\" with the No room tip, and a + forced through is refused (user, 2026-12-23)",
      JSON.stringify(r.noRoom ?? null));
    const rl = r.roll ?? {};
    const inside = (x) => !!x && (x.used <= x.max || x.setAside.length > 0);
    // The careers may be a world's own table: every kind taken must be one the knave's own weapons shoot.
    ok(rl.none && rl.none.rations && rl.none.torch && !rl.none.rope && rl.none.ammoShot && inside(rl.none)
      && rl.bow && (rl.bow.kitTake?.arrows === true || rl.bow.setAside.some((n) => /Arrows/.test(n))) && rl.bow.ammoShot && inside(rl.bow)
      && rl.sling && (rl.sling.kitTake?.["sling-stones"] === true || rl.sling.setAside.some((n) => /Sling Stones/.test(n))) && rl.sling.ammoShot && inside(rl.sling)
      && rl.random?.length === 3 && rl.random.every((x) => x.ammoShot && inside(x)),
    "Roll Everything takes the coins, rations and torches but no rope; ammo only for its own weapons — no quiver without a bow, a bow's arrows, a sling's stones — every random knave's too, all inside the slots (user, 2026-12-23)",
    JSON.stringify(rl));
    ok(JSON.stringify(r.bounds) === "[2000,2000]" && r.levelCoins?.inRange === true && r.levelCoins.note === true,
      "the coins-per-level formula pays once a level after the first: a level-3 build lands at the 3d6×10 base plus 2000, and the card names the formula",
      JSON.stringify({ bounds: r.bounds, ...r.levelCoins }));
    ok(r.coinsValid?.low && r.coinsValid.under && r.coinsValid.forged && r.coinsValid.noBase && r.coinsValid.take,
      "the socket's purse and kit-box validators hold a request to the dice: the widened bounds, the no-base bounds, and only known kit keys",
      JSON.stringify(r.coinsValid ?? null));
    ok(r.spreads?.has && r.spreads.firstSpread && r.spreads.fitted && r.spreads.plain,
      "a spreads layout is told apart, printed page 2 is the first spread, and the viewer URL carries zoom=page-fit only then",
      JSON.stringify(r.spreads ?? null));
  });

  await section("55. A die per trait and the Failed Career homebrew rule (user, 2026-12-23): each trait row has its own die showing its table (d20 for the Knave 1e traits) that rerolls only that trait; with the rule on, Career 2 reads Failed Career in the builder (its kit rows at no slot, tagged) and on the sheet, its items weigh nothing on that knave (out of the slot count and the wound layout), tagged in the Inventory, weigh again on another knave or with the rule off; a swapped career keeps its place; the creation card names the failed career.", async () => {
    const r = await writeInPage(gm, async ([sys, scale]) => {
      const until = async (fn, ms = 10000) => {
        const end = Date.now() + ms * scale;
        for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await new Promise((res) => setTimeout(res, 150)); }
      };
      const ns = "base-knavery";
      const CB = await import(`${sys}/character-builder.js`);
      const G = await import(`${sys}/character-generator.js`);
      const R = await import(`${sys}/rules.js`);
      const SL = await import(`${sys}/documents/actor.js`);
      const HB = await import(`${sys}/homebrew.js`);
      const keep = {
        rules: Object.keys((await import(`${sys}/config.js`)).RULES_PRESETS["2e"]).map((k) => [k, game.settings.get(ns, k)]),
        failed: game.settings.get(ns, "failed-career"),
        actors: [], messages: game.messages.map((m) => m.id),
      };
      const out = { helpers: typeof HB.failedCareerOf === "function" && typeof HB.isFailedCareerItem === "function" };
      const builder = async () => {
        await CB.KnaveryCharacterBuilder.open();
        return until(() => [...foundry.applications.instances.values()].find((x) => x.constructor.name === "KnaveryCharacterBuilder" && x.rendered));
      };
      try {
        await R.applyRules("2e");
        await game.settings.set(ns, "failed-career", false);

        // 1. A die per trait: its icon is its table's die, and it rerolls only its own trait.
        let app = await builder();
        const dice = () => [...app.element.querySelectorAll('.kn-b-traits button[data-action="rollTrait"]')];
        out.traits = {
          rows: app.element.querySelectorAll(".kn-b-traits select[data-trait]").length,
          dice: dice().length,
          icons: dice().every((b) => b.querySelector("i")?.className === CB.dieIcon(app.dice.traits[b.dataset.trait])),
          d20: dice().some((b) => b.querySelector("i")?.className === "fas fa-dice-d20"),
          pure: CB.dieIcon("1d20") === "fas fa-dice-d20" && CB.dieIcon("1d100") === "kn-d100",
        };
        const die = dice().find((b) => !b.disabled);
        if (die) {
          const key = die.dataset.trait;
          const before = { ...app.draft.traits };
          die.click();
          out.traits.rolled = !!await until(() => app.draft.traits[key] !== before[key]
            && app.element.querySelector(`select[data-trait="${key}"]`)?.value === app.draft.traits[key], 8000);
          out.traits.onlyIt = Object.keys(before).every((k) => k === key || app.draft.traits[k] === before[k]);
        }
        // Locked, every trait die is off.
        app.element.querySelector('button[data-action="lockSection"][data-section="traits"]')?.click();
        out.traits.locked = !!await until(() => dice().length && dice().every((b) => b.disabled), 8000);
        // The rule off: Career 2 is "Career 2".
        out.builderOff = [...app.element.querySelectorAll(".kn-b-career label")].map((l) => l.textContent.trim());
        await app.close();

        // 2. The rule on: the builder's Career 2 reads Failed Career, its kit rows fill no slot and say so.
        await game.settings.set(ns, "failed-career", true);
        out.ruleOn = R.failedCareer();
        app = await builder();
        out.builderOn = [...app.element.querySelectorAll(".kn-b-career label")].map((l) => l.textContent.trim());
        const failedItems = app.draft.careers[1]?.items ?? [];
        const failedRows = [...app.element.querySelectorAll(".kn-b-items li.kn-b-failed")];
        out.builderRows = {
          want: failedItems.length,
          rows: failedRows.length,
          noSlot: failedRows.every((li) => li.querySelector(".kn-b-slots")?.textContent.trim() === "0"),
          // The career's name only (user, 2026-12-23: "not that it was failed"), and the note under its row.
          tagged: failedRows.every((li) => li.querySelector(".kn-b-from.failed-career-tag")?.textContent.trim() === app.draft.careers[1]?.career?.name),
          note: app.element.querySelector('[data-section="careers"] .kn-b-failed-note')?.textContent.trim() === game.i18n.localize("KNAVERY.Builder.FailedCareerNote"),
        };
        await app.close();

        // 3. A knave with two careers: Career 2's items weigh nothing on it, tagged on the sheet.
        const knave = await Actor.create({ name: "Probe Failed Career", type: "character", system: { hp: { value: 4, max: 4 } } });
        keep.actors.push(knave.id);
        await G.addCareer(knave, { name: "Probe Smith", type: "career", system: { startingItems: ["Probe Anvil"] } }, { grantItems: true, knNoLog: true });
        const bard = await G.addCareer(knave, { name: "Probe Bard", type: "career", system: { startingItems: ["Probe Lute", "Probe Drum"] } }, { grantItems: true, knNoLog: true });
        const item = (name, a = knave) => a.items.find((i) => i.name === name);
        const slotsOf = (name, a = knave) => (item(name, a) ? SL.slotsForItem(item(name, a)) : null);
        out.knave = {
          failed: HB.failedCareerOf(knave)?.name ?? null,
          slots: { anvil: slotsOf("Probe Anvil"), lute: slotsOf("Probe Lute"), drum: slotsOf("Probe Drum") },
          used: knave.calcSlotsUsed(),
          layout: ["Probe Lute", "Probe Drum"].every((n) => knave.slotLayout().get(item(n)?.id)?.first === null),
        };
        await knave.sheet.render(true);
        const sheetEl = await until(() => (knave.sheet.rendered ? knave.sheet.element : null), 8000);
        const careerTag = (name) => !![...(sheetEl?.querySelectorAll(".knavery-career") ?? [])]
          .find((c) => c.querySelector(".career-name")?.textContent.trim() === name)?.querySelector(".failed-career-tag");
        const rowTag = (name) => !!sheetEl?.querySelector(`.knavery-items-list-row[data-item-id="${item(name)?.id}"] .failed-career-tag`);
        out.sheet = {
          bard: careerTag("Probe Bard"), smith: careerTag("Probe Smith"),
          lute: rowTag("Probe Lute"), drum: rowTag("Probe Drum"), anvil: rowTag("Probe Anvil"),
        };
        await knave.sheet.close();

        // 4. Given to another knave, the lute weighs again; the rule off, it weighs on its own knave too.
        const other = await Actor.create({ name: "Probe Failed Career Friend", type: "character", system: { hp: { value: 4, max: 4 } } });
        keep.actors.push(other.id);
        await other.createEmbeddedDocuments("Item", [item("Probe Lute").toObject()], { knNoLog: true });
        out.given = slotsOf("Probe Lute", other);
        await game.settings.set(ns, "failed-career", false);
        out.off = { lute: slotsOf("Probe Lute"), used: knave.calcSlotsUsed(), failed: HB.failedCareerOf(knave) };
        await game.settings.set(ns, "failed-career", true);

        // 5. Swapping a career keeps its place: Career 1 swapped stays first, Career 2 swapped is the failed one.
        const smith = knave.items.find((i) => i.name === "Probe Smith");
        await G.replaceCareer(knave, smith, { name: "Probe Miller", type: "career", system: { startingItems: [] } });
        const afterOne = HB.careersInOrder(knave).map((c) => c.name);
        await G.replaceCareer(knave, knave.items.get(bard.id), { name: "Probe Poet", type: "career", system: { startingItems: ["Probe Quill"] } });
        out.swap = {
          afterOne, afterTwo: HB.careersInOrder(knave).map((c) => c.name),
          failed: HB.failedCareerOf(knave)?.name ?? null, quill: slotsOf("Probe Quill"),
        };

        // 6. The creation card names the failed career.
        const built = await G.buildCharacter({ level: 1, picks: {
          careers: [{ name: "Probe Smith", type: "career", system: { startingItems: [] } }, { name: "Probe Bard", type: "career", system: { startingItems: [] } }],
        } });
        out.note = built.notes.some((n) => n.includes("Failed Career: Probe Bard"));
        return out;
      } finally {
        await game.settings.set(ns, "failed-career", keep.failed);
        for (const [k, v] of keep.rules) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        for (const id of keep.actors) { await game.actors.get(id)?.sheet?.close(); await game.actors.get(id)?.delete(); }
        for (const x of [...foundry.applications.instances.values()]) {
          if (x.constructor.name === "KnaveryCharacterBuilder" || x.constructor.name === "KnaveryKitPicker") x.close();
        }
        const fresh = game.messages.filter((m) => !keep.messages.includes(m.id)).map((m) => m.id);
        if (fresh.length) await ChatMessage.implementation.deleteDocuments(fresh);
      }
    }, [SYS, TIME_SCALE], { label: "part 55's checks" });
    const t = r.traits ?? {};
    ok(t.rows >= 1 && t.dice === t.rows && t.icons === true && t.d20 === true && t.pure === true && t.rolled === true && t.onlyIt === true && t.locked === true,
      "each trait row has its own die, showing its table's die (d20 for the Knave 1e traits, d100 for a 1–100 table), rerolling only that trait; locked, every trait die is off",
      JSON.stringify(t));
    ok(r.helpers && JSON.stringify(r.builderOff?.slice(0, 2)) === JSON.stringify(["Career 1", "Career 2"]) && r.ruleOn === true
      && JSON.stringify(r.builderOn?.slice(0, 2)) === JSON.stringify(["Career 1", "Failed Career"]),
    "the Failed Career rule off, the builder reads Career 1 and Career 2; on, Career 2 reads Failed Career",
    JSON.stringify({ off: r.builderOff, on: r.builderOn, ruleOn: r.ruleOn }));
    const br = r.builderRows ?? {};
    ok(br.rows === br.want && br.noSlot === true && br.tagged === true && br.note === true,
      "the builder's kit rows from the failed career fill no slot and name the career only, and a note under its row says its items take no slot", JSON.stringify(br));
    const k = r.knave ?? {};
    ok(k.failed === "Probe Bard" && k.slots?.anvil === 1 && k.slots.lute === 0 && k.slots.drum === 0 && k.used === 1 && k.layout === true,
      "on its knave, the failed career's items weigh nothing: the lute and drum 0 slots, the anvil 1, one slot used, neither in the wound layout",
      JSON.stringify(k));
    const sh = r.sheet ?? {};
    ok(sh.bard && !sh.smith && sh.lute && sh.drum && !sh.anvil,
      "the sheet tags the Failed Career beside Career 2 only, and its items' Inventory rows", JSON.stringify(sh));
    ok(r.given === 1 && r.off?.lute === 1 && r.off.used === 3 && r.off.failed === null,
      "given to another knave the lute weighs 1 slot again; with the rule off every career is ordinary, the lute 1 slot, 3 used",
      JSON.stringify({ given: r.given, off: r.off }));
    const sw = r.swap ?? {};
    ok(JSON.stringify(sw.afterOne) === JSON.stringify(["Probe Miller", "Probe Bard"]) && JSON.stringify(sw.afterTwo) === JSON.stringify(["Probe Miller", "Probe Poet"])
      && sw.failed === "Probe Poet" && sw.quill === 0,
    "a swapped career keeps its place: Career 1 swapped stays first, Career 2 swapped is the Failed Career, its items weightless",
    JSON.stringify(sw));
    ok(r.note === true, "with the rule on, the creation card names the Failed Career", JSON.stringify({ note: r.note }));
  });

  await section("56. Named weapons (user, 2026-12-23): the 2e gear's named weapons at p38's numbers (the Messer two-handed), Knave 1e's Crossbow and the 2e Crossbow Bolts, the generic two flagged and out of the Marketplace and the builder; the Kit's solid \"Click here\" button; the picker's weapons under Melee · one-handed, Melee · two-handed and Ranged with their damage; Crossbows take two slots; the world's Weapons folder made once; another price list's copies give way.", async () => {
    const r = await writeInPage(gm, async ([sys, scale]) => {
      const until = async (fn, ms = 10000) => {
        const end = Date.now() + ms * scale;
        for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await new Promise((res) => setTimeout(res, 150)); }
      };
      const ns = "base-knavery";
      const CB = await import(`${sys}/character-builder.js`);
      const G = await import(`${sys}/character-generator.js`);
      const R = await import(`${sys}/rules.js`);
      const W = await import(`${sys}/weapons.js`);
      const M = await import(`${sys}/marketplace.js`);
      const SL = await import(`${sys}/documents/actor.js`);
      const keep = {
        rules: Object.keys((await import(`${sys}/config.js`)).RULES_PRESETS["2e"]).map((k) => [k, game.settings.get(ns, k)]),
        xbow: game.settings.get(ns, "crossbow-two-slots"),
      };
      const out = {};
      const generic = (n) => /^(One|Two)-Handed Weapon$/.test(n);
      try {
        // 0. At this run's first GM login the duty GM filed the world's Weapons folder (stampWorldWeapons).
        const top = W.weaponsFolder();
        const subs = top ? game.folders.filter((f) => f.folder?.id === top.id) : [];
        out.login = {
          made: game.settings.get(ns, "weapons-folder-made") === true, folder: !!top,
          subs: subs.map((f) => f.getFlag(ns, "weaponSection")).sort().join(),
          copies: subs.flatMap((f) => f.contents).every((i) => /^Compendium\.base-knavery\.gear(-1e)?\./.test(i._stats?.compendiumSource ?? "")),
        };
        await R.applyRules("2e");
        await game.settings.set(ns, "crossbow-two-slots", false);

        // 1. The pack.
        const gear = game.packs.get("base-knavery.gear");
        const idx = await gear.getIndex({ fields: ["system.damage", "system.hands", "system.slots", "system.attackType", "system.ammoType", "system.cost", "flags.base-knavery.generic"] });
        const e = (n) => idx.find((x) => x.name === n);
        const named = idx.filter((x) => x.type === "weapon" && !W.isGenericWeapon(x));
        out.pack = {
          named: named.length,
          one: named.filter((x) => W.weaponSection(x) === "one").length,
          two: named.filter((x) => W.weaponSection(x) === "two").length,
          ranged: named.filter((x) => W.weaponSection(x) === "ranged").length,
          messer: W.weaponSection(e("Messer")) === "two" && e("Messer")?.system.damage === "d8" && e("Messer")?.system.slots === 2 && e("Messer")?.system.cost === 100,
          short: W.weaponSection(e("Shortsword")) === "one" && e("Shortsword")?.system.damage === "d6" && e("Shortsword")?.system.cost === 50,
          gone: !["Arming Sword", "Sabre", "Zweihander"].some((n) => e(n)),
          both: ["Dagger", "Hand Axe", "Spear"].every((n) => e(n)?.system.attackType === "both"),
          xbow: W.weaponSection(e("Crossbow")) === "ranged" && e("Crossbow")?.system.damage === "d8" && e("Crossbow")?.system.slots === 3
            && e("Crossbow")?.system.ammoType === "bolts" && e("Crossbow")?.system.cost === 60,
          bolts: idx.some((x) => x.name === "Crossbow Bolts" && x.type === "item"),
          generic: W.isGenericWeapon(e("One-Handed Weapon")) && W.isGenericWeapon(e("Two-Handed Weapon")),
        };

        // 2. The Marketplace.
        const tables = await M.marketTables({ includeHidden: true });
        const stockOf = async (name) => { const t = tables.find((x) => x.name === name && x.pack); return t ? M.aisleStock(t) : []; };
        const ws = await stockOf("Market: Weapons");
        const gs = await stockOf("Market: Gear");
        out.market = {
          rows: ws.length, generic: ws.some((s) => generic(s.name)), messer: ws.some((s) => s.name === "Messer"),
          xbow: ws.some((s) => s.name === "Crossbow"), bolts: gs.some((s) => s.name === "Crossbow Bolts"),
        };

        // 3. The builder's choices and the kit picker.
        const choices = await G.weaponChoices();
        out.choices = { generic: choices.some((c) => generic(c.name)), messer: choices.find((c) => c.name === "Messer")?.damage === "d8" };
        await CB.KnaveryCharacterBuilder.open();
        const app = await until(() => [...foundry.applications.instances.values()].find((x) => x.constructor.name === "KnaveryCharacterBuilder" && x.rendered));
        app.draft.careers = [null, null];
        app.draft.spells = { rows: [], missing: false };
        app.draft.abilities.base.CON = 3;
        await app.render();
        const btn = app.element.querySelector('button[data-action="openKitPicker"]');
        out.button = btn ? {
          label: btn.textContent.trim() === "Click here to add weapons, armor, or other gear",
          solid: getComputedStyle(btn).backgroundColor === getComputedStyle(btn).borderTopColor
            && !/rgba\(0, 0, 0, 0\)|transparent/.test(getComputedStyle(btn).backgroundColor),
        } : null;
        btn?.click();
        const picker = await until(() => (app.picker?.rendered ? app.picker : null), 8000);
        const pel = () => app.picker?.element;
        const sec = (k) => pel()?.querySelector(`.kn-kp-group[data-group="weapons"] .kn-kp-section[data-section="${k}"]`);
        const rowIn = (k, n) => [...(sec(k)?.querySelectorAll(".kn-kp-row") ?? [])].find((x) => x.dataset.name === n) ?? null;
        if (picker) {
          const secs = [...pel().querySelectorAll('.kn-kp-group[data-group="weapons"] .kn-kp-section')];
          out.picker = {
            order: secs.map((s) => s.dataset.section).join(),
            heads: secs.map((s) => s.querySelector("h5")?.textContent.trim()).join(" | "),
            messer: rowIn("two", "Messer")?.querySelector(".kn-kp-dmg")?.textContent.trim() === "d8",
            xbow: rowIn("ranged", "Crossbow")?.querySelector(".kn-kp-dmg")?.textContent.trim() === "d8"
              && rowIn("ranged", "Crossbow")?.querySelector(".kn-kp-slots")?.textContent.trim() === "3 slots",
            dagger: !!rowIn("one", "Dagger")?.querySelector(".kn-kp-both"),
            noGeneric: ![...pel().querySelectorAll(".kn-kp-row")].some((x) => generic(x.dataset.name)),
            damage: [...pel().querySelectorAll('.kn-kp-group[data-group="weapons"] .kn-kp-row')]
              .every((x) => /^\d*d\d+/.test(x.querySelector(".kn-kp-dmg")?.textContent.trim() ?? "")),
            armorBare: [...pel().querySelectorAll('.kn-kp-group[data-group="armor"] .kn-kp-dmg')].every((x) => x.textContent.trim() === ""),
          };
          // The search hides the sections left empty.
          const f = pel().querySelector("input.kn-kp-filter");
          f.value = "messer";
          f.dispatchEvent(new Event("input"));
          out.search = sec("one")?.hidden === true && sec("ranged")?.hidden === true && sec("two")?.hidden === false;
          f.value = "";
          f.dispatchEvent(new Event("input"));
          // A Crossbow taken brings the 2e pack's bolts on offer.
          rowIn("ranged", "Crossbow")?.querySelector('button[data-action="pickAdd"]')?.click();
          const took = await until(() => app.draft.arms.some((a) => a.name === "Crossbow"), 8000);
          out.bolts = !!took && !!await until(() => pel()?.querySelector('.kn-kp-group[data-group="recommended"] .kn-kp-row[data-key="bolts"][data-name="Crossbow Bolts"]'), 8000);
          // Crossbows take two slots: the picker's row, and any weapon that shoots bolts, whatever its name.
          await game.settings.set(ns, "crossbow-two-slots", true);
          await app.render();
          out.rule = {
            // "2 slots", or "needs 2 · n free" when fewer are free: either way it reads two.
            row: !!await until(() => /^(2 slots|needs 2\b)/.test(rowIn("ranged", "Crossbow")?.querySelector(".kn-kp-slots")?.textContent.trim() ?? ""), 8000),
            other: SL.slotsForItem({ type: "weapon", name: "Probe Arbalest", system: { slots: 4, quantity: 1, attackType: "ranged", ammoType: "bolts" } }),
            bow: SL.slotsForItem({ type: "weapon", name: "Bow", system: { slots: 2, quantity: 1, attackType: "ranged", ammoType: "arrows" } }),
          };
          await game.settings.set(ns, "crossbow-two-slots", false);
          out.rule.off = SL.slotsForItem({ type: "weapon", name: "Probe Arbalest", system: { slots: 4, quantity: 1, attackType: "ranged", ammoType: "bolts" } });
        }
        await app.close();

        // 4. A career's crossbow in a 2e world is the 2e gear's (Knave 1e's numbers, no quality).
        const xb = await G.resolveStartingItem("crossbow");
        const src = xb?.pack ? `Compendium.${xb.pack}.` : (xb?._stats?.compendiumSource ?? "");
        out.career = { slots: xb?.system?.slots ?? null, twoE: /^Compendium\.base-knavery\.gear\./.test(src) };

        // 5. The Weapons folder: never remade by itself; made again only when the setting is cleared, under the 2e
        // price list now, one copy of each named weapon the world does not have already.
        if (W.weaponsFolder()) await W.weaponsFolder().delete({ deleteSubfolders: true, deleteContents: true });
        await W.stampWorldWeapons();
        out.notAgain = !W.weaponsFolder();
        const have = new Set(game.items.filter((i) => i.type === "weapon").map((i) => i.name.toLowerCase()));
        const want = named.filter((x) => !have.has(x.name.toLowerCase()));
        await game.settings.set(ns, "weapons-folder-made", false);
        await W.stampWorldWeapons();
        const top2 = W.weaponsFolder();
        const sub2 = (k) => (top2 ? game.folders.find((f) => f.folder?.id === top2.id && f.getFlag(ns, "weaponSection") === k) : null);
        out.again = {
          folder: !!top2, made: game.settings.get(ns, "weapons-folder-made") === true,
          one: sub2("one")?.contents.length ?? 0, two: sub2("two")?.contents.length ?? 0, ranged: sub2("ranged")?.contents.length ?? 0,
          want: want.length, wantOne: want.filter((x) => W.weaponSection(x) === "one").length,
          messer: !!sub2("two")?.contents.find((i) => i.name === "Messer" || have.has("messer")),
          generic: game.items.some((i) => i.folder && generic(i.name) && i.folder.folder?.id === top2?.id),
        };

        // 6. Another price list's copies give way: on Knave 1e's prices, the 2e folder's copies are passed by.
        await R.applyRules("1e");
        const x1 = await G.findItemByName("Crossbow", "weapon");
        const c1 = (await G.weaponChoices()).map((c) => c.name);
        out.otherList = {
          xbow1e: x1?.pack === "base-knavery.gear-1e" || (x1?._stats?.compendiumSource ?? "").startsWith("Compendium.base-knavery.gear-1e."),
          quality: x1?.system?.qualityMax === 3,
          noShort: !c1.includes("Shortsword") || game.items.some((i) => i.name === "Shortsword" && !W.fromOtherPriceList(i)),
        };
        return out;
      } finally {
        await game.settings.set(ns, "crossbow-two-slots", keep.xbow);
        for (const [k, v] of keep.rules) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        for (const x of [...foundry.applications.instances.values()]) {
          if (x.constructor.name === "KnaveryCharacterBuilder" || x.constructor.name === "KnaveryKitPicker") x.close();
        }
      }
    }, [SYS, TIME_SCALE], { label: "part 56's checks" });
    const lg = r.login ?? {};
    ok(lg.made && lg.folder && lg.subs && lg.copies, "at the first GM login the world got its Weapons folder, sorted by section, each a copy of a shipped weapon", JSON.stringify(lg));
    const pk = r.pack ?? {};
    ok(pk.named === 31 && pk.one === 15 && pk.two === 13 && pk.ranged === 3 && pk.messer && pk.short && pk.gone && pk.both && pk.xbow && pk.bolts && pk.generic,
      "the 2e gear names 15 one-handed (d6, 50c) and 13 two-handed weapons (d8, 2 slots, 100c, the Messer among them; no Arming Sword, Sabre or Zweihander: user, 2026-12-23), the Dagger, Hand Axe and Spear melee or ranged, Knave 1e's Crossbow (d8, 3 slots, 60c, bolts) and Crossbow Bolts; the generic two are flagged",
      JSON.stringify(pk));
    const mk = r.market ?? {};
    ok(mk.rows === 31 && !mk.generic && mk.messer && mk.xbow && mk.bolts,
      "the Marketplace's Weapons aisle lists the 31 named weapons and no generic one; the Gear aisle sells Crossbow Bolts", JSON.stringify(mk));
    ok(r.choices?.generic === false && r.choices.messer === true, "the builder's weapon choices leave the generic two out and carry each weapon's damage", JSON.stringify(r.choices ?? null));
    ok(r.button?.label === true && r.button.solid === true, "the Kit's button reads Click here to add weapons, armor, or other gear, a solid accent button", JSON.stringify(r.button ?? null));
    const pp = r.picker ?? {};
    ok(pp.order === "one,two,ranged" && pp.heads === "Melee · one-handed | Melee · two-handed | Ranged" && pp.messer && pp.xbow && pp.dagger
      && pp.noGeneric && pp.damage && pp.armorBare && r.search === true,
    "the picker's weapons sit under Melee · one-handed, Melee · two-handed and Ranged, each with its damage (the Messer d8 under two-handed, the Crossbow d8 and 3 slots under Ranged), the Dagger tagged melee or ranged, armor bare; the search hides empty sections",
    JSON.stringify({ ...pp, search: r.search }));
    ok(r.bolts === true, "a Crossbow taken brings the Crossbow Bolts on offer", JSON.stringify({ bolts: r.bolts }));
    ok(r.rule?.row === true && r.rule.other === 2 && r.rule.bow === 2 && r.rule.off === 4,
      "Crossbows take two slots: the picker's Crossbow reads 2 slots, any weapon that shoots bolts fills two, a bow keeps its own; off, its own again",
      JSON.stringify(r.rule ?? null));
    ok(r.career?.slots === 3 && r.career.twoE === true, "a career's crossbow in a 2e world is the 2e gear's Crossbow", JSON.stringify(r.career ?? null));
    const ag = r.again ?? {};
    ok(r.notAgain === true && ag.folder && ag.made && ag.one + ag.two + ag.ranged === ag.want && ag.one === ag.wantOne && ag.messer && !ag.generic,
      "a deleted Weapons folder is not made again; with its setting cleared it is, one copy of each named weapon the world lacks, by section, no generic",
      JSON.stringify({ notAgain: r.notAgain, ...ag }));
    const ol = r.otherList ?? {};
    ok(ol.xbow1e && ol.quality && ol.noShort, "on Knave 1e's prices the 2e folder's copies give way: the Crossbow found is Knave 1e's, with quality, and the 2e names leave the choices",
      JSON.stringify(ol));
  });

  await section("57. A weapon swung in one hand or two (user, 2026-12-23: \"long sword could be used 1 handed for d6 damage\"): the Longsword's One-handed damage, the item sheet's box, the tags, the Attack window's Grip, the card and its Roll damage, Defend's one-handed attack, the picker's choice.", async () => {
    const r = await writeInPage(gm, async ([sys, scale]) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const until = async (fn, ms) => { const end = Date.now() + ms * scale; let v = await fn(); while (!v && Date.now() < end) { await wait(100); v = await fn(); } return v; };
      const ns = "base-knavery";
      const W = await import(`${sys}/weapons.js`);
      const Rolls = await import(`${sys}/rolls.js`);
      const D = await import(`${sys}/defend.js`);
      const G = await import(`${sys}/character-generator.js`);
      const R = await import(`${sys}/rules.js`);
      const keep = Object.keys((await import(`${sys}/config.js`)).RULES_PRESETS["2e"]).map((k) => [k, game.settings.get(ns, k)]);
      const out = {};
      try {
        await R.applyRules("2e");
        // 1. The pack: the Longsword alone carries a one-handed d6, still two hands, 2 slots, d8.
        const gear = game.packs.get("base-knavery.gear");
        const idx = await gear.getIndex({ fields: ["system.oneHandDamage", "system.hands", "system.slots", "system.damage", "system.attackType"] });
        const ls = idx.find((e) => e.name === "Longsword");
        const mc = idx.find((e) => e.name === "Mace");
        out.pack = {
          ls: ls?.system?.oneHandDamage === "d6" && ls.system.hands === 2 && ls.system.slots === 2 && ls.system.damage === "d8",
          others: idx.filter((e) => e.type === "weapon" && e.system?.oneHandDamage).map((e) => e.name).join(),
          helper: W.oneHandDamage({ system: { hands: 2, attackType: "melee", oneHandDamage: "d4" } }) === "d4"
            && W.oneHandDamage({ system: { hands: 1, attackType: "melee", oneHandDamage: "d4" } }) === null
            && W.oneHandDamage({ system: { hands: 2, attackType: "ranged", oneHandDamage: "d4" } }) === null
            && W.oneHandDamage({ system: { hands: 2, attackType: "melee", oneHandDamage: "  " } }) === null,
        };
        // 2. A knave with the Longsword and a Mace, both equipped; an NPC with a Longsword.
        const copy = async (id) => { const d = game.items.fromCompendium(await gear.getDocument(id)); d.system.equipped = true; return d; };
        const knave = await Actor.implementation.create({ name: "Probe Grip Knave", type: "character" });
        await knave.createEmbeddedDocuments("Item", [await copy(ls._id), await copy(mc._id)]);
        const foe = await Actor.implementation.create({ name: "Probe Grip Foe", type: "npc" });
        await foe.createEmbeddedDocuments("Item", [await copy(ls._id)]);
        const sword = knave.items.find((i) => i.name === "Longsword");
        const mace = knave.items.find((i) => i.name === "Mace");
        const foeSword = foe.items.find((i) => i.name === "Longsword");
        out.tags = { sword: Rolls.itemTags(sword).join(" | "), mace: Rolls.itemTags(mace).join(" | ") };
        const row = Rolls.attackRow(knave, sword);
        out.row = { two: row.grip?.two ?? null, one: row.grip?.one ?? null, start: row.grip?.grip ?? null, mace: Rolls.attackRow(knave, mace).grip };
        // 3. The item sheet: the box on a two-handed weapon, none on a one-handed one.
        const field = async (item) => {
          await item.sheet.render({ force: true });
          const el = await until(() => item.sheet.rendered && item.sheet.element, 8000);
          const box = el?.querySelector('.kn-one-hand-field input[name="system.oneHandDamage"]');
          const v = box ? box.value : null;
          await item.sheet.close();
          return v;
        };
        out.sheet = { sword: await field(sword), mace: await field(mace) };
        // 4. The Attack window: the Grip pair shows for the Longsword only; One hand rolls the d6.
        const prompts = () => [...foundry.applications.instances.values()]
          .filter((x) => x instanceof foundry.applications.api.DialogV2 && x.element?.classList.contains("knavery-roll-prompt"));
        const attack = async (setup) => {
          const old = new Set(prompts());
          const before = new Set(game.messages.contents.map((m) => m.id));
          const pr = Rolls.openAttack(knave);
          const app = await until(() => prompts().find((x) => !old.has(x) && x.rendered), 10000);
          await wait(300 * scale);
          const dlg = app?.element;
          if (!dlg) return { dialog: false };
          const box = dlg.querySelector(".kn-attack-grip");
          const pick = (n) => { const l = [...dlg.querySelectorAll(".kn-attack-weapon")].find((e) => e.querySelector("strong")?.textContent.trim() === n); const i = l?.querySelector("input"); if (i) { i.checked = true; i.dispatchEvent(new Event("change")); } };
          const read = () => ({ hidden: box?.hidden ?? null, two: box?.querySelector(".kn-grip-two")?.textContent.trim() ?? null,
            one: box?.querySelector(".kn-grip-one")?.textContent.trim() ?? null, grip: box?.querySelector('input[name="attackGrip"]:checked')?.value ?? null });
          const res = await setup({ dlg, box, pick, read });
          const target = dlg.querySelector('select[name="target"]');
          if (target) target.value = "";
          dlg.querySelector('footer button[data-action="normal"]')?.click();
          await pr;
          const m = await until(() => game.messages.contents.findLast((x) => !before.has(x.id) && x.getFlag(ns, "attack")), 6000 );
          return { ...res, m };
        };
        const first = await attack(async ({ dlg, box, pick, read }) => {
          pick("Longsword");
          const opened = read();
          pick("Mace");
          const maceRead = read();
          pick("Longsword");
          const back = read();
          const one = box?.querySelector('input[value="one"]');
          if (one) { one.checked = true; one.dispatchEvent(new Event("change")); }
          const dmg = dlg.querySelector('input[name="rollDamage"]');
          if (dmg) dmg.checked = true;
          return { opened, maceRead, back };
        });
        const f1 = first.m?.getFlag(ns, "attack") ?? null;
        out.win = { opened: first.opened, mace: first.maceRead, back: first.back };
        out.card1 = { grip: f1?.grip ?? null, title: first.m ? (await first.m.renderHTML()).querySelector(".card-title h3")?.textContent.trim() ?? null : null,
          damage: first.m?.rolls?.[1]?.formula ?? null };
        // Again: the window starts on One hand; no damage in the card, so its Roll damage rolls the one-handed die.
        const second = await attack(async ({ dlg, read }) => {
          const start = read();
          const dmg = dlg.querySelector('input[name="rollDamage"]');
          if (dmg) dmg.checked = false;
          return { start };
        });
        out.again = second.start;
        const html = second.m ? await second.m.renderHTML() : null;
        const btn = html?.querySelector("[data-kn-roll-damage]");
        out.card2 = { button: !!btn, grip: btn?.dataset.grip ?? null };
        if (btn) {
          const before = new Set(game.messages.contents.map((m) => m.id));
          btn.click();
          const d = await until(() => game.messages.contents.findLast((x) => !before.has(x.id) && x.getFlag(ns, "damage")), 6000);
          out.card2.rolled = d?.rolls?.[0]?.formula ?? null;
        }
        // 5. Defend: the NPC's Longsword is two attacks, the one-handed one carrying the d6; a GM's request picks it.
        const two = D.defendSpec(foe, { weapon: foeSword, mode: "melee", grip: "two" });
        const one = D.defendSpec(foe, { weapon: foeSword, mode: "melee", grip: "one" });
        out.defend = { two: { id: two.attackId === foeSword.id, damage: two.fallback.damage, attack: two.fallback.attack },
          one: { id: one.attackId === `${foeSword.id}${W.GRIP_ONE}`, damage: one.fallback.damage, attack: one.fallback.attack },
          back: W.attackItemId(one.attackId) === foeSword.id };
        // 6. The builder's choice carries it; the damage formula follows the grip.
        const choice = (await G.weaponChoices()).find((c) => c.name === "Longsword");
        out.choice = { oneHand: choice?.oneHand ?? null, damage: choice?.damage ?? null };
        out.damageFor = { one: W.damageFor(sword, "one"), two: W.damageFor(sword, "two"), mace: W.damageFor(mace, "one") };
        return out;
      } finally {
        for (const [k, v] of keep) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        for (const x of [...foundry.applications.instances.values()]) {
          if (x instanceof foundry.applications.api.DialogV2 && x.element?.classList.contains("knavery-roll-prompt")) x.close();
        }
      }
    }, [SYS, TIME_SCALE], { label: "part 57's checks" });
    const pk = r.pack ?? {};
    ok(pk.ls === true && pk.others === "Longsword" && pk.helper === true,
      "the 2e gear's Longsword (d8, two hands, 2 slots) swings in one hand for d6, the only one shipped so; only a two-handed weapon that strikes in melee counts its One-handed damage",
      JSON.stringify(pk));
    ok(/One hand d6/.test(r.tags?.sword ?? "") && !/One hand/.test(r.tags?.mace ?? "") && r.row?.two === "Two hands d8" && r.row.one === "One hand d6" && r.row.start === "two" && r.row.mace === null,
      "the Longsword's row tags read One hand d6 and its attack row names both grips, two hands first; the Mace has none", JSON.stringify({ tags: r.tags, row: r.row }));
    ok(r.sheet?.sword === "d6" && r.sheet.mace === null, "the item sheet shows One-handed damage on the Longsword, not on the one-handed Mace", JSON.stringify(r.sheet ?? null));
    const w = r.win ?? {};
    ok(w.opened?.hidden === false && w.opened.two === "Two hands d8" && w.opened.one === "One hand d6" && w.opened.grip === "two"
      && w.mace?.hidden === true && w.back?.hidden === false,
      "the Attack window shows Grip (Two hands d8 | One hand d6, two hands first) while the Longsword is chosen, and hides it for the Mace", JSON.stringify(w));
    ok(r.card1?.grip === "one" && /\(one hand\)/.test(r.card1.title ?? "") && /^1d6\b/.test(r.card1.damage ?? ""),
      "One hand: the card's title says so, its flag records the grip, and the damage rolled with it is the d6", JSON.stringify(r.card1 ?? null));
    ok(r.again?.grip === "one" && r.card2?.button === true && r.card2.grip === "one" && /^1d6\b/.test(r.card2.rolled ?? ""),
      "the next Attack window starts on the grip last used, and the card's Roll damage rolls that grip's die", JSON.stringify({ again: r.again, card2: r.card2 }));
    const df = r.defend ?? {};
    ok(df.two?.id && df.two.damage === "1d8" && df.one?.id && df.one.damage === "1d6" && /Longsword, one hand/.test(df.one.attack ?? "") && df.back,
      "Defend lists the NPC's Longsword twice, its own d8 and Longsword, one hand at d6, and a GM's request with One hand picks the second", JSON.stringify(df));
    ok(r.choice?.oneHand === "d6" && r.choice.damage === "d8" && r.damageFor?.one === "d6" && r.damageFor.two === "d8" && r.damageFor.mace === "d6",
      "the builder's choice carries the Longsword's one-handed d6, and a grip's damage is the weapon's own when it has none", JSON.stringify({ choice: r.choice, damageFor: r.damageFor }));
  });

  await section("58. The builder's kit, round 8 (user, 2026-12-23): the ammo a weapon aboard shoots is recommended, with a louder GM recommends badge in the Kit and the picker; every row says where it came from in a badge (its career, Rolled gear); what a career, the dice or Knave 1e's kit gave can be left behind and put back from the Left behind line, and stays out of the knave made (by the GM, and through a player's request); round 9: the spellbooks sit in their own section, where a × leaves an open row that stays open, its die or pick fills it, and a book's pick list replaces it; the sheet tags a career's items with its name, the failed one's too.", async () => {
    const r = await writeInPage(gm, async ([sys, scale]) => {
      const until = async (fn, ms = 10000) => {
        const end = Date.now() + ms * scale;
        for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await new Promise((res) => setTimeout(res, 150)); }
      };
      const ns = "base-knavery";
      const CB = await import(`${sys}/character-builder.js`);
      const G = await import(`${sys}/character-generator.js`);
      const R = await import(`${sys}/rules.js`);
      const keep = {
        rules: Object.keys((await import(`${sys}/config.js`)).RULES_PRESETS["2e"]).map((k) => [k, game.settings.get(ns, k)]),
        failed: game.settings.get(ns, "failed-career"),
        actors: [], items: [],
      };
      const out = {};
      const builders = () => [...foundry.applications.instances.values()].filter((x) => x.constructor.name === "KnaveryCharacterBuilder");
      try {
        await R.applyRules("2e");
        await game.settings.set(ns, "failed-career", true);
        // The 100 Knave 1e spells: the probe world's own Spells table holds two, so a knave with INT 2 would hold them both
        // and leave nothing to pick or roll (keep.rules restores spell-list, one of the edition presets).
        await game.settings.set(ns, "spell-list", "1e");
        const tinker = await Item.create({ name: "Probe Tinker", type: "career", system: { startingItems: ["Probe Wrench", "Probe Cog", "Probe Oilcan"] } });
        const fletcher = await Item.create({ name: "Probe Fletcher", type: "career", system: { startingItems: ["Bow", "Probe Feathers"] } });
        keep.items.push(tinker.id, fletcher.id);
        out.uuid = tinker.uuid;
        const slot = async (doc) => {
          const career = await G.resolveCareerChoice(doc.uuid);
          const items = await Promise.all(career.system.startingItems.map(G.resolveStartingItem));
          return { value: doc.uuid, career, items: items.map((item, at) => (item ? { at, item } : null)).filter(Boolean) };
        };

        await CB.KnaveryCharacterBuilder.open();
        const app = await until(() => builders().find((x) => x.rendered));
        const el = () => app.element;
        app.draft.careers = [await slot(tinker), await slot(fletcher)];
        app.draft.arms = [];
        app.draft.pickOrder = [];
        app.draft.kitTake = {};
        // A level-1 spread Create accepts (validPoints: exactly 3 points, none above 3): INT 2 for two spellbooks. CON 6 had
        // made the generator roll fresh abilities, and a fresh INT cut the spellbooks shown.
        app.draft.abilities.base = { STR: 0, DEX: 0, CON: 1, INT: 2, WIS: 0, CHA: 0 };
        await app.rollKit();
        // The Kit's die no longer draws spellbooks (round 9): Roll everything with all but the Spellbooks locked draws
        // the two INT 2 gives.
        app.draft.locks = { abilities: true, careers: true, hp: true, kit: true, name: true, portrait: true, traits: true };
        await app.rollAll();
        app.draft.locks = {};
        await app.render();
        const rowOf = (name) => [...el().querySelectorAll(".kn-b-items li")].find((li) => li.querySelector(".kn-b-item-name")?.textContent.trim().startsWith(name));
        const badge = (name) => rowOf(name)?.querySelector(".kn-b-badge")?.textContent.trim() ?? null;
        const slotsUsed = () => el().querySelector(".kn-b-cap-slots .kn-b-cap-val")?.textContent.trim() ?? "";
        // The Spellbooks section (round 9): one row per point of first-level INT, each with its die, pick and ×.
        const books = () => [...el().querySelectorAll('[data-section="spells"] .kn-b-spells li.kn-b-spell')];

        // 1. Badges: each career's name (the failed career's name only, round 9); a × on each; no spellbook in the Kit.
        out.badges = {
          wrench: badge("Probe Wrench"), feathers: badge("Probe Feathers"),
          books: books().length,
          bookButtons: books().every((li) => li.querySelector('button[data-action="rerollSpell"]') && li.querySelector('button[data-action="pickSpell"]')
            && li.querySelector('button[data-action="dropSpell"]')),
          noKitBooks: !el().querySelector('[data-section="kit"] .kn-b-src-spell, [data-section="kit"] [data-leave^="spell:"]'),
          leaves: ["Probe Wrench", "Probe Cog", "Probe Oilcan", "Bow", "Probe Feathers"].every((n) => rowOf(n)?.querySelector('button[data-action="leaveItem"]')),
        };

        // 2. The Bow aboard: its arrows are recommended, in the picker's Recommended group with the badge; no Ammunition group.
        el().querySelector('button[data-action="openKitPicker"]').click();
        const picker = await until(() => (app.picker?.rendered ? app.picker : null), 8000);
        const pel = () => app.picker?.element;
        const group = (key) => pel()?.querySelector(`.kn-kp-group[data-group="${key}"]`);
        out.rec = picker ? {
          arrows: !!group("recommended")?.querySelector('.kn-kp-row[data-key="arrows"] .kn-b-badge.kn-b-rec'),
          badges: [...group("recommended").querySelectorAll(".kn-kp-row")].every((x) => x.querySelector(".kn-b-badge.kn-b-rec")),
          noAmmoGroup: !group("ammo"),
          hint: [...el().querySelectorAll(".kn-b-hint")].some((p) => /ammunition for your ranged weapon/.test(p.textContent)),
          untaken: app.draft.kitTake.arrows !== true,
          // The die, slots and Taken at the names' size, and the window 30rem wide (user, 2026-12-23: "very small").
          sizes: (() => {
            const fs = (sel) => { const e = pel().querySelector(sel); return e ? getComputedStyle(e).fontSize : null; };
            const name = fs(".kn-kp-row .kn-kp-name");
            const root = parseFloat(getComputedStyle(document.documentElement).fontSize);
            return { name, dmg: fs(".kn-kp-dmg:not(:empty)"), slots: fs(".kn-kp-slots"), count: fs(".kn-kp-count"),
              width: picker.position.width, rem: root };
          })(),
        } : null;
        pel()?.querySelector('.kn-kp-row[data-key="arrows"] button[data-action="pickAdd"]')?.click();
        const tookArrows = !!await until(() => app.draft.kitTake.arrows === true && rowOf("Arrows")?.querySelector(".kn-b-badge.kn-b-rec"), 8000);

        // 3. Leave a career's item: off the list and the slots, named on the Left behind line, which puts it back.
        const before = slotsUsed();
        rowOf("Probe Cog").querySelector('button[data-action="leaveItem"]').click();
        const leftLine = () => [...el().querySelectorAll(".kn-b-left-behind .kn-b-put-back")].map((b) => b.textContent.trim());
        out.leave = {
          gone: !!await until(() => !rowOf("Probe Cog") && leftLine().includes("Probe Cog"), 8000),
          slots: slotsUsed() !== before,
        };
        el().querySelector('.kn-b-left-behind .kn-b-put-back[data-index="0"]').click();
        out.leave.back = !!await until(() => rowOf("Probe Cog") && !el().querySelector(".kn-b-left-behind") && slotsUsed() === before, 8000);
        rowOf("Probe Cog").querySelector('button[data-action="leaveItem"]').click();
        await until(() => !rowOf("Probe Cog"), 8000);

        // 4. The Bow left behind takes its arrows with it; put back, the arrows are offered again, untaken.
        rowOf("Bow").querySelector('button[data-action="leaveItem"]').click();
        out.bow = {
          took: tookArrows,
          arrowsGone: !!await until(() => !rowOf("Bow") && app.draft.kitTake.arrows !== true && !rowOf("Arrows")
            && !pel()?.querySelector('.kn-kp-row[data-key="arrows"]'), 8000),
        };
        const bowAt = app.draft.left.findIndex((e) => e.name === "Bow");
        el().querySelector(`.kn-b-left-behind .kn-b-put-back[data-index="${bowAt}"]`)?.click();
        out.bow.back = !!await until(() => rowOf("Bow") && pel()?.querySelector('.kn-kp-row[data-key="arrows"]') && app.draft.kitTake.arrows !== true, 8000);

        await app.picker?.close();

        // 5. The Spellbooks section (round 9): a book's × leaves its row open, and it stays open through Roll everything
        // with the section locked; the open row's die fills it with a spell not held; a book's pick list (spells not
        // held, each with its description on hover) replaces it; the head counts what is held.
        const head = () => el().querySelector('[data-section="spells"] .kn-b-spells-held')?.textContent.trim() ?? "";
        const firstBook = app.draft.spells.rows[0];
        books()[0].querySelector('button[data-action="dropSpell"]').click();
        out.spells = {
          open: !!await until(() => app.draft.spells.rows[0] === null && books()[0]?.classList.contains("kn-b-spell-open")
            && !books()[0].querySelector('button[data-action="dropSpell"]') && head().startsWith("1"), 8000),
          noLeftLine: !leftLine().includes(firstBook.item.name),
        };
        const locks = { ...app.draft.locks };
        app.draft.locks = { abilities: true, careers: true, hp: true, kit: true, spells: true, name: true, portrait: true, traits: true };
        await app.rollAll();
        await app.render();
        out.spells.stays = app.draft.spells.rows.length === 2 && app.draft.spells.rows[0] === null;
        app.draft.locks = locks;
        await app.render();
        const heldIds = () => app.draft.spells.rows.filter(Boolean).map((x) => x.id);
        books()[0].querySelector('button[data-action="rerollSpell"]').click();
        out.spells.filled = !!await until(() => app.draft.spells.rows[0] && new Set(heldIds()).size === 2 && head().startsWith("2"), 8000);
        const was = app.draft.spells.rows[1].id;
        books()[1].querySelector('button[data-action="pickSpell"]').click();
        const list = await until(() => document.querySelector(".kn-b-name-picker .kn-b-spell-choice"), 8000);
        const choices = [...document.querySelectorAll(".kn-b-name-picker .kn-b-spell-choice")];
        out.spells.list = {
          rows: choices.length,
          noneHeld: choices.every((b) => !heldIds().includes(b.dataset.id)),
          tips: choices.length > 0 && choices.every((b) => (b.dataset.tooltipText ?? "").length > 0),
        };
        const pickId = list?.dataset.id;
        list?.click();
        out.spells.picked = !!pickId && !!await until(() => app.draft.spells.rows[1]?.id === pickId && app.draft.spells.rows[1]?.id !== was
          && !document.querySelector(".kn-b-name-picker"), 8000);

        // 6. Create: the knave lacks what was left; the sheet tags each career's items, the failed one's "…, failed".
        const keptBooks = app.draft.spells.rows.filter(Boolean).map((x) => x.item.name).sort().join("|");
        app.draft.name = "Probe Left Behind";
        el().querySelector('button[data-action="create"]').click();
        const pc = await until(() => { const a = game.actors.getName("Probe Left Behind"); return a?.items.size > 0 && a.system.generationEnabled === false ? a : null; }, 30000);
        if (pc) keep.actors.push(pc.id);
        out.made = pc ? {
          cog: pc.items.filter((i) => i.name === "Probe Cog").length,
          kept: ["Probe Wrench", "Probe Oilcan", "Bow", "Probe Feathers"].every((n) => pc.items.getName(n)),
          books: pc.items.filter((i) => i.type === "spellbook").map((i) => i.name).sort().join("|") === keptBooks,
          arrows: !pc.items.getName("Arrows"),
        } : null;
        if (pc) {
          await pc.sheet.render({ force: true });
          const sheet = await until(() => (pc.sheet.rendered ? pc.sheet.element : null), 8000);
          const tagOf = (name, cls) => sheet?.querySelector(`.knavery-items-list-row[data-item-id="${pc.items.getName(name)?.id}"] .${cls}`)?.textContent.trim() ?? null;
          out.sheet = {
            wrench: tagOf("Probe Wrench", "career-tag"),
            feathers: tagOf("Probe Feathers", "failed-career-tag"),
            rations: tagOf("Rations", "career-tag"),
          };
          pc.sheet.close();
        }

        // 7. Knave 1e: its rations and a rolled gear row left behind stay out of the knave.
        await R.applyRules("1e");
        await CB.KnaveryCharacterBuilder.open();
        const app1 = await until(() => builders().find((x) => x.rendered && x !== app));
        const el1 = () => app1?.element;
        const ration = () => el1()?.querySelector('.kn-b-items button[data-action="leaveItem"][data-leave="kit1e:rations"]');
        const gearBtns = () => [...(el1()?.querySelectorAll('.kn-b-items button[data-action="leaveItem"][data-leave^="gear:"]') ?? [])];
        out.k1e = { ration: !!ration(), gear: gearBtns().length };
        if (app1 && ration() && gearBtns().length) {
          const gearName = app1.draft.gear.items[0].name;
          const gearCount = app1.draft.gear.items.filter((i) => i.name === gearName).length;
          ration().click();
          await until(() => !ration(), 8000);
          el1().querySelector('.kn-b-items button[data-action="leaveItem"][data-leave="gear:0"]')?.click();
          await until(() => app1.draft.left.length === 2, 8000);
          app1.draft.name = "Probe Left 1e";
          el1().querySelector('button[data-action="create"]').click();
          const pc1 = await until(() => { const a = game.actors.getName("Probe Left 1e"); return a?.items.size > 0 && a.system.generationEnabled === false ? a : null; }, 30000);
          if (pc1) keep.actors.push(pc1.id);
          out.k1e.made = pc1 ? {
            rations: pc1.items.filter((i) => i.name === "Rations").length,
            gear: pc1.items.filter((i) => i.name === gearName).length === gearCount - 1,
          } : null;
        }
        await R.applyRules("2e");
        return out;
      } finally {
        for (const x of builders()) x.close();
        for (const [k, v] of keep.rules) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        await game.settings.set(ns, "failed-career", keep.failed);
        for (const id of keep.actors) await game.actors.get(id)?.delete();
        for (const m of game.messages.contents.slice(-10).filter((m) => /Probe Left/.test(m.content))) await m.delete();
        // The world careers stay for the player's request below; deleted after it.
        out.keepItems = keep.items;
      }
    }, [SYS, TIME_SCALE], { label: "part 58's checks" });

    // 8. A player's request: Alice's builder leaves the Probe Tinker's Probe Cog; the knave the duty GM makes lacks it.
    let req = null;
    try {
      await writeInPage(gm, async () => { await game.settings.set("base-knavery", "failed-career", false); });
      const sent = await writeInPage(alice, async ([sys, scale, uuid]) => {
        const until = async (fn, ms = 10000) => {
          const end = Date.now() + ms * scale;
          for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await new Promise((res) => setTimeout(res, 150)); }
        };
        const CB = await import(`${sys}/character-builder.js`);
        if (game.user.can("ACTOR_CREATE")) return { skipped: true };
        await CB.KnaveryCharacterBuilder.open();
        const app = await until(() => [...foundry.applications.instances.values()].find((x) => x.constructor.name === "KnaveryCharacterBuilder" && x.rendered));
        if (!app) return { opened: false };
        const G = "systems/base-knavery/icons/generic-item.svg";
        const item = (name) => ({ name, type: "item", img: G, system: { slots: 1, quantity: 1 } });
        app.draft.careers = [{
          value: uuid, career: { name: "Probe Tinker", type: "career", system: { startingItems: ["Probe Wrench", "Probe Cog", "Probe Oilcan"] } },
          items: [{ at: 0, item: item("Probe Wrench") }, { at: 1, item: item("Probe Cog") }, { at: 2, item: item("Probe Oilcan") }],
        }, null];
        app.draft.arms = [];
        app.draft.kitTake = {};
        await app.render();
        const left = await app.leaveItem("career:0:1");
        app.draft.name = "Probe Left Request";
        app.element.querySelector('button[data-action="create"]').click();
        return { opened: true, left };
      }, [SYS, TIME_SCALE, r.uuid]);
      req = { sent };
      if (sent?.opened) {
        req.made = await writeInPage(gm, async ([scale]) => {
          const until = async (fn, ms = 10000) => {
            const end = Date.now() + ms * scale;
            for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await new Promise((res) => setTimeout(res, 150)); }
          };
          const pc = await until(() => { const a = game.actors.getName("Probe Left Request"); return a?.items.some((i) => i.type === "career") ? a : null; }, 30000);
          if (!pc) return null;
          await new Promise((res) => setTimeout(res, 1500 * scale));
          const got = {
            tinker: pc.items.some((i) => i.type === "career" && i.name === "Probe Tinker"),
            cog: pc.items.filter((i) => i.name === "Probe Cog").length,
            kept: ["Probe Wrench", "Probe Oilcan"].every((n) => pc.items.getName(n)),
          };
          await pc.delete();
          for (const m of game.messages.contents.slice(-10).filter((m) => /Probe Left/.test(m.content))) await m.delete();
          return got;
        }, [TIME_SCALE]);
      }
    } finally {
      await writeInPage(alice, async () => {
        for (const x of [...foundry.applications.instances.values()]) if (x.constructor.name === "KnaveryCharacterBuilder") x.close();
      });
      await writeInPage(gm, async ([ids]) => {
        for (const id of ids ?? []) await game.items.get(id)?.delete();
        const left = game.actors.getName("Probe Left Request");
        if (left) await left.delete();
      }, [r.keepItems]);
    }

    const b = r.badges ?? {};
    ok(b.wrench === "Probe Tinker" && b.feathers === "Probe Fletcher" && b.books === 2 && b.bookButtons && b.noKitBooks && b.leaves,
      "each kit row says where it came from in a badge, its career's name (the failed career's too, round 9); every row the kit gave has its ×; the two spellbooks sit in their own section, each with its die, pick and ×, none in the Kit",
      JSON.stringify(b));
    const rc = r.rec ?? {};
    ok(rc.arrows && rc.badges && rc.noAmmoGroup && rc.hint && rc.untaken,
      "with a Bow aboard its arrows are recommended, untaken, in the picker's Recommended group, every row there wearing the GM recommends badge, and the Kit's hint says so; no Ammunition group",
      JSON.stringify(rc));
    const sz = rc.sizes ?? {};
    ok(!!sz.name && sz.dmg === sz.name && sz.slots === sz.name && sz.count === sz.name && Math.abs(sz.width - 30 * sz.rem) <= 1,
      "the picker's damage die, slots and Taken read at the item names' size, and the picker is 30rem wide (user, 2026-12-23)",
      JSON.stringify(sz));
    const lv = r.leave ?? {};
    ok(lv.gone && lv.slots && lv.back, "a career's item left behind leaves the list and the slots for the Left behind line, whose name puts it back", JSON.stringify(lv));
    const bw = r.bow ?? {};
    ok(bw.took && bw.arrowsGone && bw.back, "the career's Bow left behind takes its taken arrows with it; put back, the arrows are offered again, untaken", JSON.stringify(bw));
    const sp = r.spells ?? {};
    ok(sp.open && sp.noLeftLine && sp.stays && sp.filled && sp.list?.rows > 0 && sp.list.noneHeld && sp.list.tips && sp.picked,
      "a spellbook's × leaves its row open (1 held), and it stays open through Roll everything with the section locked; the open row's die fills it with a spell not held; a book's pick list shows only spells not held, each with its description on hover, and a click replaces the book",
      JSON.stringify(sp));
    const md = r.made ?? {};
    ok(md.cog === 0 && md.kept && md.books && md.arrows, "Create makes the knave without what was left: no Probe Cog, the other career items, the two spellbooks shown, no arrows untaken", JSON.stringify(md));
    const sh = r.sheet ?? {};
    ok(sh.wrench === "Probe Tinker" && sh.feathers === "Probe Fletcher" && sh.rations === null,
      "the sheet's Inventory tags a career's item with the career's name, the failed career's with its name only (round 9), and nothing else", JSON.stringify(sh));
    const k1 = r.k1e ?? {};
    ok(k1.ration && k1.gear >= 1 && k1.made?.rations === 0 && k1.made.gear,
      "Knave 1e: the two rations and a rolled gear row have their ×, and left behind they stay out of the knave", JSON.stringify(k1));
    ok(req?.sent?.skipped || (req?.sent?.left === true && req.made?.tinker && req.made.cog === 0 && req.made.kept),
      "a player's request carries what was left behind: Alice's knave, made by the duty GM, has the Probe Tinker career without its Probe Cog", JSON.stringify(req));
  });

  await section("59. Abilities by the book (user, 2026-12-23, after a level-2 knave made with INT 4 and WIS 2): only the first level's 3 points may share an ability (Knave 2e p4), each later level adds 1 to three different ones (p6): spreadReachable; the builder's row of six toggles a level, three on and a fourth off, Create warning on a short row and making the rows shown; a player's request follows the book; Char Gen Mode holds back a spread no level reaches. Each toggle's tooltip says what a click does (user, 2026-12-24), in Level Up too.", async () => {
    // The tooltip check below hands the tooltip to a button from the page. The page's real pointer is parked in a corner
    // first: left over the builder by an earlier click, a re-render can put a tooltip-less element under it, and core's
    // tooltip manager then starts its 500 ms deactivation before the check reads (the likely cause of this check's one
    // failure, the first run after the split, 2026-12-24).
    await gm.mouse.move(2, 2);
    const r = await writeInPage(gm, async ([sys, scale]) => {
      const until = async (fn, ms = 10000) => {
        const end = Date.now() + ms * scale;
        for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await new Promise((res) => setTimeout(res, 150)); }
      };
      const wait = (ms) => new Promise((res) => setTimeout(res, ms * scale));
      const ns = "base-knavery";
      const LU = await import(`${sys}/level-up.js`);
      const CB = await import(`${sys}/character-builder.js`);
      const R = await import(`${sys}/rules.js`);
      const keep = {
        rules: Object.keys((await import(`${sys}/config.js`)).RULES_PRESETS["2e"]).map((k) => [k, game.settings.get(ns, k)]),
        level: game.settings.get(ns, "min-creation-level"),
        actors: [],
      };
      const warns = [];
      const realWarn = ui.notifications.warn;
      ui.notifications.warn = function (msg, opts) {
        warns.push(opts?.format ? game.i18n.format(msg, opts.format) : opts?.localize ? game.i18n.localize(msg) : String(msg));
        return realWarn.call(this, msg, opts);
      };
      const out = {};
      const builders = () => [...foundry.applications.instances.values()].filter((x) => x.constructor.name === "KnaveryCharacterBuilder");
      const z = { STR: 0, DEX: 0, CON: 0, INT: 0, WIS: 0, CHA: 0 };
      const valuesOf = (pc) => Object.fromEntries(Object.keys(z).map((k) => [k, pc.system.abilities[k].value]));
      try {
        await R.applyRules("2e");
        // 1. The rule.
        const can = (v, level, partial = false) => LU.spreadReachable({ ...z, ...v }, level, { partial });
        out.rule = {
          osric: can({ INT: 4, WIS: 2 }, 2), osricPartial: can({ INT: 4, WIS: 2 }, 2, true),
          threeAndOne: can({ INT: 4, WIS: 1, CON: 1 }, 2), spread: can({ STR: 1, DEX: 2, CON: 2, WIS: 1 }, 2),
          short: can({ INT: 3, WIS: 1 }, 2), shortPartial: can({ INT: 3, WIS: 1 }, 2, true),
          first: can({ INT: 3 }, 1), firstFour: can({ INT: 4 }, 1),
          third: can({ INT: 5, STR: 2, DEX: 2 }, 3), thirdStacked: can({ INT: 5, WIS: 3, STR: 1 }, 3),
        };
        await R.applyRules("1e");
        out.rule.lowest = can({ INT: 9 }, 2);
        await R.applyRules("2e");

        // 2. The builder at level 3: a row a level above the first, six toggles each, three on, the others off.
        await game.settings.set(ns, "min-creation-level", 3);
        await CB.KnaveryCharacterBuilder.open();
        const app = await until(() => builders().find((x) => x.rendered));
        const el = () => app.element;
        const rows = () => [...el().querySelectorAll('[data-section="abilities"] .kn-b-level-row')];
        // Each button's tooltip says what a click does (user, 2026-12-24): Add +1 to, Clear +1 from, or the row is full.
        const nameOf = (x) => game.i18n.localize(`KNAVERY.Ability.${x.dataset.ability}`);
        const wantTip = (x, level) => x.disabled ? game.i18n.localize("KNAVERY.Builder.RaiseLocked")
          : x.classList.contains("on") ? game.i18n.format("KNAVERY.Builder.RaiseClear", { ability: nameOf(x) })
            : x.classList.contains("full") ? game.i18n.format("KNAVERY.Builder.RaiseFull", { level })
              : game.i18n.format("KNAVERY.Builder.RaiseAdd", { ability: nameOf(x) });
        const read = () => rows().map((row) => {
          const b = [...row.querySelectorAll(".kn-b-raise")];
          const off = b.filter((x) => !x.classList.contains("on"));
          return {
            level: row.dataset.level, label: row.querySelector(".kn-b-level-label")?.textContent.trim() ?? "", buttons: b.length,
            on: b.filter((x) => x.classList.contains("on")).length,
            // A full row's others are marked, not disabled, so their tooltip still shows.
            offFull: off.length > 0 && off.every((x) => x.classList.contains("full") && x.getAttribute("aria-disabled") === "true" && !x.disabled),
            tips: b.every((x) => x.dataset.tooltipText === wantTip(x, Number(row.dataset.level))),
            sample: b.map((x) => x.dataset.tooltipText),
          };
        });
        out.rows = read();
        // A full row refuses a fourth: the click changes nothing.
        const spare = rows()[0]?.querySelector(".kn-b-raise.full");
        const spareKey = spare?.dataset.ability ?? null;
        spare?.click();
        await wait(800);
        out.refused = { on: rows()[0]?.querySelectorAll(".kn-b-raise.on").length ?? 0,
          spareOn: !!rows()[0]?.querySelector(`.kn-b-raise.on[data-ability="${spareKey}"]`) };
        // Clearing one frees the others, and the tooltip under the pointer flips with it; Create with a row of two warns.
        const cleared = rows()[0]?.querySelector(".kn-b-raise.on")?.dataset.ability ?? null;
        const hovered = rows()[0]?.querySelector(".kn-b-raise.on");
        game.tooltip.activate(hovered);
        hovered?.click();
        await until(() => rows()[0]?.querySelectorAll(".kn-b-raise.on").length === 2, 6000);
        await wait(300);
        const tipEl = game.tooltip.element;
        out.cleared = { ...read()[0], flipped: !!tipEl?.isConnected && tipEl.dataset.ability === cleared
          && game.tooltip.tooltip.textContent.trim() === game.i18n.format("KNAVERY.Builder.RaiseAdd", { ability: game.i18n.localize(`KNAVERY.Ability.${cleared}`) }) };
        game.tooltip.deactivate();
        // Locked, every button is off and says so.
        app.draft.locks.abilities = true;
        await app.render();
        out.locked = { disabled: rows().every((row) => [...row.querySelectorAll(".kn-b-raise")].every((x) => x.disabled)), tips: read().every((x) => x.tips) };
        app.draft.locks.abilities = false;
        await app.render();
        app.draft.name = "Probe Spread Short";
        warns.length = 0;
        el().querySelector('button[data-action="create"]')?.click();
        await wait(1500);
        out.short = { warns: [...warns], made: !!game.actors.getName("Probe Spread Short") };
        // The cleared one back; Create makes the first level's scores plus the rows shown.
        rows()[0]?.querySelector(`.kn-b-raise[data-ability="${cleared}"]`)?.click();
        await until(() => rows()[0]?.querySelectorAll(".kn-b-raise.on").length === 3, 6000);
        const a = app.draft.abilities;
        if (a.mode === "points") a.base = { ...z, INT: 2, WIS: 1 };
        const want = Object.fromEntries(Object.keys(z).map((k) => [k, Math.min(10, (a.base[k] ?? 0) + a.raises.filter((row) => row.includes(k)).length)]));
        const shownRaises = a.raises.map((row) => [...row]);
        app.draft.name = "Probe Spread Rows";
        el().querySelector('button[data-action="create"]')?.click();
        const pc = await until(() => { const x = game.actors.getName("Probe Spread Rows"); return x?.system.generationEnabled === false ? x : null; }, 30000);
        if (pc) keep.actors.push(pc.id);
        out.made = pc ? { want, got: valuesOf(pc), raises: shownRaises, reachable: LU.spreadReachable(valuesOf(pc), 3), level: pc.system.level } : null;

        // 3. Char Gen Mode on a level-2 sheet: INT 4 stands (3 + 1); WIS 2 beside it is held at 1, with a warning; CON 1 fits.
        const sheetPc = await Actor.create({ name: "Probe Spread Sheet", type: "character", system: { level: 2, generationEnabled: true } });
        keep.actors.push(sheetPc.id);
        await sheetPc.sheet.render({ force: true });
        await until(() => sheetPc.sheet.rendered && sheetPc.sheet.element.querySelector('input[name="system.abilities.INT.value"]'), 8000);
        const type = async (k, v) => {
          const input = sheetPc.sheet.element.querySelector(`input[name="system.abilities.${k}.value"]`);
          input.value = String(v);
          input.dispatchEvent(new Event("change", { bubbles: true }));
          await wait(900);
        };
        warns.length = 0;
        await type("INT", 4);
        const afterInt = sheetPc._source.system.abilities.INT.value;
        await type("WIS", 2);
        out.sheet = {
          int: afterInt, wis: sheetPc._source.system.abilities.WIS.value,
          wisField: sheetPc.sheet.element.querySelector('input[name="system.abilities.WIS.value"]')?.value ?? null,
          warns: [...warns],
        };
        await type("CON", 1);
        out.sheet.con = sheetPc._source.system.abilities.CON.value;
        await sheetPc.sheet.close();

        // 4. Level Up's boxes say the same (user, 2026-12-24): Add, Clear once ticked, the level's three assigned on the
        // others once three are ticked, and an ability at 10 capped.
        const lvPc = await Actor.create({ name: "Probe Spread LevelUp", type: "character", system: { level: 1, xp: 100000, abilities: { STR: { value: 10 } } } });
        keep.actors.push(lvPc.id);
        LU.openLevelUp(lvPc);
        const lvDlg = await until(() => document.querySelector(".kn-levelup")?.closest(".application") ?? null);
        const labels = () => [...(lvDlg?.querySelectorAll(".kn-levelup-ability") ?? [])];
        const lvTip = (label) => {
          const b = label.querySelector("input");
          const name = game.i18n.localize(`KNAVERY.Ability.${b.value}`);
          return label.classList.contains("capped") ? game.i18n.format("KNAVERY.Builder.RaiseCapped", { ability: name, max: 10 })
            : b.checked ? game.i18n.format("KNAVERY.Builder.RaiseClear", { ability: name })
              : b.disabled ? game.i18n.format("KNAVERY.Builder.RaiseFull", { level: 2 })
                : game.i18n.format("KNAVERY.Builder.RaiseAdd", { ability: name });
        };
        const lvRead = () => ({ ok: labels().length === 6 && labels().every((l) => l.dataset.tooltipText === lvTip(l)), tips: labels().map((l) => l.dataset.tooltipText) });
        out.levelUp = { found: !!lvDlg, before: lvRead() };
        for (const k of ["DEX", "CON", "INT"]) {
          const b = lvDlg?.querySelector(`input[name="pick"][value="${k}"]`);
          if (!b) continue;
          b.checked = true;
          b.dispatchEvent(new Event("change", { bubbles: true }));
        }
        out.levelUp.after = lvRead();
        out.levelUp.full = labels().filter((l) => { const b = l.querySelector("input"); return !b.checked && b.disabled && !l.classList.contains("capped"); }).length;
        await [...foundry.applications.instances.values()].find((x) => x.element?.querySelector?.(".kn-levelup"))?.close();
        return out;
      } finally {
        ui.notifications.warn = realWarn;
        for (const x of builders()) x.close();
        for (const [k, v] of keep.rules) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        await game.settings.set(ns, "min-creation-level", keep.level);
        for (const id of keep.actors) await game.actors.get(id)?.delete();
        for (const m of game.messages.contents.slice(-10).filter((m) => /Probe Spread/.test(m.content))) await m.delete();
      }
    }, [SYS, TIME_SCALE], { label: "part 59's checks" });

    // 4. A player's request: the old whole-allowance spread (INT 4, WIS 2 placed at level 2) is refused and the dice decide;
    // the first level's 3 points and one row make exactly INT 4, WIS 1, CHA 1.
    let req = null;
    const keepReq = await writeInPage(gm, async () => {
      const ns = "base-knavery";
      const k = { level: game.settings.get(ns, "min-creation-level"), allow: game.settings.get(ns, "allow-player-generate") };
      await game.settings.set(ns, "min-creation-level", 2);
      await game.settings.set(ns, "allow-player-generate", true);
      return k;
    }, null, { label: "part 59's request settings" });
    try {
      req = {};
      for (const [name, abilities, raises] of [
        ["Probe Spread Old", { STR: 0, DEX: 0, CON: 0, INT: 4, WIS: 2, CHA: 0 }, [["STR", "DEX", "CON"]]],
        ["Probe Spread New", { STR: 0, DEX: 0, CON: 0, INT: 3, WIS: 0, CHA: 0 }, [["INT", "WIS", "CHA"]]],
      ]) {
        await writeInPage(alice, async ([sys, name, abilities, raises]) => {
          const S = await import(`${sys}/socket.js`);
          S.emit("generatePC", { mode: "built", level: 2, name, abilities, rolled: null, weapon: null, hp: null, build: { raises, int: abilities.INT } });
        }, [SYS, name, abilities, raises], { label: `Alice's request for ${name}` });
        req[name] = await writeInPage(gm, async ([sys, scale, name]) => {
          const until = async (fn, ms = 10000) => {
            const end = Date.now() + ms * scale;
            for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await new Promise((res) => setTimeout(res, 150)); }
          };
          const LU = await import(`${sys}/level-up.js`);
          const pc = await until(() => { const a = game.actors.getName(name); return a?.items.size > 0 ? a : null; }, 30000);
          if (!pc) return null;
          await new Promise((res) => setTimeout(res, 1000 * scale));
          const v = Object.fromEntries(["STR", "DEX", "CON", "INT", "WIS", "CHA"].map((k) => [k, pc.system.abilities[k].value]));
          return { values: v, level: pc.system.level, reachable: LU.spreadReachable(v, 2) };
        }, [SYS, TIME_SCALE, name], { label: `the knave made for ${name}` });
      }
    } finally {
      await writeInPage(alice, async () => {
        for (const x of [...foundry.applications.instances.values()]) if (x.document?.name?.startsWith?.("Probe Spread")) x.close();
      });
      await writeInPage(gm, async (k) => {
        const ns = "base-knavery";
        for (const a of game.actors.filter((x) => x.name.startsWith("Probe Spread"))) await a.delete();
        for (const m of game.messages.contents.slice(-10).filter((m) => /Probe Spread/.test(m.content))) await m.delete();
        if (k) {
          await game.settings.set(ns, "min-creation-level", k.level);
          await game.settings.set(ns, "allow-player-generate", k.allow);
        }
      }, keepReq, { label: "part 59's request cleanup" });
    }

    const ru = r.rule ?? {};
    ok(ru.osric === false && ru.osricPartial === false && ru.threeAndOne && ru.spread && ru.short === false && ru.shortPartial
      && ru.first && ru.firstFour === false && ru.third && ru.thirdStacked === false && ru.lowest,
      "spreadReachable: at level 2 INT 4 with WIS 2 is refused (even partway) and INT 4, WIS 1, CON 1 passes; a short spread passes only partway; level 3's INT 5 + STR 2 + DEX 2 passes and INT 5 + WIS 3 + STR 1 does not; Knave 1e's lowest skips the rule",
      JSON.stringify(ru));
    const rw = r.rows ?? [];
    ok(rw.length === 2 && rw.every((x) => x.buttons === 6 && x.on === 3 && x.offFull) && rw[0].level === "2" && rw[1].level === "3"
      && /Level 2/.test(rw[0].label),
      "a level-3 builder shows a row for levels 2 and 3, each six toggles with three on and the others marked full", JSON.stringify(rw));
    ok(rw.length === 2 && rw.every((x) => x.tips),
      "each toggle's tooltip says what a click does: Clear +1 from the ability when on, the level's three assigned when the row is full",
      JSON.stringify(rw.map((x) => x.sample)));
    ok(r.refused?.on === 3 && r.refused.spareOn === false, "a full row refuses a fourth ability", JSON.stringify(r.refused));
    ok(r.cleared?.on === 2 && r.cleared.offFull === false && r.cleared.tips, "clearing one of a row's three frees the others, each now Add +1 to its ability", JSON.stringify(r.cleared));
    ok(r.cleared?.flipped, "the tooltip under the pointer flips to Add +1 when its ability is cleared", JSON.stringify(r.cleared));
    ok(r.locked?.disabled && r.locked.tips, "locked, every toggle is disabled and its tooltip says the abilities are locked", JSON.stringify(r.locked));
    const lvu = r.levelUp ?? {};
    ok(lvu.found && lvu.before?.ok && lvu.after?.ok && lvu.full === 2 && /\b10\b/.test(lvu.before.tips?.[0] ?? ""),
      "Level Up's abilities say the same: Add +1 to, Clear +1 from once ticked, the level's three assigned on the other two, and STR at 10 capped",
      JSON.stringify(lvu));
    ok(r.short?.made === false && r.short.warns.some((w) => /three abilities for level 2/i.test(w)),
      "Create with a row of two warns to pick three for that level and makes nothing", JSON.stringify(r.short));
    const md = r.made ?? {};
    ok(md.level === 3 && JSON.stringify(md.got) === JSON.stringify(md.want) && md.reachable,
      "Create makes the first level's scores plus the rows shown, a spread the levels reach", JSON.stringify(md));
    const sh = r.sheet ?? {};
    ok(sh.int === 4 && sh.wis === 1 && sh.wisField === "1" && sh.con === 1 && sh.warns.some((w) => /three different abilities/.test(w)),
      "Char Gen Mode on a level-2 sheet: INT 4 stands, WIS 2 beside it is held at 1 with a warning, CON 1 fits", JSON.stringify(sh));
    const old = req?.["Probe Spread Old"];
    const neu = req?.["Probe Spread New"];
    ok(old?.level === 2 && old.reachable && !(old.values.INT === 4 && old.values.WIS === 2)
      && neu?.level === 2 && JSON.stringify(neu.values) === JSON.stringify({ STR: 0, DEX: 0, CON: 0, INT: 4, WIS: 1, CHA: 1 }),
      "a player's request follows the book: the old INT 4 and WIS 2 placement is refused for the dice, and 3 first-level points with one row make INT 4, WIS 1, CHA 1",
      JSON.stringify(req));
  });

  await section("60. The Failed Career on the Knave page (user, 2026-12-23): under the homebrew rule the first career shows on a Career line and the second on a Failed Career line, the open slot on the line still empty; off, one Careers line as before.", async () => {
    const r = await writeInPage(gm, async ([scale]) => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms * scale));
      const ns = "base-knavery";
      const keep = { failed: game.settings.get(ns, "failed-career"), kit: game.settings.get(ns, "starting-kit") };
      const out = {};
      let pc = null;
      try {
        await game.settings.set(ns, "starting-kit", "careers");
        await game.settings.set(ns, "failed-career", true);
        pc = await Actor.create({ name: "Probe Failed Lines", type: "character", system: { generationEnabled: true } });
        // One at a time, so the second is the second made whatever sort the band order gives it.
        await pc.createEmbeddedDocuments("Item", [{ name: "Probe Smith", type: "career" }]);
        await pc.createEmbeddedDocuments("Item", [{ name: "Probe Baker", type: "career" }]);
        const lines = async () => {
          await pc.sheet.render({ force: true });
          await wait(900);
          return [...pc.sheet.element.querySelectorAll(".knavery-head .career-line")].map((l) => ({
            label: l.querySelector(".background-label")?.textContent.trim() ?? "",
            tip: l.querySelector(".background-label")?.dataset.tooltip ?? null,
            failed: l.classList.contains("failed-career-line"),
            chips: [...l.querySelectorAll(".career-chip")].map((c) => c.textContent.trim()),
            slot: !!l.querySelector(".career-slot"),
          }));
        };
        out.two = await lines();
        await pc.items.getName("Probe Baker").delete();
        out.one = await lines();
        await game.settings.set(ns, "failed-career", false);
        out.off = await lines();
        await pc.sheet.close();
        return out;
      } finally {
        await game.settings.set(ns, "failed-career", keep.failed);
        await game.settings.set(ns, "starting-kit", keep.kit);
        await pc?.delete();
      }
    }, [TIME_SCALE], { label: "part 60's checks" });
    const [a, b] = r.two ?? [];
    ok(r.two?.length === 2 && a.label === "Career" && JSON.stringify(a.chips) === '["Probe Smith"]' && !a.failed && !a.slot
      && b.label === "Failed Career" && b.failed && JSON.stringify(b.chips) === '["Probe Baker"]' && b.tip === "KNAVERY.FailedCareerTip" && !b.slot,
      "two careers: a Career line with the first, a Failed Career line with the second, its tooltip saying what it means", JSON.stringify(r.two));
    const [c, d] = r.one ?? [];
    ok(r.one?.length === 2 && c.label === "Career" && JSON.stringify(c.chips) === '["Probe Smith"]' && !c.slot
      && d.failed && d.chips.length === 0 && d.slot,
      "one career: the Failed Career line holds the open slot", JSON.stringify(r.one));
    ok(r.off?.length === 1 && r.off[0].label === "Careers" && !r.off[0].failed && JSON.stringify(r.off[0].chips) === '["Probe Smith"]',
      "the rule off: one Careers line, as before", JSON.stringify(r.off));
  });

  await section("61. The builder's Spellbooks section (user, 2026-12-23): shown only while the knave starts with INT, one row a point, and never under Knave 1e; the INT counted is the one the knave starts with, level raises included, up to the GM's limit (user, 2026-12-24).", async () => {
    const r = await writeInPage(gm, async ([sys, scale]) => {
      const until = async (fn, ms = 10000) => {
        const end = Date.now() + ms * scale;
        for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await new Promise((res) => setTimeout(res, 150)); }
      };
      const ns = "base-knavery";
      const CB = await import(`${sys}/character-builder.js`);
      const R = await import(`${sys}/rules.js`);
      const G = await import(`${sys}/character-generator.js`);
      const keep = {
        rules: Object.keys((await import(`${sys}/config.js`)).RULES_PRESETS["2e"]).map((k) => [k, game.settings.get(ns, k)]),
        level: game.settings.get(ns, "min-creation-level"), limit: game.settings.get(ns, "starting-spellbooks"),
      };
      const out = {};
      const builders = () => [...foundry.applications.instances.values()].filter((x) => x.constructor.name === "KnaveryCharacterBuilder");
      const z = { STR: 0, DEX: 0, CON: 0, INT: 0, WIS: 0, CHA: 0 };
      const ALL = { abilities: true, careers: true, hp: true, kit: true, spells: true, name: true, portrait: true, traits: true };
      try {
        await R.applyRules("2e");
        await game.settings.set(ns, "spell-list", "1e");
        await game.settings.set(ns, "min-creation-level", 1);
        await game.settings.set(ns, "starting-spellbooks", -1);
        await CB.KnaveryCharacterBuilder.open();
        const app = await until(() => builders().find((x) => x.rendered));
        const section = () => app.element.querySelector('section[data-section="spells"]');
        const look = async (int) => {
          app.draft.abilities.base = { ...z, CON: 3 - int, INT: int };
          app.draft.locks = { ...ALL };
          await app.rollAll();
          app.draft.locks = {};
          await app.render();
          return { shown: !!section(), rows: section()?.querySelectorAll("li.kn-b-spell").length ?? 0,
            count: section()?.querySelector(".kn-b-spells-held")?.textContent.trim() ?? null };
        };
        out.none = await look(0);
        out.two = await look(2);
        out.back = await look(0);
        for (const x of builders()) await x.close();

        // The INT the knave starts with (user, 2026-12-24, a level-2 knave with INT 4 given three): at level 2, INT 3
        // placed and a level row's INT make four rows; the row's INT cleared drops one.
        await game.settings.set(ns, "min-creation-level", 2);
        await CB.KnaveryCharacterBuilder.open();
        const app2 = await until(() => builders().find((x) => x.rendered));
        const sec2 = () => app2.element.querySelector('section[data-section="spells"]');
        const read2 = () => ({ shown: !!sec2(), rows: sec2()?.querySelectorAll("li.kn-b-spell").length ?? 0,
          count: sec2()?.querySelector(".kn-b-spells-held")?.textContent.trim() ?? null,
          note: sec2()?.querySelector(".kn-b-note")?.textContent.trim() ?? null });
        const raise = (k) => app2.element.querySelector(`[data-section="abilities"] .kn-b-level-row .kn-b-raise[data-ability="${k}"]`);
        app2.draft.abilities.base = { ...z, INT: 3 };
        app2.draft.abilities.raises = [["STR", "DEX", "CON"]];
        app2.draft.locks = { ...ALL };
        await app2.rollAll();
        app2.draft.locks = {};
        await app2.render();
        out.l2 = { three: read2() };
        raise("CON")?.click();
        await until(() => app2.draft.abilities.raises[0].length === 2, 6000);
        raise("INT")?.click();
        out.l2.four = await until(() => (read2().rows === 4 ? read2() : null), 8000) ?? read2();
        raise("INT")?.click();
        out.l2.back = await until(() => (read2().rows === 3 ? read2() : null), 8000) ?? read2();
        raise("INT")?.click();
        await until(() => read2().rows === 4, 8000);
        // The GM's limit (the Toggles page): 2 caps the four rows at once, with a note; None leaves the section to say so.
        await game.settings.set(ns, "starting-spellbooks", 2);
        out.l2.limit = await until(() => (read2().rows === 2 ? read2() : null), 8000) ?? read2();
        await game.settings.set(ns, "starting-spellbooks", 0);
        out.l2.none = await until(() => (read2().rows === 0 ? read2() : null), 8000) ?? read2();
        await game.settings.set(ns, "starting-spellbooks", -1);
        for (const x of builders()) await x.close();
        // Made from five books with INT 3: three; under a limit of 2, two, and the card's note says why.
        const five = (await G.drawSpellRows(5)).rows.map((x) => x.item);
        const made = async () => (await G.buildCharacter({ level: 1, abilities: { ...z, INT: 3 }, picks: { spells: five } }));
        const plain = await made();
        await game.settings.set(ns, "starting-spellbooks", 2);
        const capped = await made();
        out.build = {
          offered: five.length,
          plain: plain.items.filter((i) => i.type === "spellbook").length,
          capped: capped.items.filter((i) => i.type === "spellbook").length,
          note: capped.notes.find((n) => /limit/i.test(n)) ?? null,
        };
        await game.settings.set(ns, "starting-spellbooks", -1);
        await game.settings.set(ns, "min-creation-level", 1);
        await R.applyRules("1e");
        await CB.KnaveryCharacterBuilder.open();
        const app1 = await until(() => builders().find((x) => x.rendered));
        out.k1e = { shown: !!app1?.element.querySelector('section[data-section="spells"]'), kit: !!app1?.element.querySelector('section[data-section="kit"]') };
        return out;
      } finally {
        for (const x of builders()) x.close();
        for (const [k, v] of keep.rules) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        await game.settings.set(ns, "min-creation-level", keep.level);
        await game.settings.set(ns, "starting-spellbooks", keep.limit);
      }
    }, [SYS, TIME_SCALE], { label: "part 61's checks" });
    ok(r.none?.shown === false && r.two?.shown && r.two.rows === 2 && /2 of 2/.test(r.two.count ?? "") && r.back?.shown === false,
      "the Spellbooks section shows only while the knave starts with INT: none at INT 0, two rows at INT 2 ('2 of 2'), gone again at 0",
      JSON.stringify(r));
    ok(r.k1e?.kit && r.k1e.shown === false, "a Knave 1e builder has no Spellbooks section", JSON.stringify(r.k1e));
    const l2 = r.l2 ?? {};
    ok(l2.three?.rows === 3 && l2.four?.rows === 4 && /4 of 4/.test(l2.four.count ?? "") && l2.back?.rows === 3,
      "at level 2 the INT counted is the starting one: INT 3 placed gives three rows, a level row's INT a fourth ('4 of 4'), cleared again three",
      JSON.stringify(l2));
    ok(l2.limit?.rows === 2 && /2 of 2/.test(l2.limit.count ?? "") && /limit is 2/.test(l2.limit.note ?? "")
      && l2.none?.shown && l2.none.rows === 0 && /limit is 0/.test(l2.none.note ?? ""),
      "the GM's limit follows at once in an open builder: 2 leaves two rows with a note naming it, None no rows and the note",
      JSON.stringify({ limit: l2.limit, none: l2.none }));
    const bd = r.build ?? {};
    ok(bd.offered === 5 && bd.plain === 3 && bd.capped === 2 && /limit/i.test(bd.note ?? ""),
      "a knave made from five offered books gets one per point of INT (3), and under a limit of 2 two, the card's note saying why",
      JSON.stringify(bd));
  });

  await section("62. Roll windows open beside the sheet (user, 2026-12-23: stacked on it was confusing, especially in dark mode): Attack, Defend and a check open right of the sheet, or left of it near the screen's right edge, never over the sheet or its rail; while players roll to defend, Attack and Defend share the Knave page's line as two equal halves.", async () => {
    const r = await writeInPage(gm, async ([sys, scale]) => {
      const until = async (fn, ms = 10000) => {
        const end = Date.now() + ms * scale;
        for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await new Promise((res) => setTimeout(res, 150)); }
      };
      const wait = (ms) => new Promise((res) => setTimeout(res, ms * scale));
      const ns = "base-knavery";
      const keep = { defend: game.settings.get(ns, "defend-roll") };
      const out = {};
      let pc = null;
      const prompts = () => [...foundry.applications.instances.values()]
        .filter((x) => x instanceof foundry.applications.api.DialogV2 && x.element?.classList.contains("knavery-roll-prompt"));
      const rect = (e) => { const b = e?.getBoundingClientRect(); return b ? { left: Math.round(b.left), right: Math.round(b.right), top: Math.round(b.top), bottom: Math.round(b.bottom) } : null; };
      const overlap = (a, b) => !!a && !!b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
      try {
        await game.settings.set(ns, "defend-roll", true);
        pc = await Actor.create({ name: "Probe Beside", type: "character", system: { abilities: { STR: { value: 1 }, CON: { value: 1 }, INT: { value: 1 } } } });
        await pc.sheet.render({ force: true });
        await until(() => pc.sheet.rendered && pc.sheet.element.querySelector("#attack-button"), 8000);
        const el = () => pc.sheet.element;
        // One window from a click: where it opened, against the sheet and its rail.
        const open = async (selector) => {
          const old = new Set(prompts());
          el().querySelector(selector)?.click();
          const app = await until(() => prompts().find((x) => !old.has(x) && x.rendered), 10000);
          await wait(400);
          const box = rect(app?.element);
          const sheet = rect(el());
          const rail = rect(el().querySelector(":scope > .window-content > nav.knavery-tab-rail"));
          await app?.close();
          await wait(300);
          return { opened: !!app, box, sheet, rail, overSheet: overlap(box, sheet), overRail: overlap(box, rail),
            right: !!box && !!sheet && box.left >= sheet.right, left: !!box && !!sheet && box.right <= sheet.left,
            topAligned: !!box && !!sheet && Math.abs(box.top - sheet.top) <= 2 };
        };
        const all = async () => ({
          attack: await open("#attack-button"),
          defend: await open("#defend-button"),
          check: await open('.knavery-ability-name[data-ability="STR"]'),
        });
        pc.sheet.setPosition({ left: 120, top: 60 });
        await wait(400);
        out.leftSide = await all();
        // Near the sidebar: no room right, so left of the sheet, past its rail.
        const sidebar = ui.sidebar?.element?.getBoundingClientRect().left ?? window.innerWidth;
        pc.sheet.setPosition({ left: Math.round(sidebar - pc.sheet.position.width - 20), top: 60 });
        await wait(400);
        out.rightSide = await all();
        out.railLeft = el().classList.contains("knavery-rail-left");

        // The Attack and Defend pair: two halves of one line while players roll to defend; off, Attack alone.
        pc.sheet.setPosition({ left: 120, top: 60 });
        const pair = () => {
          const p = el().querySelector(".knavery-vital-buttons .kn-vital-pair");
          const at = rect(el().querySelector("#attack-button"));
          const de = rect(el().querySelector("#defend-button"));
          const rest = rect(el().querySelector("#rest-button"));
          return {
            pair: !!p, inPair: !!p?.querySelector("#attack-button") && !!p?.querySelector("#defend-button"),
            defend: !!de, attack: !!at,
            sameTop: !!at && !!de && at.top === de.top, sameHeight: !!at && !!de && (at.bottom - at.top) === (de.bottom - de.top),
            halves: !!at && !!de && Math.abs((at.right - at.left) - (de.right - de.left)) <= 2,
            restHeight: !!at && !!rest && Math.abs((at.bottom - at.top) - (rest.bottom - rest.top)) <= 1,
            fits: [...(p?.querySelectorAll("button") ?? [])].every((b) => b.scrollWidth <= b.clientWidth + 1),
          };
        };
        out.on = pair();
        await game.settings.set(ns, "defend-roll", false);
        await pc.sheet.render({ force: true });
        await wait(700);
        out.off = pair();
        await pc.sheet.close();
        return out;
      } finally {
        for (const x of prompts()) x.close();
        await game.settings.set(ns, "defend-roll", keep.defend);
        await pc?.delete();
      }
    }, [SYS, TIME_SCALE], { label: "part 62's checks" });
    for (const side of ["leftSide", "rightSide"]) {
      const s = r[side] ?? {};
      const want = side === "leftSide" ? "right" : "left";
      for (const kind of ["attack", "defend", "check"]) {
        const w = s[kind] ?? {};
        ok(w.opened && !w.overSheet && !w.overRail && w[want] && w.topAligned,
          `${kind === "check" ? "a check" : kind === "attack" ? "Attack" : "Defend"} opens ${want} of the sheet ${side === "leftSide" ? "with room beside it" : "near the sidebar"}, top-aligned, over neither the sheet nor its rail`,
          JSON.stringify(w));
      }
    }
    const on = r.on ?? {};
    ok(on.pair && on.inPair && on.sameTop && on.sameHeight && on.halves && on.restHeight && on.fits,
      "while players roll to defend, Attack and Defend share one line as two equal halves, as tall as Rest, their words whole", JSON.stringify(on));
    const off = r.off ?? {};
    ok(off.pair === false && off.defend === false && off.attack, "with the switch off, Attack stands alone and the Knave page has no Defend", JSON.stringify(off));
  });

  await section("63. No repeats (user, 2026-12-23, \"stop the repeats\"): Roll Everything draws two different careers; a spellbook draw never gives a spell twice, nor does the GM's check of a player's spell rows. And the cleanup's shared pieces: compendium.js drawRowExcept, the builder's hit points through rollHpForLevel, the kit's ammo stack (kitAmmoData).", async () => {
    const r = await writeInPage(gm, async ([sys, scale]) => {
      const until = async (fn, ms = 10000) => {
        const end = Date.now() + ms * scale;
        for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await new Promise((res) => setTimeout(res, 150)); }
      };
      const ns = "base-knavery";
      const C = await import(`${sys}/compendium.js`);
      const G = await import(`${sys}/character-generator.js`);
      const CB = await import(`${sys}/character-builder.js`);
      const R = await import(`${sys}/rules.js`);
      const keep = {
        rules: Object.keys((await import(`${sys}/config.js`)).RULES_PRESETS["2e"]).map((k) => [k, game.settings.get(ns, k)]),
        level: game.settings.get(ns, "min-creation-level"),
        five: game.settings.get(ns, "hp-take-5"),
        tables: [],
      };
      const out = {};
      const builders = () => [...foundry.applications.instances.values()].filter((x) => x.constructor.name === "KnaveryCharacterBuilder");
      const rows = (names) => names.map((n, i) => ({ type: "text", name: n, description: n, range: [i + 1, i + 1], weight: 1 }));
      try {
        await R.applyRules("2e");
        // 1. drawRowExcept on a three-row table: avoiding two always gives the third; avoiding all three, nothing.
        const t = await RollTable.create({ name: "Probe Draw Except", formula: "1d3", results: rows(["Probe A", "Probe B", "Probe C"]) });
        keep.tables.push(t.id);
        const ids = t.results.contents.map((x) => x.id);
        const thirds = [];
        for (let i = 0; i < 8; i++) thirds.push((await C.drawRowExcept("Probe Draw Except", ids.slice(0, 2)))?.result.id ?? null);
        out.except = { third: thirds.every((x) => x === ids[2]), none: (await C.drawRowExcept("Probe Draw Except", ids)) === null };

        // 2. Spellbooks from the world's spell list: no spell twice; a list shorter than the count gives what it has; a
        // held row is never drawn; the GM's check of a player's rows draws a repeated id afresh.
        const spellTable = await C.findTable(C.spellTableName());
        const n = spellTable ? C.realResults(spellTable).length : 0;
        out.spellN = n;
        if (n) {
          const want = n <= 3 ? n + 1 : 3;
          const drawn = await G.drawSpellRows(want);
          const got = drawn.rows.map((x) => x.id);
          const held = got.slice(0, 1);
          const more = await G.drawSpellRows(Math.min(2, n - 1), held);
          out.spells = {
            want, got: got.length, distinct: new Set(got).size === got.length, count: got.length === Math.min(want, n), missing: drawn.missing,
            notHeld: more.rows.every((x) => !held.includes(x.id)),
          };
          if (n >= 2) {
            const items = await G.validSpellRows([got[0], got[0]], 2);
            out.spells.valid = { count: items.length, distinct: new Set(items.map((i) => i.name)).size === items.length };
          }
        }

        // 3. Roll Everything's two careers differ: on a two-row Careers table (made here when the world has none), every time.
        let careers = game.tables.getName("Careers");
        out.ownCareers = !careers;
        if (!careers) {
          careers = await RollTable.create({ name: "Careers", formula: "1d2", results: rows(["Probe Ox: yoke", "Probe Cat: bell"]) });
          keep.tables.push(careers.id);
        }
        const pairs = [];
        for (let i = 0; i < (out.ownCareers ? 4 : 2); i++) pairs.push((await G.buildCharacter({ level: 1 })).careers.map((c) => c.name));
        out.careers = { pairs, distinct: pairs.every((p) => p.length === 2 && p[0] !== p[1]) };

        // 4. The builder's hit points come from rollHpForLevel: a level-3 knave's three steps, each with its line, the last
        // step's max the section's.
        await game.settings.set(ns, "min-creation-level", 3);
        await game.settings.set(ns, "hp-take-5", false);
        await CB.KnaveryCharacterBuilder.open();
        const app = await until(() => builders().find((x) => x.rendered));
        await app.rollHp();
        const st = app.draft.hp.steps;
        out.hp = {
          levels: st.map((s) => s.level), lines: st.every((s) => typeof s.line === "string" && s.line.length > 0),
          rolled: st.every((s) => Number.isInteger(s.rolled)), max: app.draft.hp.max === st.at(-1)?.max,
        };

        // 5. The kit's ammo stack: twenty arrows as item data; an unknown kind, nothing.
        const arrows = await G.kitAmmoData("arrows");
        out.ammo = { qty: arrows?.system?.quantity ?? null, type: arrows?.type ?? null, none: (await G.kitAmmoData("probe-nothing")) === null };
        return out;
      } finally {
        for (const x of builders()) x.close();
        for (const [k, v] of keep.rules) if (game.settings.get(ns, k) !== v) await game.settings.set(ns, k, v);
        await game.settings.set(ns, "min-creation-level", keep.level);
        await game.settings.set(ns, "hp-take-5", keep.five);
        for (const id of keep.tables) await game.tables.get(id)?.delete();
      }
    }, [SYS, TIME_SCALE], { label: "part 63's checks" });
    ok(r.except?.third && r.except.none, "drawRowExcept gives a row not avoided (the third of three, every time) and nothing when every row is avoided", JSON.stringify(r.except));
    const sp = r.spells ?? {};
    ok(r.spellN === 0 || (sp.distinct && sp.count && sp.missing === false && sp.notHeld && (r.spellN < 2 || (sp.valid?.count === 2 && sp.valid.distinct))),
      "a spellbook draw never gives a spell twice (a list shorter than the count gives what it has), never a held one, and the GM's check of a player's rows draws a repeated spell afresh",
      JSON.stringify({ n: r.spellN, ...sp }));
    ok(r.careers?.distinct, `Roll Everything draws two different careers${r.ownCareers ? " (a two-row table, four times)" : ""}`, JSON.stringify(r.careers));
    const hp = r.hp ?? {};
    ok(JSON.stringify(hp.levels) === "[1,2,3]" && hp.lines && hp.rolled && hp.max,
      "the builder's hit points come from rollHpForLevel: a level-3 knave has three steps, each with its line, the last one's max the section's", JSON.stringify(hp));
    ok(r.ammo?.qty === 20 && r.ammo.type === "item" && r.ammo.none, "kitAmmoData gives the kit's twenty arrows as item data, and nothing for an unknown kind", JSON.stringify(r.ammo));
  });
});
