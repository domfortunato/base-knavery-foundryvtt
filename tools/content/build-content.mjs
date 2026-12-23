#!/usr/bin/env node
/**
 * Generates the YAML sources in src/packs/ for every shipped compendium.
 *
 *   node tools/content/build-content.mjs
 *
 * Content policy (see LICENSE.txt): only GAME MECHANICS ship — prices, damage
 * dice, armor points, slots, monster statistics — under plain generic names.
 * No Knave 2e prose. Every Knave 2e table is a SHELL: the right name and dice
 * with one placeholder row, for the GM to fill by importing. The Knave 1e tables
 * (CC BY 4.0, credited in each) ship filled.
 *
 * IDs are derived from names, so regenerating never churns them.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const yaml = createRequire(import.meta.url)("js-yaml");
// Every document carries the key of its English name, and the items a rule reads carry their kind
// (module/keys.js): a translation may rename them, the system still finds them (2026-11-15).
import { keyOf, kindOfName } from "../../module/keys.js";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const SYS = "systems/base-knavery";
const ICON = (n) => `${SYS}/icons/${n}.svg`;
const GI = (cat, n) => `${SYS}/art/game-icons/${cat}/${n}.svg`;
// Read from the manifest, so a release or a newly verified core build is not
// stamped into the packs with yesterday's numbers.
const MANIFEST = JSON.parse(fs.readFileSync(path.join(root, "system.json"), "utf8"));
/**
 * The core version the documents claim: the OLDEST build the system supports, never the newest. Foundry
 * refuses to migrate a document stamped newer than itself, so packs stamped 14.370 filled every world
 * launch on 14.365-14.369 with migration errors (found by the 0.4.0 install test, 2026-11-15).
 */
const STATS = { coreVersion: MANIFEST.compatibility.minimum, systemId: MANIFEST.id, systemVersion: MANIFEST.version };

const id = (...parts) => {
  const h = crypto.createHash("sha1").update(parts.join("|")).digest();
  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  return Array.from(h.subarray(0, 16), (b) => abc[b % abc.length]).join("");
};
const fileName = (name, _id) => `${name.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "")}_${_id}.yml`;

const out = new Map(); // pack -> [doc]
/**
 * Top-level documents carry the defaults Foundry itself writes on the first
 * world launch (folder, sort, ownership). Without them the launch "migrates"
 * the pack, and the build guard then reads that as an edit made in Foundry.
 */
const add = (pack, doc) => {
  if (!out.has(pack)) out.set(pack, []);
  out.get(pack).push({ folder: null, sort: 0, ownership: { default: 0 }, ...doc });
};

/* -------------------------------------------- */
/*  Gear (mechanics only)                        */
/* -------------------------------------------- */

const itemDoc = (pack, name, type, img, system) => {
  const _id = id(pack, name);
  const kind = type === "item" ? kindOfName(name) : null;
  const flags = { "base-knavery": { key: keyOf(name), ...(kind ? { kind } : {}) } };
  const doc = { _id, _key: `!items!${_id}`, name, type, img, system, effects: [], flags, _stats: STATS };
  add(pack, doc);
  return doc;
};

const gear = { weapons: [], armor: [], gear: [], transport: [], clothing: [] };
const weaponDoc = (name, img, system) => itemDoc("gear", name, "weapon", img, { slots: 1, quantity: 1, ...system });
const w = (name, img, system) => gear.weapons.push(weaponDoc(name, img, system));
/*
 * Knave 2e prices weapons by class (p38): one-handed d6, 1 slot, 50c; two-handed d8, 2 slots, 100c. The two generic
 * items stay in the pack (frozen ids, copies already in worlds) but are flagged `generic`: the Marketplace's Weapons
 * aisle and the builder's kit picker list the named weapons below in their place (user, 2026-12-23).
 */
const genericWeapons = [
  weaponDoc("One-Handed Weapon", GI("blade", "broadsword"), { damage: "d6", hands: 1, attackType: "melee", cost: 50 }),
  weaponDoc("Two-Handed Weapon", GI("blade", "two-handed-sword"), { damage: "d8", hands: 2, slots: 2, attackType: "melee", cost: 100 }),
];
for (const doc of genericWeapons) doc.flags["base-knavery"].generic = true;
/*
 * The named weapons (user, 2026-12-23): common historical weapons this project chose, at p38's numbers; Knave 2e's d100
 * weapons table (p43) is not shipped. The Dagger, Hand Axe and Spear are "Melee or ranged", as the Knave 1e shop's Dagger
 * and Spear (the user's "hand axes and daggers", 2026-12-13): thrown, a ranged attack that uses no ammunition (user, 2026-12-23).
 */
const oneHanded = (name, img, both = false) => w(name, img, { damage: "d6", hands: 1, attackType: both ? "both" : "melee", cost: 50 });
const twoHanded = (name, img, extra = {}) => w(name, img, { damage: "d8", hands: 2, slots: 2, attackType: "melee", cost: 100, ...extra });
oneHanded("Club", GI("weapons", "wood-club"));
oneHanded("Cutlass", GI("blade", "cracked-saber"));
oneHanded("Dagger", GI("blade", "plain-dagger"), true);
oneHanded("Falchion", GI("blade", "croc-sword"));
oneHanded("Flail", GI("weapons", "flail"));
oneHanded("Hand Axe", GI("weapons", "tomahawk"), true);
oneHanded("Mace", GI("weapons", "flanged-mace"));
oneHanded("Machete", GI("weapons", "machete"));
oneHanded("Morningstar", GI("weapons", "spiked-mace"));
oneHanded("Rapier", GI("blade", "stiletto-skoll"));
oneHanded("Scimitar", GI("blade", "curvy-knife"));
oneHanded("Shortsword", GI("blade", "gladius"));
oneHanded("Sickle", GI("blade", "sickle"));
oneHanded("Spear", GI("weapons", "barbed-spear"), true);
oneHanded("Warpick", GI("weapons", "war-pick"));
twoHanded("Bardiche", GI("weapons", "war-axe"));
twoHanded("Battleaxe", GI("weapons", "battered-axe"));
twoHanded("Claymore", GI("blade", "diamond-hilt"));
twoHanded("Glaive", GI("blade", "glaive"));
twoHanded("Halberd", GI("weapons", "war-axe"));
// Swung in one hand for d6 (user, 2026-12-23: "long sword could be used 1 handed for d6 damage"), still 2 slots.
twoHanded("Longsword", GI("blade", "two-handed-sword"), { oneHandDamage: "d6" });
twoHanded("Maul", GI("weapons", "stake-hammer"));
twoHanded("Messer", GI("blade", "bowie-knife-skoll"));
twoHanded("Pike", GI("weapons", "stone-spear"));
twoHanded("Poleaxe", GI("weapons", "battered-axe"));
twoHanded("Quarterstaff", GI("weapons", "bo"));
twoHanded("War Scythe", GI("blade", "scythe"));
twoHanded("Warhammer", GI("weapons", "warhammer"));
// What a ranged weapon shoots (1.0.0, module/ammo.js): an ammo kind's key, which the ammo items' kind flags carry.
w("Sling", ICON("weapons"), { damage: "d4", hands: 1, attackType: "ranged", range: "60'", cost: 50, ammoType: "sling-stones" });
w("Bow", ICON("weapons"), { damage: "d6", hands: 2, slots: 2, attackType: "ranged", range: "120'", cost: 100, ammoType: "arrows" });
// Knave 2e sells no crossbow (p38): the user's pick (2026-12-23) is Knave 1e's as it is (Knave 1.0 p3, CC BY 4.0),
// credited in its description and LICENSE.txt. No quality: Knave 2e's gear has none.
w("Crossbow", GI("weapons", "crossbow"), {
  damage: "d8", hands: 2, slots: 3, attackType: "ranged", range: "", cost: 60, ammoType: "bolts",
  description: "<p>Knave 1e's crossbow (Knave 1.0 by Ben Milton, CC BY 4.0): Knave 2e sells none.</p>",
});

const a = (name, armorType, cost) => gear.armor.push(itemDoc("gear", name, "armor", ICON("armor"), { slots: 1, quantity: 1, armorType, points: 1, cost }));
a("Shield", "shield", 100);
a("Helmet", "helmet", 100);
a("Gambeson", "gambeson", 100);
a("Mail Shirt", "mail", 200);
a("Breastplate", "breastplate", 500);
a("Arm Plate", "armPlate", 500);
a("Leg Plate", "legPlate", 500);

// `priceFor`: how many the price buys (user, 2026-12-20, "fix the stack sale price"; module/treasure.js), set on each
// bundle priced as a lot: 10 candles for 5c sell for half of each one's share. Left out elsewhere (null, read as 1).
const g = (name, cost, extra = {}) => gear.gear.push(itemDoc("gear", name, "item", ICON(extra.icon ?? "generic-item"), {
  slots: 1, quantity: extra.quantity ?? 1, bundle: extra.bundle ?? 1, cost, ...(extra.priceFor ? { priceFor: extra.priceFor } : {}),
  ...(extra.system ?? {}),
}));
g("Common Item", 5);
g("Uncommon Item", 20);
g("Rare Item", 100);
g("Rations", 5, { quantity: 1 });
g("Rope (50')", 5);
g("Torch", 5);
g("Candles", 5, { quantity: 10, bundle: 10, priceFor: 10 });
g("Lantern", 20);
g("Oil Flask", 5);
g("Arrows", 5, { quantity: 20, bundle: 20, priceFor: 20 });
g("Sling Stones", 5, { quantity: 20, bundle: 20, priceFor: 20 });
g("Crowbar", 5, { icon: "tools" });
g("Pole (10')", 5);
g("Backpack", 5, { icon: "backpack" });
g("Sack", 5, { icon: "sack" });
g("Chalk", 5, { quantity: 10, bundle: 10, priceFor: 10 });
g("Waterskin", 5);
g("Tinderbox", 5);
g("Bedroll", 5);
g("Tent", 20);
g("Grappling Hook", 20);
g("Manacles", 20);
g("Spyglass", 100);
// The crossbow's ammo (user, 2026-12-23): not in Knave 2e, which sells no crossbow; this system's addition, priced like
// the arrows, a bare notice as the Knave 1e shop's own additions carry. Last in its aisle, so the other rows keep their ids.
g("Crossbow Bolts", 5, { quantity: 20, bundle: 20, priceFor: 20,
  system: { description: "<p>Not in Knave 2e: this system's addition for the crossbow, priced like the arrows.</p>" } });

const t = (name, cost, capacity, extra = {}) => gear.transport.push(itemDoc("gear", name, "transport", ICON(extra.icon ?? "cart"), {
  slots: 0, quantity: 1, cost, capacity, crew: extra.crew ?? 0, speed: "",
}));
t("Poultry", 5, 0, { icon: "raven" });
t("Dog", 20, 0, { icon: "stack" });
t("Pig", 20, 0, { icon: "stack" });
t("Goat", 20, 0, { icon: "stack" });
t("Cow", 100, 0, { icon: "stack" });
t("Falcon", 1000, 0, { icon: "falcon" });
t("Mule", 30, 50, { icon: "donkey" });
t("Riding Horse", 200, 80, { icon: "horse" });
t("War Horse", 10000, 80, { icon: "horse" });
t("Cart", 50, 200, { icon: "handcart" });
t("Carriage", 320, 200, { icon: "wagon" });
t("Wagon", 120, 800, { icon: "wagon" });
// Not a canoe (user, 2026-12-13): a rowboat is rowed, a fishing boat is a small sailboat, the sloop and up are ships (a
// caravel has a crew of 50).
t("Rowboat", 50, 320, { icon: "rowboat" });
t("Fishing Boat", 500, 2000, { icon: "fishingboat", crew: 2 });
t("Sloop", 5000, 8000, { icon: "ship", crew: 10 });
t("Caravel", 25000, 40000, { icon: "ship", crew: 50 });
t("Galleon", 125000, 200000, { icon: "ship", crew: 200 });

const c = (name, cost) => gear.clothing.push(itemDoc("gear", `Clothing (${name})`, "item", ICON("generic-item"), { slots: 1, quantity: 1, cost }));
c("Poor", 60);
c("Humble", 120);
c("Respectable", 240);
c("Wealthy", 600);
c("Minor Noble", 2400);
c("Major Noble", 12000);
c("Royal", 120000);

/* -------------------------------------------- */
/*  Knave 1e gear and prices (CC BY 4.0)         */
/* -------------------------------------------- */

/*
 * Knave 1.0 p3, in copper pennies, credited in every aisle (KNAVE_1E_CREDIT below), LICENSE.txt,
 * the README and the welcome window. The book's weapon lines ("Dagger, Cudgel, Sickle, Staff,
 * etc.") become one item per weapon. Slots, hands, damage and quality are the book's; armor's
 * defense 12-16 is 11 + 1-5 armor points. Most items take one slot (p2), so the rest do here.
 * The shop shows these aisles in a world on the 1e price list (rule `price-list`).
 */
const gear1e = { weapons: [], armor: [], gear: [], food: [], transport: [], clothing: [] };
const PACK_1E = "gear-1e";
// The Dagger and the Spear are "Melee or ranged" (user, 2026-12-13): a house change; Knave 1e marks no weapon as thrown.
const BOTH_1E = new Set(["Dagger", "Spear"]);
const w1 = (name, img, damage, slots, hands, cost, extra = {}) => gear1e.weapons.push(itemDoc(PACK_1E, name, "weapon", img, {
  slots, quantity: 1, damage, hands, attackType: extra.ranged ? "ranged" : (BOTH_1E.has(name) ? "both" : "melee"), range: extra.range ?? "", cost, qualityMax: 3,
  ...(extra.ammoType ? { ammoType: extra.ammoType } : {}),
}));
for (const [name, img] of [["Dagger", GI("blade", "plain-dagger")], ["Cudgel", GI("weapons", "wood-club")],
  ["Sickle", GI("weapons", "scythe")], ["Staff", GI("weapons", "crescent-staff")]]) w1(name, img, "d6", 1, 1, 5);
for (const [name, img] of [["Spear", GI("weapons", "barbed-spear")], ["Sword", GI("blade", "broadsword")],
  ["Mace", GI("weapons", "mace-head")], ["Axe", GI("weapons", "war-axe")], ["Flail", GI("weapons", "flail")]]) w1(name, img, "d8", 2, 1, 10);
for (const [name, img] of [["Halberd", ICON("weapons")], ["War Hammer", ICON("weapons")],
  ["Long Sword", GI("blade", "two-handed-sword")], ["Battle Axe", GI("weapons", "battered-axe")]]) w1(name, img, "d10", 3, 2, 20);
w1("Sling", GI("weapons", "sling"), "d4", 1, 1, 5, { ranged: true, ammoType: "sling-stones" });
w1("Bow", GI("weapons", "pocket-bow"), "d6", 2, 2, 15, { ranged: true, ammoType: "arrows" });
w1("Crossbow", GI("weapons", "crossbow"), "d8", 3, 2, 60, { ranged: true, ammoType: "bolts" });

const a1 = (name, img, armorType, points, slots, qualityMax, cost) => gear1e.armor.push(itemDoc(PACK_1E, name, "armor", img, {
  slots, quantity: 1, armorType, points, qualityMax, cost,
}));
a1("Shield", GI("shields", "shield"), "shield", 1, 1, 1, 40);
a1("Helmet", GI("armor", "visored-helm"), "helmet", 1, 1, 1, 40);
a1("Gambeson", GI("armor", "leather-vest"), "gambeson", 1, 1, 3, 60);
a1("Brigandine", GI("armor", "lamellar"), "other", 2, 2, 4, 500);
a1("Chain", GI("armor", "chain-mail"), "mail", 3, 3, 5, 1200);
a1("Half Plate", GI("armor", "breastplate"), "other", 4, 4, 6, 4000);
a1("Full Plate", GI("armor", "chest-armor"), "other", 5, 5, 7, 8000);

const g1 = (list, name, cost, extra = {}) => list.push(itemDoc(PACK_1E, name, "item", extra.img ?? ICON(extra.icon ?? "generic-item"), {
  slots: 1, quantity: extra.quantity ?? 1, bundle: extra.bundle ?? 1, cost, ...(extra.priceFor ? { priceFor: extra.priceFor } : {}),
  ...(extra.description ? { description: extra.description } : {}),
}));
g1(gear1e.weapons, "Arrows (20)", 5, { img: GI("weapons", "heavy-arrow"), quantity: 20, bundle: 20, priceFor: 20 });
g1(gear1e.weapons, "Quiver", 10, { icon: "sack" });
// Ammo for the sling and the crossbow (user ruling 2026-12-12): this system's addition, not Knave 1e's, whose list
// sells arrows only. The arrows' price and bundle, a house price. Last in the aisle, so its other rows keep their ids.
// The description is a bare notice, a credit line and nothing more (user, 2026-12-13, review #4).
const AMMO_1E_NOTE = "<p>Not in Knave 1e: this system's addition, priced like the arrows.</p>";
g1(gear1e.weapons, "Sling Stones (20)", 5, {
  img: GI("stone", "stone-pile"), quantity: 20, bundle: 20, priceFor: 20, description: AMMO_1E_NOTE,
});
g1(gear1e.weapons, "Crossbow Bolts (20)", 5, {
  img: GI("weapons", "arrowhead"), quantity: 20, bundle: 20, priceFor: 20, description: AMMO_1E_NOTE,
});
for (const [name, cost, extra] of [
  ["Air Bladder", 5], ["Bear Trap", 20], ["Bedroll", 10], ["Bellows", 10], ["Black Grease", 1], ["Block and Tackle", 30],
  ["Book (Blank)", 300], ["Book (Reading)", 600], ["Bottle/Vial", 1], ["Bucket", 5], ["Caltrops (bag)", 10],
  ["Cards with an extra Ace", 5], ["Chain (10 ft)", 10], ["Chalk (10 pieces)", 1, { quantity: 10, bundle: 10, priceFor: 10 }], ["Chisel", 5, { icon: "tools" }],
  ["Cookpots", 10], ["Crowbar", 10, { img: GI("weapons", "crowbar") }], ["Drill", 10, { icon: "tools" }], ["Face Paint/Makeup", 10],
  ["Fake Jewels", 50], ["Fishing Rod/Tackle", 10], ["Glass Marbles (bag)", 5], ["Glue (bottle)", 1], ["Grappling Hook", 10],
  ["Hammer", 10, { icon: "tools" }], ["Holy Water", 25], ["Horn", 10], ["Hourglass", 300], ["Incense (packet)", 10], ["Iron Tongs", 10, { icon: "tools" }],
  ["Ladder (10 ft)", 10], ["Large Sponge", 5], ["Lens", 100], ["Lockpicks", 100, { icon: "tools" }], ["Manacles", 10], ["Metal File", 5, { icon: "tools" }],
  ["Mirror (small, silver)", 200], ["Musical Instrument", 200], ["Nails (12)", 5], ["Net", 10], ["Oilskin Bag", 5, { icon: "sack" }],
  ["Oilskin Trousers", 10], ["Padlock and Key", 20], ["Perfume", 50], ["Pick", 10, { icon: "tools" }], ["Pole (10 ft)", 5],
  ["Quill and Ink", 1], ["Rope (50 ft)", 10, { img: GI("tools", "rope-coil") }], ["Sack", 1, { icon: "sack" }], ["Saw", 10, { icon: "tools" }],
  ["Set of Loaded Dice", 5], ["Shovel", 10, { icon: "tools" }], ["Small Bell", 20], ["Soap", 1], ["Spike (iron)", 5], ["Spike (wood)", 1],
  ["Spiked Boots", 5], ["Spyglass", 1000], ["Tar (pot)", 10], ["Tent (3 man)", 100], ["Tent (personal)", 50], ["Twine (300 ft)", 5],
  ["Waterskin", 5], ["Whistle", 5],
  // Light (p3)
  ["Candle (4 hours)", 1, { img: GI("fire", "candle-light") }], ["Lantern", 30, { img: GI("fire", "lantern-flame") }],
  ["Lamp Oil (4 hours)", 5], ["Tinderbox", 10], ["Torch (1 hour)", 1, { img: GI("fire", "torch") }],
]) g1(gear1e.gear, name, cost, extra);
// "Rations": the sheet's rations rules find them by name (documents/actor.js isRations).
for (const [name, cost, extra] of [
  ["Rations", 5, { icon: "sack" }], ["Animal Feed (1 day)", 2], ["Bacon, side of", 10], ["Bread, 1 loaf", 1, { img: GI("food", "bread") }],
  ["Cheese, 1 lb", 2, { img: GI("food", "cheese-wedge") }], ["Cider, 4 gallons", 1], ["Cod, whole", 20], ["Eggs, 24", 1], ["Flour, 5 lbs", 1],
  ["Fruit, 1 lb", 1], ["Garlic, bunch", 1], ["Grain, 1 bushel (8 gal.)", 4], ["Herbs, 1 bunch", 1], ["Lard, 5 lbs", 1],
  ["Onions, 1 bushel", 8], ["Salt, 1 bushel", 3], ["Spices, 1 lb", 100], ["Sugar, 1 lb", 12], ["Wine/Ale, bottle", 1],
]) g1(gear1e.food, name, cost, extra);
for (const [name, cost] of [["Clothing (poor)", 10], ["Clothing (standard)", 50], ["Clothing (noble)", 3000], ["Furs", 5000], ["Winter Clothing", 100]]) {
  g1(gear1e.clothing, name, cost);
}
// Animals, transport and ships: no slots. Capacity and crew are the 2e pack's numbers for the same beasts and boats.
const t1 = (name, cost, capacity, extra = {}) => gear1e.transport.push(itemDoc(PACK_1E, name, "transport", ICON(extra.icon ?? "stack"), {
  slots: 0, quantity: 1, cost, capacity, crew: extra.crew ?? 0, speed: "",
}));
t1("Chicken", 1, 0, { icon: "raven" });
t1("Cow", 100, 0);
t1("Dog, hunting", 50, 0);
t1("Dog, small but vicious", 20, 0);
t1("Donkey/Pack Horse", 300, 50, { icon: "donkey" });
t1("Goat", 10, 0);
t1("Hawk", 1000, 0, { icon: "falcon" });
t1("Horse, riding", 1000, 80, { icon: "horse" });
t1("Horse, war", 10000, 80, { icon: "horse" });
t1("Ox", 300, 0);
t1("Pig", 30, 0);
t1("Sheep", 15, 0);
t1("Cart", 50, 200, { icon: "handcart" });
t1("Carriage", 320, 200, { icon: "wagon" });
t1("Wagon", 120, 800, { icon: "wagon" });
t1("Raft", 50, 320, { icon: "raft" });
t1("Fishing Boat", 500, 2000, { icon: "fishingboat", crew: 2 });
t1("Sloop", 5000, 8000, { icon: "ship", crew: 10 });
t1("Caravel", 25000, 40000, { icon: "ship", crew: 50 });
t1("Galleon", 125000, 200000, { icon: "ship", crew: 200 });

/** A 1e aisle: linked items, then plain rows. A `service` row only takes the coins (marketplace.js). */
const aisle1e = (name, docs, rows = [], changes = "") => tableDoc("marketplace", `Market 1e: ${name}`, `1d${docs.length + rows.length}`, [
  ...docs.map((d, i) => ({
    type: "document", name: d.name, img: d.img, documentUuid: `Compendium.base-knavery.${PACK_1E}.Item.${d._id}`, range: [i + 1, i + 1],
  })),
  ...rows.map(([text, price], i) => ({
    name: text, img: "icons/svg/coins.svg", range: [docs.length + i + 1, docs.length + i + 1],
    flags: { "base-knavery": { price, service: true } },
  })),
], { img: "icons/svg/coins.svg", description: KNAVE_1E_CREDIT + changes, flags: { "base-knavery": { market: "1e", aisle: name } } });

/* -------------------------------------------- */
/*  Careers: one worked example of a custom one  */
/* -------------------------------------------- */

{
  const _id = id("careers", "Example Career");
  add("careers", {
    _id, _key: `!items!${_id}`, name: "Example Career (duplicate me)", type: "career", img: ICON("career"),
    system: {
      description: "<p>A template for a custom career or background. Duplicate it into your world, rename it, and "
        + "edit it: the <b>starting items</b> are granted in Char Gen Mode, each <b>feature</b> becomes "
        + "a field on the character sheet, and any <b>effect</b> applies to whoever holds the career.</p>",
      key: "example",
      source: "Base Knavery",
      attribution: "",
      startingItems: ["Torch", "Rope (50')"],
      features: [
        { key: "patron", label: "Patron", type: "text", initial: "", max: 0, hint: "Who they answer to." },
        { key: "favor", label: "Favor", type: "track", initial: "1", max: 3, hint: "Spend to call on the patron." },
        { key: "sworn", label: "Sworn", type: "checkbox", initial: "false", max: 0, hint: "" },
      ],
    },
    effects: [], flags: { "base-knavery": { key: keyOf("Example Career (duplicate me)") } }, _stats: STATS,
  });
}

/* -------------------------------------------- */
/*  Marketplace aisles                           */
/* -------------------------------------------- */

const tableDoc = (pack, name, formula, results, extra = {}) => {
  const _id = id(pack, name);
  add(pack, {
    _id, _key: `!tables!${_id}`, name, img: extra.img ?? "icons/svg/d20-grey.svg", description: extra.description ?? "",
    formula, replacement: true, displayRoll: true,
    results: results.map((r, i) => {
      const rid = r._id ?? id(pack, name, String(i), r.name ?? "");
      return {
        _id: rid, _key: `!tables.results!${_id}.${rid}`, type: r.type ?? "text", name: r.name ?? "", description: r.description ?? "",
        img: r.img ?? null, documentUuid: r.documentUuid ?? null, weight: r.weight ?? 1, range: r.range, drawn: false,
        flags: r.flags ?? {},
      };
    }),
    flags: { ...(extra.flags ?? {}), "base-knavery": { key: keyOf(name), ...(extra.flags?.["base-knavery"] ?? {}) } },
    _stats: STATS,
  });
};

/**
 * A 2e aisle. `legacy` names rows that keep the id of the place they had before (`{name: old index}`): row ids are
 * frozen (tools/content/ids.lock.json), and the Weapons aisle was reordered for the named weapons (2026-12-23).
 */
const aisle = (name, docs, legacy = {}) => tableDoc("marketplace", `Market: ${name}`, `1d${docs.length}`, docs.map((d, i) => ({
  ...(Object.hasOwn(legacy, d.name) ? { _id: id("marketplace", `Market: ${name}`, String(legacy[d.name]), d.name) } : {}),
  type: "document", name: d.name, img: d.img, documentUuid: `Compendium.base-knavery.gear.Item.${d._id}`, range: [i + 1, i + 1],
})), { img: "icons/svg/coins.svg", flags: { "base-knavery": { market: "2e", aisle: name } } });
// The generic weapons keep their rows, which the Marketplace skips (marketplace.js aisleStock, weapons.js isGenericWeapon).
aisle("Weapons", [...genericWeapons, ...gear.weapons], { "One-Handed Weapon": 0, "Two-Handed Weapon": 1, Sling: 2, Bow: 3 });
aisle("Armor", gear.armor);
aisle("Gear", gear.gear);
aisle("Animals & Transport", gear.transport);
aisle("Clothing", gear.clothing);

/* -------------------------------------------- */
/*  Table shells                                 */
/* -------------------------------------------- */

const PLACEHOLDER = "Empty. The Game Master fills this table: GM Dashboard → Tables → Import.";
const shell = (name, faces, formula = `1d${faces}`) => tableDoc("tables", name, formula, [{
  name: PLACEHOLDER, range: [formula.startsWith("2d6") ? 2 : 1, faces], weight: 1,
  flags: { "base-knavery": { placeholder: true } },
}], { description: `<p>${PLACEHOLDER}</p>` });
shell("Careers", 100);
shell("Spells", 100);
shell("Names", 100);
shell("Surnames", 100);
// Knave 2e's descriptive tables, filled from the GM's own PDF (rulebook-catalogue.js).
shell("Personalities", 100);
shell("Mannerisms", 100);

/*
 * The character traits of Knave's FIRST edition, which (unlike 2e) is licensed
 * CC BY 4.0: "You are free to share and adapt this material for any purpose,
 * including commercially, as long as you give attribution" (Knave 1.0, p1).
 * Shipped whole, d20 each, credited in every table, LICENSE.txt, the README
 * and the welcome window. ("Misfortunes" in the book; the sheet's trait is
 * Misfortune.)
 */
// Plain text, no link: a launch must leave pack HTML exactly as built.
const KNAVE_1E_CREDIT = "<p>From <i>Knave</i> (first edition) by Ben Milton, licensed under CC BY 4.0 "
  + "(https://creativecommons.org/licenses/by/4.0/).</p>";
const KNAVE_1E_TRAITS = {
  "Physique": ["Athletic", "Brawny", "Corpulent", "Delicate", "Gaunt", "Hulking", "Lanky", "Ripped", "Rugged", "Scrawny", "Short", "Sinewy", "Slender", "Flabby", "Statuesque", "Stout", "Tiny", "Towering", "Willowy", "Wiry"],
  "Face": ["Bloated", "Blunt", "Bony", "Chiseled", "Delicate", "Elongated", "Patrician", "Pinched", "Hawkish", "Broken", "Impish", "Narrow", "Ratlike", "Round", "Sunken", "Sharp", "Soft", "Square", "Wide", "Wolfish"],
  "Skin": ["Battle Scar", "Birthmark", "Burn Scar", "Dark", "Makeup", "Oily", "Pale", "Perfect", "Pierced", "Pockmarked", "Reeking", "Tattooed", "Rosy", "Rough", "Sallow", "Sunburned", "Tanned", "War Paint", "Weathered", "Whip Scar"],
  "Hair": ["Bald", "Braided", "Bristly", "Cropped", "Curly", "Disheveled", "Dreadlocks", "Filthy", "Frizzy", "Greased", "Limp", "Long", "Luxurious", "Mohawk", "Oily", "Ponytail", "Silky", "Topknot", "Wavy", "Wispy"],
  "Clothing": ["Antique", "Bloody", "Ceremonial", "Decorated", "Eccentric", "Elegant", "Fashionable", "Filthy", "Flamboyant", "Stained", "Foreign", "Frayed", "Frumpy", "Livery", "Oversized", "Patched", "Perfumed", "Rancid", "Torn", "Undersized"],
  "Virtue": ["Ambitious", "Cautious", "Courageous", "Courteous", "Curious", "Disciplined", "Focused", "Generous", "Gregarious", "Honest", "Honorable", "Humble", "Idealistic", "Just", "Loyal", "Merciful", "Righteous", "Serene", "Stoic", "Tolerant"],
  "Vice": ["Aggressive", "Arrogant", "Bitter", "Cowardly", "Cruel", "Deceitful", "Flippant", "Gluttonous", "Greedy", "Irascible", "Lazy", "Nervous", "Prejudiced", "Reckless", "Rude", "Suspicious", "Vain", "Vengeful", "Wasteful", "Whiny"],
  "Speech": ["Blunt", "Booming", "Breathy", "Cryptic", "Drawling", "Droning", "Flowery", "Formal", "Gravelly", "Hoarse", "Mumbling", "Precise", "Quaint", "Rambling", "Rapid-fire", "Dialect", "Slow", "Squeaky", "Stuttering", "Whispery"],
  "Background": ["Alchemist", "Beggar", "Butcher", "Burglar", "Charlatan", "Cleric", "Cook", "Cultist", "Gambler", "Herbalist", "Magician", "Mariner", "Mercenary", "Merchant", "Outlaw", "Performer", "Pickpocket", "Smuggler", "Student", "Tracker"],
  "Misfortune": ["Abandoned", "Addicted", "Blackmailed", "Condemned", "Cursed", "Defrauded", "Demoted", "Discredited", "Disowned", "Exiled", "Framed", "Haunted", "Kidnapped", "Mutilated", "Poor", "Pursued", "Rejected", "Replaced", "Robbed", "Suspected"],
};
for (const [name, rows] of Object.entries(KNAVE_1E_TRAITS)) {
  tableDoc("tables", name, "1d20", rows.map((row, i) => ({ name: row, range: [i + 1, i + 1], weight: 1 })), {
    description: KNAVE_1E_CREDIT,
  });
}

/* The rest of Knave 1e that sits with 2e without contradicting it (CC BY 4.0, as above). */
const rangeRows = (rows) => rows.map(([lo, hi, name]) => ({ name, range: [lo, hi], weight: hi - lo + 1 }));
const listRows = (names) => names.map((name, i) => ({ name, range: [i + 1, i + 1], weight: 1 }));
/**
 * Each Knave 1e row keeps its English text in `flags.base-knavery.en`: a translation (Babele) rewrites
 * the row, and the starting-gear roll still finds the item the English row names (character-generator.js).
 */
const knave1e = (name, formula, results, intro = "") =>
  tableDoc("tables", name, formula, results.map((r) => ({ ...r, flags: { ...(r.flags ?? {}), "base-knavery": { ...(r.flags?.["base-knavery"] ?? {}), en: r.name } } })),
    { description: (intro ? `<p>${intro}</p>` : "") + KNAVE_1E_CREDIT });

// Reaction, 2d6. Building Reaction from the 2e book makes a world table of the same name, which wins.
knave1e("Reaction", "2d6", rangeRows([[2, 2, "Hostile"], [3, 5, "Unfriendly"], [6, 8, "Unsure"], [9, 11, "Talkative"], [12, 12, "Helpful"]]));

// Alignment, a Knave 1e trait (2e has none; flavour only).
knave1e("Alignment", "1d20", rangeRows([[1, 5, "Law"], [6, 15, "Neutrality"], [16, 20, "Chaos"]]));

// Starting gear (the "Knave 1e starting gear" hack rolls these at creation).
knave1e("Starting Armor (Knave 1e)", "1d20", rangeRows([[1, 3, "No armor"], [4, 14, "Gambeson"], [15, 19, "Brigandine"], [20, 20, "Chain"]]));
knave1e("Helmets and Shields (Knave 1e)", "1d20", rangeRows([[1, 13, "None"], [14, 16, "Helmet"], [17, 19, "Shield"], [20, 20, "Helmet and Shield"]]));
knave1e("Dungeoneering Gear (Knave 1e)", "1d20", listRows(["Rope, 50ft", "Pulleys", "Candles, 5", "Chain, 10ft", "Chalk, 10", "Crowbar",
  "Tinderbox", "Grappling hook", "Hammer", "Waterskin", "Lantern", "Lamp oil", "Padlock", "Manacles", "Mirror", "Pole, 10ft", "Sack",
  "Tent", "Spikes, 5", "Torches, 5"]), "Roll twice on this table, and once on each General Gear table.");
knave1e("General Gear 1 (Knave 1e)", "1d20", listRows(["Air bladder", "Bear trap", "Shovel", "Bellows", "Grease", "Saw", "Bucket",
  "Caltrops", "Chisel", "Drill", "Fishing rod", "Marbles", "Glue", "Pick", "Hourglass", "Net", "Tongs", "Lockpicks", "Metal file", "Nails"]));
knave1e("General Gear 2 (Knave 1e)", "1d20", listRows(["Incense", "Sponge", "Lens", "Perfume", "Horn", "Bottle", "Soap", "Spyglass",
  "Tar pot", "Twine", "Fake jewels", "Blank book", "Card deck", "Dice set", "Cook pots", "Face paint", "Whistle", "Instrument",
  "Quill & Ink", "Small bell"]));

// Knave 1e's shop (p3), in copper: the aisles a world on the 1e price list sees. Lodging & Meals and
// Buildings are services (buying one takes the coins only) and ship hidden (user, 2026-11-14).
// CC BY asks that changes be indicated (review #4): the Weapons aisle carries this system's own changes.
aisle1e("Weapons", gear1e.weapons, [], "<p>Changes: the Dagger and the Spear are Melee or ranged, and Sling Stones (20) "
  + "and Crossbow Bolts (20) are this system's additions, priced like the arrows.</p>");
aisle1e("Armor", gear1e.armor);
aisle1e("Gear", gear1e.gear);
aisle1e("Food", gear1e.food);
aisle1e("Animals & Transport", gear1e.transport, [
  ["Ship, high quality (per ton)", 720], ["Ship, good quality (per ton)", 480], ["Ship, used quality (per ton)", 240],
  ["Ship, poor quality (per ton)", 120],
]);
aisle1e("Clothing", gear1e.clothing);
aisle1e("Lodging & Meals", [], [["Bed, per night", 1], ["Private room, per night", 2], ["Meal", 2], ["Hot bath", 2], ["Stabling and fodder", 2]]);
aisle1e("Buildings", [], [
  ["Hovel", 120], ["Row House", 1200], ["Craftsman's House", 2400], ["Merchant's House", 7200], ["House with Courtyard", 21600],
  ["Guildhall", 32600], ["Stone Tower", 48000], ["Temple", 75000], ["Stronghold", 100000], ["Cathedral", 500000],
  ["Imperial Palace", 2500000],
]);

// The 100 level-less spells: the spell list until the GM builds 2e's Spells from the book, and whenever the
// "Spell list" setting says Knave 1e. Each result is the spell's name, with its effect as the description.
const KNAVE_1E_SPELLS = [
  ["Adhere", "Object is covered in extremely sticky slime."],
  ["Animate Object", "Object obeys your commands as best it can. It can walk 15ft per round."],
  ["Anthropomorphize", "A touched animal either gains human intelligence or human appearance for L days."],
  ["Arcane Eye", "You can see through a magical floating eyeball that flies around at your command."],
  ["Astral Prison", "An object is frozen in time and space within an invulnerable crystal shell."],
  ["Attract", "L+1 objects are strongly magnetically attracted to each other if they come within 10 feet."],
  ["Auditory Illusion", "You create illusory sounds that seem to come from a direction of your choice."],
  ["Babble", "A creature must loudly and clearly repeat everything you think. It is otherwise mute."],
  ["Beast Form", "You and your possessions transform into a mundane animal."],
  ["Befuddle", "L creatures of your choice are unable to form new short-term memories for the duration of the spell."],
  ["Bend Fate", "Roll L+1 d20s. Whenever you must roll a d20 after casting the spell, you must choose and then discard one of the rolled results until they are all gone."],
  ["Bird Person", "Your arms turn into huge bird wings."],
  ["Body Swap", "You switch bodies with a creature you touch. If one body dies, the other dies as well."],
  ["Catherine", "A woman wearing a blue dress appears until end of spell. She will obey polite, safe requests."],
  ["Charm", "L creatures treat you like a friend."],
  ["Command", "A creature obeys a single, three-word command that does not harm it."],
  ["Comprehend", "You become fluent in all languages."],
  ["Control Plants", "Nearby plants and trees obey you and gain the ability to move at 5 feet per round."],
  ["Control Weather", "You may alter the type of weather at will, but you do not otherwise control it."],
  ["Counterspell", "Make an opposed Intelligence save against the Intelligence of the caster of a nearby spell. You may do this out of turn as a reaction, or against an ongoing magical effect. On a success, you may cancel the spell."],
  ["Deafen", "All nearby creatures are deafened."],
  ["Detect Magic", "You hear nearby magical auras singing. Volume and harmony signify the aura’s power and refinement."],
  ["Disassemble", "Any of your body parts may be detached and reattached at will, without causing pain or damage. You can still control them."],
  ["Disguise", "You may alter the appearance of L characters at will as long as they remain humanoid. Attempts to duplicate other characters will seem uncanny."],
  ["Displace", "An object appears to be up to L×10ft from its actual position."],
  ["Earthquake", "The ground begins shaking violently. Structures may be damaged or collapse."],
  ["Elasticity", "Your body can stretch up to L×10ft."],
  ["Elemental Wall", "A straight wall of ice or fire L×40ft long and 10ft high rises from the ground."],
  ["Filch", "L visible items teleport to your hands."],
  ["Fog Cloud", "Dense fog spreads out from you."],
  ["Frenzy", "L creatures erupt in a frenzy of violence."],
  ["Gate", "A portal to a random plane opens."],
  ["Gravity Shift", "You can change the direction of gravity (for yourself only) up to once per round."],
  ["Greed", "L creatures develop an overwhelming urge to possess a visible item of your choice."],
  ["Haste", "Your movement speed is tripled."],
  ["Hatred", "L creatures develop a deep hatred of another creature or group of creatures and wish to destroy it."],
  ["Hear Whispers", "You can hear faint sounds clearly."],
  ["Hover", "An object hovers, frictionless, 2ft above the ground. It can hold up to L humanoids."],
  ["Hypnotize", "A creature enters a trance and will truthfully answer L yes or no questions you ask it."],
  ["Icy Touch", "A thick ice layer spreads across a touched surface, up to L×10ft in radius."],
  ["Illuminate", "A floating light moves as you command."],
  ["Increase Gravity", "The gravity in an area triples."],
  ["Invisible Tether", "Two objects within 10ft of each other cannot be moved more than 10ft apart."],
  ["Knock", "L nearby mundane or magical locks unlock."],
  ["Leap", "You can jump up to L×10ft in the air."],
  ["Liquid Air", "The air around you becomes swimmable."],
  ["Magic Dampener", "All nearby magical effects have their effectiveness halved."],
  ["Manse", "A sturdy, furnished cottage appears for L×12 hours. You can permit and forbid entry to it at will."],
  ["Marble Madness", "Your pockets are full of marbles, and will refill every round."],
  ["Masquerade", "L characters’ appearances and voices become identical to a touched character."],
  ["Miniaturize", "You and L other touched creatures are reduced to the size of a mouse."],
  ["Mirror Image", "L illusory duplicates of yourself appear under your control."],
  ["Mirrorwalk", "A mirror becomes a gateway to another mirror that you looked into today."],
  ["Multiarm", "You gain L extra arms."],
  ["Night Sphere", "An L×40ft wide sphere of darkness displaying the night sky appears."],
  ["Objectify", "You become any inanimate object between the size of a grand piano and an apple."],
  ["Ooze Form", "You become a living jelly."],
  ["Pacify", "L creatures have an aversion to violence."],
  ["Phantom Coach", "A ghostly coach appears until end of spell. It moves unnaturally fast over any terrain, including water."],
  ["Phobia", "L creatures become terrified of an object of your choice."],
  ["Pit", "A pit 10ft wide and L×5ft deep opens in the ground."],
  ["Primeval Surge", "An object grows to the size of an elephant. If it is an animal, it is enraged."],
  ["Psychometry", "The referee answers L yes or no questions about a touched object."],
  ["Pull", "An object of any size is pulled directly towards you with the strength of L men for one round."],
  ["Push", "An object of any size is pushed directly away from you with the strength of L men for one round."],
  ["Raise Dead", "L skeletons rise from the ground to serve you. They are incredibly stupid and can only obey simple orders."],
  ["Raise Spirit", "The spirit of a dead body manifests and will answer L questions."],
  ["Read Mind", "You can hear the surface thoughts of nearby creatures."],
  ["Repel", "L+1 objects are strongly magnetically repelled from each other if they come within 10 feet."],
  ["Scry", "You can see through the eyes of a creature you touched earlier today."],
  ["Sculpt Elements", "All inanimate material behaves like clay in your hands."],
  ["Shroud", "L creatures are invisible until they move."],
  ["Shuffle", "L creatures instantly switch places. Determine where they end up randomly."],
  ["Sleep", "L creatures fall into a light sleep."],
  ["Smoke Form", "Your body becomes living smoke."],
  ["Snail Knight", "10 minutes after casting, a knight sitting astride a giant snail rides into view. He is able to answer most questions related to quests and chivalry, and may aid you if he finds you worthy."],
  ["Sniff", "You can smell even the faintest traces of scents."],
  ["Sort", "Inanimate items sort themselves according to categories you set. The categories must be visually verifiable."],
  ["Spectacle", "A clearly unreal but impressive illusion of your choice appears, under your control. It may be up to the size of a palace and has full motion and sound."],
  ["Spellseize", "Cast this as a reaction to another spell going off to make a temporary copy of it that you can cast at any time before this spell ends."],
  ["Spider Climb", "You can climb surfaces like a spider."],
  ["Summon Cube", "Once per second, (6 times per round) you may summon or banish a 3-foot-wide cube of earth. New cubes must be affixed to the earth or to other cubes."],
  ["Swarm", "You become a swarm of crows, rats, or piranhas. You only take damage from area effects."],
  ["Telekinesis", "You may mentally move L items."],
  ["Telepathy", "L+1 creatures can hear each other’s thoughts, no matter how far apart they move."],
  ["Teleport", "An object disappears and reappears on the ground in a visible, clear area up to L×40ft away."],
  ["Thaumaturgic Anchor", "Object becomes the target of every spell cast near it."],
  ["Thicket", "A thicket of trees and dense brush up to L×40ft wide suddenly sprouts up."],
  ["Time Jump", "An object disappears as it jumps L×10 minutes into the future. When it returns, it appears in the unoccupied area nearest to where it left."],
  ["Summon Idol", "A carved stone statue the size of a four poster bed rises from the ground."],
  ["Time Rush", "Time in a 40ft bubble starts moving 10 times faster."],
  ["Time Slow", "Time in a 40ft bubble slows to 10%."],
  ["True Sight", "You see through all nearby illusions."],
  ["Upwell", "A spring of seawater appears."],
  ["Vision", "You completely control what a creature sees."],
  ["Visual Illusion", "A silent, immobile, illusion of your choice appears, up to the size of a bedroom."],
  ["Ward", "A silver circle 40ft across appears on the ground. Choose one thing that cannot cross it: Living creatures, dead creatures, projectiles or metal."],
  ["Web", "Your wrists can shoot thick webbing."],
  ["Wizard Mark", "Your finger can shoot a stream of ulfire-colored paint. This paint is only visible to you, and can be seen at any distance, even through solid objects."],
  ["X-Ray Vision", "You gain X-Ray vision."],
];
knave1e("Spells (Knave 1e)", "1d100", KNAVE_1E_SPELLS.map(([name, effect], i) => ({ name, description: effect, range: [i + 1, i + 1], weight: 1 })),
  "“L” is a number equal to the caster’s level, an item is an object able to be lifted with one hand, and an object is anything "
  + "up to human size. Unless otherwise noted, all spells with ongoing effects last up to L×10 minutes, and have a range of up to "
  + "40 feet. If a spell directly affects another creature, the creature may make a save to avoid it. Success reduces or negates "
  + "the spell’s effects.");
shell("Mishaps", 20);

/* -------------------------------------------- */
/*  Bestiary: statistics only                    */
/* -------------------------------------------- */

const MONSTER_ICON = {
  "animated armor": GI("armor", "breastplate"),
  bandit: GI("heads", "bandit"),
  basilisk: GI("creatures", "horned-reptile"),
  "black pudding": GI("creatures", "slime"),
  "blink dog": GI("mammals", "hound"),
  bugbear: GI("creatures", "brute"),
  bulette: GI("creatures", "swallower"),
  doppelganger: GI("masks", "duality-mask"),
  dragon: GI("creatures", "dragon-head-lorc"),
  "gelatinous cube": GI("creatures", "transparent-slime"),
  ghost: GI("creatures", "ghost"),
  ghoul: GI("creatures", "shambling-zombie"),
  giant: GI("creatures", "giant"),
  "giant frog": GI("creatures", "toad-teeth"),
  "giant spider": GI("insects", "long-legged-spider"),
  goblin: GI("creatures", "goblin"),
  gnoll: GI("heads", "wolf-head"),
  harpy: GI("creatures", "harpy"),
  hobgoblin: GI("heads", "goblin-head"),
  kobold: GI("creatures", "lizardman"),
  lich: GI("creatures", "grim-reaper"),
  mimic: GI("creatures", "mimic-chest"),
  ogre: GI("creatures", "ogre"),
  orc: GI("creatures", "orc-head"),
  owlbear: GI("mammals", "bear-head"),
  "purple worm": GI("animals", "leeching-worm"),
  "rust monster": GI("insects", "beetle-shell"),
  skeleton: GI("heads", "dead-head"),
  treant: GI("creatures", "evil-tree"),
  troll: GI("creatures", "troll"),
  vampire: GI("creatures", "vampire-dracula"),
  werewolf: GI("creatures", "werewolf"),
};
// A natural attack (module/natural.js; user, 2026-12-20): a claw, a bite or a punch, which a natural 1 never breaks or
// wears. A monster's or mercenary's Weapon (and the giant's Boulder) is a weapon like a knave's.
const NATURAL_ATTACKS = new Set(["Bite", "Claw", "Touch", "Sting", "Pseudopod", "Life drain", "Fist", "Punch"]);
const monster = (name, ac, hp, lvl, attacks, mov, mrl, na) => {
  const _id = id("monsters", name);
  const items = attacks.map(([n, dmg], i) => {
    const iid = id("monsters", name, n, String(i));
    return {
      _id: iid, _key: `!actors.items!${_id}.${iid}`, name: n, type: "weapon", img: ICON("weapons"),
      system: {
        damage: dmg, attackType: "melee", slots: 0, quantity: 1, equipped: true, hands: 1, cost: 0,
        ...(NATURAL_ATTACKS.has(n) ? { natural: true } : {}),
      },
      effects: [], flags: {}, _stats: STATS,
    };
  });
  const title = name.replace(/\b\w/g, (ch) => ch.toUpperCase());
  add("monsters", {
    _id, _key: `!actors!${_id}`, name: title, type: "npc", img: MONSTER_ICON[name] ?? ICON("monster"),
    system: {
      role: "monster", level: lvl, hp: { value: hp, max: hp }, armorClass: ac, morale: mrl, movement: mov,
      numberAppearing: na, attacksText: attacks.map(([n, d, count]) => `${count ? `${count} ` : ""}${n.toLowerCase()} (${d})`).join(", "),
      description: "", notes: "",
    },
    prototypeToken: { name: title, actorLink: false, disposition: -1, texture: { src: MONSTER_ICON[name] ?? ICON("monster") }, bar1: { attribute: "hp" } },
    items, effects: [], flags: {}, _stats: STATS,
  });
};
monster("animated armor", 18, 24, 6, [["Weapon", "d8"]], "20'", 12, "d6 (0)");
monster("bandit", 13, 4, 1, [["Weapon", "d6"]], "40'", 8, "d8");
monster("basilisk", 15, 24, 6, [["Bite", "d10"]], "20'", 9, "d6 (d6)");
monster("black pudding", 13, 40, 10, [["Touch", "3d8"]], "20'", 12, "");
monster("blink dog", 14, 16, 4, [["Bite", "d6"]], "40'", 6, "d6 (d6)");
monster("bugbear", 14, 12, 3, [["Weapon", "d6"]], "30'", 9, "2d4");
monster("bulette", 19, 36, 9, [["Bite", "4d12"], ["Claw", "3d6", 2]], "50'", 11, "0 (d2)");
monster("doppelganger", 14, 16, 4, [["Bite", "d12"]], "30'", 10, "");
monster("dragon", 20, 40, 10, [["Claw", "d8", 2], ["Bite", "4d8"]], "30' (80' flying)", 10, "d4");
monster("gelatinous cube", 11, 16, 4, [["Touch", "2d4"]], "10'", 12, "");
monster("ghost", 19, 40, 10, [["Life drain", "d6"]], "30'", 10, "1 (1)");
monster("ghoul", 13, 8, 2, [["Claw", "d3", 2], ["Bite", "d3"]], "30'", 9, "d6 (2d8)");
monster("giant", 15, 32, 8, [["Weapon", "2d8"], ["Boulder", "3d6"]], "40'", 8, "d4 (2d4)");
monster("giant frog", 12, 12, 3, [["Bite", "d4"]], "30'", 6, "d4 (d4)");
monster("giant spider", 13, 12, 3, [["Bite", "d6"]], "20'", 8, "d3");
monster("goblin", 13, 4, 1, [["Weapon", "d6"]], "20'", 7, "2d4");
monster("gnoll", 14, 8, 2, [["Weapon", "2d4"]], "30'", 8, "d6");
monster("harpy", 12, 12, 3, [["Claw", "d4", 2]], "20' (50' flying)", 7, "d6 (2d4)");
monster("hobgoblin", 13, 4, 1, [["Weapon", "d8"]], "30'", 8, "d6");
monster("kobold", 12, 4, 1, [["Weapon", "d4"]], "20'", 6, "4d4");
monster("lich", 19, 44, 11, [["Touch", "d10"]], "20'", 10, "1 (1)");
monster("mimic", 13, 28, 7, [["Pseudopod", "3d4"]], "30'", 9, "1");
monster("ogre", 14, 16, 4, [["Weapon", "d10"]], "30'", 10, "d6");
monster("orc", 13, 4, 1, [["Weapon", "d6"]], "40'", 6, "2d4 (d6×10)");
monster("owlbear", 14, 20, 5, [["Claw", "d8", 2], ["Bite", "d8"]], "40'", 9, "d4 (d4)");
monster("purple worm", 13, 60, 15, [["Bite", "2d8"], ["Sting", "d8"]], "20'", 10, "d2 (d4)");
monster("rust monster", 17, 20, 5, [], "40'", 7, "d4 (d4)");
monster("skeleton", 12, 4, 1, [["Weapon", "d6"]], "20'", 12, "3d4");
monster("treant", 17, 32, 8, [["Fist", "2d6", 2]], "20'", 9, "0 (d8)");
monster("troll", 15, 28, 7, [["Claw", "d6", 2], ["Bite", "d10"]], "40'", 10, "d8 (d8)");
monster("vampire", 17, 32, 8, [["Touch", "d10"]], "40'", 11, "d4 (d6)");
monster("werewolf", 14, 18, 4, [["Bite", "2d4"]], "60'", 8, "d6");
// Hirelings (people for hire): statistics per the hiring rules.
const hireling = (name, ac, attack, dmg, mrl, wage) => {
  const _id = id("monsters", name);
  const iid = id("monsters", name, attack);
  add("monsters", {
    _id, _key: `!actors!${_id}`, name, type: "npc", img: ICON("thought-bubble"),
    system: {
      role: "hireling", level: 1, hp: { value: 3, max: 3 }, armorClass: ac, morale: mrl, movement: "40'",
      numberAppearing: "", attacksText: `${attack.toLowerCase()} (${dmg})`, wage, description: "", notes: "",
    },
    prototypeToken: { name, actorLink: false, disposition: 1, texture: { src: ICON("thought-bubble") }, bar1: { attribute: "hp" } },
    items: [{
      _id: iid, _key: `!actors.items!${_id}.${iid}`, name: attack, type: "weapon", img: ICON("weapons"),
      system: {
        damage: dmg, attackType: "melee", slots: 0, quantity: 1, equipped: true, hands: 1, cost: 0,
        ...(NATURAL_ATTACKS.has(attack) ? { natural: true } : {}),
      },
      effects: [], flags: {}, _stats: STATS,
    }],
    effects: [], flags: {}, _stats: STATS,
  });
};
hireling("Hireling", 11, "Punch", "d2", 4, 300);
hireling("Mercenary", 15, "Weapon", "d6", 8, 600);
hireling("Expert", 11, "Punch", "d2", 7, 600);

/* -------------------------------------------- */
/*  Macros                                       */
/* -------------------------------------------- */

const macro = (name, icon, command) => {
  const _id = id("macros", name);
  add("macros", {
    _id, _key: `!macros!${_id}`, name, type: "script", img: icon, scope: "global", command,
    author: null, ownership: { default: 0 }, flags: {}, _stats: STATS,
  });
};
macro("Toggle Player Marketplace", "icons/svg/coins.svg", 'game.knavery.toggle("allow-player-marketplace");');
macro("Toggle Player Character Creation", "icons/svg/mystery-man.svg", 'game.knavery.toggle("allow-player-generate");');
macro("Toggle Player Char Gen Mode", "icons/svg/dice-target.svg", 'game.knavery.toggle("allow-player-randomization");');
macro("Toggle Player Level & XP", "icons/svg/upgrade.svg", 'game.knavery.toggle("allow-player-level-xp");');
macro("Toggle Change Log", "icons/svg/book.svg", 'game.knavery.toggle("change-log");');
macro("Game Master's Dashboard", "icons/svg/eye.svg", "game.knavery.openDashboard();");
macro("Marketplace Manager", "icons/svg/chest.svg", "game.knavery.openMarketplaceManager();");
macro("Import a Table", "icons/svg/book.svg", "game.knavery.openTableImporter();");

/* -------------------------------------------- */
/*  The guide (this project's own writing)       */
/* -------------------------------------------- */

/**
 * Each h2 gets an id, "<page>-<heading>" (the page's PAGE key, the heading's key): Foundry's
 * table of contents takes a heading's id as its anchor, so a translated heading keeps the anchor
 * the dashboard's Guide button aims at (gm-dashboard.js).
 */
const anchorHeadings = (pageKey, html) => {
  const seen = new Set();
  return html.replace(/<h2>(.*?)<\/h2>/g, (_m, inner) => {
    let slug = `${pageKey}-${keyOf(inner.replace(/<[^>]+>/g, ""))}`;
    for (let n = 2; seen.has(slug); n++) slug = `${slug.replace(/-\d+$/, "")}-${n}`;
    seen.add(slug);
    return `<h2 id="${slug}">${inner}</h2>`;
  });
};
const journal = (name, pages) => {
  const _id = id("guide", name);
  const pageKeyOf = Object.fromEntries(Object.entries(PAGE).map(([k, v]) => [v, k]));
  add("guide", {
    _id, _key: `!journal!${_id}`, name, categories: [],
    pages: pages.map(([title, raw], i) => {
      const pid = id("guide", name, title);
      const html = anchorHeadings(pageKeyOf[title] ?? keyOf(title), raw);
      // Trimmed as Foundry's StringField stores it: the template literals open with a
      // newline, and a leading newline the first world launch drops makes the pack
      // build guard report drift on every server (met on the probe fleet, 2026-11-13).
      return {
        _id: pid, _key: `!journal.pages!${_id}.${pid}`, name: title, type: "text", sort: (i + 1) * 100000,
        title: { show: true, level: 1 }, text: { format: 1, content: html.trim() }, flags: { "base-knavery": { key: keyOf(title) } }, ownership: { default: -1 },
      };
    }),
    flags: { "base-knavery": { key: keyOf(name) } }, _stats: STATS,
  });
};
/*
 * Ten pages, each titled with its reader (user decisions D6 and D7, 2026-11-14): the GM's start
 * page, the two player pages, then the GM's depth, one page per window. The titles are what the
 * in-game Guide buttons open (module/welcome.js openGuide), so a rename there is a rename here.
 */
const GUIDE_NAME = "Base Knavery Guide";
/** A content link to another Guide page by its title: the ids come from the names, so it never breaks. */
const gref = (title, text = title) =>
  `@UUID[Compendium.${MANIFEST.id}.guide.JournalEntry.${id("guide", GUIDE_NAME)}.JournalEntryPage.${id("guide", GUIDE_NAME, title)}]{${text}}`;
const PAGE = {
  start: "Start Here (GM)",
  knave: "Your Knave (players)",
  rolling: "Rolling and Fighting (players)",
  rules: "Rules: Knave, Knave 2e or a Mix (GM)",
  settings: "Settings (GM)",
  dashboard: "The Game Master's Dashboard (GM)",
  rulebook: "Your Rulebook and the Tables (GM)",
  characters: "Characters, NPCs and Monsters (GM)",
  combat: "Combat, Damage and Morale (GM)",
  items: "Items, Careers and the Marketplace (GM)",
};
journal(GUIDE_NAME, [
  [PAGE.start, `
<p>A new world plays Knave, the first edition, as written: its rules, traits, reaction, alignment, starting gear and 100 spells are built in. Knave 2e needs your own copy of the book: upload the PDF, build its tables, and the system offers to switch the rules. Any rule can be mixed. The welcome window (Settings sidebar, <b>Welcome &amp; credits</b>) says which rules this world plays.</p>
<h2>Five steps</h2>
<ol>
<li><b>Choose the rules.</b> <i>Configure Settings → Base Knavery → Configure Rules as Written</i>: the <b>Rules</b> choice at the top sets every rule to Knave 1e or Knave 2e; change any row afterwards to mix them. Your table's own rules are in <i>Configure Homebrew Rules</i>. See ${gref(PAGE.rules, "Rules")}.</li>
<li><b>Playing 2e? Upload the book and build its tables.</b> Click <b>Choose from this computer</b> in the welcome window, on the dashboard's <b>Tables</b> page or in <i>Configure Rulebook</i>. The review of the book's tables opens by itself: press <b>Build the ticked tables</b>, then answer <b>Switch to 2e</b>. See ${gref(PAGE.rulebook, "Your Rulebook and the Tables")}.</li>
<li><b>Set the game's options</b> in the other four windows under <i>Configure Settings → Base Knavery</i>: General, Creation, Inventory and Rulebook. See ${gref(PAGE.settings, "Settings")}.</li>
<li><b>Let players in.</b> Players click <b>Create Knave</b> in the Actors sidebar and choose <b>Roll Everything</b> or the <b>Character Builder</b>: one window builds the whole knave — each part rolled, rerollable or picked from the tables — at the level you set on the Toggles page. A player who may not create actors sends the finished build to your client, so be logged in. The <b>blank sheet</b> is yours to make. See ${gref(PAGE.characters, "Characters, NPCs and Monsters")}.</li>
<li><b>Open the dashboard.</b> The big button at the top of the left toolbar opens the <b>Game Master's Dashboard</b>: Requests, Combat, Time, Party, Dice, XP, Marketplace, Toggles and Tables, each a page on its rail. See ${gref(PAGE.dashboard, "The Game Master's Dashboard")}.</li>
</ol>
<h2>Where everything is</h2>
<ul>
<li><b>The left toolbar:</b> the dashboard's big button, yours only, and the rulebook's book button under it (players get one while you share the book).</li>
<li><b>The Actors sidebar:</b> <b>Create Knave</b> (players too, while the switch is on), <b>Create NPC</b>, the dashboard.</li>
<li><b>The Settings sidebar</b>, under Base Knavery: <b>Welcome &amp; credits</b>, <b>Rulebook</b>, <b>Game Master's Dashboard</b> and <b>Open the guide</b> (the players' way to this Guide). The <b>B</b> key opens and closes the rulebook too, as does the book button at the top of the left toolbar (a player's shows while the Game Master shares the book).</li>
<li><b>The Compendium tab</b>, folder Base Knavery: this Guide, Gear &amp; Prices for each edition, Careers, Marketplace, Tables, the Bestiary and the GM Macros.</li>
</ul>
<h2>What players see</h2>
<p>Create Knave while you allow it, their own sheet with its Attack window (and its Defend window while <i>Players roll to defend</i> is on), Rest and the marketplace, your roll requests, other players' item offers, your rulebook while <b>Players may read it</b> is on, and two pages of this Guide: ${gref(PAGE.knave, "Your Knave")} and ${gref(PAGE.rolling, "Rolling and Fighting")}. Never the welcome window unasked, the dashboard, Create NPC or the Bestiary. Four switches on the dashboard's <b>Toggles</b> page set what else they may do: the marketplace, character creation, Char Gen Mode, and changing level and XP.</p>
<h2>Shortcuts</h2>
<p>The <b>GM Macros</b> compendium holds eight macros to drag to the hotbar: the four player switches and the change log, the dashboard, the Marketplace Manager and Import a Table. Anyone can drag a weapon or a spellbook from a sheet they own to the hotbar to attack or cast with it.</p>

<p>The Marketplace Manager macro opens the dashboard's <b>Marketplace</b> page; the manager has no window of its own any more.</p>
`],
  [PAGE.knave, `
<p>Your sheet has four pages on a thumb rail at the window's edge, <b>Knave</b>, <b>Inventory</b>, <b>Growth</b> and <b>Description</b>, with an <b>Attack</b> button under them and, once it is switched on, <b>Defend</b> under that (on the Knave page, Attack and Defend then share one line too); while you carry a lit torch, candle or lantern a glowing flame joins them, and it goes when none is lit. The rail hangs on the window's left; to have it on the right, choose <b>Thumb rail side</b> in <i>Configure Settings → Base Knavery → Configure General</i>, your own choice that no one else's changes. Near the screen's edge it moves over to stay in view. Other players can read your sheet, not change it or roll from it. Its title bar names you, its player, before the knave's name (with no player yet it reads <b>PC:</b> and the name), and in the Actors sidebar a star marks every actor you own: your knave, and an animal or vehicle of theirs. Pop Out and Print are the icons in the title bar. The footer says which edition's creation rules made your knave, <b>1e sheet</b> or <b>2e sheet</b>; a knave made before Base Knavery 1.0.0 shows neither. Drag a weapon or a spellbook to Foundry's hotbar to attack or cast from there.</p>
<h2>Create Knave</h2>
<p>In the Actors sidebar, click <b>Create Knave</b> and choose how: <b>Roll Everything</b> makes a whole knave at once and just opens the sheet, and the <b>Character Builder</b> (it glows: start there) opens the window below; the <b>blank sheet</b> is the Game Master's. While the GM's <i>Hit points: take 5 or roll</i> rule is on, the chooser also asks the Game Master's offer: 5 hit points a level, or 1d6 if you chance the roll.</p>
<p>The builder is one window holding the whole knave: name, abilities, careers, hit points, kit, spellbooks, traits and portrait, each section with its own reroll die and a lock. <b>Roll everything unlocked</b> rerolls what you have not locked, and every list is also yours to pick from: a career, a trait, Knave 1e’s weapon. Each die shows what it rolls on: a d6 for the abilities, two d10s for a d100 table such as Careers or Names, the hit points' own die, and a pair of dice where several rolls go at once; each trait has its own die too (a d20 for the Knave 1e traits, two d10s for a 1–100 table), rerolling only that trait. The name is two fields, <b>Forename</b> and <b>Surname</b>, each with a die and a pick list fed by the world's Names and Surnames tables. Under Knave 2e you may tick <b>Place the 3 first-level points myself</b>, several in one ability if you like (p4). A knave starting above level 1 then has a row for each later level, where you pick the three different abilities that level raises by 1 (p6): the rows start at random and the section's die redraws them, so a level 2 knave reaches 4 in an ability only as 3 + 1. And the Kit's <b>Click here to add weapons, armor, or other gear</b> button opens a picker: Knave 2e (p4) grants a new knave any armor pieces or weapons they can carry, and the rest of the 2e kit is an offer too (p4), rations, rope and torches, the GM recommending the rations and torches. Each row names the slots it takes, and the picker shows the knave's Slots and Armor Class boxes at its top. Its weapons sit under <b>Melee · one-handed</b>, <b>Melee · two-handed</b> and <b>Ranged</b>, each with its damage die, a weapon that can also be thrown marked <i>melee or ranged</i>. Ammunition appears once you take a weapon that shoots it (20 arrows for a bow, 20 stones for a sling, 20 bolts for a crossbow), recommended by the GM beside the rations and torches, and goes if you put that weapon back: a house rule of this system, since p4 offers the quiver to every knave. The Kit lists only what the knave starts with, each row with a badge saying where it came from (its career, <i>Rolled gear</i>, <i>Your pick</i>, <i>GM recommends</i>) and a × to leave it behind, what a career or the dice gave included; the <b>Left behind</b> line under the list puts each back, while it fits, and rerolling a career or the Kit brings its items back too. The spellbooks have their own section after the Kit, shown while the knave has INT at first level: one row per point, each book with its own die (another spell), a pick list of the spells not yet held (hover one to read what it does) and a × that leaves the row open, for its die or its pick to fill. The coins come ticked. Nothing goes past the knave's slots: a row that would not fit says what it needs and cannot be taken, and when a reroll leaves less room (a lower CON, a career with more gear), your newest picks are set aside and named. Your coins can buy more in the Marketplace once the sheet opens. Under Knave 1e each score is the lowest of 3d6 and you may swap two. The portrait shows one named sample from each gallery: click one to use it, double-click to open its gallery in the portrait browser (the big portrait opens it too). Two boxes atop the Kit show the slots and AC the knave would have, and nothing is written until <b>Create</b>: your knave starts at the level the Game Master set, in the Party folder, with Char Gen Mode off, and a whispered card lists every roll. If you may not create actors, your finished build goes to the GM’s client, which checks it against the tables and makes the character for you, so the GM must be online.</p>
<h2>The Knave page</h2>
<ul>
<li><b>Portrait:</b> click it to choose one from the galleries; <b>Show to all</b> under it puts it on everyone's screen, after asking whether to hide the name. <b>Name</b> and <b>Pronouns</b> beside it; <b>Alignment</b> and <b>Background</b> when the GM shows them; under Knave 2e your two <b>Careers</b>.</li>
<li><b>Abilities:</b> click the d20 by an ability to roll a check. The big number is the bonus, the small one its defense, 11 + bonus; the line under each says what it is for.</li>
<li><b>Level, XP and Coins</b> under the abilities, with the XP bar.</li>
<li><b>AC</b> in the shield: 11 + the armor points of your equipped armor (with the GM's Homebrew rule <i>DEX adds to AC without armor</i>, 11 + DEX while you wear no armor, shield or helmet, up to 18). For a change that will not last (a spell, cover, a ruling), press <b>−</b> or <b>+</b> under the shield, or type a number; the number turns amber, and the arrow goes back to the armor. Stepping back onto the armor's AC does the same.</li>
<li><b>HP</b> and, under Knave 2e, <b>Wounds</b> as bars with − and +. <b>Slots</b> under them: 10 + CON; coins and wounds take slots too.</li>
<li><b>Attack</b>, <b>Rest</b> and <b>Die of Fate</b>: see ${gref(PAGE.rolling, "Rolling and Fighting")}.</li>
</ul>
<h2>Inventory</h2>
<p>One row per item: its slot number, a badge for weapons, armor, spellbooks, scrolls, magic items, relics and potions, the name (bold means equipped; click it for the description) and its tags. The icons on the right: − and + for a stack, a d20 to attack with an equipped weapon, a hand to cast, a flame to <b>light</b> a torch, candle or lantern (lighting uses one up, below), an ankh to switch a relic's <b>blessing</b>, a fist to equip, a hammer to repair, coins to <b>sell</b> (half the price; treasure in full), an open hand to <b>give</b> the item away, an arrow into a tray to <b>drop</b> it, a horse's head to <b>lead out</b> an animal or vehicle, then edit and delete. Drag rows to reorder them. Coin slots follow the items, each numbered. Wounds fill slots from the bottom up: an item or coins in a wounded slot are <b>Unusable</b> until the wound heals, and a wounded slot nothing else fills shows as a numbered <b>Wound</b> row. While you have a wound, each wounded slot shows a broken heart beside its number. <b>Add item</b> makes a blank one. <b>Marketplace</b> opens the shop while the GM allows it: <b>Buy</b> takes the coins; <b>Take</b> is free in Char Gen Mode. An NPC you own, your mule say, has the button too: what you buy there lands on it, and the knave it belongs to pays.</p>
<p><b>Lighting uses one up</b>, by this system's house rule (neither book counts lightings): a torch or candle comes off its stack as you light it, so its count drops by one and a row lit at ×0 still burns; once it is out, an empty row goes. Putting a light out gives nothing back, and lighting again takes another. A light that breaks while lit goes out (a torch or candle row left at ×0 goes with it), and a broken light will not light until it is repaired. A lantern's oil is the <b>Oil</b> count on its row (Uses on its item sheet; a new lantern holds one fill): lighting takes one, and an empty lantern is first filled from a flask in your own pack, an Oil Flask, Lamp Oil, or anything named lamp oil; with none it will not light. How long a light lasts is the GM's call: Knave 2e p13 gives a candle 8 hours and a lantern a whole expedition, and lit torches go out when the hazard die burns them; Knave 1e p3 sells torches by the hour and candles and lamp oil by the 4 hours.</p>
<p><b>Light:</b> while you carry a lit torch, your tokens light the map 40 feet around, with details within 10; a lit candle 20 feet, details within 5 (Knave 2e p13), and a lantern, a candle in a case there (p13), the same. It shows at any time of day, and with more than one lit, the one that reaches furthest. The light goes when the item does: put out, burnt out by the hazard die, sold, given away or packed on an animal (what you give or pack arrives unlit, or joins the stack it matches and takes its state). A light that breaks goes out; one in a wounded slot still burns, unless <i>Hard-mode wounds</i> breaks it. A light your token has of its own stays whenever it shines and reaches as far or further, and is back when yours goes out. Seeing by it in the dark needs your token's vision, which the GM sets, and the GM may switch these lights off.</p>
<p><b>Sharing a slot:</b> Knave 2e (p6) puts a group of small items that fit in one hand in one slot. Click a gear row's slot number to put it in the slot of the row above: both rows then show the same number, joined by a bracket, and count as one slot, however many share it (the Game Master says what fits in one hand). Click the number again to give it a slot of its own. Only plain gear that takes one slot or less shares, never a weapon, armor or a spellbook; drag a slot's first row and the whole slot moves, drag another of its rows out and it leaves. A wounded shared slot makes everything in it Unusable, an item you give away arrives in a slot of its own, and the printed sheet writes the slot on one line. A world playing Knave 1e, which bundles only identical items (the item's <b>Per slot</b>), offers no new shared slots; one made before the switch still counts as one and can be split.</p>
<p><b>Giving:</b> choose who gets it and a card appears in chat; its owner presses <b>Accept</b> or <b>Decline</b>. No GM is needed. Dropping an item on another player's sheet offers it the same way.</p>
<p><b>Selling:</b> a bundle's price is for the lot, so each one sells for half its share: the shop's Candles cost 5c for 10, and the ten fetch 2c (a sale rounds down to whole coins).</p>
<p><b>Relics and blessings:</b> a relic's patron may give it a blessing; write it on the relic's item sheet, on the <b>Blessing</b> line that shows when Kind is Relic. Once written, the relic's row gets an ankh switch: on, the row is tagged <b>Blessed</b>; off, the blessing is set aside. Knave 2e (p4, p32) lets a knave have as many blessings active at once as their CHA, so the Inventory's strip counts <b>Blessings</b> active / CHA, and switching one on past CHA is refused, for the GM too. If CHA drops below the count, the number turns red and nothing switches off by itself: set one aside. The book chooses the active blessings each morning; the switch works at any time, so keep to the morning unless the GM says otherwise. A relic that moves to another sheet (given away, or dragged to a hireling's sheet) arrives switched off, its Blessing kept, and clearing the Blessing line switches it off too. NPC sheets have no switch, though an opened row there still shows the Blessing. Knave 1e has no relics; a first-edition world that brings them in counts them the same way.</p>
<p><b>Post to chat:</b> open an item's description and press <b>Post to chat</b> under it (the item sheet has it too, beside the type) to show the table a card with the item's picture, type, tags, a relic's Blessing and the description. Secret text in the description stays out of it, and the chat's visibility setting decides who sees it, as for a roll. Only you and the GM can post your items.</p>
<p><b>Drop</b> puts the item, the whole stack, in <b>Dropped Items</b>, an actor in the Party folder that every player can open, and says in chat who dropped what, and in which scene when one is active. It records the scene on the item, and the sheet lists things by scene. Anyone takes a thing back with its <b>Take</b> (choosing which of their knaves, if they have more than one), or by dragging it onto their sheet; dragging a row from your sheet onto Dropped Items drops it too. No GM needs to be online. A stack at ×0 has nothing left to drop, give or move to another sheet. Only the GM deletes things there, renames it or changes its picture, and a player sees each thing's sheet read-only.</p>
<h2>Animals and vehicles</h2>
<p>A mule, a horse, a cart or a boat carries gear, and its marketplace row says how much: <b>carries 50 slots</b>. Buy one and it leaves your Inventory for a sheet of its own, filed with the party, which opens on its Inventory page. It <b>belongs to</b> your knave: you own it, and the other players can read its sheet. You may rename it and change its HP, AC and description, but only the GM sets its slots, crew, speed and role, or hands it to another knave: this system's house ruling. Load it by dragging rows from your Inventory onto its sheet, and back again; what it carries never fills your slots. You may load it past what it carries: its count turns red, and the GM rules what that costs. A GM must be online for it to get its sheet. Until one is, it waits on your Inventory with a <b>Lead out</b> control (a horse's head) to try again; its slots, crew and speed are the GM's there too. Animals that carry nothing, such as a dog or a goat, stay ordinary rows. Sold it, lost it or it died? Press <b>Let it go</b> on its sheet: after a yes it leaves your knave, the Actors list and every map for good. It must carry nothing first, so unload its Inventory page; only the GM can let a loaded one go. The GM hears of it and settles any coins. A GM must be online.</p>
<p>Your Inventory lists the animals and vehicles that belong to you on a line under its strip, <b>With you: Mule 12/50</b>: the slots each uses out of what it carries, red when loaded past them. Click one to open its sheet. What is packed on it counts for two things, by this system's house rulings (the books do not say): when your own pack has no ration, a rest eats one from your mule or cart, if you own it, and the rest card names it; and treasure on it counts when the party brings loot back, while it is in the Party folder. Two things must be on your own sheet: arrows, sling stones and bolts, to be shot, and relics, whose blessing switches off when loaded onto it (switch it on again once the relic is back on you). A torch, candle or lantern packed on it arrives unlit, and an animal or vehicle never lights its token.</p>
<h2>Spellbooks and scrolls</h2>
<p>Cast from the row. Knave 2e: as many spellbooks a day as your INT, each once; the Inventory's strip counts <b>Spells left today</b>. Knave 1e: each book once a day, no total. A scroll is cast once by anyone, does not count, and crumbles. The card gives the spell's level: your INT (2e) or your level, L (1e).</p>
<h2>Growth</h2>
<p>The XP bar, what the next level brings, the ladder of levels and titles, your careers (2e), and notes the GM writes for you. When your XP reaches the next level, an up arrow in the title bar and a <b>Level Up</b> button open the level-up window: tick three different abilities or press <b>Random</b>; max HP follows the GM's rule. Under <i>Hit points: take 5 or roll</i> (Homebrew Rules) the window asks instead: <b>Take 5</b>, or <b>Roll 1d6</b> and take what comes.</p>
<h2>Description</h2>
<p>Your traits: Knave 2e's (Personality, Mannerism) when the GM's book is in, and Knave's (Physique to Misfortune). A <b>Backstory</b> with a counter that guides you to 35 words, never a limit. <b>Notes</b>.</p>
<h2>Char Gen Mode</h2>
<p>The toggle in the title bar, while the GM allows it. On, dice and pick-lists appear by the portrait, name, traits, careers, max HP and coins; <b>Roll Character</b> opens the character builder and lands its build on your sheet; the abilities can be typed, within the level's points (3 at level 1 and 3 more a level, no score above level + 2, and only the first level's 3 may share an ability: each later level adds 1 to three different abilities, Knave 2e p6; Knave 1e's rolled scores are capped at 6 + one a level); level and XP too, if the GM allows; the marketplace offers <b>Take</b>. Careers change only at level 1, two at most.</p>

<p><b>Print</b> makes a one-page sheet, for A4 or Letter paper.</p>
`],
  [PAGE.rolling, `
<p>Every check, save and attack opens the same small window first: <b>Roll with Disadvantage</b>, <b>Straight Roll</b> or <b>Roll with Advantage</b>. Hover a button to see what it does in this world: +5 or −5 to the roll (Knave 2e), or two d20s keeping the higher or lower (Knave 1e).</p>
<h2>Checks</h2>
<p>Click the d20 by an ability. The target is 11 + <b>Difficulty</b>; 5 is the usual difficulty, so 16. The card says <b>Success</b> or <b>Failure</b>. A save is the matching ability's check; the Game Master asks for it.</p>
<h2>The Game Master's requests</h2>
<p>When the GM asks for a roll, your window opens by itself with the reason, the difficulty filled in and, if the GM set the edge, one button only ("The GM set this roll"). A request to <b>Generate a spell</b> opens a window instead: a rolled formula and its words; roll one word again if you like, adjust the name, then <b>Add as a spellbook</b>. Its effect is yours and the GM's to agree.</p>
<h2>The Attack window</h2>
<p>Press <b>Attack</b> on the Knave page or the rail. The window opens beside your sheet, as a check's and the Defend window do, so the sheet stays in view. Choose a <b>Weapon</b>: your equipped weapons, or <b>Improvised</b> (a fist or a rock: d4 with STR, no slot, nothing to break). Choose a <b>Target</b>: the tokens you can see, nearest first; your own targets when you have several; or no target. <b>Hide other player characters</b> keeps your friends out of the list. <b>Roll damage at the same time</b> puts the damage on the same card. Melee rolls d20 + STR, ranged d20 + WIS, or d20 + DEX when the Game Master's Homebrew Rules say so. A <b>Melee or ranged</b> weapon (a dagger, a hand axe) asks <b>Attack as</b>: Melee or Ranged, each with its ability and bonus, starting on the way you last used it; thrown, it spends no ammo, and the GM says where it lands. A weapon that can be swung in one hand as well as two (the <b>Longsword</b>) asks <b>Grip</b>: Two hands or One hand, each with its damage (d8 or d6), starting on the grip you last used; the card says which, and its <b>Roll damage</b> rolls that grip's die. A weapon the GM gave a <b>To hit</b> or <b>Damage</b> modifier (Homebrew Rules) adds it, and its row's tags show it.</p>
<h2>Reading the card</h2>
<ul>
<li>Each target reads <b>Hit</b> or <b>Miss</b>, and the chosen token becomes your target on the map.</li>
<li>Knave 2e: 21 or more also earns a free maneuver, which needs no roll (see Maneuvers and stunts below). A natural 1 breaks the weapon when the GM's switch says so, though never a <b>Natural attack</b> such as the bestiary's claws and bites. Tick <b>Power attack</b> in the Attack window before the roll (a melee weapon, Knave 2e): the damage dice are doubled and the weapon breaks.</li>
<li>Knave 1e: a natural 20 that hits rolls one more damage die and puts a <b>Wear armor</b> button on the card for the target's owner, who picks the piece that loses a point of quality. A natural 1 costs your weapon a point (never a <b>Natural attack</b>, such as a claw); at 0 it is Broken. A hit must beat the armor defense, not equal it, a natural 20's too: one that misses is only a natural 20.</li>
<li><b>Damage</b> under the roll, with <b>Apply</b> (and <b>Direct</b> under Knave 2e) for you and the GM: it goes to the targets hit, else to your targeted or selected tokens. <b>Roll damage</b> appears when you did not roll it at once.</li>
</ul>
<h2>Ammo</h2>
<p>A house rule of this system, not the books': neither edition counts shots, and the GM can switch it off (<i>Ranged attacks use up ammo</i>, Configure Homebrew Rules). The shipped bows shoot arrows, the slings sling stones and the crossbow bolts (a weapon's <b>Ammo</b> on its item sheet says what it shoots). The Attack window shows beside such a weapon how many you carry, and each shot takes one from the first such stack on your own Inventory page, after the roll; the card says how many are left. With none at hand the shot still goes, the card says so, and the GM rules what it means. An emptied stack stays on the page as ×0, so its + brings arrows back once you pick them up. Ammo loaded on your mule or cart counts only once it is back on your own sheet. Melee weapons, Improvised and NPCs use none.</p>
<h2>Maneuvers and stunts</h2>
<p>A maneuver works on a foe without hurting it: a shove, a trip, a disarm. It can harm only through what follows, such as a fall from a ledge, and the GM says what may be tried. There is no Maneuver button: click the d20 by the ability that fits what you do, with the foe's number as the <b>Difficulty</b> (ask the GM for it).</p>
<ul>
<li><b>Knave 2e</b> (p7, p20): a maneuver takes your action for the turn, as an attack does. The Difficulty is the foe's score in the ability that resists; a creature without ability scores uses its level. The edge buttons work as on any check, and careers never add to it. An attack totalling 21 or more also brings a <b>free maneuver</b>: the card's line says so, and it succeeds without a roll. Say what you do, and the GM agrees.</li>
<li><b>Knave 1e</b> (p4, p5) calls them <b>stunts</b>. A stunt takes your action in place of an attack and is an opposed save: your ability against the foe's defense in the ability that resists. The Difficulty is the foe's bonus there, or a monster's level: the card's target, 11 + bonus (the defense the sheet shows), is the same test as beating the book's defense of 10 + bonus. Knave 1e gives no free stunt on a high roll. With advantage over a foe, choose one: the attack or the stunt rolled with advantage, or an attack and a stunt in the same round, both without it (two <b>Straight Rolls</b>).</li>
</ul>
<h2>Defending</h2>
<p>When the GM ticks <i>Players roll to defend</i>, you roll when your knave is attacked, in place of the attacker: both books allow it (Knave 1e p4, Knave 2e p7). Press <b>Defend</b>, the shield under Attack on the rail or beside Attack on the Knave page; like the Attack window, it opens beside your sheet. Choose the <b>Attacker</b>: the tokens you can see, nearest first, starting on your target, the attacker you last faced, the nearest foe or the nearest other creature that is not friendly, never another player's knave or a hireling; with none of those it starts on <b>Not on the map</b>, where you type the name, level and damage the GM gives you. Choose <b>Its attack</b>: one of its weapons, <b>Improvised</b> for a character, or <b>Another attack</b>, whose damage you type. You roll d20 + your armor: AC − 11, your armor points (Knave 2e), or AC − 10, your armor bonus (Knave 1e). <b>Defend with</b> is Armor unless you change it: pick an ability instead (STR against a grapple, say; each option shows your bonus) and the defend becomes the opposed check both books reverse the same way (Knave 2e p7, Knave 1e p4's opposed saves) — d20 + that ability against 11 + <b>Its level</b>, typed in the window and prefilled from the attacker; an ability check is no attack, so it rolls no damage and gives no critical, breakage or maneuver. The window shows what you need, each book's own way: under Knave 2e attacks the attacker's difficulty, 11 + its level (p7), meet it or beat it and the attack misses; under Knave 1e's, the defense to beat, 10 + the bonus (p4). The odds are the same. Then press the button for the attacker's edge: <b>Attacker has Advantage</b>, <b>Straight Roll</b>, or <b>Attacker has Disadvantage</b>. Under the ±5 advantage rule its advantage raises that difficulty by 5 and its disadvantage lowers it by 5, your roll untouched; under the 2d20 rule your d20 rolls twice, keeping the lower for its advantage, the higher for its disadvantage. The card names the edge the same way. <b>Other modifier</b> is added to your own roll. On a hit, <b>Roll its damage at the same time</b> puts its damage on the card with <b>Apply</b>, aimed at your knave; otherwise press <b>Roll its damage</b> on the card. A creature with two attacks is defended twice.</p>
<p>The GM may send you the window. From the dashboard it opens on the attacker they chose, and you may change it. From a monster's Attack window it comes with the attacker, its attack and the GM's modifier set (a +2 to its attack shows as −2 to you), so you only roll. A line at the top says why, and an edge the GM set leaves you that one button. When your map shows another scene, the attacker is under Not on the map with its numbers filled in.</p>
<ul>
<li><b>Knave 1e</b> (p5): your natural 1, when the attack hits, is its critical hit, one more damage die, and <b>Wear armor</b> lets you pick the piece that loses a point. Your natural 20 costs its weapon a point of quality, which the weapon's owner (the GM, for a monster) marks from the card; a <b>Natural attack</b>, such as a claw, loses nothing.</li>
<li><b>Knave 2e</b>, a house rule of this system: the book's reversed roll (p7) says nothing of natural rolls, so here your natural 20 counts as the attacker's natural 1, and its weapon breaks while <i>A natural 1 breaks the weapon</i> is on; the GM marks it from the card. A <b>Natural attack</b>, such as a claw, never breaks. A total low enough that the attacker's own roll would have been 21 or more gives it a free maneuver, and the card says so.</li>
</ul>
<h2>Damage, wounds and death</h2>
<p>Damage comes off HP first. Under Knave 2e, each point past 0 fills a slot with a wound, from the bottom of the Inventory up: empty slots, then coin slots, then the lowest item, which is <b>Unusable</b> until the wound heals (whether it was dropped or broken is the table's call). Every slot wounded is death. Direct damage skips HP. Under Knave 1e there are no wounds: at 0 HP you are unconscious, at −1 dead.</p>
<h2>Rest</h2>
<p>Press <b>Rest</b> and tick what is true: <b>Slept two watches</b>, <b>Ate a meal the night before</b>, <b>In a safe haven</b>. Knave 2e: sleep and a meal bring HP back to full, and a safe haven heals one wound too. Knave 1e: a night's rest after a meal heals d8 + CON; a safe haven, all HP. Spellbooks are ready again either way, and a card says what happened. The meal eats one ration from your Inventory or, when you carry none, from a mule or cart of yours (a house rule of this system).</p>
<h2>Casting</h2>
<p>The hand on a spellbook's row. Knave 2e: as many books a day as your INT, each once, cast at your INT. Knave 1e: each book once a day, no total; L is your level. A scroll is cast by anyone, once, and crumbles. Under Knave 2e choose the spell's level, 1 up to your INT, and every cast card carries the <b>Save</b> line.</p>
<h2>Die of Fate</h2>
<p>A d6 for when fate, not skill, decides. Anyone can roll it from any sheet.</p>`],
  [PAGE.rules, `
<p><i>Configure Settings → Base Knavery → Configure Rules as Written</i>: the books' rules. Each rule is its own setting, under the headings below. The <b>Rules</b> choice at the top sets them all to Knave 1e or Knave 2e, and reads <i>Custom (a mix)</i> once they differ. Change any row to mix the editions; nothing on an existing character changes. "Knave 1e" here is the first edition, whose title is simply Knave.</p>
<p>Outside Knave 1e, different small gear can share one slot from the Inventory's slot numbers (Knave 2e p6, small items that fit in one hand); Knave 1e (p4) bundles only identical small items, which the item's <b>Per slot</b> does in both. No setting: the edition decides, and a shared slot made before a switch to Knave 1e still counts as one.</p>
<h2>Creation</h2>
<ul>
<li><b>Abilities at creation.</b> Knave 1e: each is the lowest of 3d6, rolled in order, and the player may swap two. Knave 2e: 3 points, rolled by 3d6 or placed; a character starting above level 1 who places them places the whole allowance, 3 more a level, no score above level + 2.</li>
<li><b>Starting kit.</b> Knave 1e: rolled armor and gear, two rations and a weapon of the player's choice; no coins, no spellbook. Knave 2e: two careers and their items, 3d6 × 10 coins, rations, rope and torches, and a random spellbook per point of INT. <i>Knave 2e careers + Knave 1e gear</i> adds the 1e gear tables to the careers. The whole 2e kit is the book's offer, never forced (p4: whatever the knave can carry): in the Character Builder's kit picker the rations, rope and torches are taken only when the player adds them, the rations and torches marked as the GM's recommendation; the coins come ticked, and can buy more in the Marketplace once the sheet opens. Any armor pieces or weapons come free too, picked from the price list in the same window. The quiver of 20 arrows is offered only once the knave takes a weapon that shoots it, a house rule of this system (p4 offers it to every knave). Nothing goes past the knave's slots: what would not fit cannot be taken, and a reroll that leaves less room sets the newest picks aside. Roll Everything, with no window to choose in, takes the coins, the rations and the torches, arms the knave as a player would — a random weapon, the best body armor that fits, a shield and a helmet while slots allow — and takes the ammo its own weapons shoot, all within its slots. As this system's own house change, a sling also brings 20 sling stones and a crossbow 20 bolts. A knave already carrying that ammo gets no more.</li>
<li><b>Alignment</b> and <b>Background</b> (Knave 1e traits). On, each shows on the Knave page under the pronouns and is rolled for new characters; off, hidden and never rolled.</li>
</ul>
<h2>Hit points</h2>
<ul>
<li><b>First-level HP.</b> Knave 1e: 1d8. Knave 2e: 1d6. Or 1d4 + 2, a house rule. Under a reroll rule it is also the first die of every reroll.</li>
<li><b>HP at each level.</b> Knave 1e: roll one d8 per level; below the old maximum, the maximum goes up by one instead. Knave 2e: reroll one d6 per level; not above the old maximum, up by one. Or add 1d6; or reroll and keep the higher.</li>
</ul>
<h2>Death and healing</h2>
<ul>
<li><b>Death.</b> Knave 1e: unconscious at 0 HP, dead at −1, no wounds. Knave 2e: damage past 0 HP fills slots with wounds; every slot wounded is death.</li>
<li><b>Healing.</b> Knave 1e: a night's rest after a meal heals d8 + CON; a safe haven restores all HP. Knave 2e: full HP after two watches of sleep and a meal; a safe haven heals one wound.</li>
</ul>
<h2>Spells</h2>
<ul>
<li><b>Spells per day.</b> Knave 1e: any number of spellbooks a day, each once, cast at the caster's level (L). Knave 2e: as many as INT, each once.</li>
<li><b>Spell list.</b> Knave 1e's 100 level-less spells ship with the system. <i>Your Spells table, else Knave 1e</i> draws random spellbooks from your own Spells table once it has rows; <i>Knave 1e's 100 spells, always</i> keeps to the first edition.</li>
</ul>
<h2>Combat</h2>
<ul>
<li><b>Attacks.</b> Knave 1e: weapons have 3 quality, armor 1 to 7. A natural 20 that hits adds one damage die, and the card's <i>Wear armor</i> button lets the target's owner pick the piece that loses a point; a natural 1 costs the weapon a point. At 0 the item is destroyed (marked Broken); Repair costs 10% of its price a point. No power attack, no free maneuver. Knave 2e: a power attack doubles the damage dice and breaks the weapon, and 21 or more earns a free maneuver. Under Knave 1e a hit must beat the armor defense; under Knave 2e it equals or exceeds AC.</li>
<li><b>A natural 1 breaks the weapon.</b> Knave 2e attacks only; under Knave 1e a 1 costs quality. Off, a 1 is just a miss.</li>
<li><b>Players roll to defend</b> (off). Both books let the player roll in place of the attacker (Knave 1e p4, Knave 2e p7). On, every character's rail gets <b>Defend</b> under Attack: d20 + AC − 10 under Knave 1e attacks, or AC − 11 under Knave 2e's, and the attack misses once the knave meets or beats the attacker's difficulty — 11 + its level (Knave 2e p7), shown under 1e attacks as beating the defense, 10 + the bonus (p4) — the same odds as the attacker's own roll. The Rules choice leaves this row as it is, and it never makes a world Custom. Natural rolls follow the attack rule: Knave 1e's as written (p5); under Knave 2e, a house rule of this system, the defender's natural 20 breaks the attacker's weapon (never a natural attack, such as a claw) and a low enough total gives it a free maneuver.</li>
<li><b>Initiative</b>, a choice. Knave 1e: you roll one d6 at the start of each round, 1–3 the enemies act first, 4–6 the player characters (characters, players' tokens and friendly tokens). Knave 2e: one CHA check between the sides' leaders decides who acts first, and the order holds for the fight. Individual: Foundry's own tracker rolls d20 + CHA per token.</li>

<li><b>Advantage and disadvantage.</b> Knave 1e: two d20s, keep the higher or lower. Knave 2e: +5 or −5.</li>


</ul>
<h2>Money</h2>
<ul>
<li><b>Prices and wages.</b> Knave 1e: the copper price list (the <i>Gear &amp; Prices (Knave 1e)</i> compendium and its "Market 1e" aisles) and henchmen paid by the day; Lodging &amp; Meals and Buildings are service aisles, hidden until you show them, whose rows only take the coins. Its Dagger and Spear are <b>Melee or ranged</b>, this system's house change: Knave 1e (p3) marks no weapon as thrown. Knave 2e: its prices and monthly wages.</li>
<li><b>Coins per slot.</b> Knave 1e: 100. Knave 2e: 500. Only while <i>Coins take slots</i> (Configure Inventory) is on.</li>
</ul>
<h2>Advancement</h2>
<ul>
<li><b>Knave 1e XP: a level every 1,000.</b> Off, Knave 2e's XP table: 2,000, 4,000, 8,000 and doubling.</li>
<li><b>XP for treasure.</b> Knave 1e: off, XP comes from deeds; its designer's note allows XP for gold, 1 XP per 100 copper, and choosing that still plays Knave 1e. Knave 2e: 1 XP per coin of treasure brought back. Awarded on the dashboard's XP page.</li>
</ul>
<h2>Homebrew Rules</h2>
<p><i>Configure Settings → Base Knavery → Configure Homebrew Rules</i> holds your table's own rules, apart from the editions: none of them makes a world read as Knave 1e, Knave 2e or Custom, and each works in any world when ticked. The first five were written for Knave 2e and start off; the rest are this system's house rules, which neither book has.</p>
<ul>
<li><b>DEX adds to AC without armor</b> (off): every point of DEX adds 1 to a character's AC while they wear no armor at all, a shield or a helmet included, up to 7 points (AC 18, the best armor's). Under the shield the sheet reads <b>+3 DEX</b> where it would read the armor points. NPCs keep their own AC.</li>
<li><b>DEX for ranged attacks</b> (off): ranged attacks roll d20 + DEX in place of WIS, an NPC's with ability scores too (a monster that rolls its level adds it either way), and the abilities' lines move <i>Ranged attacks</i> from WIS to DEX. Only one of the two DEX rules can be on: ticking one in the window unticks the other.</li>
<li><b>Weapon To hit and Damage modifiers</b> (off): every weapon's item sheet, a relic weapon's too, gets a <b>To hit</b> and a <b>Damage</b> box. Only the Game Master fills them; players read them. To hit adds to the attack roll; Damage is added once to the damage, after a power attack's or a critical's extra dice, and damage never goes below 0. The weapon's row reads <b>d6+1</b> and <b>+2 to hit</b>. Off, the boxes hide and nothing is added; the numbers are kept for when it comes back on.</li>
<li><b>Career 2 is a failed career</b> (off), an homage to Electric Bastionland's failed careers: every knave's second career is the one they failed at, and the builder and the sheet call it the <b>Failed Career</b>: the Knave page shows <b>Career</b> with the first and a <b>Failed Career</b> line under it, and the builder notes under that row that its items take no slot. By this system's own rule, what it gave weighs nothing while that knave carries it: its rows take no slot, and the Inventory tags them with the career's name in a dashed outline. Given to another knave, an item weighs again; a swapped career keeps its place, so Career 2 stays the failed one. Worlds with careers only; off, every career is ordinary again.</li>
<li><b>Crossbows take two slots</b> (off): a crossbow fills two slots, as Knave 2e's two-handed weapons do, in place of the three of Knave 1e's crossbow, which both price lists sell. Any weapon that shoots bolts counts as a crossbow.</li>
<li><b>Hard-mode wounds</b> (off), a house rule of this system: an item in a wounded slot breaks instead of being Unusable until the wound heals.</li>
<li><b>Ranged attacks use up ammo</b> (on), a house rule of this system: neither book counts shots. On in every world unless you untick it. A character's ranged shot takes one arrow, sling stone, bolt or ammo of your own from that knave's Inventory, and the card says how many are left, or that none was at hand: the shot still goes, and you rule. NPCs shoot freely. Off, nothing is counted.</li>
<li><b>Hit points: take 5 or roll</b> (off), a house rule of this system: each level — at random character creation and every level up — gives 5 max HP, or 1d6 if the player chances the roll. The choice sits in the character builder's Hit points section and the Level Up window, Take 5 first; a 1d6 roll posts to chat. It replaces the edition's hit point rules while on, in Knave 1e and 2e worlds alike.</li>
</ul>
<h2>Old worlds and the switch</h2>
<p>A world made before version 0.2.0 kept the Knave 2e rules it played: at the first Game Master login, every rule it never set was written with its 2e value, and a rule added later takes the edition the others play. When you build tables from your Knave 2e book, the system asks whether to switch the world to Knave 2e rules. Switching never changes a character you already have.</p>
<p><i>Knave 1e's rules are from Knave (first edition) by Ben Milton, CC BY 4.0, adapted here as automation and settings.</i></p>`],
  [PAGE.settings, `
<p><i>Configure Settings → Base Knavery</i> has seven buttons: <b>Configure General</b>, <b>Configure Creation</b>, <b>Configure Inventory</b>, <b>Configure Rules as Written</b> and <b>Configure Homebrew Rules</b> (${gref(PAGE.rules, "their own page")}), <b>Configure Rulebook</b> and <b>Configure Printing</b>. Each window scrolls its rows under a <b>Save</b> that stays in reach; <b>Reset Defaults</b> puts every row back. The settings are the world's: players share them. One setting is each user's own, players' too: <b>Thumb rail side</b> in <b>Configure General</b>, the side of the window the page tabs hang on in sheets and the dashboard, left unless they pick right. Players open Configure General as well, and see only that row.</p>
<h2>Configure General</h2>
<ul>
<li><b>Roll damage with every attack:</b> pre-ticks <i>Roll damage at the same time</i> in the Attack window, and <i>Roll its damage at the same time</i> in the Defend window.</li>
<li><b>Show traits:</b> the traits block on the Description page.</li>
<li><b>Change log:</b> whispers you and the sheet's owners (never those who only observe it) a card when someone edits it by hand: name, HP, coins, XP, level, wounds, AC, pronouns and abilities, items added, removed, counted or equipped. The system's own actions stay silent; Rest, Level Up and Heal Wound name themselves.</li>
<li><b>Lit lights shine on tokens:</b> on by default. A character or NPC carrying a lit torch, candle or lantern lights its tokens on every scene, at any time of day, in the scene's own units (a scene measured in anything but feet, metres, yards, miles or kilometres counts a grid space as 5 feet); an animal or vehicle never does. Nothing is written to the tokens: Token Config keeps the token's own light, which shows whenever it shines and reaches as far or further (while the carried light wins, Token Config's preview shows it too). Off, every token is as you set it, at once. For players to see by it in the dark their tokens need vision: Foundry's <i>Prototype Token Overrides</i> switches it on for tokens placed from then on, and a token already on a scene needs <b>Vision</b> ticked in its own Token Config, or placing again. If another module takes over how tokens are prepared, the lights cannot show, and you are warned at login.</li>
<li><b>Welcome window on start:</b> opens for the Game Master at every login and refresh. Players never see it unasked.</li>
</ul>

<p><i>Advantage and disadvantage</i> lives in Configure Rules as Written, under Combat, with an edition value.</p>

<h2>Configure Creation</h2>
<ul>
<li><b>Players may create characters:</b> shows Create Knave to players. Off, only you make them.</li>
<li><b>Players may use Char Gen Mode:</b> the title-bar toggle on their sheets, with its dice and pick-lists, editable abilities and Roll Character; and Level Up, which needs only the XP.</li>
<li><b>Players may change level &amp; XP:</b> in Char Gen Mode. Off, only you may; Level Up still works.</li>
<li><b>Your portrait folder:</b> a folder in your user data (<code>knavery-portraits</code> unless you change it). Its images come first in the portrait picker and in random portraits; <b>Rescan folder</b> on the picker's Yours tab after adding files, and players see the list you scanned.</li>
<li><b>Portrait galleries:</b> a box for each gallery (Yours, Jon Aspeheim, Lydia Comer, Tlomdev, Icons), all ticked by default. Untick one to hide it from every portrait picker and from random portraits. They are the same switches as the dashboard's Toggles page: change either and both follow.</li>
</ul>
<h2>Configure Inventory</h2>
<ul>
<li><b>Players may use the marketplace:</b> the Marketplace button on the sheets they own, characters and NPCs, and selling.</li>
<li><b>Coins take slots:</b> as many to a slot as <i>Coins per slot</i> (Rules) says.</li>
<li><b>Hacks:</b> <b>Rations per slot</b> (1 to 10) and <b>Torches per slot</b> (1 to 5). Both books put a day's rations and one torch in a slot. Set a number and every item named Rations or Torch shares a slot that many at a time, with − and + on its row. Knave 1e's gear table hands out torches in fives: set Torches per slot to 5 to keep them in one slot. Candles and arrows keep their own bundles, 10 and 20 to a slot.</li>
</ul>
<h2>Configure Rulebook</h2>
<ul>
<li><b>Your rulebook PDF:</b> <b>Choose from this computer</b> uploads your copy to the server's <code>knavery-rulebook</code> folder; the folder button picks a PDF already on the server. Only the path is stored; anyone logged in who knows the address can fetch the file.</li>
<li><b>Players may read it:</b> players get the reader and you can show them a page. Off hides the reader; the file stays reachable.</li>
<li><b>Page offset:</b> book page minus printed page, a two-page spread counting as two. In the Knave 2e PDF, printed page 1 is the seventh page, so 6.</li>
<li><b>Build tables from the book</b> is here too. See ${gref(PAGE.rulebook, "Your Rulebook and the Tables")}.</li>
</ul>
<h2>Configure Printing</h2>
<ul>
<li><b>Paper:</b> Auto, A4 or Letter.</li>
<li><b>Text size</b> of the printed sheet.</li>
<li>Whether <b>career features</b>, the <b>backstory</b> and the <b>notes lines</b> print.</li>
</ul>
<p>The sheet is one page at every setting.</p>`],
  [PAGE.dashboard, `
<p>Open it from the big button at the top of the left toolbar, the Actors sidebar, the Settings sidebar or the <i>Game Master's Dashboard</i> macro. It opens on the Party page. Its pages sit on a thumb rail off the window's edge, the title bar names the open page, and the rail's last button opens this Guide.</p>
<h2>Requests</h2>
<p>Ask the players for a roll. Tick <b>Who</b> (<b>All</b> ticks everyone), choose the <b>Roll</b> (an ability check, a save, <b>Generate a spell</b> or <b>Defend roll</b>), the <b>Edge</b> (the player chooses, or Disadvantage, Normal or Advantage), the <b>Difficulty</b> (the target shows beside it, 11 + difficulty, with a short guide under it) and <b>Why</b>, the words the players see. <b>Ask for the roll</b> posts a card and opens each player's roll window with the difficulty filled in. <b>Results</b> lists every character's state: waiting, offline, or the total with a tick or a cross. The d20 beside a waiting or offline name rolls it for them from your client. An answer always reaches you: a player whose chat is set to Self rolls it as a private GM roll.</p>
<p><b>Defend roll</b> (while <i>Players roll to defend</i> is on): the difficulty goes. <b>Attacker</b> lists the NPCs on the scene you are viewing, nearest your selected token first, so select the monster that attacks and it comes first; or leave the choice to the player. The <b>Edge</b> reads in the attacker's words: the player chooses, Attacker has Advantage, Straight Roll or Attacker has Disadvantage. Each player's Defend window opens on that attacker, which they may change, and an edge you set leaves them that one button. <b>Results</b> shows whether the attack missed or hit, with the total. A monster's Attack window can send the same request, locked to that monster (see ${gref(PAGE.combat, "Combat, Damage and Morale")}).</p>
<p><b>Generate a spell</b> (Knave 2e p27): choose the characters, add a reason if you like, and send. Each player's window shows the rolled spell; they may roll one word again and adjust the wording, then <b>Add as a spellbook</b>. Its effect is left for the player and the GM to agree. A player who is away can have you generate it from the request's result line. The six tables (Spell Formulae, Wizard Names, Qualities, Effects, Elements, Forms) are Knave 2e text, so they do not ship: build them from your PDF, or import them by name.</p>
<h2>Combat</h2>
<p>The damage box: a dice formula under <b>Damage</b>, a <b>Source</b> the card names, <b>Direct</b> (skips HP; a creature takes it tripled), and <b>Apply to</b> the selected tokens, the targeted tokens or the characters you tick. <b>Roll and apply</b> rolls once and applies the total to each.</p>

<p>Above it, the fight: the round and the acting side, <b>Roll initiative</b> by the edition's rule, <b>Next side</b>, <b>Surprise</b> with its result buttons, the leaders' two choices (<b>Party's leader</b>, <b>Enemies' leader</b>, or <i>Pick for me</i>), <b>Mark defeated</b> and <b>Morale</b> for the selected tokens, and <b>Rally</b> (Knave 2e). See ${gref(PAGE.combat, "Combat, Damage and Morale")}.</p>

<p>Hazard presets (Knave 2e p21: falling, fire, on fire, freezing, lightning) fill the formula and Direct for you.</p>
<h2>Time</h2>
<p>Choose <b>Dungeon: 10-minute turns</b> or <b>Travel: 4-hour watches</b>. <b>End the turn</b> (or <b>End the watch</b>) moves the world clock on and rolls the hazard die; the line above counts the turn, or the day, its watch of six and the watches travelled today. <b>Roll the hazard die only</b> leaves the clock alone; <b>Start again</b> resets the count. Tick <b>The party is resting</b> and fatigue is ignored; untick <b>Travelling this watch</b> for a watch in camp. More than three watches of travel in a day adds the forced-march note to the card: 1 direct damage unless a CON check is passed.</p>
<p>The hazard card is whispered to you with the face and what it means. Three faces carry a button, and nothing on a sheet changes until you click it. <b>Deal the fatigue</b> lists the party (everyone in the Party folder) so you can untick whoever rests, then deals 1 damage to the others; animals and vehicles start unticked, and one whose HP you have not set takes nothing. <b>Burn out the lit torches</b> puts out every lit torch (lighting took it off its stack, so nothing more is taken, and a row left at ×0 goes), on the party's sheets and on any party member's token that keeps its own copy of its gear (a hireling opened from its token), which the card names; their tokens go dark unless a candle or lantern is still lit. <b>Roll for spoiled rations</b> rolls a d6 per ration and each 1 spoils. A second press asks first. Encounters, shifts and signs are yours to play out; the Dice page helps.</p>
<p><b>Forage</b> (Knave 2e p8) spends a watch on a WIS check for d6 rations; the watch then ends and the hazard die rolls. Animals and vehicles are not offered to forage, nor to carouse.</p>
<p><b>Wages</b> lists every hireling with a wage, who employs them and when it is due: a month is 30 days of the world clock, and a Knave 1e henchman is owed by the day. <b>Pay</b> takes the coins from the employer named on the hireling's sheet and moves the due date on, settling every day owed.</p>
<h2>Party</h2>
<p>Everyone in the <b>Party</b> folder of the Actors tab (or a folder inside it) at a glance: HP (and whether they are unconscious or dead), AC (amber while changed for now on the sheet; hover it for its own AC), wounds, slots used, coins, rations carried (red when a knave has none), the spellbooks still ready today, the abilities' bonuses on a line of their own, and their lights and which are lit. Click a name to open the sheet, and a lit light to put it out (the knave's players see it go out on their sheet).</p>
<p>Only they appear here, and only they count on the Time page (fatigue, torches, rations, carousing, foraging) and the XP page. Base Knavery makes the folder and files each new character in it. Drag a knave out to bench them; drag a hireling or another NPC in to bring them along. Each row names its players: a character's, and an NPC's own (the players who own a mule), else those of the knave it belongs to or works for, with its role after them ("Alice · Hireling"); hover it to see which knave. The same names stand in each sheet's title bar ("Alice: Mule"), and in the Actors sidebar a star with the players' names marks every actor a player owns. Characters with a player who are outside the folder are named at the top, with <b>Move them in</b>; if you delete the folder, <b>Make the Party folder</b> brings it back.</p>
<p><b>Dropped Items</b>, an item pile in the Party folder, holds what the knaves drop (the Inventory's <b>Drop</b>), grouped by the scene it was dropped in. Base Knavery makes it at your login whenever it is missing; you may rename it or move it. Every player owns it, so things go in and out with no GM online: <b>Take</b> on a row, or a drag onto a sheet. Only you delete things there, rename it, change its picture or delete it, and players see its things' sheets read-only; as with any actor a player owns, a player could still drag its things about, so it is a record kept in good faith. It is not a party member: it is not on this page, its loot counts on no XP award, and it never joins a fight. A drop names the knave; a monster's names it only when its token's nameplate shows the name to everyone, else Unknown creature, and a hidden token's drop is told only to you. You can make another pile yourself, <b>Item pile</b> in Create Actor, for a heap the party finds: the same sheet, and owned by no one until you share it.</p>
<h2>Dice</h2>
<p>Rolls for you, whispered. <b>Hazard dice</b>: the dungeon and travel dice alone, without moving the clock. <b>Encounters</b>: <b>Reaction (2d6)</b> on your Reaction table (Knave 1e's ships; one built from the 2e book wins), <b>Activity</b>, <b>Surprise</b> (sets up the closest PC's WIS check on Requests: tick that PC, type the closest creature's WIS as the difficulty and send; a win by 5 or more surprises), the encounter <b>Distance</b> in a dungeon or the wilderness, and <b>Morale: selected</b> for the NPC tokens you have selected. <b>Events</b>: weather, travel and delve shifts, signs, city events and disasters. <b>On the fly</b>: a <b>Monster</b>, and a quick <b>NPC</b> (a name, personality, profession and detail in one card). <b>Downtime</b>: a carousing mishap. A table's button stays off until the table exists: build it from your Knave 2e book or import it by name.</p>

<p><b>Carousing</b> (Knave 2e p52) is a window: the cost by settlement size, XP equal to the coins spent, the morning's CON check and the mishap on a failure.</p>

<h2>XP</h2>
<p>The characters in the Party folder. Choose <b>How</b>: the same amount to each, a different amount to each (a box per character), a total split evenly, or, when the Rules give XP for treasure, <b>Treasure brought back</b>. Tick the characters and press <b>Award XP</b>; a card lists the awards. Treasure mode lists the treasure the ticked characters carry, each item once, adds the coins you type and splits the XP evenly; a companion of one of them takes a half share, noted on the card. See ${gref(PAGE.items, "Items, Careers and the Marketplace")}.</p>

<h2>Marketplace</h2>
<p>Your side of the shop: the aisles, <b>Customize</b>, prices, stock and hiding, as ${gref(PAGE.items, "Items, Careers and the Marketplace")} describes.</p>

<h2>Toggles</h2>
<p>Live switches, the same the macros flip: the player marketplace, player character creation, player Char Gen Mode, players changing level &amp; XP, and the change log.</p>
<p><b>New characters start at level</b>: every character made from now on starts there, players' Create Knave, your blank sheet and Roll Character alike.</p>

<p>Also here: <b>Players may read the rulebook</b>.</p>

<p>One switch per portrait gallery (Yours, Jon Aspeheim, Lydia Comer, Tlomdev, Icons): a gallery that is off leaves the portrait picker and the random portraits. All are on until you switch one off; Configure Creation has the same switches as boxes. <b>Random portraits from</b>: any gallery that is on, or one named gallery, with the Yours folder's path and a <b>Rescan folder</b> button under it. Random monster portraits come from Lydia Comer's monsters, Tlomdev's creatures and your folder, whichever are on.</p>
<h2>Tables</h2>
<p>Every table the system rolls on and every world table: its name, <i>shell</i> or <i>world</i>, its row count, a book icon that opens your rulebook at its page, a d20 that rolls it and an import icon that opens the importer at its name. <b>Import a table</b> at the top opens the importer blank. The <b>Rulebook</b> row: a page number with <b>Open</b> and <b>Show this page to players</b>, and <b>Build tables from the book</b>; without a PDF, <b>Choose from this computer</b>. See ${gref(PAGE.rulebook, "Your Rulebook and the Tables")}.</p>`],
  [PAGE.rulebook, `
<p>Base Knavery opens <b>your own copy</b> of the Knave 2e PDF inside Foundry and builds its tables from it. The system stores only where the file is.</p>
<h2>Reading the book</h2>
<ol>
<li>Click <b>Choose from this computer</b>: in the welcome window, on the dashboard's <b>Tables</b> page, or in <i>Configure Rulebook</i>.</li>
<li>Pick your PDF in your computer's file dialog. It is uploaded to the server's <code>knavery-rulebook</code> folder and opens, and the review of its tables follows. (The folder button in Configure Rulebook picks a PDF already on the server.)</li>
<li>Press <b>B</b>, click the book button in the left toolbar (under the dashboard's), or use <b>Rulebook</b> in the Settings sidebar, to open or close it. The reader is Foundry's own PDF viewer; <b>Open in a new tab</b> is on its title bar.</li>
</ol>
<p>On the dashboard's <b>Tables</b> page, a book icon beside a table opens the rulebook at its page; the table importer offers the page too. Tick <b>Players may read it</b> (Configure Rulebook) to let players open the reader: each then gets the book button at the top of their left toolbar, beside the B key and the Settings-sidebar button. Then <b>Show to players</b>, on the reader's title bar or the Tables page, opens the same page for everyone connected.</p>
<p>Page numbers are the book's printed pages. The Knave 2e PDF from itch.io and both from DriveThruRPG (Pages, and Spreads with two pages side by side) need no change. A Spreads PDF says so in a strip above the viewer, which names the book pages on the sheet shown as you turn, so nobody wonders where the missing pages went. If your PDF numbers its pages differently, change <b>Page offset</b>: book page minus printed page. A PDF with another page count than the 88-page edition warns you once.</p>
<h2>Tables from the book</h2>
<p><b>Build tables from the book</b> (on the dashboard's <b>Tables</b> page, in Configure Rulebook, and right after you choose your PDF) reads every table in your copy: careers, spells, names, surnames, reaction and some seventy more, from weather to weaknesses. A review lists them with their rows, the ones the system itself rolls on first: open one to correct a line (one row per line, as the importer reads them), untick any you do not want, then <b>Build the ticked tables</b>.</p>
<p>They become world roll tables in a <i>From your rulebook</i> folder. The system rolls on Careers, Spells, Names, Surnames and Reaction at once, since a world table wins over the shipped one by name. The Spells table also makes a spellbook and a spell scroll for each spell, with its effect, in a world compendium <i>Spells (from your rulebook)</i>, and links its rows to the books, so a random character gets the real item.</p>
<p>Building again replaces only the tables it built that you have not changed. A table you made, imported or edited yourself is kept and listed. To build the book's instead, delete yours, or rename it: the review then offers the book's beside it (tick it), which takes over once built, and yours stays under its new name. Until then the system still rolls on yours. The spell items follow the same rule. When the build is done, the system asks whether to switch the world to Knave 2e rules.</p>
<h2>The table importer</h2>
<p><b>Import a table</b>: on the Tables page, from the import icon on a row, or the macro. Name the table, choose <b>Replace the rows</b> or <b>Add to the end</b>, leave <b>Dice</b> blank to have it worked out from the rows, and paste one row per line:</p>
<ul>
<li><code>01-05 Some text</code>: a range (<code>00</code> reads as 100).</li>
<li><code>7. Some text</code>, <code>7) Some text</code> or <code>7 Some text</code>: a single number.</li>
<li><code>| 3 | Some text |</code>: a pasted Markdown table row; a row copied from a spreadsheet (number, tab, text) works too.</li>
<li>Plain lines are numbered in order.</li>
<li><code>@UUID[Item.abc]{Name}</code> links a document, such as a career item or a spellbook.</li>
</ul>
<p><b>Careers</b> rows written <code>Name: item, item, item</code> become careers with those starting items; item names that match gear in the compendia arrive with their real statistics. A plain <b>Spells</b> row becomes a spellbook when a character is rolled; the book build makes the real spellbooks and scrolls. While the name field names a table the book has, the importer says which page it is on and opens the reader there.</p>
<p>A starting item written with a count, such as <code>10 candles</code>, <code>Candles x10</code> or <code>Candles (10)</code>, becomes a stack of that many of the item its name finds: your world's items first, then the compendia (the price list's first), then the system's own item for a word such as candles or arrows. It takes only an item that holds more than one to a slot (its <b>Per slot</b>, or <i>Rations per slot</i> and <i>Torches per slot</i> for those), so 10 candles are the shop's Candles ×10 in one slot and 20 arrows a stack of 20 to shoot; a count up to the item's Per slot takes one slot, as its row did, and more takes the slots it needs (30 candles, 3). A length, such as <code>50’ rope</code> or <code>10 ft pole</code>, becomes the shop's Rope (50') or Pole (10'), and on Knave 1e's price list its Rope (50 ft). Anything else stays one item named as written, in one slot: to make <code>12 pitons</code> a stack, make a world item named <i>Pitons</i> with its <b>Per slot</b> set, and every career that names it gives the stack. Characters made earlier keep their items.</p>
<h2>What ships, and what is yours</h2>
<p>A world table always wins over the shipped table of the same name. From Knave's first edition, filled: Reaction, Alignment, the ten traits (Physique, Face, Skin, Hair, Clothing, Virtue, Vice, Speech, Background, Misfortune), the five starting-gear tables and <i>Spells (Knave 1e)</i>, the 100 level-less spells. Empty shells, for Knave 2e: Careers, Spells, Names, Surnames, Personalities, Mannerisms and Mishaps; Surname Endings is read when a world has it. The first-edition tables are from <i>Knave</i> by Ben Milton, CC BY 4.0, credited in each.</p>`],
  [PAGE.characters, `
<p><b>Create Knave</b> and <b>Create NPC</b> are in the Actors sidebar. Players see Create Knave while <i>Players may create characters</i> is on; Create NPC is yours.</p>
<h2>Player characters</h2>
<p>Create Knave asks first: <b>Roll Everything</b> (a whole knave at once, the sheet just opens), <b>Use the Character Builder</b> (it glows), and, for you alone, <b>Use blank sheet</b> — an empty sheet with its traits rolled, to build by hand (turn Char Gen Mode on for its dice). While <i>Hit points: take 5 or roll</i> is on, the chooser also offers Take 5 or Roll 1d6, and the choice rides into every path. The builder is one window, every section with its own reroll die and a lock, <b>Roll everything unlocked</b> in the footer, and the lists open to picking — a player chooses a career, a trait, a forename and surname, a portrait from the browser, Knave 1e's weapon, or Knave 2e p4's weapons and armor from the same lists you would. Create makes the knave at the level you set on the Toggles page, files it in the Party folder and turns Char Gen Mode off. A player who may not create actors sends the finished build to your client, which checks every piece against the tables and the dice's own bounds, creates the actor, gives them ownership and opens it for them; you must be logged in, and the request is answered once, made or refused. <b>Roll Character</b> on a sheet opens the same builder and lands the build on that knave, replacing its items and careers after a confirmation.</p>
<p>Every player can read the characters' sheets (Observer); only a character's owner changes it or rolls from it. A world made before this raised its characters from Limited once, at your login.</p>
<p>Char Gen Mode from your side: your toggle works on any sheet whatever the players' switch says. With it on, the abilities hold to the level's points for you too (3 at level 1 and 3 more a level, no score above level + 2; under Knave 1e's rolled scores only the cap); with it off you type any score. Careers change at level 1 for players and at any level for you, two at most, and the marketplace's <b>Take</b> gives gear for free. You may add a third career (Knave 2e's career training); the limit holds for players.</p>
<h2>Create NPC</h2>
<p>Two steps. First, five tiles: pick the kind. Then a window for that kind: its name (leave it blank for a random or the stock name), its own choices, and the party member it goes with, with <b>Back</b> to the tiles and <b>Create</b>. The party member list holds the Party folder's characters (every character with a player while the folder has none), or <i>No one yet</i>. An NPC you assign to a party member becomes that knave's (its <b>Employer</b>, <b>Companion of</b>, <b>Belongs to</b> or <b>Assigned to</b>), goes in the Party folder, and shows that knave's players' names on the Party page and in its title bar; one assigned to no one is made outside the folder.</p>
<p><b>Monster</b>: one from the bestiary (or <i>Random</i>), with its HP rolled, a d8 per level or level × 4, and a whispered card with the roll. <b>Person</b>: someone met on the road, with a random name, traits and portrait, on the hireling's line (AC 11, HP 3, level 1). <b>Hireling</b>: a hireling (300c a month), mercenary (600c) or expert (600, 1,200 or 2,400c) with the book's AC, morale and attack; on Knave 1e's price list, the ten henchmen at their daily wages in copper, laborer to knight. Its party member is its <b>Employer</b>, who pays its wage.</p>
<p><b>Companion</b> (Knave 2e p53, p59) makes an NPC with the Companion role and the knave it follows: no morale tests, and a half share when treasure XP is awarded on the XP page.</p>
<p><b>Animal or vehicle</b> makes the sheet a purchase would: pick it from your price list's animals and vehicles that carry slots (your own transport items in the Items sidebar come first) and the knave it <b>Belongs to</b>, or no one yet. No coins change hands. Its slots, crew, speed and picture come from the item, its HP start blank for you to set, and it is filed in the Party folder (${gref(PAGE.items, "Animals and vehicles")}).</p>
<p><b>Create Item</b>, in the Items directory's header and on the dashboard's Marketplace page: pick the kind (weapon, armor, gear or tool, potion, relic, spellbook, chaos spellbook) and the fields are pre-filled for it (the damage die by hands and reach, slots, a price band, 1e quality, the badge). A Roll beside the name and the effect draws on your built tables (Potions, Textures, Tastes, Colors, Ingredients, Tools, Miscellaneous Items, Books, Clothing Items, Treasures, Materials, Weapons, Item Traits, Domains, Symbols, the spell formulae); a table you have not built yet says so in the Roll's tooltip. Then <b>Create</b> into the Items directory, an actor's inventory or a marketplace aisle.</p>
<h2>The NPC sheet</h2>
<p>A Creature page, Inventory and Description. The head: portrait, name and pronouns, <b>Role</b> (Monster, NPC, Hireling, Companion, Animal or vehicle), <b>MOV</b>, <b>NA</b> (number appearing, dungeon and wilderness), <b>ATK</b> as text, <b>LVL</b> and <b>MRL</b>. A hireling's head adds <b>Wage</b>, a month or a day, and <b>Employer</b>, the player character who pays; a companion's names the knave it is <b>Companion of</b>, and any other NPC's the knave it is <b>Assigned to</b> (only you change these). An animal or vehicle's head shows <b>Speed</b>, <b>Belongs to</b>, <b>Slots</b> and <b>Crew</b> instead, with no checks, attacks or morale. A creature adds its level to every check and attack; <b>Check</b> rolls one; tick <b>Ability scores</b> to give it real abilities instead. <b>AC</b> is typed, and worn armor adds to it. For a change that will not last, <b>−</b> and <b>+</b> under the shield set its AC for now: the box keeps its own AC, the AC for now shows under it in amber, and the arrow puts its own back. The <b>Attacks</b> list rolls each equipped weapon's d20 and its damage. Monsters have no item slots; hirelings and companions have 10; an animal or vehicle has its Slots. Monsters die at 0 HP and take direct damage tripled; an animal or vehicle takes nothing until you set its HP, then dies at 0 without the tripling.</p>

<h2>The Bestiary</h2>
<p>The <b>Bestiary</b> compendium holds statistics only, under generic names: AC, HP, level, attacks, movement, morale and number appearing, and the three hirelings. Drag one to the scene, or let Create NPC roll its HP.</p>
<h2>Portraits</h2>
<p>Click a portrait to open the picker. Its tabs are the galleries: <b>Yours</b> (your portrait folder; <b>Rescan folder</b> after adding files, and players see the list you scanned), <b>Jon Aspeheim</b>, <b>Lydia Comer</b> (people, or monsters for a monster), <b>Tlomdev</b> and <b>Icons</b> from game-icons.net, the last two in folders. A tab whose name does not fit takes two lines in smaller type. Below: paste an image path or URL, or <b>Browse files</b>. Each gallery credits its artist with a link, and a shipped portrait brings its matching token. In Char Gen Mode a die rolls a random portrait from the source the Toggles page names: any gallery that is on, or one gallery (your folder among them).</p>
<p><b>Show to all</b> under a portrait puts it on everyone else's screen: yours on any sheet, a player's on their own. It asks first, with <b>Hide the name</b> ticked, so a monster's face can be shown before it is named; untick it and everyone sees the name in the picture's title bar.</p>

<p>The Toggles page decides which galleries show, and where random portraits come from; Configure Creation's <b>Portrait galleries</b> boxes are the same switches.</p>
`],
  [PAGE.combat, `
<p>Fights run from the sheets' Attack windows and the chat cards, the dashboard's <b>Combat</b> page and the Combat Tracker. The player's side is ${gref(PAGE.rolling, "Rolling and Fighting")}; this page is what you do with the cards.</p>
<h2>Damage cards</h2>
<p>Whoever rolled the damage applies it: the card's author and the Game Master get <b>Apply</b> and, under Knave 2e, <b>Direct</b>. Apply goes to the targets the attack hit, else to the user's targeted or selected tokens. Targets the roller owns change in their own browser; the rest are relayed to the active GM, who accepts the request only from the card's author, for the card's total, at tokens they can see. An applied card says so and asks before applying again. A hidden token's damage card goes to the GMs only. Direct damage skips HP and wounds a character at once; a creature takes it tripled. An animal or vehicle takes nothing at all while its Max HP is blank (0, as it is led out), and its card says you have not set it; once you have, it loses HP only, with no wounds and no tripled direct damage, and dies at 0 with its load still on its sheet.</p>
<h2>Wounds, Unusable and hard mode</h2>
<p>Under Knave 2e, damage past 0 HP fills slots with wounds from the bottom of the Inventory up: empty slots, then coin slots, then the lowest item, marked <b>Unusable</b> until the wound heals; whether it was dropped or broken is the table's call. Every slot wounded is death. A safe-haven rest heals one wound, and the Wounds bar's − heals one by hand. <i>Hard-mode wounds</i> (Configure Homebrew Rules) breaks the item in a wounded slot instead. Under Knave 1e there are no wounds: 0 HP is unconscious, −1 dead, and the Direct button is gone.</p>
<h2>Quality and breakage</h2>
<p>Knave 1e attacks: a weapon has 3 quality, a shield or helmet 1, body armor its armor points + 2 (the item sheet can set another maximum). A natural 20 that hits rolls one more damage die and puts <b>Wear armor</b> on the card for each target hit: the target's owner (you, for a monster) picks the worn piece that loses a point, once per card. Knave 1e p5 never says a natural 20 always hits: here it must still beat the AC, and one that misses every target (an AC of 20 + the bonus or more) is only a natural 20, this system's reading. A natural 1 costs the weapon a point. At 0 the item is destroyed and marked Broken but kept; <b>Repair</b>, the hammer on the row or on the item sheet, restores every point at 10% of the price a point, from the owner's coins. A worn item shows "Quality 2/3" on its row. Knave 2e attacks: a natural 1 breaks the weapon while <i>A natural 1 breaks the weapon</i> is on, and a power attack breaks it always; Repair mends a Broken item for nothing, since the book has no repair rule. Broken armor gives no AC.</p>
<p>A claw, a bite, a touch or a punch is a <b>Natural attack</b> (the box on the weapon's sheet): a natural 1 never breaks or wears it, in either edition, nor does a player's natural 20 when they defend. Neither book speaks of claws; this is this system's reading. The bestiary's and Create NPC's come ticked, and so do those of the bestiary's monsters and hirelings brought in before the box; tick it on your own monsters' claws and bites, and on the punches of NPCs Create NPC made before it. A monster's <b>Weapon</b> breaks like a knave's, and a knave's power attack still breaks a natural attack.</p>
<p>Under Knave 1e a hit must be above the armor defense, not equal to it, and the attack tooltip says so. A Knave 2e power attack is the <b>Power attack</b> tick in the Attack window (a melee weapon): the damage dice are doubled and the weapon breaks. A ranged weapon shows the melee reminder. The dashboard's Direct box is hidden when the world plays without wounds (Knave 1e death).</p>
<h2>Ammo</h2>
<p>A house rule of this system, not either book's: <i>Ranged attacks use up ammo</i> (Configure Homebrew Rules) is on in every world unless the GM unticks it, Knave 1e or 2e alike, and sits outside the Rules choice. A character's ranged shot with a weapon that names its ammo (the item sheet's <b>Ammo</b>) takes one from the first matching stack in that knave's own Inventory, after the roll and without a change-log card, and the card says how many are left. With none at hand the shot still goes and the card says so in red: rule whether it happened. NPCs and monsters shoot freely, and ammo loaded on an animal or vehicle does not count. Arrows picked up after the fight go back with the stack's +; an emptied stack stays at ×0 for that. Switch the rule off and nothing is counted or spent.</p>
<h2>Maneuvers and stunts</h2>
<p>A monster's maneuver against a knave (a stunt, under Knave 1e) is a check from the monster's sheet: <b>Check</b> adds its level, or with <b>Ability scores</b> ticked, the d20 by the ability it uses. As the <b>Difficulty</b>, type the knave's <b>score</b> in the ability that resists (the big number on its sheet), never its defense: the check adds the 11 itself, so the card's target is the defense that sheet shows, 11 + score. Both books let the player roll instead (Knave 2e p7, Knave 1e p4): the knave's check, with the monster's level (or its score) as the Difficulty, and a success means the maneuver fails. Under Knave 2e a monster's attack of 21 or more shows the free-maneuver line too. The players' side is in ${gref(PAGE.rolling, "Rolling and Fighting")}.</p>
<h2>Defend rolls</h2>
<p><i>Players roll to defend</i> (Configure Rules as Written, Combat; off until you tick it) puts <b>Defend</b> under Attack on every character's rail, for its owner and you. Say who attacks with what, and any edge, or send the window (below). The player picks the attacker and its attack, rolls d20 + armor and must meet or beat the attacker's difficulty, 11 + its level (Knave 2e p7); under Knave 1e attacks the window says it as beating its defense, 10 + the bonus (p4). The bonus: its level, or the ability its attack uses, plus a weapon's <b>To hit</b> (Homebrew Rules). The odds are your own attack roll's with the edges turned round, and the monsters' sheets still roll as before, so use either. A monster has no attack bonus box of its own: with <i>Weapon To hit and Damage modifiers</i> on, a stat block's bonus goes in its weapon's To hit. The player rolls and applies the damage to their knave; you can press <b>Apply</b> or <b>Roll its damage</b> on their card too. A sneak attack (Knave 2e p20) needs no defend roll: roll its damage from the monster's sheet and Apply it Direct. On the player's natural 20 the card gives you <b>Wear its weapon</b> (Knave 1e p5) or <b>Break its weapon</b> (Knave 2e, a house rule of this system, while <i>A natural 1 breaks the weapon</i> is on): press it once when the weapon can break. A <b>Natural attack</b>, a claw or a bite, gets neither button. Under Knave 2e a total low enough that the monster's own roll would have been 21 or more shows its free maneuver, the same house rule; the card names that mirrored total. The window's <b>Defend with</b> box also reverses an opposed check (a grapple, a shove): the player rolls the ability instead of armor against 11 + <b>Its level</b>, editable, and no damage, naturals or maneuver hang on it. Defend rolls are characters' only: an attack on a hireling or a mule stays your roll.</p>
<p>Two ways to put the roll in a player's hands, so the knave defends itself. On the dashboard's Requests page, choose <b>Defend roll</b>, the attacker and the edge (see ${gref(PAGE.dashboard, "The Game Master's Dashboard")}). Or attack from a monster's sheet: while its Target is a knave whose player is online, the Attack window shows <b>Let the player defend</b>, ticked, naming the player. Press the button for the monster's edge (Roll with Advantage is the attacker's advantage): no attack card is posted, and the player's Defend window opens with this monster, the weapon you chose and that edge set, and your <b>Other modifier</b> turned round. Their card answers on the Requests page, and <b>Roll it for them</b> opens the same window on your screen. Untick the box to roll the attack yourself; a knave whose player is away is attacked as usual. Other targets of the same attack are rolled as usual.</p>
<h2>Initiative</h2>
<p>The <i>Initiative</i> rule (Configure Rules as Written, Combat) is a choice. Knave 1e: Begin Combat rolls one d6, 1–3 the enemies act first, 4–6 the player characters (characters, players' tokens and friendly tokens); the round's result is posted, and every new round rolls again from your client, even when a player ends the last turn. Knave 2e: one CHA check between the sides' leaders decides who acts first, and a side's creatures act in any order; Begin Combat picks the leaders (the highest CHA among the PCs, the highest level among the hostiles), both yours to change on the Combat page (<b>Party's leader</b>, <b>Enemies' leader</b>). Individual: Foundry's roll per token. Under either side rule the tracker lists Player characters and Enemies as two groups, the acting side highlighted, a tick per combatant once it has acted, and a GM button <b>Next side</b>; no initiative numbers. A combatant at 0 HP (Knave 1e: Unconscious) is marked defeated once and cleared on healing; your own skull always wins.</p>
<p><b>Surprise</b> (Knave 2e p19): within 80', the closest PC's WIS check against the closest creature's WIS; a win by 5 or more surprises. The Dice page's Surprise sets up the request; the result card's buttons <i>They are surprised</i> and <i>We are surprised</i> set round 1 and post the +5 reminder, never added silently.</p>

<h2>Morale</h2>
<p>Morale is 2d6 at or under the creature's MRL. Roll it from the creature's sheet (the die by MRL), from <b>Morale: selected</b> on the Dice page for the NPC tokens you have selected, or from the breaking-point cards: in a running combat the active GM's client watches each side for its first casualty, half the side fallen, and an NPC left alone at half HP or less, each once a battle, and whispers you a card naming who tests, with a <b>Roll morale</b> button. A failed test puts <b>Leader rallies them (CHA check)</b> on its card: pick the leader, roll CHA, and a pass rerolls the morale; each side may try once a battle. Companions never test morale. Neither do animals and vehicles: they do not count in their side's numbers, <i>Pick for me</i> and the rally's list of leaders pass them over (you may still choose one as a side's leader), and their fall is no breaking point. A leader killed or a feared foe are your call.</p>
<p>Under Knave 1e attacks the breaking points are the first edition's: half the group fallen, the leader defeated, one left at half HP; there is no first-casualty card and no rally.</p>
<h2>Hazards in a fight</h2>
<p>The hazard die's fatigue, burn and depletion are applied from the Time page's cards, never by themselves, and a watch of travel past the third adds the forced-march note. See ${gref(PAGE.dashboard, "The Game Master's Dashboard")}.</p>`],
  [PAGE.items, `
<p>Items come in six types: item, weapon, armor, spellbook, career and transport. Make one with <b>Add item</b> on a sheet or in the Items sidebar, or duplicate one from <b>Gear &amp; Prices</b> (Knave 2e) or <b>Gear &amp; Prices (Knave 1e)</b>. Or use <b>Create Item</b> (the Items directory's header, or the dashboard's Marketplace page), which rolls one from your tables.</p>
<h2>The item sheet</h2>
<ul>
<li><b>Every inventory item:</b> <b>Slots</b> (0 for none), <b>Quantity</b>, <b>Price</b>, <b>Broken</b> (with <b>Repair</b> beside it), <b>Treasure</b> (loot: it counts once for treasure XP and sells at full value; <i>XP awarded</i> once counted), <b>Kind</b> (Ordinary, Magic, Relic or Potion: the badge on the Inventory row; magic weapons and armor keep their icon, glowing; a relic adds a <b>Blessing</b> line, switched on from a character's Inventory row, up to CHA), <b>Effects</b> and a <b>Description</b>.</li>
<li><b>Item:</b> <b>Per slot</b>, how many of the same item share one slot (20 arrows, 10 candles; different small gear shares a slot from the Inventory's slot numbers, outside Knave 1e); <b>Price for</b>, how many the Price buys (the shop's Candles: 10 for 5c; blank, a shipped item's own, else 1), so each one sells for half its share of the price, treasure for all of it; <b>Weightless</b>, no slot at all (a ring, a letter); <b>Uses</b>, a counter, and a lantern's oil (blank, it holds one fill; a flask fills it to the number you set, so a lantern at 3 lights three times on one flask). An item named Rations or Torch follows the Inventory Hacks instead of Per slot; a torch, candle or lantern gets the flame, and lighting one uses it up, this system's house rule: a torch or candle off its stack, a lantern's oil, filled when empty from a flask in the carrier's own pack (the shipped Oil Flask and Lamp Oil, or an item of your own named lamp oil, oil flask or flask of oil; a lone "oil", olive oil say, never counts). Lit, it lights its carrier's tokens: a torch 40 feet (details within 10) and a candle 20 (details within 5), Knave 2e's reach (p13); a lantern, a candle in a case there (p13), as far as a candle. Knave 1e says how long they burn (p3), not how far, so a Knave 1e world uses the same numbers, this system's choice. A light of another kind, a glowing sword say, is an Active Effect on its item with <code>token.light.dim</code> and <code>token.light.bright</code> changes; the token shows whichever light reaches further, its own on a tie.</li>
<li><b>Weapon:</b> <b>Damage</b> (d6, 2d6+1, or words for no roll), <b>Attack</b> melee (STR), ranged (WIS, or DEX under the Homebrew rule), or melee or ranged (the player chooses at each attack; no ammo), <b>Hands</b> (two-handed shows as a tag), <b>One hand</b> (two-handed melee weapons only: the damage swung in one hand, d6 on the Longsword; blank for two hands only; the player picks the grip at each attack, and nothing else changes: the slots stay, and no rule tracks hands), <b>Range</b>, <b>Ammo</b> (ranged only, below), <b>Natural attack</b> (a claw, a bite, a punch: a natural 1 never breaks or wears it; the bestiary's and Create NPC's come ticked), <b>Equipped</b>.</li>
<li><b>Modifiers</b> (any weapon, a relic's too, while <i>Weapon To hit and Damage modifiers</i> is on in Configure Homebrew Rules): your <b>To hit</b> and <b>Damage</b>, + or −. Players see them but cannot change them.</li>
<li><b>Ammo</b> (a ranged weapon): what each shot uses up while <i>Ranged attacks use up ammo</i> is on, a house rule of this system. Pick <i>arrows</i>, <i>sling-stones</i> or <i>bolts</i>: any plain item whose name says arrows, sling stones or bolts feeds it. For ammo of your own, type its name, such as <i>Darts</i>, and make a plain item of that name (<i>Darts</i>, or <i>Darts (10)</i>) with a <b>Per slot</b> and a <b>Quantity</b>. The shipped bows, slings and crossbows name theirs, and a copy of one whose field is blank (one made before 1.0.0, say) still reads its pack's. Any other ranged weapon left blank is a thrown weapon, a ranged weapon that uses no ammunition: it spends none, and the starting kit offers none with it.</li>
<li><b>Armor:</b> <b>Piece</b> (shield, helmet, gambeson, mail, breastplate, arm plate, leg plate, other), <b>Armor points</b> (AC is 11 + the points of equipped, unbroken armor, at most 7), <b>Equipped</b>.</li>
<li><b>Quality</b> (weapons and armor, under Knave 1e attacks): what is left and the maximum, blank for the usual (a weapon 3, a shield or helmet 1, body armor its points + 2), and <b>Repair</b> with its cost.</li>
<li><b>Spellbook:</b> <b>Scroll</b> (cast once by anyone, used up, outside the daily total), <b>Chaos</b> (the card notes it becomes another spell at dawn; the swap is yours to make), <b>Cast today</b>.</li>
<li><b>Transport:</b> <b>Capacity</b> in slots, <b>Crew</b>, <b>Speed</b>, which only a GM changes; it takes no slots itself. With a Capacity it gets a sheet of its own when bought or led out (Animals and vehicles, below).</li>
</ul>
<h2>Careers</h2>
<p>A career is an Item that can carry mechanics as well as a name:</p>
<ul>
<li><b>Starting items</b> are granted when the career is added in Char Gen Mode (type a name and press Enter, or drop an item on the list); changing or removing the career takes them back. A count with a name (<code>10 candles</code>, <code>Candles x10</code>) gives a stack of the matching item when it holds more than one to a slot, and a length (<code>50’ rope</code>) the shop's item of that length; anything else stays one item named as written (more in ${gref(PAGE.rulebook, "Your Rulebook and the Tables")}). Knave 1e's starting gear rolled on Knave 2e's price list does the same: <i>Candles, 5</i> are Candles ×5 and <i>Rope, 50ft</i> the shop's Rope (50').</li>
<li><b>Features</b> are extra fields on the character sheet's Growth page: text, number, checkbox, track (pips up to a maximum) or die (a rollable formula). The <b>Key</b> names where the values are stored.</li>
<li><b>Effects</b> are Active Effects that apply to whoever holds the career, e.g. <code>system.hp.max</code> +2; the sheet outlines a value an effect changes.</li>
</ul>
<p>Duplicate <i>Example Career</i> from the Careers compendium to start. Drop a career on a sheet to add it (Char Gen Mode, level 1 for players, two at most), or put linked careers in your Careers table so they can be rolled; a plain row <code>Name: item, item</code> works too. The items a career gives carry its name as a tag on the knave's Inventory for as long as the knave has that career.</p>
<h2>Treasure and selling</h2>
<p>Tick <b>Treasure</b> on an item's sheet for loot found in a dungeon. When the party is back in civilization, open the dashboard's <b>XP</b> page and choose <i>Treasure brought back</i>: tick who helped, and their treasure is listed, with what any NPC in the Party folder carries (a mule, a porter: a house rule of this system), and added up with any coins you type in. The XP is split evenly (Knave 2e: 1 XP a coin; Knave 1e's XP for gold: 1 per 100 copper); a companion of one of them takes a half share, noted on the card. Each treasure item counts once.</p>
<p>The coin icon on an Inventory row sells the item, or some of a stack: half its price, or its full value for treasure, into the character's coins, with a whispered note. Selling follows the player marketplace switch. A bundle's price is for the lot: the shop's Candles are 10 for 5c (their <b>Price for</b>, on the item sheet), so each candle sells for half its share, a quarter of a coin, and the ten fetch 2c, rounded down to whole coins; treasure counts and sells at each one's full share. Per slot never changes that: your own Pitons priced 1c each, ten to a slot, sell for half a coin each.</p>
<h2>The marketplace</h2>
<p>Players shop from the <b>Marketplace</b> button on the Inventory while <i>Players may use the marketplace</i> is on: the aisles, a filter, each row's slots and price, <b>Buy</b> (the coins go first) and <b>Take</b> for free (you, or Char Gen Mode).</p>
<p>NPC sheets have the button too: yours on every NPC, a player's on an NPC they own, such as their mule. What is bought lands on the NPC, and the knave it belongs to pays (a mule's <b>Belongs to</b>, a hireling's <b>Employer</b>), named beside the purse; a player pays only from a knave of their own. An NPC that belongs to no knave has <b>Buy</b> off, and <b>Take</b> is yours, free, to stock a monster or load a cart. An animal or vehicle bought onto an NPC stays a row there: only a character's lead out to a sheet of their own.</p>
<p>An aisle is a roll table named <code>Market: Weapons</code>, or <code>Market 1e: Weapons</code> on Knave 1e's price list, which shows its own aisles in copper (Weapons, Armor, Gear, Food, Animals &amp; Transport, Clothing; Lodging &amp; Meals and Buildings ship hidden, and their rows take the coins only). Shipped aisles are read-only. Your side is the dashboard's <b>Marketplace</b> page. Pick an aisle and <b>Customize</b> it: a world copy replaces the shipped one and can be edited. Then type an <b>Override</b> price on any row, drop items from the sidebar or a compendium onto the aisle to stock them, <b>Add a row by name</b> for a text row with a price (bought, it becomes a plain one-slot item), remove rows, rename or delete the aisle (a deleted shipped aisle comes back), and hide it from players with the eye, or show it again. <b>New aisle</b> makes an empty one.</p>
<p>Knave 1e's Weapons aisle also sells <b>Sling Stones (20)</b> and <b>Crossbow Bolts (20)</b> at 5 copper each, this system's additions for the ammo rule: the first edition's list sells arrows only, so they take the arrows' price, a house price.</p>
<h2>Weapons</h2>
<p>Knave 2e prices weapons by class (p38): one-handed d6, 1 slot, 50c; two-handed d8, 2 slots, 100c; a sling d4; a bow d6, 2 slots. The <i>Gear &amp; Prices</i> compendium names them, at those numbers: Club, Cutlass, Dagger, Falchion, Flail, Hand Axe, Mace, Machete, Morningstar, Rapier, Scimitar, Shortsword, Sickle, Spear and Warpick one-handed; Bardiche, Battleaxe, Claymore, Glaive, Halberd, Longsword, Maul, Messer, Pike, Poleaxe, Quarterstaff, War Scythe and Warhammer two-handed. The names are common historical weapons this system chose. The <b>Longsword</b> can also be swung in one hand for d6, still 2 slots: the Attack window asks the grip. The Dagger, Hand Axe and Spear are <b>Melee or ranged</b>, as Knave 1e's Dagger and Spear are: thrown, a ranged attack that uses no ammunition.</p>
<p>The <b>Crossbow</b> is Knave 1e's (Knave 1.0 by Ben Milton, CC BY 4.0): d8, 3 slots, two hands, 60c. Knave 2e sells none. <b>Crossbow Bolts</b>, 20 for 5c, are this system's addition, priced like the arrows. The Homebrew rule <b>Crossbows take two slots</b> makes it two.</p>
<p>The old <b>One-Handed Weapon</b> and <b>Two-Handed Weapon</b> stay in the compendium for the copies already in worlds, but the Marketplace and the character builder list the named weapons in their place.</p>
<p>At the Game Master's first login on this version, the world gets a <b>Weapons</b> folder in the Items sidebar, with <b>One-handed</b>, <b>Two-handed</b> and <b>Ranged</b> inside: a copy of every named weapon of the world's price list (Knave 1e's on the 1e price list), yours to edit, rename or delete. A weapon the world already has by name is left out, and a folder you delete is not made again.</p>
<h2>Animals and vehicles</h2>
<p>A transport item with a <b>Capacity</b> (its aisle row reads <b>carries N slots</b>) becomes an NPC of its own when a player buys it, or presses <b>Lead out</b> on its row: role <b>Animal or vehicle</b>, that many slots on its Inventory page, Crew and Speed from the item, a linked Friendly token with the item's picture, filed in the Party folder (else the knave's folder). You can make one yourself, with no coins changing hands, from <b>Create NPC</b>'s <b>Animal or vehicle</b> tile (${gref(PAGE.characters, "Characters, NPCs and Monsters")}). Its <b>Belongs to</b> names the knave it came from: that knave's players own it, and everyone else observes it. Only you change Belongs to; pick another knave and the owners follow. Its <b>Slots</b>, <b>Crew</b>, <b>Speed</b> and <b>Role</b> are yours alone too, by this system's house ruling: its owners may rename it and change its HP, AC and description, but find those four locked, and a player cannot make any other NPC an animal or vehicle. Its HP start blank, 0 of 0, for you to set: the price lists give none. Until you do, damage and fatigue change nothing; then it loses HP only, never wounds or tripled direct damage, and dies at 0. It has no morale, attacks or wage, and counts toward no side's breaking points (${gref(PAGE.combat, "Combat, Damage and Morale")}). Gear loaded onto it is carried, never wielded or worn: it arrives unequipped and adds nothing to its AC. Loading it past its capacity is allowed: the count turns red, and you rule what it costs. A stack of two leads out one at a time. A GM must be online to lead one out; a row bought while none is waits on the knave's sheet, its Capacity, Crew and Speed yours alone there too, so it leads out with what it was bought with. Transport items with no capacity (a dog, poultry) stay rows on the sheet. <b>Let it go</b> on its sheet removes one that was sold, died or was left behind, with its tokens on every map: its owners only once it carries nothing (Foundry lets no player delete an actor, so your browser does it for them, and you are whispered who let what go, to settle any coins); you at any time, its load going with it.</p>
<p>What its load counts for, by this system's house rulings (neither book says): the knave's Inventory lists it on a <b>With you</b> line under the strip, its slots used out of what it carries, a link to its sheet. A rest with no ration in the knave's own pack eats one packed on an animal or vehicle that belongs to that knave and that the resting player owns, and the rest card names it. Treasure carried by any NPC in the Party folder, a mule or a porter, is listed on the XP page's <i>Treasure brought back</i> once you tick any knave who helped, and split as the knaves' own is. Arrows, sling stones and bolts on it are never shot: a shot takes only from the knave's own pack. A relic loaded onto it arrives switched off, its Blessing kept, and the animal's sheet has no switch. A torch, candle or lantern loaded onto it arrives unlit and never lights its token; one lit there before can only be put out.</p>
<p>On Knave 1e's price list the capacities and crews are this system's own mapping: Knave 1e gives prices only (p3), so its pack beasts, horses, carts and boats take the capacities and crews of the nearest entries on Knave 2e's list (2e p38).</p>
<p>Knave 1e's Dagger and Spear ship as <b>Melee or ranged</b>, this system's house change (Knave 1e marks no weapon as thrown). One bought before keeps <b>Melee</b>: set its <b>Attack</b> on its sheet.</p>`],
]);

/* -------------------------------------------- */
/*  Write                                        */
/* -------------------------------------------- */

for (const [pack, docs] of out) {
  const dir = path.join(root, "src", "packs", pack);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  for (const doc of docs) {
    fs.writeFileSync(path.join(dir, fileName(doc.name, doc._id)), yaml.dump(doc, { lineWidth: -1, noRefs: true }));
  }
  console.log(`  ${pack.padEnd(12)} ${docs.length} docs`);
}
