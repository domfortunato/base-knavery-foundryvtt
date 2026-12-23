/**
 * TypeDataModels for every Actor and Item type. There is no template.json.
 *
 * Every HTMLField here must also be listed under `htmlFields` in system.json:
 * the server never loads these classes, so a field missing from the manifest
 * is never sanitized. `npm run check:fields` keeps the two in step.
 */
import {
  ABILITIES, ABILITY_MAX, AC_BASE, ARMOR_TYPES, FEATURE_TYPES, HIRELING_SLOTS,
  ITEM_KINDS, LEVELS, LEVELS_1E, MAX_ARMOR_POINTS, MAX_LEVEL, NPC_ROLES, SLOT_BASE, defaultQualityMax,
} from "./config.js";
import { coinsPerSlot, dexAc, setting, spellRule, usesWounds } from "./rules.js";
import { dexArmorPoints } from "./homebrew.js";

const {
  SchemaField, StringField, HTMLField, BooleanField, NumberField, ArrayField, ObjectField,
} = foundry.data.fields;

/* -------------------------------------------- */
/*  Field factories                              */
/* -------------------------------------------- */

const str = (initial = "") => new StringField({ required: true, blank: true, initial });
const html = () => new HTMLField({ required: true, blank: true, initial: "" });
const bool = (initial = false) => new BooleanField({ required: true, initial });
const int = (initial = 0, { min = 0, max } = {}) =>
  new NumberField({ required: true, nullable: false, integer: true, initial, min, max });
const num = (initial = 0, { min = 0 } = {}) =>
  new NumberField({ required: true, nullable: false, initial, min });
const pool = (initial) => new SchemaField({ value: int(initial), max: int(initial) });

const abilities = () => new SchemaField(Object.fromEntries(ABILITIES.map((k) =>
  [k, new SchemaField({ value: int(0, { min: 0, max: ABILITY_MAX }) })])));

const traits = () => new SchemaField({
  personality: str(), mannerism: str(),
  physique: str(), face: str(), skin: str(), hair: str(), clothing: str(),
  virtue: str(), vice: str(), speech: str(), background: str(), misfortune: str(), alignment: str(),
});

/** Coins fill slots unless the GM switched that off. Safe before settings exist. */
const coinsTakeSlots = () => setting("coins-take-slots", true) !== false;

/** The XP ladder: Knave 2e's, or a level every 1000 XP under the GM's Knave 1e hack. Safe before settings exist. */
export const levelLadder = () => (setting("knave1e-xp", false) === true ? LEVELS_1E : LEVELS);
/** XP needed for the level after `level`, or null at the top. */
export const nextLevelXp = (level) => levelLadder().find((r) => r.level === level + 1)?.xp ?? null;

/* -------------------------------------------- */
/*  Actors                                       */
/* -------------------------------------------- */

class KnaveryActorData extends foundry.abstract.TypeDataModel {
  /** Slots used by carried items, coins and wounds. Filled by the Actor document. */
  get slotsUsed() { return this.parent?.calcSlotsUsed?.() ?? 0; }

  /** What every actor derives alike: the slots its coins fill, and each ability's defense (11 + score). */
  prepareDerivedData() {
    super.prepareDerivedData();
    this.coinSlots = coinsTakeSlots() ? Math.floor(this.coins / coinsPerSlot()) : 0;
    for (const k of ABILITIES) this.abilities[k].defense = 11 + this.abilities[k].value;
  }
}

export class CharacterData extends KnaveryActorData {
  static defineSchema() {
    return {
      abilities: abilities(),
      // Knave 1e (p5): 0 HP is unconscious, -1 or less dead, so a character's HP reaches -1.
      hp: new SchemaField({ value: int(1, { min: -1 }), max: int(1) }),
      level: int(1, { min: 1, max: MAX_LEVEL }),
      xp: int(0),
      wounds: int(0),
      coins: int(0),
      pronouns: str(),
      age: str(),
      traits: traits(),
      /** Values of career-defined feature fields, keyed `<careerKey>.<featureKey>`. */
      // A function, so every document gets its own object (a literal would be shared).
      features: new ObjectField({ required: true, initial: () => ({}) }),
      /** Spellbooks cast since the last rest. The daily limit is INT. */
      spellsCastToday: int(0),
      acOverride: new NumberField({ required: true, nullable: true, integer: true, initial: null, min: 0 }),
      generationEnabled: bool(false),
      biography: html(),
      notes: html(),
      /** The Game Master's notes on the Growth page: the GM writes, the player reads. */
      gmNotes: html(),
    };
  }

  prepareDerivedData() {
    super.prepareDerivedData();
    const a = this.abilities;
    this.ap = this.parent?.calcArmorPoints?.() ?? 0;
    // Homebrew Rules (user, 2026-12-13): DEX adds to AC while no armor is equipped, a shield or helmet included (a
    // broken piece still worn too), up to the armor's own top of 7.
    const armored = this.parent?.items?.some?.((i) => i.type === "armor" && i.system.equipped) ?? false;
    this.dexAp = dexAc() && !armored ? dexArmorPoints(a.DEX?.value) : 0;
    this.acDerived = AC_BASE + this.ap + this.dexAp;
    this.ac = this.acOverride ?? this.acDerived;
    this.acOverridden = this.acOverride !== null && this.acOverride !== this.acDerived;
    this.slotsMax = SLOT_BASE + (a.CON?.value ?? 0);
    this.nextXp = nextLevelXp(this.level);
    this.canLevelUp = this.nextXp !== null && this.xp >= this.nextXp;
    // Knave 2e: INT spellbooks a day. Knave 1e: no daily total, each book once a day (p6).
    this.spellCap = spellRule() === "int-per-day";
    this.spellsPerDay = a.INT?.value ?? 0;
    // Knave 2e: dead when every slot is wounded. Knave 1e (p5): out at 0 HP, dead below it.
    const wounds = usesWounds();
    this.dead = wounds ? this.wounds >= this.slotsMax : this.hp.value < 0;
    this.unconscious = !wounds && this.hp.value === 0;
  }
}

export class NpcData extends KnaveryActorData {
  static defineSchema() {
    return {
      role: new StringField({ required: true, initial: "monster", choices: NPC_ROLES }),
      level: int(1, { min: 0 }),
      hp: pool(4),
      /** Base AC before worn armor. Monsters carry their AC here directly. */
      armorClass: int(AC_BASE),
      /**
       * The AC for now, set by the sheet's − and + (user, 2026-12-13, as the character's): null is its own AC
       * (armorClass and worn armor); the arrow on the sheet puts it back.
       */
      acOverride: new NumberField({ required: true, nullable: true, integer: true, initial: null, min: 0 }),
      morale: int(7, { max: 12 }),
      movement: str("40'"),
      numberAppearing: str(),
      attacksText: str(),
      /** Monsters use LVL on every check; people may carry real abilities. */
      useAbilities: bool(false),
      abilities: abilities(),
      coins: int(0),
      wounds: int(0),
      wage: int(0),
      /**
       * A hireling's employer (a character's id), who pays the wage; and when it is next due (world time). For a
       * companion, the knave it follows; for an animal or vehicle, the knave it belongs to. Only a GM changes it.
       */
      employer: str(),
      wageDue: new NumberField({ required: false, nullable: true, initial: null }),
      /** The wage is by the month (Knave 2e) or by the day (Knave 1e's henchmen, p3). */
      wagePeriod: new StringField({ required: true, initial: "month", choices: ["month", "day"] }),
      /**
       * An animal or vehicle (role "transport", transport.js): the slots it carries, the crew it needs and its speed,
       * copied from its item when it was led out. `employer` names the knave it belongs to. Other NPCs read 0, 0, "".
       */
      capacity: int(0),
      crew: int(0),
      speed: str(),
      pronouns: str(),
      traits: traits(),
      generationEnabled: bool(false),
      description: html(),
      notes: html(),
    };
  }

  prepareDerivedData() {
    super.prepareDerivedData();
    const worn = this.parent?.calcArmorPoints?.() ?? 0;
    this.ap = Math.max(0, this.armorClass - AC_BASE) + worn;
    this.acDerived = this.armorClass + worn;
    this.ac = this.acOverride ?? this.acDerived;
    this.acOverridden = this.acOverride !== null && this.acOverride !== this.acDerived;
    // An animal or vehicle carries its capacity; a monster has no slots; the rest carry a hireling's 10.
    this.slotsMax = this.role === "transport" ? this.capacity : this.role === "monster" ? 0 : HIRELING_SLOTS;
    this.dead = this.hp.value <= 0 && this.hp.max > 0;
  }

  /** The bonus this creature adds to a check with `ability`. */
  bonusFor(ability) {
    return this.useAbilities ? (this.abilities[ability]?.value ?? 0) : this.level;
  }
}

/* -------------------------------------------- */
/*  Items                                        */
/* -------------------------------------------- */

/**
 * Knave 1e quality (p4): `wear` is the points lost; `qualityMax` null means the default for the
 * item (config.js defaultQualityMax). Derived: `quality` {value, max}. Read only under the 1e attack rule.
 */
const quality = () => ({
  qualityMax: new NumberField({ required: false, nullable: true, integer: true, initial: null, min: 1 }),
  wear: int(0),
});
const deriveQuality = (data, type) => {
  const max = data.qualityMax ?? defaultQualityMax(type, data);
  data.quality = { max, value: Math.max(0, max - (data.wear ?? 0)) };
};

const universal = () => ({
  description: html(),
  /** Ordinary, magic, a relic or a potion: the Inventory row's badge (config.js ITEM_KINDS). */
  kind: new StringField({ required: true, initial: "ordinary", choices: ITEM_KINDS }),
  slots: num(1),
  quantity: int(1),
  cost: num(0),
  /**
   * How many the price buys (user, 2026-12-20, "fix the stack sale price"): the shop's Candles are 10 for 5c. Null
   * means not set: a copy of a shipped item reads its gear pack's, any other item 1 (treasure.js priceForOf). A sale
   * pays half of each one's share, treasure all of it.
   */
  priceFor: new NumberField({ required: false, nullable: true, integer: true, initial: null, min: 1 }),
  equipped: bool(false),
  broken: bool(false),
  /** Loot brought back from a dungeon: worth XP once (treasure.js), and sells at full value. */
  treasure: bool(false),
  /** Its XP has been awarded (the dashboard's XP tab). */
  treasureCounted: bool(false),
  /**
   * A relic's blessing (Knave 2e p32), in the table's own words, and whether it is active now: a character's
   * Inventory row switches it, up to CHA (relics.js; user ruling 2026-12-12). Old items read "" and false.
   */
  blessing: str(),
  blessingActive: bool(false),
});

export class ItemData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      ...universal(),
      uses: new SchemaField({ value: int(0), max: int(0) }),
      /** A weightless item (a ring, a letter) takes no slot. */
      weightless: bool(false),
      /** Small items that share one slot, e.g. 10 candles or 20 arrows. */
      bundle: int(1, { min: 1 }),
      /**
       * Different small gear in one slot (Knave 2e p6; user, 2026-12-13): a key the items sharing a slot on an actor
       * have in common, blank for a slot of its own (actor.js slotGroups). A key no other item shares is ignored.
       */
      slotGroup: str(),
      /** A torch, candle or lantern burning (hazard.js: a 3 on the dungeon die burns torches out). */
      lit: bool(false),
    };
  }
}

export class WeaponData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      ...universal(),
      damage: str("d6"),
      hands: int(1, { min: 1, max: 2 }),
      range: str(),
      /** Melee attacks roll STR, ranged roll WIS. */
      // "both": a "Melee or ranged" weapon (user, 2026-12-13), the player choosing at each attack (rolls.js).
      attackType: new StringField({ required: true, initial: "melee", choices: ["melee", "ranged", "both"] }),
      /** Unused: nothing reads or writes it. Kept so stored weapons stay valid (ammo is `ammoType`, below). */
      ammo: int(0),
      /**
       * What a ranged weapon shoots (1.0.0, ammo.js): an ammo kind's key (config.js AMMO_KINDS: "arrows",
       * "sling-stones", "bolts") or the name of the GM's own ammo ("Darts"), which a stack of that name feeds.
       * Blank needs none, except on a copy of a shipped weapon (one made before 1.0.0, say), which reads its pack's.
       */
      ammoType: str(),
      /**
       * Homebrew Rules (user, 2026-12-13): the GM's modifiers to this weapon's attack and damage, + or −, read only
       * while "Weapon To hit and Damage modifiers" is on (homebrew.js weaponMod). Old weapons read 0 and 0.
       */
      hitMod: new NumberField({ required: true, nullable: false, integer: true, initial: 0 }),
      damageMod: new NumberField({ required: true, nullable: false, integer: true, initial: 0 }),
      /**
       * A natural attack, a claw, a bite or a touch (user, 2026-12-20; natural.js): a natural 1 never breaks or wears it.
       * Null (blank, a monster brought in before it) reads the bestiary's mark for a copy of one of its attacks.
       */
      natural: new BooleanField({ required: false, nullable: true, initial: null }),
      /**
       * A two-handed weapon's damage swung in one hand (user, 2026-12-23: the Longsword's d6; weapons.js oneHandDamage).
       * Blank: two hands only. The player picks the grip in the Attack window.
       */
      oneHandDamage: str(),
      ...quality(),
    };
  }

  prepareDerivedData() {
    deriveQuality(this, "weapon");
  }
}

export class ArmorData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      ...universal(),
      armorType: new StringField({ required: true, initial: "other", choices: ARMOR_TYPES }),
      points: int(1, { max: MAX_ARMOR_POINTS }),
      ...quality(),
    };
  }

  prepareDerivedData() {
    deriveQuality(this, "armor");
  }
}

export class SpellbookData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      ...universal(),
      /** A scroll: anyone may cast it, once, and it does not count toward the daily limit. */
      scroll: bool(false),
      /** A chaos spellbook swaps to a new random spell at the next dawn after casting. */
      chaos: bool(false),
      castToday: bool(false),
    };
  }
}

export class CareerData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      description: html(),
      /** A short key used to namespace this career's feature values on the actor. */
      key: str(),
      source: str(),
      attribution: str(),
      /** Items granted at creation: compendium/world UUIDs or plain names. */
      startingItems: new ArrayField(str()),
      /** Extra fields this career adds to the character sheet. */
      features: new ArrayField(new SchemaField({
        key: str(),
        label: str(),
        type: new StringField({ required: true, initial: "text", choices: FEATURE_TYPES }),
        initial: str(),
        max: int(0),
        hint: str(),
      })),
    };
  }
}

export class TransportData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      ...universal(),
      capacity: int(0),
      crew: int(0),
      speed: str(),
    };
  }
}

/**
 * An item pile (dropped.js, 2026-12-20): Dropped Items, or a heap the GM makes by hand. It holds items and nothing of its
 * own: no HP, slots or abilities, so the code that reads characters and NPCs passes it by.
 */
export class PileData extends foundry.abstract.TypeDataModel {
  static defineSchema() { return {}; }
}

export const ACTOR_DATA_MODELS = { character: CharacterData, npc: NpcData, pile: PileData };
export const ITEM_DATA_MODELS = {
  item: ItemData,
  weapon: WeaponData,
  armor: ArmorData,
  spellbook: SpellbookData,
  career: CareerData,
  transport: TransportData,
};
