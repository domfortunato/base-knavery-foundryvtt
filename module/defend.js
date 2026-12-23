/**
 * Defend rolls (user, 2026-12-20): the player rolls when their knave is attacked, in place of the attacker, behind the
 * world setting `defend-roll` (rules.js defendRolls). Both books allow it: Knave 1e p4 (d20 + the armor bonus of p1
 * against the defense of the attacker's ability) and Knave 2e p7 (d20 + armor points against 11 + the attacker's level).
 * The rail's Defend opens the window (templates/dialog/defend-prompt.html): the attacker and its attack, then the edge
 * in the attacker's words (user, 2026-12-20): Attacker has Advantage | Straight Roll | Attacker has Disadvantage, the
 * attacker's advantage rolling the knave's d20 with disadvantage (`defendButtons`). The card (roll-card.html kind
 * "defend", flag `defend`) says whether the attack hits, against each book's own number (user, 2026-12-22): under
 * Knave 2e attacks, p7's target number, 11 + the attacker's bonus, reached or not; under Knave 1e's, p4's defense,
 * 10 + the bonus, beaten or not. The same odds: above 10 + b is 11 + b or more.
 *
 * The GM may send the window to a knave's players (user, 2026-12-20, "the point is to make the players feel like they
 * are defending themselves"): from the dashboard's Requests page (the attacker the GM picks, which the player may change)
 * or from an NPC's Attack window (locked to that NPC and its weapon, the GM's button the attacker's edge). The request
 * (gm-dashboard.js requestDefend, socket action requestRoll, kind "defend") opens `openDefend(actor, {request})`.
 *
 * The Roll with box (user, 2026-12-22) turns the defend into a reversed opposed ability check (Knave 2e p7, Knave 1e
 * p4's opposed saves): the knave rolls the ability instead of armor, against 11 + the creature's level (under Knave 1e,
 * beat 10 + it), the attacker's edge still moving the number. A check is no attack: no damage, no naturals, no
 * maneuver, no wear or breakage (this system's reading; those hang on attack rolls). A locked request keeps Armor.
 *
 * The roll is the exact complement of the attacker's own (rolls.js attackWith), edges included: the attacker's d20 x is
 * the defender's 21 - x, its edge the defender's opposite one and its modifiers the defender's turned round, so the
 * odds are the same whoever rolls (`defendOutcome`).
 *
 * Natural rolls follow the attack rule (quality.js usesQuality):
 *   - Knave 1e as written (p5): the defender's natural 1, when the attack hits, is the attacker's critical hit (one more
 *     damage die, and Wear armor for the knave's owner), its natural 20 costs the attacker's weapon a point of quality.
 *   - Knave 2e: the user's house ruling (2026-12-20), "reversed rolls should always make the adversary subject to weapon
 *     breakage and maneuvers"; the book's reversal (p7) says nothing of natural rolls. The defender's natural 20 is the
 *     attacker's unmodified 1: its weapon breaks while "A natural 1 breaks the weapon" is on. A total low enough that the
 *     attacker's own roll would have reached MANEUVER_THRESHOLD gives it the free maneuver.
 * Only the weapon's owner (the GM for a monster) wears or breaks it, from the card, once (`bindDefendCard`): a claw or a
 * bite can be left alone, and no GM needs to be online when the player rolls.
 */
import { ABILITIES, AC_BASE, ADVANTAGE_BONUS, CHECK_BASE, FLAG_SCOPE, MANEUVER_THRESHOLD, SETTINGS_NS, SYS_PATH } from "./config.js";
import { defendRolls, rangedAbility, rule, usesQuality } from "./rules.js";
import { markWorn, qualityOf, wearItem, wearTaken } from "./quality.js";
import { isNatural } from "./natural.js";
import { isTransport } from "./transport.js";
import { onPcSide } from "./initiative.js";
import { damageText, signed, weaponMod, withDamageMod } from "./homebrew.js";
import { attackItemId, GRIP_ONE, oneHandDamage } from "./weapons.js";
import {
  abilityFor, addDie, attackModeOf, attackRow, bindHidePcs, d20Formula, edgeSubs, improvisedWeapon, isRollable, naturalOf,
  normalizeDice, postRolls, renderCard, rollDamage, speakerFor, tokenName, visibleTargets,
} from "./rolls.js";
import { actorFromUuid } from "./damage.js";
import { esc, F, L } from "./i18n.js";
import { besideSheet } from "./sheets/tab-rail.js";

const { DialogV2 } = foundry.applications.api;

/** A d20's face seen from the other side of the table: the attacker's x is the defender's 21 - x. */
const D20_FLIP = 21;
/** The Attacker list's last entry: an attacker typed in by hand. */
export const MANUAL = "manual";
/** Its attack: Another attack, whose damage is typed in. */
export const OTHER_ID = "other";

/**
 * What a defender adds to the d20: Knave 1e's armor bonus, AC - 10 (p1: unarmored +1), or Knave 2e's armor points,
 * AC - 11 (p7). The sheet's AC, so the AC for now and the Homebrew DEX rule count.
 */
export const defendBonus = (ac, quality = usesQuality()) => (Number(ac) || 0) - AC_BASE + (quality ? 1 : 0);

/**
 * A defend roll's outcome. Under the ±5 advantage rule the attacker's edge moves the NUMBER, not the knave's roll
 * (user, 2026-12-22, "The attacker's advantage or disadvantage modifies DIFFICULTY"): `edgeShift` is +5 while the
 * attacker has advantage, −5 with disadvantage, 0 under 2d20, whose edge lives in the dice. `beat`: 10 + the
 * attacker's bonus + the shift, Knave 1e p4's defense; a total above it means the attack misses (`success`).
 * `target`: beat + 1, Knave 2e p7's target number, the same line drawn the 2e book's way. `theirs` carries the shift
 * too, so the free maneuver is untouched by where the 5 sits. `theirs`: the attacker's total this roll stands for (its d20 is 21 - ours, its modifiers ours
 * turned round), so `maneuver` (Knave 2e attacks only) is that total reaching MANEUVER_THRESHOLD.
 * An ability defend (a reversed opposed check, user 2026-12-22) passes `myBonus` (the defender's ability bonus, in
 * place of the armor's) and `check: true`: maneuvers and naturals are attack-roll things, so a check never gives one.
 * @param {number} total
 * @param {{ac: number, attackerBonus: number, quality?: boolean, edgeShift?: number, myBonus?: number|null, check?: boolean}} o
 */
export const defendOutcome = (total, { ac, attackerBonus, quality = usesQuality(), edgeShift = 0, myBonus = null, check = false }) => {
  const bonus = Number(attackerBonus) || 0;
  const beat = CHECK_BASE - 1 + bonus + edgeShift;
  const theirs = D20_FLIP + (myBonus ?? defendBonus(ac, quality)) + bonus + edgeShift - total;
  return { beat, target: beat + 1, success: total > beat, theirs, maneuver: !quality && !check && theirs >= MANEUVER_THRESHOLD };
};

/** What the attacker's edge adds to the number under the ±5 rule, from the DEFENDER's edge; 0 under 2d20. */
export const defendEdgeShift = (edge) => (rule("advantage-mode") === "2d20" ? 0
  : edge === "disadvantage" ? ADVANTAGE_BONUS : edge === "advantage" ? -ADVANTAGE_BONUS : 0);

/* -------------------------------------------- */
/*  The attacker and its attacks                 */
/* -------------------------------------------- */

/**
 * Who may be the attacker in the window: a character or an NPC (another module's actor types are left out), never an
 * animal or vehicle, the dead, or the defender itself.
 */
const mayAttack = (defender) => (t) => ["character", "npc"].includes(t.actor?.type) && !isTransport(t.actor)
  && !t.actor.system?.dead && t.actor.uuid !== defender.uuid;

/** The attacker each defender last faced (a token id), and the attack last chosen for each attacker token. */
const lastAttacker = new Map();
const lastAttack = new Map();

/**
 * The attacker the window starts on: the user's one target, else the attacker this knave last faced, else the nearest
 * hostile token, else the nearest foe still standing in a started combat on this scene (never the combat's turn
 * holder: under side initiative that is only core's), else the nearest NPC whose token is not Friendly, else Not on the
 * map. At every step never another player's character or a Friendly token, a hireling or a companion (user,
 * 2026-12-20): the user picks one from the list when it does attack.
 */
const defaultAttacker = (defender, list) => {
  const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;
  const doc = (id) => canvas.tokens?.get(id)?.document;
  const startable = new Set(list.filter((e) => !e.pc && doc(e.id)?.disposition !== FRIENDLY).map((e) => e.id));
  const targets = [...game.user.targets];
  if (targets.length === 1 && startable.has(targets[0].id)) return targets[0].id;
  const last = lastAttacker.get(defender.id);
  if (last && startable.has(last)) return last;
  list = list.filter((e) => startable.has(e.id));
  const hostile = list.find((e) => doc(e.id)?.disposition === HOSTILE);
  if (hostile) return hostile.id;
  const foes = new Set();
  for (const combat of game.combats) {
    if (!combat.started) continue;
    for (const c of combat.combatants) {
      if (c.sceneId === canvas.scene?.id && c.tokenId && !onPcSide(c) && !c.isDefeated && (game.user.isGM || !c.hidden)) foes.add(c.tokenId);
    }
  }
  const foe = list.find((e) => foes.has(e.id));
  if (foe) return foe.id;
  return list.find((e) => doc(e.id)?.actor?.type === "npc")?.id ?? MANUAL;
};

/* -------------------------------------------- */
/*  The edge, in the attacker's words            */
/* -------------------------------------------- */

/** The defender's edge for an attacker's: its advantage is the defender's disadvantage, and the other way round. */
export const flipEdge = (edge) => ({ advantage: "disadvantage", disadvantage: "advantage" })[edge] ?? "normal";

/**
 * The Defend window's buttons (user, 2026-12-20), keyed by the defender's own edge, which `read` and the card take:
 * Attacker has Advantage rolls the knave's d20 with disadvantage, Attacker has Disadvantage with advantage.
 */
const DEFEND_BUTTONS = {
  // All three wear the d20 (user, 2026-12-22, "missing D20 icons like the normal flat roll has").
  disadvantage: { action: "attackerAdvantage", label: "KNAVERY.DefendRoll.AttackerAdvantage", icon: "fas fa-dice-d20" },
  normal: { action: "normal", label: "KNAVERY.Roll.Straight", icon: "fas fa-dice-d20" },
  advantage: { action: "attackerDisadvantage", label: "KNAVERY.DefendRoll.AttackerDisadvantage", icon: "fas fa-dice-d20" },
};

/**
 * Attacker has Advantage | Straight Roll | Attacker has Disadvantage (the user's order), each calling `read(edge)`'s
 * callback with the defender's edge; with `lockEdge` (a GM's request) only that one. Only Straight Roll submits, as in
 * rolls.js edgeButtons: Enter in a field submits through the first submit button.
 */
const defendButtons = (read, lockEdge = null) => (lockEdge ? [lockEdge] : ["disadvantage", "normal", "advantage"])
  .map((edge) => ({ ...DEFEND_BUTTONS[edge], callback: read(edge), ...(lockEdge || edge === "normal" ? { default: true } : { type: "button" }) }));

/** Each button's tooltip says what it does to the knave's roll, by the GM's paradigm (±5, or two d20s). */
const defendTips = (root) => {
  const twoD20 = rule("advantage-mode") === "2d20";
  const tips = {
    attackerAdvantage: twoD20 ? "KNAVERY.DefendRoll.TipAttackerAdv2d20" : "KNAVERY.DefendRoll.TipAttackerAdvRaw",
    normal: "KNAVERY.Roll.TipStraight",
    attackerDisadvantage: twoD20 ? "KNAVERY.DefendRoll.TipAttackerDis2d20" : "KNAVERY.DefendRoll.TipAttackerDisRaw",
  };
  for (const [action, key] of Object.entries(tips)) {
    const button = root?.querySelector(`footer button[data-action="${action}"]`);
    if (button) button.dataset.tooltip = F(key, { n: ADVANTAGE_BONUS });
  }
};

/** The card's and the Requests log's edge, in the attacker's words, from the defender's edge ("" for a straight roll). */
export const attackerEdgeLabel = (edge) => ({
  disadvantage: L("KNAVERY.DefendRoll.EdgeAttackerAdvantage"), advantage: L("KNAVERY.DefendRoll.EdgeAttackerDisadvantage"),
})[edge] ?? "";

/** "Melee STR +2": a way of attacking as the Attack window writes it. */
const wayText = (mode, ability, bonus) => F("KNAVERY.AttackWay", {
  kind: L(mode === "ranged" ? "KNAVERY.Ranged" : "KNAVERY.Melee"), ability: L(`KNAVERY.AbilityShort.${ability}`), bonus: signed(bonus),
});

/**
 * An attacker's attacks, as the window lists them: its equipped weapons (the Attack window's rows: name, damage with
 * a weapon's Damage, the way it attacks with its To hit), Improvised for a character, then Another attack (its damage
 * typed in; its STR, or for a ranged attack the ability a ranged weapon rolls, offered as a pair when they differ).
 * `extra`: one of its weapons a GM's request names, listed first when it is not equipped (an NPC's attacks column
 * attacks with any). Each row: {id, name, item, damage, bonus: {melee, ranged}, mode, both, tag, ...}.
 */
const attacksOf = (attacker, extra = null) => {
  const bonusFor = (w, mode) => attacker.abilityBonus(abilityFor(w, mode)) + weaponMod(w).hit;
  const rowFor = (w, extra = {}) => {
    const shown = attackRow(attacker, w);
    const bonus = { melee: bonusFor(w, "melee"), ranged: bonusFor(w, "ranged") };
    const both = w.system.attackType === "both";
    const mode = attackModeOf(w);
    return {
      id: w.id, name: w.name, item: w.uuid ? w : null, damage: w.system.damage, damageText: shown.damage, range: shown.range,
      broken: !!shown.broken, bonus, mode, both,
      tag: both ? `${shown.both.melee} · ${shown.both.ranged}` : F("KNAVERY.AttackWay", { kind: shown.kind, ability: shown.ability, bonus: shown.bonus }),
      melee: both ? shown.both.melee : "", ranged: both ? shown.both.ranged : "",
      ...extra,
    };
  };
  // A weapon swung in one hand or two (user, 2026-12-23: the Longsword; weapons.js) is two attacks here: its own, then
  // "Longsword, one hand" with its one-handed damage, in melee (the row's id is the weapon's with GRIP_ONE after it).
  const rowsOf = (w) => {
    const main = rowFor(w);
    const one = oneHandDamage(w);
    if (!one) return [main];
    return [main, {
      ...main, id: `${w.id}${GRIP_ONE}`, name: F("KNAVERY.Grip.Named", { weapon: w.name }), damage: one, damageText: damageText(w, "one"),
      mode: "melee", both: false, grip: "one", tag: wayText("melee", abilityFor(w, "melee"), main.bonus.melee), melee: "", ranged: "",
    }];
  };
  const rows = attacker.items.filter((i) => i.type === "weapon" && i.system.equipped).sort((a, b) => a.sort - b.sort)
    .flatMap((w) => rowsOf(w));
  if (extra?.type === "weapon" && extra.parent === attacker && !rows.some((r) => r.id === extra.id)) rows.unshift(...rowsOf(extra));
  if (attacker.type === "character") rows.push(rowFor(improvisedWeapon(), { improvised: true, hint: L("KNAVERY.ImprovisedHint") }));
  // Another attack: a bite, a gaze, a stat block's line with no weapon item.
  // Its ranged line rolls what a ranged weapon rolls: WIS, or DEX under the Homebrew rule, for every attacker (user,
  // 2026-12-20, "Everyone"); a monster that rolls its level adds the level either way.
  const ability = { melee: "STR", ranged: rangedAbility() };
  const bonus = { melee: attacker.abilityBonus(ability.melee), ranged: attacker.abilityBonus(ability.ranged) };
  const both = bonus.melee !== bonus.ranged;
  rows.push({
    id: OTHER_ID, name: L("KNAVERY.DefendRoll.OtherAttack"), item: null, damage: null, damageText: "", range: "", broken: false,
    bonus, mode: "melee", both, other: true, hint: L("KNAVERY.DefendRoll.OtherHint"),
    tag: both ? `${wayText("melee", ability.melee, bonus.melee)} · ${wayText("ranged", ability.ranged, bonus.ranged)}` : wayText("melee", ability.melee, bonus.melee),
    melee: wayText("melee", ability.melee, bonus.melee), ranged: wayText("ranged", ability.ranged, bonus.ranged),
  });
  return rows;
};

/**
 * The attacker's name for the card, which every player may read: a player's own reading (`tokenName`); for the GM, the
 * name only while every player's nameplate shows it, else "Unknown creature" (a GM rolling for an absent player must
 * not post the name they hid). The GM's own window still lists the real names.
 */
export const cardName = (t) => {
  if (!game.user.isGM) return tokenName(t);
  const M = CONST.TOKEN_DISPLAY_MODES;
  const mode = t.document.displayName;
  const open = t.document.disposition !== CONST.TOKEN_DISPOSITIONS.SECRET && (mode === M.ALWAYS || mode === M.HOVER);
  return open ? t.document.name : L("KNAVERY.Roll.UnknownTarget");
};

/**
 * An attacker's name as a GM's request sends it to the table (its chat card, the player's fallback): `cardName`, and
 * "Unknown creature" for a token the GM keeps hidden; with no token, the name only while its prototype's nameplate shows
 * it to everyone.
 */
export const requestName = (t, actor = t?.actor) => {
  if (t) return t.document.hidden ? L("KNAVERY.Roll.UnknownTarget") : cardName(t);
  const M = CONST.TOKEN_DISPLAY_MODES;
  const proto = actor?.prototypeToken;
  const open = proto?.disposition !== CONST.TOKEN_DISPOSITIONS.SECRET && [M.ALWAYS, M.HOVER].includes(proto?.displayName);
  return open ? actor.name : L("KNAVERY.Roll.UnknownTarget");
};

/**
 * What a GM's request says of its attacker (gm-dashboard.js requestDefend): its token on its scene, the attack and the
 * way, and for a player whose canvas lacks the token (another scene, deleted) the name, bonus and damage the window falls
 * back to under Not on the map. `token` a placeable or null; `weapon` one of the attacker's weapons, else its first attack;
 * `grip` "one" for a weapon swung in one hand (its one-handed row).
 */
export const defendSpec = (attacker, { token = null, weapon = null, mode = null, grip = "two" } = {}) => {
  const rows = attacksOf(attacker, weapon);
  // The grip the GM chose (rolls.js letThemDefend): a weapon swung in one hand is its one-handed row.
  // A ternary, never `a && b ?? c`: a two-handed grip gave `false`, which ?? keeps (the fleet, 2026-12-23).
  const oneRow = weapon && grip === "one" ? rows.find((r) => r.id === `${weapon.id}${GRIP_ONE}`) : null;
  const row = oneRow ?? (weapon ? rows.find((r) => r.id === weapon.id) : null) ?? rows[0];
  const way = row.both ? (mode === "ranged" ? "ranged" : "melee") : row.mode;
  return {
    attackerId: token?.id ?? "", sceneId: token?.document.parent?.id ?? "",
    attackId: row.id, mode: way, otherDamage: "",
    // The damage with a weapon's Damage modifier in it: off the token's canvas the window has no weapon to read it from.
    fallback: {
      name: requestName(token, attacker), attack: row.other ? "" : row.name, bonus: row.bonus[way],
      damage: row.damage ? withDamageMod(normalizeDice(row.damage), weaponMod(row.item).damage) : "",
    },
  };
};

/** A request as the socket brought it, every field checked (only a GM sends one; gm-dashboard.js checks the sender). */
const cleanRequest = (r) => ({
  requestId: String(r.requestId ?? "").slice(0, 32),
  sceneId: String(r.sceneId ?? ""),
  attackerId: String(r.attackerId ?? ""),
  attackId: r.attackId ? String(r.attackId) : null,
  mode: ["melee", "ranged"].includes(r.mode) ? r.mode : null,
  otherDamage: String(r.otherDamage ?? "").slice(0, 100),
  fallback: {
    name: String(r.fallback?.name ?? "").slice(0, 100), attack: String(r.fallback?.attack ?? "").slice(0, 100),
    bonus: Math.trunc(Number(r.fallback?.bonus)) || 0,
    damage: String(r.fallback?.damage ?? "").slice(0, 100),
  },
  edge: ["disadvantage", "normal", "advantage"].includes(r.edge) ? r.edge : null,
  modifier: Math.trunc(Number(r.modifier)) || 0,
  rollDamage: typeof r.rollDamage === "boolean" ? r.rollDamage : null,
  ideal: r.ideal === true,
  reason: String(r.reason ?? "").slice(0, 300),
  lock: r.lock === true,
});

/** The request's attacker on this user's canvas: its token, when the scene shown is the request's and it may attack. */
const requestToken = (defender, request) => {
  if (!request.attackerId || canvas.scene?.id !== request.sceneId) return null;
  const token = canvas.tokens?.get(request.attackerId);
  return token?.actor && mayAttack(defender)(token) ? token : null;
};

/**
 * The window's (or a macro's) choice made concrete: the attacker's name as the table may read it (`cardName`, so a
 * name the GM hid reads "Unknown creature" on the card and in its flags too), its attack, damage and bonus.
 * Null when the token is gone or may not attack.
 */
const resolveChoice = (defender, choice) => {
  if (!choice.attackerId || choice.attackerId === MANUAL) {
    const m = choice.manual ?? {};
    return {
      attacker: String(m.name ?? "").trim() || L("KNAVERY.DefendRoll.NameDefault"), attackerUuid: null, tokenId: null,
      // A GM's request names the attack too (defendSpec); a typed-in attacker has none.
      attack: String(m.attack ?? "").trim() || null, attackId: null, item: null, damage: String(m.damage ?? "").trim(),
      // A GM's locked request brings the attacker's own bonus, which may be below 0; a level typed in may not.
      bonus: Number.isFinite(m.bonus) ? Math.trunc(m.bonus) : Math.max(0, Math.trunc(Number(m.level)) || 0), mode: null, both: false,
    };
  }
  const token = canvas.tokens?.get(choice.attackerId);
  if (!token?.actor || !mayAttack(defender)(token)) return null;
  const rows = attacksOf(token.actor, token.actor.items.get(attackItemId(choice.attackId)));
  const row = rows.find((r) => r.id === choice.attackId) ?? rows[0];
  const mode = row.both ? (choice.mode === "ranged" ? "ranged" : "melee") : row.mode;
  return {
    // A token the GM hid (reached only through a GM's request) reads "Unknown creature", whoever rolls.
    attacker: requestName(token), attackerUuid: token.actor.uuid, tokenId: token.id,
    attack: row.name, attackId: row.id, item: row.item, damage: row.other ? String(choice.otherDamage ?? "").trim() : row.damage,
    bonus: row.bonus[mode], mode, both: row.both,
  };
};

/* -------------------------------------------- */
/*  The window                                   */
/* -------------------------------------------- */

/**
 * The rail's Defend: one window to choose the attacker and its attack, then the edge; the card follows. Only a
 * character's owner (or the GM) defends, while the GM's switch is on.
 * @param {Actor} actor
 * @param {object} [preset]  for macros and probes; with `edge` given no window opens:
 *   {attackerId (a token id, or MANUAL), manual: {name, level, damage}, attackId (an item id, rolls.js IMPROVISED_ID
 *   or OTHER_ID), mode, otherDamage, edge, modifier, rollDamage, ideal, rollWith (an ability key for a reversed
 *   opposed check), abilityLevel (its level then, for a listed attacker)}
 *   or a GM's request, `{request}` (gm-dashboard.js requestDefend): the window opens on its attacker, attack, edge and
 *   modifier, locked to them when it came from an Attack window, and its card answers the request.
 * @returns {Promise<object|null>}
 */
export const openDefend = async (actor, preset = null) => {
  if (!actor?.isOwner || actor.type !== "character") return null;
  if (!defendRolls()) {
    ui.notifications.warn("KNAVERY.Notify.DefendOff", { localize: true });
    return null;
  }
  const quality = usesQuality();
  const request = preset?.request ? cleanRequest(preset.request) : null;
  let list = visibleTargets(actor, mayAttack(actor)) ?? [];
  let chosen;
  if (request) {
    // The GM's attacker, listed even when this user cannot see its token (the GM sent it on purpose), under the name
    // its nameplate shows them; off their canvas, Not on the map with the request's name, bonus and damage.
    const token = requestToken(actor, request);
    if (token && !list.some((e) => e.id === token.id)) {
      list = [...list, { id: token.id, name: token.document.hidden ? L("KNAVERY.Roll.UnknownTarget") : tokenName(token), pc: false, selected: false }];
    }
    if (token) chosen = token.id;
    else chosen = request.attackerId || request.lock ? MANUAL : defaultAttacker(actor, list);
  } else chosen = defaultAttacker(actor, list);
  let choice;
  if (preset?.edge) {
    choice = {
      attackerId: chosen, modifier: 0, rollDamage: game.settings.get(SETTINGS_NS, "roll-damage-default"), ideal: false, ...preset,
    };
  } else {
    choice = await promptDefend(actor, { list, chosen, quality, request });
  }
  if (!choice) return null;
  let picked = resolveChoice(actor, choice);
  // The attacker gone while the window was open (deleted, dead, another scene shown): a GM's request falls back to its
  // own numbers, under Not on the map; otherwise the user is told.
  if (!picked && request?.fallback.name) picked = resolveChoice(actor, { ...choice, attackerId: MANUAL, manual: { ...request.fallback } });
  if (!picked) {
    ui.notifications.warn("KNAVERY.DefendRoll.RequestGone", { localize: true });
    return null;
  }
  // An ability picked in the Roll with box (user, 2026-12-22): a reversed opposed check, not an attack. The creature's
  // side is its level (the window's editable field; Not on the map keeps the level typed there), and there is no
  // attack, damage, way, maneuver or natural to speak of.
  const ability = ABILITIES.includes(choice.rollWith) ? choice.rollWith : null;
  if (ability) {
    const level = picked.tokenId ? Math.max(0, Math.trunc(Number(choice.abilityLevel)) || 0) : picked.bonus;
    picked = { ...picked, ability, attack: null, attackId: null, item: null, damage: "", mode: null, both: false, bonus: level };
  }
  return defendWith(actor, picked, { ...choice, requestId: request?.requestId || null, reason: request?.reason ?? "" });
};

/** The Defend window itself. Resolves to the choice, or null when closed. */
const promptDefend = async (actor, { list, chosen, quality, request = null }) => {
  const ac = actor.system.ac;
  const pc = list.find((e) => e.id === chosen)?.pc ?? false;
  // A request from an Attack window keeps its attacker, attack and way: the player only rolls.
  const lock = !!request?.lock;
  const hidePcsBox = !lock && list.some((e) => e.pc);
  // Not on the map from a request: the GM's name, the attacker's bonus standing for its level, and its damage.
  const fallback = request && chosen === MANUAL && request.fallback.name ? request.fallback : null;
  const content = await foundry.applications.handlebars.renderTemplate(`${SYS_PATH}/templates/dialog/defend-prompt.html`, {
    idp: foundry.utils.randomID(), // ids unique to this window
    reason: request?.reason ?? "",
    lockedEdge: request?.edge
      ? F("KNAVERY.Roll.EdgeSetByGm", { edge: attackerEdgeLabel(request.edge) || L("KNAVERY.Roll.Straight") }) : "",
    lock,
    yourRoll: F(quality ? "KNAVERY.DefendRoll.YourRoll1e" : "KNAVERY.DefendRoll.YourRoll", { ac, bonus: signed(defendBonus(ac, quality)) }),
    // Defend with: Armor, or an ability for a reversed opposed check (a grapple, a shove; user, 2026-12-22),
    // each option carrying the knave's own bonus ("Strength +2"; user, 2026-12-22).
    abilities: ABILITIES.map((k) => ({ key: k, label: `${L(`KNAVERY.Ability.${k}`)} ${signed(actor.abilityBonus(k))}` })),
    attackers: list.map((e) => ({ ...e, selected: e.id === chosen })),
    manualId: MANUAL,
    manualSelected: chosen === MANUAL,
    manualName: fallback?.name ?? L("KNAVERY.DefendRoll.NameDefault"),
    manualLevel: fallback ? Math.max(0, fallback.bonus) : 1,
    manualDamage: fallback ? fallback.damage : "d6",
    otherDamage: request?.otherDamage || "d6",
    hidePcsBox,
    // An attacker chosen on purpose (the user's target, the last faced) stays in the list, as in the Attack window.
    hidePcs: hidePcsBox && !pc,
    modifier: request?.modifier ?? 0,
    rollDamage: request?.rollDamage ?? game.settings.get(SETTINGS_NS, "roll-damage-default"),
    ideal: !!request?.ideal,
    quality,
  });
  // Each attacker's attacks, built when it is chosen (and kept for the window), so the lists never mix. The request's
  // attacker lists the weapon it names even when it is not equipped.
  const cache = new Map();
  const rowsFor = (id) => {
    if (!cache.has(id)) {
      const token = canvas.tokens?.get(id);
      const extra = request && id === request.attackerId ? token?.actor?.items.get(attackItemId(request.attackId)) : null;
      cache.set(id, token?.actor ? attacksOf(token.actor, extra) : []);
    }
    return cache.get(id);
  };
  const read = (edge) => (_event, button) => {
    const form = button.form;
    const f = form.elements;
    const attackerId = f.attacker?.value || MANUAL;
    return {
      edge,
      attackerId,
      attackId: form.querySelector('.kn-defend-attack-list input[name="defendAttack"]:checked')?.value ?? null,
      mode: form.querySelector('.kn-defend-mode input[name="defendMode"]:checked')?.value ?? null,
      otherDamage: f.otherDamage?.value ?? "",
      // A locked request's attacker off this canvas keeps the GM's numbers, its bonus below 0 included.
      manual: lock && fallback && attackerId === MANUAL ? { ...fallback }
        : { name: f.manualName?.value ?? "", level: f.manualLevel?.value ?? 0, damage: f.manualDamage?.value ?? "" },
      modifier: Number(f.modifier?.value) || 0,
      rollDamage: !!f.rollDamage?.checked,
      ideal: quality && !!f.ideal?.checked,
      rollWith: ABILITIES.includes(f.rollWith?.value) ? f.rollWith.value : null,
      abilityLevel: Math.max(0, Math.trunc(Number(f.abilityLevel?.value)) || 0),
    };
  };
  return DialogV2.wait({
    window: { title: F("KNAVERY.DefendRoll.WindowTitle", { name: actor.name }), icon: "fas fa-shield-halved" },
    classes: ["knavery", "knavery-roll-prompt", "knavery-defend-prompt"],
    // Beside the knave's sheet, not over it (user, 2026-12-23).
    position: besideSheet(actor, 440),
    content,
    render: (_event, dialog) => {
      const root = dialog.element;
      const form = root.querySelector("form") ?? root;
      defendTips(root);
      const select = form.querySelector('select[name="attacker"]');
      const box = form.querySelector('input[name="hidePcs"]');
      const attacks = form.querySelector(".kn-defend-attacks");
      const listEl = form.querySelector(".kn-defend-attack-list");
      const other = form.querySelector(".kn-defend-other");
      const manual = form.querySelector(".kn-defend-manual");
      const modeBox = form.querySelector(".kn-defend-mode");
      const beatLine = form.querySelector(".kn-defend-beat");
      const withSel = form.querySelector('select[name="rollWith"]');
      const levelGroup = form.querySelector(".kn-defend-level");
      const levelInput = form.elements.abilityLevel;
      const dmgGroup = form.elements.rollDamage?.closest(".form-group");
      const idealGroup = form.querySelector(".ideal-group");
      const youLine = root.querySelector(".kn-defend-you");
      const youHtml = youLine?.innerHTML ?? "";
      const abilityMode = () => !!withSel && ABILITIES.includes(withSel.value);
      if (!select || !listEl) return;
      // A hidden player character chosen falls back to the first attacker still listed, else Not on the map.
      bindHidePcs(select, box, (s) => [...s.options].find((o) => !o.disabled)?.value ?? MANUAL);
      // A request's attack (and way) starts chosen while its attacker is; locked, nothing else is offered.
      const asked = (id) => !!request && select.value === request.attackerId && id === request.attackId;
      if (lock) {
        select.disabled = true;
        // A locked request (from an Attack window) is the attack as the GM sent it: Armor only.
        if (withSel) withSel.disabled = true;
        // The GM's numbers from the Attack window: its modifier (turned round) and, under Knave 1e, the ideal weapon.
        for (const el of form.querySelectorAll('[name="otherDamage"], [name="modifier"], .kn-defend-manual input')) el.readOnly = true;
        const ideal = form.querySelector('input[name="ideal"]');
        if (ideal) ideal.disabled = true;
      }
      const chosenRow = () => {
        const rows = rowsFor(select.value);
        const id = listEl.querySelector('input[name="defendAttack"]:checked')?.value;
        return rows.find((r) => r.id === id) ?? rows[0] ?? null;
      };
      // The live line, each book's own number (user, 2026-12-22): Knave 2e p7's "Roll 13 or more and the attack
      // misses." (the target number, 11 + bonus), Knave 1e p4's "Beat 12 and the attack misses." (the defense).
      const quality1e = usesQuality();
      if (beatLine) beatLine.dataset.tooltip = quality1e ? "KNAVERY.DefendRoll.BeatTip" : "KNAVERY.DefendRoll.TargetTip";
      const update = () => {
        let bonus;
        if (abilityMode() && select.value !== MANUAL) {
          // A reversed opposed check: the creature's level, prefilled by fill(), stands for its bonus.
          bonus = Math.max(0, Math.trunc(Number(levelInput?.value)) || 0);
        } else if (select.value === MANUAL) {
          bonus = lock && fallback ? fallback.bonus : Math.max(0, Math.trunc(Number(form.elements.manualLevel?.value)) || 0);
        } else {
          const row = chosenRow();
          const mode = row?.both ? (modeBox.querySelector('input[name="defendMode"]:checked')?.value === "ranged" ? "ranged" : "melee") : row?.mode;
          bonus = row ? row.bonus[mode] : 0;
          if (other) other.hidden = !row?.other;
        }
        if (beatLine) {
          beatLine.textContent = quality1e
            ? F("KNAVERY.DefendRoll.Beat", { target: CHECK_BASE - 1 + bonus })
            : F("KNAVERY.DefendRoll.Target", { target: CHECK_BASE + bonus });
        }
        // Each button's live number (user, 2026-12-22): under ±5 the attacker's edge moves the TARGET,
        // so each button names its own; under 2d20 the target holds and the dice change instead.
        const subFor = (defenderEdge) => (quality1e
          ? F("KNAVERY.DefendRoll.SubBeat", { n: CHECK_BASE - 1 + bonus + defendEdgeShift(defenderEdge) })
          : F("KNAVERY.DefendRoll.SubTarget", { n: CHECK_BASE + bonus + defendEdgeShift(defenderEdge) }));
        edgeSubs(root, rule("advantage-mode") === "2d20"
          ? {
            attackerAdvantage: L("KNAVERY.DefendRoll.Sub2d20Low"),
            normal: L("KNAVERY.DefendRoll.Sub2d20One"),
            attackerDisadvantage: L("KNAVERY.DefendRoll.Sub2d20High"),
          }
          : { attackerAdvantage: subFor("disadvantage"), normal: subFor("normal"), attackerDisadvantage: subFor("advantage") });
      };
      // Armor, or an ability (a grapple, a shove): an ability needs no attack, way, damage or ideal weapon.
      const syncWith = () => {
        const ability = abilityMode() ? withSel.value : null;
        if (youLine) {
          youLine.innerHTML = ability
            ? `<i class="fas fa-shield-halved"></i> ${esc(F("KNAVERY.DefendRoll.YourRollAbility", { bonus: signed(actor.abilityBonus(ability)), ability: L(`KNAVERY.Ability.${ability}`) }))}`
            : youHtml;
        }
        if (dmgGroup) dmgGroup.hidden = !!ability;
        if (idealGroup) idealGroup.hidden = !!ability;
        if (ability) modeBox.hidden = true;
        if (beatLine) {
          if (ability) {
            delete beatLine.dataset.tooltip;
            beatLine.dataset.tooltipText = F(quality1e ? "KNAVERY.DefendRoll.CheckTip1e" : "KNAVERY.DefendRoll.CheckTip", { ability: L(`KNAVERY.Ability.${ability}`) });
          } else {
            delete beatLine.dataset.tooltipText;
            beatLine.dataset.tooltip = quality1e ? "KNAVERY.DefendRoll.BeatTip" : "KNAVERY.DefendRoll.TargetTip";
          }
        }
        update();
      };
      // A "Melee or ranged" attack shows the pair, its labels from the row, starting on Melee.
      const syncMode = () => {
        const row = select.value === MANUAL ? null : chosenRow();
        modeBox.hidden = !row?.both;
        if (!row?.both) return;
        modeBox.querySelector(".kn-mode-melee").textContent = row.melee;
        modeBox.querySelector(".kn-mode-ranged").textContent = row.ranged;
        const start = modeBox.querySelector(`input[value="${asked(row.id) && request.mode === "ranged" ? "ranged" : "melee"}"]`);
        if (start) start.checked = true;
        for (const input of modeBox.querySelectorAll("input")) input.disabled = lock;
      };
      const rowEl = (r, checked) => {
        const label = document.createElement("label");
        label.className = `kn-attack-weapon${r.broken ? " broken" : ""}${r.improvised ? " improvised" : ""}${r.other ? " kn-defend-other-row" : ""}`;
        if (r.hint) label.dataset.tooltipText = r.hint;
        const input = Object.assign(document.createElement("input"), { type: "radio", name: "defendAttack", value: r.id, checked, disabled: lock });
        const tag = (text, cls = "") => Object.assign(document.createElement("span"), { className: `knavery-item-tag${cls}`, textContent: text });
        label.append(input, " ", Object.assign(document.createElement("strong"), { textContent: r.name }), " ", tag(r.tag));
        if (r.damageText) label.append(" ", tag(r.damageText));
        if (r.range) label.append(" ", tag(r.range));
        if (r.broken) label.append(" ", tag(L("KNAVERY.Broken"), " broken-tag"));
        return label;
      };
      const fill = () => {
        const isManual = select.value === MANUAL;
        const ability = abilityMode();
        manual.hidden = !isManual;
        attacks.hidden = isManual || ability;
        if (levelGroup) levelGroup.hidden = !ability || isManual;
        // The chosen attacker's level prefills the check's difficulty side (user, 2026-12-22: always its level), editable.
        if (levelInput && !isManual) {
          const lvl = Number(canvas.tokens?.get(select.value)?.actor?.system.level);
          levelInput.value = Number.isFinite(lvl) ? Math.max(0, Math.trunc(lvl)) : 1;
        }
        listEl.replaceChildren();
        if (!isManual) {
          const rows = rowsFor(select.value);
          const last = lastAttack.get(select.value);
          const start = rows.find((r) => asked(r.id))?.id ?? (rows.some((r) => r.id === last) ? last : rows[0]?.id);
          for (const r of rows) if (!lock || r.id === start) listEl.append(rowEl(r, r.id === start));
        }
        syncMode();
        syncWith();
      };
      select.addEventListener("change", fill);
      box?.addEventListener("change", fill);
      withSel?.addEventListener("change", fill);
      listEl.addEventListener("change", () => { syncMode(); syncWith(); });
      modeBox.addEventListener("change", update);
      form.elements.manualLevel?.addEventListener("input", update);
      levelInput?.addEventListener("input", update);
      fill();
    },
    buttons: defendButtons(read, request?.edge ?? null),
    rejectClose: false,
  });
};

/* -------------------------------------------- */
/*  The roll and its card                        */
/* -------------------------------------------- */

/** Roll a defense whose attacker and edge are chosen: the card, its notes and buttons, and the damage on a hit. */
const defendWith = async (actor, picked, choice) => {
  // The GM may have switched it off while the window was open.
  if (!defendRolls()) {
    ui.notifications.warn("KNAVERY.Notify.DefendOff", { localize: true });
    return null;
  }
  const quality = usesQuality();
  const ac = actor.system.ac;
  // An ability in place of the armor (user, 2026-12-22): a reversed opposed check. No naturals, no maneuver, no damage.
  const ability = picked.ability ?? null;
  const myBonus = ability ? actor.abilityBonus(ability) : defendBonus(ac, quality);
  // Under ±5 the knave's roll stays d20 + armor (+ any modifier): the attacker's edge moves the number instead
  // (defendEdgeShift). Under 2d20 the edge stays in the dice.
  const edgeShift = defendEdgeShift(choice.edge);
  const formula = d20Formula(myBonus, edgeShift ? "normal" : choice.edge, Number(choice.modifier) || 0);
  const roll = await new Roll(formula).evaluate();
  const natural = naturalOf(roll);
  const out = defendOutcome(roll.total, { ac, attackerBonus: picked.bonus, quality, edgeShift, myBonus, check: !!ability });
  const hit = !out.success;
  const weapon = picked.item;
  // A natural attack, a claw or a bite, has nothing to wear or break (natural.js; user, 2026-12-20).
  const breakable = !!weapon && !isNatural(weapon) && !ability;
  // Knave 1e (p5): the defender's natural 1 is the attacker's critical hit; its natural 20 wears the attacker's weapon.
  const crit = quality && natural === 1 && hit && !ability;
  const ideal = quality && !!choice.ideal && !ability;
  const wear = quality && natural === 20 && breakable;
  // Knave 2e, the user's house ruling: a natural 20 is the attacker's unmodified 1, so its weapon breaks.
  const breaks = !quality && natural === 20 && breakable && game.settings.get(SETTINGS_NS, "weapon-breaks-on-1") === true;
  const natural20 = natural === 20 && !wear && !breaks && !ability;
  // The flags keep the base formula: the dice a critical hit or the ideal weapon add, and a weapon's Damage, are added
  // once, here or by rollDamage (Roll its damage).
  const base = normalizeDice(picked.damage);
  const rollable = isRollable(base);
  const damageMod = weaponMod(weapon).damage;
  const rolls = [roll];
  let damage = null;
  if (hit && choice.rollDamage && rollable) {
    const f = crit && ideal ? addDie(addDie(base)) : (crit || ideal ? addDie(base) : base);
    const dmgRoll = await new Roll(withDamageMod(f, damageMod)).evaluate();
    rolls.push(dmgRoll);
    damage = { total: dmgRoll.total, html: await dmgRoll.render() };
  }
  if (picked.tokenId) {
    lastAttacker.set(actor.id, picked.tokenId);
    lastAttack.set(picked.tokenId, picked.attackId);
  }
  const modeLabel = picked.both ? L(picked.mode === "ranged" ? "KNAVERY.Ranged" : "KNAVERY.Melee") : null;
  const title = ability ? F("KNAVERY.DefendRoll.TitleAbility", { attacker: picked.attacker, ability: L(`KNAVERY.AbilityShort.${ability}`) })
    : !picked.attack ? F("KNAVERY.DefendRoll.TitleOnly", { attacker: picked.attacker })
      : (modeLabel ? F("KNAVERY.DefendRoll.TitleMode", { attacker: picked.attacker, attack: picked.attack, mode: modeLabel })
        : F("KNAVERY.DefendRoll.Title", { attacker: picked.attacker, attack: picked.attack }));
  const damageLabel = picked.attack ? F("KNAVERY.DefendRoll.DamageName", { attacker: picked.attacker, attack: picked.attack }) : picked.attacker;
  const defenderUuid = actor.token?.uuid ?? actor.uuid;
  const content = await renderCard({
    kind: "defend",
    title,
    reason: choice.reason ?? "",
    // In the attacker's words, as the buttons were (user, 2026-12-20).
    edge: attackerEdgeLabel(choice.edge),
    rollHtml: await roll.render(),
    success: out.success,
    resultLabel: ability ? L(out.success ? "KNAVERY.DefendRoll.CheckWins" : "KNAVERY.DefendRoll.CheckLoses")
      : L(out.success ? "KNAVERY.DefendRoll.Misses" : "KNAVERY.DefendRoll.Hits"),
    resultTip: (ability
      ? F(quality ? "KNAVERY.DefendRoll.CheckTip1e" : "KNAVERY.DefendRoll.CheckTip", { ability: L(`KNAVERY.Ability.${ability}`) })
      : L(quality ? "KNAVERY.DefendRoll.ResultTip1e" : "KNAVERY.DefendRoll.ResultTip"))
      + (edgeShift ? ` ${F(edgeShift > 0 ? "KNAVERY.DefendRoll.TargetRaised" : "KNAVERY.DefendRoll.TargetLowered", { n: Math.abs(edgeShift) })}` : ""),
    // The total against each book's own number (user, 2026-12-22): Knave 2e p7's target number, "15 beats 8",
    // "13 meets 13", "17 falls short of 18"; Knave 1e p4's defense, "13 beats 12". The attacker's edge is already in
    // the number under ±5, never in the roll.
    beatLine: quality
      ? F(out.success ? "KNAVERY.DefendRoll.Beats" : "KNAVERY.DefendRoll.NotBeats", { total: roll.total, target: out.beat })
      : F(out.success ? (roll.total > out.target ? "KNAVERY.DefendRoll.Beats" : "KNAVERY.DefendRoll.Meets")
        : "KNAVERY.DefendRoll.Short", { total: roll.total, target: out.target }),
    crit,
    wear,
    breaks,
    natural20,
    maneuver: out.maneuver,
    // Why the maneuver: the mirrored attack total, named on the card (user, 2026-12-22).
    maneuverLine: out.maneuver ? F("KNAVERY.DefendRoll.Maneuver", { theirs: out.theirs }) : "",
    weaponUuid: weapon?.uuid ?? "",
    defenderUuid,
    damage,
    applyTargets: JSON.stringify([defenderUuid]),
    canRollDamage: hit && !damage && rollable,
  });
  await postRolls(actor, rolls, content, {
    defend: {
      attacker: picked.attacker, attackerUuid: picked.attackerUuid, attack: picked.attack, weaponUuid: weapon?.uuid ?? null,
      mode: picked.mode, ability, bonus: picked.bonus, beat: out.beat, target: out.target, edgeShift, theirs: out.theirs,
      total: roll.total, natural, success: out.success, crit, ideal,
      wear, breaks, maneuver: out.maneuver, damage: damage?.total ?? null, damageFormula: rollable ? base : null, damageMod,
      damageLabel, defenderUuid, requestId: choice.requestId ?? null,
    },
  });
  return { roll, ...out, natural, damage, picked };
};

/* -------------------------------------------- */
/*  The card's buttons                           */
/* -------------------------------------------- */

/** Weapon buttons being pressed in this tab, by weapon and card: one press at a time. */
const working = new Set();

/**
 * The weapon a defend card's button names, when this user may wear or break it from that card: a weapon they own (the
 * GM for a monster), carried by the card's attacker and no natural attack, on a card whose author owns its defender and
 * whose kept d20 is a natural 20 of the kind the button says. A forged card names nothing.
 */
const cardWeapon = (message, uuid, breaks) => {
  const f = message.getFlag(FLAG_SCOPE, "defend");
  if (!f || (breaks ? f.breaks !== true : f.wear !== true) || !uuid || uuid !== f.weaponUuid) return null;
  const weapon = fromUuidSync(uuid, { strict: false });
  if (weapon?.type !== "weapon" || !weapon.isOwner || !f.attackerUuid || weapon.parent?.uuid !== f.attackerUuid) return null;
  if (isNatural(weapon)) return null;
  const roll = message.rolls?.[0];
  if (!roll || naturalOf(roll) !== 20) return null;
  const defender = actorFromUuid(f.defenderUuid);
  if (!defender || !message.author || !defender.testUserPermission(message.author, "OWNER")) return null;
  return weapon;
};

/** Whether the card's wear or break needs doing no more: taken already, or the weapon broken (or at 0 quality). */
const weaponState = (weapon, message) => {
  if (wearTaken(weapon, message.id)) return "done";
  if (weapon.system.broken || (qualityOf(weapon)?.value ?? 1) <= 0) return "broken";
  return null;
};

/** A note to the weapon's owners and the GMs (whispered, so a name the GM hid stays hidden), speaking as its actor. */
const weaponNote = (weapon, text, icon) => {
  const actor = weapon.actor;
  const whisper = game.users.filter((u) => u.isGM || actor?.testUserPermission(u, "OWNER")).map((u) => u.id);
  return ChatMessage.create({
    speaker: actor ? speakerFor(actor) : undefined,
    whisper,
    content: `<div class="knavery-roll-card kind-wear"><p class="card-note"><i class="fas ${icon}"></i> ${esc(text)}</p></div>`,
  });
};

/** Roll its damage: the card's author or a GM, at the card's defender, from the card's own numbers. */
const rollDefendDamage = async (message) => {
  if (!(message.isAuthor || game.user.isGM)) return ui.notifications.warn("KNAVERY.Notify.NotYourDefend", { localize: true });
  const f = message.getFlag(FLAG_SCOPE, "defend");
  if (!f || f.success !== false || !f.damageFormula) return null;
  const defender = actorFromUuid(f.defenderUuid);
  if (!defender?.isOwner || !message.author || !defender.testUserPermission(message.author, "OWNER")) {
    return ui.notifications.warn("KNAVERY.Notify.NotYourDefend", { localize: true });
  }
  return rollDamage(defender, {
    formula: f.damageFormula, crit: f.crit === true, ideal: f.ideal === true, damageMod: Math.trunc(Number(f.damageMod)) || 0,
    label: String(f.damageLabel ?? ""), targets: [f.defenderUuid],
  });
};

/** Wire a defend card's own buttons (Roll its damage, Wear its weapon, Break its weapon). From renderChatMessageHTML. */
export const bindDefendCard = (message, html) => {
  const card = html.querySelector(".knavery-roll-card.kind-defend");
  if (!card) return;
  // damage.js has already taken the .card-apply box away from anyone but the author and the GMs.
  card.querySelector("[data-kn-defend-damage]")?.addEventListener("click", async (event) => {
    event.preventDefault();
    await rollDefendDamage(message);
  });
  for (const btn of card.querySelectorAll("[data-kn-wear-weapon], [data-kn-break-weapon]")) {
    const breaks = btn.hasAttribute("data-kn-break-weapon");
    const uuid = breaks ? btn.dataset.knBreakWeapon : btn.dataset.knWearWeapon;
    const weapon = cardWeapon(message, uuid, breaks);
    const box = btn.closest(".kn-defend-weapon") ?? btn;
    if (!weapon) { box.remove(); continue; }
    const state = weaponState(weapon, message);
    if (state) {
      btn.replaceWith(Object.assign(document.createElement("span"), {
        className: "kn-defend-done", textContent: L(state === "done" ? "KNAVERY.DefendRoll.WeaponDone" : "KNAVERY.Broken"),
      }));
      continue;
    }
    // The button names the weapon it acts on, read from the weapon itself.
    const label = btn.querySelector(".kn-defend-weapon-label");
    if (label) label.textContent = F(breaks ? "KNAVERY.DefendRoll.BreakWeaponNamed" : "KNAVERY.DefendRoll.WearWeaponNamed", { name: weapon.name });
    btn.addEventListener("click", async (event) => {
      event.preventDefault();
      const key = `${uuid}|${message.id}`;
      if (working.has(key)) return;
      working.add(key);
      btn.disabled = true;
      try {
        // Checked again now: another tab of this user, or another GM, may have pressed it meanwhile. Marked first, so a
        // press anywhere after this finds it taken; a weapon already broken is marked and left alone.
        const w = cardWeapon(message, uuid, breaks);
        if (w && !weaponState(w, message)) {
          await markWorn(w, message.id);
          if (breaks) {
            await w.update({ "system.broken": true }, { knNoLog: true });
            await weaponNote(w, F("KNAVERY.DefendRoll.WeaponBroke", { name: w.name }), "fa-link-slash");
          } else {
            const worn = await wearItem(w, { post: false });
            if (worn) {
              await weaponNote(w, F(worn.destroyed ? "KNAVERY.Quality.Destroyed" : "KNAVERY.Quality.Worn", { name: w.name, value: worn.value, max: worn.max }),
                worn.destroyed ? "fa-link-slash" : "fa-shield-halved");
            }
          }
        } else if (w && !wearTaken(w, message.id)) await markWorn(w, message.id);
      } finally {
        working.delete(key);
      }
      ui.chat?.updateMessage?.(message);
    });
  }
};

