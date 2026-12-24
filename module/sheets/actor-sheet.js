/**
 * The actor sheet — one ApplicationV2 class for characters and NPCs. Its pages
 * are turned from a thumb-tab rail hung off the window's edge (tab-rail.js): the
 * Knave page carries the head (portrait, name, careers, level, coins) over the
 * six abilities, the vitals (AC, HP and wounds as bars, Rest, Heal Wound, Die of
 * Fate) and the attacks; then Inventory, Growth and Description. The frame
 * carries Roll Character, the Char Gen Mode toggle, the Level Up arrow, Pop Out
 * and Print.
 */
import {
  ABILITIES, BACKSTORY_WORDS, FLAG_SCOPE, LEVEL_UP_ABILITIES, NPC_ROLES, SETTINGS_NS, STARTING_COINS, SYS_PATH, TABLES,
} from "../config.js";
import { canShareSlot, sharedSlotOf, slotGroups, slotsForItem } from "../documents/actor.js";
import { levelLadder } from "../data-models.js";
import { mayEditAbilities, mayEditCareers, mayEditLevelXp, mayEditTransport, mayUseCharGen } from "../edit-gates.js";
import { KNAVE_PAGE_TRAITS, traitShown } from "../settings.js";
import {
  abilityHint, defendRolls, dexRanged, failedCareer, healingRule, sharesSmallItems, usesCareers, usesQuality, usesWounds,
} from "../rules.js";
import { canRepair, repairAny, repairCost, repairsByQuality } from "../quality.js";
import { canSell, isEmptied, sellItem } from "../treasure.js";
import {
  attackRow, castSpell, itemTags, openAttack, postItemCard, rollAttack, rollCheck, rollDamage, rollDieOfFate, rollMorale,
} from "../rolls.js";
import { askShowPortrait, mayShowPortrait, pickArt, randomPortraitPair, setActorArt } from "../art.js";
import { drawFrom, pickFrom } from "../compendium.js";
import {
  addCareer, chooseCareer, drawCareerExcept, pickCareerItem, postGenerationCard,
  removeCareer, replaceCareer, rollFullName, rollTraits,
} from "../character-generator.js";
import { regenerateCharacter } from "../character-builder.js";
import { abilityBudget, hpRuleHint, openLevelUp, rollHpForLevel, spreadReachable } from "../level-up.js";
import { canOfferItem, offerFromDrop, promptOfferTarget } from "../item-offer.js";
import { canDropItem, dropItem } from "../dropped.js";
import { openMarketplace, playerMarketClosed } from "../marketplace.js";
import { printActorSheet } from "../print.js";
import { openDefend } from "../defend.js";
import { placeRail, placeRailSoon } from "./tab-rail.js";
import { careerOfItem, careersInOrder, failedCareerOf, isFailedCareerItem, weaponMod } from "../homebrew.js";
import { enrichForSheet } from "../clean-html.js";
import { givesLight, isLight } from "../token-light.js";
import { lightItem, lightTip, putOutLight } from "../lights.js";
import { blessingCount, blessingOn, hasBlessing, setBlessing } from "../relics.js";
import { isCarrier, isTransport, mayLetGo, requestLeadOut, requestLetGo, withYou } from "../transport.js";
import { F, L, listOf, P } from "../i18n.js";
import { playerNamesOf } from "../players.js";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/**
 * Form inputs render the STORED value: the form submits whole on every change,
 * so an input showing an Active-Effect-modified value would write it back to
 * source, and a career's "+2 max HP" would compound on every edit. Where an
 * effect changes a field, its input is marked and its tooltip gives the value
 * in play. Returns the attribute string for the input ("" when unmodified).
 */
const effectAttrs = (actor, path) => {
  const live = foundry.utils.getProperty(actor.system, path);
  const stored = foundry.utils.getProperty(actor._source.system, path);
  if (live === stored || live === undefined) return "";
  const tip = foundry.utils.escapeHTML(F("KNAVERY.EffectModified", { value: live }));
  return ` data-kn-modified data-tooltip-text="${tip}"`;
};

/**
 * The pages, by id, each with its label and its icon on the rail (parts/tab-rail.html),
 * and the set each actor type shows. Both types open on `knave`: a character's
 * Knave page, an NPC's creature page under a different label and icon.
 */
const TABS = {
  knave: { label: "KNAVERY.Tab.Knave", icon: "fa-solid fa-mask" },
  inventory: { label: "KNAVERY.Tab.Inventory", icon: "fa-solid fa-sack" },
  growth: { label: "KNAVERY.Tab.Growth", icon: "fa-solid fa-seedling" },
  description: { label: "KNAVERY.Tab.Description", icon: "fa-solid fa-feather" },
};
const NPC_KNAVE_TAB = { label: "KNAVERY.Tab.Npc", icon: "fa-solid fa-dragon" };
/** An animal's or vehicle's first page (transport.js): no creature, a carrier. */
const TRANSPORT_KNAVE_TAB = { label: "KNAVERY.Role.transport", icon: "fa-solid fa-horse" };
const TAB_IDS = {
  character: ["knave", "inventory", "growth", "description"],
  npc: ["knave", "inventory", "description"],
};

/** Guard: the sheet must be editable by this user. */
const owned = (fn) => function (event, target) {
  if (!this.isEditable) {
    ui.notifications.warn("KNAVERY.Notify.NotEditable", { format: { name: this.document.name } });
    return undefined;
  }
  return fn.call(this, event, target);
};

/**
 * The `acOverride` to write when the AC is set to `next` by the shield's − and + (Pumpkin Coach's armorOverrideFor):
 * the number, never below 0, or null when it lands on what the armor gives (`acDerived`), so the AC goes back to
 * automatic; undefined when the write would change nothing.
 * @param {number} next
 * @param {{acDerived?: number, acOverride?: number|null}} system
 * @returns {number|null|undefined}
 */
export const acOverrideFor = (next, { acDerived = 0, acOverride = null } = {}) => {
  const n = Math.max(0, Math.trunc(Number(next)) || 0);
  const write = n === (Number(acDerived) || 0) ? null : n;
  return write === (acOverride ?? null) ? undefined : write;
};

/**
 * One step at a time for each document, each reading the document in its own turn (Pumpkin Coach's armorQueue), so
 * quick clicks on a stepper all count: AC, HP, wounds, a stack's + and −, a feature's track (review #4).
 */
const stepJobs = new Map();
const stepQueue = (doc, job) => {
  const key = doc.uuid;
  const run = (stepJobs.get(key) ?? Promise.resolve()).then(job, job);
  const clear = () => { if (stepJobs.get(key) === run) stepJobs.delete(key); };
  stepJobs.set(key, run);
  run.then(clear, clear);
  return run;
};
const acQueue = stepQueue;

/** The writes that take `item` out of its shared slot `list`, and the last item left with it. */
const leaveSlot = (item, list) => {
  const rest = list.filter((m) => m !== item);
  const updates = [{ _id: item.id, "system.slotGroup": "" }];
  if (rest.length === 1) updates.push({ _id: rest[0].id, "system.slotGroup": "" });
  return updates;
};

/** Guard: careers change only while this user may (players: level 1, Char Gen Mode). */
const careerGate = (fn) => function (event, target) {
  if (!mayEditCareers(this.actor)) {
    ui.notifications.warn("KNAVERY.Notify.CareersLocked", { localize: true });
    return undefined;
  }
  return fn.call(this, event, target);
};

/**
 * The Inventory row's badge (user, 2026-11-14): weapons, armor, spellbooks and scrolls by
 * their type; magic items, relics and potions by their kind. Magic gear keeps its own icon,
 * drawn glowing. An ordinary item gets an empty chit, so the names line up.
 */
const TYPE_BADGES = {
  weapon: { icon: "fa-sword", tip: "KNAVERY.Badge.weapon" },
  armor: { icon: "fa-shield", tip: "KNAVERY.Badge.armor" },
  spellbook: { icon: "fa-book-sparkles", tip: "KNAVERY.Badge.spellbook", special: true },
  scroll: { icon: "fa-scroll", tip: "KNAVERY.Badge.scroll", special: true },
};
const KIND_BADGES = {
  magic: { icon: "fa-sparkles", tip: "KNAVERY.Badge.magic" },
  relic: { icon: "fa-ankh", tip: "KNAVERY.Badge.relic" },
  potion: { icon: "fa-flask-round-potion", tip: "KNAVERY.Badge.potion" },
};
const itemBadge = (item) => {
  const kind = item.system.kind ?? "ordinary";
  const typed = TYPE_BADGES[item.type === "spellbook" && item.system.scroll ? "scroll" : item.type];
  if (typed && kind !== "ordinary") {
    return { icon: typed.icon, cls: `special glow kind-${kind}`, tip: game.i18n.format("KNAVERY.Badge.Kinded", { kind: L(`KNAVERY.ItemKind.${kind}`), what: L(typed.tip) }) };
  }
  if (typed) return { icon: typed.icon, cls: typed.special ? "special" : "plain", tip: L(typed.tip) };
  const kinded = KIND_BADGES[kind];
  if (kinded) return { icon: kinded.icon, cls: `special kind-${kind}`, tip: L(kinded.tip) };
  return null;
};

/**
 * Guard: rolls are the owner's (and the GM's). Players can read each other's characters (Observer, user 2026-12-12),
 * and a roll from someone else's sheet would speak as that character.
 */
const ownerRoll = (fn) => function (event, target) {
  if (!this.actor.isOwner) return undefined;
  return fn.call(this, event, target);
};
/** The roll buttons that stay live on a sheet its owner cannot edit (a locked one), but not for a reader. */
const ROLL_ACTIONS = new Set(["attack", "defend", "dieOfFate", "rollAbility", "rollMorale"]);

/** Guard: Char Gen Mode must be allowed for this user. */
const mayRandomize = (fn) => function (event, target) {
  if (!this._mayRandomize()) {
    ui.notifications.warn("KNAVERY.Notify.RandomizationDisabled", { localize: true });
    return undefined;
  }
  return fn.call(this, event, target);
};

/**
 * An NPC's Employer / Belongs to choices: the player characters and the one already chosen. A chosen knave since
 * deleted stays a choice, so a GM's edit elsewhere on the sheet does not clear the link (review #4).
 */
const employerChoices = (actor) => {
  const chosen = actor._source.system.employer;
  const list = game.actors.filter((a) => a.type === "character" && (a.hasPlayerOwner || a.id === chosen))
    .map((a) => ({ id: a.id, name: a.name, selected: a.id === chosen }));
  if (chosen && !game.actors.has(chosen)) list.push({ id: chosen, name: L("KNAVERY.Npc.GoneKnave"), selected: true });
  return list;
};

/**
 * A character sheet's width at Foundry's default text size. 476px since 2026-12-23 (440 before; the user's pick): the
 * extra width goes to the abilities column, where the taglines then break cleanly between their items.
 */
const CHARACTER_SHEET_WIDTH = 476;
/**
 * The height a character's sheet opens at before it fits the Knave page (`#fitKnavePage`): tall enough for that page
 * and no more; the longer pages scroll (user, 2026-11-14).
 */
const CHARACTER_SHEET_HEIGHT = 660;
/** An NPC sheet's opening size at the default text size (its attacks column keeps it wider). */
const NPC_SHEET_SIZE = { width: 640, height: 780 };
/**
 * The sheets grow with Foundry's text size (user, 2026-12-24, "Grow with text size", after Defend was cut off a step or
 * two up): core sets the page's root from each user's Font Scale (16px by default), and a sheet's size is read at open
 * in those units, 29.75rem for a character's, so a larger text keeps the proportions the default has. The stylesheet
 * sizes the character sheet's head and vitals columns in rem to match.
 */
const textScale = () => (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) / 16;
/** How long a new sheet keeps growing to its Knave page after the first fit (`#fitKnavePage`), in milliseconds. */
const FIT_FOLLOW_MS = 3000;

export class KnaveryActorSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["knavery", "sheet", "actor", "knavery-railed"],
    position: { ...NPC_SHEET_SIZE },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      rollActor: owned(mayRandomize(KnaveryActorSheet.#onRollActor)),
      toggleGeneration: owned(mayRandomize(KnaveryActorSheet.#onToggleGeneration)),
      printSheet: KnaveryActorSheet.#onPrint,
      editPortrait: owned(KnaveryActorSheet.#onEditPortrait),
      rollPortrait: owned(mayRandomize(KnaveryActorSheet.#onRollPortrait)),
      // The GM's or the owner's, whether or not the sheet is editable (a compendium's, a locked one): art.js checks.
      showPortrait: KnaveryActorSheet.#onShowPortrait,
      // The rail's lit-light marker: to the Inventory page, where the light's lit toggle is.
      showLights() { this.changeTab("inventory", "primary"); },
      rollName: owned(mayRandomize(KnaveryActorSheet.#onRollName)),
      pickName: owned(mayRandomize(KnaveryActorSheet.#onPickName)),
      rollTrait: owned(mayRandomize(KnaveryActorSheet.#onRollTrait)),
      pickTrait: owned(mayRandomize(KnaveryActorSheet.#onPickTrait)),
      rollCareer: owned(mayRandomize(careerGate(KnaveryActorSheet.#onRollCareer))),
      pickCareer: owned(mayRandomize(careerGate(KnaveryActorSheet.#onPickCareer))),
      changeCareer: owned(careerGate(KnaveryActorSheet.#onChangeCareer)),
      removeCareer: owned(careerGate(KnaveryActorSheet.#onRemoveCareer)),
      rollAllTraits: owned(mayRandomize(KnaveryActorSheet.#onRollAllTraits)),
      rollHp: owned(mayRandomize(KnaveryActorSheet.#onRollHp)),
      rollCoins: owned(mayRandomize(KnaveryActorSheet.#onRollCoins)),
      openCareer: KnaveryActorSheet.#onOpenCareer,
      rollAbility: ownerRoll(KnaveryActorSheet.#onRollAbility),
      rollMorale: ownerRoll(KnaveryActorSheet.#onRollMorale),
      attack: ownerRoll(KnaveryActorSheet.#onAttack),
      // The rail's Defend (defend.js; user, 2026-12-20): a character's owner or the GM, while the GM's switch is on.
      defend: ownerRoll(KnaveryActorSheet.#onDefend),
      rollWeaponDamage: ownerRoll(KnaveryActorSheet.#onRollWeaponDamage),
      castSpell: owned(KnaveryActorSheet.#onCastSpell),
      dieOfFate: ownerRoll(KnaveryActorSheet.#onDieOfFate),
      rest: owned(KnaveryActorSheet.#onRest),
      healWound: owned(KnaveryActorSheet.#onHealWound),
      addWound: owned(KnaveryActorSheet.#onAddWound),
      hpUp: owned(KnaveryActorSheet.#onHpStep),
      hpDown: owned(KnaveryActorSheet.#onHpStep),
      levelUp: owned(KnaveryActorSheet.#onLevelUp),
      acReset: owned(KnaveryActorSheet.#onAcReset),
      acUp: owned(KnaveryActorSheet.#onAcStep),
      acDown: owned(KnaveryActorSheet.#onAcStep),
      itemCreate: owned(KnaveryActorSheet.#onItemCreate),
      itemEdit: KnaveryActorSheet.#onItemEdit,
      itemDelete: owned(KnaveryActorSheet.#onItemDelete),
      itemToggleEquipped: owned(KnaveryActorSheet.#onItemToggleEquipped),
      itemToggleLit: owned(KnaveryActorSheet.#onItemToggleLit),
      itemToggleBlessing: owned(KnaveryActorSheet.#onItemToggleBlessing),
      itemShareSlot: owned(KnaveryActorSheet.#onItemShareSlot),
      itemAddQty: owned(KnaveryActorSheet.#onItemAddQty),
      itemRemoveQty: owned(KnaveryActorSheet.#onItemRemoveQty),
      itemDescription: KnaveryActorSheet.#onItemDescription,
      // The owner's or the GM's, on a sheet they cannot edit too (a link, never disabled); a reader gets no link.
      itemShowChat: ownerRoll(KnaveryActorSheet.#onItemShowChat),
      itemGive: owned(KnaveryActorSheet.#onItemGive),
      itemDrop: owned(KnaveryActorSheet.#onItemDrop),
      // An animal or vehicle on a character's sheet, to its own sheet (transport.js): the owner's or the GM's.
      itemLeadOut: owned(KnaveryActorSheet.#onItemLeadOut),
      // The Inventory's "With you:" line: anyone who can see the animal or vehicle opens its sheet.
      openCarrier: KnaveryActorSheet.#onOpenCarrier,
      // An animal or vehicle that was sold, died or was left behind leaves the world (transport.js): owners and the GM.
      letGo: owned(KnaveryActorSheet.#onLetGo),
      itemShop: owned(KnaveryActorSheet.#onItemShop),
      itemSell: owned(KnaveryActorSheet.#onItemSell),
      itemRepair: owned(KnaveryActorSheet.#onItemRepair),
      toggleTraits: KnaveryActorSheet.#onToggleTraits,
      featureTrack: owned(KnaveryActorSheet.#onFeatureTrack),
      rollFeatureDie: ownerRoll(KnaveryActorSheet.#onRollFeatureDie),
    },
  };

  /**
   * The rail first, then the sheet. Both render into `.window-content`, where
   * core's changeTab looks for the tabs; the rail takes no room there, hanging
   * outside the window (tab-rail.js and the stylesheet).
   */
  static PARTS = {
    rail: {
      template: `${SYS_PATH}/templates/parts/tab-rail.html`,
    },
    form: {
      template: `${SYS_PATH}/templates/actor/character-sheet.html`,
      templates: [
        `${SYS_PATH}/templates/parts/ability-list.html`,
        `${SYS_PATH}/templates/parts/items-list.html`,
        `${SYS_PATH}/templates/parts/careers-block.html`,
        `${SYS_PATH}/templates/parts/traits-block.html`,
      ],
      scrollable: [""],
    },
  };

  static TABS = {
    primary: {
      tabs: TAB_IDS.character.map((id) => ({ id, ...TABS[id] })),
      initial: "knave",
    },
  };

  #expandedRows = new Set();
  #fitOnOpen = false;
  /** The text size the sheet's size was last set for (`textScale`; `_configureRenderOptions`). */
  #sizedFor = textScale();
  #traitsCollapsed = false;
  #dragDrop = null;

  _initializeApplicationOptions(options) {
    const applied = super._initializeApplicationOptions(options);
    const scale = textScale();
    const npc = options.document?.type === "npc";
    if (npc) applied.classes.push("knavery-npc-sheet");
    // A character's sheet is as wide as its abilities and vitals (user, 2026-11-14); attacks are a window. Both kinds
    // follow the text size (textScale), unless the caller asked for a size.
    const size = npc ? NPC_SHEET_SIZE : { width: CHARACTER_SHEET_WIDTH, height: CHARACTER_SHEET_HEIGHT };
    if (options.position?.width === undefined) applied.position.width = Math.round(size.width * scale);
    if (options.position?.height === undefined) applied.position.height = Math.round(size.height * scale);
    return applied;
  }

  _configureRenderParts(options) {
    const parts = super._configureRenderParts(options);
    parts.form.template = `${SYS_PATH}/templates/actor/${this.actor.type}-sheet.html`;
    return parts;
  }

  /** Each actor type shows its own page set; an NPC's first page wears its own label and icon. */
  _getTabsConfig(group) {
    const base = super._getTabsConfig(group);
    if (group !== "primary" || !base) return base;
    const ids = TAB_IDS[this.actor.type] ?? TAB_IDS.character;
    const tabFor = (id) => {
      if (id !== "knave" || this.actor.type !== "npc") return TABS[id];
      return isTransport(this.actor) ? TRANSPORT_KNAVE_TAB : NPC_KNAVE_TAB;
    };
    return { ...base, tabs: ids.map((id) => ({ id, ...tabFor(id) })) };
  }

  /* -------------------------------------------- */
  /*  Frame                                        */
  /* -------------------------------------------- */

  _getFrameButtons() {
    const buttons = super._getFrameButtons();
    const popOut = { action: "detach", icon: "fas fa-arrow-up-right-from-square", label: "KNAVERY.PopOut" };
    const print = { action: "printSheet", icon: "fas fa-print", label: "KNAVERY.Print" };
    if (!this.actor.isOwner) return [popOut, print, ...buttons];
    const isChar = this.actor.type === "character";
    return [
      { action: "rollActor", icon: isChar ? "fas fa-dice-d6" : "fas fa-dragon", label: isChar ? "KNAVERY.RollCharacter" : "KNAVERY.RollNpc" },
      { action: "toggleGeneration", icon: "fas fa-toggle-on", label: "KNAVERY.CreationModeOn" },
      ...(isChar ? [{ action: "levelUp", icon: "fas fa-circle-up", label: "KNAVERY.LevelUpArrow" }] : []),
      popOut,
      print,
      ...buttons,
    ];
  }

  async _renderFrame(options) {
    const frame = await super._renderFrame(options);
    // Only the Char Gen buttons carry words; Pop Out and Print stay core's icon buttons with
    // tooltips, or the narrow sheet's header pushed ⋮ and close out of the window (2026-11-14).
    for (const action of ["rollActor", "toggleGeneration"]) {
      const button = frame.querySelector(`.window-header button[data-action="${action}"]`);
      if (!button) continue;
      const glyph = [...button.classList].filter((c) => c === "fas" || c.startsWith("fa-"));
      button.classList.remove(...glyph, "icon");
      button.classList.add("knavery-header-button");
      const icon = document.createElement("i");
      icon.className = glyph.join(" ");
      button.removeAttribute("data-tooltip");
      button.append(icon, document.createTextNode(button.getAttribute("aria-label") ?? ""));
    }
    // The Level Up arrow stays a bare icon (core's frame button, with its tooltip), lit in the accent.
    frame.querySelector('.window-header button[data-action="levelUp"]')?.classList.add("knavery-levelup-arrow");
    const header = frame.querySelector(".window-header");
    const controls = header?.querySelector('button[data-action="toggleControls"]');
    const close = header?.querySelector('button[data-action="close"]');
    if (controls && close) close.before(controls);
    this.#syncFrameButtons(frame);
    return frame;
  }

  _mayRandomize() {
    return mayUseCharGen(this.actor);
  }

  /** In Char Gen Mode a character's abilities stay within its level's points (user, 2026-11-14). */
  _prepareSubmitData(event, form, formData, updateData) {
    const data = super._prepareSubmitData(event, form, formData, updateData);
    if (this.actor.type === "character" && this.actor.system.generationEnabled === true) this.#holdAbilityBudget(form, data);
    return data;
  }

  /**
   * Clamp raised abilities to what the level leaves: lowering always works, and
   * lowered points are freed first, so a point can move between scores in one
   * go. A sheet already over (an older one) may lower but not raise. A raise must
   * also leave a spread the rules can reach (`spreadReachable`: only the first
   * level's 3 points stack, each later level adds 1 to three different abilities;
   * user, 2026-12-23).
   */
  #holdAbilityBudget(form, data) {
    const sent = data.system?.abilities;
    if (!sent) return;
    const src = this.actor._source.system.abilities ?? {};
    const budget = abilityBudget(data.system?.level ?? this.actor._source.system.level);
    const old = (k) => Number(src[k]?.value) || 0;
    const want = (k) => Math.max(0, Math.round(Number(sent[k].value) || 0));
    let used = ABILITIES.reduce((n, k) => n + old(k), 0);
    const cur = Object.fromEntries(ABILITIES.map((k) => [k, old(k)]));
    const changed = ABILITIES.filter((k) => sent[k]?.value !== undefined && want(k) !== old(k))
      .sort((a, b) => (want(a) - old(a)) - (want(b) - old(b)));
    let warning = null;
    for (const k of changed) {
      let value = want(k);
      if (value > old(k)) {
        const room = budget.total === null ? Infinity : Math.max(0, budget.total - used);
        const top = Math.min(Math.max(old(k), budget.cap), old(k) + room);
        if (value > top) {
          warning = old(k) + room >= Math.max(old(k), budget.cap)
            ? F("KNAVERY.Notify.AbilityCap", budget)
            : P("KNAVERY.Notify.AbilityBudget", room, { level: budget.level, max: budget.total });
          value = top;
        }
        let held = false;
        while (value > old(k) && !spreadReachable({ ...cur, [k]: value }, budget.level, { partial: true })) { value--; held = true; }
        if (held && !warning) warning = F("KNAVERY.Notify.AbilityLevels", { level: budget.level });
      }
      cur[k] = value;
      used += value - old(k);
      sent[k].value = value;
      // Unchanged data renders nothing, so the field is put right here.
      const input = form.elements[`system.abilities.${k}.value`];
      if (input && Number(input.value) !== value) input.value = value;
    }
    if (warning) ui.notifications.warn(warning);
  }

  #syncFrameButtons(root = this.element) {
    root?.querySelector('.window-header button[data-action="printSheet"]')
      ?.classList.toggle("knavery-header-hidden", this.document.limited);
    const roll = root?.querySelector('.window-header button[data-action="rollActor"]');
    const toggle = root?.querySelector('.window-header button[data-action="toggleGeneration"]');
    const denied = !this._mayRandomize();
    const on = this.actor.system.generationEnabled === true;
    toggle?.classList.toggle("knavery-header-hidden", denied);
    roll?.classList.toggle("knavery-header-hidden", !on || denied);
    // Up arrow: XP enough for the next level, Char Gen Mode on or off (user, 2026-12-12).
    root?.querySelector('.window-header button[data-action="levelUp"]')
      ?.classList.toggle("knavery-header-hidden", denied || !this.actor.system.canLevelUp || !this.isEditable);
    if (!toggle) return;
    const label = L(on ? "KNAVERY.CreationModeOn" : "KNAVERY.CreationModeOff");
    toggle.setAttribute("aria-label", label);
    toggle.lastChild.textContent = label;
    toggle.dataset.tooltip = on ? "KNAVERY.CreationModeHintOn" : "KNAVERY.CreationModeHintOff";
    toggle.querySelector("i")?.classList.replace(on ? "fa-toggle-off" : "fa-toggle-on", on ? "fa-toggle-on" : "fa-toggle-off");
  }

  /** A move between browser windows: the rail's side is decided against the new one. */
  _onDetach(from, to) { super._onDetach?.(from, to); this.#syncPopOut(); placeRailSoon(this); }
  _onAttach(from, to) { super._onAttach?.(from, to); this.#syncPopOut(); placeRailSoon(this); }
  #syncPopOut() {
    this.element?.querySelector('.window-header button[data-action="detach"]')
      ?.classList.toggle("knavery-header-hidden", !this._canDetach?.());
  }

  /**
   * The players' names, not the type, before the name in the title bar: "Alice: Mule" (user, 2026-12-13, as Pumpkin
   * Coach does; players.js playerNamesOf). With no player, a character's reads "PC: …" (user, 2026-12-20) and an NPC's
   * keeps core's "NPC: …".
   */
  get title() {
    const names = playerNamesOf(this.document);
    if (!names.length) {
      return this.document.type === "character"
        ? F("KNAVERY.TitlePc", { name: this.document.name || this.document.id }) : super.title;
    }
    return F("KNAVERY.TitlePlayers", { players: listOf(names), name: this.document.name || this.document.id });
  }

  /**
   * The title bar set again when the ownership or the knave it belongs to changes, as core does for a rename. A sheet
   * reopened after the Font Scale changed takes the new text size (`textScale`): an actor keeps one sheet, sized when it
   * was made. The width follows in proportion (a resize the user made kept; one never resized lands on the exact size);
   * a character's height starts again at the opening height, for `#fitKnavePage` to fit, and an NPC's follows in
   * proportion.
   */
  _configureRenderOptions(options) {
    const askedSize = options.position?.width !== undefined || options.position?.height !== undefined;
    super._configureRenderOptions(options);
    if (options.isFirstRender && !askedSize) {
      const scale = textScale();
      const was = this.#sizedFor;
      const p = options.position ?? {};
      if (Math.abs(scale - was) > 0.001 && Number.isFinite(p.width) && Number.isFinite(p.height)) {
        const npc = this.actor.type === "npc";
        const base = npc ? NPC_SHEET_SIZE : { width: CHARACTER_SHEET_WIDTH, height: CHARACTER_SHEET_HEIGHT };
        const width = Math.abs(p.width - Math.round(base.width * was)) <= 1 ? base.width * scale : p.width * (scale / was);
        const height = npc ? p.height * (scale / was) : base.height * scale;
        options.position = { ...p, width: Math.round(width), height: Math.round(height) };
        this.#sizedFor = scale;
      }
    }
    const data = options.renderData;
    if (this.hasFrame && options.renderContext && data && typeof data === "object"
      && ("ownership" in data || foundry.utils.hasProperty(data, "system.employer"))) {
      options.window = Object.assign(options.window ?? {}, { title: this.title });
    }
  }

  /* -------------------------------------------- */
  /*  Context                                      */
  /* -------------------------------------------- */

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = this.actor;
    const s = actor.system;
    const isChar = actor.type === "character";
    // An animal or vehicle (transport.js): HP, AC and what it carries, no morale, attacks, checks or wage.
    const carrier = isTransport(actor);
    const gen = s.generationEnabled === true && this._mayRandomize() && this.isEditable;
    const layout = actor.slotLayout();
    const coinSlotStart = 1 + Math.max(0, ...[...layout.values()].map((l) => l.last ?? 0));
    const inventory = actor.inventory;

    // Shared slots (Knave 2e p6; user, 2026-12-13): a row's slot number joins the slot above, or leaves its own.
    const groups = slotGroups(inventory);
    const mayShare = this.isEditable && sharesSmallItems();
    const shareAction = (item, index) => {
      if (!this.isEditable) return null;
      if (sharedSlotOf(item, groups)) return "leave";
      const above = inventory[index - 1];
      return mayShare && above && canShareSlot(item) && canShareSlot(above) ? "join" : null;
    };
    const items = inventory.map((item, index) => {
      const slots = slotsForItem(item);
      const pos = layout.get(item.id);
      // Damage, reach and hands, armor points, Knave 1e quality left (p4), scroll, a stack's count: the chat card's too.
      const tags = itemTags(item);
      return {
        id: item.id,
        uuid: item.uuid,
        name: item.name,
        img: item.img,
        type: item.type,
        system: item.system,
        tags,
        slots,
        slotLabel: slots === 0 ? "—" : (pos?.first === pos?.last ? `${pos.first}` : `${pos.first}–${pos.last}`),
        shared: pos?.shared ?? null,
        slotAction: shareAction(item, index),
        slotTip: (() => {
          const action = shareAction(item, index);
          if (action === "leave") return F("KNAVERY.ShareSlot.Leave", { n: pos?.first });
          if (action === "join") return F("KNAVERY.ShareSlot.Join", { n: layout.get(inventory[index - 1].id)?.first });
          return null;
        })(),
        wounded: pos?.wounded ?? false,
        broken: item.system.broken,
        // What the failed career gave: weightless on its knave (the Failed Career rule, user 2026-12-23).
        failedCareer: isFailedCareerItem(item),
        // What a career gave carries its name while this knave has that career (user, 2026-12-23).
        careerName: isChar ? careerOfItem(actor, item)?.name ?? null : null,
        careerTip: isChar && careerOfItem(actor, item) ? F("KNAVERY.CareerItemTip", { career: careerOfItem(actor, item).name }) : null,
        // An animal or vehicle carries gear and never wields, wears or casts it: no d20, no hand, and a fist only to
        // take off what it wore before it became one (KnaveryItem._preCreate unequips what arrives on it).
        canAttack: !carrier && item.type === "weapon" && item.system.equipped,
        canEquip: item.system.isEquipable && (!carrier || item.system.equipped),
        canCast: !carrier && item.type === "spellbook",
        castToday: item.type === "spellbook" && item.system.castToday,
        badge: itemBadge(item),
        // An animal or vehicle never lights one (token-light.js): its flame only puts out one lit before it became one.
        // A broken light will not light (lights.js; user, 2026-12-21): its flame shows only while it is lit (an old one).
        canLight: isLight(item) && (item.system.lit === true || (!carrier && !item.system.broken)),
        lit: isLight(item) && item.system.lit,
        // Lighting uses one up (lights.js; user, 2026-12-21): the tooltip says what.
        lightTip: isLight(item) && !item.system.lit ? lightTip(item) : null,
        // A character's relic with its Blessing written: the switch (owner, GM) and, once on, the Blessed tag (all
        // readers). NPCs, and so their animals and vehicles, get neither (user ruling 2026-12-12); an NPC's opened row
        // still shows the Blessing text below (user ruling 2026-12-13).
        canBless: isChar && hasBlessing(item),
        blessed: isChar && blessingOn(item),
        blessingText: hasBlessing(item) ? item.system.blessing.trim() : "",
        canGive: this.isEditable && canOfferItem(item),
        // Drop: to Dropped Items, where anyone takes it back (dropped.js; user, 2026-12-20).
        canDrop: this.isEditable && canDropItem(item),
        // A mule or cart still a line on a character's sheet: Lead out to its own sheet (transport.js refuses the rest).
        canLeadOut: isChar && this.isEditable && isCarrier(item),
        // Selling follows the player shop's switch (user, 2026-11-14): half price, treasure in full.
        canSell: isChar && this.isEditable && !playerMarketClosed() && canSell(item),
        treasure: item.system.treasure,
        canRepair: this.isEditable && canRepair(item),
        repairTip: repairsByQuality(item) ? F("KNAVERY.Quality.Repair", { cost: repairCost(item) }) : L("KNAVERY.Quality.RepairFree"),
        expanded: this.#expandedRows.has(item.id),
        // Post to chat, in the opened description: the item's owner or a GM (rolls.js postItemCard refuses the rest).
        canPost: item.isOwner,
      };
    });
    for (const row of items) {
      if (row.expanded) {
        row.enriched = await enrichForSheet(row.system.description ?? "", {
          relativeTo: actor.items.get(row.id), secrets: actor.isOwner,
        });
      }
    }

    const attacks = inventory.filter((i) => i.type === "weapon" && i.system.equipped).map((w) => attackRow(actor, w));

    const abilities = ABILITIES.map((key) => ({
      key,
      label: L(`KNAVERY.AbilityShort.${key}`),
      name: L(`KNAVERY.Ability.${key}`),
      hint: abilityHint(key),
      value: actor._source.system.abilities?.[key]?.value ?? 0,
      effAttrs: effectAttrs(actor, `abilities.${key}.value`),
      defense: s.abilities[key].defense,
      tip: F("KNAVERY.AbilityTip", { name: L(`KNAVERY.Ability.${key}`), defense: s.abilities[key].defense }),
    }));

    const banners = [];
    const wounds = usesWounds();
    if (s.dead) banners.push({ key: "dead", icon: "fa-skull", label: L("KNAVERY.Status.Dead"), text: L(isChar && !wounds ? "KNAVERY.Status.DeadText1e" : "KNAVERY.Status.DeadText") });
    else if (isChar && s.unconscious) banners.push({ key: "critical", icon: "fa-bed", label: L("KNAVERY.Status.Unconscious"), text: L("KNAVERY.Status.UnconsciousText") });
    else if (isChar && s.hp.value <= 0) banners.push({ key: "critical", icon: "fa-heart-crack", label: L("KNAVERY.Status.NoHp"), text: L("KNAVERY.Status.NoHpText") });
    if (isChar && items.some((i) => i.wounded)) banners.push({ key: "wounded", icon: "fa-heart-crack", label: L("KNAVERY.Status.Wounded"), text: L("KNAVERY.Status.WoundedText") });
    // An animal or vehicle loaded past its capacity is allowed and shown the same way (user ruling 2026-12-12).
    const overburdened = actor.overburdened || actor.overloaded;
    if (overburdened) banners.push({ key: "overburdened", icon: "fa-weight-hanging", label: L("KNAVERY.Status.Overburdened"), text: L("KNAVERY.Status.OverburdenedText") });

    // Careers change at creation only: players in Char Gen Mode at level 1; the GM in Char Gen Mode at any level.
    const careerEdit = gen && isChar && mayEditCareers(actor);
    const careers = await this.#careerContext(careerEdit);
    const ladder = levelLadder();
    const levelRow = ladder.find((r) => r.level === s.level);

    // The bars and the Growth page's ladder: shares of a whole, clamped to 0–100.
    const percent = (value, max) => (max > 0 ? Math.max(0, Math.min(100, Math.round((100 * value) / max))) : 0);
    const xpFloor = levelRow?.xp ?? 0;
    const levelLadderRows = isChar ? ladder.map((r) => ({
      level: r.level, xp: r.xp, title: L(`KNAVERY.LevelTitle.${r.level}`),
      current: r.level === s.level, reached: s.xp >= r.xp,
    })) : [];
    const slotsUsed = actor.calcSlotsUsed();
    // XP enough for the next level, Char Gen Mode on or off (user, 2026-12-12); a player while the GM allows the creation tools.
    const showLevelUp = isChar && s.canLevelUp && this.isEditable && this._mayRandomize();
    // Char Gen Mode holds the abilities to the level's points (user, 2026-11-14).
    let abilityPoints = null;
    if (gen && isChar) {
      const budget = abilityBudget(actor._source.system.level);
      const used = abilities.reduce((n, a) => n + (Number(a.value) || 0), 0);
      abilityPoints = budget.total === null
        ? { label: F("KNAVERY.AbilityCapLine", { cap: budget.cap }), tip: F("KNAVERY.AbilityCapTip", budget) }
        : {
          label: F("KNAVERY.AbilityPoints", { used, max: budget.total }),
          tip: F("KNAVERY.AbilityPointsTip", { level: budget.level, max: budget.total, cap: budget.cap }),
          left: used < budget.total, over: used > budget.total,
        };
    }
    // What a new level brings, by the GM's HP rule (stored max: effects are not rolled into it).
    const levelRule = !isChar ? "" : s.nextXp === null ? L("KNAVERY.Growth.TopLevel")
      : F("KNAVERY.Growth.EachLevel", { n: LEVEL_UP_ABILITIES, hp: hpRuleHint(s.level + 1, actor._source.system.hp.max) });

    // Alignment and Background live on the Knave page, behind their switches, never here.
    const traitKeys = Object.keys(TABLES.traits).filter((k) => !KNAVE_PAGE_TRAITS.includes(k) && traitShown(k));
    // Knave 2e's traits first (filled from the GM's PDF), then Knave 1e's (shipped); each group headed once.
    const KNAVE_2E_TRAITS = ["personality", "mannerism"];
    const traitRows = traitKeys.map((key, i) => {
      const group = KNAVE_2E_TRAITS.includes(key) ? "2e" : "1e";
      const prev = i ? (KNAVE_2E_TRAITS.includes(traitKeys[i - 1]) ? "2e" : "1e") : null;
      return {
        key, label: L(`KNAVERY.Trait.${key}`), value: actor._source.system.traits?.[key] ?? "", table: TABLES.traits[key],
        heading: group !== prev ? L(group === "2e" ? "KNAVERY.TraitGroup2e" : "KNAVERY.TraitGroup1e") : null,
      };
    });

    Object.assign(context, {
      actor,
      system: s,
      source: actor._source.system,
      effAttrs: Object.fromEntries([
        ["level", "level"], ["xp", "xp"], ["coins", "coins"], ["hpMax", "hp.max"], ["hpValue", "hp.value"],
        ["wounds", "wounds"], ["morale", "morale"],
      ].map(([k, path]) => [k, effectAttrs(actor, path)])),
      isCharacter: isChar,
      isNpc: actor.type === "npc",
      isGM: game.user.isGM,
      editable: this.isEditable,
      limitedView: actor.limited && !actor.isOwner,
      canShowPortrait: mayShowPortrait(actor),
      // A lit torch, candle or lantern carried: a glowing marker on the rail, gone once none is lit (user, 2026-12-12).
      // The token's test (token-light.js givesLight): none for a broken one or an animal's or vehicle's.
      litLights: (() => {
        const lit = actor.items.filter((i) => givesLight(actor, i));
        return lit.length ? F("KNAVERY.LitLights", { names: listOf(lit.map((i) => i.name)) }) : "";
      })(),
      idp: this.id,
      generationEnabled: gen,
      mayEditAbilities: this.isEditable && mayEditAbilities(actor),
      mayEditLevelXp: this.isEditable && mayEditLevelXp(actor),
      levelRule,
      gmNotes: isChar ? {
        editable: game.user.isGM,
        value: s.gmNotes ?? "",
        enriched: await enrichForSheet(s.gmNotes ?? "", { relativeTo: actor, secrets: game.user.isGM }),
      } : null,
      careerEdit,
      // Two careers (p10): an open slot to roll or pick into while there are fewer.
      careerSlot: careerEdit && careers.length < 2 ? L(careers.length ? "KNAVERY.SecondCareer" : "KNAVERY.FirstCareer") : null,
      // The Failed Career rule (user, 2026-12-23): "Career" with the first, then a "Failed Career" line with the
      // second; the open slot sits on the line that has none yet. Null while the rule is off: one Careers line.
      careerLines: isChar && failedCareer() ? (() => {
        const kept = careers.filter((c) => !c.failed);
        return [
          { label: L(kept.length > 1 ? "KNAVERY.Careers" : "KNAVERY.CareerOne"), careers: kept,
            slot: careerEdit && !careers.length ? L("KNAVERY.FirstCareer") : null },
          { label: L("KNAVERY.FailedCareer"), tip: "KNAVERY.FailedCareerTip", failed: true, careers: careers.filter((c) => c.failed),
            slot: careerEdit && careers.length === 1 ? L("KNAVERY.SecondCareer") : null },
        ];
      })() : null,
      abilityPoints,
      coinsTakeSlots: game.settings.get(SETTINGS_NS, "coins-take-slots"),
      abilities,
      attacks,
      items,
      // The hint under the list says how to share a slot, while a row may join the slot above.
      shareSlotHint: mayShare && items.some((i) => i.slotAction === "join"),
      // Coin slots follow the items, so a wound with no empty slot reaches them before any item.
      coinRows: Array.from({ length: s.coinSlots ?? 0 }, (_, i) => ({
        n: coinSlotStart + i,
        wounded: isChar && (s.wounds ?? 0) > 0 && coinSlotStart + i >= (s.slotsMax ?? 0) - (s.wounds ?? 0) + 1,
      })),
      // A wound gets a row of its own only where it fills an empty slot, numbered; one on an item or coins shows as
      // that row's Unusable (user, 2026-12-21: each wound used to add a row at the bottom as well).
      woundRows: isChar ? (() => {
        const max = s.slotsMax ?? 0;
        const taken = new Set();
        for (const pos of layout.values()) {
          if (pos.first === null) continue;
          for (let n = pos.first; n <= pos.last; n++) taken.add(n);
        }
        for (let i = 0; i < (s.coinSlots ?? 0); i++) taken.add(coinSlotStart + i);
        const rows = [];
        for (let n = Math.max(1, max - (s.wounds ?? 0) + 1); n <= max; n++) if (!taken.has(n)) rows.push({ n });
        return rows;
      })() : [],
      // While the knave has a wound, every row gets a column right of its number, a broken heart on each wounded slot,
      // so the names stay lined up (user, 2026-12-21, "Own column").
      woundColumn: isChar && (s.wounds ?? 0) > 0,
      slotsUsed,
      slotsMax: s.slotsMax,
      overburdened,
      isTransport: carrier,
      // An animal's or vehicle's Role, Speed, Slots and Crew are the GM's (user ruling 2026-12-13): disabled for the rest,
      // as Belongs to is, so the form sends none of them (edit-gates.js drops them from any other path).
      transportLocked: carrier && !mayEditTransport(),
      // Let it go (user, 2026-12-13): its owners and the GM; transport.js refuses a player while it carries anything.
      canLetGo: carrier && mayLetGo(actor),
      banners,
      careers,
      showCareers: isChar && (usesCareers() || careers.length > 0),
      levelTitle: levelRow ? L(`KNAVERY.LevelTitle.${levelRow.level}`) : "",
      levelLadder: levelLadderRows,
      hpFull: isChar && s.hp.value >= s.hp.max,
      woundsFull: isChar && s.wounds >= s.slotsMax,
      xpPercent: isChar ? (s.nextXp ? percent(s.xp - xpFloor, s.nextXp - xpFloor) : 100) : 0,
      showLevelUp,
      // The Attack button's line: ranged rolls WIS, or DEX under the Homebrew rule.
      attackTip: dexRanged() ? "KNAVERY.AttackTipDex" : "KNAVERY.AttackTip",
      // Defend under Attack on a character's rail while the GM's switch is on; its line follows the attack rule.
      defendRoll: isChar && defendRolls(),
      defendTip: L(usesQuality() ? "KNAVERY.DefendTip1e" : "KNAVERY.DefendTip"),
      hpLow: s.hp.value < s.hp.max,
      // An animal's or vehicle's blank HP (0 of 0, until the GM sets them) is not peril: nothing can hurt it yet.
      hpPeril: s.hp.value <= 0 && !(carrier && !(s.hp.max > 0)),
      // Knave 2e's wounds, or Knave 1e's HP to -1 (rules.js death-rule).
      usesWounds: wounds,
      hpAtFloor: s.hp.value <= (isChar && !wounds ? -1 : 0),
      hpPercent: percent(s.hp.value, s.hp.max),
      woundPeril: isChar && s.wounds > 0,
      woundPercent: isChar ? percent(s.wounds, s.slotsMax) : 0,
      traitRows,
      knavePageTraits: isChar ? KNAVE_PAGE_TRAITS.filter(traitShown).map((key) => ({
        key, label: L(`KNAVERY.Trait.${key}`), value: actor._source.system.traits?.[key] ?? "",
      })) : [],
      showTraits: game.settings.get(SETTINGS_NS, "show-traits"),
      traitsCollapsed: this.#traitsCollapsed,
      // The shop on any sheet the user may edit (user, 2026-12-13: NPCs too): Buy spends the sheet's own coins, Take is
      // the GM's (and Char Gen Mode's on a character). A transport bought onto an NPC stays a row: only a character leads out.
      showShop: this.isEditable && !playerMarketClosed(),
      // Only the GM makes an NPC an animal or vehicle: a player's Role select on any other NPC offers no such choice.
      roles: NPC_ROLES.filter((r) => r !== "transport" || carrier || mayEditTransport())
        .map((r) => ({ value: r, label: L(`KNAVERY.Role.${r}`) })),
      // A hireling's employer (hirelings.js pays the wage from them), an animal's or vehicle's knave: the player
      // characters, and the one already chosen. Only the GM changes it (edit-gates.js); players see it disabled.
      employers: isChar ? [] : employerChoices(actor),
      // Every NPC that is not an animal or vehicle shows its link to a knave, named for its role (Create NPC assigns
      // any kind, user 2026-12-13): a hireling's Employer, a companion's Companion of, anyone else's Assigned to.
      employerLabel: ({ hireling: "KNAVERY.Employer", companion: "KNAVERY.Npc.CompanionOf" })[s.role] ?? "KNAVERY.Npc.AssignedTo",
      employerTip: ({ hireling: "KNAVERY.EmployerTip", companion: "KNAVERY.Npc.CompanionOfTip" })[s.role] ?? "KNAVERY.Npc.AssignedToTip",
      enrichedNotes: await enrichForSheet(s.notes ?? "", { relativeTo: actor, secrets: actor.isOwner }),
      enrichedBio: await enrichForSheet(s.biography ?? s.description ?? "", { relativeTo: actor, secrets: actor.isOwner }),
      spellsLeft: isChar ? Math.max(0, s.spellsPerDay - s.spellsCastToday) : null,
      // "Blessings n / CHA" on the Inventory strip while the knave carries a relic with a Blessing written; red when over.
      blessings: blessingCount(actor),
      // "With you: Mule 12/50" on its own row under the strip: the knave's animals and vehicles this user can see.
      withYou: isChar ? withYou(actor) : [],
      // The sheet's footer is the short line; the welcome window carries the full disclaimer and credit.
      disclaimer: L("KNAVERY.DisclaimerShort"),
      // "1e sheet" or "2e sheet": the edition a character was built for (character-generator.js buildEdition; user,
      // 2026-12-13). None on an older character or an NPC.
      sheetEdition: isChar && ["1e", "2e"].includes(actor.getFlag(FLAG_SCOPE, "builtFor"))
        ? { label: L(`KNAVERY.SheetEdition.${actor.getFlag(FLAG_SCOPE, "builtFor")}`), tip: `KNAVERY.SheetEditionTip.${actor.getFlag(FLAG_SCOPE, "builtFor")}` } : null,
      logo: `${SYS_PATH}/logo/made-for-knave-black.png`,
      logoDark: `${SYS_PATH}/logo/made-for-knave-white.png`,
    });
    // The rail's tooltips: each page's own word, the Inventory's with its slots; Growth marks a level-up waiting.
    // A LIMITED viewer sees only portrait and name, so no rail and no slot count.
    for (const tab of Object.values(context.tabs ?? {})) {
      tab.tip = tab.id === "inventory" && s.slotsMax && !context.limitedView
        ? F("KNAVERY.Tab.InventoryCount", { used: slotsUsed, max: s.slotsMax })
        : L(tab.label);
      tab.attention = tab.id === "growth" && showLevelUp;
    }
    return context;
  }

  /** Careers on the actor, with the feature fields they add to the sheet. */
  async #careerContext(careerEdit) {
    const s = this.actor.system;
    const out = [];
    // The Failed Career rule (user, 2026-12-23): the second career in this order is the failed one.
    const failed = failedCareerOf(this.actor);
    for (const career of careersInOrder(this.actor)) {
      const ckey = career.system.key || career.id;
      const features = (career.system.features ?? []).filter((f) => f.key).map((f) => {
        const path = `system.features.${ckey}.${f.key}`;
        const stored = foundry.utils.getProperty(s.features ?? {}, `${ckey}.${f.key}`);
        const value = stored ?? (f.type === "number" || f.type === "track" ? Number(f.initial) || 0
          : f.type === "checkbox" ? f.initial === "true" : f.initial);
        return {
          ...f, path, value,
          isText: f.type === "text",
          isNumber: f.type === "number",
          isCheckbox: f.type === "checkbox",
          isTrack: f.type === "track",
          isDie: f.type === "die",
          pips: f.type === "track" ? Array.from({ length: Math.max(0, f.max || 0) }, (_, i) => ({ i: i + 1, on: i < value })) : [],
        };
      });
      out.push({
        id: career.id,
        name: career.name,
        img: career.img,
        description: await enrichForSheet(career.system.description ?? "", { relativeTo: career }),
        features,
        effects: career.effects.filter((e) => !e.disabled).map((e) => e.name),
        canRemove: careerEdit,
        canChange: careerEdit,
        failed: failed?.id === career.id,
      });
    }
    return out;
  }

  /* -------------------------------------------- */
  /*  Rendering and listeners                      */
  /* -------------------------------------------- */

  async _onRender(context, options) {
    // Awaited: DocumentSheetV2._onRender disables every form control of a sheet
    // this user cannot edit only after its own await, so re-enabling before it
    // finished was undone (Air Bladder review #18).
    await super._onRender(context, options);
    this.#syncFrameButtons();
    const root = this.element;
    // The rail stays live on sheets this user cannot edit; the Die of Fate and the rolls only for an owner (a locked
    // sheet's), not for a player reading someone else's (Observer).
    const owner = this.actor.isOwner;
    root.querySelectorAll("[data-always-live]").forEach((el) => { if (owner || !ROLL_ACTIONS.has(el.dataset.action)) el.disabled = false; });

    // A character's AC is derived; typing a value sets an override, the reset
    // icon clears it. An NPC's AC input is a plain form field (it has a name).
    root.querySelector(".ac-input:not([name])")?.addEventListener("change", async (ev) => {
      const v = ev.currentTarget.value.trim();
      const n = Number(v);
      // Never below 0, as the steps (review #4).
      const ac = Number.isFinite(n) ? Math.max(0, Math.floor(n)) : null;
      await acQueue(this.actor, () => this.actor.update({
        "system.acOverride": v === "" || ac === null || ac === this.actor.system.acDerived ? null : ac,
      }));
    });
    this.#countBackstory(root);
    placeRailSoon(this);
    if (options.isFirstRender && this.actor.type === "character") this.#fitOnOpen = true;
  }

  /**
   * Core gives a window its opening size last in a render, after `_onRender` and `_postRender`; until then the
   * window is as tall as its content, so a page measured there never overflows. The fit waits for the whole render.
   * (Measured from `_onRender`, it worked only while the sheet's fonts were still loading: user, 2026-12-12.)
   */
  async render(options = {}, _options = {}) {
    const result = await super.render(options, _options);
    if (this.#fitOnOpen) {
      this.#fitOnOpen = false;
      await this.#fitKnavePage();
    }
    return result;
  }

  /**
   * Opening on the Knave page, the sheet grows to show all of it: a fixed height stopped fitting as the page grew
   * (the Attack and Rest buttons, careers on two lines, the traits). Foundry keeps the window on the screen, and a
   * screen too short still scrolls. Measured once the fonts are in, since the headings' font sets their height.
   *
   * Then it follows the page for a few seconds (user, 2026-12-24: a new sheet opened short, scrolling, its footer cut):
   * a face the page uses starts loading only when layout first asks for it, so `fonts.ready` can settle before it is
   * asked (hence the layout read first); the footer's logo has no set height; a late render can lengthen the page. A
   * check every few frames rather than a ResizeObserver, since a render replaces the nodes one would watch. It stops
   * once the window is not the height it set (the user resized it), shows another page, or closes.
   */
  async #fitKnavePage() {
    const content = this.element?.querySelector(".window-content");
    void content?.scrollHeight;
    await document.fonts?.ready;
    if (!this.rendered || !content || this.tabGroups.primary !== "knave") return;
    const grow = () => {
      const extra = content.scrollHeight - content.clientHeight;
      if (extra > 1) this.setPosition({ height: this.position.height + extra });
      return this.position.height;
    };
    let fitted = grow();
    const until = Date.now() + FIT_FOLLOW_MS;
    const follow = setInterval(() => {
      const on = this.rendered && !this.minimized && this.tabGroups.primary === "knave" && content.isConnected;
      if (!on || this.position.height !== fitted || Date.now() > until) return clearInterval(follow);
      fitted = grow();
    }, 150);
  }

  /** The backstory's word counter: the saved text, then live while the editor is open. */
  #countBackstory(root) {
    const out = root.querySelector(".knavery-word-count");
    const editor = root.querySelector('prose-mirror[name="system.biography"]');
    if (!out || !editor) return;
    const count = (text) => String(text ?? "").split(/\s+/).filter(Boolean).length;
    const show = (n) => {
      out.textContent = F("KNAVERY.BackstoryWords", { n, max: BACKSTORY_WORDS });
      out.classList.toggle("over", n > BACKSTORY_WORDS);
    };
    const div = document.createElement("div");
    div.innerHTML = foundry.utils.cleanHTML(String(this.actor.system.biography ?? ""));
    show(count(div.textContent));
    editor.addEventListener("input", () => {
      const live = editor.querySelector(".editor-content, .ProseMirror");
      if (live) show(count(live.textContent));
    });
  }

  /** Every move, a drag's every frame included, decides the rail's side again (tab-rail.js). */
  _onPosition(position) {
    super._onPosition(position);
    placeRail(this, position);
  }

  /** Rows drag by their own element; Foundry's default selector is `.draggable`. */
  get _dragDrop() {
    return this.#dragDrop ??= new foundry.applications.ux.DragDrop.implementation({
      dragSelector: ".knavery-items-list-row[data-item-id]",
      permissions: {
        dragstart: this._canDragStart.bind(this),
        drop: this._canDragDrop.bind(this),
      },
      callbacks: {
        dragstart: this._onDragStart.bind(this),
        dragover: this._onDragOver.bind(this),
        drop: this._onDrop.bind(this),
      },
    });
  }

  _canDragStart() { return this.isEditable; }

  /** Owners drop freely; anyone else's drop becomes an offer. */
  _canDragDrop() { return this.isEditable || !this.actor.isOwner; }

  /** A drop onto a sheet this user does not own becomes an item offer. */
  async _onDropItem(event, item) {
    if (!this.actor.isOwner) {
      await offerFromDrop(this.actor, item);
      return null;
    }
    if (item.parent === this.actor) return super._onDropItem(event, item);
    // A dropped career passes the same gates as the sheet's career buttons (review #2).
    if (item.type === "career") {
      // Only a character takes a career: an NPC's sheet has no careers block to show or remove it (review #4).
      if (this.actor.type !== "character") {
        ui.notifications.warn("KNAVERY.Notify.CareersCharactersOnly", { localize: true });
        return null;
      }
      if (!mayEditCareers(this.actor)) {
        ui.notifications.warn("KNAVERY.Notify.CareersLocked", { localize: true });
        return null;
      }
      if (!this.#careersRoom()) return null;
      await addCareer(this.actor, item);
      return null;
    }
    // An emptied stack has nothing to move (review #5: the last lit torch, ×0, arrived as a ×0 row nobody could clear).
    if (item.parent instanceof Actor && isEmptied(item)) {
      ui.notifications.warn("KNAVERY.Notify.EmptyStack", { format: { item: item.name } });
      return null;
    }
    // A move between two sheets this user owns: create here, delete there. A compendium's actor is a source, never
    // emptied by a drag (review #4).
    const result = await super._onDropItem(event, item);
    if (result && item.parent instanceof Actor && item.parent !== this.actor && item.parent.isOwner && !item.parent.pack) {
      await item.delete();
    }
    return result;
  }

  /* -------------------------------------------- */
  /*  Actions: frame                               */
  /* -------------------------------------------- */

  static async #onRollActor() {
    await regenerateCharacter(this.actor);
  }

  static async #onToggleGeneration() {
    await this.actor.update({ "system.generationEnabled": !this.actor.system.generationEnabled }, { knNoLog: true });
  }

  static async #onPrint() {
    if (this.document.limited) return;
    await printActorSheet(this.actor);
  }

  /* -------------------------------------------- */
  /*  Actions: identity                            */
  /* -------------------------------------------- */

  static async #onEditPortrait() {
    await pickArt({
      current: this.actor.img,
      title: F("KNAVERY.Art.ChooseFor", { name: this.actor.name }),
      kind: this.actor.type === "npc" && this.actor.system.role === "monster" ? "monster" : "person",
      onPick: (src) => setActorArt(this.actor, src),
      onRoll: this.actor.system.generationEnabled === true && this._mayRandomize()
        ? () => KnaveryActorSheet.#onRollPortrait.call(this) : null,
    });
  }

  /** Show to all: the portrait on every other user's screen, asked first (art.js). */
  static async #onShowPortrait() {
    await askShowPortrait(this.actor);
  }

  static async #onRollPortrait() {
    const kind = this.actor.type === "npc" && this.actor.system.role === "monster" ? "monster" : "person";
    const pair = await randomPortraitPair(kind);
    if (pair) await setActorArt(this.actor, pair.img);
  }

  static async #onRollName() {
    const name = await rollFullName({ warn: true });
    if (name) await this.actor.update({ name, "prototypeToken.name": name });
  }

  static async #onPickName() {
    const pick = await pickFrom(TABLES.namesA, { title: L("KNAVERY.PickName") });
    if (pick) await this.actor.update({ name: pick.text, "prototypeToken.name": pick.text });
  }

  static async #onRollTrait(_event, target) {
    const key = target.dataset.key;
    const r = await drawFrom(TABLES.traits[key]);
    if (r) await this.actor.update({ [`system.traits.${key}`]: r.text });
  }

  static async #onPickTrait(_event, target) {
    const key = target.dataset.key;
    const r = await pickFrom(TABLES.traits[key], { title: L(`KNAVERY.Trait.${key}`) });
    if (r) await this.actor.update({ [`system.traits.${key}`]: r.text });
  }

  /** The careers already on the sheet, or null (with a warning) when both are there. */
  #careersRoom() {
    const have = this.actor.items.filter((i) => i.type === "career");
    // Two for a player; the GM may always add one (Knave 2e p52: career training; 0.3.0).
    if (have.length < 2 || game.user.isGM) return have;
    ui.notifications.warn("KNAVERY.Notify.TwoCareers", { localize: true });
    return null;
  }

  static async #onRollCareer() {
    const have = this.#careersRoom();
    if (!have) return;
    // Never the career the knave already has.
    const career = await drawCareerExcept(have.map((i) => i.name));
    if (!career) return ui.notifications.warn("KNAVERY.Notify.NoCareers", { localize: true });
    await addCareer(this.actor, career);
  }

  static async #onPickCareer() {
    if (!this.#careersRoom()) return;
    await pickCareerItem(this.actor);
  }

  /** Char Gen Mode: max HP for the character's level, rolled as the generator does. */
  static async #onRollHp() {
    const hp = await rollHpForLevel(this.actor.system.level || 1);
    await this.actor.update({ "system.hp.max": hp.max, "system.hp.value": hp.max });
    await postGenerationCard(this.actor, F("KNAVERY.Gen.HpTitle", { name: this.actor.name }), hp.notes, hp.rolls);
  }

  /** Char Gen Mode: starting coins, 3d6 × 10 (p10). */
  static async #onRollCoins() {
    const roll = await new Roll(STARTING_COINS).evaluate();
    await this.actor.update({ "system.coins": roll.total });
    await postGenerationCard(this.actor, F("KNAVERY.Gen.CoinsTitle", { name: this.actor.name }),
      [F("KNAVERY.Gen.CoinsRoll", { coins: roll.total })], [roll]);
  }

  static async #onRemoveCareer(_event, target) {
    const item = this.actor.items.get(target.closest("[data-career-id]")?.dataset.careerId);
    if (!item) return;
    const ok = await foundry.applications.api.DialogV2.confirm({
      classes: ["knavery"],
      window: { title: L("KNAVERY.RemoveCareer") },
      content: `<p>${F("KNAVERY.RemoveCareerConfirm", { name: foundry.utils.escapeHTML(item.name) })}</p>`,
    });
    if (ok) await removeCareer(this.actor, item);
  }

  /** Swap one career (or the failed career) for another: rolled, or picked from the list. */
  static async #onChangeCareer(_event, target) {
    const old = this.actor.items.get(target.closest("[data-career-id]")?.dataset.careerId);
    if (!old) return;
    const others = this.actor.items.filter((i) => i.type === "career").map((i) => i.name);
    const next = target.dataset.mode === "pick" ? await chooseCareer() : await drawCareerExcept(others);
    if (!next) return target.dataset.mode === "pick" ? null : ui.notifications.warn("KNAVERY.Notify.NoCareers", { localize: true });
    await replaceCareer(this.actor, old, next);
  }

  static async #onRollAllTraits() {
    const traits = await rollTraits();
    if (Object.keys(traits).length) await this.actor.update({ "system.traits": traits });
  }

  static #onOpenCareer(_event, target) {
    this.actor.items.get(target.closest("[data-career-id]")?.dataset.careerId)?.sheet.render(true);
  }

  static #onToggleTraits() {
    this.#traitsCollapsed = !this.#traitsCollapsed;
    this.render();
  }

  static async #onFeatureTrack(_event, target) {
    const path = target.dataset.path;
    const i = Number(target.dataset.i);
    const initial = target.dataset.initial;
    await stepQueue(this.actor, () => {
      // The same fallback the pips are drawn with: an unclicked track reads its initial value.
      const stored = foundry.utils.getProperty(this.actor, path);
      const now = Number(stored ?? initial) || 0;
      return this.actor.update({ [path]: now === i ? i - 1 : i });
    });
  }

  static async #onRollFeatureDie(_event, target) {
    const formula = target.dataset.formula;
    if (!formula) return;
    const roll = await new Roll(formula.replace(/^d/, "1d")).evaluate();
    await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor: this.actor }), flavor: target.dataset.label });
  }

  /* -------------------------------------------- */
  /*  Actions: rolls                               */
  /* -------------------------------------------- */

  static async #onRollAbility(_event, target) {
    if (!this.actor.isOwner) return;
    await rollCheck(this.actor, target.dataset.ability);
  }

  static async #onRollMorale() {
    await rollMorale(this.actor);
  }

  /** A weapon's own d20 (Inventory, NPCs) attacks with it; the character's Attack button asks which weapon. */
  static async #onAttack(_event, target) {
    // An animal or vehicle never attacks (its sheet shows no d20; transport.js).
    if (!this.actor.isOwner || isTransport(this.actor)) return;
    const id = target.closest("[data-item-id]")?.dataset.itemId;
    if (!id) return openAttack(this.actor);
    const item = this.actor.items.get(id);
    if (item) await rollAttack(this.actor, item);
  }

  /** The rail's Defend: the attacker and its attack, then the edge (defend.js). Characters only. */
  static async #onDefend() {
    if (!this.actor.isOwner || this.actor.type !== "character") return;
    await openDefend(this.actor);
  }

  static async #onRollWeaponDamage(_event, target) {
    if (!this.actor.isOwner) return;
    const item = this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId);
    if (item) await rollDamage(this.actor, { formula: item.system.damage, label: item.name, damageMod: weaponMod(item).damage });
  }

  static async #onCastSpell(_event, target) {
    if (isTransport(this.actor)) return;
    const item = this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId);
    if (item) await castSpell(this.actor, item);
  }

  static async #onDieOfFate() {
    await rollDieOfFate(this.actor);
  }

  /**
   * Rest for the night, by Knave 2e p12: HP back to max only after two watches
   * of sleep and a meal; a safe haven also heals one wound. Spellbooks are
   * ready again either way (a new day).
   */
  static async #onRest() {
    const idp = foundry.utils.randomID(); // ids unique to this window
    const box = (name, key, checked) => `<div class="form-group"><label for="kn-rest-${name}-${idp}">${L(key)}</label>`
      + `<div class="form-fields"><input type="checkbox" id="kn-rest-${name}-${idp}" name="${name}"${checked ? " checked" : ""} /></div></div>`;
    const choice = await foundry.applications.api.DialogV2.wait({
      window: { title: L("KNAVERY.RestTitle"), icon: "fas fa-campfire" },
      classes: ["knavery", "knavery-rest"],
      position: { width: 380 },
      content: `<p class="hint">${L(healingRule() === "knave1e" ? "KNAVERY.RestHelp1e" : "KNAVERY.RestHelp")}</p>`
        + box("slept", "KNAVERY.RestSlept", true) + box("ate", "KNAVERY.RestAte", true) + box("haven", "KNAVERY.RestHaven", false),
      // The safe haven heals a wound only on top of the night's healing.
      render: (_e, dialog) => {
        const f = dialog.element.querySelector("form")?.elements;
        if (!f) return;
        const sync = () => {
          const healed = f.slept.checked && f.ate.checked;
          f.haven.disabled = !healed;
          if (!healed) f.haven.checked = false;
        };
        f.slept.addEventListener("change", sync);
        f.ate.addEventListener("change", sync);
        sync();
      },
      buttons: [
        {
          action: "rest", label: "KNAVERY.Rest", icon: "fas fa-campfire", default: true,
          callback: (_e, b) => ({ slept: b.form.elements.slept.checked, ate: b.form.elements.ate.checked, haven: b.form.elements.haven.checked }),
        },
        { action: "cancel", label: "Cancel", icon: "fas fa-xmark" },
      ],
      rejectClose: false,
    });
    if (choice && typeof choice === "object") await this.actor.rest(choice);
  }

  static async #onHealWound() {
    await stepQueue(this.actor, () => this.actor.healWound());
  }

  /** The HP bar's + and −: one point, between 0 (Knave 1e: -1, dead) and max. A manual step never spills into wounds. */
  static async #onHpStep(_event, target) {
    const step = target.dataset.action === "hpUp" ? 1 : -1;
    await stepQueue(this.actor, () => {
      const { value, max } = this.actor.system.hp;
      const floor = this.actor.type === "character" && !usesWounds() ? -1 : 0;
      const next = Math.max(floor, Math.min(max, value + step));
      return next === value ? null : this.actor.update({ "system.hp.value": next });
    });
  }

  static async #onAddWound() {
    await stepQueue(this.actor, () => this.actor.update({
      "system.wounds": Math.min(this.actor.system.slotsMax, this.actor.system.wounds + 1),
    }));
  }

  static async #onLevelUp() {
    await openLevelUp(this.actor);
  }

  static async #onAcReset() {
    await acQueue(this.actor, () => this.actor.update({ "system.acOverride": null }));
  }

  /**
   * The shield's − and + (user, 2026-12-13; Pumpkin Coach's steps): the AC one down or up for now, never below 0, set
   * over what the armor gives; a step that lands back on that gives it back to it (no arrow). Queued per actor and
   * read inside the job, so quick clicks all count.
   */
  static async #onAcStep(_event, target) {
    const actor = this.actor;
    const step = target.dataset.action === "acUp" ? 1 : -1;
    await acQueue(actor, () => {
      const write = acOverrideFor((Number(actor.system.ac) || 0) + step, actor.system);
      return write === undefined ? null : actor.update({ "system.acOverride": write });
    });
  }

  /* -------------------------------------------- */
  /*  Actions: items                               */
  /* -------------------------------------------- */

  #itemFrom(target) {
    return this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId);
  }

  static async #onItemCreate(_event, target) {
    const type = target.dataset.type ?? "item";
    const [item] = await this.actor.createEmbeddedDocuments("Item", [{
      name: F("KNAVERY.NewItem", { type: L(`TYPES.Item.${type}`) }), type,
    }]);
    item?.sheet.render(true);
  }

  static #onItemEdit(_event, target) {
    this.#itemFrom(target)?.sheet.render(true);
  }

  static async #onItemDelete(_event, target) {
    const item = this.#itemFrom(target);
    if (!item) return;
    const ok = await foundry.applications.api.DialogV2.confirm({
      classes: ["knavery"],
      window: { title: L("KNAVERY.DeleteItem") },
      content: `<p>${F("KNAVERY.DeleteItemConfirm", { name: foundry.utils.escapeHTML(item.name) })}</p>`,
    });
    // Two confirms open on one row: the second finds it gone.
    if (ok && this.actor.items.has(item.id)) await item.delete();
  }

  static async #onItemToggleEquipped(_event, target) {
    const item = this.#itemFrom(target);
    // An animal or vehicle wears nothing: it may only take off what it wore before it became one.
    if (!item || (isTransport(this.actor) && !item.system.equipped)) return;
    await item.update({ "system.equipped": !item.system.equipped });
  }

  /**
   * A torch, candle or lantern lit or put out (lights.js): lighting uses one up, a torch or candle off its stack, a
   * lantern's oil; putting out gives nothing back. An animal or vehicle only puts one out (token-light.js).
   */
  static async #onItemToggleLit(event, target) {
    // A double click is one press (review #5: it lit a torch and put it out, one gone); lights.js also refuses a second
    // press while the first write is on its way.
    if (event?.detail > 1) return;
    const item = this.#itemFrom(target);
    if (!item || !isLight(item)) return;
    if (item.system.lit) await putOutLight(item);
    else if (!isTransport(this.actor)) await lightItem(item);
  }

  /**
   * A row's slot number (user, 2026-12-13): in a shared slot, take the item out to a slot of its own (and the last one
   * left with it); otherwise put it in the slot of the row above, small gear only, outside Knave 1e. Every condition is
   * checked here again; the template's link is not the gate.
   */
  static async #onItemShareSlot(_event, target) {
    const actor = this.actor;
    const item = actor.items.get(target.closest("[data-item-id]")?.dataset.itemId);
    if (!item) return null;
    const inv = actor.inventory;
    const groups = slotGroups(inv);
    const key = sharedSlotOf(item, groups);
    if (key) return actor.updateEmbeddedDocuments("Item", leaveSlot(item, groups.get(key)), { knNoLog: true });
    if (!sharesSmallItems() || !canShareSlot(item)) return null;
    const above = inv[inv.indexOf(item) - 1];
    if (!above || !canShareSlot(above)) return null;
    const join = sharedSlotOf(above, groups) || foundry.utils.randomID();
    const updates = [{ _id: item.id, "system.slotGroup": join }];
    if (above.system.slotGroup !== join) updates.push({ _id: above.id, "system.slotGroup": join });
    return actor.updateEmbeddedDocuments("Item", updates, { knNoLog: true });
  }

  /**
   * A drag inside the sheet: core sorts, then a shared slot follows (user, 2026-12-13, the builder's details). Its
   * first row dragged moves the whole slot (the others are placed right after it); another of its rows dragged
   * outside the slot leaves it for a slot of its own.
   */
  async _onSortItem(event, item) {
    // Core sorts by the stored sort, but the sheet draws a shared slot's items together under its first: when the two
    // orders differ, number the rows as drawn first, so the drop lands where the user let go (review #4).
    const drawn = this.actor.inventory;
    if (drawn.some((it, i) => i > 0 && (it.sort ?? 0) <= (drawn[i - 1].sort ?? 0))) {
      await this.actor.updateEmbeddedDocuments("Item",
        drawn.map((it, i) => ({ _id: it.id, sort: (i + 1) * CONST.SORT_INTEGER_DENSITY })), { knNoLog: true });
    }
    const before = slotGroups(this.actor.inventory);
    const key = sharedSlotOf(item, before);
    const target = this.actor.items.get(event.target?.closest?.("[data-item-id]")?.dataset.itemId);
    const result = await super._onSortItem(event, item);
    if (!key || !result) return result;
    const list = before.get(key);
    if (list[0] === item) {
      const head = this.actor.items.get(item.id);
      const updates = list.slice(1).map((m, i) => ({ _id: m.id, sort: (head?.sort ?? 0) + i + 1 }));
      if (updates.length) await this.actor.updateEmbeddedDocuments("Item", updates, { knNoLog: true });
    } else if (!target || sharedSlotOf(target, before) !== key) {
      await this.actor.updateEmbeddedDocuments("Item", leaveSlot(item, list), { knNoLog: true });
    }
    return result;
  }

  /** A relic's blessing switched on (refused past CHA, with a warning) or off (relics.js). */
  static async #onItemToggleBlessing(_event, target) {
    const item = this.#itemFrom(target);
    if (item) await setBlessing(item, !blessingOn(item));
  }

  static async #onItemAddQty(_event, target) {
    const item = this.#itemFrom(target);
    if (item) await stepQueue(item, () => item.update({ "system.quantity": (item.system.quantity ?? 1) + 1 }));
  }

  static async #onItemRemoveQty(_event, target) {
    const item = this.#itemFrom(target);
    if (!item) return;
    let last = false;
    await stepQueue(item, () => {
      // Gone already (an earlier click deleted it), or the last one: the delete asks first.
      if (!item.parent?.items.has(item.id)) return null;
      const q = (item.system.quantity ?? 1) - 1;
      if (q <= 0) { last = true; return null; }
      return item.update({ "system.quantity": q });
    });
    if (last) return KnaveryActorSheet.#onItemDelete.call(this, _event, target);
  }

  static #onItemDescription(_event, target) {
    const id = target.closest("[data-item-id]")?.dataset.itemId;
    if (!id) return;
    if (this.#expandedRows.has(id)) this.#expandedRows.delete(id);
    else this.#expandedRows.add(id);
    this.render();
  }

  /** Post to chat: the item's card (rolls.js), from its opened description. */
  static async #onItemShowChat(_event, target) {
    const item = this.#itemFrom(target);
    if (item) await postItemCard(item);
  }

  static async #onItemGive(_event, target) {
    const item = this.#itemFrom(target);
    if (item) await promptOfferTarget(item);
  }

  /** Drop: the row to Dropped Items, the scene recorded, a line in chat for everyone (dropped.js). No confirm: it can be taken back. */
  static async #onItemDrop(_event, target) {
    const item = this.#itemFrom(target);
    if (item) await dropItem(item);
  }

  /** Lead out: a character's mule or cart becomes its own sheet, made by the duty GM (transport.js checks the sender). */
  static async #onItemLeadOut(_event, target) {
    const item = this.#itemFrom(target);
    if (!item || this.actor.type !== "character" || !isCarrier(item)) return;
    await requestLeadOut(item);
  }

  /** An animal or vehicle on the "With you:" line, to its own sheet, on its Inventory page (its load). */
  static #onOpenCarrier(_event, target) {
    const carrier = game.actors.get(target.dataset.actorId);
    if (!isTransport(carrier) || carrier.system.employer !== this.actor.id || !carrier.visible) return;
    if (!carrier.sheet.rendered) carrier.sheet.tabGroups.primary = "inventory";
    carrier.sheet.render({ force: true });
  }

  /** Let it go: a player's only once it carries nothing, after a yes; the duty GM deletes it (transport.js). */
  static async #onLetGo() {
    if (isTransport(this.actor)) await requestLetGo(this.actor);
  }

  static async #onItemShop() {
    await openMarketplace(this.actor);
  }

  static async #onItemSell(_event, target) {
    const item = this.#itemFrom(target);
    if (item) await sellItem(item);
  }

  static async #onItemRepair(_event, target) {
    const item = this.#itemFrom(target);
    if (item) await repairAny(item);
  }
}
