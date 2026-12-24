/**
 * Every roll a sheet or the GM can ask for: checks and saves, attacks with
 * optional damage in the same card, damage alone, spellcasting, the Die of
 * Fate, morale and the hazard die. An item's card in chat (Post to chat)
 * shares the spell card's template.
 *
 * Checks, saves and attacks always open the edge prompt first — Disadvantage,
 * Normal (default) or Advantage — and resolve it per the GM's paradigm:
 *   raw   Knave 2e as written: ±5 per edge.
 *   2d20  roll two d20s and keep the higher (advantage) or lower.
 */
import {
  ADVANTAGE_BONUS, CHECK_BASE, DEFAULT_DIFFICULTY, FLAG_SCOPE, HAZARD_DICE, ITEM_KINDS, MANEUVER_THRESHOLD,
  SAVE_CATEGORIES, SETTINGS_NS, SYS_PATH,
} from "./config.js";
import { defendRolls, rule, spellRule, usesQuality, usesWounds } from "./rules.js";
import { qualityOf, wearItem } from "./quality.js";
import { blessingOn, hasBlessing } from "./relics.js";
import { cleanDescription } from "./clean-html.js";
import { isTransport } from "./transport.js";
import { ammoCount, spendAmmo } from "./ammo.js";
import { isNatural } from "./natural.js";
import { isLantern, lanternOil } from "./lights.js";
import { isLight } from "./token-light.js";
import { damageText, signed, weaponMod, withDamageMod } from "./homebrew.js";
import { damageFor, gripOf, oneHandDamage } from "./weapons.js";
import { F, L, P, listOf } from "./i18n.js";
import { besideSheet } from "./sheets/tab-rail.js";

const { DialogV2 } = foundry.applications.api;

/** "d6" -> "1d6"; "2d6+1" stays. */
export const normalizeDice = (formula) => String(formula ?? "").trim().replace(/(^|[^\d)])d(\d)/g, "$11d$2");

/** Double every die count in a formula (power attacks). */
export const doubleDice = (formula) => normalizeDice(formula).replace(/(\d+)d(\d+)/g, (_, n, f) => `${Number(n) * 2}d${f}`);
/** One more die of the weapon's type (a Knave 1e critical hit, p5): "d8" -> "2d8", "2d6+1" -> "3d6+1". */
export const addDie = (formula) => normalizeDice(formula).replace(/(\d+)d(\d+)/, (_, n, f) => `${Number(n) + 1}d${f}`);

const advantageMode = () => rule("advantage-mode");

/* -------------------------------------------- */
/*  The edge prompt                              */
/* -------------------------------------------- */

/**
 * Ask Disadvantage / Normal / Advantage.
 * @param {object} o
 * @param {string} o.title
 * @param {string} [o.reason]      shown to the player, e.g. a GM's request
 * @param {boolean} [o.attack]     show the attack options
 * @param {boolean} [o.melee]      offer a power attack (PC melee only)
 * @param {boolean} [o.difficulty] show the difficulty field (checks)
 * @param {number} [o.defaultDifficulty]
 * @param {object} [o.modePick]    one "Melee or ranged" weapon's choice: {mode, melee, ranged} (rollAttack)
 * @param {object} [o.gripPick]    one weapon's grip, two hands or one: {grip, two, one} (rollAttack; weapons.js)
 * @param {boolean} [o.defendFrom] the GM's NPC attack while players roll to defend: offer "Let the player defend"
 * @returns {Promise<null|{edge:string, modifier:number, difficulty:number, rollDamage:boolean, power:boolean, mode:string|null, grip:string|null, letDefend:boolean}>}
 */
export const promptEdge = async ({
  title, reason = "", attack = false, melee = false, difficulty = false,
  defaultDifficulty = DEFAULT_DIFFICULTY, lockDifficulty = false, weapons = null, actor = null, lockEdge = null, modePick = null,
  gripPick = null, defendFrom = false, hit = null, beside = null,
} = {}) => {
  const mode = advantageMode();
  // The Attack window's Target list: the tokens this user can see on the viewed scene.
  const targetList = attack ? visibleTargets(actor) : null;
  const current = [...game.user.targets];
  const preset = current.length === 1 ? targetList?.find((t) => t.id === current[0].id) : null;
  if (preset) preset.selected = true;
  const hidePcsBox = !!targetList && actor?.type === "character" && targetList.some((t) => t.pc);
  // The GM's NPC attack while players roll to defend (defend.js): the players who may defend for each Target choice
  // ("current" for the user's own targets), so the box shows only while one of theirs is chosen.
  const defendNames = {};
  if (defendFrom && targetList) {
    for (const t of targetList) {
      const names = listOf(defendingPlayers(canvas.tokens?.get(t.id)?.document.actor).map((u) => u.name));
      if (names) defendNames[t.id] = names;
    }
    const names = [...new Set(current.flatMap((t) => defendingPlayers(t.document.actor).map((u) => u.name)))];
    if (current.length > 1 && names.length) defendNames.current = listOf(names);
  }
  const content = await foundry.applications.handlebars.renderTemplate(`${SYS_PATH}/templates/dialog/roll-prompt.html`, {
    idp: foundry.utils.randomID(), // ids unique to this window
    reason,
    // A GM's request may set the edge: only that button is offered.
    lockedEdge: lockEdge ? F("KNAVERY.Roll.EdgeSetByGm", { edge: L(`KNAVERY.Roll.${{ advantage: "Advantage", disadvantage: "Disadvantage" }[lockEdge] ?? "Normal"}`) }) : "",
    attack,
    melee,
    difficulty,
    lockDifficulty,
    defaultDifficulty,
    target: CHECK_BASE + defaultDifficulty,
    rollDamage: game.settings.get(SETTINGS_NS, "roll-damage-default"),
    quality: attack && usesQuality(),
    weapons,
    // A "Melee or ranged" weapon's Melee / Ranged pair (user, 2026-12-13): shown at once for one weapon (modePick), or
    // in the Attack window only while such a weapon is chosen, its labels and start filled from that row.
    modeBox: modePick ? { ...modePick, single: true } : (weapons?.some((r) => r.both) ? { mode: "melee", melee: "", ranged: "" } : null),
    // A weapon swung in one hand or two (user, 2026-12-23: the Longsword): the same, for its Two hands / One hand pair.
    gripBox: gripPick ? { ...gripPick, single: true } : (weapons?.some((r) => r.grip) ? { grip: "two", two: "", one: "" } : null),
    rangedHint: !!weapons || !!modePick,
    targets: targetList,
    targetsCurrent: targetList && current.length > 1 ? listOf(current.map((t) => tokenName(t))) : null,
    hidePcsBox,
    // A player character already targeted on purpose stays in the list.
    hidePcs: hidePcsBox && !preset?.pc,
    defendBox: Object.keys(defendNames).length > 0,
  });
  const read = (edge) => (_event, button) => {
    const f = button.form.elements;
    return {
      letDefend: !!f.letDefend?.checked && !!button.form.querySelector(".kn-let-defend:not([hidden])"),
      edge,
      modifier: Number(f.modifier?.value) || 0,
      difficulty: difficulty ? Math.max(0, Number(f.difficulty?.value) || 0) : defaultDifficulty,
      rollDamage: attack ? !!f.rollDamage?.checked : false,
      power: melee ? !!f.power?.checked : false,
      ideal: attack ? !!f.ideal?.checked : false,
      weaponId: weapons ? (f.weapon?.value ?? null) : null,
      mode: f.attackMode?.value || null,
      grip: f.attackGrip?.value || null,
      targetId: targetList ? (f.target?.value ?? "") : null,
    };
  };
  return DialogV2.wait({
    window: { title, icon: "fas fa-dice-d20" },
    classes: ["knavery", "knavery-roll-prompt"],
    // Beside the sheet it came from, not over it (user, 2026-12-23).
    position: besideSheet(beside ?? actor, 440),
    content,
    render: (_event, dialog) => {
      const form = dialog.element.querySelector("form") ?? dialog.element;
      // Each edge says what it does to the roll, by the GM's paradigm.
      edgeTips(dialog.element, mode);
      // And carries its live formula: the chosen way's bonus plus the Modifier, as either changes
      // (user, 2026-12-22). `hit` is the caller's number (a check's ability), or a weapon's
      // {melee, ranged}; with a weapon list each row brings its own numbers.
      const rangedPicked = () => form.querySelector('input[name="attackMode"]:checked')?.value === "ranged";
      const subUpdate = () => {
        const modifier = Number(form.elements.modifier?.value) || 0;
        let base = typeof hit === "number" ? hit : 0;
        if (weapons) {
          const row = form.querySelector('input[name="weapon"]:checked')?.closest(".kn-attack-weapon");
          const ranged = row?.dataset.both === "1" ? rangedPicked() : row?.dataset.melee !== "1";
          base = Number(ranged ? row?.dataset.hitRanged : row?.dataset.hitMelee) || 0;
        } else if (hit && typeof hit === "object") {
          base = hit[rangedPicked() ? "ranged" : "melee"] ?? 0;
        }
        edgeSubs(dialog.element, edgeSubTexts(base + modifier, mode));
      };
      form.elements.modifier?.addEventListener("input", subUpdate);
      form.querySelectorAll('input[name="weapon"], input[name="attackMode"]').forEach((r) => r.addEventListener("change", subUpdate));
      subUpdate();
      // "Hide other player characters" takes them out of the Target list; a hidden choice falls back to No target.
      bindHidePcs(form.querySelector('select[name="target"]'), form.querySelector('input[name="hidePcs"]'), "");
      // "Let the player defend" shows while the Target is a knave whose player is online, naming them.
      const letBox = form.querySelector(".kn-let-defend");
      const targetSelect = form.querySelector('select[name="target"]');
      if (letBox && targetSelect) {
        const syncDefend = () => {
          const names = defendNames[targetSelect.value];
          letBox.hidden = !names;
          const hint = letBox.querySelector(".kn-let-defend-hint");
          if (names && hint) hint.textContent = F("KNAVERY.DefendRoll.LetDefendHint", { names });
        };
        targetSelect.addEventListener("change", syncDefend);
        syncDefend();
      }
      // The Attack window: Power attack shows only while a melee attack is chosen; a "Melee or ranged" weapon's pair
      // shows while it is chosen, starting on the way last used with it.
      const modeBox = form.querySelector(".kn-attack-mode");
      const gripBox = form.querySelector(".kn-attack-grip");
      if (!weapons && !modeBox && !gripBox) return;
      const power = form.querySelector(".power-group");
      const ranged = form.querySelector(".kn-ranged-hint");
      const sync = (weaponChanged) => {
        const chosen = form.querySelector('input[name="weapon"]:checked');
        const row = chosen?.closest(".kn-attack-weapon");
        const both = !!modeBox && (weapons ? row?.dataset.both === "1" : true);
        if (modeBox) {
          modeBox.hidden = !both;
          if (both && weapons && weaponChanged) {
            modeBox.querySelector(".kn-mode-melee").textContent = row.dataset.meleeTag;
            modeBox.querySelector(".kn-mode-ranged").textContent = row.dataset.rangedTag;
            const start = modeBox.querySelector(`input[value="${row.dataset.mode === "ranged" ? "ranged" : "melee"}"]`);
            if (start) start.checked = true;
          }
        }
        const meleePicked = both ? modeBox.querySelector('input[name="attackMode"]:checked')?.value !== "ranged" : null;
        const isMelee = both ? meleePicked : (weapons ? row?.dataset.melee === "1" : melee);
        // The grip pair shows while a weapon with a one-handed damage is chosen and strikes in melee, starting on the
        // grip last used with it, two hands the first time.
        if (gripBox) {
          const hasGrip = weapons ? row?.dataset.grip === "1" : true;
          gripBox.hidden = !(hasGrip && (both ? meleePicked : true));
          if (hasGrip && weapons && weaponChanged) {
            gripBox.querySelector(".kn-grip-two").textContent = row.dataset.gripTwo;
            gripBox.querySelector(".kn-grip-one").textContent = row.dataset.gripOne;
            const start = gripBox.querySelector(`input[value="${row.dataset.gripStart === "one" ? "one" : "two"}"]`);
            if (start) start.checked = true;
          }
        }
        if (power) power.hidden = !isMelee;
        if (!isMelee && power) power.querySelector("input").checked = false;
        if (ranged) ranged.hidden = isMelee || (!!weapons && !chosen);
      };
      form.querySelectorAll('input[name="weapon"]').forEach((r) => r.addEventListener("change", () => sync(true)));
      form.querySelectorAll('input[name="attackMode"]').forEach((r) => r.addEventListener("change", () => sync(false)));
      sync(true);
    },
    buttons: edgeButtons(read, lockEdge),
    rejectClose: false,
  });
};

/** The edge prompt's three buttons, keyed by the edge each rolls. All three wear the d20 (user, 2026-12-22). */
const EDGE_BUTTONS = {
  disadvantage: { action: "disadvantage", label: "KNAVERY.Roll.WithDisadvantage", icon: "fas fa-dice-d20" },
  normal: { action: "normal", label: "KNAVERY.Roll.Straight", icon: "fas fa-dice-d20" },
  advantage: { action: "advantage", label: "KNAVERY.Roll.WithAdvantage", icon: "fas fa-dice-d20" },
};

/**
 * The three edge buttons, Disadvantage / Straight Roll / Advantage, each calling `read(edge)`'s callback; with
 * `lockEdge` (a GM's request) only that one. Only Straight Roll is a submit button: Enter in the Modifier or
 * Difficulty field submits through the first submit button in the form, so the edges are plain buttons (DialogV2
 * still runs their callbacks on click). `defs` keys each button by its edge: the Defend window passes its own
 * (defend.js `DEFEND_BUTTONS`, the attacker's words).
 */
export const edgeButtons = (read, lockEdge = null, defs = EDGE_BUTTONS) => {
  const edges = lockEdge ? [defs[lockEdge] ? lockEdge : "normal"] : ["disadvantage", "normal", "advantage"];
  return edges.map((edge) => ({ ...defs[edge], callback: read(edge), ...(lockEdge || edge === "normal" ? { default: true } : { type: "button" }) }));
};

/** Each footer button's tooltip, `tips` keyed by the button's action: a key formatted with the edge's ±n. */
export const setButtonTips = (root, tips) => {
  for (const [action, key] of Object.entries(tips)) {
    const button = root?.querySelector(`footer button[data-action="${action}"]`);
    if (button) button.dataset.tooltip = F(key, { n: ADVANTAGE_BONUS });
  }
};

/**
 * Each edge button's live formula (user, 2026-12-22, "it would be cool for the player to see what
 * advantage or disadvantage does to the roll"): a small second line inside the button, showing only
 * what MOVES under the GM's paradigm — the ±5 on the roll, or the two d20s. `texts` is keyed by the
 * button's action; a button the window does not show (a locked request's) is skipped.
 */
export const edgeSubs = (root, texts) => {
  for (const [action, text] of Object.entries(texts)) {
    const button = root?.querySelector(`footer button[data-action="${action}"]`);
    if (!button) continue;
    let sub = button.querySelector(".kn-edge-sub");
    if (!sub) {
      button.classList.add("kn-has-sub");
      // The icon and label go in one span, so the button can be a column with the pill at its foot
      // and the three pills sit on one line (user, 2026-12-22, "pills under each roll option").
      // The words get their own span under the icon, so a two-line label wraps on its own and
      // centred, the d20 alone on the line above it (user, 2026-12-23).
      const main = document.createElement("span");
      main.className = "kn-edge-main";
      const label = document.createElement("span");
      label.className = "kn-edge-label";
      for (const node of [...button.childNodes]) {
        if (node.nodeType === Node.ELEMENT_NODE && node.tagName === "I") main.append(node);
        else label.append(node);
      }
      main.append(label);
      button.append(main);
      sub = document.createElement("small");
      sub.className = "kn-edge-sub";
      button.append(sub);
    }
    sub.textContent = text;
  }
};

/** The attack and check prompts' three sublines for a d20 bonus (edgeSubs), by the GM's paradigm. */
export const edgeSubTexts = (total, mode = advantageMode()) => {
  const bonus = signed(total);
  return mode === "2d20"
    ? { disadvantage: F("KNAVERY.Roll.SubLow", { bonus }), normal: F("KNAVERY.Roll.SubD20", { bonus }), advantage: F("KNAVERY.Roll.SubHigh", { bonus }) }
    : {
      disadvantage: F("KNAVERY.Roll.SubMinus", { bonus, n: ADVANTAGE_BONUS }),
      normal: F("KNAVERY.Roll.SubD20", { bonus }),
      advantage: F("KNAVERY.Roll.SubPlus", { bonus, n: ADVANTAGE_BONUS }),
    };
};

/** Each edge button's tooltip says what it does to the roll, by the GM's paradigm (±5, or two d20s). */
export const edgeTips = (root, mode = advantageMode()) => setButtonTips(root, mode === "2d20"
  ? { disadvantage: "KNAVERY.Roll.TipDis2d20", normal: "KNAVERY.Roll.TipStraight", advantage: "KNAVERY.Roll.TipAdv2d20" }
  : { disadvantage: "KNAVERY.Roll.TipDisRaw", normal: "KNAVERY.Roll.TipStraight", advantage: "KNAVERY.Roll.TipAdvRaw" });

/**
 * "Hide other player characters": while `box` is ticked the `select`'s player characters (options marked data-pc) are
 * hidden and disabled. A chosen one that gets hidden falls back to `fallback`: a value, or a function returning one
 * (the Attack window's "No target" is ""; the Defend window, which has no empty choice, picks its own).
 */
export const bindHidePcs = (select, box, fallback = "") => {
  if (!select || !box) return null;
  const sync = () => {
    for (const o of select.options) {
      if (!o.dataset.pc) continue;
      o.hidden = box.checked;
      o.disabled = box.checked;
    }
    if (select.selectedOptions[0]?.disabled) select.value = typeof fallback === "function" ? fallback(select) : fallback;
  };
  box.addEventListener("change", sync);
  sync();
  return sync;
};

/** Build the d20 formula for a bonus, an edge and a situational modifier. */
export const d20Formula = (bonus, edge, modifier = 0) => {
  const mode = advantageMode();
  let die = "1d20";
  let edgeMod = 0;
  if (mode === "2d20") {
    if (edge === "advantage") die = "2d20kh";
    else if (edge === "disadvantage") die = "2d20kl";
  } else {
    if (edge === "advantage") edgeMod = ADVANTAGE_BONUS;
    else if (edge === "disadvantage") edgeMod = -ADVANTAGE_BONUS;
  }
  const parts = [die];
  if (bonus) parts.push(`${bonus}`);
  if (edgeMod) parts.push(`${edgeMod}`);
  if (modifier) parts.push(`${modifier}`);
  return parts.join(" + ").replace(/\+ -/g, "- ");
};

/** The kept d20's face: under 2d20kh or kl, the die kept (core's DiceTerm total counts only the active results). */
export const naturalOf = (roll) => roll.dice[0]?.total ?? null;

export const edgeLabel = (edge) => (edge === "normal" ? "" : L(`KNAVERY.Roll.${edge === "advantage" ? "Advantage" : "Disadvantage"}`));

// Direct damage is Knave 2e's; under Knave 1e's death rule there is none (rules.js).
export const renderCard = (data) =>
  foundry.applications.handlebars.renderTemplate(`${SYS_PATH}/templates/chat/roll-card.html`, { directDamage: usesWounds(), ...data });

export const speakerFor = (actor) => (actor?.token
  ? ChatMessage.getSpeaker({ token: actor.token })
  : ChatMessage.getSpeaker({ actor }));

/**
 * The chat visibility the user picked in the chat controls, for a card. "In character" is a way of speaking: core
 * styles such a message IC and shows its whole content in a speech bubble over the token (review #4), so a card goes
 * out public instead.
 */
export const currentMessageMode = () => {
  const mode = game.settings.get("core", "messageMode");
  return mode === "ic" ? "public" : mode;
};

/** Is `formula` a dice formula Foundry can roll? */
export const isRollable = (formula) => !!formula && foundry.dice.Roll.validate(String(formula));

/**
 * Post a roll card. One that answers a GM's request (a `requestId` in its flags) reaches the GMs: a player's Self becomes
 * a private GM roll (review #5: under Self the Defend card's result and its weapon buttons were hidden from the GM).
 */
export const postRolls = async (actor, rolls, content, flags = {}) => {
  const requested = Object.values(flags).some((f) => f?.requestId);
  const mode = currentMessageMode();
  return ChatMessage.create({
    speaker: speakerFor(actor),
    rolls,
    content,
    sound: CONFIG.sounds.dice,
    flags: { [FLAG_SCOPE]: flags },
  }, { messageMode: requested && mode === "self" ? "gm" : mode });
};

/* -------------------------------------------- */
/*  Checks and saves                             */
/* -------------------------------------------- */

/**
 * An ability check: d20 + ability vs 11 + difficulty.
 * @param {Actor} actor
 * @param {string} ability
 * @param {object} [o]
 * @param {string} [o.save]        a SAVE_CATEGORIES key, for "Save vs X"
 * @param {number} [o.difficulty]  preset (a GM request)
 * @param {string} [o.reason]
 * @param {string} [o.requestId]   a GM roll request this answers
 * @param {string} [o.lockEdge]    the edge a GM request set: the player may only roll with it
 * @param {boolean} [o.skipPrompt]
 */
export const rollCheck = async (actor, ability, {
  save = null, difficulty = null, reason = "", requestId = null, edge = null, lockEdge = null,
} = {}) => {
  const abilityLabel = L(`KNAVERY.Ability.${ability}`);
  const title = save
    ? F("KNAVERY.Roll.SaveTitle", { save: L(`KNAVERY.Save.${save}`), ability: abilityLabel })
    : F("KNAVERY.Roll.CheckTitle", { ability: abilityLabel });
  let choice;
  if (edge) choice = { edge, modifier: 0, difficulty: difficulty ?? DEFAULT_DIFFICULTY };
  else {
    choice = await promptEdge({
      title, reason, difficulty: true, lockDifficulty: difficulty !== null,
      defaultDifficulty: difficulty ?? DEFAULT_DIFFICULTY, lockEdge, hit: actor.abilityBonus(ability), beside: actor,
    });
  }
  if (!choice) return null;
  const bonus = actor.abilityBonus(ability);
  const formula = d20Formula(bonus, choice.edge, choice.modifier);
  const roll = await new Roll(formula).evaluate();
  const target = CHECK_BASE + choice.difficulty;
  const success = roll.total >= target;
  const content = await renderCard({
    kind: "check",
    title,
    reason,
    edge: edgeLabel(choice.edge),
    rollHtml: await roll.render(),
    target,
    success,
    resultLabel: L(success ? "KNAVERY.Roll.Success" : "KNAVERY.Roll.Failure"),
  });
  await postRolls(actor, [roll], content, {
    check: { ability, save, target, success, total: roll.total, requestId },
  });
  return { roll, success, target };
};

/** A save from another game's vocabulary, resolved as the mapped ability check. */
export const rollSave = (actor, save, opts = {}) =>
  rollCheck(actor, SAVE_CATEGORIES[save] ?? "WIS", { ...opts, save });

/* -------------------------------------------- */
/*  Attacks and damage                           */
/* -------------------------------------------- */

/**
 * A token's name as this user may read it: what its nameplate would show. A token whose
 * Display Name keeps it from this user, or a secret one they don't own, reads "Unknown
 * creature" (review #2: the Target list must not tell players what the GM hid).
 */
export const tokenName = (t) => {
  if (game.user.isGM) return t.document.name;
  const M = CONST.TOKEN_DISPLAY_MODES;
  const owner = t.isOwner;
  const secret = t.document.disposition === CONST.TOKEN_DISPOSITIONS.SECRET && !owner;
  const mode = t.document.displayName;
  const shown = !secret && (mode === M.ALWAYS || mode === M.HOVER || (owner && mode !== M.NONE));
  return shown ? t.document.name : L("KNAVERY.Roll.UnknownTarget");
};

/** A token as an attack's target: {uuid, name, ac}. */
const targetInfo = (t) => ({ uuid: t.document.uuid, name: tokenName(t), ac: t.actor?.system?.ac ?? null });

/** The tokens this user is targeting. */
const currentTargets = () => [...game.user.targets].map(targetInfo);

/**
 * The Attack window's Target list: tokens on the viewed scene this user can
 * see, nearest the attacker first, never the attacker's own. Players never
 * get hidden tokens; a second token of one name is numbered. AC is not shown.
 * Null when no scene is on the canvas. `keep` leaves tokens out before the numbering (the Defend window's attackers).
 */
export const visibleTargets = (actor, keep = null) => {
  if (!canvas?.ready || !canvas.tokens) return null;
  const own = actor?.getActiveTokens?.() ?? [];
  const from = own[0] ?? null;
  // Characters and NPCs only: an item pile's chest (dropped.js) or another module's actor is nothing to attack.
  const tokens = canvas.tokens.placeables.filter((t) => ["character", "npc"].includes(t.actor?.type) && t.visible && !own.includes(t)
    && (game.user.isGM || !t.document.hidden) && (!keep || keep(t)));
  const away = (t) => (from ? Math.hypot(t.center.x - from.center.x, t.center.y - from.center.y) : 0);
  tokens.sort((a, b) => away(a) - away(b) || tokenName(a).localeCompare(tokenName(b), game.i18n.lang));
  const seen = new Map();
  return tokens.map((t) => {
    const name = tokenName(t);
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    return {
      id: t.id, name: n > 1 ? `${name} ${n}` : name,
      pc: t.actor.type === "character" && t.actor.hasPlayerOwner, selected: false,
    };
  });
};

/** A character's players online, who may roll to defend in place of its attacker (defend.js); none for anything else. */
const defendingPlayers = (actor) => (actor?.type === "character"
  ? game.users.filter((u) => !u.isGM && u.active && actor.testUserPermission(u, "OWNER")) : []);

/**
 * The Target chosen in the Attack window. `null` (no list was shown) or
 * "current" keeps the user's own targets; a token is targeted on the canvas
 * too, and "No target" clears them.
 */
const chosenTargets = (targetId) => {
  if (targetId === null || targetId === undefined || targetId === "current") return currentTargets();
  const token = targetId ? canvas.tokens?.get(targetId) : null;
  canvas.tokens?.setTargets(token ? [token.id] : [], { mode: "replace" });
  return token ? [targetInfo(token)] : [];
};

/**
 * Attack with a weapon: d20 + STR (melee) or WIS (ranged) against each
 * targeted token's AC, optionally rolling damage in the same card. Only the
 * actor's owner attacks (the GM owns everyone): a shot spends the actor's ammo.
 * A weapon carried by another actor is refused too (its wear would write to it).
 */
export const rollAttack = async (actor, weapon, { reason = "" } = {}) => {
  if (!actor?.isOwner || !weapon?.system) return null;
  if (weapon.parent && weapon.parent.uuid !== actor.uuid) return null;
  const melee = weapon.system.attackType !== "ranged";
  // A "Melee or ranged" weapon asks which way, starting on the way last used with it (user, 2026-12-13).
  const row = attackRow(actor, weapon);
  const both = weapon.system.attackType === "both" ? row.both : null;
  // The GM attacking with an NPC while players roll to defend: a knave's players may roll it instead (user, 2026-12-20).
  const defendFrom = game.user.isGM && actor.type === "npc" && !isTransport(actor) && defendRolls();
  const choice = await promptEdge({
    title: F("KNAVERY.Roll.AttackTitle", { weapon: weapon.name }), reason, attack: true, melee: melee && canPowerAttack(actor), actor,
    modePick: both ? { mode: lastMode.get(weapon.uuid) ?? "melee", melee: both.melee, ranged: both.ranged } : null,
    gripPick: row.grip,
    defendFrom,
    // The buttons' live formulas: a "both" weapon follows the way picked; the rest have one number.
    hit: both ? row.toHit : row.toHit[melee ? "melee" : "ranged"],
  });
  if (!choice) return null;
  if (defendFrom && choice.letDefend) return letThemDefend(actor, weapon, choice, { reason });
  return attackWith(actor, weapon, choice, { reason });
};

/**
 * An NPC's attack the GM leaves to its targets' players (user, 2026-12-20: "the point is to make the players feel like
 * they are defending themselves"). Each knave with a player online gets a locked Defend window (gm-dashboard.js
 * requestDefend): this NPC's token, the weapon and its way, the button pressed as the attacker's edge (Roll with
 * Advantage is the knave's disadvantage) and the modifier turned round, with the window's Roll damage and ideal ticks.
 * Any other target is attacked as usual; with none, no attack card is posted.
 */
const letThemDefend = async (actor, weapon, choice, { reason = "" } = {}) => {
  const targets = chosenTargets(choice.targetId);
  const defenders = new Map();
  const others = [];
  for (const t of targets) {
    const knave = fromUuidSync(t.uuid, { strict: false })?.actor;
    if (defendingPlayers(knave).length) defenders.set(knave.id, game.actors.get(knave.id) ?? knave);
    else others.push(t);
  }
  if (!defenders.size) return attackWith(actor, weapon, choice, { reason, targets });
  // Switched off while the window was open: the attack goes as usual.
  if (!defendRolls()) return attackWith(actor, weapon, choice, { reason, targets });
  const way = attackModeOf(weapon, choice.mode);
  if (weapon.system.attackType === "both" && weapon.uuid) lastMode.set(weapon.uuid, way);
  const grip = gripOf(weapon, choice.grip, way);
  if (oneHandDamage(weapon) && weapon.uuid && way === "melee") lastGrip.set(weapon.uuid, grip);
  // Loaded here: defend.js and gm-dashboard.js import this module.
  const [{ defendSpec, flipEdge }, { requestDefend }] = await Promise.all([import("./defend.js"), import("./gm-dashboard.js")]);
  // The attacking token: the actor's own (an unlinked token's sheet), else the one the GM has selected, else its first.
  const token = actor.token?.object ?? canvas.tokens?.controlled.find((t) => t.actor === actor) ?? actor.getActiveTokens()[0] ?? null;
  await requestDefend([...defenders.values()], {
    ...defendSpec(actor, { token, weapon, mode: way, grip }), attackerName: token?.document.name ?? actor.name,
    edge: flipEdge(choice.edge), modifier: -(Number(choice.modifier) || 0), rollDamage: !!choice.rollDamage, ideal: !!choice.ideal,
    reason, lock: true,
  });
  return others.length ? attackWith(actor, weapon, choice, { reason, targets: others }) : { requested: defenders.size };
};

/** The way an attack with `weapon` goes: the player's choice for a "Melee or ranged" weapon (melee unless "ranged"), else
 *  the weapon's own. */
export const attackModeOf = (weapon, chosen = null) => {
  const type = weapon?.system?.attackType;
  if (type === "both") return chosen === "ranged" ? "ranged" : "melee";
  return type === "ranged" ? "ranged" : "melee";
};

/** The ability an attack in `mode` rolls (the improvised attack is a plain object: STR). */
export const abilityFor = (w, mode) => (typeof w.attackAbilityFor === "function" ? w.attackAbilityFor(mode) : w.attackAbility);

/** The way a "Melee or ranged" weapon was last used, per weapon, for this browser session (the pair starts on it). */
const lastMode = new Map();

/** The grip a weapon with a one-handed damage was last swung in, per weapon, for this browser session. */
const lastGrip = new Map();

/** One equipped weapon as the sheet and the Attack window show it. */
export const attackRow = (actor, w) => {
  // The weapon's To hit modifier (Homebrew Rules) joins the ability's bonus, and its Damage the damage shown.
  const hit = weaponMod(w).hit;
  const way = (mode) => {
    const ability = abilityFor(w, mode);
    const bonus = actor.abilityBonus(ability) + hit;
    return { kind: L(mode === "ranged" ? "KNAVERY.Ranged" : "KNAVERY.Melee"), ability: L(`KNAVERY.AbilityShort.${ability}`), bonus: bonus >= 0 ? `+${bonus}` : `${bonus}` };
  };
  const main = way(attackModeOf(w));
  // The numbers behind the tags, for the edge buttons' live formulas (edgeSubs).
  const toHit = { melee: actor.abilityBonus(abilityFor(w, "melee")) + hit, ranged: actor.abilityBonus(abilityFor(w, "ranged")) + hit };
  const text = (x) => F("KNAVERY.AttackWay", x);
  // A "Melee or ranged" weapon names both ways: "Melee STR +2", "Ranged WIS +0".
  const both = w.system.attackType === "both" ? { melee: text(way("melee")), ranged: text(way("ranged")), mode: lastMode.get(w.uuid) ?? "melee" } : null;
  // A two-handed weapon with a one-handed damage names both grips: "Two hands d8", "One hand d6" (weapons.js).
  const grip = w.uuid && oneHandDamage(w)
    ? { two: F("KNAVERY.Grip.Two", { damage: damageText(w) }), one: F("KNAVERY.Grip.One", { damage: damageText(w, "one") }), grip: lastGrip.get(w.uuid) ?? "two" }
    : null;
  return {
    id: w.id, name: w.name, damage: w.uuid ? damageText(w) : w.system.damage, broken: w.system.broken, melee: w.system.attackType !== "ranged",
    kind: main.kind,
    ability: main.ability,
    bonus: main.bonus,
    toHit,
    both,
    grip,
    range: w.system.range,
    ammo: attackAmmo(actor, w),
  };
};

/** A ranged row's ammo count in the Attack window (ammo.js), or null when the shot spends none. */
const attackAmmo = (actor, w) => {
  const count = ammoCount(actor, w);
  return count ? { ...count, tag: P("KNAVERY.Ammo.Count", count.n, { ammo: count.label }) } : null;
};

/**
 * The improvised attack every character has (user ruling 2026-11-14): a fist,
 * a rock, a chair leg. d4 with STR, no item and no slot, so nothing breaks.
 */
export const IMPROVISED_ID = "improvised";
export const improvisedWeapon = () => ({
  id: IMPROVISED_ID, name: L("KNAVERY.Improvised"), uuid: null, isOwner: false, attackAbility: "STR",
  system: { damage: "d4", attackType: "melee", broken: false, range: "" },
});

/** The weapon each actor last attacked with from the Attack window, for this browser session. */
const lastWeapon = new Map();

/**
 * The character sheet's Attack button: one window to choose an equipped
 * weapon, the edge, a modifier, damage in the same card and a power attack.
 */
export const openAttack = async (actor, { reason = "" } = {}) => {
  if (!actor?.isOwner) return null;
  const weapons = actor.items.filter((i) => i.type === "weapon" && i.system.equipped).sort((a, b) => a.sort - b.sort);
  const improvised = improvisedWeapon();
  const all = [...weapons, improvised];
  const last = lastWeapon.get(actor.id);
  const selected = all.some((w) => w.id === last) ? last : all[0].id;
  const rows = all.map((w) => ({
    ...attackRow(actor, w), checked: w.id === selected,
    improvised: w.id === IMPROVISED_ID, hint: w.id === IMPROVISED_ID ? L("KNAVERY.ImprovisedHint") : "",
  }));
  const canPower = canPowerAttack(actor);
  const choice = await promptEdge({
    title: L("KNAVERY.Roll.AttackTitleAny"), reason, attack: true, melee: canPower && rows.some((r) => r.melee), weapons: rows, actor,
  });
  if (!choice) return null;
  const pick = (id) => (id === IMPROVISED_ID ? improvised : actor.items.get(id));
  const weapon = pick(choice.weaponId) ?? pick(selected);
  if (!weapon) return null;
  lastWeapon.set(actor.id, weapon.id);
  const power = choice.power && canPower && attackModeOf(weapon, choice.mode) === "melee";
  return attackWith(actor, weapon, { ...choice, power }, { reason });
};

/** A character's power attack is Knave 2e's; Knave 1e has none (p4). */
const canPowerAttack = (actor) => actor.type === "character" && !usesQuality();

/**
 * Roll an attack whose edge and options are chosen: the card, damage, targets and breakage. `targets` (target infos)
 * replaces the window's Target choice: the knaves left after some roll to defend (letThemDefend).
 */
const attackWith = async (actor, weapon, choice, { reason = "", targets: given = null } = {}) => {
  // A "Melee or ranged" weapon goes the way the player chose (user, 2026-12-13); the card's title names it.
  const both = weapon.system.attackType === "both";
  const way = attackModeOf(weapon, choice.mode);
  if (both && weapon.uuid) lastMode.set(weapon.uuid, way);
  // A weapon swung in one hand rolls its one-handed damage (user, 2026-12-23: the Longsword's d6; weapons.js).
  const grip = gripOf(weapon, choice.grip, way);
  if (oneHandDamage(weapon) && weapon.uuid && way === "melee") lastGrip.set(weapon.uuid, grip);
  const weaponDamage = damageFor(weapon, grip);
  const ability = abilityFor(weapon, way);
  const modeWords = [both ? L(way === "ranged" ? "KNAVERY.Ranged" : "KNAVERY.Melee") : null, grip === "one" ? L("KNAVERY.Grip.OneShort") : null]
    .filter(Boolean);
  const title = modeWords.length
    ? F("KNAVERY.Roll.AttackTitleMode", { weapon: weapon.name, mode: modeWords.join(", ") })
    : F("KNAVERY.Roll.AttackTitle", { weapon: weapon.name });
  // The weapon's To hit and Damage modifiers (Homebrew Rules; 0 and 0 while off, and for Improvised).
  const mod = weaponMod(weapon);
  const bonus = actor.abilityBonus(ability) + mod.hit;
  const formula = d20Formula(bonus, choice.edge, choice.modifier);
  const roll = await new Roll(formula).evaluate();
  const natural = naturalOf(roll);
  // Knave 1e (p4) hits only above the armor defense; Knave 2e (p7) on equalling the AC.
  const quality = usesQuality();
  const targets = (given ?? chosenTargets(choice.targetId)).map((t) => ({
    ...t, hit: t.ac === null ? null : (quality ? roll.total > t.ac : roll.total >= t.ac),
  }));
  const anyHit = targets.length ? targets.some((t) => t.hit) : true;
  const fumble = natural === 1;
  // Knave 1e (p5): a natural 20 adds a die and wears the target's armor; no free maneuver at 21+. P5 never says a
  // natural 20 always hits: here it must still beat the AC, and one that misses every target is no critical hit, its
  // card saying only "A natural 20." (user, 2026-12-20). With no target it reads as a hit, as the damage does.
  const crit = quality && natural === 20 && anyHit;
  const critMissed = quality && natural === 20 && !anyHit;
  // Knave 1e (p5): the ideal weapon for the foe adds a damage die too, at the GM's word (the window's tick).
  const ideal = quality && !!choice.ideal;
  const maneuver = !quality && roll.total >= MANEUVER_THRESHOLD;

  const rolls = [roll];
  let damage = null;
  const power = choice.power && anyHit && !quality && way === "melee";
  // A free-text damage entry ("special") posts the attack without a damage roll.
  const rollableDamage = isRollable(normalizeDice(weaponDamage));
  if (choice.rollDamage && anyHit && rollableDamage) {
    const base = power ? doubleDice(weaponDamage) : normalizeDice(weaponDamage);
    const dmgFormula = crit && ideal ? addDie(addDie(base)) : (crit || ideal ? addDie(base) : base);
    const dmgRoll = await new Roll(withDamageMod(dmgFormula, mod.damage)).evaluate();
    rolls.push(dmgRoll);
    damage = { total: dmgRoll.total, html: await dmgRoll.render() };
  }

  // An improvised attack has no item to break. Knave 2e: a natural 1 or a power attack breaks the weapon;
  // Knave 1e: a natural 1 costs it a point of quality, and 0 is destroyed (quality.js). A natural 1 leaves a natural
  // attack whole, a monster's claw or bite (natural.js; user, 2026-12-20); a power attack, a character's choice, does not.
  const fumbleBreaks = fumble && !isNatural(weapon);
  const breaks = !quality && !!weapon.uuid && ((fumbleBreaks && game.settings.get(SETTINGS_NS, "weapon-breaks-on-1")) || power);
  if (breaks && weapon.isOwner && !weapon.system.broken) {
    await weapon.update({ "system.broken": true }, { knNoLog: true });
  }
  const worn = quality && fumbleBreaks && !!weapon.uuid ? await wearItem(weapon, { post: false }) : null;
  // A character's ranged shot uses up one of their own ammo, after the roll (a house rule, ammo.js); with none at
  // hand the shot still goes and the card says so, for the GM to rule.
  const shot = await spendAmmo(actor, weapon);
  const ammoLine = !shot ? ""
    : (shot.none ? F("KNAVERY.Ammo.None", { ammo: shot.label }) : P("KNAVERY.Ammo.Spent", shot.left, { ammo: shot.label }));

  const hitTargets = targets.filter((t) => t.hit !== false);
  const content = await renderCard({
    kind: "attack",
    title,
    reason,
    edge: edgeLabel(choice.edge),
    rollHtml: await roll.render(),
    targets: targets.map((t) => ({
      ...t,
      label: t.hit === null ? "" : L(t.hit ? "KNAVERY.Roll.Hit" : "KNAVERY.Roll.Miss"),
      cls: t.hit === null ? "" : (t.hit ? "success" : "failure"),
      wear: crit && t.hit !== false,
    })),
    maneuver,
    fumble,
    crit,
    critMissed,
    weaponWorn: worn ? F(worn.destroyed ? "KNAVERY.Quality.Destroyed" : "KNAVERY.Quality.Worn", { name: weapon.name, value: worn.value, max: worn.max }) : "",
    broke: breaks,
    ammoLine,
    ammoNone: !!shot?.none,
    power,
    damage,
    applyTargets: JSON.stringify(hitTargets.map((t) => t.uuid)),
    canRollDamage: !damage && anyHit && rollableDamage,
    weaponUuid: weapon.uuid ?? "",
    weaponDamage,
    weaponGrip: grip,
    weaponName: weapon.name,
    actorUuid: actor.uuid,
    powerFlag: power ? 1 : 0,
    critFlag: crit ? 1 : 0,
    idealFlag: ideal ? 1 : 0,
  });
  await postRolls(actor, rolls, content, {
    attack: {
      weapon: weapon.name, mode: way, grip, total: roll.total, natural, crit, damage: damage?.total ?? null,
      ...(shot ? { ammo: { name: shot.name, left: shot.left, none: shot.none } } : {}),
    },
  });
  return { roll, targets, damage };
};

/** Roll a weapon's (or any) damage formula alone and post an apply card. */
export const rollDamage = async (actor, { formula, label = "", power = false, crit = false, ideal = false, targets = null, direct = false, damageMod = 0 } = {}) => {
  const base = power ? doubleDice(formula) : normalizeDice(formula);
  // Knave 1e: a natural 20 and the ideal weapon each add a die, as when damage rolls with the attack.
  const f = crit && ideal ? addDie(addDie(base)) : (crit || ideal ? addDie(base) : base);
  if (!isRollable(f)) {
    ui.notifications.warn("KNAVERY.Notify.NotADamageFormula", { format: { formula: String(formula ?? "") } });
    return null;
  }
  // A weapon's Damage modifier (Homebrew Rules), once, after the dice; never below 0.
  const roll = await new Roll(withDamageMod(f, damageMod)).evaluate();
  const tgt = targets ?? currentTargets().map((t) => t.uuid);
  const content = await renderCard({
    kind: "damage",
    title: label ? F("KNAVERY.Roll.DamageTitleNamed", { name: label }) : L("KNAVERY.Roll.DamageTitle"),
    damage: { total: roll.total, html: await roll.render() },
    applyTargets: JSON.stringify(tgt),
    direct,
  });
  await postRolls(actor, [roll], content, { damage: { total: roll.total } });
  return roll;
};

/* -------------------------------------------- */
/*  Spells                                       */
/* -------------------------------------------- */

/**
 * Cast from a spellbook. A PC may use INT spellbooks per day; each book once
 * per day. A scroll ignores the limit and is used up. The spell's level is up
 * to the caster's INT. Under Knave 1e's spell rule (p6) there is no daily total,
 * and a level-less spell's L is the caster's level.
 */
export const castSpell = async (actor, book) => {
  // Only the caster's owner casts, from the caster's own book (review #4: the hotbar's game.knavery.rollItemMacro).
  if (!actor?.isOwner || book?.parent !== actor) return null;
  const s = book.system;
  // A character's INT; a monster's level, when its stat block uses no abilities.
  const int = actor.abilityBonus("INT");
  if (!s.scroll && actor.type === "character") {
    if (s.castToday) return ui.notifications.warn("KNAVERY.Spell.AlreadyCast", { format: { name: book.name } });
    if (actor.system.spellCap && actor.system.spellsCastToday >= int) {
      return ui.notifications.warn(P("KNAVERY.Spell.DailyLimit", int));
    }
  }
  let level = spellRule() === "book-per-day" && actor.type === "character" ? actor.system.level : int;
  // Knave 2e (p21): a book may be cast below INT; the level sets the spell's power and its save.
  if (spellRule() === "int-per-day" && actor.type === "character" && !s.scroll && int > 1) {
    const chosen = await DialogV2.prompt({
      classes: ["knavery"],
      window: { title: F("KNAVERY.Spell.LevelTitle", { name: book.name }), icon: "fas fa-wand-sparkles" },
      position: besideSheet(actor, 400),
      content: `<div class="form-group"><label>${L("KNAVERY.Spell.LevelLabel")}</label><div class="form-fields">`
        + `<input type="number" name="level" min="1" max="${int}" value="${int}" autofocus /></div></div>`
        + `<p class="hint">${L("KNAVERY.Spell.LevelHint")}</p>`,
      ok: { label: "KNAVERY.Spell.CastButton", icon: "fas fa-wand-sparkles", callback: (_e, b) => Number(b.form.elements.level.value) },
      rejectClose: false,
    });
    if (chosen === null || chosen === undefined) return false;
    level = Math.min(int, Math.max(1, chosen || int));
    // Cast from another window meanwhile, or gone (review #4).
    if (!actor.items.has(book.id) || book.system.castToday) return false;
  }
  // The save: Knave 2e p21 (a check against 11 + level; halved, or ended by 10 over); Knave 1e p6 (INT vs the level).
  const saveLine = spellRule() === "book-per-day" ? F("KNAVERY.Spell.Save1e", { level }) : F("KNAVERY.Spell.Save2e", { target: 11 + level });
  const description = await foundry.applications.ux.TextEditor.implementation.enrichHTML(s.description ?? "", {
    relativeTo: book, secrets: false,
  });
  const content = await renderCard({
    kind: "spell",
    title: F("KNAVERY.Spell.CastTitle", { name: book.name }),
    level,
    saveLine,
    description,
    chaos: s.chaos,
    scroll: s.scroll,
  });
  await ChatMessage.create({ speaker: speakerFor(actor), content, flags: { [FLAG_SCOPE]: { spell: book.name } } },
    { messageMode: currentMessageMode() });
  if (s.scroll) {
    if ((s.quantity ?? 1) > 1) await book.update({ "system.quantity": s.quantity - 1 }, { knNoLog: true });
    else await book.delete({ knNoLog: true });
  } else if (actor.type === "character") {
    await book.update({ "system.castToday": true }, { knNoLog: true });
    await actor.update({ "system.spellsCastToday": actor.system.spellsCastToday + 1 }, { knNoLog: true });
  }
  return true;
};

/* -------------------------------------------- */
/*  Items in chat                                */
/* -------------------------------------------- */

/** The lang key naming a weapon's Attack type: Melee, Ranged, or Melee or ranged. */
export const attackTypeLabel = (type) => ({ ranged: "KNAVERY.Ranged", both: "KNAVERY.MeleeOrRanged" })[type] ?? "KNAVERY.Melee";

/**
 * An inventory item's tags, as its Inventory row and its chat card show them: a weapon's damage, melee or ranged and
 * two hands, armor's points, what Knave 1e quality is left (p4), scroll or spellbook, a stack's count.
 */
export const itemTags = (item) => {
  const s = item.system ?? {};
  const tags = [];
  if (item.type === "weapon") {
    // With the Homebrew modifiers on: "d6+1" and "+2 to hit".
    tags.push(damageText(item));
    const hit = weaponMod(item).hit;
    if (hit) tags.push(F("KNAVERY.WeaponMod.HitTag", { n: signed(hit) }));
    tags.push(L(attackTypeLabel(s.attackType)));
    if (s.hands === 2) tags.push(L("KNAVERY.TwoHanded"));
    if (oneHandDamage(item)) tags.push(F("KNAVERY.Grip.Tag", { damage: damageText(item, "one") }));
  }
  if (item.type === "armor") tags.push(F("KNAVERY.NAp", { n: s.points }));
  const q = usesQuality() ? qualityOf(item) : null;
  if (q && q.value < q.max && !s.broken) tags.push(F("KNAVERY.Quality.Tag", { value: q.value, max: q.max }));
  if (item.type === "spellbook") tags.push(L(s.scroll ? "KNAVERY.Scroll" : "KNAVERY.Spellbook"));
  // An emptied stack (the last arrow shot, ammo.js) stays on the sheet as ×0, so its + can bring it back. A lit torch or
  // candle shows ×1 too (user, 2026-12-22): lighting took one (lights.js), and without the count a lit row read as the last.
  const litCount = s.lit === true && s.quantity === 1 && isLight(item) && !isLantern(item);
  if (s.quantity > 1 || (s.quantity === 0 && item.type === "item") || litCount) {
    tags.push(F("KNAVERY.NQuantity", { n: s.quantity }));
  }
  // A lantern's oil, its Uses (lights.js; user, 2026-12-21): "Oil 1/1" even before they are set.
  if (isLantern(item)) tags.push(F("KNAVERY.Lighting.OilTag", lanternOil(item)));
  return tags;
};

/**
 * A player's text going into a card: without the attributes the card's buttons are found by (damage.js
 * bindRollCard), so a description cannot pass for an Apply or a Roll damage button.
 */
const inertForCard = (html) => {
  if (!html) return "";
  const tpl = document.createElement("template");
  tpl.innerHTML = html;
  for (const el of tpl.content.querySelectorAll("*")) {
    for (const { name } of [...el.attributes]) if (name.startsWith("data-kn")) el.removeAttribute(name);
  }
  return tpl.innerHTML;
};

/**
 * Post to chat (1.0.0, issue #2): any item's card, from its opened Inventory row or its item sheet. The picture, the
 * type and kind, the tags, a relic's Blessing line (relics.js) and the description, with unrevealed secret blocks
 * left out; posted in the chat's current message mode, as rolls are. Only the item's owner or a GM may post it: other
 * users get no link, and this refuses them (a reader of someone's sheet, a call from the console). An item on an actor
 * speaks as that actor.
 * @param {Item} item
 * @returns {Promise<ChatMessage|null>}
 */
export const postItemCard = async (item) => {
  if (!item?.isOwner) return null;
  const s = item.system ?? {};
  const type = item.type === "spellbook" && s.scroll ? L("KNAVERY.Badge.scroll") : L(`TYPES.Item.${item.type}`);
  const kind = ITEM_KINDS.includes(s.kind) && s.kind !== "ordinary" ? s.kind : null;
  const tags = itemTags(item);
  if (s.broken) tags.push(L("KNAVERY.Broken"));
  if (s.treasure) tags.push(L("KNAVERY.Treasure"));
  // A relic's blessing (relics.js): its line when written; Blessed, as on the row, while a character has it on.
  if (item.actor?.type === "character" && blessingOn(item)) tags.push(L("KNAVERY.Blessing.Blessed"));
  // Secrets off (an unrevealed secret block, the GM's or the owner's, never reaches chat), then cleaned as a sheet's is.
  const enriched = await foundry.applications.ux.TextEditor.implementation.enrichHTML(s.description ?? "", {
    relativeTo: item, secrets: false,
  });
  const description = inertForCard(cleanDescription(enriched));
  const content = await renderCard({
    kind: "item",
    title: item.name,
    img: item.img,
    typeLine: kind ? F("KNAVERY.Badge.Kinded", { kind: L(`KNAVERY.ItemKind.${kind}`), what: type }) : type,
    tags,
    blessingLine: hasBlessing(item) ? F("KNAVERY.Blessing.Line", { text: s.blessing.trim() }) : "",
    description,
  });
  return ChatMessage.create({
    speaker: item.actor ? speakerFor(item.actor) : { alias: game.user.name },
    content,
    flags: { [FLAG_SCOPE]: { itemCard: { uuid: item.uuid, name: item.name } } },
  }, { messageMode: currentMessageMode() });
};

/* -------------------------------------------- */
/*  Small dice                                   */
/* -------------------------------------------- */

/** The Die of Fate: a d6 anyone may roll from any sheet. */
export const rollDieOfFate = async (actor) => {
  const roll = await new Roll("1d6").evaluate();
  return roll.toMessage({
    speaker: speakerFor(actor),
    flavor: L("KNAVERY.DieOfFate"),
    flags: { [FLAG_SCOPE]: { rollFlavor: "dieOfFate" } },
  });
};

/** Morale: 2d6 at or under MRL holds. */
export const rollMorale = async (actor, { rallied = false } = {}) => {
  // Companions fight to the death for their employer (p59).
  if (actor?.type === "npc" && actor.system.role === "companion") {
    ui.notifications.info("KNAVERY.MoraleTest.Companion", { format: { name: actor.name } });
    return null;
  }
  // Nor does an animal or vehicle test it (transport.js; user ruling 2026-12-12).
  if (isTransport(actor)) {
    ui.notifications.info("KNAVERY.MoraleTest.Transport", { format: { name: actor.name } });
    return null;
  }
  const roll = await new Roll("2d6").evaluate();
  const mrl = actor.system.morale ?? 7;
  const holds = roll.total <= mrl;
  const content = await renderCard({
    kind: "check",
    title: F("KNAVERY.Roll.MoraleTitle", { n: mrl }),
    reason: rallied ? L("KNAVERY.MoraleTest.Rerolled") : "",
    rollHtml: await roll.render(),
    success: holds,
    resultLabel: L(holds ? "KNAVERY.Roll.MoraleHolds" : "KNAVERY.Roll.MoraleBreaks"),
    // A failed test may be rerolled once if the leader passes CHA (2e p26); not a reroll's reroll, and never
    // under Knave 1e's attacks (p5 has no rally; the dashboard hides Rally the same way).
    moraleRally: !holds && !rallied && !usesQuality() ? actor.uuid : null,
  });
  return postRolls(actor, [roll], content, { morale: { total: roll.total, holds } });
};

/**
 * Roll a hazard die and whisper the card to the GM. Fatigue, burn and depletion carry the
 * button that applies them (hazard.js); `resting` sets fatigue aside, `forcedMarch` adds the
 * p86 note, `when` names the turn or watch the Time tab just ended.
 */
export const rollHazard = async (kind = "dungeon", { resting = false, forcedMarch = false, when = "" } = {}) => {
  const roll = await new Roll("1d6").evaluate();
  const face = HAZARD_DICE[kind]?.[roll.total - 1] ?? "free";
  const ignored = face === "fatigue" && resting;
  const action = ignored ? null : { fatigue: "fatigue", burn: "burn", depletion: "depletion" }[face] ?? null;
  const content = await renderCard({
    kind: "hazard",
    title: L(`KNAVERY.Hazard.${kind}`),
    hazardWhen: when,
    rollHtml: await roll.render(),
    resultLabel: L(`KNAVERY.Hazard.Face.${face}`),
    hazardHint: L(`KNAVERY.Hazard.Hint.${face}`),
    hazardIgnored: ignored,
    hazardAction: action,
    hazardButton: action ? L(`KNAVERY.Hazard.Apply.${action}`) : "",
    forcedMarch,
  });
  return ChatMessage.create({
    speaker: { alias: L("KNAVERY.GameMaster") },
    rolls: [roll],
    content,
    flags: { [FLAG_SCOPE]: { hazard: { kind, face } } },
    whisper: game.users.filter((u) => u.isGM).map((u) => u.id),
    sound: CONFIG.sounds.dice,
  });
};
