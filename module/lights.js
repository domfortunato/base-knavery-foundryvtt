/**
 * Lighting uses one up (user, 2026-12-21: "when a player lights a torch or a candle the number of torches, candles or
 * lantern oil uses should decrease by 1"). A house rule: neither book counts lightings (Knave 2e p13 says a candle lasts
 * 8 hours and a lantern a whole expedition, and the hazard die's burn puts lit torches out; Knave 1e p3 sells lamp oil
 * by the 4 hours).
 *
 * The user's answers:
 * - A lantern's oil, "Both": the lantern's own Uses (its item sheet) are its oil; lighting takes one, and an empty
 *   lantern is first filled from a flask in the carrier's own pack.
 * - Putting a light out by hand, "It's gone": the torch or candle that burned was used up when it was lit, and lighting
 *   again takes another.
 *
 * - A torch or candle: lighting takes one off the stack and lights it, in one update. The lit one burns apart from the
 *   count, so a row at ×0 still shines while lit (token-light.js givesLight); once it is out, an empty row goes.
 * - A lantern whose Uses were never set (0/0, every shipped one) counts as one fill, 1/1; the first lighting writes
 *   0/1. A flask fills it to its max, so a GM's lantern at 3 lights three times on one flask.
 * - A flask is any item of the kind `oil` (keys.js: lamp oil, an oil flask, never a lone "oil": careers carry olive,
 *   hair and linseed oil), the actor's own first stack with any, in sheet order, as a shot takes an arrow (ammo.js).
 * - Every write is `knNoLog`, as ammo's: the row shows it. These are the only paths that use anything up; a plain
 *   `update({"system.lit": ...})` (a macro, a probe's set-up) still writes the flag alone.
 * - An animal or vehicle never lights one (token-light.js); it may still put out one lit before it became one.
 * - A light that breaks while lit goes out (user, 2026-12-21, "Torches that are broken while lit should be
 *   extinguished"), torches, candles and lanterns alike, and a broken light will not light until it is repaired.
 */
import { isKind } from "./keys.js";
import { isLight } from "./token-light.js";
import { isTransport } from "./transport.js";
import { L } from "./i18n.js";

/** A lantern (its oil is counted, its stack is not). */
export const isLantern = (item) => isKind(item, "lantern");

/** A flask of lamp oil (keys.js kind `oil`). */
export const isOil = (item) => isKind(item, "oil");

/** How many a stack holds, never below 0. */
const countOf = (item) => Math.max(0, Number(item?.system?.quantity) || 0);

/**
 * A lantern's oil: its Uses, `{value, max}`. Never set (0/0) reads as one full fill, 1/1; a value typed above the max
 * raises the max to it.
 */
export const lanternOil = (item) => {
  const max = Math.max(0, Number(item?.system?.uses?.max) || 0);
  const value = Math.max(0, Number(item?.system?.uses?.value) || 0);
  if (!max && !value) return { value: 1, max: 1 };
  return { value, max: Math.max(max, value) };
};

/** The carrier's flasks of oil with any left, in sheet order (its own items only). */
export const oilFlasks = (actor) => (actor?.inventory ?? []).filter((i) => isOil(i) && countOf(i) > 0);

/** The flame's tooltip on an unlit row: what lighting it takes. */
export const lightTip = (item) => L(isLantern(item) ? "KNAVERY.Lighting.LightLantern" : "KNAVERY.Lighting.LightOne");

/**
 * Light `item`, using one up: a torch or candle off its stack, a lantern's use of oil (filled first from a flask when
 * empty). Its owner only, on an actor, never an animal's or vehicle's. Warns and returns null when there is nothing to
 * light; the item otherwise.
 * @param {Item} item
 * @returns {Promise<Item|null>}
 */
export const lightItem = (item) => oneAtATime(item, () => lightNow(item));

/**
 * Lights this tab is lighting or putting out now, by uuid (review #5): a second press while the first write is on its
 * way does nothing, so a double click on a torch's flame no longer lights it and puts it out, one torch gone.
 */
const changing = new Set();
/** Run `fn` for `item` unless this tab is already changing its light; null when it is. */
const oneAtATime = async (item, fn) => {
  const key = item?.uuid;
  if (!key || changing.has(key)) return null;
  changing.add(key);
  try { return await fn(); } finally { changing.delete(key); }
};

const lightNow = async (item) => {
  const actor = item?.parent;
  if (!(actor instanceof Actor) || actor.pack || !item.isOwner || !isLight(item) || item.system.lit === true) return null;
  if (isTransport(actor)) return null;
  if (item.system.broken) {
    ui.notifications.warn("KNAVERY.Lighting.Broken", { format: { item: item.name } });
    return null;
  }
  if (isLantern(item)) {
    const oil = lanternOil(item);
    let value = oil.value;
    if (value < 1) {
      const flask = oilFlasks(actor)[0];
      if (!flask) {
        ui.notifications.warn("KNAVERY.Lighting.NoOil", { format: { item: item.name } });
        return null;
      }
      const left = countOf(flask) - 1;
      if (left > 0) await flask.update({ "system.quantity": left }, { knNoLog: true });
      else await flask.delete({ knNoLog: true });
      value = oil.max;
      ui.notifications.info("KNAVERY.Lighting.Refilled", { format: { item: item.name, oil: flask.name } });
    }
    await item.update({ "system.uses.value": value - 1, "system.uses.max": oil.max, "system.lit": true }, { knNoLog: true });
    return item;
  }
  const count = countOf(item);
  if (count < 1) {
    ui.notifications.warn("KNAVERY.Lighting.NoneLeft", { format: { item: item.name } });
    return null;
  }
  await item.update({ "system.quantity": count - 1, "system.lit": true }, { knNoLog: true });
  return item;
};

/**
 * Put `item` out: nothing comes back (it was used up when lit). A torch or candle row left empty (×0) goes; a lantern
 * stays, its oil as it is. By its owner or a GM (the Party page, the hazard die's burn). Null when it was not lit;
 * otherwise `{gone}`, whether the row was deleted.
 * @param {Item} item
 * @returns {Promise<{gone: boolean}|null>}
 */
export const putOutLight = (item) => oneAtATime(item, () => putOutNow(item));

const putOutNow = async (item) => {
  if (!item?.isOwner || !isLight(item) || item.system.lit !== true) return null;
  const onActor = item.parent instanceof Actor && !item.parent.pack;
  if (onActor && !isLantern(item) && countOf(item) < 1) {
    await item.delete({ knNoLog: true });
    return { gone: true };
  }
  await item.update({ "system.lit": false }, { knNoLog: true });
  return { gone: false };
};

/**
 * A light that breaks while lit goes out in the same write (user, 2026-12-21): called from KnaveryItem._preUpdate, so it
 * covers every way one breaks (Hard mode wounds, Knave 1e wear, the item sheet's Broken box, a macro). A write that sets
 * `system.lit` itself is left as it is.
 * @param {Item} item
 * @param {object} changed  the update's changes, amended in place
 */
export const goOutWhenBroken = (item, changed) => {
  const src = item._source.system ?? {};
  if (src.lit !== true || src.broken === true || !isLight(item)) return;
  if (foundry.utils.getProperty(changed, "system.broken") !== true || foundry.utils.hasProperty(changed, "system.lit")) return;
  foundry.utils.setProperty(changed, "system.lit", false);
};

/**
 * After a light went out by breaking: a torch or candle row with none left (×0) goes, as putOutLight's does; a lantern
 * stays. Called from KnaveryItem._onUpdate on the tab that made the write.
 * @param {Item} item
 * @param {object} changed  the applied changes
 */
export const clearEmptyBroken = (item, changed) => {
  if (changed.system?.broken !== true || changed.system?.lit !== false) return;
  const onActor = item.parent instanceof Actor && !item.parent.pack;
  if (!onActor || !item.isOwner || !isLight(item) || isLantern(item) || countOf(item) >= 1) return;
  item.delete({ knNoLog: true }).catch((err) => console.error("Base Knavery | an empty broken light was not removed", err));
};
