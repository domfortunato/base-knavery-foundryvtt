/**
 * The Homebrew Rules (user, 2026-12-13), the parts that are not plain switches (those are rules.js `dexAc`,
 * `dexRanged`, `weaponMods`, `rangedAbility`): DEX's armor points and a weapon's To hit and Damage modifiers.
 * Pure but for the switches read through rules.js.
 */
import { FLAG_SCOPE, MAX_ARMOR_POINTS } from "./config.js";
import { crossbowTwoSlots, failedCareer, weaponMods } from "./rules.js";
import { ammoOf, kindOf as ammoKind } from "./ammo.js";
import { damageFor } from "./weapons.js";

/**
 * The failed career (user, 2026-12-23, the Failed Career rule, an homage to Electric Bastionland): every knave's second
 * career, in the sheet's order, while the rule is on. Null for anyone else or with the rule off.
 */
export const failedCareerOf = (actor) => {
  if (actor?.type !== "character" || !failedCareer()) return null;
  return careersInOrder(actor)[1] ?? null;
};

/**
 * A character's careers in the sheet's order: by sort, then as made (an older knave's careers may all sort 0). A new
 * career sorts after the others and a swapped one keeps its place (character-generator.js `addCareer`,
 * `replaceCareer`), so Career 2 stays Career 2.
 */
export const careersInOrder = (actor) => (actor?.items ?? [])
  .filter((i) => i.type === "career")
  .map((c, i) => ({ c, i }))
  .sort((a, b) => ((a.c.sort ?? 0) - (b.c.sort ?? 0)) || (a.i - b.i))
  .map(({ c }) => c);

/**
 * An item the failed career gave, carried by the knave who failed at it (the user's answer: weightless only while
 * that knave carries it, and only while the rule is on). Given to anyone else it weighs again.
 */
export const isFailedCareerItem = (item) => {
  const actor = item?.parent;
  if (!actor || actor.documentName !== "Actor") return false;
  const from = item.getFlag?.(FLAG_SCOPE, "fromCareer");
  return !!from && failedCareerOf(actor)?.id === from;
};

/**
 * The career an item came from, while `actor` still has it (user, 2026-12-23: a career's item carries a badge with its
 * name). Null for anything else, or once the item has changed hands (the flag names a career of its first knave).
 */
export const careerOfItem = (actor, item) => {
  const from = item?.getFlag?.(FLAG_SCOPE, "fromCareer");
  const career = from ? actor?.items?.get(from) : null;
  return career?.type === "career" ? career : null;
};

/** DEX's armor points while no armor is worn: every point counts, at most the armor's own top (user's answer). */
export const dexArmorPoints = (dex) => Math.min(MAX_ARMOR_POINTS, Math.max(0, Math.trunc(Number(dex)) || 0));

/**
 * A weapon's modifiers, set by the GM on its item sheet: 0 and 0 while the rule is off (the numbers are kept for when
 * it comes back on), and for anything that is not a weapon. A relic weapon is a weapon whose Kind is Relic.
 * @returns {{hit: number, damage: number}}
 */
export const weaponMod = (weapon) => {
  if (!weaponMods() || weapon?.type !== "weapon") return { hit: 0, damage: 0 };
  const s = weapon.system ?? {};
  return { hit: Math.trunc(Number(s.hitMod)) || 0, damage: Math.trunc(Number(s.damageMod)) || 0 };
};

/** A signed modifier as the sheet and the card write it: "+2", "-1". */
export const signed = (n) => (n >= 0 ? `+${n}` : `${n}`);

/**
 * A damage formula with the weapon's modifier added once, after any doubled or added dice: "2d6 + 1". A minus never
 * takes the damage below 0 (this system's choice): "max(0, d4 - 2)".
 */
export const withDamageMod = (formula, n) => {
  if (!n) return formula;
  return n > 0 ? `${formula} + ${n}` : `max(0, ${formula} - ${Math.abs(n)})`;
};

/** A weapon's damage as its tag shows it: "d6", "d6+1" or "d6-1" while the rule is on; `grip` "one" its one-handed
 *  damage (weapons.js). */
export const damageText = (weapon, grip = "two") => {
  const n = weaponMod(weapon).damage;
  const base = damageFor(weapon, grip);
  return n ? `${base}${signed(n)}` : base;
};

/** A crossbow: a weapon that shoots bolts (ammo.js), whatever it is called. */
export const isCrossbow = (item) => item?.type === "weapon" && ammoKind(ammoOf(item)) === "bolts";

/**
 * Under "Crossbows take two slots" (user, 2026-12-23), what one crossbow fills: two at most, as Knave 2e's two-handed
 * items; null with the rule off or for any other item.
 */
export const crossbowSlots = (item) => (crossbowTwoSlots() && isCrossbow(item)
  ? Math.min(Math.max(0, Number(item.system?.slots ?? 1)), 2) : null);
