/**
 * Natural attacks (user, 2026-12-20: "fix the monster natural 1 claw breakage"): a claw, a bite, a touch or a punch is
 * no weapon that breaks or wears. A natural 1 leaves it whole (rolls.js `attackWith`), and so does a player's natural 20
 * when they defend (defend.js: no Break its weapon or Wear its weapon button, and no note that it broke). Knave 2e (p20)
 * breaks "the weapon" on an unmodified 1 and Knave 1e (p5) wears it; neither book speaks of claws, so this is this
 * system's reading. A power attack, a character's choice, still breaks what it was made with.
 *
 * A weapon's `system.natural` marks one (the item sheet's Natural attack box). The bestiary's Bite, Claw, Touch, Sting,
 * Pseudopod, Life drain, Fist and Punch ship marked, and Create NPC's punch. Left blank (null: a monster or hireling
 * brought into a world before the mark), a copy of a bestiary attack reads the bestiary's, found by its item id, which an
 * import, Create NPC's monsters and a token's copy keep; any other weapon reads no. Never the name, which a translation
 * changes.
 *
 * Players may not open the bestiary, and a chat card renders before the ready hook, so the bestiary's marked ids live in
 * a hidden world setting (`natural-attacks`, settings.js) that every client reads from its first render: the duty GM
 * writes it at login from the pack index (`stampNaturalAttacks`) whenever the bestiary's list differs.
 */
import { MONSTER_PACK, SETTINGS_NS } from "./config.js";
import { isDutyGM } from "./duty.js";

/** The hidden world setting holding the bestiary's natural attacks' item ids. */
export const NATURAL_IDS_KEY = "natural-attacks";

/** The stored ids as a Set, made again only when the stored list changes. */
let cache = { key: null, ids: new Set() };
const shippedIds = () => {
  let list = [];
  try { list = game.settings.get(SETTINGS_NS, NATURAL_IDS_KEY); } catch { return cache.ids; } // before init registers it
  const ids = Array.isArray(list) ? list.filter((v) => typeof v === "string") : [];
  const key = ids.join(",");
  if (key !== cache.key) cache = { key, ids: new Set(ids) };
  return cache.ids;
};

/** The bestiary's marked attacks, read from its pack index (one request: each actor's items' ids and marks). */
const bestiaryIds = async () => {
  const pack = game.packs?.get(MONSTER_PACK);
  if (!pack?.visible) return null;
  const index = await pack.getIndex({ fields: ["items.system.natural"] });
  const ids = [];
  for (const entry of index) {
    for (const item of entry.items ?? []) if (item?.system?.natural === true && typeof item._id === "string") ids.push(item._id);
  }
  return ids.sort();
};

/** At the duty GM's login: store the bestiary's marked ids when they differ from what the world holds. */
export const stampNaturalAttacks = async () => {
  if (!isDutyGM()) return;
  const ids = await bestiaryIds();
  if (!ids) return;
  const stored = game.settings.get(SETTINGS_NS, NATURAL_IDS_KEY);
  if (Array.isArray(stored) && stored.length === ids.length && stored.every((v, i) => v === ids[i])) return;
  await game.settings.set(SETTINGS_NS, NATURAL_IDS_KEY, ids);
};

/** Whether a weapon is a natural attack: its own mark, else (blank) the bestiary's for a copy of one of its attacks. */
export const isNatural = (item) => {
  if (item?.type !== "weapon") return false;
  const own = item.system?.natural;
  if (typeof own === "boolean") return own;
  return typeof item.id === "string" && shippedIds().has(item.id);
};
