/**
 * Ranged weapons use up ammo (1.0.0, issue #2; user rulings 2026-12-12). Neither book says a shot spends anything:
 * this is a house rule of this system, behind the world setting "Ranged attacks use up ammo" (`ranged-ammo`, on by
 * default, in Configure Homebrew Rules, under this system's house rules). It sits outside the edition presets, so a world still reads as Knave 1e
 * or Knave 2e whichever way it is set (rules.js currentRules never reads it).
 *
 * A weapon names what it shoots in its Ammo field (`system.ammoType`): an ammo kind's key (config.js AMMO_KINDS:
 * "arrows", "sling-stones", "bolts"), or the name of the GM's own ammo ("Darts"). A stack feeds it by its kind flag
 * (keys.js isKind, which falls back to its name), or, for the GM's own ammo, by its name's key (a count after the
 * name, "Darts (10)", is allowed). A copy of a shipped weapon made before 1.0.0 has the field blank: its default is
 * worked out when read, from its key and the system pack it came from (`_stats.compendiumSource`, else every system
 * pack that ships that key, when they agree), never from its name and never written back.
 *
 * A character's ranged shot with a weapon that names ammo takes one from the knave's OWN top matching stack (sheet
 * order), after the roll, with knNoLog. A stack stays at 0 so its + can bring arrows back. With none at hand the shot
 * still goes, and the card says so: the GM rules. Melee, the improvised attack, a weapon naming no ammo and NPCs
 * spend nothing. Ammo on a mule or any other actor never counts. Only the actor's owner spends (rolls.js refuses
 * anyone else's attack before it rolls).
 */
import { AMMO_KINDS, FLAG_SCOPE, GEAR_1E_PACK, SYSTEM_ID } from "./config.js";
import { docKey, isKind, keyOf } from "./keys.js";
import { setting } from "./rules.js";
import { F, L } from "./i18n.js";

/** The system's gear packs, the only places a shipped weapon's default ammo is read from. */
const GEAR_PACKS = [`${SYSTEM_ID}.gear`, GEAR_1E_PACK];

/** Whether ranged attacks use up ammo in this world (the house switch; on before settings exist). */
export const ammoCounted = () => setting("ranged-ammo", true) !== false;

/** The system gear pack a world copy came from, by its compendium source; null when it does not say. */
const sourcePack = (weapon) => {
  const src = String(weapon?._stats?.compendiumSource ?? "");
  const m = /^Compendium\.([^.]+\.[^.]+)\.Item\./.exec(src);
  return m && GEAR_PACKS.includes(m[1]) ? m[1] : null;
};

/** What the shipped weapon of `key` shoots in these packs' indexes, when every pack that has it agrees; else "". */
const shippedAmmo = (key, packs) => {
  const found = new Set();
  for (const id of packs) {
    const entry = game.packs?.get(id)?.index?.find((e) => (!e.type || e.type === "weapon") && docKey(e) === key);
    if (entry) found.add(String(foundry.utils.getProperty(entry, "system.ammoType") ?? "").trim());
  }
  return found.size === 1 ? [...found][0] : "";
};

/**
 * What a weapon shoots, as its Ammo field says, else (a copy of a shipped weapon, its field blank) its pack's: an
 * ammo kind's key or the GM's own name; "" for none. Never the weapon's name: the 1e and 2e Slings share one.
 */
export const ammoOf = (weapon) => {
  if (weapon?.type !== "weapon") return "";
  const own = String(weapon.system?.ammoType ?? "").trim();
  if (own) return own;
  return shippedDefault(weapon);
};

/** The default a weapon reads while its field is blank: its shipped pack's ammo, or "". */
export const shippedDefault = (weapon) => {
  const key = docKey(weapon);
  if (!key) return "";
  const pack = sourcePack(weapon);
  return shippedAmmo(key, pack ? [pack] : GEAR_PACKS);
};

/** An ammo kind's key for what the field says (its key, or its name as the language file gives it), or null for the GM's own ammo. */
export const kindOf = (spec) => {
  const key = keyOf(spec);
  if (!key) return null;
  return AMMO_KINDS.find((k) => k === key || keyOf(L(`KNAVERY.Ammo.Kind.${k}`)) === key) ?? null;
};

/** The ammo's name to show: a kind's in the user's language, else as the GM typed it. */
export const ammoLabel = (spec) => {
  const kind = kindOf(spec);
  return kind ? L(`KNAVERY.Ammo.Kind.${kind}`) : String(spec ?? "").trim();
};

/** What the Ammo field stores for what was typed: a kind's key for its name in any form, else the GM's own text. */
export const ammoStored = (text) => {
  const typed = String(text ?? "").trim().slice(0, 60);
  return kindOf(typed) ?? typed;
};

/**
 * Whether an inventory item feeds a weapon that shoots `spec`: a plain item of that ammo kind (its flag, else its
 * name, keys.js), or, for the GM's own ammo, one whose key or name (with or without a count after it) has that key.
 */
export const isAmmoFor = (item, spec) => {
  if (item?.type !== "item") return false;
  const key = keyOf(spec);
  if (!key) return false;
  const kind = kindOf(spec);
  if (kind) return isKind(item, kind);
  const names = [item.name, item.flags?.babele?.originalName].filter(Boolean).map(keyOf);
  return item.flags?.[FLAG_SCOPE]?.kind === key || docKey(item) === key
    || names.some((n) => n === key || n.replace(/-\d+$/, "") === key);
};

/** The actor's OWN stacks of that ammo, in sheet order (empty ones too): never a mule's or anyone else's. */
export const ammoStacks = (actor, spec) => (spec ? (actor?.inventory ?? []).filter((i) => isAmmoFor(i, spec)) : []);

/** How many the stacks hold. */
const countOf = (stacks) => stacks.reduce((n, i) => n + Math.max(0, Number(i.system.quantity) || 0), 0);

/** Whether this attack counts ammo: the switch is on, a character shoots a ranged weapon that names some. */
export const tracksAmmo = (actor, weapon) => ammoCounted() && actor?.type === "character"
  // A "Melee or ranged" weapon ("both") never spends ammo: it is the thing thrown, and the GM rules (user, 2026-12-13).
  && weapon?.documentName === "Item" && weapon.type === "weapon" && weapon.system?.attackType === "ranged" && !!ammoOf(weapon);

/** What the Attack window shows on a ranged row: {n, label, none}, or null when the attack counts no ammo. */
export const ammoCount = (actor, weapon) => {
  if (!tracksAmmo(actor, weapon)) return null;
  const spec = ammoOf(weapon);
  const n = countOf(ammoStacks(actor, spec));
  return { n, label: ammoLabel(spec), none: n === 0 };
};

/**
 * After a shot: one from the actor's own top stack that has any (knNoLog; a stack left at 0 stays). Returns what the
 * card says, {name, left, label, none}: the stack shot from and how many are left in all, or `none` when there were
 * none to take. Null when the attack counts no ammo, or the user does not own the actor.
 */
export const spendAmmo = async (actor, weapon) => {
  if (!tracksAmmo(actor, weapon) || !actor.isOwner) return null;
  const spec = ammoOf(weapon);
  const label = ammoLabel(spec);
  const stacks = ammoStacks(actor, spec);
  const top = stacks.find((i) => (Number(i.system.quantity) || 0) > 0);
  if (!top) return { name: null, left: 0, label, none: true };
  await top.update({ "system.quantity": Math.max(0, (Number(top.system.quantity) || 0) - 1) }, { knNoLog: true });
  return { name: top.name, left: countOf(ammoStacks(actor, spec)), label, none: false };
};

/**
 * The Ammo field on a ranged weapon's sheet and in Create Item: the kinds to pick from and, while it is blank, what it
 * reads instead (a shipped weapon's default, or nothing).
 */
export const ammoField = (weapon = null) => {
  const stored = String(weapon?.system?.ammoType ?? "").trim();
  const fallback = weapon && !stored ? shippedDefault(weapon) : "";
  return {
    // The field shows a kind by its name in the user's language, never its key, and offers the names (review #4).
    value: stored ? ammoLabel(stored) : "",
    kinds: AMMO_KINDS.map((k) => ({ value: L(`KNAVERY.Ammo.Kind.${k}`) })),
    placeholder: fallback ? F("KNAVERY.Ammo.Default", { ammo: ammoLabel(fallback) }) : L("KNAVERY.Ammo.Placeholder"),
  };
};
