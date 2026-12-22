/**
 * Treasure and selling (user rulings 2026-11-14).
 *
 *   Treasure XP  Knave 2e p12: 1 XP per coin of treasure recovered from a dungeon and
 *                returned to civilization, split evenly among the PCs who helped; a
 *                companion takes a half share (p59). Knave 1e gives XP for
 *                accomplishments, and its designer's note allows XP for gold instead
 *                (Knave 1.0 p5, CC BY 4.0: a gold piece is 100 copper). Rule
 *                `treasure-xp`: "coin" (2e), "off" (1e as written), "gold" (1 XP per 100c).
 *                An item ticked Treasure counts once: the award marks it counted.
 *                Treasure an NPC in the Party folder carries (a mule, a porter) counts too,
 *                once any knave who helped is ticked on the XP page (gm-dashboard.js), split
 *                the same way (user ruling 2026-12-12; neither book says who carries it).
 *   Selling      an item sells for half its price, treasure for its full value.
 *                Neither book says; the user's ruling.
 *   Bundles      a price may buy more than one (user, 2026-12-20, "fix the stack sale price"): the shop's Candles are
 *                10 for 5c, so each one sells for half its share, 0.25c. An item's Price for (`system.priceFor`)
 *                says how many; blank, a copy of a shipped item reads its gear pack's (keys.js shippedValue), any
 *                other item 1. Per slot (`system.bundle`) never decides it: a GM's Pitons may be priced one at a time
 *                and still go ten to a slot.
 */
import { COMPANION_SHARE, SELL_RATE, SETTINGS_NS, TREASURE_COINS_PER_XP } from "./config.js";
import { rule } from "./rules.js";
import { docKey, GEAR_PACKS, sourceGearPack } from "./keys.js";
import { esc, F, L, P } from "./i18n.js";

/** "coin", "gold" or "off". */
export const treasureXpRule = () => rule("treasure-xp");
export const treasureXpOn = () => Boolean(TREASURE_COINS_PER_XP[treasureXpRule()]);

/** XP for `coins` worth of treasure, before the split. */
export const xpForTreasure = (coins, mode = treasureXpRule()) => {
  const per = TREASURE_COINS_PER_XP[mode];
  return per ? Math.floor(Math.max(0, Number(coins) || 0) / per) : 0;
};

/** A Price for as stored: a whole number of at least 1, else null (not set). */
const countOrNull = (v) => (Number.isInteger(v) && v >= 1 ? v : null);

/**
 * How many a shipped bundle's price buys, for a copy of it whose own Price for is blank (bought or made before the
 * field): its gear pack's, found as keys.js shippedValue finds a default (the pack its compendium source names, else
 * both gear packs, by key), or by its exact name for a marketplace copy from before 0.4.0, which carries neither key nor
 * source; and only while the copy still costs what the shipped item costs, so a copy a GM re-priced one at a time reads
 * 1. Else 1. Read from the pack indexes (`system.priceFor` and `system.cost` are Item index fields), never written.
 */
export const shippedPriceFor = (item) => {
  const key = docKey(item);
  const name = String(item?.name ?? "").trim();
  const cost = Number(item?.system?.cost) || 0;
  const pack = sourceGearPack(item);
  const found = new Set();
  for (const id of pack ? [pack] : GEAR_PACKS) {
    const entries = game.packs?.get(id)?.index?.filter((e) => (!e.type || !item?.type || e.type === item.type)
      && (key ? docKey(e) === key : e.name === name)) ?? [];
    for (const e of entries) {
      const n = countOrNull(foundry.utils.getProperty(e, "system.priceFor"));
      if (n && (Number(foundry.utils.getProperty(e, "system.cost")) || 0) === cost) found.add(n);
    }
  }
  return found.size === 1 ? [...found][0] : 1;
};

/**
 * How many an item's price buys: its own Price for when set; else, for a copy of a shipped item, its gear pack's (the
 * shop's Candles: 10); else 1. Read, never written back. `item` may be a document or its data.
 */
export const priceForOf = (item) => countOrNull(item?.system?.priceFor) ?? shippedPriceFor(item);

/** The price of one of an item: its price shared among what the price buys. */
export const unitPrice = (item) => (Number(item?.system?.cost) || 0) / priceForOf(item);

/** What one of an item fetches: half its share of the price, or all of it for treasure. */
export const sellEach = (item) => unitPrice(item) * (item?.system?.treasure ? 1 : SELL_RATE);
/** What `n` of an item fetch, in whole coins (rounded down: a 1c item sells for nothing). */
export const sellPrice = (item, n = 1) => Math.floor(Math.round(sellEach(item) * n * 1e6) / 1e6);

/**
 * An emptied stack, none of it left (the last arrow shot, ammo.js; the last torch lit, lights.js): its row stays for +,
 * but there is nothing to sell, give, drop or move (review #5: Give handed over one from nothing).
 */
export const isEmptied = (item) => !!item && item.type !== "career" && Number(item.system?.quantity ?? 1) <= 0;

/** An item worth selling, carried by an actor (a career is not for sale). */
export const canSell = (item) => Boolean(item?.actor) && item.type !== "career"
  && !isEmptied(item)
  && sellPrice(item, Math.max(1, item.system.quantity ?? 1)) > 0;

/**
 * The treasure an item still counts for XP: its full value, every one of the stack (each its share of a bundle's price),
 * to the hundredth of a coin, so the XP page and its card never show a long fraction.
 */
export const treasureValue = (item) => (item?.system?.treasure && !item.system.treasureCounted
  ? Math.round(unitPrice(item) * Math.max(1, item.system.quantity ?? 1) * 100) / 100 : 0);

/** Treasure not yet counted, carried by these actors: [{actor, item, value}]. */
export const treasureCarried = (actors) => actors.flatMap((actor) => actor.items
  .filter((item) => treasureValue(item) > 0)
  .map((item) => ({ actor, item, value: treasureValue(item) })));

/** A chosen PC's companions: NPCs with the companion role whose employer is that PC (p59). */
export const companionsOf = (pcs) => {
  const ids = new Set(pcs.map((a) => a.id));
  return game.actors.filter((a) => a.type === "npc" && a.system.role === "companion" && ids.has(a.system.employer));
};

/**
 * Split treasure XP evenly: a PC takes a share, a companion half of one (p59). Whole XP,
 * rounded down. Pure, for the probe.
 * @returns {{pcs: {actor, xp}[], companions: {actor, xp}[]}}
 */
export const treasureSplit = (xp, pcs, companions = []) => {
  const shares = pcs.length + companions.length * COMPANION_SHARE;
  if (!shares || xp <= 0) return { pcs: [], companions: [] };
  const share = xp / shares;
  return {
    pcs: pcs.map((actor) => ({ actor, xp: Math.floor(share) })),
    companions: companions.map((actor) => ({ actor, xp: Math.floor(share * COMPANION_SHARE) })),
  };
};

const whisperOwners = (actor) => [
  ...game.users.filter((u) => u.isGM).map((u) => u.id),
  ...game.users.filter((u) => !u.isGM && actor?.testUserPermission(u, "OWNER")).map((u) => u.id),
];

/**
 * Sell an item (or some of a stack) for coins: asks how many and shows the price first.
 * Returns the coins received, or null.
 */
/** Items whose Sell window is open: one window an item, so two cannot both pay (review #4). */
const selling = new Set();

export const sellItem = async (item) => {
  const actor = item?.actor;
  if (!actor?.isOwner || !canSell(item) || selling.has(item.uuid)) return null;
  // A player sells only while the Game Master lets players use the marketplace; the GM always may. The row's coin is
  // hidden then too; this covers a sheet that missed its redraw and a macro. marketplace.js playerMarketClosed, not
  // imported: marketplace.js reaches this file through documents/actor.js.
  if (!game.user.isGM && !game.settings.get(SETTINGS_NS, "allow-player-marketplace")) {
    ui.notifications.warn("KNAVERY.Notify.MarketplaceClosed", { localize: true });
    return null;
  }
  selling.add(item.uuid);
  try {
    return await sellWindow(actor, item);
  } finally {
    selling.delete(item.uuid);
  }
};

const sellWindow = async (actor, item) => {
  const have = Math.max(1, item.system.quantity ?? 1);
  const idp = foundry.utils.randomID();
  const priceLine = (n) => F(item.system.treasure ? "KNAVERY.Sell.PriceTreasure" : "KNAVERY.Sell.PriceHalf",
    { n, name: item.name, price: sellPrice(item, n) });
  const content = `<p class="kn-sell-price">${esc(priceLine(have))}</p>`
    + (have > 1 ? `<div class="form-group"><label for="${idp}-n">${esc(L("KNAVERY.Sell.HowMany"))}</label>`
      + `<input type="number" id="${idp}-n" name="n" value="${have}" min="1" max="${have}" step="1"></div>` : "")
    + `<p class="hint">${esc(L(item.system.treasure ? "KNAVERY.Sell.TreasureHint" : "KNAVERY.Sell.HalfHint"))}</p>`;
  const n = await foundry.applications.api.DialogV2.prompt({
    classes: ["knavery", "knavery-sell"],
    window: { title: F("KNAVERY.Sell.Title", { name: item.name }), icon: "fa-solid fa-coins" },
    content,
    render: (_e, dialog) => {
      const input = dialog.element.querySelector('input[name="n"]');
      const out = dialog.element.querySelector(".kn-sell-price");
      input?.addEventListener("input", () => {
        const k = Math.min(have, Math.max(1, Math.floor(Number(input.value) || 1)));
        out.textContent = priceLine(k);
      });
    },
    ok: {
      label: "KNAVERY.Sell.Ok", icon: "fa-solid fa-coins",
      callback: (_e, b) => Math.min(have, Math.max(1, Math.floor(Number(b.form.elements.n?.value ?? have) || 1))),
    },
    rejectClose: false,
  });
  if (!n) return null;
  // Re-read: the stack may have changed, or gone, while the window was open.
  if (!actor.items.has(item.id)) return null;
  const left = Math.max(1, item.system.quantity ?? 1);
  const sold = Math.min(n, left);
  const price = sellPrice(item, sold);
  await actor.update({ "system.coins": (actor.system.coins ?? 0) + price }, { knNoLog: true });
  if (sold >= left) await item.delete({ knNoLog: true });
  else await item.update({ "system.quantity": left - sold }, { knNoLog: true });
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    whisper: whisperOwners(actor),
    content: `<div class="knavery-roll-card kind-sell"><p class="card-note"><i class="fas fa-coins"></i> ${esc(P("KNAVERY.Sell.Sold", sold, { name: item.name, price }))}</p></div>`,
  });
  return price;
};
