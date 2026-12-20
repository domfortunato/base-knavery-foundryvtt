/**
 * Natural attacks (user, 2026-12-20: "fix the monster natural 1 claw breakage"): a claw, a bite or a touch is no weapon
 * that breaks or wears. A natural 1 leaves it whole (rolls.js `attackWith`), and so does a player's natural 20 when they
 * defend (defend.js: no Break its weapon or Wear its weapon button). Knave 2e (p20) breaks "the weapon" on an unmodified
 * 1 and Knave 1e (p4) wears it; neither book speaks of claws, so this is this system's reading. A power attack, a
 * character's choice, still breaks what it was made with.
 *
 * A weapon's `system.natural` marks one (the item sheet's Natural attack box). The bestiary's Bite, Claw, Touch, Sting,
 * Pseudopod, Life drain and Fist ship marked. Left blank (null: a monster brought into a world before the mark), a copy
 * of a bestiary attack reads the bestiary's, found by its item id, which an import, Create NPC and a token's copy keep;
 * any other weapon reads no. Never the name, which a translation changes. Only a user who may open the bestiary (the GM,
 * an Assistant) reads it: on a player's client a blank box reads no, and a GM's save of the item sheet writes what it reads.
 */
import { MONSTER_PACK } from "./config.js";

/** The bestiary's natural attacks' item ids, filled once at ready (`loadNaturalAttacks`). */
const shippedIds = new Set();
let loading = null;

/**
 * Read the bestiary's natural attacks from its pack index (one request, the attacks' mark only; the server expands an
 * embedded collection's fields). At ready, on a client that may open the pack; later calls return the same promise.
 */
export const loadNaturalAttacks = () => (loading ??= (async () => {
  const pack = game.packs?.get(MONSTER_PACK);
  if (!pack?.visible) return;
  const index = await pack.getIndex({ fields: ["items.system.natural"] });
  for (const entry of index) {
    for (const item of entry.items ?? []) if (item?.system?.natural === true && item._id) shippedIds.add(item._id);
  }
})().catch((err) => console.warn("Base Knavery | reading the bestiary's natural attacks failed", err)));

/** Whether a weapon is a natural attack: its own mark, else (blank) the bestiary's for a copy of one of its attacks. */
export const isNatural = (item) => {
  if (item?.type !== "weapon") return false;
  const own = item.system?.natural;
  if (typeof own === "boolean") return own;
  return !!item.id && shippedIds.has(item.id);
};
