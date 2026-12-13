/**
 * Relic blessings (1.0.0, issue #2; user ruling 2026-12-12). A relic is any inventory item of kind "relic"; its
 * Blessing is a line the table writes on its item sheet (what the patron gave). A character's Inventory row then
 * switches it on and off, at any time, and Knave 2e (p4, p32) caps the blessings active at once at the knave's CHA:
 * switching one on past the cap is refused for everyone, the GM too; switching off always works. If CHA falls below
 * the count, nothing switches off by itself: the Inventory strip turns red. NPCs (and so animals and vehicles) get no
 * switch and no cap. A Knave 1e world, which has no relics until the GM brings them in, works the same way.
 *
 * Only the knave's OWN items count: a relic moved to another sheet is created there and deleted here, and arrives
 * switched off (KnaveryItem._preCreate), so one loaded onto a mule or given away stops counting.
 */
import { num } from "./i18n.js";

/** An item of kind "relic". */
export const isRelic = (item) => item?.system?.kind === "relic";

/** A relic with its Blessing written: the row's switch shows. */
export const hasBlessing = (item) => isRelic(item) && String(item.system.blessing ?? "").trim() !== "";

/** A relic whose Blessing is written and switched on: it counts against CHA. */
export const blessingOn = (item) => hasBlessing(item) && item.system.blessingActive === true;

/** How many of the actor's own relics have their blessing active. */
export const activeBlessings = (actor) => actor?.items?.filter(blessingOn).length ?? 0;

/** How many blessings may be active at once: a character's CHA (Active Effects included); none for an NPC. */
export const blessingCap = (actor) => (actor?.type === "character" ? actor.abilityBonus("CHA") : null);

/** The Inventory strip's count for a character carrying a relic with a Blessing written, else null. */
export const blessingCount = (actor) => {
  if (actor?.type !== "character" || !actor.items.some(hasBlessing)) return null;
  const n = activeBlessings(actor);
  const max = blessingCap(actor);
  return { n, max, over: n > max };
};

/**
 * Switch-ons still on their way to the server, per actor uuid (a Set of item ids): two rows clicked before the first
 * write comes back would otherwise both see room under the cap.
 */
const pendingOn = new Map();

/**
 * Switch a character's relic blessing on or off by hand (the Inventory row). Refused, with a warning that names CHA,
 * when it would go past the cap; switching off always works. Not knNoLog: the change log records it.
 * @param {Item} item
 * @param {boolean} on
 * @returns {Promise<boolean>} whether the blessing is now as asked
 */
export const setBlessing = async (item, on) => {
  const actor = item?.actor;
  if (!item?.isOwner || actor?.type !== "character" || !hasBlessing(item)) return false;
  if (blessingOn(item) === on) return true;
  if (!on) {
    await item.update({ "system.blessingActive": false });
    return true;
  }
  const inFlight = pendingOn.get(actor.uuid) ?? new Set();
  if (inFlight.has(item.id)) return true;
  const n = activeBlessings(actor) + inFlight.size;
  const cap = blessingCap(actor);
  if (n >= cap) {
    ui.notifications.warn("KNAVERY.Notify.BlessingCap", { format: { name: actor.name, n: num(n), cha: num(cap) } });
    return false;
  }
  inFlight.add(item.id);
  pendingOn.set(actor.uuid, inFlight);
  try {
    await item.update({ "system.blessingActive": true });
  } finally {
    inFlight.delete(item.id);
    if (!inFlight.size) pendingOn.delete(actor.uuid);
  }
  return true;
};
