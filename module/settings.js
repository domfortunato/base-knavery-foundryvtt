/**
 * World settings, shown through six grouped Configure Settings submenus
 * (ported from Air Bladder's SettingsGroupMenu). Every setting is `config:
 * false`; the order a GM sees is each group's `keys`.
 */
import { ABILITY_MAX, ADVANTAGE_MODES, FIRST_LEVEL_HP, LEVEL_HP_RULES, MAX_LEVEL, RULEBOOK, RULES_PRESETS, SETTINGS_NS, SYS_PATH, TABLES } from "./config.js";
import { currentRules, RULE_KEYS, rulesFor, setting as worldSetting, usesCareers } from "./rules.js";
import { worldTable } from "./keys.js";
import { GALLERIES, galleryOn, setGalleries } from "./art.js";
import { placeAllRails } from "./sheets/tab-rail.js";
import { refreshTokens } from "./token-light.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Recompute every actor's derived data after a setting it reads changes: world actors and
 * the synthetic actors of unlinked tokens. reset() rebuilds from the source first, so Active
 * Effects apply once (prepareData alone would stack them again; review #2).
 */
export const reprepareActors = (filter = () => true) => {
  const seen = new Set();
  const redo = (a) => { if (a && !seen.has(a) && filter(a)) { seen.add(a); a.reset(); } };
  for (const a of game.actors) redo(a);
  for (const scene of game.scenes) for (const t of scene.tokens) if (!t.actorLink) redo(t.actor);
};

/** Traits that live on the Knave page, each behind its Knave 1e switch (user, 2026-11-14). */
export const KNAVE_PAGE_TRAITS = ["alignment", "background"];
/** Knave 2e's own traits: their tables come only from the GM's book. */
const BOOK_TRAITS = ["personality", "mannerism"];
/**
 * Whether a trait shows (and is rolled): the Knave-page ones only while their switch is on;
 * Knave 2e's own traits under careers (2e), or once the world has their table (built or imported).
 */
export const traitShown = (key) => {
  if (BOOK_TRAITS.includes(key)) {
    try { return usesCareers() || !!worldTable(TABLES.traits[key]); } catch { return true; }
  }
  if (!KNAVE_PAGE_TRAITS.includes(key)) return true;
  return worldSetting(`show-${key}`, true) === true;
};

/** Re-render every open actor sheet, so a live toggle takes effect at once. */
export const rerenderActorSheets = () => {
  for (const app of foundry.applications.instances.values()) {
    if (app.document instanceof Actor) app.render();
  }
};

/** Re-render every open actor and item sheet (the Homebrew Rules reach weapons' sheets too). */
const rerenderAllSheets = () => {
  for (const app of foundry.applications.instances.values()) {
    if (app.document instanceof Actor || app.document instanceof Item) app.render();
  }
};

/** Settings of which at most one may be on: ticking one in its window unticks the others (user, 2026-12-13). */
export const EXCLUSIVE = [["dex-ac", "dex-ranged"]];
/** The exclusive settings' labels (KNAVERY.Settings.<label>), for the warning. */
const SETTING_LABELS = { "dex-ac": "DexAc", "dex-ranged": "DexRanged" };

export const SETTING_GROUPS = [
  {
    id: "general",
    title: "KNAVERY.Settings.GroupGeneral",
    button: "KNAVERY.Settings.GroupGeneralButton",
    hint: "KNAVERY.Settings.GroupGeneralHint",
    icon: "fa-solid fa-gears",
    // Players open it too (user, 2026-12-13): theirs lists only their own settings (the thumb rail's side).
    players: true,
    keys: [
      "roll-damage-default", "show-traits", "change-log", "token-light", "welcome-on-start", "rail-side",
    ],
  },
  {
    id: "generation",
    title: "KNAVERY.Settings.GroupGeneration",
    button: "KNAVERY.Settings.GroupGenerationButton",
    hint: "KNAVERY.Settings.GroupGenerationHint",
    icon: "fa-solid fa-user-plus",
    keys: [
      "allow-player-generate", "allow-player-randomization", "allow-player-level-xp",
      // The shipped galleries can be hidden here as on the Toggles page (user, 2026-12-13): one box each (@galleries).
      "#galleries", "custom-portrait-folder", "@galleries",
    ],
  },
  {
    id: "inventory",
    title: "KNAVERY.Settings.GroupInventory",
    button: "KNAVERY.Settings.GroupInventoryButton",
    hint: "KNAVERY.Settings.GroupInventoryHint",
    icon: "fa-solid fa-weight-hanging",
    // A "#name" key is a section heading (its label is Settings.Section.<name> in the language file), not a setting (0.3.0).
    keys: ["allow-player-marketplace", "coins-take-slots", "#hacks", "rations-per-slot", "torches-per-slot"],
  },
  {
    id: "hacks",
    title: "KNAVERY.Settings.GroupHacks",
    button: "KNAVERY.Settings.GroupHacksButton",
    hint: "KNAVERY.Settings.GroupHacksHint",
    icon: "fa-solid fa-flask",
    // The Rules choice heads this window: it sets every rule below to one edition (rules.js).
    preset: true,
    keys: [
      "#creation", "creation-abilities", "starting-kit", "show-alignment", "show-background",
      "#hp", "first-level-hp", "level-hp-rule",
      "#death", "death-rule", "healing-rule",
      "#spells", "spell-rule", "spell-list",
      "#combat", "advantage-mode", "attack-rule", "weapon-breaks-on-1", "defend-roll", "initiative-rule",
      "#money", "price-list", "coins-per-slot",
      "#advancement", "knave1e-xp", "treasure-xp",
    ],
  },
  {
    // The table's own rules (user, 2026-12-13): off unless ticked, in any world, outside RULES_PRESETS. This system's
    // two house rules moved here from Rules as Written with their defaults (the user's answer), so ammo stays on.
    id: "homebrew",
    title: "KNAVERY.Settings.GroupHomebrew",
    button: "KNAVERY.Settings.GroupHomebrewButton",
    hint: "KNAVERY.Settings.GroupHomebrewHint",
    icon: "fa-solid fa-mortar-pestle",
    keys: ["#homebrew2e", "dex-ac", "dex-ranged", "weapon-mods", "failed-career", "crossbow-two-slots", "#house", "hard-mode-wounds", "ranged-ammo", "hp-take-5"],
  },
  {
    id: "rulebook",
    title: "KNAVERY.Settings.GroupRulebook",
    button: "KNAVERY.Settings.GroupRulebookButton",
    hint: "KNAVERY.Settings.GroupRulebookHint",
    icon: "fa-solid fa-book",
    keys: ["rulebook-pdf", "rulebook-for-players", "rulebook-page-offset"],
  },
  {
    // Its own window since 2026-11-15 (user): it was a section of General.
    id: "printing",
    title: "KNAVERY.Settings.GroupPrinting",
    button: "KNAVERY.Settings.GroupPrintingButton",
    hint: "KNAVERY.Settings.GroupPrintingHint",
    icon: "fa-solid fa-print",
    keys: ["print-paper", "print-text-size", "print-career-features", "print-backstory", "print-notes-lines"],
  },
];

/** The rulebook reader, the dashboard and the Settings sidebar listen for this. */
const rulebookChanged = () => Hooks.callAll("knaveryRulebookChanged");

export const registerSettings = () => {
  const reg = (key, data) => game.settings.register(SETTINGS_NS, key, {
    scope: "world", config: false, ...data,
    name: `KNAVERY.Settings.${data.label}`, hint: `KNAVERY.Settings.${data.label}Hint`,
  });

  /* General */
  // Advantage follows the edition (1e p4: 2d20; 2e p7: ±5), so it sits with the Rules (0.3.0).
  reg("advantage-mode", { label: "AdvantageMode", type: String, choices: ADVANTAGE_MODES, default: RULES_PRESETS["1e"]["advantage-mode"] });
  reg("roll-damage-default", { label: "RollDamageDefault", type: Boolean, default: true });
  reg("weapon-breaks-on-1", { label: "WeaponBreaks", type: Boolean, default: true });
  // Players roll to defend (defend.js; user, 2026-12-20), off by default and outside RULES_PRESETS, like the row above:
  // a Defend button under Attack on characters' rails, drawn or taken away at once.
  reg("defend-roll", { label: "DefendRoll", type: Boolean, default: false, onChange: rerenderActorSheets });
  // A house rule of this system (1.0.0, ammo.js), on in every world: a character's ranged shot uses up one of their
  // ammo. Outside RULES_PRESETS, so it never changes which edition a world reads as (rules.js currentRules).
  reg("ranged-ammo", { label: "RangedAmmo", type: Boolean, default: true });
  // Take 5 hit points (user, 2026-12-22): each level — random creation and every level up — gives 5 max HP, or the
  // player's 1d6 roll. Replaces the edition's HP rules while on; outside RULES_PRESETS, like the row above. Open
  // sheets redraw so the Growth page's HP hint follows.
  reg("hp-take-5", { label: "HpTake5", type: Boolean, default: false, onChange: rerenderActorSheets });
  // Homebrew Rules (user, 2026-12-13), off by default: DEX to AC without armor, DEX for ranged attacks (the two exclude
  // each other: EXCLUSIVE below), and weapons' To hit and Damage modifiers. Actors are prepared again (AC) and open
  // sheets redrawn (taglines, the weapon's boxes, the attack rows).
  const homebrewChanged = () => { reprepareActors(); rerenderAllSheets(); };
  reg("dex-ac", { label: "DexAc", type: Boolean, default: false, onChange: homebrewChanged });
  reg("dex-ranged", { label: "DexRanged", type: Boolean, default: false, onChange: homebrewChanged });
  reg("weapon-mods", { label: "WeaponMods", type: Boolean, default: false, onChange: homebrewChanged });
  // Career 2 is a failed career (user, 2026-12-23, an homage to Electric Bastionland), its items weightless on its
  // knave: loads are prepared again and sheets redrawn.
  reg("failed-career", { label: "FailedCareer", type: Boolean, default: false, onChange: homebrewChanged });
  reg("crossbow-two-slots", { label: "CrossbowTwoSlots", type: Boolean, default: false, onChange: homebrewChanged });
  reg("show-traits", { label: "ShowTraits", type: Boolean, default: true, onChange: rerenderActorSheets });
  reg("change-log", { label: "ChangeLog", type: Boolean, default: true });
  // A lit torch, candle or lantern lights its carrier's tokens (token-light.js; user, 2026-12-20), on by default:
  // nothing is stored on a token, so off shows every token as the GM set it, at once, on every client (no duty tab).
  reg("token-light", { label: "TokenLight", type: Boolean, default: true, onChange: () => { reprepareActors(); refreshTokens(); } });
  reg("welcome-on-start", { label: "WelcomeOnStart", type: Boolean, default: true });
  // The side the thumb rail hangs on (user, 2026-12-13): each person's own, left unless they pick right; per user, so it
  // follows them to any browser. In Configure General (user, 2026-12-13), which players open too, seeing only this.
  reg("rail-side", {
    label: "RailSide", type: String, scope: "user", default: "left",
    choices: { left: "KNAVERY.Settings.RailSideLeft", right: "KNAVERY.Settings.RailSideRight" },
    onChange: placeAllRails,
  });
  // Printing (user decision D12, 2026-11-14): the paper, the type size and what the printed sheet carries
  // (print.js). The sheet is one page at every choice here; these never change that.
  reg("print-paper", {
    label: "PrintPaper", type: String, default: "auto",
    choices: { auto: "KNAVERY.Settings.PrintPaperAuto", a4: "KNAVERY.Settings.PrintPaperA4", letter: "KNAVERY.Settings.PrintPaperLetter" },
  });
  reg("print-text-size", {
    label: "PrintTextSize", type: String, default: "9.5pt",
    choices: { "9.5pt": "KNAVERY.Settings.PrintTextSize95", "10pt": "KNAVERY.Settings.PrintTextSize10" },
  });
  reg("print-career-features", { label: "PrintCareerFeatures", type: Boolean, default: true });
  reg("print-backstory", { label: "PrintBackstory", type: Boolean, default: true });
  reg("print-notes-lines", { label: "PrintNotesLines", type: Boolean, default: true });

  /* Character creation */
  reg("allow-player-generate", {
    label: "AllowPlayerGenerate", type: Boolean, default: true,
    onChange: () => { ui.actors?.render(); rerenderActorSheets(); },
  });
  reg("allow-player-randomization", {
    label: "AllowPlayerRandomization", type: Boolean, default: true, onChange: rerenderActorSheets,
  });
  reg("allow-player-level-xp", {
    label: "AllowPlayerLevelXp", type: Boolean, default: true, onChange: rerenderActorSheets,
  });
  // The rules' defaults are Knave 1e's (RULES_PRESETS); an older world was stamped 2e (rules.js).
  const D = RULES_PRESETS["1e"];
  reg("first-level-hp", { label: "FirstLevelHp", type: String, choices: FIRST_LEVEL_HP, default: D["first-level-hp"], onChange: rerenderActorSheets });
  reg("spell-list", {
    label: "SpellList", type: String, default: D["spell-list"],
    choices: { auto: "KNAVERY.Settings.SpellListAuto", "1e": "KNAVERY.Settings.SpellList1e" },
  });
  reg("level-hp-rule", { label: "LevelHpRule", type: String, choices: LEVEL_HP_RULES, default: D["level-hp-rule"], onChange: rerenderActorSheets });
  const levels = Object.fromEntries(Array.from({ length: MAX_LEVEL }, (_, i) => [i + 1, String(i + 1)]));
  // The level every new character starts at, set on the dashboard's Toggles page (character-generator.js startLevel;
  // user, 2026-12-12). The key is the old lowest starting level's, so a world keeps it; the highest is gone.
  reg("min-creation-level", { label: "StartLevel", type: Number, choices: levels, default: 1 });
  // Coins per level for a start above level 1 (user, 2026-12-22): a roll formula, rolled once per
  // level above the first and added to the starting coins, both editions; blank adds nothing.
  // Set beside the starting level on the dashboard's Toggles page (character-generator.js
  // levelCoinsFormula).
  reg("level-coins", { label: "LevelCoins", type: String, default: "" });
  // The most spellbooks a new knave starts with (user, 2026-12-24), beside the starting level on the Toggles page:
  // -1 one for each point of the INT the knave starts with (the default), 0 none, else at most that many
  // (character-generator.js startingSpellCount). Knave 1e's creation gives none whatever this says.
  reg("starting-spellbooks", {
    label: "StartingSpellbooks", type: Number, default: -1,
    // An open Character Builder's rows follow at once, a player's too.
    onChange: () => { for (const app of foundry.applications.instances.values()) app.followSpellLimit?.(); },
    choices: {
      "-1": "KNAVERY.Dashboard.SpellbooksPerInt", 0: "KNAVERY.Dashboard.SpellbooksNone",
      ...Object.fromEntries(Array.from({ length: ABILITY_MAX }, (_, i) => [i + 1, String(i + 1)])),
    },
  });
  reg("custom-portrait-folder", {
    label: "CustomPortraitFolder", type: String, filePicker: "folder", default: "knavery-portraits",
  });

  /* Inventory */
  reg("allow-player-marketplace", {
    label: "AllowPlayerMarketplace", type: Boolean, default: true, onChange: rerenderActorSheets,
  });
  // Settings every actor's slots read (coins taking slots, coins per slot, rations, torches): recompute every
  // actor before redrawing.
  const allActors = () => { reprepareActors(); rerenderActorSheets(); };
  reg("coins-take-slots", { label: "CoinsTakeSlots", type: Boolean, default: true, onChange: allActors });
  // Both books count a day's rations as one slot; a GM may bundle them (user, 2026-11-14). Torches
  // likewise (user, 2026-11-14: Inventory's Hacks; candles and arrows keep the books' own bundles).
  reg("rations-per-slot", { label: "RationsPerSlot", type: Number, default: 1, range: { min: 1, max: 10, step: 1 }, onChange: allActors });
  reg("torches-per-slot", { label: "TorchesPerSlot", type: Number, default: 1, range: { min: 1, max: 5, step: 1 }, onChange: allActors });

  /* Rules */
  const choices = (prefix, keys) => Object.fromEntries(keys.map((k) => [k, `KNAVERY.Settings.${prefix}.${k}`]));
  const characters = () => { reprepareActors((a) => a.type === "character"); rerenderActorSheets(); };
  reg("creation-abilities", {
    label: "CreationAbilities", type: String, choices: choices("CreationAbilitiesChoice", ["lowest", "points"]),
    default: D["creation-abilities"],
  });
  reg("starting-kit", {
    label: "StartingKit", type: String, choices: choices("StartingKitChoice", ["knave1e", "careers", "careers-1e-gear"]),
    default: D["starting-kit"], onChange: rerenderActorSheets,
  });
  reg("death-rule", {
    label: "DeathRule", type: String, choices: choices("DeathRuleChoice", ["knave1e", "wounds"]),
    default: D["death-rule"], onChange: characters,
  });
  reg("healing-rule", {
    label: "HealingRule", type: String, choices: choices("HealingRuleChoice", ["knave1e", "knave2e"]), default: D["healing-rule"],
  });
  reg("spell-rule", {
    label: "SpellRule", type: String, choices: choices("SpellRuleChoice", ["book-per-day", "int-per-day"]),
    // A character's daily cap (system.spellCap) is derived data: recompute every character before redrawing.
    default: D["spell-rule"], onChange: characters,
  });
  // Retired in 0.2.0 (now starting-kit "careers-1e-gear"); kept registered so the stamp can read it.
  reg("knave1e-starting-gear", { label: "Knave1eStartingGear", type: Boolean, default: false });
  reg("show-alignment", { label: "Knave1eAlignment", type: Boolean, default: D["show-alignment"], onChange: rerenderActorSheets });
  reg("show-background", { label: "Knave1eBackground", type: Boolean, default: D["show-background"], onChange: rerenderActorSheets });
  // Knave 1e rules, one switch each (data-models.js levelLadder, level-up.js, initiative.js).
  reg("knave1e-xp", {
    label: "Knave1eXp", type: Boolean, default: D["knave1e-xp"],
    // The XP ladder is derived data: recompute every character before redrawing.
    onChange: characters,
  });
  // XP for treasure brought back (treasure.js): Knave 2e p12, or Knave 1e's designer's note.
  reg("treasure-xp", {
    label: "TreasureXp", type: String, choices: choices("TreasureXpChoice", ["off", "gold", "coin"]),
    default: D["treasure-xp"], onChange: () => foundry.applications.instances.get("knavery-gm-dashboard")?.render({ parts: ["xp"] }),
  });
  // Initiative by side, each edition's way, or Foundry's own (initiative.js, combat-tracker.js; 0.3.0).
  reg("initiative-rule", {
    label: "InitiativeRule", type: String, choices: choices("InitiativeChoice", ["1e-d6", "2e-leaders", "individual"]),
    default: D["initiative-rule"], onChange: () => ui.combat?.render(),
  });
  reg("hard-mode-wounds", { label: "HardModeWounds", type: Boolean, default: false });
  // Knave 1e's attacks, prices and coin slots (p2-p4); 2e's under the 2e preset.
  reg("attack-rule", {
    label: "AttackRule", type: String, choices: choices("AttackRuleChoice", ["knave1e", "knave2e"]),
    default: D["attack-rule"], onChange: rerenderActorSheets,
  });
  reg("price-list", {
    label: "PriceList", type: String, choices: choices("PriceListChoice", ["knave1e", "knave2e"]),
    default: D["price-list"], onChange: rerenderActorSheets,
  });
  reg("coins-per-slot", {
    label: "CoinsPerSlot", type: String, choices: choices("CoinsPerSlotChoice", ["100", "500"]),
    default: D["coins-per-slot"], onChange: allActors,
  });

  /* Rulebook: the GM's own PDF (module/rulebook.js). Only a path is stored. */
  reg("rulebook-pdf", { label: "RulebookPdf", type: String, filePicker: "text", default: "", onChange: rulebookChanged });
  reg("rulebook-for-players", { label: "RulebookForPlayers", type: Boolean, default: false, onChange: rulebookChanged });
  reg("rulebook-page-offset", {
    label: "RulebookPageOffset", type: Number, default: RULEBOOK.pageOffset, range: { min: 0, max: 20, step: 1 },
  });

  /* Hidden state: no row in any window, so no label or hint. */
  const hidden = (key, type, def) => game.settings.register(SETTINGS_NS, key, { scope: "world", config: false, type, default: def });
  hidden("market-hidden-aisles", Array, []);
  // The 1e price list's own; its services and property (p3) ship hidden: the GM shows them (user, 2026-11-14).
  hidden("market-hidden-aisles-1e", Array, ["Lodging & Meals", "Buildings"]);
  hidden("custom-portrait-list", Array, []);
  // Which portrait galleries are on ({id: false} switches one off) and where random portraits come
  // from ("any" or a gallery id): the dashboard's Toggles page (art.js GALLERIES; user, 2026-11-14).
  hidden("portrait-galleries", Object, {});
  hidden("random-portrait-source", String, "any");
  // The Party folder made once per world, and the characters raised from Limited to Observer once (party.js).
  hidden("party-folder-made", Boolean, false);
  hidden("pc-observer-stamped", Boolean, false);
  // Which edition this world was stamped with at its first GM login on 0.2.0 or later (rules.js stampRules).
  hidden("rules-stamp", String, "");
  // The rule keys this world has been given a value for (rules.js topUpRules).
  hidden("rules-keys", Array, []);
  // The bestiary's natural attacks' item ids, stored by the duty GM at login (natural.js stampNaturalAttacks).
  hidden("natural-attacks", Array, []);
  // The world's Weapons folder made once, by the duty GM at login (weapons.js stampWorldWeapons; user, 2026-12-23).
  hidden("weapons-folder-made", Boolean, false);
  // Retired: the system version the welcome window last opened for. Nothing writes or reads it
  // since the welcome opens at every GM login (welcome.js); it stays registered because old
  // worlds have it stored, and rules.js AUTOMATIC_KEYS ignores it in isExistingWorld.
  hidden("welcome-shown-version", String, "");

  registerSettingMenus(SETTINGS_NS, SETTING_GROUPS);
};

/* -------------------------------------------- */
/*  Grouped settings submenu                     */
/* -------------------------------------------- */

/** The prefix of Configure Creation's gallery boxes (not settings of their own: art.js setGalleries writes them). */
const GALLERY_FIELD = "knavery-gallery.";

/** Whether a player may see and change `key` in a group window: only a user-scope setting, their own (never a heading,
 *  the galleries or a world setting). */
const mayChange = (ns, key) => !key.startsWith("#") && !key.startsWith("@") && game.settings.settings.get(`${ns}.${key}`)?.scope === "user";

export class SettingsGroupMenu extends HandlebarsApplicationMixin(ApplicationV2) {
  static GROUP = null;
  static NAMESPACE = null;

  static DEFAULT_OPTIONS = {
    tag: "form",
    // `knavery` too, so every system window's shared rules apply (a lone checkbox on its label's line).
    classes: ["knavery", "knavery-settings-menu"],
    window: { contentClasses: ["standard-form"], title: "", icon: "fa-solid fa-gears" },
    position: { width: 600, height: "auto" },
    form: { closeOnSubmit: true, handler: SettingsGroupMenu.#onSubmit },
    actions: { resetDefaults: SettingsGroupMenu.#onResetDefaults, guide: SettingsGroupMenu.#onGuide },
  };

  static PARTS = {
    // The rows scroll under the pinned footer (css .knavery-settings-rows); core keeps their scroll position.
    body: { template: `${SYS_PATH}/templates/apps/settings-group.html`, scrollable: [""] },
    footer: { template: "templates/generic/form-footer.hbs" },
  };

  async _prepareContext() {
    const ns = this.constructor.NAMESPACE;
    const fields = foundry.data.fields;
    const entries = [];
    // A player (General only, `players`) sees and saves only their own settings, never the world's.
    for (const key of this.constructor.GROUP.keys) {
      if (!game.user.isGM && !mayChange(ns, key)) continue;
      if (key.startsWith("#")) {
        const hint = `KNAVERY.Settings.SectionHint.${key.slice(1)}`;
        entries.push({ key, heading: game.i18n.localize(`KNAVERY.Settings.Section.${key.slice(1)}`), hint: game.i18n.has(hint) ? game.i18n.localize(hint) : "" });
        continue;
      }
      // One box per portrait gallery, over the same stored switches as the Toggles page (art.js setGalleries).
      if (key === "@galleries") {
        for (const g of GALLERIES) {
          const field = new fields.BooleanField({ initial: true });
          Object.assign(field, { name: `${GALLERY_FIELD}${g.id}`, label: game.i18n.localize(g.label), hint: "" });
          entries.push({ key: field.name, field, value: galleryOn(g.id) });
        }
        continue;
      }
      const id = `${ns}.${key}`;
      const setting = game.settings.settings.get(id);
      if (!setting) continue;
      let field;
      let input;
      if (setting.type instanceof fields.DataField) field = setting.type;
      else if (setting.type === Boolean) field = new fields.BooleanField({ initial: setting.default ?? false });
      else if (setting.type === Number) {
        const { min, max, step } = setting.range ?? {};
        field = new fields.NumberField({ required: true, choices: setting.choices, initial: setting.default, min, max, step });
      } else if (setting.filePicker) {
        // A path setting gets core's file picker (with its Browse and Upload),
        // as the main settings window gives one; `filePicker` is its type.
        field = new fields.StringField({ required: true, blank: true });
        input = (_field, config) => foundry.applications.elements.HTMLFilePickerElement.create({
          ...config, type: setting.filePicker,
        });
      } else field = new fields.StringField({ required: true, choices: setting.choices });
      field.name = id;
      field.label ||= game.i18n.localize(setting.name ?? "");
      // A hint only where the language file has one: a row whose label and choices say it all has none.
      field.hint ||= setting.hint && game.i18n.has(setting.hint) ? game.i18n.localize(setting.hint) : "";
      entries.push({ key, field, input, value: game.settings.get(ns, key) });
    }
    const group = this.constructor.GROUP;
    const preset = group.preset ? {
      field: Object.assign(new fields.StringField({
        required: true,
        choices: { "1e": "KNAVERY.Settings.Rules1e", "2e": "KNAVERY.Settings.Rules2e", custom: "KNAVERY.Settings.RulesCustom" },
      }), { name: "knavery-rules", label: game.i18n.localize("KNAVERY.Settings.Rules"), hint: game.i18n.localize("KNAVERY.Settings.RulesHint") }),
      value: currentRules(),
    } : null;
    return {
      entries,
      preset,
      // A player's General window says it holds their own choices only.
      playerHint: game.user.isGM || !group.players ? "" : game.i18n.localize("KNAVERY.Settings.GroupGeneralHintPlayer"),
      rootId: this.id,
      buttons: [
        { type: "button", action: "guide", icon: "fa-solid fa-book-open-reader", label: "KNAVERY.Welcome.OpenGuide" },
        { type: "button", action: "resetDefaults", icon: "fa-solid fa-arrow-rotate-left", label: "SETTINGS.Reset" },
        { type: "submit", icon: "fa-solid fa-floppy-disk", label: "SETTINGS.Save" },
      ],
    };
  }

  /** The Rules window: the edition choice sets the rows; changing a row shows which edition they match. */
  _onRender(context, options) {
    super._onRender?.(context, options);
    // The Homebrew Rules' DEX pair: ticking one unticks the other.
    for (const group of EXCLUSIVE) {
      const boxes = group.map((k) => this.element.querySelector(`input[type="checkbox"][name="${this.constructor.NAMESPACE}.${k}"]`));
      for (const box of boxes) {
        box?.addEventListener("change", () => {
          if (!box.checked) return;
          for (const other of boxes) if (other && other !== box && other.checked) other.checked = false;
        });
      }
    }
    const select = this.element.querySelector('select[name="knavery-rules"]');
    if (!select) return;
    const ns = this.constructor.NAMESPACE;
    const keys = RULE_KEYS;
    const input = (k) => this.element.querySelector(`[name="${ns}.${k}"]`);
    const read = (el) => (el.type === "checkbox" ? el.checked : el.value);
    select.addEventListener("change", () => {
      const preset = RULES_PRESETS[select.value];
      if (!preset) return;
      for (const k of keys) {
        const el = input(k);
        if (!el) continue;
        if (el.type === "checkbox") el.checked = preset[k];
        else el.value = preset[k];
      }
    });
    for (const k of keys) {
      input(k)?.addEventListener("change", () => {
        select.value = rulesFor(Object.fromEntries(keys.map((key) => [key, input(key) ? read(input(key)) : game.settings.get(ns, key)])));
      });
    }
  }

  /** The Guide's page for this window (welcome.js openGuide; the Guide's titles are fixed). */
  static async #onGuide() {
    const page = {
      hacks: "Rules: Knave, Knave 2e or a Mix (GM)", homebrew: "Rules: Knave, Knave 2e or a Mix (GM)", rulebook: "Your Rulebook and the Tables (GM)",
    }[this.constructor.GROUP.id]
      ?? "Settings (GM)";
    (await import("./welcome.js")).openGuide(page);
  }

  static async #onResetDefaults() {
    const ns = this.constructor.NAMESPACE;
    for (const key of this.constructor.GROUP.keys) {
      const id = `${ns}.${key}`;
      const setting = game.settings.settings.get(id);
      const input = this.form.elements[id];
      if (!setting || !input || input.disabled) continue;
      if (input.type === "checkbox") input.checked = setting.default;
      else input.value = setting.default;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
    // Every gallery shows by default.
    for (const input of this.form.querySelectorAll(`input[name^="${GALLERY_FIELD}"]`)) {
      input.checked = true;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
    ui.notifications.info("SETTINGS.ResetInfo", { localize: true });
  }

  static async #onSubmit(_event, _form, formData) {
    let reload = false;
    // Never two of an exclusive group on at once (the boxes see to it; a forged form keeps the first and warns).
    const ns = this.constructor.NAMESPACE;
    for (const group of EXCLUSIVE) {
      const on = group.filter((k) => formData.object[`${ns}.${k}`] === true);
      if (on.length < 2) continue;
      for (const k of on.slice(1)) formData.object[`${ns}.${k}`] = false;
      ui.notifications.warn("KNAVERY.Settings.ExclusiveKept", {
        format: { kept: game.i18n.localize(`KNAVERY.Settings.${SETTING_LABELS[on[0]]}`) },
      });
    }
    const galleries = Object.fromEntries(Object.entries(formData.object)
      .filter(([id]) => id.startsWith(GALLERY_FIELD)).map(([id, on]) => [id.slice(GALLERY_FIELD.length), !!on]));
    if (Object.keys(galleries).length) await setGalleries(galleries);
    for (const [id, value] of Object.entries(formData.object)) {
      const setting = game.settings.settings.get(id);
      if (!setting) continue;
      // A player's form changes only their own settings, whatever it sends.
      if (!game.user.isGM && setting.scope !== "user") continue;
      const prior = game.settings.get(setting.namespace, setting.key);
      if (prior === value) continue;
      try {
        await game.settings.set(setting.namespace, setting.key, value);
      } catch (error) {
        ui.notifications.error(error);
      }
      reload ||= setting.requiresReload;
    }
    if (reload) await foundry.applications.settings.SettingsConfig.reloadConfirm({ world: true });
  }
}

const makeGroupMenu = (namespace, group) => class extends SettingsGroupMenu {
  static GROUP = group;
  static NAMESPACE = namespace;
  static DEFAULT_OPTIONS = {
    id: `knavery-settings-${group.id}`,
    window: { title: group.title, icon: group.icon },
  };
};

const registerSettingMenus = (namespace, groups) => {
  for (const group of groups) {
    game.settings.registerMenu(namespace, group.id, {
      name: group.title,
      label: group.button,
      hint: group.hint,
      icon: group.icon,
      type: makeGroupMenu(namespace, group),
      restricted: !group.players,
    });
  }
};
