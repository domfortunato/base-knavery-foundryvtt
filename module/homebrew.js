/**
 * The Homebrew Rules (user, 2026-12-13), the parts that are not plain switches (those are rules.js `dexAc`,
 * `dexRanged`, `weaponMods`, `rangedAbility`): DEX's armor points and a weapon's To hit and Damage modifiers.
 * Pure but for the switches read through rules.js.
 */
import { MAX_ARMOR_POINTS } from "./config.js";
import { weaponMods } from "./rules.js";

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

/** A weapon's damage as its tag shows it: "d6", "d6+1" or "d6-1" while the rule is on. */
export const damageText = (weapon) => {
  const n = weaponMod(weapon).damage;
  return n ? `${weapon.system.damage}${signed(n)}` : weapon.system.damage;
};
