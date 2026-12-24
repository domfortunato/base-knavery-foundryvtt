/**
 * Base Knavery — entry point.
 *
 * A Foundry VTT system for Knave, first and second editions. Base Knavery is an
 * independent production of Dom Bosco and is not affiliated with Questing
 * Beast LLC.
 */
import { SETTINGS_NS, SYS_PATH } from "./config.js";
import * as KNAVERY from "./config.js";
import { ACTOR_DATA_MODELS, ITEM_DATA_MODELS } from "./data-models.js";
import { KnaveryActor } from "./documents/actor.js";
import { KnaveryItem } from "./documents/item.js";
import { KnaveryCombat, KnaveryCombatant } from "./initiative.js";
import { KnaveryCombatTracker } from "./combat-tracker.js";
import { KnaveryActorSheet } from "./sheets/actor-sheet.js";
import { KnaveryItemSheet } from "./sheets/item-sheet.js";
import { KnaveryPileSheet } from "./sheets/pile-sheet.js";
import { dropItem, findDroppedItems, stampDroppedItems, takeItem } from "./dropped.js";
import { registerSettings } from "./settings.js";
import { initSocket, onSocket } from "./socket.js";
import { registerPortraitShow } from "./art.js";
import { bindRollCard, handleApplyDamage } from "./damage.js";
import { bindOfferCard, registerOfferSocket } from "./item-offer.js";
import { rebuildChangeLogCard, registerChangeLogTab } from "./change-log.js";
import { createCharacter, registerCreationSocket, updateCareerIcons } from "./character-generator.js";
import { createCharacterInteractive } from "./character-builder.js";
import { createNpc, createNpcInteractive } from "./npc-generator.js";
import { openSpellGenerator } from "./spell-generator.js";
import { GmDashboard, openGmDashboard, openMarketplaceManager, registerCombatRefresh, registerPartyRefresh, registerRequestSocket, setToggle } from "./gm-dashboard.js";
import { openCreateItem } from "./create-item.js";
import { openMarketplace } from "./marketplace.js";
import { registerPlayerMarks } from "./players.js";
import { registerMoreBelow } from "./more-below.js";
import { openTableImporter, importRows, parseRows } from "./table-importer.js";
import { rollAttack, rollCheck, rollDieOfFate, rollSave } from "./rolls.js";
import {
  canReadRulebook, hasRulebook, openRulebook, registerRulebook, showRulebookPage, syncRulebookHud, toggleRulebook,
} from "./rulebook.js";
import { maybeOpenWelcome, openGuide, openWelcome } from "./welcome.js";
import { applyRules, currentRules, offerRulesSwitch, stampRules } from "./rules.js";
import { openRulebookTablesReview } from "./rulebook-import.js";
import { loadKeyIndexes, registerKeyIndexFields, stampTableKeys } from "./keys.js";
import { stampParty } from "./party.js";
import { L, registerI18nHelpers } from "./i18n.js";
import { dutyMode, dutySettled, isDutyGM, isDutyTab, startDutyElection } from "./duty.js";
import { bindHazardCard, endTurn, registerClockSetting } from "./hazard.js";
import { bindMoraleCard, checkBreakingPoints, payWage, rally, registerRally } from "./hirelings.js";
import { registerTransport } from "./transport.js";
import { checkTokenClass, registerTokenLight } from "./token-light.js";
import { lightItem, putOutLight } from "./lights.js";
import { stampNaturalAttacks } from "./natural.js";
import { stampWorldWeapons } from "./weapons.js";
import { bindDefendCard, openDefend } from "./defend.js";

Hooks.once("init", () => {
  console.log("Base Knavery | init");

  CONFIG.KNAVERY = KNAVERY;
  // One tab of each user does the once-only jobs (duty.js), before any socket message is handled.
  startDutyElection();
  registerChangeLogTab();
  registerKeyIndexFields();
  registerI18nHelpers();
  CONFIG.Actor.documentClass = KnaveryActor;
  CONFIG.Item.documentClass = KnaveryItem;
  // Tokens lay the lit light their actor carries over their own (token-light.js; user, 2026-12-20).
  registerTokenLight();
  Object.assign(CONFIG.Actor.dataModels, ACTOR_DATA_MODELS);
  Object.assign(CONFIG.Item.dataModels, ITEM_DATA_MODELS);
  CONFIG.Actor.trackableAttributes = {
    character: { bar: ["hp"], value: ["wounds", "xp", "coins"] },
    npc: { bar: ["hp"], value: ["level", "morale"] },
    // An item pile has nothing to track: an empty entry, or core offers every type's attributes (Pumpkin Coach's review #6).
    pile: { bar: [], value: [] },
  };
  // Initiative: each side's leader rolls CHA vs CHA; per-token it is d20 + CHA.
  CONFIG.Combat.initiative = { formula: "1d20 + @CHA", decimals: 0 };
  // Under a side rule (`initiative-rule`: 1e d6 or 2e leaders) the sides are ordered instead (initiative.js).
  CONFIG.Combat.documentClass = KnaveryCombat;
  // A pile never joins a fight; another module's actor type rolls a plain d20 (review #5).
  CONFIG.Combatant.documentClass = KnaveryCombatant;
  CONFIG.ui.combat = KnaveryCombatTracker;

  const { DocumentSheetConfig } = foundry.applications.apps;
  // Each for the system's own types (review #5): offered for every type, the Knave sheet could be set on a pile, which
  // then never opened again, and a module's actor type with no sheet of its own got one that could not draw it.
  DocumentSheetConfig.registerSheet(Actor, SETTINGS_NS, KnaveryActorSheet, { types: ["character", "npc"], makeDefault: true, label: "KNAVERY.SheetLabel" });
  DocumentSheetConfig.registerSheet(Item, SETTINGS_NS, KnaveryItemSheet, {
    types: ["item", "weapon", "armor", "spellbook", "career", "transport"], makeDefault: true, label: "KNAVERY.SheetLabel",
  });
  DocumentSheetConfig.registerSheet(Actor, SETTINGS_NS, KnaveryPileSheet, { types: ["pile"], makeDefault: true, label: "KNAVERY.PileSheetLabel" });

  registerSettings();
  registerClockSetting();
  initSocket();
  onSocket("applyDamage", handleApplyDamage);
  registerOfferSocket();
  registerCreationSocket();
  // An animal or vehicle led out to its own sheet (socket action leadOutTransport), and its owners following Belongs to.
  registerTransport();
  registerRally();
  registerPortraitShow();
  registerRequestSocket();
  registerPartyRefresh();
  registerPlayerMarks();
  // "More below" on every Base Knavery window whose text runs past its bottom (user, 2026-12-13).
  registerMoreBelow();
  registerCombatRefresh();
  registerRulebook();

  game.keybindings.register(SETTINGS_NS, "openRulebook", {
    name: "KNAVERY.Rulebook.Key",
    hint: "KNAVERY.Rulebook.KeyHint",
    editable: [{ key: "KeyB" }],
    onDown: () => { toggleRulebook(); return true; },
    restricted: false,
  });

  foundry.applications.handlebars.loadTemplates([
    `${SYS_PATH}/templates/parts/ability-list.html`,
    `${SYS_PATH}/templates/parts/items-list.html`,
    `${SYS_PATH}/templates/parts/careers-block.html`,
    `${SYS_PATH}/templates/parts/traits-block.html`,
    `${SYS_PATH}/templates/parts/builder-capacity.html`,
    `${SYS_PATH}/templates/chat/roll-card.html`,
  ]);

  game.knavery = {
    endTurn,
    payWage,
    // Dropped Items (dropped.js): for macros and the probes.
    dropItem,
    // Lighting uses one up (lights.js; user, 2026-12-21): a torch or candle off its stack, a lantern's oil.
    lightItem,
    putOutLight,
    takeItem,
    findDroppedItems,
    rally,
    config: KNAVERY,
    openDashboard: openGmDashboard,
    openMarketplace,
    openMarketplaceManager,
    openCreateItem,
    openTableImporter,
    importRows,
    parseRows,
    createCharacter,
    createCharacterInteractive,
    createNpc,
    createNpcInteractive,
    rollCheck,
    rollSave,
    rollAttack,
    /** A character's defend roll (defend.js; while Players roll to defend is on): the window, or none with `preset.edge`. */
    rollDefend: openDefend,
    rollDieOfFate,
    openRulebook,
    toggleRulebook,
    showRulebookPage,
    openWelcome,
    buildRulebookTables: openRulebookTablesReview,
    /** Knave 2e p27: generate a spell for a character (the dashboard's request opens this for the player). */
    openSpellGenerator,
    /** The edition this world plays ("1e", "2e" or "custom"), and setting every rule to one. */
    currentRules,
    applyRules,
    offerRulesSwitch,
    /** Whether this tab does the once-only jobs, of its user (`isTab`) or of the GM (`isGM`); duty.js. */
    duty: { isTab: isDutyTab, isGM: isDutyGM, mode: dutyMode, settled: dutySettled },
    /** Flip one of the player-tool switches (used by the shipped macros). */
    toggle: async (key) => {
      if (!game.user.isGM) return ui.notifications.warn("KNAVERY.Notify.GmOnly", { localize: true });
      await setToggle(key, !game.settings.get(SETTINGS_NS, key));
    },
    /**
     * Hotbar: roll an owned weapon's attack or cast an owned spellbook. By the item's uuid (review #5: an unlinked
     * token's own copy), or by a world actor's id and the item's id, as macros made before it read.
     */
    rollItemMacro: async (uuidOrActorId, itemId) => {
      const item = itemId === undefined
        ? await fromUuid(String(uuidOrActorId ?? "")).catch(() => null)
        : game.actors.get(uuidOrActorId)?.items.get(itemId);
      const actor = item?.parent;
      if (!item || !(actor instanceof Actor) || !["character", "npc"].includes(actor.type)) {
        return ui.notifications.warn("KNAVERY.Notify.MacroItemMissing", { localize: true });
      }
      if (item.type === "weapon") return rollAttack(actor, item);
      if (item.type === "spellbook") return (await import("./rolls.js")).castSpell(actor, item);
      return item.sheet.render(true);
    },
  };
});

/* -------------------------------------------- */
/*  Chat                                         */
/* -------------------------------------------- */

Hooks.on("renderChatMessageHTML", (message, html) => {
  bindRollCard(message, html);
  bindDefendCard(message, html);
  bindHazardCard(message, html);
  bindMoraleCard(message, html);
  bindOfferCard(message, html);
  rebuildChangeLogCard(message, html);
});

/* Morale: a breaking point reached in a running combat (hirelings.js; the active GM acts). */
Hooks.on("updateActor", (actor, changed) => {
  const s = changed.system ?? {};
  if (s.hp?.value !== undefined || s.wounds !== undefined) checkBreakingPoints(actor);
});
Hooks.on("updateCombatant", (combatant, changed) => {
  if ("defeated" in changed && combatant.actor) checkBreakingPoints(combatant.actor);
});

Hooks.on("createChatMessage", (message) => {
  if (game.user.isGM) GmDashboard.noteResult(message);
});

/* -------------------------------------------- */
/*  The actors sidebar: Create Character         */
/* -------------------------------------------- */

/* The Items directory: the GM's Create Item window (create-item.js, 0.3.0). */
Hooks.on("renderItemDirectory", (_app, html) => {
  if (!game.user.isGM) return;
  html.querySelector("#knavery-item-directory-buttons")?.remove();
  const header = html.querySelector(".directory-header");
  if (!header) return;
  const row = document.createElement("div");
  row.id = "knavery-item-directory-buttons";
  row.className = "header-actions action-buttons flexrow";
  const b = document.createElement("button");
  b.type = "button";
  b.innerHTML = `<i class="fas fa-box-open"></i> ${L("KNAVERY.ItemMaker.Title")}`;
  b.addEventListener("click", () => openCreateItem());
  row.append(b);
  header.append(row);
});

Hooks.on("renderActorDirectory", (_app, html) => {
  html.querySelector("#knavery-directory-buttons")?.remove();
  const allowGen = game.user.isGM || game.settings.get(SETTINGS_NS, "allow-player-generate");
  const header = html.querySelector(".directory-header");
  if (!header) return;
  const row = document.createElement("div");
  row.id = "knavery-directory-buttons";
  row.className = "header-actions action-buttons flexrow";
  const btn = (icon, key, fn) => {
    const b = document.createElement("button");
    b.type = "button";
    b.innerHTML = `<i class="fas ${icon}"></i> ${L(key)}`;
    b.addEventListener("click", fn);
    row.append(b);
  };
  if (allowGen) btn("fa-dice-d6", "KNAVERY.CreateCharacter", () => createCharacterInteractive());
  if (game.user.isGM) {
    btn("fa-users", "KNAVERY.CreateNpc", () => createNpcInteractive());
    btn("kn-icon-overdrive", "KNAVERY.Dashboard.Title", () => openGmDashboard());
  }
  if (row.children.length) header.append(row);
});

/* -------------------------------------------- */
/*  Scene controls, hotbar                       */
/* -------------------------------------------- */

Hooks.on("getSceneControlButtons", (controls) => {
  const tools = controls?.tokens?.tools;
  if (!tools) return;
  tools.knaveryDashboard = {
    name: "knaveryDashboard",
    title: "KNAVERY.Dashboard.Title",
    icon: "kn-icon-overdrive",
    order: Object.keys(tools).length,
    button: true,
    visible: game.user.isGM,
    onChange: () => openGmDashboard(),
  };
});

/**
 * The GM's big dashboard button, at the top of the left toolbar (user, 2026-11-14): in the
 * column's own flow before the scene controls, so Foundry moves them down rather than the
 * button covering them. The controls re-render only their own element, so it stays.
 */
Hooks.on("renderSceneControls", () => {
  const column = document.getElementById("ui-left-column-1");
  if (!column) return;
  if (game.user.isGM && !document.getElementById("knavery-dashboard-hud")) {
    const b = document.createElement("button");
    b.type = "button";
    b.id = "knavery-dashboard-hud";
    b.className = "knavery-hud-button";
    b.setAttribute("aria-label", L("KNAVERY.Dashboard.Title"));
    b.dataset.tooltip = L("KNAVERY.Dashboard.Title");
    b.dataset.tooltipDirection = "RIGHT";
    // Lorc's Overdrive (user, 2026-12-22, in place of the clipboard), a CSS mask so it takes the button's colour.
    b.innerHTML = '<i class="kn-icon-overdrive" inert></i>';
    b.addEventListener("click", () => openGmDashboard());
    column.prepend(b);
  }
  // The rulebook under it, players' too (user, 2026-12-22, "an easier way to open the rule book").
  syncRulebookHud();
});

Hooks.on("hotbarDrop", (_bar, data, slot) => {
  if (data?.type !== "Item") return;
  const item = fromUuidSync(data.uuid);
  // A character's or NPC's own: an item pile's weapon (every player owns Dropped Items) is nothing to roll.
  if (!["character", "npc"].includes(item?.actor?.type) || !["weapon", "spellbook"].includes(item.type)) return;
  // A user who may not write script macros gets core's own drop.
  if (!game.user.can("MACRO_SCRIPT")) return;
  (async () => {
    // By the item's uuid: an unlinked token's copy, not the sidebar actor's (review #5).
    const command = `game.knavery.rollItemMacro("${item.uuid}");`;
    // Reused only when it is this user's own and they may run it: one they wrote, or one whose ownership names them (or
    // everyone) as owner, never one a GM owns only by being a GM (a player's: on 14.370, which asks no approval, the GM
    // got Alice's macro, which she may edit or delete). A plain Player's script macro runs for others only once a GM
    // approves it (14.371, client/documents/macro.mjs canUserExecute), and core's own drop never reuses one. Their own
    // first.
    const OWNER = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
    const theirs = (m) => m.isAuthor || (m.ownership?.[game.user.id] ?? -1) >= OWNER || (m.ownership?.default ?? -1) >= OWNER;
    const usable = (m) => m.command === command && theirs(m) && m.canExecute;
    let macro = game.macros.find((m) => usable(m) && m.isAuthor) ?? game.macros.find(usable);
    macro ??= await Macro.create({ name: `${item.actor.name}: ${item.name}`, type: "script", img: item.img, command });
    if (macro) await game.user.assignHotbarMacro(macro, slot);
  })().catch((err) => console.error("Base Knavery | the hotbar macro was not made", err));
  return false;
});

/* -------------------------------------------- */
/*  The Settings sidebar: welcome, rulebook      */
/* -------------------------------------------- */

Hooks.on("renderSettings", (_app, html) => {
  html.querySelector(".knavery-sidebar-tools")?.remove();
  const info = html.querySelector("section.info");
  if (!info) return;
  const section = document.createElement("section");
  section.className = "knavery-sidebar-tools flexcol";
  const heading = document.createElement("h4");
  heading.className = "divider";
  heading.textContent = game.system.title;
  section.append(heading);
  const btn = (icon, key, fn, { disabled = false, tip = null } = {}) => {
    const b = document.createElement("button");
    b.type = "button";
    b.innerHTML = `<i class="${icon}" inert></i> ${L(key)}`;
    b.disabled = disabled;
    if (tip) b.dataset.tooltipText = L(tip);
    b.addEventListener("click", fn);
    section.append(b);
  };
  btn("fa-solid fa-dungeon", "KNAVERY.Welcome.Sidebar", () => openWelcome());
  const readable = hasRulebook() && canReadRulebook();
  if (game.user.isGM || readable) {
    btn("fa-solid fa-book-open", "KNAVERY.Rulebook.Title", () => toggleRulebook());
  } else {
    btn("fa-solid fa-book-open", "KNAVERY.Rulebook.Title", () => {}, { disabled: true, tip: "KNAVERY.Rulebook.NoCopy" });
  }
  // The Guide, on its reader's page (a player: Your Knave; the GM: Start Here), without the welcome.
  btn("fa-solid fa-book-open-reader", "KNAVERY.Welcome.OpenGuide", () => openGuide());
  if (game.user.isGM) btn("kn-icon-overdrive", "KNAVERY.Dashboard.Title", () => openGmDashboard());
  info.after(section);
});

Hooks.once("ready", async () => {
  console.log("Base Knavery | ready");
  // The packs' indexes with the key flags (keys.js), before anything looks a table or item up.
  await loadKeyIndexes();
  // The login jobs below run in one tab only (duty.js): know which first.
  await dutySettled();
  // A module that replaced the token class leaves lit lights off the tokens: said once (token-light.js).
  checkTokenClass();
  // An older world keeps Knave 2e, a new one plays 1e (rules.js), before the welcome says which.
  await stampRules().catch((err) => console.error("Base Knavery | stamping the rules failed", err));
  maybeOpenWelcome();
  updateCareerIcons().catch((err) => console.error("Base Knavery | updating career art failed", err));
  stampTableKeys().catch((err) => console.error("Base Knavery | stamping the table keys failed", err));
  // Dropped Items (dropped.js) after the Party folder, which it is filed in.
  stampParty().catch((err) => console.error("Base Knavery | making the Party folder failed", err))
    .then(() => stampDroppedItems())
    .catch((err) => console.error("Base Knavery | making Dropped Items failed", err));
  // The named weapons in the Items sidebar's Weapons folder, once a world, after the rules chose its price list.
  stampWorldWeapons().catch((err) => console.error("Base Knavery | making the Weapons folder failed", err));
  // The bestiary's natural attacks' ids, for monsters brought in before the mark, which players' clients read too.
  stampNaturalAttacks().catch((err) => console.error("Base Knavery | storing the bestiary's natural attacks failed", err));
});
