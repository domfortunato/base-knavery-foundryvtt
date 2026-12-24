/**
 * The one-window character builder (user, 2026-12-22): a whole knave in one window — abilities,
 * careers, hit points, kit, traits, name and portrait — each section with its own Reroll and a
 * lock, the slots and Armor Class live atop the Kit, a Roll everything unlocked button, and Create at the
 * bottom. Nothing is written until Create. Players pick from the same lists the Game Master does
 * (career, trait, weapon and name pick lists, the portrait browser, and Knave 2e p4's weapons and
 * armor: the user's rulings, superseding 2026-11-14's random-only
 * creation); a player without the right to create actors sends the finished build to the duty
 * GM, who checks every piece against the tables and dice bounds before making the knave
 * (character-generator.js picksFromRequest).
 *
 * Roll Character on an existing sheet opens the same window, and its Create applies the build to
 * that knave instead (replacing inventory and careers, confirmed first).
 */
import {
  ABILITIES, ABILITY_MAX, AC_BASE, CREATION_POINTS, LEVEL_UP_ABILITIES, MAX_ARMOR_POINTS, SETTINGS_NS, SLOT_BASE, STARTING_COINS,
  SYS_PATH, TABLES,
} from "./config.js";
import { drawRowExcept, drawUntil, findTable, plainText, realResults, resultText, spellTableName } from "./compendium.js";
import {
  applyBuilt, ARMS_MAX, armorChoices, buildCharacter, careerChoiceList, careerFromResult, createCharacter,
  drawKnave1eGearRows, drawSpellRows, facesBumps, findItemByName, fitOptional, gearFromRows, KIT_AMMO, kitAmmoData,
  kitAmmoKind, KIT_TAKE_KEYS, kitCoinSlots, KNAVE_1E_KIT, levelCoinsFormula, levelLine, resolveCareerChoice, resolveStartingItem, rollDiceAbilities,
  rollLevelCoins, rollNameParts, rollLowestAbilities, rollTraits, spellbookFromRow, STANDARD_KIT, startingSpellCount, startLevel,
  weaponChoices,
} from "./character-generator.js";
import { FAMILY, GIVEN } from "./names.js";
import { slotsForItem } from "./documents/actor.js";
import { esc, F, L, listOf } from "./i18n.js";
import { firstHpDie, randomAbilityPicks, rollHpForLevel } from "./level-up.js";
import { pairedTokenFor, pickArt, randomPortraitPair, samplePortraitPairs } from "./art.js";
import { abilityHint, creationAbilities, dexAc, failedCareer, startingKit, takeFiveHp, usesCareers } from "./rules.js";
import { dexArmorPoints } from "./homebrew.js";
import { traitShown } from "./settings.js";
import { emit } from "./socket.js";
import { WEAPON_SECTIONS, weaponSection } from "./weapons.js";
import { besideWindow } from "./sheets/tab-rail.js";

/** The kit picker's weapon sections' headings (user, 2026-12-23), by weapons.js section. */
const PICK_SECTIONS = {
  one: "KNAVERY.Builder.PickMeleeOne", two: "KNAVERY.Builder.PickMeleeTwo", ranged: "KNAVERY.Builder.PickRanged",
};

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** The sections a lock can pin, in the window's order. */
const SECTIONS = ["abilities", "careers", "hp", "kit", "spells", "traits", "name", "portrait"];

/** The one open builder: a second Create Knave brings it forward instead of stacking windows. */
let openBuilder = null;

const DIE_FACES = [4, 6, 8, 10, 12, 20, 100];

/**
 * The kit picker's width, 30rem: it grows with each user's text size as its rows do, so "melee or ranged" stays on its
 * weapon's line (480px at Foundry's default 16px). Beside the builder when the screen has room, else to its left.
 */
const kitPickerWidth = () => Math.round(30 * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16));

/** What a kit row fills: nothing for the failed career's items while the Failed Career rule is on (user, 2026-12-23). */
const rowSlots = (e) => (e.failed ? 0 : slotsForItem(e.item));

/** An item's or table row's description as one line of plain text for a tooltip, cut at about 300 characters. */
const shortText = (html) => {
  const text = plainText(html ?? "").replace(/\s+/g, " ").trim();
  return text.length > 300 ? `${text.slice(0, 297).replace(/\s+\S*$/, "")}…` : text;
};

/**
 * The icon for a die that rolls on `spec` (user, 2026-12-23: dice "that more closely resemble the total number of
 * items in the table"): a table's formula (one die), or the length of a list with no table. The smallest die that
 * holds it, so a d20 table shows a d20 and a d3 a d4; a d100 is two d10s (`kn-d100`, icons/d100.svg, this project's
 * own drawing, the user's pick: Font Awesome has no percentile icon). Past 100 (the book's d200 Names) the d100 too,
 * the nearest there is (the user: "the dice in Name should all be percentile dice"). Several rolls at once, or no
 * table, no die looks like it: the two-dice icon, the user's fallback.
 */
export const dieIcon = (spec) => {
  let faces = null;
  if (typeof spec === "number") faces = spec;
  else if (spec) {
    try {
      const dice = new Roll(String(spec)).dice;
      if (dice.length === 1) faces = dice[0].faces;
    } catch { faces = null; }
  }
  const die = faces > 0 ? (DIE_FACES.find((f) => f >= faces) ?? 100) : null;
  if (!die) return "fas fa-dice";
  return die === 100 ? "kn-d100" : `fas fa-dice-d${die}`;
};

export class KnaveryCharacterBuilder extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "knavery-builder",
    classes: ["knavery", "knavery-builder"],
    window: { title: "KNAVERY.Builder.Title", icon: "fas fa-user-plus", resizable: true },
    position: { width: 600, height: 720 },
    actions: {
      rollAll: KnaveryCharacterBuilder.#onRollAll,
      rerollSection: KnaveryCharacterBuilder.#onRerollSection,
      lockSection: KnaveryCharacterBuilder.#onLockSection,
      rerollCareer: KnaveryCharacterBuilder.#onRerollCareer,
      pointStep: KnaveryCharacterBuilder.#onPointStep,
      raiseToggle: KnaveryCharacterBuilder.#onRaiseToggle,
      rollNamePart: KnaveryCharacterBuilder.#onRollNamePart,
      pickNamePart: KnaveryCharacterBuilder.#onPickNamePart,
      removeArms: KnaveryCharacterBuilder.#onRemoveArms,
      removeTake: KnaveryCharacterBuilder.#onRemoveTake,
      leaveItem: KnaveryCharacterBuilder.#onLeaveItem,
      putBack: KnaveryCharacterBuilder.#onPutBack,
      rerollSpell: KnaveryCharacterBuilder.#onRerollSpell,
      pickSpell: KnaveryCharacterBuilder.#onPickSpell,
      dropSpell: KnaveryCharacterBuilder.#onDropSpell,
      openKitPicker: KnaveryCharacterBuilder.#onOpenKitPicker,
      rollTrait: KnaveryCharacterBuilder.#onRollTrait,
      pickPortrait: KnaveryCharacterBuilder.#onPickPortrait,
      openPortraits: KnaveryCharacterBuilder.#onOpenPortraits,
      create: KnaveryCharacterBuilder.#onCreate,
    },
  };

  static PARTS = {
    body: { template: `${SYS_PATH}/templates/apps/character-builder.html`, scrollable: [".kn-builder-scroll"] },
  };

  constructor({ applyTo = null, hpChoice = null, ...options } = {}) {
    super(options);
    /** Roll Character: the knave this build lands on; null makes a new one. */
    this.applyTo = applyTo;
    this.draft = {
      level: startLevel(),
      name: "",
      nameParts: { first: "", last: "" },
      locks: {},
      abilities: null,
      careers: [],
      // The chooser's Take 5 or Roll choice rides in (user, 2026-12-22); rollHp reads it.
      hp: hpChoice ? { choice: hpChoice, steps: [], max: 0 } : null,
      weapon: null,
      // The weapons and armor the knave takes (Knave 2e p4, user 2026-12-22): picks, never rerolled.
      arms: [],
      gearRows: [],
      gear: { items: [], names: [] },
      // One row per point of first-level INT, each {id, item} or null, an open row the player emptied (user,
      // 2026-12-23): only a rise of INT draws more (#syncSpells), so an emptied row stays open.
      spells: { rows: [], missing: false },
      // What the player took out of the kit (user, 2026-12-23: "delete the things that their careers gave them or that
      // they got from other sources"), in the order left: {code, name, item, failed} for a career's item ("career:ci:at"),
      // a rolled gear row ("gear:i") or Knave 1e's rations ("kit1e:rations"). The Kit's Left behind line puts each back.
      left: [],
      coins: 0,
      coinsBase: 0,
      // The Game Master's level-coins formula, rolled once at open (a fixed starting level).
      coinsExtra: 0,
      // The kit boxes (Knave 2e p4's offer): an offer is taken only when true (user, 2026-12-23,
      // nothing given unasked), the coins unless false.
      kitTake: {},
      // The player's picks in the order made, offers ({take}) and arms ({arms}): a reroll that
      // leaves less room sets the newest aside (user, 2026-12-23), named in `setAside`.
      pickOrder: [],
      setAside: [],
      traits: {},
      portrait: null,
      portraitChoices: [],
    };
    /** The pick lists, loaded once at open: careers, weapons and armor, names, a row list per trait. */
    this.lists = {
      careers: [], weapons: [], arms: { weapons: [], armor: [] }, traits: {}, kit: [], ammo: [], spells: [], names: { first: [], last: [] },
    };
    /** What each die rolls on: a table's formula, else a list's length (dieIcon). */
    this.dice = { first: null, last: null, careers: null, traits: {} };
  }

  get title() {
    return this.applyTo ? F("KNAVERY.Builder.ApplyTitle", { name: this.applyTo.name }) : L("KNAVERY.Builder.Title");
  }

  /** Open the builder (or bring the open one forward), rolled and ready. */
  static async open({ applyTo = null, hpChoice = null } = {}) {
    if (openBuilder?.rendered) {
      if (openBuilder.applyTo === applyTo) return openBuilder.render({ force: true });
      await openBuilder.close();
    }
    const app = new KnaveryCharacterBuilder({ applyTo, hpChoice });
    openBuilder = app;
    await app.prepare();
    return app.render(true);
  }

  async _onClose(options) {
    super._onClose(options);
    if (openBuilder === this) openBuilder = null;
    this.picker?.close();
  }

  /* -------------------------------------------- */
  /*  Rolling                                      */
  /* -------------------------------------------- */

  /** Load the pick lists and roll the first knave. */
  async prepare() {
    const [careers, weapons] = await Promise.all([
      usesCareers() ? careerChoiceList() : [],
      startingKit() === "knave1e" ? weaponChoices() : [],
      this.#loadTraitLists(),
      this.#loadKitItems(),
      this.#loadNameLists(),
      this.#loadArmsLists(),
      this.#loadSpellList(),
    ]);
    this.lists.careers = careers;
    this.lists.weapons = weapons;
    if (usesCareers()) {
      const table = await findTable(TABLES.careers);
      this.dice.careers = table && realResults(table).length ? table.formula : careers.length;
    }
    await this.rollAll({ everything: true });
  }

  /** Knave 2e p4's grant: the price list's weapons and armor, for the Kit section's pick. */
  async #loadArmsLists() {
    if (!usesCareers()) return;
    const [weapons, armor] = await Promise.all([weaponChoices(), armorChoices()]);
    this.lists.arms = { weapons, armor };
  }

  /**
   * The spell list the spellbooks come from, for the Spellbooks section's pick list (user, 2026-12-23): each row's
   * own description (the shipped Knave 1e list carries each effect), else the spellbook it links, read on hover.
   */
  async #loadSpellList() {
    if (startingKit() === "knave1e") return;
    this.spellTable = await findTable(spellTableName());
    const icon = `${SYS_PATH}/icons/spellbook.svg`;
    this.lists.spells = this.spellTable ? realResults(this.spellTable).map((r) => ({
      id: r.id, name: plainText(resultText(r)), img: icon,
      description: shortText(r.description), uuid: r.documentUuid ?? null,
    })).filter((r) => r.name) : [];
  }

  async #loadTraitLists() {
    const load = async ([key, name]) => {
      if (!traitShown(key)) return;
      const table = await findTable(name);
      const rows = table ? realResults(table).map((r) => plainText(resultText(r))) : [];
      if (rows.length) this.lists.traits[key] = rows;
      this.dice.traits[key] = rows.length ? table.formula : null;
    };
    await Promise.all(Object.entries(TABLES.traits).map(load));
  }

  /**
   * The first- and last-name pick lists (user, 2026-12-22, "pick lists for first and last name"):
   * the Names and Surnames tables' rows, else the system's own lists (names.js). A surname half
   * ending in "-" is joined once, at load, with a randomly drawn Surname Ending (the hyphen
   * dropped when the world has no endings table), so the list offers whole names.
   */
  async #loadNameLists() {
    const formulas = {};
    const rows = async (name) => {
      const table = await findTable(name);
      const list = table ? realResults(table).map((r) => plainText(resultText(r))).filter(Boolean) : [];
      if (list.length) formulas[name] = table.formula;
      return list;
    };
    const first = await rows(TABLES.namesA);
    let last = await rows(TABLES.surnames);
    if (last.some((t) => t.endsWith("-"))) {
      const ends = await rows(TABLES.surnameEndings);
      last = last.map((t) => {
        if (!t.endsWith("-")) return t;
        const end = ends.length ? ends[Math.floor(Math.random() * ends.length)] : null;
        return end ? t.slice(0, -1) + end.replace(/^-/, "") : t.slice(0, -1);
      });
    }
    this.lists.names = { first: first.length ? first : GIVEN, last: last.length ? last : FAMILY };
    this.dice.first = formulas[TABLES.namesA] ?? this.lists.names.first.length;
    this.dice.last = formulas[TABLES.surnames] ?? this.lists.names.last.length;
  }

  /**
   * The standard kit (or Knave 1e's rations), resolved once for the kit list and the slot count.
   * A careers kit's rows keep their take keys — Knave 2e p4 offers them, each take-or-leave
   * (user, 2026-12-22), taken in the kit picker — and the ammo the kit may bring is loaded beside
   * them, offered only with a weapon that shoots it (user, 2026-12-23): a bow's arrows, a sling's
   * stones, a crossbow's bolts (addKitAmmo's list).
   */
  async #loadKitItems() {
    const rows = [];
    for (const k of startingKit() === "knave1e" ? KNAVE_1E_KIT : STANDARD_KIT) {
      const doc = await findItemByName(k.name);
      if (doc) rows.push({ key: k.key ?? null, recommended: !!k.recommended, img: doc.img, name: doc.name, type: doc.type, system: { ...doc.toObject().system, quantity: k.quantity } });
    }
    this.lists.kit = rows;
    if (!usesCareers()) return;
    const ammo = [];
    for (const kind of Object.keys(KIT_AMMO)) {
      const item = await kitAmmoData(kind);
      if (item) ammo.push({ kind, item });
    }
    this.lists.ammo = ammo;
  }

  /** Reroll every section without a lock; `everything` ignores the locks (the first roll). */
  async rollAll({ everything = false } = {}) {
    const open = (s) => everything || !this.draft.locks[s];
    this.draft.setAside = [];
    if (open("abilities")) await this.rollAbilities();
    if (open("careers")) await this.rollCareers();
    if (open("hp")) await this.rollHp();
    if (open("kit")) await this.rollKit();
    await this.#syncSpells({ redraw: open("spells") });
    if (open("traits")) this.draft.traits = await rollTraits();
    if (open("name")) await this.rollName();
    if (open("portrait")) await this.rollPortrait();
  }

  async rollName() {
    this.draft.nameParts = await rollNameParts();
    this.#joinName();
  }

  /** One part rolled alone (the field's own die, user 2026-12-22): a fresh draw from its loaded list. */
  rollNamePart(part) {
    const list = part === "last" ? this.lists.names.last : this.lists.names.first;
    if (!list.length) return;
    this.draft.nameParts[part] = list[Math.floor(Math.random() * list.length)];
    this.#joinName();
  }

  /**
   * One trait rolled alone (its own die, user 2026-12-23): a fresh row from its table's list, never the one shown when
   * the table has another.
   */
  rollTrait(key) {
    const list = this.lists.traits[key] ?? [];
    const pool = list.length > 1 ? list.filter((t) => t !== this.draft.traits[key]) : list;
    if (!pool.length) return;
    this.draft.traits[key] = pool[Math.floor(Math.random() * pool.length)];
  }

  #joinName() {
    const p = this.draft.nameParts;
    this.draft.name = [p.first, p.last].filter(Boolean).join(" ");
  }

  /** A fresh pick and a fresh sample row: one portrait from each gallery the GM has on. */
  async rollPortrait() {
    this.draft.portraitChoices = await samplePortraitPairs("person");
    this.draft.portrait = await randomPortraitPair("person");
  }

  async rollAbilities() {
    if (creationAbilities() === "lowest") {
      const r = await rollLowestAbilities();
      this.draft.abilities = { mode: "lowest", base: r.values, rolls: r.rolls, swap: null, faces: null, raises: [] };
    } else if (this.draft.abilities?.mode === "points") {
      // Placing by hand: the steppers are the choice; only the level raises reroll (#rollRaises, below).
    } else {
      const { values: base, faces } = await rollDiceAbilities();
      this.draft.abilities = { mode: "dice", base, rolls: null, swap: null, faces, raises: [] };
    }
    this.#rollRaises();
    await this.#syncSpells();
  }

  /**
   * +1 to three different abilities for each level above 1, at random (Level Up's shape; Knave 2e p6), placed points
   * or rolled: the placed points are the first level's alone (p4; user, 2026-12-23). The level rows let the player
   * pick them instead.
   */
  #rollRaises() {
    const a = this.draft.abilities;
    const v = { ...a.base };
    a.raises = [];
    for (let l = 2; l <= this.draft.level; l++) {
      const picks = randomAbilityPicks(v);
      for (const k of picks) v[k] = Math.min(ABILITY_MAX, v[k] + 1);
      a.raises.push(picks);
    }
  }

  /** The scores the knave is made with: base (swapped or placed) plus the level raises. */
  finalValues() {
    const a = this.draft.abilities;
    const v = { ...(a?.base ?? Object.fromEntries(ABILITIES.map((k) => [k, 0]))) };
    for (const r of a?.raises ?? []) for (const k of r) v[k] = Math.min(ABILITY_MAX, v[k] + 1);
    return v;
  }

  async rollCareers() {
    if (!usesCareers()) return;
    this.draft.careers = [];
    for (let i = 0; i < 2; i++) await this.rollCareer(i);
  }

  /** Draw one career slot from the Careers table (or the pick list when there is no table). */
  async rollCareer(index) {
    const avoid = this.draft.careers.filter((c, i) => c && i !== index).map((c) => c.career.name);
    let slot = await drawUntil(TABLES.careers, async (r) => {
      const career = await careerFromResult(r.result, r.text);
      return avoid.includes(career.name) ? null : { value: `row:${r.result.id}`, career };
    });
    if (!slot) {
      const options = this.lists.careers.filter((o) => !avoid.includes(o.label));
      const pick = options[Math.floor(Math.random() * options.length)];
      const career = pick ? await resolveCareerChoice(pick.value) : null;
      if (career) slot = { value: pick.value, career };
    }
    if (slot) slot.items = await this.#careerItems(slot.career);
    this.draft.careers[index] = slot;
    this.#clearLeft((e) => e.code?.startsWith(`career:${index}:`));
  }

  /**
   * A career's starting items, resolved for the kit list (Create grants them again through addCareer), each with `at`,
   * its place in the career's list: what the player leaves behind is named by it.
   */
  async #careerItems(career) {
    const names = career?.system?.startingItems ?? [];
    const items = await Promise.all(names.map(resolveStartingItem));
    return items.map((item, at) => (item ? { at, item } : null)).filter(Boolean);
  }

  /** Forget what was left behind of a part rolled again: a new career, a new kit brings it all. */
  #clearLeft(test) {
    this.draft.left = this.draft.left.filter((e) => !test(e));
  }

  /** Hit points the generator's way (level-up.js rollHpForLevel): each step's line keeps the rule's own words. */
  async rollHp() {
    const choice = this.draft.hp?.choice ?? "take5";
    const { steps, max } = await rollHpForLevel(this.draft.level, { take5: choice === "take5" });
    this.draft.hp = { choice, steps, max };
  }

  /** The kit's rolled parts: the Knave 1e gear tables and the coins. A new weapon too. The spellbooks have their own section. */
  async rollKit() {
    const kit = startingKit();
    if (kit === "knave1e" && this.lists.weapons.length) {
      this.draft.weapon = this.lists.weapons[Math.floor(Math.random() * this.lists.weapons.length)].name;
      this.weaponItem = await findItemByName(this.draft.weapon, "weapon");
    }
    if (kit === "knave1e" || kit === "careers-1e-gear") {
      this.draft.gearRows = await drawKnave1eGearRows();
      this.draft.gear = await gearFromRows(this.draft.gearRows);
    }
    this.#clearLeft((e) => !e.code?.startsWith("career:"));
    this.draft.coinsBase = kit === "knave1e" ? 0 : (await new Roll(STARTING_COINS).evaluate()).total;
    // The Game Master's coins for a start above level 1 (user, 2026-12-22), both editions.
    this.draft.coinsExtra = await rollLevelCoins(this.draft.level);
    this.#setCoins();
  }

  /** The purse as the boxes stand: the kit's coins unless left behind, plus the level coins. */
  #setCoins() {
    const base = startingKit() !== "knave1e" && this.draft.kitTake.coins !== false ? this.draft.coinsBase : 0;
    this.draft.coins = base + this.draft.coinsExtra;
  }

  /**
   * How many spellbooks the knave may start with: one per point of the INT it starts with, its level raises included
   * (user, 2026-12-24), up to the GM's limit; Knave 1e none (p1). character-generator.js `startingSpellCount`.
   */
  #spellCount() {
    return startingSpellCount(this.finalValues().INT).n;
  }

  /**
   * One spellbook per point of INT the knave STARTS with: the count follows the abilities even while the section is
   * locked, drawing more as INT rises and letting the last rows go (open ones first) as it falls. A row the player
   * emptied (user, 2026-12-23) stays open: only a rise of INT draws more. `redraw` draws every row afresh (the
   * section's die, Roll everything).
   */
  async #syncSpells({ redraw = false } = {}) {
    if (startingKit() === "knave1e") { this.draft.spells = { rows: [], missing: false }; return; }
    const count = this.#spellCount();
    if (redraw) {
      this.draft.spells = await drawSpellRows(count);
      return;
    }
    const sp = this.draft.spells;
    if (count > sp.rows.length) {
      const more = await drawSpellRows(count - sp.rows.length, this.#spellsHeld().map((r) => r.id));
      sp.rows.push(...more.rows);
      sp.missing = more.missing;
    }
    while (sp.rows.length > count) {
      const open = sp.rows.lastIndexOf(null);
      sp.rows.splice(open >= 0 ? open : sp.rows.length - 1, 1);
    }
  }

  /** The GM changed the spellbook limit while this window was open (settings.js): the rows follow at once. */
  followSpellLimit() {
    if (this.rendered) this.#syncSpells().then(() => this.render());
  }

  /** The spellbooks the knave holds, open rows left out. */
  #spellsHeld() {
    return this.draft.spells.rows.filter(Boolean);
  }

  /**
   * Put a spell-list row's book in row `index`, replacing what was there or filling an open row; refused past the
   * free slots (a filled open row takes one more). True when it landed.
   */
  async #setSpell(index, result, text) {
    const rows = this.draft.spells.rows;
    if (index < 0 || index >= this.#spellCount()) return false;
    const item = await spellbookFromRow(result, text);
    const was = rows[index]?.item;
    const more = slotsForItem(item) - (was ? slotsForItem(was) : 0);
    if (more > 0 && this.#noRoom(item.name, more)) return false;
    while (rows.length <= index) rows.push(null);
    rows[index] = { id: result.id, item };
    this.draft.setAside = [];
    return true;
  }

  /** A spellbook row's own die (user, 2026-12-23): another row of the spell list, never one the knave already holds. */
  async rerollSpell(index) {
    if (this.draft.locks.spells) return false;
    const r = await drawRowExcept(spellTableName(), this.#spellsHeld().map((x) => x.id));
    return r ? this.#setSpell(index, r.result, r.text) : false;
  }

  /** A spellbook row's ×: the row stays, open, for its die or its pick (user, 2026-12-23). */
  dropSpell(index) {
    const rows = this.draft.spells.rows;
    if (this.draft.locks.spells || !rows[index]) return false;
    rows[index] = null;
    this.draft.setAside = [];
    return true;
  }

  /** A spellbook picked from the list for row `index` (the row's pick icon). */
  async pickSpell(index, id) {
    if (this.draft.locks.spells || this.#spellsHeld().some((r) => r.id === id)) return false;
    const result = this.spellTable?.results.get(id);
    if (!result) return false;
    return this.#setSpell(index, result, plainText(resultText(result)));
  }

  /**
   * Take out of the kit something it gave (user, 2026-12-23): a career's item, a rolled gear row, Knave 1e's rations —
   * `code` as #kitAll names it. Named on the Left behind line, which puts it back. (A spellbook's × empties its row in
   * the Spellbooks section instead.)
   */
  async leaveItem(code) {
    const s = this.draft;
    if (s.locks.kit) return false;
    const entry = this.#kitAll().find((e) => e.leave === code);
    if (!entry) return false;
    s.left.push({ code, name: entry.item.name, item: entry.item, failed: !!entry.failed });
    s.setAside = [];
    await this.render();
    return true;
  }

  /** The Left behind line's name: back into the kit, if it fits. */
  async putBack(index) {
    const s = this.draft;
    const e = s.left[index];
    if (s.locks.kit || !e) return false;
    if (this.#noRoom(e.name, e.failed ? 0 : slotsForItem(e.item))) { await this.render(); return false; }
    s.left.splice(index, 1);
    s.setAside = [];
    await this.render();
    return true;
  }

  /**
   * The kit as one list: the standard kit (a careers kit's rows take-or-leave, Knave 2e p4's
   * offer), Knave 1e's weapon, each career's items, the p4 weapons and armor the player took
   * (each with its index, for the row's ×), the spellbooks (`spell`, listed in their own section, counted here), the
   * 1e gear, and the kit's ammo offers — only a kind a ranged weapon aboard shoots (user, 2026-12-23). While the Failed Career
   * rule is on, Career 2's items are marked `failed` and fill no slot (`rowSlots`).
   */
  #kitAll() {
    const all = [];
    const taken = (key) => this.draft.kitTake[key] === true;
    // What the player took out (user, 2026-12-23) is not carried; each given row's `leave` names it for its ×.
    const gone = new Set(this.draft.left.map((e) => e.code).filter(Boolean));
    const add = (item, extra = {}) => item && !(extra.leave && gone.has(extra.leave)) && all.push({ item, from: null, ...extra });
    const careersKit = startingKit() !== "knave1e";
    for (const item of this.lists.kit) {
      add(item, careersKit && item.key ? { take: item.key, taken: taken(item.key), recommended: item.recommended }
        : item.key ? { leave: `kit1e:${item.key}` } : {});
    }
    if (startingKit() === "knave1e") add(this.weaponItem);
    const failed = failedCareer();
    this.draft.careers.forEach((slot, ci) => {
      for (const { at, item } of slot?.items ?? []) {
        add(item, { from: slot.career.name, source: "career", failed: failed && ci === 1, leave: `career:${ci}:${at}` });
      }
    });
    this.draft.arms.forEach(({ item }, i) => add(item, { from: L("KNAVERY.Builder.ArmsFrom"), source: "pick", arms: i }));
    this.draft.spells.rows.forEach((r, i) => r && add(r.item, { source: "spell", spell: i }));
    this.draft.gear.items.forEach((item, i) => add(item, { from: L("KNAVERY.Builder.Gear1eTag"), source: "gear", leave: `gear:${i}` }));
    if (usesCareers()) {
      const kinds = new Set();
      for (const { item } of all) {
        const k = kitAmmoKind(item);
        if (k) kinds.add(k);
      }
      for (const row of this.lists.ammo) {
        if (!kinds.has(row.kind)) continue;
        // A career already granting that ammo (a bowyer's 20 arrows) keeps its own row.
        if (all.some(({ item }) => item.name === row.item.name)) continue;
        // Recommended once a weapon that shoots it is aboard (user, 2026-12-23), still the player's to take.
        add(row.item, { take: row.kind, taken: taken(row.kind), recommended: true });
      }
    }
    return all;
  }

  /**
   * The slots as the kit stands: the knave's 10 + CON, what the chosen rows fill (an unticked offer
   * fills none), and the purse's slots as the sheet counts them — the level coins always, the kit's
   * coins while taken (`coinsDelta`, what they add).
   */
  #slotState(all = this.#kitAll()) {
    const s = this.draft;
    const max = SLOT_BASE + Math.max(0, this.finalValues().CON ?? 0);
    const coinsOffered = startingKit() !== "knave1e";
    const coinsTaken = coinsOffered && s.kitTake.coins !== false;
    const extraSlots = kitCoinSlots(s.coinsExtra);
    const coinsDelta = coinsOffered ? kitCoinSlots(s.coinsBase + s.coinsExtra) - extraSlots : 0;
    const used = extraSlots + (coinsTaken ? coinsDelta : 0)
      + all.reduce((n, e) => n + (!e.take || e.taken ? rowSlots(e) : 0), 0);
    return { max, used, free: max - used, coinsDelta, coinsTaken };
  }

  /**
   * Nothing past the slots (user, 2026-12-23): when a reroll leaves less room than the picks fill
   * (a lower CON, careers with more gear), the newest picks are set aside until the knave fits —
   * the user's choice — and named until the next change. The coins count as the oldest pick; the
   * careers' items and spellbooks are never set aside, and may overfill on their own.
   */
  #fit() {
    const s = this.draft;
    let all = this.#kitAll();
    // Ammo is offered only with a weapon that shoots it (user, 2026-12-23): taken for a weapon since gone, it goes too.
    const offered = new Set(all.filter((e) => e.take).map((e) => e.take));
    const gone = Object.keys(s.kitTake).filter((k) => k !== "coins" && s.kitTake[k] === true && !offered.has(k));
    if (gone.length) {
      for (const k of gone) s.kitTake[k] = false;
      s.pickOrder = s.pickOrder.filter((pick) => !gone.includes(pick.take));
      all = this.#kitAll();
    }
    const st = this.#slotState(all);
    if (st.used <= st.max) return;
    const optional = [];
    if (st.coinsTaken && st.coinsDelta > 0) {
      optional.push({ slots: st.coinsDelta, name: L("KNAVERY.Gen.KitCoinsWord"), drop: () => { s.kitTake.coins = false; } });
    }
    for (const pick of s.pickOrder) {
      if (pick.take) {
        const e = all.find((x) => x.take === pick.take && x.taken);
        if (e) optional.push({ slots: slotsForItem(e.item), name: e.item.name, drop: () => { s.kitTake[pick.take] = false; } });
      } else if (s.arms.includes(pick.arms)) {
        optional.push({ slots: slotsForItem(pick.arms.item), name: pick.arms.name, drop: () => s.arms.splice(s.arms.indexOf(pick.arms), 1) });
      }
    }
    const fixed = st.used - optional.reduce((n, o) => n + o.slots, 0);
    const { dropped } = fitOptional(st.max, fixed, optional);
    if (!dropped.length) return;
    for (const o of dropped) o.drop();
    s.pickOrder = s.pickOrder.filter((pick) => (pick.take ? s.kitTake[pick.take] === true : s.arms.includes(pick.arms)));
    s.setAside = [...s.setAside, ...dropped.map((o) => o.name)];
    this.#setCoins();
  }

  /** Warn that `name` (filling `slots`) would not fit; true when it would not. */
  #noRoom(name, slots) {
    const { free } = this.#slotState();
    if (slots <= free) return false;
    ui.notifications.warn("KNAVERY.Builder.NoRoomName", { format: { name, n: Math.max(0, free) } });
    return true;
  }

  /** Take a weapon or armor piece (Knave 2e p4), from the kit picker: refused past the free slots (user, 2026-12-23). */
  async addArms(name) {
    if (this.draft.locks.kit || this.draft.arms.length >= ARMS_MAX) return false;
    const doc = (await findItemByName(name, "weapon")) ?? (await findItemByName(name, "armor"));
    if (!doc) return false;
    const item = { img: doc.img, name: doc.name, type: doc.type, system: doc.toObject().system };
    if (this.#noRoom(doc.name, slotsForItem(item))) { await this.render(); return false; }
    const entry = { name: doc.name, item };
    this.draft.arms.push(entry);
    this.draft.pickOrder.push({ arms: entry });
    this.draft.setAside = [];
    await this.render();
    return true;
  }

  /** Put back the newest weapon or armor piece of that name (the kit picker's −). */
  async removeArms(name) {
    const s = this.draft;
    if (s.locks.kit) return;
    const i = s.arms.map((a) => a.name).lastIndexOf(name);
    if (i < 0) return;
    this.#dropArmsAt(i);
    await this.render();
  }

  /** Put back the weapon or armor pick at `i`, with its place in the pick order. */
  #dropArmsAt(i) {
    const s = this.draft;
    const [entry] = s.arms.splice(i, 1);
    if (!entry) return;
    s.pickOrder = s.pickOrder.filter((pick) => pick.arms !== entry);
    s.setAside = [];
  }

  /**
   * Take or put back a kit offer (Knave 2e p4: rations, rope, torches, the ammo for a weapon aboard) or the coins: from
   * the kit picker, the kit list's ×, the coins' box. Nothing is given unasked and nothing past the free slots (user,
   * 2026-12-23); the coins come taken. True when the change was made.
   */
  async setTake(key, on) {
    const s = this.draft;
    if (s.locks.kit || !key) return false;
    s.setAside = [];
    if (on) {
      const row = key === "coins" ? null : this.#kitAll().find((x) => x.take === key);
      if (key !== "coins" && !row) return false;
      const slots = key === "coins" ? this.#slotState().coinsDelta : slotsForItem(row.item);
      if (this.#noRoom(key === "coins" ? L("KNAVERY.Gen.KitCoinsWord") : row.item.name, slots)) { await this.render(); return false; }
      s.kitTake[key] = true;
      if (key !== "coins") s.pickOrder.push({ take: key });
    } else {
      s.kitTake[key] = false;
      s.pickOrder = s.pickOrder.filter((pick) => pick.take !== key);
    }
    this.#setCoins();
    await this.render();
    return true;
  }

  /** The Slots and Armor Class boxes (user, 2026-12-23), shared by the Kit section and the kit picker. */
  #capacity(all = this.#kitAll(), st = this.#slotState(all)) {
    const armorPoints = Math.min(MAX_ARMOR_POINTS, all
      .filter(({ item, take, taken }) => item.type === "armor" && !item.system?.broken && !(take && !taken))
      .reduce((n, { item }) => n + (Number(item.system?.points) || 0), 0));
    const ap = armorPoints > 0 ? armorPoints : (dexAc() ? dexArmorPoints(this.finalValues().DEX) : 0);
    return {
      used: st.used,
      max: st.max,
      over: st.used > st.max,
      slotsNote: st.used > st.max ? F("KNAVERY.Builder.SlotsOver", { n: st.used - st.max })
        : F("KNAVERY.Builder.SlotsFree", { n: st.max - st.used }),
      ac: AC_BASE + ap,
      acNote: L(armorPoints > 0 ? "KNAVERY.Builder.AcWorn" : "KNAVERY.Builder.AcNoArmor"),
    };
  }

  /**
   * The kit picker's rows (user, 2026-12-23: "a better menu … it should always keep the player advised as to what
   * slots are being consumed"; the user's picks: a picker window, the kit's offers only): the live boxes, then the
   * GM's recommended offers, the rest of the kit, the ammo a weapon aboard shoots, the weapons and the armor, each
   * with what it fills and whether it fits.
   */
  pickerData() {
    const s = this.draft;
    const all = this.#kitAll();
    const st = this.#slotState(all);
    const locked = !!s.locks.kit;
    const free = Math.max(0, st.free);
    const slotsLabel = (n) => (n === 0 ? L("KNAVERY.Builder.PickSlots0")
      : F(n === 1 ? "KNAVERY.Builder.PickSlots1" : "KNAVERY.Builder.PickSlotsN", { n }));
    const row = (base, slots, more) => {
      const fits = slots <= st.free;
      return {
        ...base,
        slots,
        slotsLabel: slotsLabel(slots),
        // What another would need, never on an offer already taken (it is in the slots already).
        needs: fits || more.taken ? null : F("KNAVERY.Builder.PickNeeds", { n: slots, free }),
        search: base.name.toLowerCase(),
        ...more,
        addTip: fits ? (more.addTip ?? "KNAVERY.Builder.PickAdd") : "KNAVERY.Builder.NoRoom",
        canAdd: !locked && fits && more.canAdd !== false,
      };
    };
    const qtyOf = (item) => ((item.system?.quantity ?? 1) > 1 ? item.system.quantity : null);
    const offerRow = (e) => row(
      { kind: "offer", key: e.take, img: e.item.img, name: e.item.name, qty: qtyOf(e.item), rec: !!e.recommended },
      slotsForItem(e.item),
      { taken: !!e.taken, canAdd: !e.taken, canRemove: !locked && !!e.taken },
    );
    const armsRow = (o) => {
      const n = s.arms.filter((a) => a.name === o.name).length;
      // A weapon shows its damage, and a melee-or-ranged one says so (user, 2026-12-23: "weapons should show their
      // damage dice").
      return row({
        kind: "arms", key: "", img: o.img, name: o.name, qty: null, rec: false,
        damage: o.damage || null, both: o.attackType === "both", oneHand: o.oneHand || null,
      }, o.slots ?? 1, { count: n ? `×${n}` : null, canRemove: !locked && n > 0 });
    };
    const offers = all.filter((e) => e.take);
    // The weapons under Melee · one-handed, Melee · two-handed and Ranged (user, 2026-12-23; weapons.js), each a list
    // of its own; the group's `rows` keeps them all, in that order, for the search.
    const sections = WEAPON_SECTIONS.map((key) => ({
      key, label: L(PICK_SECTIONS[key]),
      rows: this.lists.arms.weapons.filter((o) => weaponSection(o) === key).map(armsRow),
    })).filter((sec) => sec.rows.length);
    // The ammo a weapon aboard shoots is recommended with the rations and torches (user, 2026-12-23).
    const groups = [
      { key: "recommended", label: L("KNAVERY.Builder.PickRecommended"), rows: offers.filter((e) => e.recommended).map(offerRow) },
      { key: "kit", label: L("KNAVERY.Builder.PickKit"), rows: offers.filter((e) => !e.recommended).map(offerRow) },
      { key: "weapons", label: L("KNAVERY.Builder.ArmsWeapons"), sections, rows: sections.flatMap((sec) => sec.rows) },
      { key: "armor", label: L("KNAVERY.Builder.ArmsArmor"), rows: this.lists.arms.armor.map(armsRow) },
    ].filter((g) => g.rows.length);
    return { capacity: this.#capacity(all, st), groups, locked };
  }

  /* -------------------------------------------- */
  /*  Rendering                                    */
  /* -------------------------------------------- */

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    this.#fit();
    const s = this.draft;
    const a = s.abilities ?? { mode: "dice", base: {}, raises: [] };
    const values = this.finalValues();
    const lowest = creationAbilities() === "lowest";
    const kit = startingKit();
    const placeMode = a.mode === "points";
    const placed = ABILITIES.reduce((n, k) => n + (a.base[k] ?? 0), 0);
    // The first level's 3 points, stacked as the player likes (Knave 2e p4), none above 3; each later level is a row
    // of its own (user, 2026-12-23: "Subsequent levels only allow one point to be assigned per ability").

    const abilityRows = ABILITIES.map((k) => ({
      key: k,
      label: L(`KNAVERY.Ability.${k}`),
      short: L(`KNAVERY.AbilityShort.${k}`),
      hint: abilityHint(k),
      value: values[k] ?? 0,
      base: a.base[k] ?? 0,
      dice: lowest && a.rolls ? a.rolls[k].join("·") : null,
      stepDown: placeMode && (a.base[k] ?? 0) > 0,
      stepUp: placeMode && placed < CREATION_POINTS && (a.base[k] ?? 0) < CREATION_POINTS,
    }));
    const swapOptions = ABILITIES.map((k) => ({ value: k, label: L(`KNAVERY.Ability.${k}`) }));

    // While the Failed Career rule is on, Career 2 is the one the knave failed at (user, 2026-12-23).
    const failed = failedCareer();
    const careers = usesCareers() ? [0, 1].map((i) => ({
      index: i,
      n: i + 1,
      failed: failed && i === 1,
      value: s.careers[i]?.value ?? "",
      name: s.careers[i]?.career?.name ?? "",
    })) : [];

    const all = this.#kitAll();
    // What an offer not taken would fill is neither carried nor counted (#slotState).
    const st = this.#slotState(all);
    // Only what the knave starts with (user, 2026-12-23: nothing greyed out): the offers are taken in the kit picker.
    // Each row says where it came from in a badge (user, 2026-12-23): its career, Spellbook, Rolled gear, Your pick, or
    // the GM's recommendation; and every row the kit gave has its × (`leave`).
    const kitList = all.filter((e) => (!e.take || e.taken) && !Number.isInteger(e.spell)).map((e) => ({
      img: e.item.img, name: e.item.name,
      // A failed career's item names its career only (user, 2026-12-23); the dashed badge and the note say the rest.
      from: e.recommended ? L("KNAVERY.Builder.Recommended") : e.from,
      source: e.recommended ? "rec" : e.source ?? null,
      rec: !!e.recommended,
      failed: !!e.failed,
      qty: (e.item.system?.quantity ?? 1) > 1 ? e.item.system.quantity : null,
      slots: rowSlots(e),
      canRemove: Number.isInteger(e.arms),
      armsIndex: e.arms,
      take: e.take ?? null,
      leave: e.leave ?? null,
    }));
    // The Spellbooks section (user, 2026-12-23): one row per point of the INT the knave starts with (user, 2026-12-24),
    // up to the GM's limit, a book or an open row, each with its die and pick; a book's name carries its description.
    const spellLimit = startingSpellCount(this.finalValues().INT);
    const spellCount = spellLimit.n;
    const spellRolls = !s.locks.spells && this.lists.spells.length > 0;
    const spellRows = Array.from({ length: spellCount }, (_, i) => {
      const r = s.spells.rows[i];
      const item = r?.item;
      return {
        index: i,
        open: !item,
        img: item?.img ?? `${SYS_PATH}/icons/spellbook.svg`,
        name: item?.name ?? "",
        tip: item ? shortText(item.system?.description) || null : null,
        slots: item ? slotsForItem(item) : null,
        canRoll: spellRolls && this.lists.spells.length > this.#spellsHeld().length - (item ? 1 : 0),
        canPick: spellRolls,
      };
    });
    const leftBehind = s.left.map((e, index) => ({ index, name: e.name }));
    const ammoOffered = all.some((e) => e.take && KIT_AMMO[e.take]);
    const sameDie = (a, b) => (a === b ? a : "fas fa-dice");
    const nameDice = { first: dieIcon(this.dice.first), last: dieIcon(this.dice.last) };
    const traitDice = [...new Set(Object.keys(s.traits).map((k) => dieIcon(this.dice.traits[k])))];

    // Each trait has its own die (user, 2026-12-23), showing its table: the 1e traits' d20, Knave 2e's d100.
    const traitRows = Object.entries(s.traits).map(([key, text]) => ({
      key,
      label: L(`KNAVERY.Trait.${key}`),
      value: text,
      options: this.lists.traits[key] ?? [],
      listed: (this.lists.traits[key] ?? []).includes(text),
      die: dieIcon(this.dice.traits[key]),
      canRoll: (this.lists.traits[key] ?? []).length > 1,
    }));

    return Object.assign(context, {
      levelLine: levelLine(s.level),
      // Each die shows what it rolls on (user, 2026-12-23).
      dice: {
        name: sameDie(nameDice.first, nameDice.last),
        ...nameDice,
        abilities: "fas fa-dice-d6",
        careers: dieIcon(this.dice.careers),
        hp: dieIcon(firstHpDie()),
        kit: "fas fa-dice",
        spells: dieIcon(this.spellTable?.formula ?? this.lists.spells.length),
        traits: traitDice.length === 1 ? traitDice[0] : "fas fa-dice",
        portrait: "fas fa-dice",
      },
      firstName: s.nameParts.first,
      lastName: s.nameParts.last,
      locks: SECTIONS.reduce((o, k) => ({ ...o, [k]: !!s.locks[k] }), {}),
      lowest,
      placeAllowed: !lowest,
      placeMode,
      placeLabel: F("KNAVERY.Gen.PlacePoints", { n: CREATION_POINTS }),
      // Placing by hand, the die redraws the level rows alone: nothing to roll at level 1.
      abilitiesRerollOff: !!s.locks.abilities || (placeMode && !a.raises.length),
      pointsLeft: CREATION_POINTS - placed,
      pointsHint: F("KNAVERY.Gen.PointsBody", { n: CREATION_POINTS, cap: CREATION_POINTS }),
      abilityRows,
      // The scores the knave starts with, under the level rows while placing above level 1.
      placedTotals: placeMode && a.raises.length > 0,
      faces: !lowest && !placeMode && a.faces ? F("KNAVERY.Builder.Faces", { faces: listOf(a.faces), list: facesBumps(a.faces) }) : null,
      swapOptions,
      swapA: a.swap?.[0] ?? "",
      swapB: a.swap?.[1] ?? "",
      // One row a level above the first: three different abilities, picked or at random (p6; user, 2026-12-23).
      levelRows: a.raises.map((r, i) => ({
        level: i + 2,
        label: F("KNAVERY.Builder.LevelRaise", { level: i + 2 }),
        // Each button says what a click does (user, 2026-12-24, "Add +1" / "Clear +1" / all three assigned). A full row's
        // spare buttons stay enabled (aria-disabled) so their tooltip shows; the handler refuses the click.
        picks: ABILITIES.map((k) => {
          const on = r.includes(k);
          const name = L(`KNAVERY.Ability.${k}`);
          const locked = !!s.locks.abilities;
          const full = !locked && !on && r.length >= LEVEL_UP_ABILITIES;
          const tip = locked ? L("KNAVERY.Builder.RaiseLocked")
            : on ? F("KNAVERY.Builder.RaiseClear", { ability: name })
            : full ? F("KNAVERY.Builder.RaiseFull", { level: i + 2 })
            : F("KNAVERY.Builder.RaiseAdd", { ability: name });
          return { key: k, short: L(`KNAVERY.AbilityShort.${k}`), name, on, locked, full, tip };
        }),
      })),
      careersOn: usesCareers(),
      careers,
      careerOptions: this.lists.careers,
      noCareers: usesCareers() && !this.lists.careers.length,
      hpFive: takeFiveHp(),
      hpChoice: s.hp?.choice ?? "take5",
      hpMax: s.hp?.max ?? 0,
      // Taking the 5 rolls nothing: one line and no die, in place of a ladder of certainties.
      hpTook: takeFiveHp() && (s.hp?.choice ?? "take5") === "take5",
      hpSteps: takeFiveHp() && (s.hp?.choice ?? "take5") === "take5"
        ? [F("KNAVERY.Builder.HpTookAll", { max: s.hp?.max ?? 0 })]
        : (s.hp?.steps ?? []).map((st) => st.line).filter(Boolean),
      weaponOn: kit === "knave1e",
      weapon: s.weapon,
      weaponOptions: this.lists.weapons,
      // One button into the kit picker (user, 2026-12-23): the offers, the ammo, the weapons and armor.
      pickerOn: usesCareers(),
      kitOffer: kit !== "knave1e",
      // While a weapon aboard shoots ammo, the GM recommends it too (user, 2026-12-23).
      kitOfferText: L(ammoOffered ? "KNAVERY.Builder.KitOfferAmmo" : "KNAVERY.Builder.KitOffer"),
      kitList,
      leftBehind,
      setAside: s.setAside.length ? F("KNAVERY.Builder.SetAside", { list: listOf(s.setAside) }) : null,
      coinsLine: kit !== "knave1e" || s.coins > 0 ? F("KNAVERY.Gen.CoinsRoll", { coins: s.coins }) : null,
      // The p4 coins are an offer too; the level coins (the Game Master's formula) have no box.
      coinsTake: kit !== "knave1e",
      coinsTaken: s.kitTake.coins !== false,
      coinsNoRoom: s.kitTake.coins === false && st.coinsDelta > st.free,
      coinsExtraLine: s.coinsExtra > 0 ? F("KNAVERY.Gen.LevelCoins", { formula: levelCoinsFormula() }) : null,
      // The purse buys more once the sheet opens (user, 2026-12-22, the Marketplace reminder).
      shopHint: kit !== "knave1e" && (game.user.isGM || !!game.settings.get(SETTINGS_NS, "allow-player-marketplace")),
      // Shown with INT; a GM's limit of none still shows the section, to say so.
      spellsOn: spellCount > 0 || spellLimit.limited,
      spellRows,
      spellsHeld: F("KNAVERY.Builder.SpellsCount", { n: this.#spellsHeld().length, max: spellCount }),
      spellsLimited: spellLimit.limited
        ? F("KNAVERY.Builder.SpellsLimited", { n: spellCount, int: this.finalValues().INT })
        : null,
      spellsMissing: s.spells.missing || (spellCount > 0 && !this.lists.spells.length),
      traitRows,
      portrait: s.portrait?.img ?? null,
      portraitChoices: s.portraitChoices.map((c, i) => ({
        index: i, img: c.img, label: c.label, chosen: c.img === s.portrait?.img,
      })),
      // Slots and Armor Class, two boxes atop the Kit (user, 2026-12-23), where the knave's room is spent.
      capacity: this.#capacity(all, st),
      createLabel: this.applyTo ? F("KNAVERY.Builder.Apply", { name: this.applyTo.name })
        : F("KNAVERY.Builder.Create", { name: s.name || L("KNAVERY.DefaultCharacterName") }),
    });
  }

  _onRender(context, options) {
    super._onRender(context, options);
    const root = this.element;
    // A level-row click re-renders the builder, replacing the hovered button: its tooltip moves to the new one, so it
    // flips from "Add +1" to "Clear +1" at once instead of keeping the old text until the pointer moves.
    const tipOn = game.tooltip.element;
    if (tipOn && !tipOn.isConnected && tipOn.matches?.(".kn-b-raise")) {
      const twin = root.querySelector(`.kn-b-raise[data-level="${tipOn.dataset.level}"][data-ability="${tipOn.dataset.ability}"]`);
      if (twin) game.tooltip.activate(twin);
      else game.tooltip.deactivate();
    }
    const on = (selector, event, fn) => root.querySelectorAll(selector).forEach((el) => el.addEventListener(event, fn));
    const nameTyped = () => {
      this.#joinName();
      if (!this.applyTo) {
        const create = root.querySelector('button[data-action="create"] .kn-b-create-label');
        if (create) create.textContent = F("KNAVERY.Builder.Create", { name: this.draft.name || L("KNAVERY.DefaultCharacterName") });
      }
    };
    on('input[name="first-name"]', "input", (e) => { this.draft.nameParts.first = e.currentTarget.value.trim(); nameTyped(); });
    on('input[name="last-name"]', "input", (e) => { this.draft.nameParts.last = e.currentTarget.value.trim(); nameTyped(); });
    on('input[name="place"]', "change", async (e) => {
      if (e.currentTarget.checked) {
        // The first level's points by hand; the level rows are drawn afresh (user, 2026-12-23).
        this.draft.abilities = { mode: "points", base: Object.fromEntries(ABILITIES.map((k) => [k, 0])), rolls: null, swap: null, faces: null, raises: [] };
        this.#rollRaises();
        await this.#syncSpells();
        this.render();
      } else {
        // Un-ticking must leave points mode first: rollAbilities keeps it (the steppers are the
        // choice), so the box could never be un-ticked (user, 2026-12-22).
        this.draft.abilities = null;
        await this.rollAbilities();
        this.render();
      }
    });
    on('select[name="swap-a"], select[name="swap-b"]', "change", () => {
      const a = root.querySelector('select[name="swap-a"]')?.value;
      const b = root.querySelector('select[name="swap-b"]')?.value;
      this.#applySwap(a && b && a !== b ? [a, b] : null);
    });
    on("select[data-career]", "change", async (e) => {
      const i = Number(e.currentTarget.dataset.career);
      const career = await resolveCareerChoice(e.currentTarget.value);
      if (!career) return;
      this.draft.careers[i] = { value: e.currentTarget.value, career, items: await this.#careerItems(career) };
      this.#clearLeft((x) => x.code?.startsWith(`career:${i}:`));
      this.render();
    });
    on('input[name="hp-choice"]', "change", async (e) => {
      this.draft.hp.choice = e.currentTarget.value === "roll" ? "roll" : "take5";
      await this.rollHp();
      this.render();
    });
    on('select[name="weapon"]', "change", async (e) => {
      this.draft.weapon = e.currentTarget.value;
      this.weaponItem = await findItemByName(this.draft.weapon, "weapon");
      this.render();
    });
    // The coins' box (Knave 2e p4's purse): they come taken, and a box put back is refused past the free slots.
    on("input.kn-b-take", "change", async (e) => {
      const box = e.currentTarget;
      if (!(await this.setTake(box.dataset.take, box.checked))) box.checked = !box.checked;
    });
    on("select[data-trait]", "change", (e) => {
      this.draft.traits[e.currentTarget.dataset.trait] = e.currentTarget.value;
    });
    // A sample's double-click opens its gallery in the portrait browser (user, 2026-12-22); the
    // single click picks without a render, so the second click still lands on the same tile.
    on(".kn-b-portrait-pick", "dblclick", (e) => {
      const pick = this.draft.portraitChoices[Number(e.currentTarget.dataset.index)];
      this.#openGallery(pick?.img ?? null);
    });
    // The kit picker follows every change here: a reroll, a lock, CON, a career swapped.
    if (this.picker?.rendered) this.picker.render();
  }

  /** Swap two of the six Knave 1e scores (p1): the base is always recomputed from the dice. */
  async #applySwap(swap) {
    const a = this.draft.abilities;
    if (!a?.rolls) return;
    // An unchanged swap (the first select picked, its pair still empty) must not render: the render
    // would reset the select the player just picked, and no swap could ever be completed.
    if (JSON.stringify(swap ?? null) === JSON.stringify(a.swap ?? null)) return;
    const base = Object.fromEntries(ABILITIES.map((k) => [k, Math.min(...a.rolls[k])]));
    if (swap) [base[swap[0]], base[swap[1]]] = [base[swap[1]], base[swap[0]]];
    a.swap = swap;
    a.base = base;
    this.#rollRaises();
    await this.#syncSpells();
    this.render();
  }

  /* -------------------------------------------- */
  /*  Actions                                      */
  /* -------------------------------------------- */

  static async #onRollAll() {
    await this.rollAll();
    this.render();
  }

  static async #onRerollSection(_event, target) {
    const section = target.dataset.section;
    if (this.draft.locks[section]) return;
    this.draft.setAside = [];
    if (section === "abilities") await this.rollAbilities();
    else if (section === "careers") await this.rollCareers();
    else if (section === "hp") await this.rollHp();
    else if (section === "kit") await this.rollKit();
    else if (section === "spells") await this.#syncSpells({ redraw: true });
    else if (section === "traits") this.draft.traits = await rollTraits();
    else if (section === "name") await this.rollName();
    else if (section === "portrait") await this.rollPortrait();
    this.render();
  }

  static #onLockSection(_event, target) {
    const section = target.dataset.section;
    this.draft.locks[section] = !this.draft.locks[section];
    this.render();
  }

  static async #onRerollCareer(_event, target) {
    if (this.draft.locks.careers) return;
    this.draft.setAside = [];
    await this.rollCareer(Number(target.dataset.index));
    this.render();
  }

  static #onRollNamePart(_event, target) {
    if (this.draft.locks.name) return;
    this.rollNamePart(target.dataset.part === "last" ? "last" : "first");
    this.render();
  }

  static #onPickNamePart(_event, target) {
    if (this.draft.locks.name) return;
    this.#pickName(target.dataset.part === "last" ? "last" : "first");
  }

  /**
   * A searchable pick list, the name parts' and the spellbooks': a filter box, one button per row ({name, id?, tip?}),
   * Close. A click calls `onPick(row)`; true closes the list and redraws the builder. `onHover(row, button)` runs as
   * the pointer enters a button; `tipDirection` places the rows' tooltips.
   */
  async #listPicker({ title, icon, rows, choiceClass = "", tipDirection = null, onPick, onHover = null }) {
    const buttons = rows.map((o) => `<button type="button" class="kn-b-name-choice${choiceClass ? ` ${choiceClass}` : ""}"`
      + `${o.id ? ` data-id="${esc(o.id)}"` : ""} data-name="${esc(o.name)}"${o.tip ? ` data-tooltip-text="${esc(o.tip)}"` : ""}`
      + `${tipDirection ? ` data-tooltip-direction="${tipDirection}"` : ""}>${esc(o.name)}</button>`).join("");
    const dialog = new foundry.applications.api.DialogV2({
      window: { title, icon },
      classes: ["knavery", "kn-b-name-picker"],
      position: { width: 320 },
      content: `<input type="search" class="kn-b-name-filter" placeholder="${esc(L("KNAVERY.Builder.PickFilter"))}"
          aria-label="${esc(L("KNAVERY.Builder.PickFilter"))}" />
        <div class="kn-b-name-list">${buttons}</div>`,
      buttons: [{ action: "close", label: "KNAVERY.Close", default: true }],
    });
    await dialog.render(true);
    const root = dialog.element;
    // A row's tooltip would stay on screen until the pointer next moves: the row it hangs on is gone.
    dialog.addEventListener("close", () => {
      if (game.tooltip.element && root.contains(game.tooltip.element)) game.tooltip.deactivate();
    }, { once: true });
    root.querySelectorAll(".kn-b-name-choice").forEach((b, i) => {
      b.addEventListener("click", async () => {
        if (await onPick(rows[i])) {
          dialog.close();
          this.render();
        }
      });
      if (onHover) b.addEventListener("pointerenter", () => onHover(rows[i], b));
    });
    const filter = root.querySelector(".kn-b-name-filter");
    filter?.addEventListener("input", () => {
      const q = filter.value.trim().toLowerCase();
      root.querySelectorAll(".kn-b-name-choice").forEach((b) => { b.hidden = !!q && !b.dataset.name.toLowerCase().includes(q); });
    });
    filter?.focus();
  }

  /** The pick list (user, 2026-12-22, "use the picker icon"): the table's names, searchable; click one to take it. */
  async #pickName(part) {
    const list = part === "last" ? this.lists.names.last : this.lists.names.first;
    if (!list.length) return;
    await this.#listPicker({
      title: L(part === "last" ? "KNAVERY.Builder.LastName" : "KNAVERY.Builder.FirstName"),
      icon: "fas fa-list",
      rows: list.map((name) => ({ name })),
      onPick: (row) => {
        this.draft.nameParts[part] = row.name;
        this.#joinName();
        return true;
      },
    });
  }

  static #onRemoveArms(_event, target) {
    if (this.draft.locks.kit) return;
    this.#dropArmsAt(Number(target.dataset.index));
    this.render();
  }

  /** A taken kit offer's ×: put back. */
  static #onRemoveTake(_event, target) {
    this.setTake(target.dataset.take, false);
  }

  /** A given row's × (a career's item, a spellbook, rolled gear, Knave 1e's rations): left behind. */
  static #onLeaveItem(_event, target) {
    this.leaveItem(target.dataset.leave);
  }

  /** A name on the Left behind line: back into the kit. */
  static #onPutBack(_event, target) {
    this.putBack(Number(target.dataset.index));
  }

  /** A spellbook row's die: another spell. */
  static async #onRerollSpell(_event, target) {
    if (await this.rerollSpell(Number(target.dataset.index))) this.render();
  }

  /** A spellbook row's ×: an open row. */
  static #onDropSpell(_event, target) {
    if (this.dropSpell(Number(target.dataset.index))) this.render();
  }

  /** A spellbook row's pick icon: the spell list, searchable, each spell's description on hover. */
  static #onPickSpell(_event, target) {
    if (this.draft.locks.spells) return;
    this.#pickSpellDialog(Number(target.dataset.index));
  }

  /**
   * The spell list for row `index` (user, 2026-12-23: "pickers on their item rows", "the spell description on hover"),
   * shaped as the name picker: the spells not held, searchable; one click takes it. A row with no description of its
   * own reads its linked spellbook's on the first hover.
   */
  async #pickSpellDialog(index) {
    const held = new Set(this.#spellsHeld().map((r) => r.id));
    const list = this.lists.spells.filter((o) => !held.has(o.id));
    if (!list.length) return;
    await this.#listPicker({
      title: L("KNAVERY.Builder.SpellPickTitle"),
      icon: "fas fa-book",
      rows: list.map((o) => ({ name: o.name, id: o.id, tip: o.description, spell: o })),
      choiceClass: "kn-b-spell-choice",
      tipDirection: "RIGHT",
      onPick: (row) => this.pickSpell(index, row.id),
      onHover: async ({ spell: o }, b) => {
        if (b.dataset.tooltipText !== undefined) return;
        const doc = o.uuid ? await fromUuid(o.uuid).catch(() => null) : null;
        o.description = shortText(doc?.system?.description);
        b.dataset.tooltipText = o.description;
        if (o.description && b.matches(":hover")) game.tooltip.activate(b, { text: o.description, direction: "RIGHT" });
      },
    });
  }

  /** "Add weapons, armor, or other gear" (user, 2026-12-23): the kit picker, beside the builder. */
  static #onOpenKitPicker() {
    if (this.draft.locks.kit) return;
    if (this.picker?.rendered) { this.picker.bringToFront(); return; }
    this.picker = new KnaveryKitPicker({ builder: this });
    this.picker.render({ force: true, position: besideWindow(this, kitPickerWidth()) });
  }

  static #onRollTrait(_event, target) {
    if (this.draft.locks.traits) return;
    this.rollTrait(target.dataset.trait);
    this.render();
  }

  /**
   * A sample tile picked: that gallery's portrait becomes the knave's (user, 2026-12-22). No
   * render — a render would replace the tile under the pointer, and the double-click that opens
   * the gallery could never land — so the big portrait and the chosen mark are painted in place.
   */
  static #onPickPortrait(_event, target) {
    if (this.draft.locks.portrait) return;
    const pick = this.draft.portraitChoices[Number(target.dataset.index)];
    if (!pick) return;
    this.draft.portrait = { img: pick.img, token: pick.token };
    this.#paintPortrait();
  }

  /** Show the draft's portrait without a render: the big image's src and the tiles' chosen mark. */
  #paintPortrait() {
    const root = this.element;
    const img = root?.querySelector(".kn-b-portrait");
    if (!img) return this.render();
    img.src = this.draft.portrait?.img ?? "";
    root.querySelectorAll(".kn-b-portrait-pick").forEach((b) => {
      b.classList.toggle("kn-b-chosen", b.querySelector("img")?.getAttribute("src") === this.draft.portrait?.img);
    });
  }

  static #onOpenPortraits() {
    this.#openGallery(this.draft.portrait?.img ?? null);
  }

  /** The portrait browser, the sheet's own (user, 2026-12-22): what is picked there lands in the draft. */
  async #openGallery(current) {
    if (this.draft.locks.portrait) return;
    await pickArt({
      current: current ?? this.draft.portrait?.img ?? null,
      title: L("KNAVERY.Builder.Portrait"),
      kind: "person",
      onPick: async (src) => {
        this.draft.portrait = { img: src, token: (await pairedTokenFor(src)) ?? src };
        this.render();
      },
    });
  }

  static #onPointStep(_event, target) {
    const a = this.draft.abilities;
    if (a?.mode !== "points" || this.draft.locks.abilities) return;
    const k = target.dataset.ability;
    const next = (a.base[k] ?? 0) + Number(target.dataset.delta);
    const placed = ABILITIES.reduce((n, key) => n + (a.base[key] ?? 0), 0);
    if (next < 0 || next > CREATION_POINTS || (Number(target.dataset.delta) > 0 && placed >= CREATION_POINTS)) return;
    a.base[k] = next;
    this.#syncSpells().then(() => this.render());
  }

  /**
   * A level row's ability (user, 2026-12-23): on or off, three different a level, a fourth only once one is cleared.
   * INT raised or cleared here adds or drops a spellbook (user, 2026-12-24).
   */
  static #onRaiseToggle(_event, target) {
    const a = this.draft.abilities;
    if (!a || this.draft.locks.abilities) return;
    const row = a.raises[Number(target.dataset.level) - 2];
    const k = target.dataset.ability;
    if (!row || !ABILITIES.includes(k)) return;
    const at = row.indexOf(k);
    if (at >= 0) row.splice(at, 1);
    else if (row.length < LEVEL_UP_ABILITIES) row.push(k);
    else return;
    row.sort((x, y) => ABILITIES.indexOf(x) - ABILITIES.indexOf(y));
    if (k === "INT") this.#syncSpells().then(() => this.render());
    else this.render();
  }

  static async #onCreate() {
    const s = this.draft;
    if (s.abilities?.mode === "points" && ABILITIES.reduce((n, k) => n + (s.abilities.base[k] ?? 0), 0) !== CREATION_POINTS) {
      return ui.notifications.warn("KNAVERY.Builder.PlaceAll", { format: { n: CREATION_POINTS } });
    }
    const short = (s.abilities?.raises ?? []).findIndex((r) => r.length !== LEVEL_UP_ABILITIES);
    if (short >= 0) return ui.notifications.warn("KNAVERY.Builder.PickThree", { format: { level: short + 2 } });
    const lowest = creationAbilities() === "lowest";
    const kit = startingKit();
    const five = takeFiveHp();
    const take5 = five && s.hp.choice === "take5";
    // Every box rides, true or false (an offer shown and ticked, the coins unless unticked).
    const shown = new Set(this.#kitAll().filter((e) => e.take).map((e) => e.take));
    // Knave 1e's kit is given, not offered: its rations ride true unless left behind (user, 2026-12-23).
    const left = new Set(s.left.map((e) => e.code).filter(Boolean));
    const given1e = (k) => kit === "knave1e" && KNAVE_1E_KIT.some((x) => x.key === k);
    const kitTake = Object.fromEntries(KIT_TAKE_KEYS.map((k) => [k,
      k === "coins" ? s.kitTake.coins !== false
        : given1e(k) ? !left.has(`kit1e:${k}`) : shown.has(k) && s.kitTake[k] === true]));
    // What was left behind of each career's items, by place in its list, and of the rolled gear, by row.
    const careerLeave = s.careers.filter(Boolean).map((slot) => {
      const ci = s.careers.indexOf(slot);
      return slot.items.map((x) => x.at).filter((at) => left.has(`career:${ci}:${at}`));
    });
    const gearLeave = s.gear.items.map((_, i) => i).filter((i) => left.has(`gear:${i}`));
    const gearKept = (_, i) => !gearLeave.includes(i);
    const common = {
      level: s.level,
      name: s.name.slice(0, 80),
      abilities: lowest ? null : s.abilities.base,
      rolled: lowest ? { values: s.abilities.base, rolls: s.abilities.rolls, swap: s.abilities.swap } : null,
      weapon: kit === "knave1e" ? s.weapon : null,
      hp: five ? s.hp.choice : null,
    };
    // What a check cannot forge is sent as the thing itself; the rest as table rows and list values,
    // so the duty GM's picksFromRequest can hold every piece against the same lists.
    if (!this.applyTo && !game.user.can("ACTOR_CREATE")) {
      if (!game.users.activeGM) return ui.notifications.warn("KNAVERY.Notify.NoGmForCreation", { localize: true });
      emit("generatePC", {
        mode: "built", ...common,
        build: {
          faces: s.abilities.faces,
          raises: s.abilities.raises,
          hpSteps: take5 ? null : s.hp.steps.map((st) => st.rolled),
          careers: s.careers.filter(Boolean).map((c) => c.value),
          careerLeave,
          arms: s.arms.map((x) => x.name),
          kitTake,
          int: this.finalValues().INT ?? 0,
          spells: this.#spellsHeld().map((r) => r.id),
          gear: s.gearRows.map(({ t, id }) => ({ t, id })),
          gearLeave,
          coins: s.coins,
          traits: s.traits,
          img: s.portrait?.img ?? null,
          token: s.portrait?.token ?? null,
        },
      });
      ui.notifications.info("KNAVERY.Notify.CreationRequested", { localize: true });
      return this.close();
    }
    const picks = {
      name: common.name || null,
      faces: s.abilities.faces,
      raises: s.abilities.raises,
      hpSteps: take5 ? null : s.hp.steps.map((st) => st.rolled),
      careers: usesCareers() ? s.careers.filter(Boolean).map((c) => c.career) : null,
      careerLeave: usesCareers() ? careerLeave : null,
      // An empty list is a choice — the player took none — never a call for random arms.
      arms: usesCareers() ? s.arms.map((x) => x.name) : null,
      kitTake,
      spells: kit === "knave1e" || (s.spells.missing && !this.#spellsHeld().length) ? null : this.#spellsHeld().map((r) => r.item),
      gear: kit === "knave1e" || kit === "careers-1e-gear"
        ? { items: s.gear.items.filter(gearKept), names: s.gear.names.filter(gearKept) } : null,
      coins: s.coins,
      traits: s.traits,
      img: s.portrait?.img ?? null,
      token: s.portrait?.token ?? null,
    };
    if (this.applyTo) {
      const ok = await foundry.applications.api.DialogV2.confirm({
        classes: ["knavery"],
        window: { title: L("KNAVERY.RollCharacter") },
        content: `<p>${esc(F("KNAVERY.Gen.RerollConfirm", { name: this.applyTo.name }))}</p>`,
        rejectClose: false,
      });
      if (!ok) return;
      const built = await buildCharacter({ ...common, picks });
      if (common.name) built.name = common.name;
      await applyBuilt(this.applyTo, built);
      return this.close();
    }
    await this.close();
    return createCharacter({ mode: "random", owner: game.user.id, ...common, picks });
  }
}

/**
 * The kit picker (user, 2026-12-23: "a better menu … it should always keep the player advised as to what slots are
 * being consumed"; the user's picks: a window, the kit's offers only): the builder's Slots and Armor Class boxes, a
 * search, then the groups `pickerData` builds — the GM's recommended offers, the rest of the kit, the ammo a weapon
 * aboard shoots, the weapons and the armor — each row with what it fills and a + (a − once taken). It reads and
 * writes the builder's draft through the builder's own methods, and the builder redraws it on every render.
 */
export class KnaveryKitPicker extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "knavery-kit-picker",
    classes: ["knavery", "kn-b-kit-picker"],
    window: { title: "KNAVERY.Builder.PickTitle", icon: "fas fa-sack", resizable: true },
    position: { width: 480, height: 620 },
    actions: {
      pickAdd: KnaveryKitPicker.#onAdd,
      pickRemove: KnaveryKitPicker.#onRemove,
      pickDone: KnaveryKitPicker.#onDone,
    },
  };

  static PARTS = {
    body: { template: `${SYS_PATH}/templates/apps/kit-picker.html`, scrollable: [".kn-kp-scroll"] },
  };

  constructor({ builder, ...options } = {}) {
    super(options);
    this.builder = builder;
    /** The search box's text, kept across renders. */
    this.query = "";
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const data = this.builder.pickerData();
    const q = this.query.trim().toLowerCase();
    for (const g of data.groups) {
      for (const r of g.rows) r.hidden = !!q && !r.search.includes(q);
      for (const sec of g.sections ?? []) sec.hidden = sec.rows.every((r) => r.hidden);
      g.hidden = g.rows.every((r) => r.hidden);
    }
    return Object.assign(context, data, { query: this.query });
  }

  _onRender(context, options) {
    super._onRender(context, options);
    const root = this.element;
    const filter = root.querySelector(".kn-kp-filter");
    filter?.addEventListener("input", () => {
      this.query = filter.value;
      const q = this.query.trim().toLowerCase();
      const show = (box) => {
        let shown = 0;
        box.querySelectorAll(".kn-kp-row").forEach((r) => {
          r.hidden = !!q && !r.dataset.search.includes(q);
          if (!r.hidden) shown++;
        });
        box.hidden = !shown;
      };
      root.querySelectorAll(".kn-kp-section").forEach(show);
      root.querySelectorAll(".kn-kp-group").forEach(show);
    });
  }

  _onClose(options) {
    super._onClose(options);
    if (this.builder.picker === this) this.builder.picker = null;
  }

  static async #onAdd(_event, target) {
    const { kind, key, name } = target.dataset;
    if (kind === "offer") await this.builder.setTake(key, true);
    else await this.builder.addArms(name);
  }

  static async #onRemove(_event, target) {
    const { kind, key, name } = target.dataset;
    if (kind === "offer") await this.builder.setTake(key, false);
    else await this.builder.removeArms(name);
  }

  static #onDone() {
    this.close();
  }
}

/** The chooser's three ways in (user, 2026-12-22); the blank sheet stays the Game Master's (2026-11-14). */
const CHOOSER_TILES = [
  { action: "roll", icon: "fas fa-dice", label: "KNAVERY.Chooser.Roll", hint: "KNAVERY.Chooser.RollHint" },
  { action: "builder", icon: "fas fa-user-plus", label: "KNAVERY.Chooser.Builder", hint: "KNAVERY.Chooser.BuilderHint" },
  { action: "blank", icon: "fas fa-file-lines", label: "KNAVERY.Chooser.Blank", hint: "KNAVERY.Chooser.BlankHint", gm: true },
];

/**
 * Create Knave's first window (user, 2026-12-22): Roll Everything, the Character Builder, or
 * the GM's blank sheet — and, while the GM's Take 5 rule is on, the Take 5 or Roll choice, which
 * rides into every path. Resolves to { mode, hp } or null.
 */
const chooseCreation = async () => {
  const five = takeFiveHp();
  // The radios say whose offer this is and what it gives (user, 2026-12-22, "how is a player supposed to know").
  const hpRow = five
    ? `<p class="kn-create-hp-offer">${esc(L("KNAVERY.Chooser.HpOffer"))}</p>`
      + `<div class="kn-create-hp-fields" data-tooltip="KNAVERY.Settings.HpTake5Hint">`
      + `<label><input type="radio" name="hp-choice" value="take5" checked /> ${esc(L("KNAVERY.HpTakeFive"))}</label>`
      + `<label><input type="radio" name="hp-choice" value="roll" /> ${esc(L("KNAVERY.HpRollD6"))}</label></div>`
    : "";
  const tiles = CHOOSER_TILES.filter((t) => !t.gm || game.user.isGM);
  return foundry.applications.api.DialogV2.wait({
    window: { title: L("KNAVERY.CreateCharacter"), icon: "fas fa-user-plus" },
    classes: ["knavery", "knavery-create", "knavery-create-chooser"],
    position: { width: 560 },
    content: `<p class="kn-npc-prompt">${esc(L("KNAVERY.Chooser.How"))}</p>${hpRow}`,
    render: (_e, dialog) => {
      for (const { action, hint } of tiles) {
        const button = dialog.element.querySelector(`.form-footer button[data-action="${action}"]`);
        if (!button || button.querySelector(".kn-create-sub")) continue;
        const sub = document.createElement("span");
        sub.className = "kn-create-sub";
        sub.textContent = L(hint);
        button.append(sub);
      }
    },
    buttons: tiles.map(({ action, icon, label }) => ({
      action, label, icon, default: action === "builder",
      callback: (_event, _button, dialog) => ({
        mode: action,
        hp: five && dialog.element.querySelector('input[name="hp-choice"]:checked')?.value === "roll" ? "roll" : five ? "take5" : null,
      }),
    })),
    rejectClose: false,
  });
};

/** The Create Knave button (user, 2026-12-22; "Create Character" before): the chooser, for anyone the Game Master allows. */
export const createCharacterInteractive = async () => {
  if (!game.user.isGM && !game.settings.get(SETTINGS_NS, "allow-player-generate")) {
    return ui.notifications.warn("KNAVERY.Notify.CreationClosed", { localize: true });
  }
  if (!game.user.can("ACTOR_CREATE") && !game.users.activeGM) {
    return ui.notifications.warn("KNAVERY.Notify.NoGmForCreation", { localize: true });
  }
  const choice = await chooseCreation();
  if (!choice || typeof choice !== "object") return;
  if (choice.mode === "builder") return KnaveryCharacterBuilder.open({ hpChoice: choice.hp });
  if (choice.mode === "blank") {
    if (!game.user.isGM) return;
    return createCharacter({ mode: "blank", level: startLevel(), owner: game.user.id });
  }
  // Roll Everything: a whole knave at once, the sheet just opens (user, 2026-12-22). A player
  // without the right asks the duty GM, who rolls every piece: no build, nothing to validate.
  if (!game.user.can("ACTOR_CREATE")) {
    emit("generatePC", { hp: choice.hp });
    return ui.notifications.info("KNAVERY.Notify.CreationRequested", { localize: true });
  }
  return createCharacter({ mode: "random", level: startLevel(), owner: game.user.id, hp: choice.hp });
};

/** Re-roll an existing character in place (title-bar Roll Character): the builder, applied on Create. */
export const regenerateCharacter = async (actor) => {
  if (actor.type !== "character") return ui.notifications.info("KNAVERY.Notify.NpcRollManual", { localize: true });
  return KnaveryCharacterBuilder.open({ applyTo: actor });
};
