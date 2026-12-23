/**
 * Weapons by section, and the world's Weapons folder (user, 2026-12-23: "Create sections inside weapons - ranged,
 * melee … the One handed and Two handed are sub category of melee weapons and there should be specific weapons listed
 * under each"; "create the appropriate weapon items … both in the compendium and in the items side car", the user's
 * answer: the Items sidebar too).
 *
 * A weapon's section is read from its numbers, never its name: ranged when it only shoots, else two-handed with two
 * hands, else one-handed. A melee-or-ranged weapon (the Dagger, the Hand Axe, the Spear) goes by its hands. The builder's
 * kit picker lists weapons under these sections, and the duty GM files the world copies made here the same way.
 *
 * The price list's two generic weapons ("One-Handed Weapon", "Two-Handed Weapon": Knave 2e p38 prices weapons by class)
 * carry the `generic` flag: the picker, Roll Everything and the Weapons folder leave them out for the named ones.
 */
import { FLAG_SCOPE, GEAR_1E_PACK, SETTINGS_NS } from "./config.js";
import { isDutyGM } from "./duty.js";
import { L } from "./i18n.js";
import { usesPrices1e } from "./rules.js";

/** The 2e price list's pack (the 1e one is config.js GEAR_1E_PACK). */
const GEAR_PACK = "base-knavery.gear";

/** The sections in the order the picker and the folder show them. */
export const WEAPON_SECTIONS = ["one", "two", "ranged"];

/** Each section's label key; the folder's sub-folders take the same words. */
export const SECTION_LABELS = {
  one: "KNAVERY.WeaponSection.One",
  two: "KNAVERY.WeaponSection.Two",
  ranged: "KNAVERY.WeaponSection.Ranged",
};

/** A weapon's section, from a document, an index entry or a flat choice (`{hands, attackType}`). */
export const weaponSection = (w) => {
  const s = w?.system ?? w ?? {};
  if (s.attackType === "ranged") return "ranged";
  return (Number(s.hands) || 1) >= 2 ? "two" : "one";
};

/*
 * A two-handed weapon swung in one hand (user, 2026-12-23: "long sword could be used 1 handed for d6 damage"; the user's
 * answers: the Longsword ships so, any weapon's sheet has a One-handed damage box, it keeps its 2 slots, and the player
 * picks the grip in the Attack window). `system.oneHandDamage`, blank for two hands only, counts on a two-handed weapon
 * that can strike in melee. Nothing tracks hands: a grip only chooses the damage die.
 */

/** A weapon's one-handed damage ("d6"), or null when it has none: blank, one-handed already, or ranged only. */
export const oneHandDamage = (w) => {
  const s = w?.system ?? w ?? {};
  const d = String(s.oneHandDamage ?? "").trim();
  return d && (Number(s.hands) || 1) >= 2 && s.attackType !== "ranged" ? d : null;
};

/** The grip an attack uses: "one" only when chosen, in melee, on a weapon that has one-handed damage; else "two". */
export const gripOf = (w, chosen = null, way = "melee") => (chosen === "one" && way === "melee" && oneHandDamage(w) ? "one" : "two");

/** The damage formula for a grip: its one-handed damage, else the weapon's own. */
export const damageFor = (w, grip = "two") => (grip === "one" && oneHandDamage(w)) || (w?.system?.damage ?? "");

/** The Defend window's one-handed row of a weapon: the weapon's id with this after it (item ids hold no dot). */
export const GRIP_ONE = ".one";

/** The item id behind an attack row's id (a one-handed row's included). */
export const attackItemId = (id) => String(id ?? "").replace(GRIP_ONE, "");

/** A price list's class item, standing for any weapon of its class: left out where named weapons are listed. */
export const isGenericWeapon = (d) => d?.flags?.[FLAG_SCOPE]?.generic === true;

/**
 * A world weapon copied from the OTHER price list's pack (a Weapons folder made while the world was on Knave 2e prices,
 * the world on Knave 1e's since, or the reverse): name lookups and the builder's choices pass it by, so the price list
 * decides (its Crossbow has quality under 1e). The GM's own world weapons, and copies of the price list's, still win.
 */
export const fromOtherPriceList = (item) => {
  if (item?.type !== "weapon") return false;
  const src = String(item._stats?.compendiumSource ?? "");
  return src.startsWith(`Compendium.${usesPrices1e() ? GEAR_PACK : GEAR_1E_PACK}.`);
};

/** The world's Weapons folder: the system's own, flagged. */
export const weaponsFolder = () => game.folders?.find((f) => f.type === "Item" && f.getFlag(FLAG_SCOPE, "weapons")) ?? null;

/**
 * Once a world (hidden setting `weapons-folder-made`), the duty GM puts a world copy of every named weapon of the world's
 * price list into a Weapons folder in the Items sidebar, under One-handed, Two-handed and Ranged. After `stampRules`, so
 * a new world gets its own edition's weapons. A weapon the world already has by name is skipped; a folder the GM deletes
 * is not made again. The setting is written first, so a failure halfway never makes a second set.
 */
export const stampWorldWeapons = async () => {
  if (!isDutyGM() || !game.user.can("SETTINGS_MODIFY") || !game.user.can("ITEM_CREATE")) return;
  if (game.settings.get(SETTINGS_NS, "weapons-folder-made")) return;
  await game.settings.set(SETTINGS_NS, "weapons-folder-made", true);
  const pack = game.packs.get(usesPrices1e() ? GEAR_1E_PACK : GEAR_PACK);
  if (!pack) return;
  const have = new Set(game.items.filter((i) => i.type === "weapon").map((i) => i.name.trim().toLowerCase()));
  const docs = (await pack.getDocuments({ type: "weapon" }))
    .filter((d) => !isGenericWeapon(d) && !have.has(d.name.trim().toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
  if (!docs.length) return;
  const Folder = foundry.utils.getDocumentClass("Folder");
  const top = weaponsFolder() ?? await Folder.create({
    name: L("KNAVERY.WeaponSection.Folder"), type: "Item", sorting: "m", flags: { [FLAG_SCOPE]: { weapons: true } },
  });
  for (const [i, key] of WEAPON_SECTIONS.entries()) {
    const mine = docs.filter((d) => weaponSection(d) === key);
    if (!mine.length) continue;
    const sub = game.folders.find((f) => f.folder?.id === top.id && f.getFlag(FLAG_SCOPE, "weaponSection") === key)
      ?? await Folder.create({
        name: L(SECTION_LABELS[key]), type: "Item", folder: top.id, sort: (i + 1) * CONST.SORT_INTEGER_DENSITY,
        sorting: "a", flags: { [FLAG_SCOPE]: { weaponSection: key } },
      });
    const data = mine.map((d) => foundry.utils.mergeObject(game.items.fromCompendium(d), { folder: sub.id }));
    await Item.implementation.createDocuments(data, { knNoLog: true });
  }
};
