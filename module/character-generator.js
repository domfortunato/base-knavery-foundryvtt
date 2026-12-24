/**
 * Character creation: the data side. The one-window builder (character-builder.js)
 * rolls and picks through the helpers here, and its Create hands the whole build to
 * buildCharacter; the Game Master's Blank Sheet keeps an empty sheet with Char Gen Mode.
 *
 * Generation, level by level:
 *   1. The player places 3 points in the abilities (more than one in a score
 *      is allowed), or lets 3d6 decide: each die adds +1 to the ability
 *      matching its face (1 STR … 6 CHA).
 *   2. For each level above 1: +1 to three different abilities, and reroll
 *      max HP with one d6 per level (no higher than before -> old max + 1).
 *   3. XP set to the chosen level's threshold.
 *   4. Two careers from the Careers table, with their starting items.
 *   5. 3d6 × 10 coins and the standard kit; one random spellbook per point of
 *      INT the character starts with (levels above the first add none).
 *   6. Name, traits and portrait from the tables and galleries.
 *
 * Every table is a shell until the GM fills it. A step whose table is empty is
 * skipped and listed on the summary card, never faked.
 */
import { builtInName } from "./names.js";
import {
  ABILITIES, ABILITY_MAX, CREATION_POINTS, FLAG_SCOPE, GEAR_1E_PACK, LEVEL_UP_ABILITIES, LEVELS, LOWEST_DIE_MAX, SETTINGS_NS,
  SLOT_BASE, STARTING_COINS, SYS_PATH, SYSTEM_ID, TABLES,
} from "./config.js";
import {
  drawFrom, drawRowExcept, drawUntil, englishRowText, isPlaceholder, pickFromList, plainText, realResults, findTable, resultText, spellTableName,
} from "./compendium.js";
import { docKey, keyOf, kindOfWords } from "./keys.js";
import { hackBundle, slotsForItem } from "./documents/actor.js";
import { esc, F, L, listOf } from "./i18n.js";
import { applyHpStep, firstHpDie, hpStepBounds, randomAbilityPicks, rollLevelHp } from "./level-up.js";
import { levelLadder } from "./data-models.js";
import { randomPortraitPair } from "./art.js";
import { emit, onSocket } from "./socket.js";
import { isDutyGM, whenDutyGM } from "./duty.js";
import { mayEditCareers } from "./edit-gates.js";
import { traitShown } from "./settings.js";
import { coinsPerSlot, creationAbilities, currentRules, failedCareer, setting, startingKit, takeFiveHp, usesCareers, usesPrices1e } from "./rules.js";
import { ammoOf, isAmmoFor, kindOf as ammoKind } from "./ammo.js";
import { careersInOrder } from "./homebrew.js";
import { fromOtherPriceList, isGenericWeapon, oneHandDamage } from "./weapons.js";

/** A career's art: a tied scroll (user, 2026-11-14). Careers made earlier carry the shattered heart. */
export const CAREER_ICON = `${SYS_PATH}/icons/career.svg`;
const OLD_CAREER_ICON = `${SYS_PATH}/icons/background.svg`;

/** The active GM swaps the old career art for the scroll, on world and actor careers. */
export const updateCareerIcons = async () => {
  if (!isDutyGM()) return;
  const stale = (i) => i.type === "career" && i.img === OLD_CAREER_ICON;
  const fix = (i) => ({ _id: i.id, img: CAREER_ICON });
  const world = game.items.filter(stale).map(fix);
  if (world.length) await Item.implementation.updateDocuments(world);
  for (const actor of game.actors) {
    const updates = actor.items.filter(stale).map(fix);
    if (updates.length) await actor.updateEmbeddedDocuments("Item", updates, { knNoLog: true });
  }
};

/** A creation card, whispered to the GM and the owners: a title, its lines, and the dice behind them. */
export const postGenerationCard = (actor, title, notes, rolls = []) => ChatMessage.create({
  speaker: ChatMessage.getSpeaker({ actor }),
  whisper: game.users.filter((u) => u.isGM || actor.testUserPermission(u, "OWNER")).map((u) => u.id),
  rolls,
  content: `<div class="knavery-roll-card kind-generation"><header class="card-title"><h3><i class="fas fa-dice-d6"></i> `
    + `${esc(title)}</h3></header><ul>${notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></div>`,
  flags: { [FLAG_SCOPE]: { generation: true } },
});

/**
 * Standard kit every PC may take, looked up by name in the gear packs. Knave 2e p4 makes it an
 * offer, whatever the knave can carry, so each row carries a take key the builder's boxes and
 * picks.kitTake speak (user, 2026-12-22, "players should be able to select").
 * Nothing is given unasked (user, 2026-12-23): the builder's rows start unticked, and the GM
 * recommends the rations and torches (`recommended`), which Roll Everything takes.
 */
export const STANDARD_KIT = [
  { key: "rations", name: "Rations", quantity: 2, recommended: true },
  { key: "rope", name: "Rope (50')", quantity: 1 },
  { key: "torches", name: "Torch", quantity: 2, recommended: true },
];

/** Knave 1e's kit (p1): the weapon is the player's choice, the rest is rolled. */
export const KNAVE_1E_KIT = [{ key: "rations", name: "Rations", quantity: 2 }];

/**
 * The shipped item each item kind (keys.js) stands for, looked up by name: a career's "10 candles" reaches the
 * Candles through the kind's word when no item carries the name itself (findCountedItem; user, 2026-12-20).
 */
const KIND_ITEMS = {
  rations: "Rations", torch: "Torch", candle: "Candles", lantern: "Lantern",
  arrows: "Arrows", "sling-stones": "Sling Stones", bolts: "Crossbow Bolts",
};

/**
 * The 2e kit's ammo, by the ammo kind a ranged weapon shoots (ammo.js), looked up by name like the rest of the kit:
 * the quiver's arrows for a bow (Knave 2e p4 offers the quiver to every PC who can carry it; this system offers ammo
 * only with a weapon that shoots it, the user's house rule of 2026-12-23); for a sling the 2e pack's sling stones, a
 * house change (user ruling 2026-12-13); for a crossbow the 2e pack's Crossbow Bolts, this system's addition
 * (user, 2026-12-23: Knave 2e sells no crossbow, and the 2e pack's is Knave 1e's).
 */
export const KIT_AMMO = { arrows: KIND_ITEMS.arrows, "sling-stones": KIND_ITEMS["sling-stones"], bolts: KIND_ITEMS.bolts };
/** How many of each: the book's quiver holds 20 arrows (Knave 2e p4). */
export const KIT_AMMO_COUNT = 20;

/** The slots a purse of `coins` fills, as the sheet counts them (data-models.js). */
/**
 * The kit's ammo kind a ranged weapon shoots: the kind its Ammo names; null for a melee weapon, one shooting the GM's
 * own ammo (Darts), which the kit never brings, or one that names none: a thrown weapon, "a ranged weapon that does not
 * use ammunition" (user, 2026-12-23; before, a blank Ammo field read as arrows).
 */
export const kitAmmoKind = (w) => {
  if (w?.type !== "weapon" || w.system?.attackType !== "ranged") return null;
  const spec = ammoOf(w);
  const kind = spec ? ammoKind(spec) : null;
  return KIT_AMMO[kind] ? kind : null;
};

export const kitCoinSlots = (coins) => (setting("coins-take-slots", true) !== false
  ? Math.floor(Math.max(0, Number(coins) || 0) / coinsPerSlot()) : 0);

/**
 * Fit the optional picks into a knave's slots (user, 2026-12-23: the kit "should not allow you to fill more slots than
 * the PC has available"): `optional` oldest first, each with its `slots`; the newest are set aside until `fixed` plus
 * the rest fit `max`. What is never optional (careers' items, spellbooks, Knave 1e's kit) is in `fixed`, and may itself
 * overfill. Pure: returns { kept, dropped }, dropped oldest first.
 */
export const fitOptional = (max, fixed, optional) => {
  const kept = [...optional];
  const dropped = [];
  let total = fixed + kept.reduce((n, o) => n + (Number(o.slots) || 0), 0);
  while (total > max && kept.length) {
    const o = kept.pop();
    dropped.unshift(o);
    total -= Number(o.slots) || 0;
  }
  return { kept, dropped };
};

/**
 * Item packs in lookup order: the world's price list first (Knave 1e's gear-1e, or the rest),
 * so a name both lists know ("Shield") resolves to the price list's item.
 */
const itemPacks = ({ only = false } = {}) => {
  const packs = game.packs.filter((p) => p.documentName === "Item");
  const mine = (p) => (p.collection === GEAR_1E_PACK) === usesPrices1e();
  return only ? packs.filter(mine) : [...packs.filter(mine), ...packs.filter((p) => !mine(p))];
};

/** Every weapon a new character may choose (Knave 1e kit, Knave 2e p4's grant): world items and the Item compendia, by name. */
export const weaponChoices = async () => choicesOfType("weapon");

/** Every armor piece a new knave may take (Knave 2e p4): world items and the price list's pack, by name. */
export const armorChoices = async () => choicesOfType("armor");

/** What a slot count reads in a pack's index, so a pick list can say what fits without loading a document. */
const SLOT_FIELDS = ["system.slots", "system.quantity", "system.bundle", "system.weightless"];

/** What the kit picker shows of a weapon (user, 2026-12-23: its damage, and its section: weapons.js), and the generic flag. */
const CHOICE_FIELDS = [
  ...SLOT_FIELDS, "system.damage", "system.hands", "system.attackType", "system.ammoType", "system.oneHandDamage", `flags.${FLAG_SCOPE}.generic`,
];

/**
 * One choice: the name, picture and slots, and for a weapon its damage, hands, way of attacking and its one-handed
 * damage (weapons.js: the Longsword's d6), null for none. Its slots are read again each time (from `src`, a world item or
 * an index entry's fields), so a Homebrew rule switched while the builder is open (Crossbows take two slots) shows at once.
 */
const choiceOf = (d, src) => {
  const choice = {
    name: d.name, img: d.img,
    ...(d.type === "weapon" ? {
      damage: String(d.system?.damage ?? ""), hands: Number(d.system?.hands) || 1, attackType: d.system?.attackType ?? "melee",
      oneHand: oneHandDamage(d),
    } : {}),
  };
  return Object.defineProperty(choice, "slots", { get: () => slotsForItem(src), enumerable: true });
};

/**
 * The world's items of `type` and the price list's own (a 1e world chooses a dagger or a sword), by name, each with the
 * slots it fills (user, 2026-12-23: the builder shows what would not fit). The price list's generic "One-Handed Weapon"
 * and "Two-Handed Weapon" are left out for the named weapons (weapons.js isGenericWeapon; user, 2026-12-23).
 */
const choicesOfType = async (type) => {
  const seen = new Map();
  for (const i of game.items.filter((it) => it.type === type && !isGenericWeapon(it) && !fromOtherPriceList(it))) {
    seen.set(i.name, choiceOf(i, i));
  }
  for (const pack of itemPacks({ only: true })) {
    const index = await pack.getIndex({ fields: CHOICE_FIELDS });
    for (const e of index.filter((x) => x.type === type && !isGenericWeapon(x))) {
      if (!seen.has(e.name)) seen.set(e.name, choiceOf(e, { type: e.type, name: e.name, system: e.system ?? {} }));
    }
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
};

/** The most weapons and armor pieces one build may take through Knave 2e p4's grant (the slots run out far earlier). */
export const ARMS_MAX = 16;

/**
 * The level every new character starts at: one setting, on the dashboard's Toggles page (user, 2026-12-12, after
 * Pumpkin Coach; before, a lowest and a highest under Configure Settings, and the player chose between them). Its key
 * stays `min-creation-level`, so a world keeps the lowest level it had.
 */
/**
 * The GM's limit on a new knave's spellbooks (user, 2026-12-24; the Toggles page's select, setting
 * `starting-spellbooks`): a whole number 0 to 10, or null for none (one per point of INT).
 */
export const spellbookLimit = () => {
  const v = Number(game.settings.get(SETTINGS_NS, "starting-spellbooks"));
  return Number.isInteger(v) && v >= 0 ? v : null;
};

/**
 * How many spellbooks a new knave starts with: one per point of the INT it starts with, its level raises included
 * (user, 2026-12-24: "created with 4 int but was only [given] three"; Knave 2e p4 gives a level-1 knave one per point),
 * at most the GM's limit; Knave 1e's kit none (p1). `limited` when the limit cut the count.
 */
export const startingSpellCount = (int) => {
  if (startingKit() === "knave1e") return { n: 0, limited: false };
  const want = Math.max(0, Number(int) || 0);
  const cap = spellbookLimit();
  return cap !== null && cap < want ? { n: cap, limited: true } : { n: want, limited: false };
};

export const startLevel = () => Math.min(LEVELS.length, Math.max(1, Number(game.settings.get(SETTINGS_NS, "min-creation-level")) || 1));

/**
 * The Game Master's coins formula for a start above level 1 (user, 2026-12-22): a roll rolled
 * once per level above the first, added to the starting coins in both editions. Blank, or a
 * formula Roll cannot parse, adds nothing. Set on the dashboard's Toggles page.
 */
export const levelCoinsFormula = () => {
  const f = String(game.settings.get(SETTINGS_NS, "level-coins") ?? "").trim();
  return f && Roll.validate(f) ? f : "";
};

/** The formula's coins for a start at `level`: one roll per level above the first, never below 0. */
export const rollLevelCoins = async (level) => {
  const f = levelCoinsFormula();
  if (!f) return 0;
  let total = 0;
  for (let l = 2; l <= (Number(level) || 1); l++) total += Math.max(0, (await new Roll(f).evaluate()).total);
  return Math.round(total);
};

/** The formula's floor and ceiling over the levels above the first (the socket's coin bounds). */
export const levelCoinsBounds = async (level) => {
  const f = levelCoinsFormula();
  const n = Math.max(0, (Number(level) || 1) - 1);
  if (!f || !n) return [0, 0];
  const lo = Math.max(0, (await new Roll(f).evaluate({ minimize: true })).total);
  const hi = Math.max(0, (await new Roll(f).evaluate({ maximize: true })).total);
  return [Math.round(lo * n), Math.round(hi * n)];
};

/* -------------------------------------------- */
/*  Item lookups                                 */
/* -------------------------------------------- */

/**
 * The first Item standing for any of `names`, in findItemByName's order: world items by name, then by key; then each
 * pack of `packs` (every Item pack, the price list's first), by key, then by name. Null when none does.
 */
const findFirstItem = async (names, { type = null, packs = itemPacks() } = {}) => {
  const lcs = names.map((n) => String(n).trim().toLowerCase());
  const keys = names.map(keyOf);
  const typed = (e) => !type || e.type === type;
  const byName = (e) => lcs.includes(e.name?.toLowerCase()) && typed(e);
  const byKey = (e) => keys.includes(docKey(e)) && typed(e);
  // A world copy of the other price list's weapon gives way to the price list's own (weapons.js; 2026-12-23).
  const mine = (e) => !fromOtherPriceList(e);
  const world = game.items.find((e) => byName(e) && mine(e)) ?? game.items.find((e) => byKey(e) && mine(e));
  if (world) return world;
  for (const pack of packs) {
    const entry = pack.index.find(byKey) ?? pack.index.find(byName);
    if (entry) return pack.getDocument(entry._id);
  }
  return null;
};

/**
 * Find an Item by its English name: world items first (by name, then by key), then Item
 * compendia (by key, then by name), so a translated compendium entry is still found (keys.js).
 */
export const findItemByName = (name, type = null) => findFirstItem([name], { type });

/** The system's own gear packs (both price lists), the price list's first. */
const ownGearPacks = () => itemPacks().filter((p) => p.collection === `${SYSTEM_ID}.gear` || p.collection === GEAR_1E_PACK);

const itemData = (doc, overrides = {}) => {
  const data = doc.toObject();
  delete data._id;
  foundry.utils.mergeObject(data, overrides);
  // Where it came from, the way core's fromCompendium records it (v14 reads
  // `_stats.compendiumSource`; the old `flags.core.sourceId` is read by nothing).
  if (doc.pack) foundry.utils.setProperty(data, "_stats.compendiumSource", doc.uuid);
  return data;
};

/*
 * Career items become the shop's items (user, 2026-12-20): a starting item whose whole text finds nothing, but which
 * reads as a count ("10 candles") or a length ("50’ rope"), is the shop's item it names.
 */

/**
 * The ways a starting item carries a count, as [pattern, count group, name group]: "10 candles", "10x candles",
 * "Candles x10", "Candles×10" (as a stack reads on the sheet), "Candles (10)", and "Candles, 5" (Knave 1e's gear
 * tables). A length is no count: "10’ pole" has no space after its number, and "Rope (50')" no bare number.
 */
const COUNT_FORMS = [
  [/^(\d{1,3})\s*[x×](?=\s)\s*(.+)$/iu, 1, 2],
  [/^(\d{1,3})\s+(\p{L}.*)$/u, 1, 2],
  [/^(.+?)\s+[x×]\s*(\d{1,3})$/iu, 2, 1],
  [/^(.+?)×(\d{1,3})$/u, 2, 1],
  [/^(.+?)\s*\(\s*[x×]?\s*(\d{1,3})\s*\)$/iu, 2, 1],
  [/^(.+?),\s*(\d{1,3})$/u, 2, 1],
];

/** A starting item's count, 1 to 999, and the name counted ("10 candles": {count: 10, name: "candles"}), or null. */
export const countedName = (text) => {
  const s = String(text ?? "").trim();
  for (const [re, c, n] of COUNT_FORMS) {
    const m = re.exec(s);
    if (!m) continue;
    const count = Number(m[c]);
    const name = m[n].trim();
    if (count >= 1 && count <= 999 && /\p{L}/u.test(name)) return { count, name };
  }
  return null;
};

/** A length's unit: ’, ′ or ', or ft, foot or feet. */
const LENGTH_UNIT = String.raw`(?:['’′]|ft\b\.?|feet\b|foot\b)`;
/**
 * The ways a starting item carries a length, as [pattern, length group, name group]: "50’ rope", "10 ft pole",
 * "10-foot pole", "50 feet of rope"; and "Rope, 50ft" (Knave 1e's gear tables), "Rope 50'", "Rope (50 ft)".
 */
const LENGTH_FORMS = [
  [new RegExp(String.raw`^(\d{1,4})[\s-]*${LENGTH_UNIT}\s*(?:of\s+)?(\p{L}.*)$`, "iu"), 1, 2],
  [new RegExp(String.raw`^(\p{L}.*?)[\s,]*\(?\s*(\d{1,4})\s*${LENGTH_UNIT}\s*\)?$`, "iu"), 2, 1],
];

/** A starting item's length in feet and the thing measured ("50’ rope": {feet: 50, name: "rope"}), or null. */
export const measuredName = (text) => {
  const s = String(text ?? "").trim();
  for (const [re, f, n] of LENGTH_FORMS) {
    const m = re.exec(s);
    if (!m) continue;
    const feet = Number(m[f]);
    const name = m[n].trim();
    if (feet >= 1 && /\p{L}/u.test(name)) return { feet, name };
  }
  return null;
};

/**
 * Whether an item holds more than one to a slot: its Per slot, or for rations and torches the GM's Hacks bundle
 * (documents/actor.js hackBundle). A count names only such an item, so a count up to its Per slot keeps the row's one
 * slot; a larger count takes the slots it needs (30 candles, 3).
 */
const holdsSeveral = (doc) => (hackBundle(doc) ?? Math.max(1, Number(doc?.system?.bundle) || 1)) > 1;

/** The forms of a counted name to look up: as written, then without "s", without "es", and "ies" as "y". */
const nameForms = (name) => {
  const forms = [name];
  if (/s$/i.test(name)) forms.push(name.slice(0, -1));
  if (/es$/i.test(name)) forms.push(name.slice(0, -2));
  if (/ies$/i.test(name)) forms.push(`${name.slice(0, -3)}y`);
  return [...new Set(forms)].filter((f) => /\p{L}/u.test(f));
};

/**
 * The plain gear (type item) a counted name stands for, if it holds more than one to a slot: each name form in
 * findItemByName's order (world items, then every Item pack, the price list's first), then, for a kind's word
 * ("candles", "arrows", a language file's words: keys.js kindOfWords), the kind's item (KIND_ITEMS) among the world
 * items and the system's own gear packs, so a module's item cannot stand in for it. The first item a lookup finds
 * decides: one that holds one to a slot (the GM's own "Candles" at Per slot 1) is passed over for the next form.
 */
const findCountedItem = async (name) => {
  for (const form of nameForms(name)) {
    const doc = await findFirstItem([form], { type: "item" });
    if (doc && holdsSeveral(doc)) return doc;
  }
  const kind = kindOfWords(name);
  if (!KIND_ITEMS[kind]) return null;
  const doc = await findFirstItem([KIND_ITEMS[kind]], { type: "item", packs: ownGearPacks() });
  return doc && holdsSeveral(doc) ? doc : null;
};

/**
 * The shop's item a starting item names with a count or a length, as item data, or null. A count gives the counted
 * item (findCountedItem) with that quantity, its slots by its own Per slot ("30 candles" fill 3); a length gives the
 * plain gear named "<Name> (<n>')" or "<Name> (<n> ft)", as the two price lists name their rope, pole, chain and
 * twine, in findItemByName's order, quantity 1.
 */
const shopItemFor = async (text) => {
  const counted = countedName(text);
  const stack = counted ? await findCountedItem(counted.name) : null;
  if (stack) return itemData(stack, { system: { quantity: counted.count } });
  const measured = measuredName(text);
  const names = measured ? [`${measured.name} (${measured.feet}')`, `${measured.name} (${measured.feet} ft)`] : [];
  const length = names.length ? await findFirstItem(names, { type: "item" }) : null;
  return length ? itemData(length, { system: { quantity: 1 } }) : null;
};

/**
 * A starting-item entry (a UUID or a name) to item data; unknown names become plain items.
 * The whole text first (a UUID, then an item by name or key), then a count or a length naming the shop's item.
 */
export const resolveStartingItem = async (entry) => {
  const s = String(entry ?? "").trim();
  if (!s) return null;
  if (/^(Compendium|Item)\./.test(s)) {
    const doc = await fromUuid(s).catch(() => null);
    if (doc?.documentName === "Item") return itemData(doc);
  }
  const doc = await findItemByName(s);
  if (doc) return itemData(doc);
  const shop = await shopItemFor(s);
  if (shop) return shop;
  return { name: s, type: "item", img: `${SYS_PATH}/icons/generic-item.svg`, system: { slots: 1, quantity: 1 } };
};

/* -------------------------------------------- */
/*  Careers                                      */
/* -------------------------------------------- */

/** A career's key from its name, in any script (keys.js keyOf); a random one when nothing is left. */
const slug = (s) => keyOf(s) || foundry.utils.randomID(6);

/**
 * Add a career Item to an actor. In Char Gen Mode its starting items come too,
 * and each feature field is seeded with its initial value.
 */
export const addCareer = async (actor, career, { grantItems = null, knNoLog = false, sort = null, leave = null } = {}) => {
  const data = career instanceof Item ? itemData(career) : foundry.utils.deepClone(career);
  data.system ??= {};
  data.system.key ||= slug(data.name);
  // After the knave's other careers, or the place of the one it replaces, so Career 2 stays Career 2 (the Failed
  // Career rule, homebrew.js careersInOrder).
  data.sort = sort ?? (Math.max(0, ...careersInOrder(actor).map((c) => c.sort ?? 0)) + CONST.SORT_INTEGER_DENSITY);
  // `knNoLog` from generation, whose summary card already lists what it gave.
  const [created] = await actor.createEmbeddedDocuments("Item", [data], { knNoLog });
  const seed = {};
  for (const f of created.system.features ?? []) {
    if (!f.key) continue;
    const v = f.type === "number" || f.type === "track" ? Number(f.initial) || 0
      : f.type === "checkbox" ? f.initial === "true" : f.initial;
    seed[`system.features.${created.system.key}.${f.key}`] = v;
  }
  if (Object.keys(seed).length) await actor.update(seed, { knNoLog: true });
  const grant = grantItems ?? actor.system.generationEnabled === true;
  if (grant && created.system.startingItems?.length) {
    // What the builder's player left behind (user, 2026-12-23), by its place in the career's list.
    const skip = new Set(Array.isArray(leave) ? leave : []);
    const items = (await Promise.all(created.system.startingItems.map((s, at) => (skip.has(at) ? null : resolveStartingItem(s)))))
      .filter(Boolean);
    // Marked with the career and kept on their own rows (never stacked onto what
    // the Knave already carries), so changing the career takes back exactly these.
    // A counted stack too: two careers' Candles ×10 are two rows (user, 2026-12-20).
    for (const data of items) foundry.utils.setProperty(data, `flags.${FLAG_SCOPE}.fromCareer`, created.id);
    if (items.length) await actor.createEmbeddedDocuments("Item", items, { knNoLog });
  }
  return created;
};

/**
 * A Careers table result to a career. A result linked to a career Item uses
 * it; a text row reads "Name: item, item, item" (the format the importer
 * documents) and becomes a plain career with those starting items.
 */
export const careerFromResult = async (result, text) => {
  if (result?.documentUuid) {
    const doc = await fromUuid(result.documentUuid).catch(() => null);
    if (doc?.type === "career") return doc;
  }
  const [name, rest] = String(text).split(/:\s*/, 2);
  return {
    name: name.trim() || text,
    type: "career",
    img: CAREER_ICON,
    system: {
      startingItems: rest ? rest.split(/\s*,\s*/).filter(Boolean) : [],
      source: result?.parent?.name ?? "",
    },
  };
};

/** A career from the Careers table whose name is not in `avoid`, or null. */
export const drawCareerExcept = (avoid = []) => drawUntil(TABLES.careers, async (r) => {
  const c = await careerFromResult(r.result, r.text);
  return avoid.includes(c.name) ? null : c;
});

/** Remove a career, its feature values and the items it gave that the Knave still carries. */
export const removeCareer = async (actor, career) => {
  const given = actor.items.filter((i) => i.getFlag(FLAG_SCOPE, "fromCareer") === career.id).map((i) => i.id);
  const key = career.system.key;
  await actor.deleteEmbeddedDocuments("Item", [career.id, ...given]);
  if (key && actor.system.features?.[key] !== undefined) {
    await actor.update({ [`system.features.${key}`]: foundry.data.operators.ForcedDeletion.create() }, { knNoLog: true });
  }
};

/**
 * Swap a career for another, taking back the old one's items and giving the
 * new one's. Players may only while the character is level 1, in Char Gen Mode.
 */
export const replaceCareer = async (actor, old, replacement) => {
  if (!mayEditCareers(actor)) return ui.notifications.warn("KNAVERY.Notify.CareersLocked", { localize: true });
  if (!old || !replacement) return null;
  // The replacement takes the old one's place: the careers are numbered apart first (an older knave's may all sort 0).
  const order = careersInOrder(actor);
  if (order.some((c, i) => i > 0 && (c.sort ?? 0) <= (order[i - 1].sort ?? 0))) {
    await actor.updateEmbeddedDocuments("Item", order.map((c, i) => ({ _id: c.id, sort: (i + 1) * CONST.SORT_INTEGER_DENSITY })), { knNoLog: true });
  }
  const sort = old.sort;
  await removeCareer(actor, old);
  return addCareer(actor, replacement, { grantItems: true, sort });
};

/** The pick-list for careers: career Items everywhere, plus Careers table rows. */
export const pickCareerItem = async (actor) => {
  const career = await chooseCareer();
  if (career) return addCareer(actor, career);
};

/**
 * Every career a knave may take: career Items everywhere, plus Careers table rows.
 * Each option's value resolves anywhere through resolveCareerChoice (a row id or a uuid),
 * so the builder's selects and a player's request speak the same language.
 */
export const careerChoiceList = async () => {
  const options = [];
  for (const i of game.items.filter((it) => it.type === "career")) {
    options.push({ value: i.uuid, label: i.name, img: i.img });
  }
  for (const pack of game.packs.filter((p) => p.documentName === "Item")) {
    const index = await pack.getIndex({ fields: ["type"] });
    for (const e of index.filter((x) => x.type === "career")) {
      options.push({ value: `Compendium.${pack.collection}.Item.${e._id}`, label: e.name, img: e.img, prefix: pack.title });
    }
  }
  const table = await findTable(TABLES.careers);
  for (const r of realResults(table)) {
    options.push({ value: `row:${r.id}`, label: plainText(resultText(r)), prefix: `${r.range[0]}` });
  }
  return options;
};

/** A career option's value back to a career: a Careers-table row id, or a career Item's uuid. Null when it is neither. */
export const resolveCareerChoice = async (value) => {
  if (typeof value !== "string" || value.length > 200) return null;
  if (value.startsWith("row:")) {
    const table = await findTable(TABLES.careers);
    const r = table?.results.get(value.slice(4));
    return r && !isPlaceholder(r) ? careerFromResult(r, plainText(resultText(r))) : null;
  }
  const doc = await fromUuid(value).catch(() => null);
  return doc?.type === "career" ? doc : null;
};

/** The career pick-list, returning the chosen career (an Item, or career data from a table row) without adding it. */
export const chooseCareer = async () => {
  const options = await careerChoiceList();
  if (!options.length) return ui.notifications.warn("KNAVERY.Notify.NoCareers", { localize: true });
  const chosen = await pickFromList(options, { title: L("KNAVERY.PickCareer") });
  return chosen ? resolveCareerChoice(chosen) : null;
};

/* -------------------------------------------- */
/*  Generation                                   */
/* -------------------------------------------- */

/**
 * A first name and a surname. The book builds a surname from two halves
 * ("Adder-" + "bald"): a Surnames draw ending in "-" is joined to one from
 * Surname Endings, or loses its hyphen when the world has no such table.
 * The system's own list (names.js) while the Names table is still an empty shell.
 */
export const rollNameParts = async ({ warn = false } = {}) => {
  const first = await drawFrom(TABLES.namesA, { warn });
  if (!first) {
    const [a, b] = builtInName().split(" ");
    return { first: a, last: b };
  }
  let last = (await drawFrom(TABLES.surnames, { warn: false }))?.text ?? null;
  if (last?.endsWith("-")) {
    const end = (await drawFrom(TABLES.surnameEndings, { warn: false }))?.text;
    last = end ? last.slice(0, -1) + end.replace(/^-/, "") : last.slice(0, -1);
  }
  return { first: first.text, last: last ?? "" };
};

export const rollFullName = async (options = {}) => {
  const { first, last } = await rollNameParts(options);
  return [first, last].filter(Boolean).join(" ");
};

/**
 * The starting-gear tables' words for items the 1e price list names otherwise (both Knave 1e, p2-p3).
 * A count is a bundle: five torches share a slot.
 */
export const GEAR_1E_ALIASES = {
  "Rope, 50ft": { name: "Rope (50 ft)" }, "Candles, 5": { name: "Candle (4 hours)", quantity: 5 },
  "Chain, 10ft": { name: "Chain (10 ft)" }, "Chalk, 10": { name: "Chalk (10 pieces)" }, "Lamp oil": { name: "Lamp Oil (4 hours)" },
  "Padlock": { name: "Padlock and Key" }, "Mirror": { name: "Mirror (small, silver)" }, "Pole, 10ft": { name: "Pole (10 ft)" },
  "Tent": { name: "Tent (personal)" }, "Spikes, 5": { name: "Spike (iron)", quantity: 5 }, "Torches, 5": { name: "Torch (1 hour)", quantity: 5 },
  "Grease": { name: "Black Grease" }, "Caltrops": { name: "Caltrops (bag)" }, "Fishing rod": { name: "Fishing Rod/Tackle" },
  "Marbles": { name: "Glass Marbles (bag)" }, "Glue": { name: "Glue (bottle)" }, "Tongs": { name: "Iron Tongs" },
  "Nails": { name: "Nails (12)" }, "Incense": { name: "Incense (packet)" }, "Sponge": { name: "Large Sponge" },
  "Bottle": { name: "Bottle/Vial" }, "Tar pot": { name: "Tar (pot)" }, "Twine": { name: "Twine (300 ft)" },
  "Blank book": { name: "Book (Blank)" }, "Cook pots": { name: "Cookpots" }, "Face paint": { name: "Face Paint/Makeup" },
  "Instrument": { name: "Musical Instrument" }, "Quill & Ink": { name: "Quill and Ink" },
};

/** Knave 1e armor, by its defense: 12/13/14 is 11 + 1/2/3, so 1/2/3 armor points (and as many slots). */
const KNAVE_1E_ARMOR = { Gambeson: 1, Brigandine: 2, Chain: 3 };

/**
 * The Knave 1e starting gear: armor, helmet and shield, two dungeoneering
 * items and one from each General Gear table. Items the gear packs know by
 * name (Gambeson, Helmet, Shield, Crowbar…) come from them; the rest are
 * plain one-slot items. Returns {items, names}.
 *
 * A shipped row keeps its English text in `flags.base-knavery.en`, so a translated table still
 * gives the item its English row names (found by key, keys.js); the names shown are the row's own. A table pasted in
 * another language with the importer's Use as has no such flag: its row reads as the shipped row of the same range
 * (compendium.js englishRowText). Helmet and Shield are named as the gear pack names them.
 *
 * Off the 1e price list (the aliases are its names), a row the gear packs do not know by name may still name the
 * shop's item with a count or a length, as a career's starting item does (shopItemFor; user, 2026-12-20): "Candles,
 * 5" is Candles ×5, "Chalk, 10" Chalk ×10, "Rope, 50ft" the Rope (50'); "Torches, 5" a Torch ×5 only while the GM's
 * Torches per slot holds more than one.
 */
/** The six draws of the Knave 1e starting gear, in order: armor, helmets, dungeoneering twice, each General Gear. */
export const gear1eSlotTables = () => {
  const T = TABLES.gear1e;
  return [T.armor, T.helmets, T.dungeon, T.dungeon, T.general1, T.general2];
};

/** Draw the six gear rows: [{t, id, en, label}], t the slot in gear1eSlotTables. A missing table draws nothing. */
export const drawKnave1eGearRows = async () => {
  const rows = [];
  for (const [t, name] of gear1eSlotTables().entries()) {
    const r = await drawFrom(name, { warn: false });
    if (!r) continue;
    rows.push({ t, id: r.result.id, en: await englishRowText(r, name), label: r.text });
  }
  return rows;
};

/** The rows a player's builder sent, each checked against its own table; an unknown row is drawn afresh. */
export const validGearRows = async (rows) => {
  if (!Array.isArray(rows)) return null;
  const tables = gear1eSlotTables();
  const out = [];
  for (const [t, name] of tables.entries()) {
    const sent = rows.find((x) => x?.t === t && typeof x.id === "string");
    const table = await findTable(name);
    const result = sent && table ? table.results.get(sent.id) : null;
    if (result && !isPlaceholder(result)) {
      const text = plainText(resultText(result));
      out.push({ t, id: result.id, en: await englishRowText({ result, text, table }, name), label: text });
    } else if (table && realResults(table).length) {
      const r = await drawFrom(name, { warn: false });
      if (r) out.push({ t, id: r.result.id, en: await englishRowText(r, name), label: r.text });
    }
  }
  return out;
};

/** Resolve drawn gear rows to items: {items, names}. */
export const gearFromRows = async (rows) => {
  const picks = []; // { name: the English row text, label: as the table reads }
  for (const { en, label } of rows) {
    if (en === "Helmet and Shield") picks.push({ name: "Helmet" }, { name: "Shield" });
    else if (!["No armor", "None"].includes(en)) picks.push({ name: en, label });
  }
  const items = [];
  const names = [];
  for (const { name, label } of picks) {
    // On the 1e price list the gear comes from it (with its price and quality), by the list's own name.
    const alias = usesPrices1e() ? GEAR_1E_ALIASES[name] : null;
    const known = await findItemByName(alias?.name ?? name);
    const shown = label ?? known?.name ?? name;
    names.push(shown);
    if (known && alias?.quantity) items.push(itemData(known, { system: { quantity: alias.quantity, bundle: alias.quantity } }));
    else if (known) items.push(itemData(known));
    else if (KNAVE_1E_ARMOR[name]) {
      const n = KNAVE_1E_ARMOR[name];
      items.push({ name: shown, type: "armor", img: `${SYS_PATH}/icons/armor.svg`, system: { points: n, slots: n, armorType: "other" } });
    } else {
      const shop = usesPrices1e() ? null : await shopItemFor(name);
      items.push(shop ?? { name: shown, type: "item", img: `${SYS_PATH}/icons/generic-item.svg`, system: { slots: 1, quantity: 1 } });
    }
  }
  return { items, names };
};

/** The Knave 1e starting gear, drawn and resolved in one go. */
export const rollKnave1eGear = async () => gearFromRows(await drawKnave1eGearRows());

/**
 * A spell-table row as a spellbook item. A row built from the rulebook links the world
 * compendium's book and carries the spell's effect as its description.
 */
export const spellbookFromRow = async (result, text) => {
  const linked = result?.documentUuid ? await fromUuid(result.documentUuid).catch(() => null) : null;
  return linked?.type === "spellbook" ? itemData(linked)
    : {
      name: text, type: "spellbook", img: `${SYS_PATH}/icons/spellbook.svg`,
      system: { slots: 1, description: result?.description ?? "" },
    };
};

/**
 * Draw `count` spellbooks from the spell list, no spell twice and none of the rows in `held` (user, 2026-12-23):
 * {rows: [{id, item}], missing} — missing true when the table is missing or an empty shell, the builder's cue for the
 * "no spellbooks rolled" line. A list shorter than the count gives what it has.
 */
export const drawSpellRows = async (count, held = []) => {
  const name = spellTableName();
  const rows = [];
  const avoid = [...held];
  for (let i = 0; i < count; i++) {
    const r = await drawRowExcept(name, avoid);
    if (!r) return { rows, missing: !rows.length && !held.length };
    avoid.push(r.result.id);
    rows.push({ id: r.result.id, item: await spellbookFromRow(r.result, r.text) });
  }
  return { rows, missing: false };
};

/** The spell rows a player's builder sent: each id checked against the spell list, unknown ones drawn afresh. */
export const validSpellRows = async (ids, count) => {
  if (!Array.isArray(ids)) return null;
  const table = await findTable(spellTableName());
  if (!table || !realResults(table).length) return [];
  const items = [];
  // No spell twice (user, 2026-12-23): a repeated id is drawn afresh, as an unknown one is.
  const held = [];
  for (const id of ids.slice(0, count)) {
    const result = typeof id === "string" && !held.includes(id) ? table.results.get(id) : null;
    if (result && !isPlaceholder(result)) {
      held.push(result.id);
      items.push(await spellbookFromRow(result, plainText(resultText(result))));
    } else {
      const r = await drawRowExcept(spellTableName(), held);
      if (r) {
        held.push(r.result.id);
        items.push(await spellbookFromRow(r.result, r.text));
      }
    }
  }
  return items;
};

/** Every trait drawn from its table; a table still an empty shell leaves its trait out. */
export const rollTraits = async () => {
  const traits = {};
  for (const [key, table] of Object.entries(TABLES.traits)) {
    if (!traitShown(key)) continue; // Alignment and Background only while their switch is on
    const r = await drawFrom(table, { warn: false });
    if (r) traits[key] = r.text;
  }
  return traits;
};

/**
 * Knave 1e (p1): 3d6 for each ability in order, the lowest die its score. Returns
 * {values, rolls}: rolls holds each ability's three dice.
 */
export const rollLowestAbilities = async () => {
  const values = {};
  const rolls = {};
  for (const k of ABILITIES) {
    const roll = await new Roll("3d6").evaluate();
    rolls[k] = roll.dice[0].results.map((r) => r.result);
    values[k] = Math.min(...rolls[k]);
  }
  return { values, rolls, swap: null };
};

/**
 * A Knave 1e roll sent from a player's window: six rolls of three dice, and at most one swap
 * of two scores (p1). Returns it when the values follow from the dice, otherwise null.
 */
export const validRolled = (rolled) => {
  if (!rolled || typeof rolled !== "object") return null;
  const die = (d) => Number.isInteger(d) && d >= 1 && d <= LOWEST_DIE_MAX;
  const mins = {};
  for (const k of ABILITIES) {
    const r = rolled.rolls?.[k];
    if (!Array.isArray(r) || r.length !== 3 || !r.every(die)) return null;
    mins[k] = Math.min(...r);
  }
  const swap = Array.isArray(rolled.swap) && rolled.swap.length === 2 && rolled.swap[0] !== rolled.swap[1]
    && rolled.swap.every((k) => ABILITIES.includes(k)) ? [...rolled.swap] : null;
  if (swap) [mins[swap[0]], mins[swap[1]]] = [mins[swap[1]], mins[swap[0]]];
  if (!ABILITIES.every((k) => rolled.values?.[k] === mins[k])) return null;
  return { values: mins, rolls: Object.fromEntries(ABILITIES.map((k) => [k, [...rolled.rolls[k]]])), swap };
};

/** "+1 STR, +2 CON": what the three creation dice did, each face raising its ability (1 = STR … 6 = CHA). */
export const facesBumps = (faces) => {
  const n = {};
  for (const f of faces) { const k = ABILITIES[f - 1]; if (k) n[k] = (n[k] ?? 0) + 1; }
  return listOf(ABILITIES.filter((k) => n[k]).map((k) => `+${n[k]} ${L(`KNAVERY.AbilityShort.${k}`)}`));
};

/** 3d6, each face raising its ability (Knave 2e). Returns {values, faces}. The character builder's dice too. */
export const rollDiceAbilities = async () => {
  const roll = await new Roll("3d6").evaluate();
  const faces = roll.dice[0].results.map((r) => r.result);
  const values = Object.fromEntries(ABILITIES.map((k) => [k, 0]));
  for (const f of faces) values[ABILITIES[f - 1]] = Math.min(ABILITY_MAX, values[ABILITIES[f - 1]] + 1);
  return { values, faces, roll };
};

/**
 * Roll Everything's weapons and armor (user, 2026-12-22, "not assigning a weapon or armor???"):
 * Knave 2e p4 grants any the knave can carry, free, and with no window to pick in the knave is
 * armed like a player would be — a random weapon that fits what is left of the slots, only when
 * the careers brought none (a knave with a spear spends the slots on armor instead), then the
 * best body armor that fits (the most armor points, then the fewest slots), then a shield and a
 * helmet while they fit. The careers' gear counts against the slots first, and a slot is held
 * back for the purse (`coinSlots`) and for each ammo stack the knave's ranged weapons will want
 * (the first live draws all opened on the Overburdened banner). Roll Everything takes ammo only
 * for a weapon that shoots it (user, 2026-12-23: never "automatically give someone 20 arrows").
 */
const rollRandomArms = async (con, carried, careers, coinSlots = 0) => {
  let free = SLOT_BASE + Math.max(0, Number(con) || 0) - coinSlots - carried.reduce((n, i) => n + slotsForItem(i), 0);
  let armed = carried.some((i) => i.type === "weapon");
  const ammoKinds = new Set();
  const noteAmmo = (d) => {
    const kind = kitAmmoKind(d);
    if (kind) ammoKinds.add(kind);
  };
  carried.forEach(noteAmmo);
  for (const [ci, c] of careers.entries()) {
    for (const s of c.system?.startingItems ?? []) {
      const d = await resolveStartingItem(s);
      if (!d) continue;
      // The failed career's items weigh nothing on its knave (the Failed Career rule, user 2026-12-23).
      if (!(ci === 1 && failedCareer())) free -= slotsForItem(d);
      if (d.type === "weapon") armed = true;
      noteAmmo(d);
    }
  }
  free -= ammoKinds.size;
  const out = [];
  const leftAmmo = [];
  const leftKit = [];
  const add = (doc) => { out.push(itemData(doc)); free -= slotsForItem(doc); };
  if (!armed) {
    let weapons = [];
    const anyFits = async () => {
      weapons = [];
      for (const w of await weaponChoices()) {
        const doc = await findItemByName(w.name, "weapon");
        if (doc && slotsForItem(doc) <= free) weapons.push(doc);
      }
      return weapons.length > 0;
    };
    // With no weapon aboard, none of the kit's ammo can be shot: a player would leave
    // the stacks behind, the quiver first, to carry a weapon (one live draw came out
    // bare-handed holding arrows and no bow) — and after the ammo, the kit's torches and
    // rations, in that order (another draw's careers and kit filled the sack exactly, and
    // it opened bare-handed still).
    const dropOrder = ["torches", "rations"]
      .map((key) => STANDARD_KIT.find((k) => k.key === key)?.name).filter(Boolean);
    while (!await anyFits()) {
      if (ammoKinds.size) {
        const kind = ammoKinds.has("arrows") ? "arrows" : [...ammoKinds][0];
        ammoKinds.delete(kind);
        leftAmmo.push(kind);
        free += 1;
        continue;
      }
      const name = dropOrder.find((n) => carried.some((i) => i.name === n) && !leftKit.includes(n));
      if (!name) break;
      leftKit.push(name);
      free += slotsForItem(carried.find((i) => i.name === name));
    }
    if (weapons.length) {
      const pick = weapons[Math.floor(Math.random() * weapons.length)];
      add(pick);
      // A sling or crossbow pick brings its own stack too (addKitAmmo) — kept only
      // while a slot is left for it.
      const kinds = ammoKinds.size;
      noteAmmo(pick);
      if (ammoKinds.size > kinds) {
        const kind = [...ammoKinds].pop();
        if (free >= 1) {
          free -= 1;
          const i = leftAmmo.indexOf(kind);
          if (i >= 0) leftAmmo.splice(i, 1);
        } else { ammoKinds.delete(kind); leftAmmo.push(kind); }
      }
    }
  }
  const armor = [];
  for (const a of await armorChoices()) {
    const doc = await findItemByName(a.name, "armor");
    if (doc) armor.push(doc);
  }
  const body = armor
    .filter((d) => !["shield", "helmet"].includes(d.system.armorType) && slotsForItem(d) <= free)
    .sort((x, y) => (Number(y.system.points) || 0) - (Number(x.system.points) || 0) || slotsForItem(x) - slotsForItem(y));
  if (body.length) add(body[0]);
  for (const kind of ["shield", "helmet"]) {
    const piece = armor.find((d) => d.system.armorType === kind && slotsForItem(d) <= free);
    if (piece) add(piece);
  }
  return { items: out, leftAmmo, leftKit };
};

/**
 * Build a character's data at `level`. Pure data; nothing is written.
 * @returns {Promise<{system:object, careers:object[], items:object[], name:string, img:string, token:string, notes:string[]}>}
 */
export const buildCharacter = async ({ level = 1, abilities = null, rolled = null, weapon = null, hp = null, picks = null } = {}) => {
  // `picks` pins what the character builder rolled or chose (character-builder.js): the window's own Create and a
  // player's request both hand the same build back, so what was shown is what is made. Every field is optional, and
  // a player's values pass the validators (validRaises, validHpSteps, the resolvers) before they reach here.
  const p = picks ?? {};
  const notes = [];
  const lowest = creationAbilities() === "lowest";
  const placed = lowest ? null : validPoints(abilities);
  let values;
  if (lowest) {
    const r = validRolled(rolled) ?? await rollLowestAbilities();
    values = { ...r.values };
    notes.push(F("KNAVERY.Gen.AbilityLowest", {
      list: listOf(ABILITIES.map((k) => `${L(`KNAVERY.AbilityShort.${k}`)} ${Math.min(...r.rolls[k])} (${r.rolls[k].join("·")})`)),
    }));
    if (r.swap) {
      notes.push(F("KNAVERY.Gen.AbilitySwapped", { a: L(`KNAVERY.AbilityShort.${r.swap[0]}`), b: L(`KNAVERY.AbilityShort.${r.swap[1]}`) }));
    }
  } else if (placed) {
    values = { ...placed };
    // Placed by hand, or the builder's three dice (their faces ride along so the card says which
    // — and what each face did, 1 = STR … 6 = CHA; user, 2026-12-22, "makes no sense").
    notes.push(p.faces?.length ? F("KNAVERY.Gen.AbilityRoll", { faces: listOf(p.faces), list: facesBumps(p.faces) }) : F("KNAVERY.Gen.AbilityPoints", {
      list: listOf(ABILITIES.filter((k) => placed[k]).map((k) => F("KNAVERY.AbilityValue", { ability: L(`KNAVERY.AbilityShort.${k}`), value: placed[k] }))),
    }));
  } else {
    const rolled = await rollDiceAbilities();
    values = rolled.values;
    notes.push(F("KNAVERY.Gen.AbilityRoll", { faces: listOf(rolled.faces), list: facesBumps(rolled.faces) }));
  }
  const kit = startingKit();

  // Take 5 hit points (user, 2026-12-22): while the Homebrew switch is on, each level — the first included — gives 5
  // max HP, or a 1d6 roll, the player's one choice for the whole build. Off, the edition's rules as before.
  const take5 = takeFiveHp() && hp === "take5";
  const steps = take5 ? null : p.hpSteps ?? null;
  let hpMax;
  if (take5) {
    hpMax = 5;
    notes.push(F("KNAVERY.Gen.HpTook", { level: 1, max: hpMax }));
  } else {
    hpMax = steps ? steps[0] : (await new Roll(firstHpDie()).evaluate()).total;
    notes.push(F("KNAVERY.Gen.HpRoll", { level: 1, rolled: hpMax, max: hpMax }));
  }
  for (let l = 2; l <= level; l++) {
    // Each level above the first adds 1 to three different abilities (p6), placed points or rolled: the builder's
    // level rows (user, 2026-12-23), else at random.
    const raise = p.raises?.[l - 2] ?? randomAbilityPicks(values);
    if (raise) for (const k of raise) values[k] = Math.min(ABILITY_MAX, values[k] + 1);
    // Each level line carries applyHpStep's own note — kept, replaced, or the +1 — so the card
    // says what the rule did (user, 2026-12-22: "HP roll 5, max 7" read as nonsense).
    const hpStep = steps ? applyHpStep(l, hpMax, steps[l - 1]) : await rollLevelHp(l, hpMax, { take5 });
    notes.push(raise
      ? F("KNAVERY.Gen.LevelStep", { level: l, abilities: listOf(raise.map((k) => L(`KNAVERY.AbilityShort.${k}`))), hp: hpStep.note })
      : F("KNAVERY.Gen.HpLevel", { level: l, hp: hpStep.note }));
    hpMax = hpStep.max;
  }
  // One spellbook per point of the INT the knave starts with, its level raises included, up to the GM's limit
  // (startingSpellCount); the card says when the limit cut it.
  const spellCount = startingSpellCount(values.INT);
  const startingInt = spellCount.n;
  if (spellCount.limited) notes.push(F("KNAVERY.Gen.SpellLimit", { n: startingInt, int: values.INT }));

  let careers = [];
  if (Array.isArray(p.careers)) {
    careers = p.careers.slice(0, 2);
    if (usesCareers() && !careers.length) notes.push(L("KNAVERY.Gen.NoCareerTable"));
  } else {
    // Two different careers (user, 2026-12-23), as the builder and a player's request draw them.
    for (let i = 0; i < (usesCareers() ? 2 : 0); i++) {
      const c = await drawCareerExcept(careers.map((x) => x.name));
      if (!c) {
        if (!careers.length) notes.push(L("KNAVERY.Gen.NoCareerTable"));
        break;
      }
      careers.push(c);
    }
  }
  // The second is the failed career while the Failed Career rule is on (user, 2026-12-23), and the card says so.
  if (careers.length) {
    notes.push(failedCareer() && careers.length > 1
      ? F("KNAVERY.Gen.CareersFailed", { career: careers[0].name, failed: careers[1].name })
      : F("KNAVERY.Gen.Careers", { list: listOf(careers.map((c) => c.name)) }));
  }

  const items = [];
  // Knave 2e p4 makes the standard kit an offer, each row take-or-leave (user, 2026-12-22), and
  // nothing comes unasked (user, 2026-12-23): the builder's picks name what was ticked (`true`),
  // the coins taken unless unticked; Roll Everything, with no window, takes the coins and the
  // GM-recommended rations and torches. Knave 1e's kit (p1) is fixed.
  const builder = !!p.kitTake && typeof p.kitTake === "object";
  const takeOffer = (key) => (builder ? p.kitTake[key] === true : !!STANDARD_KIT.find((k) => k.key === key)?.recommended);
  const takeCoins = builder ? p.kitTake.coins !== false : true;
  const offerItems = [];
  for (const k of kit === "knave1e" ? KNAVE_1E_KIT : STANDARD_KIT) {
    if (kit !== "knave1e" && !takeOffer(k.key)) continue;
    // Knave 1e's kit comes whole, unless the builder's player left a row behind (user, 2026-12-23).
    if (kit === "knave1e" && builder && k.key && p.kitTake[k.key] === false) continue;
    const doc = await findItemByName(k.name);
    if (!doc) continue;
    const data = itemData(doc, { system: { quantity: k.quantity } });
    items.push(data);
    if (kit !== "knave1e") offerItems.push(data);
  }
  if (Array.isArray(p.spells)) {
    items.push(...p.spells.slice(0, startingInt));
  } else {
    const drawn = await drawSpellRows(startingInt);
    items.push(...drawn.rows.map((r) => r.item));
    if (drawn.missing) notes.push(L("KNAVERY.Gen.NoSpellTable"));
  }

  if (kit === "knave1e") {
    const choices = await weaponChoices();
    const chosen = choices.find((w) => w.name === weapon);
    const pick = chosen ?? choices[Math.floor(Math.random() * choices.length)];
    const doc = pick ? await findItemByName(pick.name, "weapon") : null;
    if (doc) {
      items.push(itemData(doc));
      notes.push(F(chosen ? "KNAVERY.Gen.WeaponChosen" : "KNAVERY.Gen.WeaponRandom", { name: doc.name }));
    }
  }
  if (kit === "knave1e" || kit === "careers-1e-gear") {
    const gear = p.gear ?? await rollKnave1eGear();
    items.push(...gear.items);
    if (gear.names.length) notes.push(F("KNAVERY.Gen.Knave1eGear", { list: listOf(gear.names) }));
  }

  // The purse is settled before the arms, so the random arms can leave room for the coins'
  // slots: a Knave 1e kit is rolled, not bought — no coins — though the Game Master's
  // level-coins formula (a start above level 1, user 2026-12-22) pays out in both editions.
  // A builder's pinned number is the whole purse, validated against both bounds (validCoins).
  let coins;
  let kitCoins = 0;
  if (p.coins != null) coins = p.coins;
  else {
    kitCoins = kit === "knave1e" || !takeCoins ? 0 : (await new Roll(STARTING_COINS).evaluate()).total;
    coins = kitCoins + await rollLevelCoins(level);
  }

  // Knave 2e p4: a new knave also takes any armor pieces or weapons they can carry. The builder's
  // picks land here (an empty list is a player who took none); Roll Everything sends no list at
  // all and is armed like a player would be (user, 2026-12-22, rollRandomArms above), with the
  // coins' slots and its weapons' ammo reserved so it never arrives overburdened (the first live
  // draws all landed one slot over).
  const armsItems = [];
  const setAside = [];
  let ammoLeft = [];
  if (usesCareers() && Array.isArray(p.arms)) {
    for (const n of p.arms.slice(0, ARMS_MAX)) {
      const doc = (await findItemByName(n, "weapon")) ?? (await findItemByName(n, "armor"));
      if (doc) armsItems.push(itemData(doc));
    }
  } else if (usesCareers()) {
    const armed = await rollRandomArms(values.CON, items, careers, kitCoinSlots(coins));
    // A kit row set aside for the weapon (the torches first) leaves the sack, named on the card.
    for (const name of armed.leftKit) {
      const i = items.findIndex((x) => x.name === name);
      if (i < 0) continue;
      setAside.push(items[i].name);
      offerItems.splice(offerItems.indexOf(items[i]), 1);
      items.splice(i, 1);
    }
    armsItems.push(...armed.items);
    ammoLeft = armed.leftAmmo;
  }
  items.push(...armsItems);

  // The kit's ammo: offered only for a ranged weapon aboard that shoots it (user, 2026-12-23, a house rule: Knave 2e
  // p4 offers the quiver to every knave), arrows for a bow, stones for a sling, bolts for a crossbow. The builder's
  // taken kinds; Roll Everything's, each kind its ranged weapons shoot (user, 2026-12-23: never "automatically give
  // someone 20 arrows"). A kind the knave already carries is skipped.
  const careerItems = [];
  const failedItems = new Set();
  // What the builder's player left behind of each career's items (user, 2026-12-23): their places in its list.
  const careerLeave = careers.map((_, ci) => (Array.isArray(p.careerLeave?.[ci]) ? p.careerLeave[ci] : []));
  for (const [ci, c] of careers.entries()) {
    for (const [at, entry] of (c.system?.startingItems ?? []).entries()) {
      if (careerLeave[ci].includes(at)) continue;
      const d = await resolveStartingItem(entry);
      if (!d) continue;
      careerItems.push(d);
      if (ci === 1 && failedCareer()) failedItems.add(d);
    }
  }
  const shoots = new Set([...items, ...careerItems].map(kitAmmoKind).filter(Boolean));
  const ammo = [];
  if (usesCareers()) {
    for (const kind of Object.keys(KIT_AMMO)) {
      const offered = shoots.has(kind);
      const wanted = builder ? p.kitTake[kind] === true : shoots.has(kind) && !ammoLeft.includes(kind);
      if (!offered || !wanted || [...items, ...careerItems].some((i) => isAmmoFor(i, kind))) continue;
      const data = await kitAmmoData(kind);
      if (data) ammo.push({ kind, name: data.name, slots: slotsForItem(data) });
    }
  }

  // Nothing past the slots (user, 2026-12-23): the optional rows, oldest first — the coins, the kit, the arms, the
  // ammo — lose their newest until the knave can carry them all. The builder never sends more than fits; Roll
  // Everything and a crafted request are held to it here. What is not optional may still overfill on its own.
  if (usesCareers()) {
    const drop = (list, x) => { const i = list.indexOf(x); if (i >= 0) list.splice(i, 1); };
    const coinsOptional = kitCoins > 0 ? kitCoinSlots(coins) - kitCoinSlots(coins - kitCoins) : 0;
    const optional = [
      ...(coinsOptional > 0 ? [{ slots: coinsOptional, name: L("KNAVERY.Gen.KitCoinsWord"), drop: () => { coins -= kitCoins; } }] : []),
      ...[...offerItems, ...armsItems].map((data) => ({
        slots: slotsForItem(data), name: data.name, drop: () => { drop(items, data); drop(armsItems, data); },
      })),
      ...ammo.map((a) => ({ slots: a.slots, name: a.name, drop: () => drop(ammo, a) })),
    ];
    const total = kitCoinSlots(coins) + [...items, ...careerItems].reduce((n, i) => n + (failedItems.has(i) ? 0 : slotsForItem(i)), 0)
      + ammo.reduce((n, a) => n + a.slots, 0);
    const fixed = total - optional.reduce((n, o) => n + o.slots, 0);
    const { dropped } = fitOptional(SLOT_BASE + Math.max(0, Number(values.CON) || 0), fixed, optional);
    for (const o of dropped) { o.drop(); setAside.push(o.name); }
  }
  if (armsItems.length) notes.push(F("KNAVERY.Gen.ArmsChosen", { list: listOf(armsItems.map((i) => i.name)) }));
  if (setAside.length) notes.push(F("KNAVERY.Gen.SetAside", { list: listOf(setAside) }));

  if (levelCoinsFormula() && level > 1) notes.push(F("KNAVERY.Gen.LevelCoins", { formula: levelCoinsFormula() }));
  const name = p.name || await rollFullName();

  const traits = p.traits ?? await rollTraits();
  const art = p.img ? { img: p.img, token: p.token || p.img } : await randomPortraitPair("person");

  return {
    name,
    img: art?.img ?? CONST.DEFAULT_TOKEN,
    token: art?.token ?? art?.img ?? null,
    system: {
      abilities: Object.fromEntries(ABILITIES.map((k) => [k, { value: values[k] }])),
      hp: { value: hpMax, max: hpMax },
      level,
      xp: levelLadder().find((r) => r.level === level)?.xp ?? 0,
      coins,
      traits,
      generationEnabled: true,
    },
    careers,
    careerLeave,
    items,
    notes,
    // The ammo kinds the knave takes, each true or false; applyBuilt hands them on to addKitAmmo.
    kitTake: Object.fromEntries(Object.keys(KIT_AMMO).map((k) => [k, ammo.some((a) => a.kind === k)])),
  };
};

/** The kit's stack of an ammo kind (20 arrows, sling stones or bolts), as item data; null when its item is missing. */
export const kitAmmoData = async (kind) => {
  const doc = KIT_AMMO[kind] ? await findItemByName(KIT_AMMO[kind], "item") : null;
  return doc ? itemData(doc, { system: { quantity: KIT_AMMO_COUNT } }) : null;
};

/**
 * A kit with careers (Knave 2e's) brings the ammo the build took (buildCharacter's `kitTake`): 20
 * of each kind marked true — the quiver's arrows for a bow (offered only with a weapon that shoots it, the user's
 * house rule of 2026-12-23), sling stones for a sling (a house change, 2026-12-13), bolts for a crossbow.
 * Nothing comes unasked (user, 2026-12-23), so no `take` brings nothing; nor does a kind the knave
 * already carries a stack of. Knave 1e's kit has no ammo. Returns the rows made.
 */
export const addKitAmmo = async (actor, take = null) => {
  if (!usesCareers() || !actor || !take) return [];
  const data = [];
  for (const kind of Object.keys(KIT_AMMO)) {
    if (take[kind] !== true) continue;
    if (actor.items.some((i) => isAmmoFor(i, kind))) continue;
    const d = await kitAmmoData(kind);
    if (d) data.push(d);
  }
  return data.length ? actor.addItems(data, { knNoLog: true }) : [];
};

/** Write a built character onto an actor (replacing inventory and careers). The builder's Create ends here too. */
export const applyBuilt = async (actor, built) => {
  const ids = actor.items.map((i) => i.id);
  if (ids.length) await actor.deleteEmbeddedDocuments("Item", ids, { knNoLog: true });
  await actor.update({
    name: built.name,
    img: built.img,
    "prototypeToken.name": built.name,
    "prototypeToken.texture.src": built.token ?? built.img,
    system: {
      ...built.system,
      wounds: 0,
      spellsCastToday: 0,
      acOverride: null,
      features: foundry.data.operators.ForcedReplacement.create({}),
    },
    // Rolled again, it is built for the edition the world plays now: the footer's "1e sheet" / "2e sheet" (review #4).
    [`flags.${FLAG_SCOPE}.builtFor`]: buildEdition(),
  }, { knNoLog: true, knCreation: true });
  for (const [ci, c] of built.careers.entries()) {
    await addCareer(actor, c, { grantItems: true, knNoLog: true, leave: built.careerLeave?.[ci] ?? null });
  }
  if (built.items.length) await actor.addItems(built.items, { knNoLog: true });
  // The ammo the build took: 20 arrows for a bow, a sling's stones, a crossbow's bolts, each offered only with a
  // weapon that shoots it (user, 2026-12-23).
  await addKitAmmo(actor, built.kitTake ?? null);
  await postGenerationCard(actor, F("KNAVERY.Gen.Summary", { name: built.name, level: built.system.level }), built.notes);
};

/**
 * Placed points: the first level's 3, whole numbers, stacked as the player likes (Knave 2e p4), so no score above 3.
 * A knave starting above level 1 gets each later level's +1 to three different abilities on top, as the raises
 * (validRaises; p6), never as placed points (user, 2026-12-23, after INT 4 and WIS 2 at level 2). Otherwise null.
 */
export const validPoints = (abilities) => {
  if (!abilities || typeof abilities !== "object") return null;
  const budget = CREATION_POINTS;
  const cap = CREATION_POINTS;
  const out = {};
  let total = 0;
  for (const k of ABILITIES) {
    const v = Number(abilities[k] ?? 0);
    if (!Number.isInteger(v) || v < 0 || v > cap) return null;
    out[k] = v;
    total += v;
  }
  return total === budget ? out : null;
};

/** "Starts at level 2 (title), the level the GM set." */
export const levelLine = (level) => F("KNAVERY.Gen.StartsAt", { level, title: L(`KNAVERY.LevelTitle.${level}`) });

/**
 * The edition a new character is built for, for its sheet's "1e sheet" or "2e sheet" (user, 2026-12-13): the world's
 * rules when they are one edition's, else (a mix) the starting kit's: careers are Knave 2e's.
 */
export const buildEdition = () => {
  const rules = currentRules();
  if (rules === "1e" || rules === "2e") return rules;
  return usesCareers() ? "2e" : "1e";
};

/** Create (and, if random, generate) a character owned by `owner`. */
export const createCharacter = async ({ mode = "random", level = 1, name = "", owner = null, abilities = null, rolled = null, weapon = null, hp = null, picks = null } = {}) => {
  const ownership = { default: 0 };
  if (owner && !game.users.get(owner)?.isGM) ownership[owner] = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
  const actor = await Actor.create({
    name: name || L("KNAVERY.DefaultCharacterName"),
    type: "character",
    ownership,
    system: { level, xp: levelLadder().find((r) => r.level === level)?.xp ?? 0, generationEnabled: true, hp: { value: 1, max: 1 } },
    // Which edition it is built for (a character made before 2026-12-13 carries none, and shows none).
    flags: { [FLAG_SCOPE]: { builtFor: buildEdition() } },
  });
  if (!actor) return null;
  if (mode === "random") {
    const built = await buildCharacter({ level, abilities, rolled, weapon, hp, picks });
    if (name) built.name = name;
    await applyBuilt(actor, built);
  } else {
    // A blank sheet keeps Foundry's blank portrait; its traits start rolled, to change in Char Gen Mode.
    const traits = await rollTraits();
    if (Object.keys(traits).length) await actor.update({ "system.traits": traits }, { knNoLog: true });
  }
  // Made: Char Gen Mode off (user, 2026-12-12). The title-bar toggle turns it back on; Level Up no longer needs it.
  await actor.update({ "system.generationEnabled": false }, { knNoLog: true, knCreation: true });
  const user = game.users.get(owner);
  if (user && !user.isGM && !user.character) await user.update({ character: actor.id });
  if (!owner || owner === game.user.id) actor.sheet.render(true);
  return actor;
};

/**
 * The level raises a player's builder sent: one entry per level above 1, each three different
 * abilities (+1 apiece, Level Up's shape). Anything else rolls the raises afresh.
 */
export const validRaises = (raises, level) => {
  if (!Array.isArray(raises) || raises.length !== Math.max(0, level - 1)) return null;
  for (const r of raises) {
    if (!Array.isArray(r) || r.length !== LEVEL_UP_ABILITIES) return null;
    if (!r.every((k) => ABILITIES.includes(k)) || new Set(r).size !== r.length) return null;
  }
  return raises.map((r) => [...r]);
};

/**
 * The HP steps a player's builder sent: one rolled value per level, each within what its die can
 * give under the world's rules (hpStepBounds). The maxes are never sent: buildCharacter recomputes
 * them through applyHpStep, so the arithmetic is always the GM's.
 */
export const validHpSteps = (steps, level, hp) => {
  if (!Array.isArray(steps) || steps.length !== level) return null;
  const take5 = takeFiveHp() && hp === "take5";
  for (let l = 1; l <= level; l++) {
    const v = steps[l - 1];
    const { min, max } = hpStepBounds(l, { take5 });
    if (!Number.isInteger(v) || v < min || v > max) return null;
  }
  return [...steps];
};

/** The traits a player's builder sent: known keys, each a short text. Traits are the owner's to edit anyway. */
const validTraits = (traits) => {
  if (!traits || typeof traits !== "object") return null;
  const out = {};
  for (const [key, text] of Object.entries(traits)) {
    if (!(key in TABLES.traits) || !traitShown(key) || typeof text !== "string") continue;
    out[key] = text.slice(0, 300);
  }
  return out;
};

/** A portrait path a player's builder sent: a plain string, nothing more (the owner may change the art anyway). */
const validPath = (path) => (typeof path === "string" && path.length && path.length <= 400 ? path : null);

/**
 * The weapons and armor a player's builder took (Knave 2e p4): names held to the same choice
 * lists it was shown. An empty list stays [] — the player took none — while no list at all is
 * null, and buildCharacter then arms the knave itself (Roll Everything).
 */
const validArms = async (arms) => {
  if (!Array.isArray(arms)) return null;
  if (!arms.length) return [];
  const names = new Set([...(await weaponChoices()), ...(await armorChoices())].map((c) => c.name));
  return arms.slice(0, ARMS_MAX).filter((n) => typeof n === "string" && names.has(n));
};

/** The kit boxes a player's builder ticked or left (p4's offer): only known keys, only true or false. */
export const KIT_TAKE_KEYS = ["coins", "rations", "rope", "torches", "arrows", "sling-stones", "bolts"];
export const validKitTake = (t) => {
  if (!t || typeof t !== "object") return null;
  const out = {};
  for (const k of KIT_TAKE_KEYS) if (typeof t[k] === "boolean") out[k] = t[k];
  return out;
};

/**
 * A builder's pinned purse: the 3d6×10 bounds (unless the kit's coins were left behind, or the
 * kit is Knave 1e's, which has none) plus the level-coins formula's floor and ceiling.
 */
export const validCoins = async (coins, level, kitTake) => {
  if (!Number.isInteger(coins)) return null;
  const noBase = startingKit() === "knave1e" || kitTake?.coins === false;
  const [lo, hi] = await levelCoinsBounds(level);
  return coins >= (noBase ? 0 : 30) + lo && coins <= (noBase ? 0 : 180) + hi ? coins : null;
};

/**
 * A player's one-window build (character-builder.js), checked piece by piece: dice-derived numbers
 * against their bounds, careers, spells and gear against the tables they claim to come from. What
 * fails its check is rolled afresh on this side, so a crafted request wins nothing the dice refuse.
 */
const picksFromRequest = async (msg, level) => {
  const b = msg.build && typeof msg.build === "object" ? msg.build : {};
  const faces = Array.isArray(b.faces) && b.faces.length === 3 && b.faces.every((f) => Number.isInteger(f) && f >= 1 && f <= 6)
    ? [...b.faces] : null;
  const kit = startingKit();
  const kitTake = validKitTake(b.kitTake);
  const careerPicks = usesCareers() ? await careersFromRequest(b.careers) : null;
  return {
    name: String(msg.name ?? "").slice(0, 80) || null,
    faces,
    raises: validRaises(b.raises, level),
    hpSteps: validHpSteps(b.hpSteps, level, msg.hp),
    careers: careerPicks?.careers ?? null,
    // A career drawn here in place of a refused one leaves nothing behind.
    careerLeave: careerPicks ? careerPicks.from.map((pos) => (pos == null ? [] : validLeave(b.careerLeave?.[pos]))) : null,
    arms: usesCareers() ? await validArms(b.arms) : null,
    kitTake,
    // At most ten rows are read; buildCharacter keeps only as many as the knave's own INT and the GM's limit allow.
    spells: kit === "knave1e" ? null : await validSpellRows(b.spells, Math.min(ABILITY_MAX, Math.max(0, Number(b.int) || 0))),
    gear: kit === "knave1e" || kit === "careers-1e-gear" ? await rowsOrNull(await validGearRows(b.gear), validLeave(b.gearLeave)) : null,
    coins: await validCoins(b.coins, level, kitTake),
    traits: validTraits(b.traits),
    img: validPath(b.img),
    token: validPath(b.token),
  };
};

/** The places a player's builder left behind (user, 2026-12-23): whole numbers 0 to 99, each once; [] for none. */
const validLeave = (list) => (Array.isArray(list)
  ? [...new Set(list.filter((n) => Number.isInteger(n) && n >= 0 && n < 100))] : []);

/**
 * Validated gear rows to {items, names}, or null (roll afresh) when nothing was sent. `leave` drops what the player left
 * behind, by place: each row's item and name share it (gearFromRows gives one name an item).
 */
const rowsOrNull = async (rows, leave = []) => {
  if (!rows) return null;
  const gear = await gearFromRows(rows);
  const kept = (_, i) => !leave.includes(i);
  return { items: gear.items.filter(kept), names: gear.names.filter(kept) };
};

/**
 * The careers a player's builder picked, resolved and topped up to two ([] only when no career exists to draw), and
 * `from`, each one's place in the request (null for one drawn here), so what was left behind follows its career.
 */
const careersFromRequest = async (choices) => {
  if (!Array.isArray(choices)) return null;
  const careers = [];
  const from = [];
  for (const [pos, v] of choices.slice(0, 2).entries()) {
    const c = await resolveCareerChoice(v);
    if (c && !careers.some((x) => x.name === c.name)) { careers.push(c); from.push(pos); }
  }
  while (careers.length < 2) {
    const c = await drawCareerExcept(careers.map((x) => x.name));
    if (!c) break;
    careers.push(c);
    from.push(null);
  }
  return { careers, from };
};

/** Players whose creation request this GM client is working on (a doubled click mints one, not two). */
const generationInFlight = new Set();

/** GM side of a player's creation request. The player is always answered. */
export const registerCreationSocket = () => {
  onSocket("generatePC", async (msg, senderId) => {
    if (!(await whenDutyGM())) return;
    const user = game.users.get(senderId);
    if (!user || generationInFlight.has(senderId)) return;
    const answer = (data) => emit("pcGenerated", data, { recipients: [senderId] });
    if (!game.settings.get(SETTINGS_NS, "allow-player-generate")) return answer({ refused: true });
    generationInFlight.add(senderId);
    try {
      // The GM's starting level, whatever the request says.
      const level = startLevel();
      const actor = await createCharacter({
        // Players get random characters only: Blank Sheet is the GM's (2026-11-14); their builder's
        // picks ride along as `build` and are validated piece by piece (picksFromRequest).
        mode: "random", level, name: String(msg.name ?? "").slice(0, 80), owner: senderId,
        abilities: validPoints(msg.abilities), rolled: validRolled(msg.rolled),
        weapon: typeof msg.weapon === "string" ? msg.weapon.slice(0, 120) : null,
        hp: ["take5", "roll"].includes(msg.hp) ? msg.hp : null,
        picks: msg.build ? await picksFromRequest(msg, level) : null,
      });
      answer(actor ? { actorId: actor.id } : { failed: true });
    } catch (err) {
      console.error("Base Knavery | creating a character for a player failed", err);
      answer({ failed: true });
    } finally {
      generationInFlight.delete(senderId);
    }
  });
  onSocket("pcGenerated", (msg, senderId) => {
    if (!game.users.get(senderId)?.isGM) return;
    if (msg.refused) return ui.notifications.warn("KNAVERY.Notify.CreationClosed", { localize: true });
    if (msg.failed) return ui.notifications.error("KNAVERY.Notify.CreationFailed", { localize: true });
    game.actors.get(msg.actorId)?.sheet.render(true);
  });
};
