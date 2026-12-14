/**
 * Who may change a character's abilities, level, XP and the Game Master's notes.
 *
 *   GM                    always.
 *   Player, abilities     only with Char Gen Mode on (and the GM allowing
 *                         players into Char Gen Mode at all).
 *   Player, level and XP  as abilities, AND the GM's "Players may change level
 *                         & XP" switch on.
 *   Player, GM notes      never.
 *
 * The sheet disables the inputs; KnaveryActor._preUpdate drops the same
 * changes from any other path in the player's browser. The Level Up window
 * (`knLevelUp`) and character generation (`knCreation`) write through.
 * NPC sheets are not gated, but for whom an NPC works or to whom it belongs
 * (`system.employer`: a hireling's employer, a companion's knave, an animal's
 * or vehicle's knave), which only a GM changes (user ruling 2026-12-12), and
 * an animal's or vehicle's role, slots (`system.capacity`), crew and speed,
 * also the GM's (user ruling 2026-12-13), so its owners cannot raise what it
 * carries to clear the red count. Its owners keep the rest: its name, HP, AC,
 * Inventory and description. This project's consequence, not the ruling: a
 * player's change of any NPC's role TO "transport" is dropped too, with the
 * slots, crew and speed in the same update, so no player makes another NPC an
 * animal with slots of their choosing.
 */
import { SETTINGS_NS } from "./config.js";
import { isTransport } from "./transport.js";

const charGenOn = (actor, changed = {}) =>
  (foundry.utils.getProperty(changed, "system.generationEnabled") ?? actor.system.generationEnabled) === true;

/** May this user use Char Gen Mode on this actor at all (the GM's switch)? */
export const mayUseCharGen = (actor, user = game.user) =>
  user.isGM || (actor.type === "character" && game.settings.get(SETTINGS_NS, "allow-player-randomization"));

export const mayEditAbilities = (actor, user = game.user, changed = {}) =>
  user.isGM || actor.type !== "character" || (mayUseCharGen(actor, user) && charGenOn(actor, changed));

export const mayEditLevelXp = (actor, user = game.user, changed = {}) =>
  user.isGM || actor.type !== "character"
  || (mayEditAbilities(actor, user, changed) && game.settings.get(SETTINGS_NS, "allow-player-level-xp"));

/** Careers and the failed career: the GM always; a player in Char Gen Mode while the character is level 1. */
export const mayEditCareers = (actor, user = game.user) =>
  user.isGM || (mayUseCharGen(actor, user) && actor.system.generationEnabled === true && actor.system.level === 1);

/** Remove `path` from an update, whether it arrived flat or expanded. */
const drop = (changed, path) => {
  let hit = false;
  if (path in changed) { delete changed[path]; hit = true; }
  const parts = path.split(".");
  const last = parts.pop();
  const parent = foundry.utils.getProperty(changed, parts.join("."));
  if (parent && typeof parent === "object" && last in parent) { delete parent[last]; hit = true; }
  return hit;
};

/** An animal's or vehicle's fields only a GM sets (user ruling 2026-12-13). */
const TRANSPORT_GM_FIELDS = ["system.role", "system.capacity", "system.crew", "system.speed"];
/** The same on a transport item, which a lead-out copies onto its sheet (user ruling 2026-12-13). */
const TRANSPORT_ITEM_GM_FIELDS = ["system.capacity", "system.crew", "system.speed"];

/**
 * May this user set an animal's or vehicle's role, slots, crew and speed, or make an NPC one? The sheet's lock;
 * `stripLockedChanges` keeps the same rule by returning early for a GM.
 */
export const mayEditTransport = (user = game.user) => user.isGM;

/**
 * Strip what `user` may not change from an actor update. Returns the key of the warning to show if anything was
 * removed, else false.
 */
export const stripLockedChanges = (actor, changed, options, user) => {
  if (user.isGM) return false;
  if (actor.type === "npc") {
    // Whom an NPC belongs to is the GM's: an animal's owners follow it (transport.js), a hireling's employer pays.
    let hit = drop(changed, "system.employer");
    // An animal's or vehicle's role, slots, crew and speed; and the same in an update that would make an NPC one.
    if (isTransport(actor) || foundry.utils.getProperty(changed, "system.role") === "transport") {
      for (const path of TRANSPORT_GM_FIELDS) hit = drop(changed, path) || hit;
    }
    return hit && "KNAVERY.Notify.GmOnlyField";
  }
  if (actor.type !== "character" || options.knLevelUp || options.knCreation) return false;
  let hit = drop(changed, "system.gmNotes");
  if (!mayEditAbilities(actor, user, changed)) {
    for (const k of Object.keys(actor.system.abilities ?? {})) hit = drop(changed, `system.abilities.${k}.value`) || hit;
  }
  if (!mayEditLevelXp(actor, user, changed)) {
    hit = drop(changed, "system.level") || hit;
    hit = drop(changed, "system.xp") || hit;
  }
  return hit && "KNAVERY.Notify.FieldLocked";
};

/** A weapon's To hit and Damage modifiers (Homebrew Rules, user 2026-12-13: "where GM can enter"). */
const WEAPON_GM_FIELDS = ["system.hitMod", "system.damageMod"];

/**
 * Strip what `user` may not change from an item update: a transport item's Capacity, Crew and Speed are the GM's, so a
 * mule still waiting on a knave's sheet for its Lead out cannot be given more slots before the lead-out copies them
 * (user ruling 2026-12-13); and so are a weapon's To hit and Damage modifiers. Moving or copying a weapon (a create)
 * keeps its numbers. Returns the key of the warning to show if anything was removed, else false.
 */
export const stripLockedItemChanges = (item, changed, user) => {
  if (user.isGM) return false;
  const paths = item.type === "transport" ? TRANSPORT_ITEM_GM_FIELDS : item.type === "weapon" ? WEAPON_GM_FIELDS : [];
  let hit = false;
  for (const path of paths) hit = drop(changed, path) || hit;
  return hit && "KNAVERY.Notify.GmOnlyField";
};
